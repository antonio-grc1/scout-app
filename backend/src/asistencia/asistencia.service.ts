import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TipoUnidad } from '@prisma/client';
import { assertUnidadEnAlcance, tipoMiembroEfectivo } from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual, fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GuardarAsistenciaDto, ResumenQueryDto } from './asistencia.dto.js';

/** Fecha de calendario (AAAA-MM-DD) tal como se guarda en una columna DATE. */
const aFechaDb = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

const porcentaje = (presentes: number, total: number) => (total > 0 ? Math.round((presentes / total) * 100) : null);

@Injectable()
export class AsistenciaService {
  constructor(private readonly prisma: PrismaService) {}

  /** Unidades (secciones de rama activas) donde el usuario puede ver o tomar asistencia. */
  async unidades(alcance: AlcanceAcceso) {
    if (alcance.tipo === 'PROPIO') return [];
    return this.prisma.unidadOrganizativa.findMany({
      where: {
        activa: true,
        tipo: TipoUnidad.SECCION_RAMA,
        ...(alcance.tipo === 'UNIDAD' ? { id: { in: alcance.unidadIds } } : {}),
      },
      select: { id: true, nombre: true, rama: { select: { id: true, nombre: true } } },
      orderBy: { nombre: 'asc' },
    });
  }

  /** Protagonistas con asignación activa en la unidad (la lista para tomar asistencia). */
  private async protagonistasDeUnidad(unidadId: number) {
    const asignaciones = await this.prisma.asignacionMiembro.findMany({
      where: { unidadId, activo: true, usuario: { activo: true } },
      select: {
        usuario: { select: { id: true, nombre: true, apellido: true, tipoMiembro: true } },
        rol: { select: { tipoMiembro: true, alcancePorDefecto: true } },
      },
    });
    const vistos = new Map<number, { id: number; nombre: string; apellido: string }>();
    for (const a of asignaciones) {
      if (tipoMiembroEfectivo(a.rol, a.usuario) !== 'PROTAGONISTA') continue;
      vistos.set(a.usuario.id, { id: a.usuario.id, nombre: a.usuario.nombre, apellido: a.usuario.apellido });
    }
    return [...vistos.values()];
  }

