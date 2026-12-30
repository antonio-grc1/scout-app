import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EstadoAsistencia, TipoUnidad } from '@prisma/client';
import {
  alcanceSobreMiembros,
  assertUnidadEnAlcance,
  esAdultoResponsableDeProtagonista,
  filtroUsuariosPorAlcance,
  tipoMiembroEfectivo,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual, fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import {
  elegirTituloPlanPorFecha,
  normalizarTituloActividad,
  obtenerTitulosPlanPorFecha,
  sincronizarTituloHaciaPrograma,
  type PlanTituloCandidato,
} from '../common/utils/titulo-reunion.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { esProtagonistaEnFamilia } from '../tesoreria/tesoreria-shared.js';
import type { AvisarInasistenciaDto, GuardarGrillaDto } from './asistencia.dto.js';

/** Fecha de calendario (AAAA-MM-DD) tal como se guarda en una columna DATE. */
const aFechaDb = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const aIso = (d: Date) => d.toISOString().slice(0, 10);

const porcentaje = (presentes: number, total: number) => (total > 0 ? Math.round((presentes / total) * 100) : null);

export function resolverEstadoRegistro(reg: {
  estado?: EstadoAsistencia | null;
  presente: boolean;
}): EstadoAsistencia {
  if (reg.estado) return reg.estado;
  return reg.presente ? EstadoAsistencia.PRESENTE : EstadoAsistencia.AUSENTE;
}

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
    const rangoFecha = { gte: aFechaDb(desde), lte: aFechaDb(hasta) };
    const [actuales, reuniones, titulosPlan] = await Promise.all([
      this.personasDeUnidad(unidadId),
      this.prisma.reunionAsistencia.findMany({
        where: { unidadId, fecha: rangoFecha },
        orderBy: { fecha: 'asc' },
        include: {
          registros: {
            include: { usuario: { select: { id: true, nombre: true, apellido: true, tipoMiembro: true, fotoArchivoId: true } } },
          },
        },
      }),
      obtenerTitulosPlanPorFecha(this.prisma, unidadId, rangoFecha),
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

    const fechasExistentes = new Set<string>();
    const reunionesRespuesta = reuniones.map((r) => {
      const fechaIso = aIso(r.fecha);
      fechasExistentes.add(fechaIso);
      const estados: Record<number, EstadoAsistencia> = {};
      const registros: Record<number, boolean> = {};
      const motivos: Record<number, string> = {};
      for (const reg of r.registros) {
        const estado = resolverEstadoRegistro(reg);
        estados[reg.usuarioId] = estado;
        registros[reg.usuarioId] = estado === EstadoAsistencia.PRESENTE;
        if (reg.motivoAviso && reg.motivoAviso.trim().length > 0) {
          motivos[reg.usuarioId] = reg.motivoAviso.trim();
        }
      }
      return {
        id: r.id,
        fecha: fechaIso,
        titulo: normalizarTituloActividad(r.titulo) ?? titulosPlan.get(fechaIso) ?? null,
        registros,
        estados,
        motivos,
      };
    });

    for (const [fechaIso, tituloPlan] of titulosPlan.entries()) {
      if (fechasExistentes.has(fechaIso)) continue;
      reunionesRespuesta.push({
        id: 0,
        fecha: fechaIso,
        titulo: tituloPlan,
        registros: {},
        estados: {},
        motivos: {},
      });
    }
    reunionesRespuesta.sort((a, b) => a.fecha.localeCompare(b.fecha));

    return {
      unidad,
      desde,
      hasta,
      hoy: fechaIsoArgentinaHoy(),
      personas: [...personas.values()].sort(ordenarPorNombre),
      reuniones: reunionesRespuesta,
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
    const anioHoy = anioActual();
    if (dto.cambios.some((c) => c.fecha > hoy)) {
      throw new BadRequestException('No se puede tomar asistencia de una fecha futura');
    }
    if (dto.cambios.some((c) => Number(c.fecha.slice(0, 4)) < anioHoy)) {
      throw new BadRequestException('No se puede modificar la asistencia de un ciclo histórico');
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
        select: {
          id: true,
          fecha: true,
          titulo: true,
          registros: {
            select: { usuarioId: true, estado: true, motivoAviso: true, avisadoPorUsuarioId: true },
          },
        },
      });
      const titulosPlan = await obtenerTitulosPlanPorFecha(tx, unidadId, { in: fechas });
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
        const titulo = c.titulo === undefined ? undefined : normalizarTituloActividad(c.titulo);
        const planesActualizados =
          titulo !== undefined
            ? await sincronizarTituloHaciaPrograma(tx, unidadId, fecha, titulo)
            : 0;
        const previaDia = previaPorFecha.get(c.fecha);
        const previoPorUsuario = new Map(
          (previaDia?.registros ?? []).map((r) => [r.usuarioId, r]),
        );
        // Sin título en el cambio, vale el que ya tenía el día (o el de Programa): un día con título
        // no se borra solo porque se quitaron todas las marcas.
        const tituloFinal =
          titulo === undefined ? (previaDia?.titulo ?? titulosPlan.get(c.fecha) ?? null) : titulo;
        if (c.registros.length === 0 && !tituloFinal) {
          const { count } = await tx.reunionAsistencia.deleteMany({ where: { unidadId, fecha } });
          borrados += count;
          if (count === 0 && planesActualizados > 0) {
            guardados += 1;
          }
          continue;
        }
        const reunion = await tx.reunionAsistencia.upsert({
          where: { unidadId_fecha: { unidadId, fecha } },
          create: { unidadId, fecha, titulo: tituloFinal, creadoPorUsuarioId: actor.sub },
          update: titulo !== undefined ? { titulo } : {},
        });
        await tx.asistenciaRegistro.deleteMany({ where: { reunionId: reunion.id } });
        if (c.registros.length > 0) {
          await tx.asistenciaRegistro.createMany({
            data: c.registros.map((r) => {
              const estado =
                r.estado ?? (r.presente ? EstadoAsistencia.PRESENTE : EstadoAsistencia.AUSENTE);
              const previo = previoPorUsuario.get(r.usuarioId);
              const esConAviso = estado === EstadoAsistencia.AUSENTE_CON_AVISO;
              const motivoAviso = esConAviso
                ? r.motivoAviso !== undefined
                  ? r.motivoAviso?.trim() || null
                  : (previo?.motivoAviso ?? null)
                : null;
              const avisadoPorUsuarioId = esConAviso
                ? (previo?.avisadoPorUsuarioId ?? actor.sub)
                : null;
              return {
                reunionId: reunion.id,
                usuarioId: r.usuarioId,
                presente: estado === EstadoAsistencia.PRESENTE,
                estado,
                motivoAviso,
                avisadoPorUsuarioId,
              };
            }),
          });
        }
        guardados += 1;
      }
      return { guardados, borrados };
    });
  }

  /**
   * Aviso previo de inasistencia ("No va este sábado") enviado por el propio miembro o por un
   * adulto responsable de su mismo GrupoFamiliar. No afecta días ya pasados ni borra presentes.
   */
  async avisarInasistencia(actor: AuthUser, dto: AvisarInasistenciaDto) {
    const hoy = fechaIsoArgentinaHoy();
    if (dto.fecha < hoy) {
      throw new BadRequestException('Solo se puede avisar una inasistencia para hoy o una fecha futura.');
    }
    if (Date.parse(dto.fecha) - Date.parse(hoy) > 60 * 86_400_000) {
      throw new BadRequestException('Solo se puede avisar una inasistencia con hasta 60 días de anticipación.');
    }

    const targetUsuarioId = dto.usuarioId ?? actor.sub;
    if (targetUsuarioId !== actor.sub) {
      const [actorRow, objetivoRow] = await Promise.all([
        this.prisma.usuario.findUnique({
          where: { id: actor.sub },
          select: { id: true, activo: true, tipoMiembro: true, vinculoFamiliar: true, grupoFamiliarId: true },
        }),
        this.prisma.usuario.findUnique({
          where: { id: targetUsuarioId },
          select: { id: true, activo: true, tipoMiembro: true, vinculoFamiliar: true, grupoFamiliarId: true },
        }),
      ]);
      const autorizado =
        Boolean(actorRow?.activo && objetivoRow?.activo) &&
        actorRow?.grupoFamiliarId != null &&
        actorRow.grupoFamiliarId === objetivoRow?.grupoFamiliarId &&
        !esProtagonistaEnFamilia(actorRow) &&
        esProtagonistaEnFamilia(objetivoRow);
      if (!autorizado) {
        throw new ForbiddenException(
          'Solo un adulto responsable vinculado al mismo grupo familiar puede avisar inasistencia por este miembro.',
        );
      }
    }

    const asignaciones = await this.prisma.asignacionMiembro.findMany({
      where: {
        usuarioId: targetUsuarioId,
        activo: true,
        unidad: { activa: true, tipo: TipoUnidad.SECCION_RAMA },
      },
      select: { unidadId: true },
    });
    const unidadIds = [...new Set(asignaciones.map((a) => a.unidadId))];
    if (unidadIds.length === 0) {
      throw new BadRequestException('No pertenece a una sección de rama activa.');
    }

    const fecha = aFechaDb(dto.fecha);
    const motivoLimpio = dto.motivo?.trim() || null;

    return this.prisma.$transaction(async (tx) => {
      for (const uid of unidadIds.sort((a, b) => a - b)) {
        if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM unidades_organizativas WHERE id = ${uid} FOR NO KEY UPDATE`;
        }

        if (dto.cancelar) {
          const reunion = await tx.reunionAsistencia.findUnique({
            where: { unidadId_fecha: { unidadId: uid, fecha } },
            select: { id: true, titulo: true },
          });
          if (!reunion) continue;
          await tx.asistenciaRegistro.deleteMany({
            where: {
              reunionId: reunion.id,
              usuarioId: targetUsuarioId,
              estado: EstadoAsistencia.AUSENTE_CON_AVISO,
            },
          });
          if (!reunion.titulo) {
            const restantes = await tx.asistenciaRegistro.count({
              where: { reunionId: reunion.id },
            });
            if (restantes === 0) {
              await tx.reunionAsistencia.delete({ where: { id: reunion.id } });
            }
          }
          continue;
        }

        const titulosPlan = await obtenerTitulosPlanPorFecha(tx, uid, fecha);
        const tituloPlan = titulosPlan.get(dto.fecha) ?? null;

        const reunion = await tx.reunionAsistencia.upsert({
          where: { unidadId_fecha: { unidadId: uid, fecha } },
          create: { unidadId: uid, fecha, titulo: tituloPlan, creadoPorUsuarioId: actor.sub },
          update: {},
        });
        const existente = await tx.asistenciaRegistro.findUnique({
          where: { reunionId_usuarioId: { reunionId: reunion.id, usuarioId: targetUsuarioId } },
          select: { id: true, estado: true, presente: true },
        });
        if (existente && resolverEstadoRegistro(existente) === EstadoAsistencia.PRESENTE) {
          throw new ConflictException('Ya figura presente en esa fecha.');
        }
        await tx.asistenciaRegistro.upsert({
          where: { reunionId_usuarioId: { reunionId: reunion.id, usuarioId: targetUsuarioId } },
          create: {
            reunionId: reunion.id,
            usuarioId: targetUsuarioId,
            presente: false,
            estado: EstadoAsistencia.AUSENTE_CON_AVISO,
            motivoAviso: motivoLimpio,
            avisadoPorUsuarioId: actor.sub,
          },
          update: {
            presente: false,
            estado: EstadoAsistencia.AUSENTE_CON_AVISO,
            motivoAviso: motivoLimpio,
            avisadoPorUsuarioId: actor.sub,
          },
        });
      }

      if (dto.cancelar) {
        return { cancelado: true, fecha: dto.fecha };
      }
      return {
        ok: true,
        fecha: dto.fecha,
        estado: EstadoAsistencia.AUSENTE_CON_AVISO,
        motivoAviso: motivoLimpio,
      };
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
      const esAdultoDeHijo = await esAdultoResponsableDeProtagonista(
        this.prisma,
        actor.sub,
        usuarioId,
      );
      if (!esAdultoDeHijo) {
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
      return this.consultarPorUsuario(usuarioId, anio, esAdultoDeHijo ? undefined : alcance);
    }

    return this.consultarPorUsuario(usuarioId, anio, undefined);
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
      include: {
        reunion: {
          select: {
            unidadId: true,
            fecha: true,
            titulo: true,
            unidad: { select: { nombre: true } },
          },
        },
      },
      orderBy: { reunion: { fecha: 'desc' } },
    });

    const sinTitulo = registros.filter(
      (r) => !normalizarTituloActividad(r.reunion.titulo) && r.reunion.unidadId != null,
    );
    const titulosPlanPorUnidad = new Map<number, Map<string, string>>();
    if (sinTitulo.length > 0 && typeof this.prisma.planReunion?.findMany === 'function') {
      const unidadIds = [...new Set(sinTitulo.map((r) => r.reunion.unidadId))];
      const fechasSinTitulo = [...new Map(sinTitulo.map((r) => [aIso(r.reunion.fecha), r.reunion.fecha])).values()];
      const planes = await this.prisma.planReunion.findMany({
        where: {
          fecha: { in: fechasSinTitulo },
          titulo: { not: null },
          cicloPrograma: { unidadId: { in: unidadIds } },
        },
        select: {
          id: true,
          fecha: true,
          titulo: true,
          updatedAt: true,
          cicloPrograma: { select: { unidadId: true, estado: true } },
        },
      });
      const agrupados = new Map<number, PlanTituloCandidato[]>();
      for (const p of planes) {
        const uid = p.cicloPrograma.unidadId;
        const lista = agrupados.get(uid) ?? [];
        lista.push(p);
        agrupados.set(uid, lista);
      }
      for (const [uid, lista] of agrupados.entries()) {
        titulosPlanPorUnidad.set(uid, elegirTituloPlanPorFecha(lista));
      }
    }

    const hoy = fechaIsoArgentinaHoy();
    const pasados = registros.filter((r) => aIso(r.reunion.fecha) <= hoy);
    const presentes = pasados.filter((r) => resolverEstadoRegistro(r) === EstadoAsistencia.PRESENTE).length;
    const ausentesConAviso = pasados.filter(
      (r) => resolverEstadoRegistro(r) === EstadoAsistencia.AUSENTE_CON_AVISO,
    ).length;
    const ausentes = pasados.filter((r) => resolverEstadoRegistro(r) === EstadoAsistencia.AUSENTE).length;
    return {
      anio,
      presentes,
      ausentes,
      ausentesConAviso,
      total: pasados.length,
      porcentaje: porcentaje(presentes, pasados.length),
      registros: registros.map((r) => {
        const fecha = aIso(r.reunion.fecha);
        const estado = resolverEstadoRegistro(r);
        const tituloFallback =
          r.reunion.unidadId != null
            ? (titulosPlanPorUnidad.get(r.reunion.unidadId)?.get(fecha) ?? null)
            : null;
        return {
          fecha,
          unidad: r.reunion.unidad.nombre,
          titulo: normalizarTituloActividad(r.reunion.titulo) ?? tituloFallback,
          presente: estado === EstadoAsistencia.PRESENTE,
          estado,
          motivoAviso: r.motivoAviso ?? null,
          esFutura: fecha >= hoy,
        };
      }),
    };
  }
}
