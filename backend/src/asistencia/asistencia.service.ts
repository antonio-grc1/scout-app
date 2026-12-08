import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { TipoUnidad } from '@prisma/client';
import {
  alcanceSobreMiembros,
  assertUnidadEnAlcance,
  filtroUsuariosPorAlcance,
  tipoMiembroEfectivo,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual, fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GuardarGrillaDto } from './asistencia.dto.js';

/** Fecha de calendario (AAAA-MM-DD) tal como se guarda en una columna DATE. */
const aFechaDb = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

const porcentaje = (presentes: number, total: number) => (total > 0 ? Math.round((presentes / total) * 100) : null);

type TipoPersona = 'PROTAGONISTA' | 'EDUCADOR';
export interface PersonaGrilla {
  id: number;
  nombre: string;
  apellido: string;
  tipo: TipoPersona;
  /** Id del archivo de la foto de perfil (versión de su URL); null = sin foto. */
  fotoArchivoId: number | null;
  /** false = ya no está en la sección pero figura en días del rango. */
  actual: boolean;
}

const ordenarPorNombre = <T extends { nombre: string; apellido: string }>(a: T, b: T) =>
  a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es');

@Injectable()
export class AsistenciaService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Secciones de rama activas donde el usuario puede ver o tomar asistencia: las propias para
   * alcance de unidad, todas para alcance global (Jefatura). Primero las que tiene asignadas.
   * Solo secciones cuyos miembros el actor también ve en el padrón.
   */
  async unidades(actor: AuthUser, alcanceModulo: AlcanceAcceso) {
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    if (alcance.tipo === 'PROPIO') return [];
    const unidades = await this.prisma.unidadOrganizativa.findMany({
      where: {
        activa: true,
        tipo: TipoUnidad.SECCION_RAMA,
        ...(alcance.tipo === 'UNIDAD' ? { id: { in: alcance.unidadIds } } : {}),
      },
      select: {
        id: true,
        nombre: true,
        rama: { select: { id: true, nombre: true } },
        _count: { select: { asignaciones: { where: { activo: true, usuario: { activo: true } } } } },
      },
      orderBy: { nombre: 'asc' },
    });
    const propias = new Set(actor.asignaciones.map((a) => a.unidadId));
    return unidades
      .map(({ _count, ...u }) => ({ ...u, miembros: _count.asignaciones, propia: propias.has(u.id) }))
      .sort((a, b) => Number(b.propia) - Number(a.propia));
  }

  /** Protagonistas y educadores con asignación activa en la sección. */
  private async personasDeUnidad(unidadId: number): Promise<PersonaGrilla[]> {
    const asignaciones = await this.prisma.asignacionMiembro.findMany({
      where: { unidadId, activo: true, usuario: { activo: true } },
      select: {
        usuario: { select: { id: true, nombre: true, apellido: true, tipoMiembro: true, fotoArchivoId: true } },
        rol: { select: { tipoMiembro: true, alcancePorDefecto: true } },
      },
    });
    const personas = new Map<number, PersonaGrilla>();
    for (const a of asignaciones) {
      const tipo = tipoMiembroEfectivo(a.rol, a.usuario);
      // Si alguien tiene dos roles en la sección, prevalece el de educador.
      if (personas.get(a.usuario.id)?.tipo === 'EDUCADOR') continue;
      personas.set(a.usuario.id, {
        id: a.usuario.id,
        nombre: a.usuario.nombre,
        apellido: a.usuario.apellido,
        tipo,
        fotoArchivoId: a.usuario.fotoArchivoId ?? null,
        actual: true,
      });
    }
    return [...personas.values()];
  }

  private async unidadVisible(actor: AuthUser, alcanceModulo: AlcanceAcceso, unidadId: number) {
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No tiene permisos sobre esta unidad');
    assertUnidadEnAlcance(alcance, unidadId);
    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true, nombre: true },
    });
    if (!unidad) throw new NotFoundException('Unidad no encontrada');
    return unidad;
  }

  /** Planilla de un rango: personas de la sección (y quienes figuran en días del rango) y los días con asistencia. */
  async grilla(actor: AuthUser, alcance: AlcanceAcceso, unidadId: number, desde: string, hasta: string) {
    const unidad = await this.unidadVisible(actor, alcance, unidadId);
    const [actuales, reuniones] = await Promise.all([
      this.personasDeUnidad(unidadId),
      this.prisma.reunionAsistencia.findMany({
        where: { unidadId, fecha: { gte: aFechaDb(desde), lte: aFechaDb(hasta) } },
        orderBy: { fecha: 'asc' },
        include: {
          registros: {
            include: { usuario: { select: { id: true, nombre: true, apellido: true, tipoMiembro: true, fotoArchivoId: true } } },
          },
        },
      }),
    ]);

    const personas = new Map(actuales.map((p) => [p.id, p]));
    for (const r of reuniones) {
      for (const reg of r.registros) {
        if (personas.has(reg.usuarioId)) continue;
        personas.set(reg.usuarioId, {
          id: reg.usuario.id,
          nombre: reg.usuario.nombre,
          apellido: reg.usuario.apellido,
          tipo: reg.usuario.tipoMiembro === 'EDUCADOR' ? 'EDUCADOR' : 'PROTAGONISTA',
          fotoArchivoId: reg.usuario.fotoArchivoId ?? null,
          actual: false,
        });
      }
    }

    return {
      unidad,
      desde,
      hasta,
      hoy: fechaIsoArgentinaHoy(),
      personas: [...personas.values()].sort(ordenarPorNombre),
      reuniones: reuniones.map((r) => ({
        id: r.id,
        fecha: aIso(r.fecha),
        titulo: r.titulo,
        registros: Object.fromEntries(r.registros.map((reg) => [reg.usuarioId, reg.presente])),
      })),
    };
  }

  /**
   * Guarda los días modificados de la planilla en una sola transacción. Cada día lleva un título
   * opcional y la lista completa de marcas; un día sin marcas ni título se borra (por ejemplo, un
   * sábado sin actividad).
   */
  async guardarGrilla(actor: AuthUser, alcance: AlcanceAcceso, unidadId: number, dto: GuardarGrillaDto) {
    await this.unidadVisible(actor, alcance, unidadId);
    const hoy = fechaIsoArgentinaHoy();
    if (dto.cambios.some((c) => c.fecha > hoy)) {
      throw new BadRequestException('No se puede tomar asistencia de una fecha futura');
    }

    const fechas = dto.cambios.map((c) => aFechaDb(c.fecha));
    const actualesIds = new Set((await this.personasDeUnidad(unidadId)).map((p) => p.id));

    return this.prisma.$transaction(async (tx) => {
      // Serializa los guardados de la misma sección: sin esto, dos educadores guardando a la vez
      // mezclaban listas (borrar + recrear registros) o chocaban con P2002 al crear la reunión.
      // NO KEY UPDATE no frena a quien solo referencia la unidad (FKs).
      await tx.$queryRaw`SELECT id FROM unidades_organizativas WHERE id = ${unidadId} FOR NO KEY UPDATE`;

      const previas = await tx.reunionAsistencia.findMany({
        where: { unidadId, fecha: { in: fechas } },
        select: { id: true, fecha: true, titulo: true, registros: { select: { usuarioId: true } } },
      });
      const previaPorFecha = new Map(previas.map((p) => [aIso(p.fecha), p]));

      for (const c of dto.cambios) {
        const permitidos = new Set([
          ...actualesIds,
          ...(previaPorFecha.get(c.fecha)?.registros.map((r) => r.usuarioId) ?? []),
        ]);
        if (c.registros.some((r) => !permitidos.has(r.usuarioId))) {
          throw new BadRequestException(`La planilla del ${c.fecha} incluye personas que no son de esta sección`);
        }
      }

      let guardados = 0;
      let borrados = 0;
      for (const c of dto.cambios) {
        const fecha = aFechaDb(c.fecha);
        const titulo = c.titulo === undefined ? undefined : c.titulo?.trim() || null;
        // Sin título en el cambio, vale el que ya tenía el día: un día con título no se borra
        // solo porque se quitaron todas las marcas.
        const tituloFinal = titulo === undefined ? (previaPorFecha.get(c.fecha)?.titulo ?? null) : titulo;
        if (c.registros.length === 0 && !tituloFinal) {
          const { count } = await tx.reunionAsistencia.deleteMany({ where: { unidadId, fecha } });
          borrados += count;
          continue;
        }
        const reunion = await tx.reunionAsistencia.upsert({
          where: { unidadId_fecha: { unidadId, fecha } },
          create: { unidadId, fecha, titulo: titulo ?? null, creadoPorUsuarioId: actor.sub },
          update: titulo !== undefined ? { titulo } : {},
        });
        await tx.asistenciaRegistro.deleteMany({ where: { reunionId: reunion.id } });
        if (c.registros.length > 0) {
          await tx.asistenciaRegistro.createMany({
            data: c.registros.map((r) => ({ reunionId: reunion.id, usuarioId: r.usuarioId, presente: r.presente })),
          });
        }
        guardados += 1;
      }
      return { guardados, borrados };
    });
  }

  /** Asistencia propia del año indicado (por defecto el año en curso). */
  async mia(user: AuthUser, anioParam?: number) {
    return this.consultarPorUsuario(user.sub, anioParam);
  }

  /** Asistencia anual de un miembro específico, respetando el alcance del actor. */
  async porMiembro(actor: AuthUser, alcanceModulo: AlcanceAcceso, usuarioId: number, anioParam?: number) {
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    const anio = anioParam ?? anioActual();
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      throw new BadRequestException('Año inválido');
    }

    if (usuarioId !== actor.sub) {
      if (alcance.tipo === 'PROPIO') {
        throw new ForbiddenException('No tiene permisos para ver la asistencia de este miembro');
      }
      const cicloHistorico = anio < anioActual() ? anio : undefined;
      const visible = await this.prisma.usuario.findFirst({
        where: {
          AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance, cicloHistorico)],
        },
        select: { id: true },
      });
      if (!visible) {
        const existe = await this.prisma.usuario.findUnique({
          where: { id: usuarioId },
          select: { id: true },
        });
        if (!existe) throw new NotFoundException('Miembro no encontrado');
        throw new ForbiddenException('Este miembro está fuera de su alcance');
      }
    }

    return this.consultarPorUsuario(usuarioId, anio, usuarioId !== actor.sub ? alcance : undefined);
  }

  private async consultarPorUsuario(usuarioId: number, anioParam?: number, alcance?: AlcanceAcceso) {
    const anio = anioParam ?? anioActual();
    if (!Number.isInteger(anio) || anio < 2000 || anio > 2100) {
      throw new BadRequestException('Año inválido');
    }
    const registros = await this.prisma.asistenciaRegistro.findMany({
      where: {
        usuarioId,
        reunion: {
          ...(alcance?.tipo === 'UNIDAD' ? { unidadId: { in: alcance.unidadIds } } : {}),
          fecha: {
            gte: aFechaDb(`${anio}-01-01`),
            lte: aFechaDb(`${anio}-12-31`),
          },
        },
      },
      include: { reunion: { select: { fecha: true, titulo: true, unidad: { select: { nombre: true } } } } },
      orderBy: { reunion: { fecha: 'desc' } },
    });
    const presentes = registros.filter((r) => r.presente).length;
    return {
      anio,
      presentes,
      total: registros.length,
      porcentaje: porcentaje(presentes, registros.length),
      registros: registros.map((r) => ({
        fecha: aIso(r.reunion.fecha),
        unidad: r.reunion.unidad.nombre,
        titulo: r.reunion.titulo ?? null,
        presente: r.presente,
      })),
    };
  }
}
