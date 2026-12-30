import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoCicloPrograma,
  EstadoPlanReunion,
  TipoBloquePrograma,
  TipoUnidad,
  type Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import {
  asignacionOtorgaPermiso,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { parsearDiaCalendario } from '../common/utils/fechas.util.js';
import {
  normalizarTituloActividad,
  obtenerTitulosAsistenciaPorFecha,
  obtenerTitulosPlanPorFecha,
  sincronizarTituloHaciaAsistencia,
  sincronizarTituloHaciaPrograma,
} from '../common/utils/titulo-reunion.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ActualizarBloqueProgramaDto,
  ActualizarCicloProgramaDto,
  ActualizarPlanReunionDto,
  ActualizarTipoActividadDto,
  AvisarFamiliasReunionDto,
  CrearBloqueProgramaDto,
  CrearCicloProgramaDto,
  CrearPlanReunionDto,
  CrearTipoActividadDto,
  DuplicarCicloProgramaDto,
  ListarCiclosProgramaQueryDto,
  MandarBloqueInventarioDto,
} from './programa.dto.js';

const DIA_MS = 24 * 60 * 60 * 1000;

const BLOQUE_INCLUDE = {
  tipoPersonalizado: {
    select: { id: true, nombre: true, color: true },
  },
  responsable: { select: { id: true, nombre: true, apellido: true } },
  responsables: {
    include: {
      usuario: { select: { id: true, nombre: true, apellido: true } },
    },
    orderBy: [{ usuario: { apellido: 'asc' as const } }, { usuario: { nombre: 'asc' as const } }],
  },
  elementoInventario: {
    select: {
      id: true,
      nombre: true,
      categoria: true,
      cantidad: true,
      estado: true,
      unidadId: true,
    },
  },
  recursoBiblioteca: {
    select: {
      id: true,
      titulo: true,
      categoria: true,
      tipo: true,
      urlExterna: true,
      archivoId: true,
    },
  },
  hitoProgresion: {
    select: {
      id: true,
      titulo: true,
      areaCrecimiento: true,
      etapa: { select: { id: true, nombre: true, color: true } },
    },
  },
} satisfies Prisma.ActividadPlanReunionInclude;

const PLANTILLA_BASE_SABADO: ReadonlyArray<{
  tipo: TipoBloquePrograma;
  titulo: string;
  descripcion: string;
  duracionMinutos: number;
}> = [
  {
    tipo: TipoBloquePrograma.APERTURA,
    titulo: 'Apertura e izamiento',
    descripcion: 'Formación inicial, saludo, oración / reflexión breve y novedades del día.',
    duracionMinutos: 15,
  },
  {
    tipo: TipoBloquePrograma.JUEGO,
    titulo: 'Juego rompehielo',
    descripcion: 'Dinámica activa para integrar a todos al inicio de la tarde.',
    duracionMinutos: 25,
  },
  {
    tipo: TipoBloquePrograma.JUEGO,
    titulo: 'Actividad central',
    descripcion: 'Desarrollo del eje pedagógico principal del sábado.',
    duracionMinutos: 75,
  },
  {
    tipo: TipoBloquePrograma.OTRO,
    titulo: 'Merienda y descanso',
    descripcion: 'Pausa para hidratarse, merendar y compartir en patrulla / grupo.',
    duracionMinutos: 20,
  },
  {
    tipo: TipoBloquePrograma.TALLER,
    titulo: 'Taller / técnica scout',
    descripcion: 'Espacio práctico de aprendizaje, progresión o preparación de salidas.',
    duracionMinutos: 45,
  },
  {
    tipo: TipoBloquePrograma.CIERRE,
    titulo: 'Cierre y arriado',
    descripcion: 'Evaluación breve con los chicos, avisos para familias y saludo final.',
    duracionMinutos: 15,
  },
];

function fechaADateIso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/** Genera todos los sábados (`getUTCDay() === 6`) entre dos fechas ISO inclusive. */
export function calcularSabadosEntre(fechaInicioIso: string, fechaFinIso: string): Date[] {
  const inicio = parsearDiaCalendario(fechaInicioIso);
  const fin = parsearDiaCalendario(fechaFinIso);
  const resultado: Date[] = [];
  let cursor = inicio.getTime();
  const offsetSabado = (6 - inicio.getUTCDay() + 7) % 7;
  cursor += offsetSabado * DIA_MS;
  while (cursor <= fin.getTime()) {
    resultado.push(new Date(cursor));
    cursor += 7 * DIA_MS;
  }
  return resultado;
}