  private async unidadVisible(alcance: AlcanceAcceso, unidadId: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No tiene permisos sobre esta unidad');
    assertUnidadEnAlcance(alcance, unidadId);
    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true, nombre: true },
    });
    if (!unidad) throw new NotFoundException('Unidad no encontrada');
    return unidad;
  }

  /** Lista de la reunión de una fecha: protagonistas actuales + quienes ya figuraban en esa reunión. */
  async planilla(alcance: AlcanceAcceso, unidadId: number, fecha: string) {
    const unidad = await this.unidadVisible(alcance, unidadId);
    const [protagonistas, reunion] = await Promise.all([
      this.protagonistasDeUnidad(unidadId),
      this.prisma.reunionAsistencia.findUnique({
        where: { unidadId_fecha: { unidadId, fecha: aFechaDb(fecha) } },
        include: {
          registros: { include: { usuario: { select: { id: true, nombre: true, apellido: true } } } },
          creadoPor: { select: { nombre: true, apellido: true } },
        },
      }),
    ]);

    const presentePorUsuario = new Map(reunion?.registros.map((r) => [r.usuarioId, r.presente]) ?? []);
    const miembros = new Map(protagonistas.map((p) => [p.id, p]));
    for (const r of reunion?.registros ?? []) miembros.set(r.usuario.id, r.usuario);

    return {
      unidad,
      fecha,
      reunionId: reunion?.id ?? null,
      tomadaPor: reunion?.creadoPor ?? null,
      miembros: [...miembros.values()]
        .sort((a, b) => a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es'))
        .map((m) => ({ ...m, presente: presentePorUsuario.get(m.id) ?? null })),
    };
  }

  /** Guarda (o corrige) la asistencia de una fecha: reemplaza la lista completa de esa reunión. */
  async guardar(actor: AuthUser, alcance: AlcanceAcceso, unidadId: number, dto: GuardarAsistenciaDto) {
    await this.unidadVisible(alcance, unidadId);
    if (dto.fecha > fechaIsoArgentinaHoy()) {
      throw new BadRequestException('No se puede tomar asistencia de una fecha futura');
    }
    const fecha = aFechaDb(dto.fecha);

    const [protagonistas, previa] = await Promise.all([
      this.protagonistasDeUnidad(unidadId),
      this.prisma.reunionAsistencia.findUnique({
        where: { unidadId_fecha: { unidadId, fecha } },
        select: { registros: { select: { usuarioId: true } } },
      }),
    ]);
    const permitidos = new Set([...protagonistas.map((p) => p.id), ...(previa?.registros.map((r) => r.usuarioId) ?? [])]);
    const ajenos = dto.registros.filter((r) => !permitidos.has(r.usuarioId));
    if (ajenos.length > 0) {
      throw new BadRequestException('La lista incluye personas que no son protagonistas de esta unidad');
    }

    return this.prisma.$transaction(async (tx) => {
      const reunion = await tx.reunionAsistencia.upsert({
        where: { unidadId_fecha: { unidadId, fecha } },
        create: { unidadId, fecha, creadoPorUsuarioId: actor.sub },
        update: {},
      });
      await tx.asistenciaRegistro.deleteMany({ where: { reunionId: reunion.id } });
      await tx.asistenciaRegistro.createMany({
        data: dto.registros.map((r) => ({ reunionId: reunion.id, usuarioId: r.usuarioId, presente: r.presente })),
      });
      const presentes = dto.registros.filter((r) => r.presente).length;
      return { id: reunion.id, fecha: dto.fecha, presentes, total: dto.registros.length };
    });
  }

  async eliminarReunion(alcance: AlcanceAcceso, id: number) {
    const reunion = await this.prisma.reunionAsistencia.findUnique({ where: { id }, select: { unidadId: true } });
    if (!reunion) throw new NotFoundException('Reunión no encontrada');
    await this.unidadVisible(alcance, reunion.unidadId);
    await this.prisma.reunionAsistencia.delete({ where: { id } });
    return { id, mensaje: 'Reunión eliminada' };
  }

  /** Reuniones del período y porcentaje por protagonista (por defecto, el año en curso). */
  async resumen(alcance: AlcanceAcceso, unidadId: number, q: ResumenQueryDto) {
    const unidad = await this.unidadVisible(alcance, unidadId);
    const desde = q.desde ?? `${anioActual()}-01-01`;
    const hasta = q.hasta ?? fechaIsoArgentinaHoy();

    const reuniones = await this.prisma.reunionAsistencia.findMany({
      where: { unidadId, fecha: { gte: aFechaDb(desde), lte: aFechaDb(hasta) } },
      orderBy: { fecha: 'desc' },
      include: { registros: { include: { usuario: { select: { id: true, nombre: true, apellido: true } } } } },
    });

    const porMiembro = new Map<number, { id: number; nombre: string; apellido: string; presentes: number; total: number }>();
    for (const r of reuniones) {
      for (const reg of r.registros) {
        const m = porMiembro.get(reg.usuarioId) ?? { ...reg.usuario, presentes: 0, total: 0 };
        m.total += 1;
        if (reg.presente) m.presentes += 1;
        porMiembro.set(reg.usuarioId, m);
      }
    }

    return {
      unidad,
      desde,
      hasta,
      reuniones: reuniones.map((r) => ({
        id: r.id,
        fecha: aIso(r.fecha),
        presentes: r.registros.filter((x) => x.presente).length,
        total: r.registros.length,
      })),
      miembros: [...porMiembro.values()]
        .map((m) => ({ ...m, porcentaje: porcentaje(m.presentes, m.total) }))
        .sort((a, b) => a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es')),
    };
  }

  /** Asistencia propia del año en curso (lo que ve cada protagonista/familia en Mi espacio). */
  async mia(user: AuthUser) {
    const registros = await this.prisma.asistenciaRegistro.findMany({
      where: { usuarioId: user.sub, reunion: { fecha: { gte: aFechaDb(`${anioActual()}-01-01`) } } },
      include: { reunion: { select: { fecha: true, unidad: { select: { nombre: true } } } } },
      orderBy: { reunion: { fecha: 'desc' } },
    });
    const presentes = registros.filter((r) => r.presente).length;
    return {
      anio: anioActual(),
      presentes,
      total: registros.length,
      porcentaje: porcentaje(presentes, registros.length),
      registros: registros.map((r) => ({
        fecha: aIso(r.reunion.fecha),
        unidad: r.reunion.unidad.nombre,
        presente: r.presente,
      })),
    };
  }
}
