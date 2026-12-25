import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  EstadoCicloPrograma,
  TipoActividadCalendario,
  TipoBloquePrograma,
  TipoUnidad,
  type Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import { asignacionOtorgaPermiso } from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { parsearDiaCalendario } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ActualizarBloqueProgramaDto,
  ActualizarCicloProgramaDto,
  ActualizarPlanReunionDto,
  AvisarFamiliasReunionDto,
  CrearBloqueProgramaDto,
  CrearCicloProgramaDto,
  CrearPlanReunionDto,
  ListarCiclosProgramaQueryDto,
  MandarBloqueInventarioDto,
} from './programa.dto.js';

const DIA_MS = 24 * 60 * 60 * 1000;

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

  private assertNoPropio(alcance: AlcanceAcceso): asserts alcance is Exclude<AlcanceAcceso, { tipo: 'PROPIO' }> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permiso para acceder al programa de rama');
    }
  }

  private async validarReferenciasBloque(
    unidadId: number,
    dto: {
      responsableId?: number | null;
      elementoInventarioId?: number | null;
      recursoBibliotecaId?: number | null;
      hitoProgresionId?: number | null;
    },
  ): Promise<void> {
    if (dto.responsableId != null) {
      const resp = await this.prisma.usuario.findFirst({
        where: {
          id: dto.responsableId,
          activo: true,
          asignaciones: { some: { activo: true, unidadId } },
        },
        select: { id: true },
      });
      if (!resp) {
        throw new BadRequestException('El encargado seleccionado no está activo en esta sección');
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
    return {
      id: b.id,
      planReunionId: b.planReunionId,
      orden: b.orden,
      tipo: b.tipo,
      titulo: b.titulo,
      descripcion: b.descripcion,
      duracionMinutos: b.duracionMinutos,
      responsableId: b.responsableId,
      responsable: b.responsable ?? null,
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

  async obtenerRecursosIntegracion(alcance: AlcanceAcceso, unidadId: number) {
    this.assertPuedeVerUnidad(alcance, unidadId);
    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true, ramaId: true },
    });
    if (!unidad) {
      throw new NotFoundException('Sección no encontrada');
    }

    const [educadores, elementosInventario, recursosBiblioteca, hitosProgresion] =
      await Promise.all([
        this.prisma.usuario.findMany({
          where: {
            activo: true,
            tipoMiembro: 'EDUCADOR',
            asignaciones: { some: { activo: true, unidadId } },
          },
          select: { id: true, nombre: true, apellido: true },
          orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        }),
        this.prisma.elementoInventario.findMany({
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
        }),
        this.prisma.recursoBiblioteca.findMany({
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
        }),
        unidad.ramaId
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
      ]);

    return {
      educadores,
      elementosInventario,
      recursosBiblioteca,
      hitosProgresion,
    };
  }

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
            actividadCalendarioId: true,
            _count: { select: { bloques: true } },
          },
        },
      },
      orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
    });

    return ciclos.map((c) => {
      const totalReuniones = c.reuniones.length;
      const publicadasCalendario = c.reuniones.filter((r) => r.actividadCalendarioId != null).length;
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
        publicadasCalendario,
        totalBloques,
        puedeEditar: this.puedeEditarUnidad(actor, c.unidadId),
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      };
    });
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
              include: {
                responsable: { select: { id: true, nombre: true, apellido: true } },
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
              },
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
      select: { id: true, activa: true },
    });
    if (!unidad || !unidad.activa) {
      throw new NotFoundException('La sección seleccionada no existe o está inactiva');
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
                  data: sabados.map((fecha, idx) => ({
                    fecha,
                    horaInicio,
                    horaFin,
                    lugar,
                    titulo: `Reunión #${idx + 1}`,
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

    const creada = await this.prisma.planReunion.create({
      data: {
        cicloProgramaId: cicloId,
        fecha,
        horaInicio: dto.horaInicio ?? '14:30',
        horaFin: dto.horaFin ?? '18:00',
        titulo: dto.titulo,
        objetivoReunion: dto.objetivoReunion ?? null,
        lugar: dto.lugar ?? null,
        materialesTraerFamilias: dto.materialesTraerFamilias ?? null,
        evaluacion: dto.evaluacion ?? null,
      },
    });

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
    if (dto.fecha !== undefined) {
      nuevaFecha = parsearDiaCalendario(dto.fecha);
      if (fechaADateIso(nuevaFecha) !== fechaADateIso(actual.fecha)) {
        const conflicto = await this.prisma.planReunion.findFirst({
          where: { cicloProgramaId: actual.cicloProgramaId, fecha: nuevaFecha, id: { not: id } },
          select: { id: true },
        });
        if (conflicto) {
          throw new BadRequestException('Ya existe una reunión planificada para esa fecha en este ciclo');
        }
      }
    }

    const actualizada = await this.prisma.planReunion.update({
      where: { id },
      data: {
        ...(nuevaFecha !== undefined ? { fecha: nuevaFecha } : {}),
        ...(dto.horaInicio !== undefined ? { horaInicio: dto.horaInicio } : {}),
        ...(dto.horaFin !== undefined ? { horaFin: dto.horaFin } : {}),
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.objetivoReunion !== undefined ? { objetivoReunion: dto.objetivoReunion } : {}),
        ...(dto.lugar !== undefined ? { lugar: dto.lugar } : {}),
        ...(dto.materialesTraerFamilias !== undefined
          ? { materialesTraerFamilias: dto.materialesTraerFamilias }
          : {}),
        ...(dto.evaluacion !== undefined ? { evaluacion: dto.evaluacion } : {}),
      },
    });

    return this.mapearReunion(actualizada);
  }

  async eliminarReunion(actor: AuthUser, id: number) {
    const actual = await this.obtenerReunionConCiclo(id);
    this.assertPuedeEditarUnidad(actor, actual.cicloPrograma.unidadId);
    await this.prisma.planReunion.delete({ where: { id } });
    return { ok: true, id };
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

    const creado = await this.prisma.actividadPlanReunion.create({
      data: {
        planReunionId: reunionId,
        orden,
        tipo: dto.tipo ?? TipoBloquePrograma.JUEGO,
        titulo: dto.titulo,
        descripcion: dto.descripcion ?? null,
        duracionMinutos: dto.duracionMinutos,
        responsableId: dto.responsableId ?? null,
        encargadosTexto: dto.encargadosTexto ?? null,
        materialesTexto: dto.materialesTexto ?? null,
        elementoInventarioId: dto.elementoInventarioId ?? null,
        recursoBibliotecaId: dto.recursoBibliotecaId ?? null,
        hitoProgresionId: dto.hitoProgresionId ?? null,
      },
      include: {
        responsable: { select: { id: true, nombre: true, apellido: true } },
        elementoInventario: {
          select: { id: true, nombre: true, categoria: true, cantidad: true, estado: true, unidadId: true },
        },
        recursoBiblioteca: {
          select: { id: true, titulo: true, categoria: true, tipo: true, urlExterna: true, archivoId: true },
        },
        hitoProgresion: {
          select: { id: true, titulo: true, areaCrecimiento: true, etapa: { select: { id: true, nombre: true, color: true } } },
        },
      },
    });

    return this.mapearBloque(creado);
  }

  async actualizarBloque(actor: AuthUser, id: number, dto: ActualizarBloqueProgramaDto) {
    const actual = await this.obtenerBloqueConContexto(id);
    const unidadId = actual.planReunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadId);
    await this.validarReferenciasBloque(unidadId, dto);

    const actualizado = await this.prisma.actividadPlanReunion.update({
      where: { id },
      data: {
        ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
        ...(dto.duracionMinutos !== undefined ? { duracionMinutos: dto.duracionMinutos } : {}),
        ...(dto.responsableId !== undefined ? { responsableId: dto.responsableId } : {}),
        ...(dto.encargadosTexto !== undefined ? { encargadosTexto: dto.encargadosTexto } : {}),
        ...(dto.materialesTexto !== undefined ? { materialesTexto: dto.materialesTexto } : {}),
        ...(dto.elementoInventarioId !== undefined
          ? { elementoInventarioId: dto.elementoInventarioId }
          : {}),
        ...(dto.recursoBibliotecaId !== undefined
          ? { recursoBibliotecaId: dto.recursoBibliotecaId }
          : {}),
        ...(dto.hitoProgresionId !== undefined ? { hitoProgresionId: dto.hitoProgresionId } : {}),
      },
      include: {
        responsable: { select: { id: true, nombre: true, apellido: true } },
        elementoInventario: {
          select: { id: true, nombre: true, categoria: true, cantidad: true, estado: true, unidadId: true },
        },
        recursoBiblioteca: {
          select: { id: true, titulo: true, categoria: true, tipo: true, urlExterna: true, archivoId: true },
        },
        hitoProgresion: {
          select: { id: true, titulo: true, areaCrecimiento: true, etapa: { select: { id: true, nombre: true, color: true } } },
        },
      },
    });

    return this.mapearBloque(actualizado);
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

  private construirDescripcionCalendario(reunion: {
    objetivoReunion: string | null;
    materialesTraerFamilias: string | null;
    cicloPrograma: { titulo: string };
  }): string {
    const lineas: string[] = [`Ciclo: ${reunion.cicloPrograma.titulo}`];
    if (reunion.objetivoReunion?.trim()) {
      lineas.push(`Objetivo: ${reunion.objetivoReunion.trim()}`);
    }
    if (reunion.materialesTraerFamilias?.trim()) {
      lineas.push(`Traer: ${reunion.materialesTraerFamilias.trim()}`);
    }
    return lineas.join('\n');
  }

  async publicarReunionEnCalendario(actor: AuthUser, reunionId: number) {
    const reunion = await this.obtenerReunionConCiclo(reunionId);
    const unidadId = reunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadId);

    const fechaIso = fechaADateIso(reunion.fecha);
    const fechaInicio = new Date(`${fechaIso}T${reunion.horaInicio}:00-03:00`);
    const fechaFin = new Date(`${fechaIso}T${reunion.horaFin}:00-03:00`);
    const descripcion = this.construirDescripcionCalendario(reunion);

    if (reunion.actividadCalendarioId != null) {
      const actualizada = await this.prisma.actividadCalendario.update({
        where: { id: reunion.actividadCalendarioId },
        data: {
          titulo: reunion.titulo,
          descripcion,
          tipo: TipoActividadCalendario.REUNION_ESPECIAL,
          fechaInicio,
          fechaFin,
          todoElDia: false,
          lugar: reunion.lugar,
          unidadId,
          destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        },
        select: { id: true, titulo: true, fechaInicio: true, fechaFin: true },
      });
      return { accion: 'ACTUALIZADA' as const, actividadCalendario: actualizada };
    }

    const creada = await this.prisma.actividadCalendario.create({
      data: {
        titulo: reunion.titulo,
        descripcion,
        tipo: TipoActividadCalendario.REUNION_ESPECIAL,
        fechaInicio,
        fechaFin,
        todoElDia: false,
        lugar: reunion.lugar,
        unidadId,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        creadoPorUsuarioId: actor.sub,
      },
      select: { id: true, titulo: true, fechaInicio: true, fechaFin: true },
    });

    await this.prisma.planReunion.update({
      where: { id: reunionId },
      data: { actividadCalendarioId: creada.id },
    });

    return { accion: 'CREADA' as const, actividadCalendario: creada };
  }

  async publicarCicloEnCalendario(actor: AuthUser, cicloId: number) {
    const ciclo = await this.obtenerCicloBase(cicloId);
    this.assertPuedeEditarUnidad(actor, ciclo.unidadId);

    const reuniones = await this.prisma.planReunion.findMany({
      where: { cicloProgramaId: cicloId },
      select: { id: true },
      orderBy: { fecha: 'asc' },
    });

    let publicadas = 0;
    let actualizadas = 0;
    for (const r of reuniones) {
      const res = await this.publicarReunionEnCalendario(actor, r.id);
      if (res.accion === 'CREADA') publicadas++;
      else actualizadas++;
    }

    return { publicadas, actualizadas, total: reuniones.length };
  }

  async mandarBloqueAInventario(
    actor: AuthUser,
    bloqueId: number,
    dto: MandarBloqueInventarioDto,
  ) {
    const bloque = await this.obtenerBloqueConContexto(bloqueId);
    const unidadSeccionId = bloque.planReunion.cicloPrograma.unidadId;
    this.assertPuedeEditarUnidad(actor, unidadSeccionId);

    const unidadDestinoId = dto.ambito === 'GRUPO' ? null : unidadSeccionId;
    const elementoId =
      bloque.elementoInventario && bloque.elementoInventario.unidadId === unidadDestinoId
        ? bloque.elementoInventario.id
        : null;

    const fechaIso = fechaADateIso(bloque.planReunion.fecha);
    const contexto = `Desde Programa: "${bloque.planReunion.cicloPrograma.titulo}" · ${bloque.planReunion.titulo} (${fechaIso})`;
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

    return this.avisos.crear(
      { tipo: 'UNIDAD', unidadIds: [unidadId], usuarioIdPropio: actor.sub },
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