@Injectable()
export class ProgramaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
  ) {}

  /**
   * REGLA ESTRICTA: solo educadores con asignación activa en ESTA sección específica
   * (y permiso `programa.editar`) pueden planificar o modificar su programa.
   * Jefatura con alcance GLOBAL sin asignación en la sección ve todo en solo lectura.
   */
  puedeEditarUnidad(actor: AuthUser, unidadId: number): boolean {
    if (!actor?.asignaciones?.length) return false;
    return actor.asignaciones.some(
      (a) =>
        a.unidadId === unidadId &&
        a.tipoMiembro !== 'PROTAGONISTA' &&
        asignacionOtorgaPermiso(a.permisos, 'programa.editar'),
    );
  }

  private assertPuedeVerUnidad(alcance: AlcanceAcceso, unidadId: number): void {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permiso para consultar el programa de rama');
    }
    if (alcance.tipo === 'UNIDAD' && !alcance.unidadIds.includes(unidadId)) {
      throw new ForbiddenException('No tenés permiso para consultar el programa de otra sección');
    }
  }

  private assertPuedeEditarUnidad(actor: AuthUser, unidadId: number): void {
    if (!this.puedeEditarUnidad(actor, unidadId)) {
      throw new ForbiddenException(
        'Solo los educadores asignados a esta sección pueden planificar o editar su programa',
      );
    }
  }

  private assertNoPropio(
    alcance: AlcanceAcceso,
  ): asserts alcance is Exclude<AlcanceAcceso, { tipo: 'PROPIO' }> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permiso para acceder al programa de rama');
    }
  }

  private async validarReferenciasBloque(
    unidadId: number,
    dto: {
      tipoPersonalizadoId?: number | null;
      responsableId?: number | null;
      responsablesIds?: number[];
      elementoInventarioId?: number | null;
      recursoBibliotecaId?: number | null;
      hitoProgresionId?: number | null;
    },
  ): Promise<void> {
    if (dto.tipoPersonalizadoId != null) {
      const tipo = await this.prisma.tipoActividadPrograma.findFirst({
        where: { id: dto.tipoPersonalizadoId, unidadId },
        select: { id: true },
      });
      if (!tipo) {
        throw new BadRequestException(
          'El tipo de actividad seleccionado no existe en esta sección',
        );
      }
    }

    const idsResponsables = new Set<number>();
    if (dto.responsableId != null) idsResponsables.add(dto.responsableId);
    if (Array.isArray(dto.responsablesIds)) {
      for (const id of dto.responsablesIds) {
        if (Number.isInteger(id) && id > 0) idsResponsables.add(id);
      }
    }
    if (idsResponsables.size > 0) {
      const lista = [...idsResponsables];
      const encontrados = await this.prisma.usuario.findMany({
        where: {
          id: { in: lista },
          activo: true,
          asignaciones: { some: { activo: true, unidadId } },
          OR: [
            { tipoMiembro: 'EDUCADOR' },
            { asignaciones: { some: { activo: true, unidadId, rol: { tipoMiembro: 'EDUCADOR' } } } },
          ],
        },
        select: { id: true },
      });
      if (encontrados.length !== lista.length) {
        throw new BadRequestException(
          'Uno o más organizadores seleccionados no son educadores activos en esta sección',
        );
      }
    }

    if (dto.elementoInventarioId != null) {
      const elem = await this.prisma.elementoInventario.findFirst({
        where: {
          id: dto.elementoInventarioId,
          OR: [{ unidadId: null }, { unidadId }],
        },
        select: { id: true },
      });
      if (!elem) {
        throw new BadRequestException(
          'El elemento de inventario seleccionado no pertenece al grupo ni a esta sección',
        );
      }
    }

    if (dto.recursoBibliotecaId != null) {
      const rec = await this.prisma.recursoBiblioteca.findFirst({
        where: {
          id: dto.recursoBibliotecaId,
          activo: true,
          OR: [{ unidadId: null }, { unidadId }],
        },
        select: { id: true },
      });
      if (!rec) {
        throw new BadRequestException(
          'El recurso de biblioteca seleccionado no existe o no está disponible para esta sección',
        );
      }
    }

    if (dto.hitoProgresionId != null) {
      const unidad = await this.prisma.unidadOrganizativa.findUnique({
        where: { id: unidadId },
        select: { ramaId: true },
      });
      const hito = await this.prisma.hitoProgresion.findFirst({
        where: {
          id: dto.hitoProgresionId,
          activo: true,
          ...(unidad?.ramaId ? { etapa: { ramaId: unidad.ramaId } } : {}),
        },
        select: { id: true },
      });
      if (!hito) {
        throw new BadRequestException(
          'El hito de progresión seleccionado no pertenece a la rama de esta sección',
        );
      }
    }
  }

  private async obtenerCicloBase(id: number) {
    const ciclo = await this.prisma.cicloPrograma.findUnique({
      where: { id },
      select: {
        id: true,
        unidadId: true,
        cicloAnio: true,
        titulo: true,
        objetivo: true,
        marcoSimbolico: true,
        fechaInicio: true,
        fechaFin: true,
        estado: true,
      },
    });
    if (!ciclo) {
      throw new NotFoundException('Ciclo de programa no encontrado');
    }
    return ciclo;
  }

  private async obtenerReunionConCiclo(id: number) {
    const reunion = await this.prisma.planReunion.findUnique({
      where: { id },
      include: {
        cicloPrograma: {
          select: { id: true, unidadId: true, titulo: true, cicloAnio: true },
        },
        actividadCalendario: {
          select: { id: true, titulo: true, fechaInicio: true, fechaFin: true },
        },
      },
    });
    if (!reunion) {
      throw new NotFoundException('Reunión no encontrada');
    }
    return reunion;
  }

  private async obtenerBloqueConContexto(id: number) {
    const bloque = await this.prisma.actividadPlanReunion.findUnique({
      where: { id },
      include: {
        responsables: { select: { usuarioId: true } },
        elementoInventario: {
          select: { id: true, nombre: true, unidadId: true, estado: true },
        },
        planReunion: {
          select: {
            id: true,
            fecha: true,
            titulo: true,
            cicloPrograma: { select: { id: true, unidadId: true, titulo: true } },
          },
        },
      },
    });
    if (!bloque) {
      throw new NotFoundException('Actividad del plan no encontrada');
    }
    return bloque;
  }

  private mapearBloque(b: any) {
    const listaRespMap = new Map<number, { id: number; nombre: string; apellido: string }>();
    if (Array.isArray(b.responsables)) {
      for (const r of b.responsables) {
        const u = r?.usuario;
        if (u?.id) listaRespMap.set(u.id, { id: u.id, nombre: u.nombre, apellido: u.apellido });
      }
    }
    if (listaRespMap.size === 0 && b.responsable?.id) {
      listaRespMap.set(b.responsable.id, {
        id: b.responsable.id,
        nombre: b.responsable.nombre,
        apellido: b.responsable.apellido,
      });
    }
    const responsables = [...listaRespMap.values()];

    return {
      id: b.id,
      planReunionId: b.planReunionId,
      orden: b.orden,
      tipo: b.tipo,
      tipoPersonalizadoId: b.tipoPersonalizadoId ?? null,
      tipoPersonalizado: b.tipoPersonalizado ?? null,
      titulo: b.titulo,
      descripcion: b.descripcion,
      duracionMinutos: b.duracionMinutos,
      responsableId: b.responsableId ?? responsables[0]?.id ?? null,
      responsable: b.responsable ?? responsables[0] ?? null,
      responsables,
      encargadosTexto: b.encargadosTexto,
      materialesTexto: b.materialesTexto,
      elementoInventarioId: b.elementoInventarioId,
      elementoInventario: b.elementoInventario ?? null,
      recursoBibliotecaId: b.recursoBibliotecaId,
      recursoBiblioteca: b.recursoBiblioteca ?? null,
      hitoProgresionId: b.hitoProgresionId,
      hitoProgresion: b.hitoProgresion ?? null,
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
    };
  }

  private mapearReunion(r: any) {
    return {
      id: r.id,
      cicloProgramaId: r.cicloProgramaId,
      fecha: fechaADateIso(r.fecha),
      horaInicio: r.horaInicio,
      horaFin: r.horaFin,
      titulo: r.titulo,
      estado: r.estado ?? EstadoPlanReunion.PLANIFICADA,
      objetivoReunion: r.objetivoReunion,
      lugar: r.lugar,
      materialesTraerFamilias: r.materialesTraerFamilias,
      evaluacion: r.evaluacion,
      actividadCalendarioId: r.actividadCalendarioId,
      actividadCalendario: r.actividadCalendario ?? null,
      bloques: Array.isArray(r.bloques) ? r.bloques.map((b: any) => this.mapearBloque(b)) : [],
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
  }

  async listarUnidades(alcance: AlcanceAcceso, actor: AuthUser) {
    this.assertNoPropio(alcance);
    const where: Prisma.UnidadOrganizativaWhereInput = {
      activa: true,
      tipo: { not: TipoUnidad.JEFATURA },
      ...(alcance.tipo === 'UNIDAD' ? { id: { in: alcance.unidadIds } } : {}),
    };
    const unidades = await this.prisma.unidadOrganizativa.findMany({
      where,
      include: { rama: { select: { id: true, nombre: true, ordenProgresion: true } } },
      orderBy: [{ tipo: 'asc' }, { rama: { ordenProgresion: 'asc' } }, { nombre: 'asc' }],
    });
    return unidades.map((u) => ({
      id: u.id,
      nombre: u.nombre,
      tipo: u.tipo,
      ramaId: u.ramaId,
      ramaNombre: u.rama?.nombre ?? null,
      puedeEditar: this.puedeEditarUnidad(actor, u.id),
    }));
  }

  async obtenerRecursosIntegracion(
    alcance: AlcanceAcceso,
    unidadId: number,
    actor?: AuthUser,
  ) {
    this.assertPuedeVerUnidad(alcance, unidadId);
    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true, ramaId: true },
    });
    if (!unidad) {
      throw new NotFoundException('Sección no encontrada');
    }

    const puedeEnUnidad = (permisos: string[]) => {
      if (!actor) return true;
      const alc = resolverAlcance(actor, permisos);
      return (
        alc?.tipo === 'GLOBAL' ||
        (alc?.tipo === 'UNIDAD' && alc.unidadIds.includes(unidadId))
      );
    };
    const verEducadores = puedeEnUnidad(['padron.ver', 'padron.editar']);
    const verInventario = puedeEnUnidad(['inventario.ver', 'inventario.editar']);
    const verBiblioteca = !actor || resolverAlcance(actor, ['biblioteca.ver', 'biblioteca.editar']) !== null;
    const verProgresion = puedeEnUnidad(['progresion.ver', 'progresion.editar']);

    const [educadores, elementosInventario, recursosBiblioteca, hitosProgresion, tiposActividad] =
      await Promise.all([
        verEducadores
          ? this.prisma.usuario.findMany({
              where: {
                activo: true,
                asignaciones: { some: { activo: true, unidadId } },
                OR: [
                  { tipoMiembro: 'EDUCADOR' },
                  { asignaciones: { some: { activo: true, unidadId, rol: { tipoMiembro: 'EDUCADOR' } } } },
                ],
              },
              select: { id: true, nombre: true, apellido: true },
              orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
            })
          : Promise.resolve([]),
        verInventario
          ? this.prisma.elementoInventario.findMany({
              where: { OR: [{ unidadId: null }, { unidadId }] },
              select: {
                id: true,
                unidadId: true,
                nombre: true,
                categoria: true,
                cantidad: true,
                estado: true,
              },
              orderBy: [{ unidadId: 'asc' }, { nombre: 'asc' }],
            })
          : Promise.resolve([]),
        verBiblioteca
          ? this.prisma.recursoBiblioteca.findMany({
              where: { activo: true, OR: [{ unidadId: null }, { unidadId }] },
              select: {
                id: true,
                titulo: true,
                categoria: true,
                tipo: true,
                urlExterna: true,
                archivoId: true,
                unidadId: true,
              },
              orderBy: [{ titulo: 'asc' }],
            })
          : Promise.resolve([]),
        verProgresion && unidad.ramaId
          ? this.prisma.hitoProgresion.findMany({
              where: { activo: true, etapa: { ramaId: unidad.ramaId, activa: true } },
              select: {
                id: true,
                titulo: true,
                areaCrecimiento: true,
                etapa: { select: { id: true, nombre: true, color: true, orden: true } },
              },
              orderBy: [{ etapa: { orden: 'asc' } }, { orden: 'asc' }],
            })
          : Promise.resolve([]),
        this.prisma.tipoActividadPrograma?.findMany
          ? this.prisma.tipoActividadPrograma.findMany({
              where: { unidadId },
              select: { id: true, unidadId: true, nombre: true, color: true },
              orderBy: [{ nombre: 'asc' }],
            })
          : Promise.resolve([]),
      ]);

    return {
      educadores,
      elementosInventario,
      recursosBiblioteca,
      hitosProgresion,
      tiposActividad,
    };
  }

  // -------------------------------------------------------------
  // TIPOS DE ACTIVIDAD PERSONALIZADOS POR SECCIÓN
  // -------------------------------------------------------------

  async crearTipoActividad(actor: AuthUser, unidadId: number, dto: CrearTipoActividadDto) {
    this.assertPuedeEditarUnidad(actor, unidadId);

    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true, activa: true },
    });
    if (!unidad || !unidad.activa) {
      throw new NotFoundException('La sección seleccionada no existe o está inactiva');
    }

    const existente = await this.prisma.tipoActividadPrograma.findFirst({
      where: {
        unidadId,
        nombre: { equals: dto.nombre, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existente) {
      throw new BadRequestException(`Ya existe un tipo de actividad llamado "${dto.nombre}"`);
    }

    return this.prisma.tipoActividadPrograma.create({
      data: {
        unidadId,
        nombre: dto.nombre,
        color: dto.color,
      },
      select: { id: true, unidadId: true, nombre: true, color: true },
    });
  }

  async actualizarTipoActividad(actor: AuthUser, id: number, dto: ActualizarTipoActividadDto) {
    const actual = await this.prisma.tipoActividadPrograma.findUnique({
      where: { id },
      select: { id: true, unidadId: true, nombre: true, color: true },
    });
    if (!actual) {
      throw new NotFoundException('Tipo de actividad no encontrado');
    }
    this.assertPuedeEditarUnidad(actor, actual.unidadId);

    if (dto.nombre !== undefined && dto.nombre.toLowerCase() !== actual.nombre.toLowerCase()) {
      const conflicto = await this.prisma.tipoActividadPrograma.findFirst({
        where: {
          unidadId: actual.unidadId,
          id: { not: id },
          nombre: { equals: dto.nombre, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (conflicto) {
        throw new BadRequestException(`Ya existe un tipo de actividad llamado "${dto.nombre}"`);
      }
    }

    return this.prisma.tipoActividadPrograma.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
        ...(dto.color !== undefined ? { color: dto.color } : {}),
      },
      select: { id: true, unidadId: true, nombre: true, color: true },
    });
  }

  async eliminarTipoActividad(actor: AuthUser, id: number) {
    const actual = await this.prisma.tipoActividadPrograma.findUnique({
      where: { id },
      select: { id: true, unidadId: true },
    });
    if (!actual) {
      throw new NotFoundException('Tipo de actividad no encontrado');
    }
    this.assertPuedeEditarUnidad(actor, actual.unidadId);
    await this.prisma.tipoActividadPrograma.delete({ where: { id } });
    return { ok: true, id };
  }

  // -------------------------------------------------------------
  // CICLOS DE PROGRAMA
  // -------------------------------------------------------------

  async listarCiclos(alcance: AlcanceAcceso, actor: AuthUser, query: ListarCiclosProgramaQueryDto) {
    this.assertNoPropio(alcance);
    if (query.unidadId !== undefined) {
      this.assertPuedeVerUnidad(alcance, query.unidadId);
    }

    const where: Prisma.CicloProgramaWhereInput = {
      ...(query.unidadId !== undefined
        ? { unidadId: query.unidadId }
        : alcance.tipo === 'UNIDAD'
          ? { unidadId: { in: alcance.unidadIds } }
          : {}),
      ...(query.cicloAnio !== undefined ? { cicloAnio: query.cicloAnio } : {}),
    };

    const ciclos = await this.prisma.cicloPrograma.findMany({
      where,
      include: {
        unidad: { select: { id: true, nombre: true, tipo: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        reuniones: {
          select: {
            id: true,
            estado: true,
            _count: { select: { bloques: true } },
          },
        },
      },
      orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
    });

    return ciclos.map((c) => {
      const totalReuniones = c.reuniones.length;
      const reunionesRealizadas = c.reuniones.filter(
        (r) => r.estado === EstadoPlanReunion.REALIZADA,
      ).length;
      const totalBloques = c.reuniones.reduce((acc, r) => acc + r._count.bloques, 0);
      return {
        id: c.id,
        unidadId: c.unidadId,
        unidad: c.unidad,
        cicloAnio: c.cicloAnio,
        titulo: c.titulo,
        objetivo: c.objetivo,
        marcoSimbolico: c.marcoSimbolico,
        fechaInicio: fechaADateIso(c.fechaInicio),
        fechaFin: fechaADateIso(c.fechaFin),
        estado: c.estado,
        creadoPor: c.creadoPor,
        totalReuniones,
        reunionesRealizadas,
        totalBloques,
        puedeEditar: this.puedeEditarUnidad(actor, c.unidadId),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    });
  }

  async obtenerCalendarioPropio(
    alcance: AlcanceAcceso,
    actor: AuthUser,
    unidadId: number,
    cicloAnio?: number,
  ) {
    this.assertPuedeVerUnidad(alcance, unidadId);

    const ciclos = await this.prisma.cicloPrograma.findMany({
      where: {
        unidadId,
        ...(cicloAnio !== undefined ? { cicloAnio } : {}),
      },
      orderBy: [{ fechaInicio: 'asc' }, { id: 'asc' }],
      include: {
        reuniones: {
          orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
          include: {
            bloques: {
              select: { id: true, duracionMinutos: true },
            },
          },
        },
      },
    });

    const reuniones = ciclos
      .flatMap((c) =>
        c.reuniones.map((r) => ({
          id: r.id,
          cicloProgramaId: c.id,
          cicloTitulo: c.titulo,
          cicloEstado: c.estado,
          fecha: fechaADateIso(r.fecha),
          horaInicio: r.horaInicio,
          horaFin: r.horaFin,
          titulo: r.titulo,
          estado: r.estado ?? EstadoPlanReunion.PLANIFICADA,
          lugar: r.lugar,
          objetivoReunion: r.objetivoReunion,
          materialesTraerFamilias: r.materialesTraerFamilias,
          bloquesCount: r.bloques.length,
          duracionTotalMinutos: r.bloques.reduce((acc, b) => acc + (b.duracionMinutos ?? 0), 0),
        })),
      )
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));

    return {
      unidadId,
      puedeEditar: this.puedeEditarUnidad(actor, unidadId),
      ciclos: ciclos.map((c) => ({
        id: c.id,
        titulo: c.titulo,
        estado: c.estado,
        fechaInicio: fechaADateIso(c.fechaInicio),
        fechaFin: fechaADateIso(c.fechaFin),
        marcoSimbolico: c.marcoSimbolico,
      })),
      reuniones,
    };
  }

  async obtenerCiclo(alcance: AlcanceAcceso, actor: AuthUser, id: number) {
    this.assertNoPropio(alcance);
    const ciclo = await this.prisma.cicloPrograma.findUnique({
      where: { id },
      include: {
        unidad: {
          select: {
            id: true,
            nombre: true,
            tipo: true,
            ramaId: true,
            rama: { select: { id: true, nombre: true } },
          },
        },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        reuniones: {
          orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
          include: {
            actividadCalendario: {
              select: { id: true, titulo: true, fechaInicio: true, fechaFin: true },
            },
            bloques: {
              orderBy: [{ orden: 'asc' }, { id: 'asc' }],
              include: BLOQUE_INCLUDE,
            },
          },
        },
      },
    });
    if (!ciclo) {
      throw new NotFoundException('Ciclo de programa no encontrado');
    }
    this.assertPuedeVerUnidad(alcance, ciclo.unidadId);

    return {
      id: ciclo.id,
      unidadId: ciclo.unidadId,
      unidad: ciclo.unidad,
      cicloAnio: ciclo.cicloAnio,
      titulo: ciclo.titulo,
      objetivo: ciclo.objetivo,
      marcoSimbolico: ciclo.marcoSimbolico,
      fechaInicio: fechaADateIso(ciclo.fechaInicio),
      fechaFin: fechaADateIso(ciclo.fechaFin),
      estado: ciclo.estado,
      creadoPor: ciclo.creadoPor,
      puedeEditar: this.puedeEditarUnidad(actor, ciclo.unidadId),
      reuniones: ciclo.reuniones.map((r) => this.mapearReunion(r)),
      createdAt: ciclo.createdAt,
      updatedAt: ciclo.updatedAt,
    };
  }

  async crearCiclo(actor: AuthUser, dto: CrearCicloProgramaDto) {
    this.assertPuedeEditarUnidad(actor, dto.unidadId);

    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: dto.unidadId },
      select: { id: true, activa: true, tipo: true },
    });
    if (!unidad || !unidad.activa) {
      throw new NotFoundException('La sección seleccionada no existe o está inactiva');
    }
    if (unidad.tipo === TipoUnidad.JEFATURA) {
      throw new BadRequestException('No se pueden crear ciclos de programa para Jefatura');
    }

    const fechaInicio = parsearDiaCalendario(dto.fechaInicio);
    const fechaFin = parsearDiaCalendario(dto.fechaFin);
    if (fechaInicio > fechaFin) {
      throw new BadRequestException('La fecha de inicio debe ser anterior o igual a la fecha de fin');
    }

    const generar = dto.generarSabados !== false;
    const sabados = generar ? calcularSabadosEntre(dto.fechaInicio, dto.fechaFin) : [];
    const horaInicio = dto.horaInicioDefecto ?? '14:30';
    const horaFin = dto.horaFinDefecto ?? '18:00';
    const lugar = dto.lugarDefecto ?? null;
    const titulosAsistencia =
      sabados.length > 0
        ? await obtenerTitulosAsistenciaPorFecha(this.prisma, dto.unidadId, sabados)
        : new Map<string, string>();

    const creado = await this.prisma.cicloPrograma.create({
      data: {
        unidadId: dto.unidadId,
        cicloAnio: dto.cicloAnio,
        titulo: dto.titulo,
        objetivo: dto.objetivo,
        marcoSimbolico: dto.marcoSimbolico ?? null,
        fechaInicio,
        fechaFin,
        estado: dto.estado ?? EstadoCicloPrograma.BORRADOR,
        creadoPorId: actor.sub,
        ...(sabados.length > 0
          ? {
              reuniones: {
                createMany: {
                  data: sabados.map((fecha) => ({
                    fecha,
                    horaInicio,
                    horaFin,
                    lugar,
                    titulo: titulosAsistencia.get(fechaADateIso(fecha)) ?? null,
                  })),
                },
              },
            }
          : {}),
      },
      include: { _count: { select: { reuniones: true } } },
    });

    return {
      id: creado.id,
      unidadId: creado.unidadId,
      cicloAnio: creado.cicloAnio,
      titulo: creado.titulo,
      objetivo: creado.objetivo,
      marcoSimbolico: creado.marcoSimbolico,
      fechaInicio: fechaADateIso(creado.fechaInicio),
      fechaFin: fechaADateIso(creado.fechaFin),
      estado: creado.estado,
      reunionesGeneradas: creado._count.reuniones,
    };
  }

  async duplicarCiclo(actor: AuthUser, cicloOrigenId: number, dto: DuplicarCicloProgramaDto) {
    const origen = await this.prisma.cicloPrograma.findUnique({
      where: { id: cicloOrigenId },
      include: {
        reuniones: {
          orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
          include: {
            bloques: {
              orderBy: [{ orden: 'asc' }, { id: 'asc' }],
              include: {
                responsables: {
                  select: { usuarioId: true, usuario: { select: { activo: true } } },
                },
                elementoInventario: { select: { id: true, activo: true } },
                recursoBiblioteca: { select: { id: true, activo: true } },
                hitoProgresion: {
                  select: { id: true, activo: true, etapa: { select: { activa: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!origen) {
      throw new NotFoundException('Ciclo de programa origen no encontrado');
    }
    this.assertPuedeEditarUnidad(actor, origen.unidadId);

    const fechaInicio = parsearDiaCalendario(dto.fechaInicio);
    const fechaFin = parsearDiaCalendario(dto.fechaFin);
    if (fechaInicio > fechaFin) {
      throw new BadRequestException('La fecha de inicio debe ser anterior o igual a la fecha de fin');
    }

    const sabados = calcularSabadosEntre(dto.fechaInicio, dto.fechaFin);
    const horaInicio = dto.horaInicioDefecto ?? origen.reuniones[0]?.horaInicio ?? '14:30';
    const horaFin = dto.horaFinDefecto ?? origen.reuniones[0]?.horaFin ?? '18:00';
    const lugar = dto.lugarDefecto ?? origen.reuniones[0]?.lugar ?? null;

    const ejecutarCopiaCiclo = async (db: typeof this.prisma) => {
      const nuevoCiclo = await db.cicloPrograma.create({
        data: {
          unidadId: origen.unidadId,
          cicloAnio: dto.cicloAnio,
          titulo: dto.titulo,
          objetivo: origen.objetivo,
          marcoSimbolico: origen.marcoSimbolico,
          fechaInicio,
          fechaFin,
          estado: EstadoCicloPrograma.BORRADOR,
          creadoPorId: actor.sub,
        },
      });

      const copiarBloques = dto.copiarBloques !== false;
      const titulosAsistencia = await obtenerTitulosAsistenciaPorFecha(db, origen.unidadId, sabados);
      let reunionesCreadas = 0;

      for (let i = 0; i < sabados.length; i++) {
        const reunionOrigen = origen.reuniones[i];
        const tituloOrigen = normalizarTituloActividad(reunionOrigen?.titulo);
        const titulo = tituloOrigen ?? titulosAsistencia.get(fechaADateIso(sabados[i])) ?? null;
        const creada = await db.planReunion.create({
          data: {
            cicloProgramaId: nuevoCiclo.id,
            fecha: sabados[i],
            horaInicio: reunionOrigen?.horaInicio ?? horaInicio,
            horaFin: reunionOrigen?.horaFin ?? horaFin,
            titulo,
            estado: EstadoPlanReunion.BORRADOR,
            objetivoReunion: reunionOrigen?.objetivoReunion ?? null,
            lugar: reunionOrigen?.lugar ?? lugar,
            materialesTraerFamilias: reunionOrigen?.materialesTraerFamilias ?? null,
          },
        });
        if (tituloOrigen !== null) {
          await sincronizarTituloHaciaAsistencia(db, origen.unidadId, sabados[i], tituloOrigen);
          await sincronizarTituloHaciaPrograma(db, origen.unidadId, sabados[i], tituloOrigen, creada.id);
        }
        reunionesCreadas++;

        if (copiarBloques && reunionOrigen?.bloques?.length) {
          for (let j = 0; j < reunionOrigen.bloques.length; j++) {
            const b = reunionOrigen.bloques[j];
            const respIds = b.responsables.length
              ? b.responsables
                  .filter((r) => !r.usuario || r.usuario.activo !== false)
                  .map((r) => r.usuarioId)
              : b.responsableId
                ? [b.responsableId]
                : [];
            const elementoInventarioId =
              b.elementoInventario?.activo === false ? null : b.elementoInventarioId;
            const recursoBibliotecaId =
              b.recursoBiblioteca?.activo === false ? null : b.recursoBibliotecaId;
            const hitoProgresionId =
              b.hitoProgresion?.activo === false || b.hitoProgresion?.etapa?.activa === false
                ? null
                : b.hitoProgresionId;
            await db.actividadPlanReunion.create({
              data: {
                planReunionId: creada.id,
                orden: j,
                tipo: b.tipo,
                tipoPersonalizadoId: b.tipoPersonalizadoId,
                titulo: b.titulo,
                descripcion: b.descripcion,
                duracionMinutos: b.duracionMinutos,
                responsableId: respIds[0] ?? null,
                encargadosTexto: b.encargadosTexto,
                materialesTexto: b.materialesTexto,
                elementoInventarioId,
                recursoBibliotecaId,
                hitoProgresionId,
                ...(respIds.length > 0
                  ? {
                      responsables: {
                        createMany: {
                          data: respIds.map((usuarioId) => ({ usuarioId })),
                          skipDuplicates: true,
                        },
                      },
                    }
                  : {}),
              },
            });
          }
        }
      }

      return {
        id: nuevoCiclo.id,
        reunionesGeneradas: reunionesCreadas,
      };
    };

    return this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutarCopiaCiclo(tx as typeof this.prisma))
      : ejecutarCopiaCiclo(this.prisma);
  }

  async actualizarCiclo(actor: AuthUser, id: number, dto: ActualizarCicloProgramaDto) {
    const actual = await this.obtenerCicloBase(id);
    this.assertPuedeEditarUnidad(actor, actual.unidadId);

    const nuevaInicio = dto.fechaInicio ? parsearDiaCalendario(dto.fechaInicio) : actual.fechaInicio;
    const nuevaFin = dto.fechaFin ? parsearDiaCalendario(dto.fechaFin) : actual.fechaFin;
    if (nuevaInicio > nuevaFin) {
      throw new BadRequestException('La fecha de inicio debe ser anterior o igual a la fecha de fin');
    }

    const actualizado = await this.prisma.cicloPrograma.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.objetivo !== undefined ? { objetivo: dto.objetivo } : {}),
        ...(dto.marcoSimbolico !== undefined ? { marcoSimbolico: dto.marcoSimbolico } : {}),
        ...(dto.fechaInicio !== undefined ? { fechaInicio: nuevaInicio } : {}),
        ...(dto.fechaFin !== undefined ? { fechaFin: nuevaFin } : {}),
        ...(dto.estado !== undefined ? { estado: dto.estado } : {}),
      },
    });

    return {
      id: actualizado.id,
      titulo: actualizado.titulo,
      objetivo: actualizado.objetivo,
      marcoSimbolico: actualizado.marcoSimbolico,
      fechaInicio: fechaADateIso(actualizado.fechaInicio),
      fechaFin: fechaADateIso(actualizado.fechaFin),
      estado: actualizado.estado,
    };
  }

  async eliminarCiclo(actor: AuthUser, id: number) {
    const actual = await this.obtenerCicloBase(id);
    this.assertPuedeEditarUnidad(actor, actual.unidadId);
    await this.prisma.cicloPrograma.delete({ where: { id } });
    return { ok: true, id };
  }

  // -------------------------------------------------------------
  // REUNIONES
  // -------------------------------------------------------------

  async crearReunion(actor: AuthUser, cicloId: number, dto: CrearPlanReunionDto) {
    const ciclo = await this.obtenerCicloBase(cicloId);
    this.assertPuedeEditarUnidad(actor, ciclo.unidadId);

    const fecha = parsearDiaCalendario(dto.fecha);
    const existente = await this.prisma.planReunion.findFirst({
      where: { cicloProgramaId: cicloId, fecha },
      select: { id: true },
    });
    if (existente) {
      throw new BadRequestException('Ya existe una reunión planificada para esa fecha en este ciclo');
    }

    const tituloDto = normalizarTituloActividad(dto.titulo);
    const ejecutarCreacion = async (db: typeof this.prisma) => {
      let tituloFinal = tituloDto;
      if (tituloFinal === null) {
        const fechaIso = fechaADateIso(fecha);
        const [titulosAsistencia, titulosPlan] = await Promise.all([
          obtenerTitulosAsistenciaPorFecha(db, ciclo.unidadId, [fecha]),
          obtenerTitulosPlanPorFecha(db, ciclo.unidadId, fecha),
        ]);
        tituloFinal = titulosAsistencia.get(fechaIso) ?? titulosPlan.get(fechaIso) ?? null;
      }

      const creada = await db.planReunion.create({
        data: {
          cicloProgramaId: cicloId,
          fecha,
          horaInicio: dto.horaInicio ?? '14:30',
          horaFin: dto.horaFin ?? '18:00',
          titulo: tituloFinal,
          estado: dto.estado ?? EstadoPlanReunion.PLANIFICADA,
          objetivoReunion: dto.objetivoReunion ?? null,
          lugar: dto.lugar ?? null,
          materialesTraerFamilias: dto.materialesTraerFamilias ?? null,
          evaluacion: dto.evaluacion ?? null,
        },
      });

      if (tituloDto !== null) {
        await sincronizarTituloHaciaAsistencia(db, ciclo.unidadId, fecha, tituloDto);
        await sincronizarTituloHaciaPrograma(db, ciclo.unidadId, fecha, tituloDto, creada.id);
      }

      return creada;
    };

    const creada = await (this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutarCreacion(tx as typeof this.prisma))
      : ejecutarCreacion(this.prisma));

    return this.mapearReunion({ ...creada, bloques: [] });
  }

  async actualizarReunion(actor: AuthUser, id: number, dto: ActualizarPlanReunionDto) {
    const actual = await this.obtenerReunionConCiclo(id);
    this.assertPuedeEditarUnidad(actor, actual.cicloPrograma.unidadId);

    const nuevaHoraInicio = dto.horaInicio ?? actual.horaInicio;
    const nuevaHoraFin = dto.horaFin ?? actual.horaFin;
    if (nuevaHoraInicio >= nuevaHoraFin) {
      throw new BadRequestException('La hora de fin debe ser posterior a la hora de inicio');
    }

    let nuevaFecha: Date | undefined;
    let cambioFecha = false;
    if (dto.fecha !== undefined) {
      nuevaFecha = parsearDiaCalendario(dto.fecha);
      if (fechaADateIso(nuevaFecha) !== fechaADateIso(actual.fecha)) {
        cambioFecha = true;
        const conflicto = await this.prisma.planReunion.findFirst({
          where: { cicloProgramaId: actual.cicloProgramaId, fecha: nuevaFecha, id: { not: id } },
          select: { id: true },
        });
        if (conflicto) {
          throw new BadRequestException('Ya existe una reunión planificada para esa fecha en este ciclo');
        }
      }
    }

    const fechaFinal = nuevaFecha ?? actual.fecha;
    const unidadId = actual.cicloPrograma.unidadId;

    const ejecutarActualizacion = async (db: typeof this.prisma) => {
      if (dto.titulo !== undefined) {
        const tituloNuevo = normalizarTituloActividad(dto.titulo);
        const actualizada = await db.planReunion.update({
          where: { id },
          data: {
            ...(nuevaFecha !== undefined ? { fecha: nuevaFecha } : {}),
            ...(dto.horaInicio !== undefined ? { horaInicio: dto.horaInicio } : {}),
            ...(dto.horaFin !== undefined ? { horaFin: dto.horaFin } : {}),
            titulo: tituloNuevo,
            ...(dto.estado !== undefined ? { estado: dto.estado } : {}),
            ...(dto.objetivoReunion !== undefined ? { objetivoReunion: dto.objetivoReunion } : {}),
            ...(dto.lugar !== undefined ? { lugar: dto.lugar } : {}),
            ...(dto.materialesTraerFamilias !== undefined
              ? { materialesTraerFamilias: dto.materialesTraerFamilias }
              : {}),
            ...(dto.evaluacion !== undefined ? { evaluacion: dto.evaluacion } : {}),
          },
        });
        await sincronizarTituloHaciaAsistencia(db, unidadId, fechaFinal, tituloNuevo);
        await sincronizarTituloHaciaPrograma(db, unidadId, fechaFinal, tituloNuevo, id);
        return actualizada;
      }

      let tituloAdoptado: string | undefined;
      const tituloActual = normalizarTituloActividad(actual.titulo);
      if (cambioFecha && tituloActual === null) {
        const fechaIso = fechaADateIso(fechaFinal);
        const [titulosAsistencia, titulosPlan] = await Promise.all([
          obtenerTitulosAsistenciaPorFecha(db, unidadId, [fechaFinal]),
          obtenerTitulosPlanPorFecha(db, unidadId, fechaFinal),
        ]);
        tituloAdoptado = titulosAsistencia.get(fechaIso) ?? titulosPlan.get(fechaIso) ?? undefined;
      }

      const actualizada = await db.planReunion.update({
        where: { id },
        data: {
          ...(nuevaFecha !== undefined ? { fecha: nuevaFecha } : {}),
          ...(dto.horaInicio !== undefined ? { horaInicio: dto.horaInicio } : {}),
          ...(dto.horaFin !== undefined ? { horaFin: dto.horaFin } : {}),
          ...(tituloAdoptado !== undefined ? { titulo: tituloAdoptado } : {}),
          ...(dto.estado !== undefined ? { estado: dto.estado } : {}),
          ...(dto.objetivoReunion !== undefined ? { objetivoReunion: dto.objetivoReunion } : {}),
          ...(dto.lugar !== undefined ? { lugar: dto.lugar } : {}),
          ...(dto.materialesTraerFamilias !== undefined
            ? { materialesTraerFamilias: dto.materialesTraerFamilias }
            : {}),
          ...(dto.evaluacion !== undefined ? { evaluacion: dto.evaluacion } : {}),
        },
      });

      if (cambioFecha && tituloActual !== null) {
        await sincronizarTituloHaciaAsistencia(db, unidadId, fechaFinal, tituloActual);
        await sincronizarTituloHaciaPrograma(db, unidadId, fechaFinal, tituloActual, id);
      }

      return actualizada;
    };

    const actualizada = await (this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutarActualizacion(tx as typeof this.prisma))
      : ejecutarActualizacion(this.prisma));

    return this.mapearReunion(actualizada);
  }

  async eliminarReunion(actor: AuthUser, id: number) {
    const actual = await this.obtenerReunionConCiclo(id);
    this.assertPuedeEditarUnidad(actor, actual.cicloPrograma.unidadId);
    await this.prisma.planReunion.delete({ where: { id } });
    return { ok: true, id };
  }

  async cargarPlantillaBaseReunion(actor: AuthUser, reunionId: number) {
    const reunion = await this.obtenerReunionConCiclo(reunionId);
    this.assertPuedeEditarUnidad(actor, reunion.cicloPrograma.unidadId);

    const ultimo = await this.prisma.actividadPlanReunion.findFirst({
      where: { planReunionId: reunionId },
      orderBy: { orden: 'desc' },
      select: { orden: true },
    });
    const baseOrden = (ultimo?.orden ?? -1) + 1;

    await this.prisma.actividadPlanReunion.createMany({
      data: PLANTILLA_BASE_SABADO.map((item, idx) => ({
        planReunionId: reunionId,
        orden: baseOrden + idx,
        tipo: item.tipo,
        titulo: item.titulo,
        descripcion: item.descripcion,
        duracionMinutos: item.duracionMinutos,
      })),
    });

    return { ok: true, agregadas: PLANTILLA_BASE_SABADO.length };
  }

  async copiarBloquesDesdeReunion(
    actor: AuthUser,
    reunionDestinoId: number,
    reunionOrigenId: number,
  ) {
    if (reunionDestinoId === reunionOrigenId) {
      throw new BadRequestException('Elegí una reunión distinta para copiar sus actividades');
    }
    const [destino, origen] = await Promise.all([
      this.obtenerReunionConCiclo(reunionDestinoId),
      this.prisma.planReunion.findUnique({
        where: { id: reunionOrigenId },
        include: {
          cicloPrograma: { select: { id: true, unidadId: true } },
          bloques: {
            orderBy: [{ orden: 'asc' }, { id: 'asc' }],
            include: {
              responsables: {
                select: { usuarioId: true, usuario: { select: { activo: true } } },
              },
              elementoInventario: { select: { id: true, activo: true } },
              recursoBiblioteca: { select: { id: true, activo: true } },
              hitoProgresion: {
                select: { id: true, activo: true, etapa: { select: { activa: true } } },
              },
            },
          },
        },
      }),
    ]);
    if (!origen) {
      throw new NotFoundException('La reunión de origen no existe');
    }
    const unidadId = destino.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadId);
    if (origen.cicloPrograma.unidadId !== unidadId) {
      throw new ForbiddenException('Solo podés copiar actividades de reuniones de la misma sección');
    }

    if (origen.bloques.length === 0) {
      throw new BadRequestException('La reunión elegida no tiene actividades para copiar');
    }

    const ejecutarCopiaBloques = async (db: typeof this.prisma) => {
      const ultimo = await db.actividadPlanReunion.findFirst({
        where: { planReunionId: reunionDestinoId },
        orderBy: { orden: 'desc' },
        select: { orden: true },
      });
      const baseOrden = (ultimo?.orden ?? -1) + 1;

      for (let i = 0; i < origen.bloques.length; i++) {
        const b = origen.bloques[i];
        const respIds = b.responsables.length
          ? b.responsables
              .filter((r) => !r.usuario || r.usuario.activo !== false)
              .map((r) => r.usuarioId)
          : b.responsableId
            ? [b.responsableId]
            : [];
        const elementoInventarioId =
          b.elementoInventario?.activo === false ? null : b.elementoInventarioId;
        const recursoBibliotecaId =
          b.recursoBiblioteca?.activo === false ? null : b.recursoBibliotecaId;
        const hitoProgresionId =
          b.hitoProgresion?.activo === false || b.hitoProgresion?.etapa?.activa === false
            ? null
            : b.hitoProgresionId;
        await db.actividadPlanReunion.create({
          data: {
            planReunionId: reunionDestinoId,
            orden: baseOrden + i,
            tipo: b.tipo,
            tipoPersonalizadoId: b.tipoPersonalizadoId,
            titulo: b.titulo,
            descripcion: b.descripcion,
            duracionMinutos: b.duracionMinutos,
            responsableId: respIds[0] ?? null,
            encargadosTexto: b.encargadosTexto,
            materialesTexto: b.materialesTexto,
            elementoInventarioId,
            recursoBibliotecaId,
            hitoProgresionId,
            ...(respIds.length > 0
              ? {
                  responsables: {
                    createMany: {
                      data: respIds.map((usuarioId) => ({ usuarioId })),
                      skipDuplicates: true,
                    },
                  },
                }
              : {}),
          },
        });
      }

      return { ok: true, copiadas: origen.bloques.length };
    };

    return this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutarCopiaBloques(tx as typeof this.prisma))
      : ejecutarCopiaBloques(this.prisma);
  }

  // -------------------------------------------------------------
  // BLOQUES / ACTIVIDADES
  // -------------------------------------------------------------

  private resolverResponsablesIds(dto: {
    responsableId?: number | null;
    responsablesIds?: number[];
  }): number[] | undefined {
    if (dto.responsablesIds !== undefined) {
      return [...new Set(dto.responsablesIds.filter((id) => Number.isInteger(id) && id > 0))];
    }
    if (dto.responsableId !== undefined) {
      return dto.responsableId != null ? [dto.responsableId] : [];
    }
    return undefined;
  }

  async crearBloque(actor: AuthUser, reunionId: number, dto: CrearBloqueProgramaDto) {
    const reunion = await this.obtenerReunionConCiclo(reunionId);
    this.assertPuedeEditarUnidad(actor, reunion.cicloPrograma.unidadId);
    await this.validarReferenciasBloque(reunion.cicloPrograma.unidadId, dto);

    const ultimo = await this.prisma.actividadPlanReunion.findFirst({
      where: { planReunionId: reunionId },
      orderBy: { orden: 'desc' },
      select: { orden: true },
    });
    const orden = (ultimo?.orden ?? -1) + 1;
    const respIds = this.resolverResponsablesIds(dto) ?? [];

    const creado = await this.prisma.actividadPlanReunion.create({
      data: {
        planReunionId: reunionId,
        orden,
        tipo: dto.tipo ?? TipoBloquePrograma.JUEGO,
        tipoPersonalizadoId: dto.tipoPersonalizadoId ?? null,
        titulo: dto.titulo,
        descripcion: dto.descripcion ?? null,
        duracionMinutos: dto.duracionMinutos,
        responsableId: respIds[0] ?? null,
        encargadosTexto: dto.encargadosTexto ?? null,
        materialesTexto: dto.materialesTexto ?? null,
        elementoInventarioId: dto.elementoInventarioId ?? null,
        recursoBibliotecaId: dto.recursoBibliotecaId ?? null,
        hitoProgresionId: dto.hitoProgresionId ?? null,
        ...(respIds.length > 0
          ? {
              responsables: {
                createMany: {
                  data: respIds.map((usuarioId) => ({ usuarioId })),
                  skipDuplicates: true,
                },
              },
            }
          : {}),
      },
      include: BLOQUE_INCLUDE,
    });

    return this.mapearBloque(creado);
  }

  async actualizarBloque(actor: AuthUser, id: number, dto: ActualizarBloqueProgramaDto) {
    const actual = await this.obtenerBloqueConContexto(id);
    const unidadId = actual.planReunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadId);
    await this.validarReferenciasBloque(unidadId, dto);

    const respIds = this.resolverResponsablesIds(dto);

    const actualizado = await this.prisma.actividadPlanReunion.update({
      where: { id },
      data: {
        ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
        ...(dto.tipoPersonalizadoId !== undefined
          ? { tipoPersonalizadoId: dto.tipoPersonalizadoId }
          : {}),
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
        ...(dto.duracionMinutos !== undefined ? { duracionMinutos: dto.duracionMinutos } : {}),
        ...(respIds !== undefined ? { responsableId: respIds[0] ?? null } : {}),
        ...(dto.encargadosTexto !== undefined ? { encargadosTexto: dto.encargadosTexto } : {}),
        ...(dto.materialesTexto !== undefined ? { materialesTexto: dto.materialesTexto } : {}),
        ...(dto.elementoInventarioId !== undefined
          ? { elementoInventarioId: dto.elementoInventarioId }
          : {}),
        ...(dto.recursoBibliotecaId !== undefined
          ? { recursoBibliotecaId: dto.recursoBibliotecaId }
          : {}),
        ...(dto.hitoProgresionId !== undefined ? { hitoProgresionId: dto.hitoProgresionId } : {}),
        ...(respIds !== undefined
          ? {
              responsables: {
                deleteMany: {},
                ...(respIds.length > 0
                  ? {
                      createMany: {
                        data: respIds.map((usuarioId) => ({ usuarioId })),
                        skipDuplicates: true,
                      },
                    }
                  : {}),
              },
            }
          : {}),
      },
      include: BLOQUE_INCLUDE,
    });

    return this.mapearBloque(actualizado);
  }

  async duplicarBloque(actor: AuthUser, id: number) {
    const actual = await this.obtenerBloqueConContexto(id);
    this.assertPuedeEditarUnidad(actor, actual.planReunion.cicloPrograma.unidadId);

    const respIds = actual.responsables.length
      ? actual.responsables.map((r) => r.usuarioId)
      : actual.responsableId
        ? [actual.responsableId]
        : [];

    const copia = await this.prisma.$transaction(async (tx) => {
      await tx.actividadPlanReunion.updateMany({
        where: {
          planReunionId: actual.planReunionId,
          orden: { gt: actual.orden },
        },
        data: { orden: { increment: 1 } },
      });

      return tx.actividadPlanReunion.create({
        data: {
          planReunionId: actual.planReunionId,
          orden: actual.orden + 1,
          tipo: actual.tipo,
          tipoPersonalizadoId: actual.tipoPersonalizadoId,
          titulo: `${actual.titulo} (copia)`.slice(0, 160),
          descripcion: actual.descripcion,
          duracionMinutos: actual.duracionMinutos,
          responsableId: respIds[0] ?? null,
          encargadosTexto: actual.encargadosTexto,
          materialesTexto: actual.materialesTexto,
          elementoInventarioId: actual.elementoInventarioId,
          recursoBibliotecaId: actual.recursoBibliotecaId,
          hitoProgresionId: actual.hitoProgresionId,
          ...(respIds.length > 0
            ? {
                responsables: {
                  createMany: {
                    data: respIds.map((usuarioId) => ({ usuarioId })),
                    skipDuplicates: true,
                  },
                },
              }
            : {}),
        },
        include: BLOQUE_INCLUDE,
      });
    });

    return this.mapearBloque(copia);
  }

  async eliminarBloque(actor: AuthUser, id: number) {
    const actual = await this.obtenerBloqueConContexto(id);
    this.assertPuedeEditarUnidad(actor, actual.planReunion.cicloPrograma.unidadId);
    await this.prisma.actividadPlanReunion.delete({ where: { id } });
    return { ok: true, id };
  }

  async reordenarBloques(actor: AuthUser, reunionId: number, ordenIds: number[]) {
    const reunion = await this.obtenerReunionConCiclo(reunionId);
    this.assertPuedeEditarUnidad(actor, reunion.cicloPrograma.unidadId);

    const existentes = await this.prisma.actividadPlanReunion.findMany({
      where: { planReunionId: reunionId },
      select: { id: true },
    });
    const setExistentes = new Set(existentes.map((b) => b.id));
    if (ordenIds.some((id) => !setExistentes.has(id))) {
      throw new BadRequestException('Una o más actividades no pertenecen a esta reunión');
    }

    const faltantes = existentes.map((b) => b.id).filter((id) => !ordenIds.includes(id));
    const ordenFinal = [...ordenIds, ...faltantes];

    await this.prisma.$transaction(
      ordenFinal.map((id, idx) =>
        this.prisma.actividadPlanReunion.update({
          where: { id },
          data: { orden: idx },
        }),
      ),
    );

    return { ok: true, ordenIds: ordenFinal };
  }

  // -------------------------------------------------------------
  // INTEGRACIONES (INVENTARIO, AVISOS) — CALENDARIO PROPIO INDEPENDIENTE
  // -------------------------------------------------------------

  async mandarBloqueAInventario(
    actor: AuthUser,
    bloqueId: number,
    dto: MandarBloqueInventarioDto,
  ) {
    const bloque = await this.obtenerBloqueConContexto(bloqueId);
    const unidadSeccionId = bloque.planReunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadSeccionId);

    const alcanceInventario = resolverAlcance(actor, 'inventario.editar');
    if (
      !alcanceInventario ||
      alcanceInventario.tipo === 'PROPIO' ||
      (alcanceInventario.tipo === 'UNIDAD' && !alcanceInventario.unidadIds.includes(unidadSeccionId))
    ) {
      throw new ForbiddenException('No tenés permiso para crear necesidades en inventario');
    }

    const unidadDestinoId = dto.ambito === 'GRUPO' ? null : unidadSeccionId;
    const elementoId =
      bloque.elementoInventario && bloque.elementoInventario.unidadId === unidadDestinoId
        ? bloque.elementoInventario.id
        : null;

    const fechaIso = fechaADateIso(bloque.planReunion.fecha);
    const tituloParte = bloque.planReunion.titulo ? ` · ${bloque.planReunion.titulo}` : '';
    const contexto = `Desde Programa: "${bloque.planReunion.cicloPrograma.titulo}"${tituloParte} (${fechaIso})`;
    const notasFinal = dto.notas?.trim() ? `${dto.notas.trim()}\n${contexto}` : contexto;

    return this.prisma.necesidadInventario.create({
      data: {
        unidadId: unidadDestinoId,
        elementoId,
        tipo: dto.tipo,
        titulo: dto.titulo,
        cantidad: dto.cantidad,
        prioridad: dto.prioridad,
        notas: notasFinal.slice(0, 600),
        creadoPorId: actor.sub,
      },
    });
  }

  async avisarFamiliasReunion(
    actor: AuthUser,
    reunionId: number,
    dto: AvisarFamiliasReunionDto,
  ) {
    const reunion = await this.obtenerReunionConCiclo(reunionId);
    const unidadId = reunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadId);

    const alcanceAvisos = resolverAlcance(actor, 'avisos.editar');
    if (
      !alcanceAvisos ||
      alcanceAvisos.tipo === 'PROPIO' ||
      (alcanceAvisos.tipo === 'UNIDAD' && !alcanceAvisos.unidadIds.includes(unidadId))
    ) {
      throw new ForbiddenException('No tenés permiso para enviar avisos a las familias de esta sección');
    }

    return this.avisos.crear(
      alcanceAvisos,
      actor,
      {
        titulo: dto.titulo,
        mensaje: dto.mensaje,
        prioridad: 'NORMAL',
        destinatarioTipo: dto.destinatarioTipo,
        unidadId,
        enviarPush: dto.enviarPush ?? true,
        enviarEmail: dto.enviarEmail ?? false,
      },
    );
  }
}
