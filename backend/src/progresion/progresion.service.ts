import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoProgresoMiembro, TipoUnidad } from '@prisma/client';
import { resolverAlcance } from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { hoyUtc, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { esCartaValida, esDesafioValido } from './cartas-exploracion.catalogo.js';
import type {
  ActualizarCartaMiembroDto,
  ActualizarDesafioCartaDto,
  ActualizarProgresoMiembroDto,
  CrearEtapaProgresionDto,
  CrearHitoProgresionDto,
  EditarEtapaProgresionDto,
  EditarHitoProgresionDto,
  ListarCatalogoProgresionQueryDto,
} from './progresion.dto.js';

@Injectable()
export class ProgresionService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertPuedeGestionarRama(alcance: AlcanceAcceso, ramaId: number): Promise<void> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para administrar el catálogo de progresión');
    }
    if (alcance.tipo === 'GLOBAL') return;

    const unidadEnRama = await this.prisma.unidadOrganizativa.findFirst({
      where: { id: { in: alcance.unidadIds }, ramaId },
      select: { id: true },
    });
    if (!unidadEnRama) {
      throw new ForbiddenException('Solo podés administrar etapas e hitos de tu propia rama');
    }
  }

  private assertMiembroEnAlcance(
    alcance: AlcanceAcceso,
    unidadesMiembro: readonly number[],
  ): void {
    if (alcance.tipo === 'GLOBAL') return;
    if (alcance.tipo === 'UNIDAD') {
      if (unidadesMiembro.some((id) => alcance.unidadIds.includes(id))) return;
    }
    throw new ForbiddenException('Este miembro está fuera de tu alcance');
  }

  // ---------------- Catálogo de Etapas e Hitos ----------------

  async listarCatalogo(actor: AuthUser, q: ListarCatalogoProgresionQueryDto) {
    const soloActivas = !q.incluirInactivas;
    const alcanceEdicion = resolverAlcance(actor, 'progresion.editar');
    let ramasEditablesIds: Set<number> | null = null;
    if (alcanceEdicion?.tipo === 'UNIDAD') {
      const unidades = await this.prisma.unidadOrganizativa.findMany({
        where: { id: { in: alcanceEdicion.unidadIds }, ramaId: { not: null } },
        select: { ramaId: true },
      });
      ramasEditablesIds = new Set(
        unidades.map((u) => u.ramaId).filter((id): id is number => id !== null),
      );
    }

    const ramas = await this.prisma.rama.findMany({
      where: {
        ...(q.ramaId ? { id: q.ramaId } : {}),
        ...(soloActivas ? { activa: true } : {}),
      },
      orderBy: [{ ordenProgresion: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        nombre: true,
        ordenProgresion: true,
        activa: true,
        etapasProgresion: {
          where: soloActivas ? { activa: true } : {},
          orderBy: [{ orden: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            ramaId: true,
            nombre: true,
            descripcion: true,
            orden: true,
            color: true,
            activa: true,
            hitos: {
              where: soloActivas ? { activo: true } : {},
              orderBy: [{ orden: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                etapaId: true,
                titulo: true,
                areaCrecimiento: true,
                descripcion: true,
                orden: true,
                activo: true,
              },
            },
          },
        },
      },
    });

    return ramas.map((r) => ({
      ...r,
      puedeEditar:
        alcanceEdicion?.tipo === 'GLOBAL' ||
        (alcanceEdicion?.tipo === 'UNIDAD' && Boolean(ramasEditablesIds?.has(r.id))),
    }));
  }

  async crearEtapa(alcance: AlcanceAcceso, dto: CrearEtapaProgresionDto) {
    await this.assertPuedeGestionarRama(alcance, dto.ramaId);
    const rama = await this.prisma.rama.findUnique({
      where: { id: dto.ramaId },
      select: { id: true },
    });
    if (!rama) throw new BadRequestException('La rama seleccionada no existe');

    return this.prisma.etapaProgresion.create({
      data: {
        ramaId: dto.ramaId,
        nombre: dto.nombre,
        descripcion: dto.descripcion?.trim() || null,
        orden: dto.orden,
        color: dto.color?.trim() || null,
        activa: true,
      },
    });
  }

  async editarEtapa(alcance: AlcanceAcceso, id: number, dto: EditarEtapaProgresionDto) {
    const existente = await this.prisma.etapaProgresion.findUnique({ where: { id } });
    if (!existente) throw new NotFoundException('Etapa de progresión no encontrada');
    await this.assertPuedeGestionarRama(alcance, existente.ramaId);

    return this.prisma.etapaProgresion.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
        ...(dto.orden !== undefined ? { orden: dto.orden } : {}),
        ...(dto.color !== undefined ? { color: dto.color?.trim() || null } : {}),
        ...(dto.activa !== undefined ? { activa: dto.activa } : {}),
      },
    });
  }

  async eliminarEtapa(alcance: AlcanceAcceso, id: number) {
    const existente = await this.prisma.etapaProgresion.findUnique({ where: { id } });
    if (!existente) throw new NotFoundException('Etapa de progresión no encontrada');
    await this.assertPuedeGestionarRama(alcance, existente.ramaId);

    await this.prisma.etapaProgresion.delete({ where: { id } });
    return { id, eliminada: true };
  }

  async crearHito(alcance: AlcanceAcceso, dto: CrearHitoProgresionDto) {
    const etapa = await this.prisma.etapaProgresion.findUnique({
      where: { id: dto.etapaId },
      select: { id: true, ramaId: true },
    });
    if (!etapa) throw new BadRequestException('La etapa seleccionada no existe');
    await this.assertPuedeGestionarRama(alcance, etapa.ramaId);

    return this.prisma.hitoProgresion.create({
      data: {
        etapaId: dto.etapaId,
        titulo: dto.titulo,
        areaCrecimiento: dto.areaCrecimiento?.trim() || null,
        descripcion: dto.descripcion?.trim() || null,
        orden: dto.orden,
        activo: true,
      },
    });
  }

  async editarHito(alcance: AlcanceAcceso, id: number, dto: EditarHitoProgresionDto) {
    const existente = await this.prisma.hitoProgresion.findUnique({
      where: { id },
      include: { etapa: { select: { ramaId: true } } },
    });
    if (!existente) throw new NotFoundException('Hito de progresión no encontrado');
    await this.assertPuedeGestionarRama(alcance, existente.etapa.ramaId);

    return this.prisma.hitoProgresion.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.areaCrecimiento !== undefined
          ? { areaCrecimiento: dto.areaCrecimiento?.trim() || null }
          : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
        ...(dto.orden !== undefined ? { orden: dto.orden } : {}),
        ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
      },
    });
  }

  async eliminarHito(alcance: AlcanceAcceso, id: number) {
    const existente = await this.prisma.hitoProgresion.findUnique({
      where: { id },
      include: { etapa: { select: { ramaId: true } } },
    });
    if (!existente) throw new NotFoundException('Hito de progresión no encontrado');
    await this.assertPuedeGestionarRama(alcance, existente.etapa.ramaId);

    await this.prisma.hitoProgresion.delete({ where: { id } });
    return { id, eliminado: true };
  }

  // ---------------- Progresión por Miembro ----------------

  async obtenerProgresoMiembro(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number) {
    const miembro = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        tipoMiembro: true,
        asignaciones: {
          where: { activo: true },
          orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
          select: {
            unidadId: true,
            unidad: {
              select: {
                id: true,
                nombre: true,
                tipo: true,
                ramaId: true,
                rama: { select: { id: true, nombre: true, ordenProgresion: true } },
              },
            },
          },
        },
      },
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado');

    const unidadesMiembro = miembro.asignaciones.map((a) => a.unidadId);
    if (usuarioId !== actor.sub) {
      this.assertMiembroEnAlcance(alcance, unidadesMiembro);
    }

    const asigRama = miembro.asignaciones.find(
      (a) => a.unidad.tipo === TipoUnidad.SECCION_RAMA && a.unidad.rama !== null,
    );
    const ramaActual = asigRama?.unidad.rama ?? null;

    const progresosGuardados = await this.prisma.progresoMiembro.findMany({
      where: { usuarioId },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
        hito: {
          select: {
            id: true,
            etapa: { select: { ramaId: true } },
          },
        },
      },
    });

    const progresoPorHito = new Map(progresosGuardados.map((p) => [p.hitoId, p]));
    const ramaIdsConDatos = new Set<number>();
    if (ramaActual) ramaIdsConDatos.add(ramaActual.id);
    for (const p of progresosGuardados) {
      ramaIdsConDatos.add(p.hito.etapa.ramaId);
    }

    const ramasDb =
      ramaIdsConDatos.size > 0
        ? await this.prisma.rama.findMany({
            where: { id: { in: [...ramaIdsConDatos] } },
            orderBy: [{ ordenProgresion: 'desc' }, { id: 'asc' }],
            select: {
              id: true,
              nombre: true,
              ordenProgresion: true,
              etapasProgresion: {
                orderBy: [{ orden: 'asc' }, { id: 'asc' }],
                select: {
                  id: true,
                  nombre: true,
                  descripcion: true,
                  orden: true,
                  color: true,
                  activa: true,
                  hitos: {
                    orderBy: [{ orden: 'asc' }, { id: 'asc' }],
                    select: {
                      id: true,
                      titulo: true,
                      areaCrecimiento: true,
                      descripcion: true,
                      orden: true,
                      activo: true,
                    },
                  },
                },
              },
            },
          })
        : [];

    const ramas = ramasDb.map((r) => {
      const esActual = ramaActual?.id === r.id;
      const etapas = r.etapasProgresion
        .filter((e) => e.activa || e.hitos.some((h) => progresoPorHito.has(h.id)))
        .map((e) => {
          const hitos = e.hitos
            .filter((h) => h.activo || progresoPorHito.has(h.id))
            .map((h) => {
              const reg = progresoPorHito.get(h.id);
              return {
                id: h.id,
                titulo: h.titulo,
                areaCrecimiento: h.areaCrecimiento,
                descripcion: h.descripcion,
                orden: h.orden,
                estado: (reg?.estado ?? 'PENDIENTE') as 'PENDIENTE' | 'EN_PROGRESO' | 'LOGRADO',
                fechaLogro: reg?.fechaLogro ? reg.fechaLogro.toISOString().slice(0, 10) : null,
                observaciones: reg?.observaciones ?? null,
                validadoPor: reg?.validadoPor ?? null,
              };
            });

          const totalHitos = hitos.length;
          const logrados = hitos.filter((h) => h.estado === 'LOGRADO').length;
          const enProgreso = hitos.filter((h) => h.estado === 'EN_PROGRESO').length;
          return {
            id: e.id,
            nombre: e.nombre,
            descripcion: e.descripcion,
            orden: e.orden,
            color: e.color,
            totalHitos,
            logrados,
            enProgreso,
            porcentaje: totalHitos > 0 ? Math.round((logrados / totalHitos) * 100) : 0,
            hitos,
          };
        });

      const totalHitos = etapas.reduce((acc, e) => acc + e.totalHitos, 0);
      const logrados = etapas.reduce((acc, e) => acc + e.logrados, 0);
      const enProgreso = etapas.reduce((acc, e) => acc + e.enProgreso, 0);
      return {
        ramaId: r.id,
        ramaNombre: r.nombre,
        esActual,
        totalHitos,
        logrados,
        enProgreso,
        porcentaje: totalHitos > 0 ? Math.round((logrados / totalHitos) * 100) : 0,
        etapas,
      };
    });

    const alcanceEdicion = resolverAlcance(actor, 'progresion.editar');
    const puedeEditar =
      alcanceEdicion?.tipo === 'GLOBAL' ||
      (alcanceEdicion?.tipo === 'UNIDAD' &&
        unidadesMiembro.some((id) => alcanceEdicion.unidadIds.includes(id)));

    const ramaActualResumen = ramas.find((r) => r.esActual) ?? ramas[0] ?? null;

    return {
      usuarioId: miembro.id,
      ramaActual: ramaActual ? { id: ramaActual.id, nombre: ramaActual.nombre } : null,
      puedeEditar,
      resumenActual: ramaActualResumen
        ? {
            totalHitos: ramaActualResumen.totalHitos,
            logrados: ramaActualResumen.logrados,
            enProgreso: ramaActualResumen.enProgreso,
            porcentaje: ramaActualResumen.porcentaje,
          }
        : { totalHitos: 0, logrados: 0, enProgreso: 0, porcentaje: 0 },
      ramas,
    };
  }

  async actualizarProgresoMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    hitoId: number,
    dto: ActualizarProgresoMiembroDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('Solo los educadores pueden registrar avances de progresión');
    }

    const [miembro, hito] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: {
          id: true,
          asignaciones: { where: { activo: true }, select: { unidadId: true } },
        },
      }),
      this.prisma.hitoProgresion.findUnique({
        where: { id: hitoId },
        select: { id: true, activo: true },
      }),
    ]);

    if (!miembro) throw new NotFoundException('Miembro no encontrado');
    if (!hito) throw new NotFoundException('Hito de progresión no encontrado');

    this.assertMiembroEnAlcance(
      alcance,
      miembro.asignaciones.map((a) => a.unidadId),
    );

    if (dto.estado === 'PENDIENTE') {
      await this.prisma.progresoMiembro.deleteMany({
        where: { usuarioId, hitoId },
      });
      return {
        usuarioId,
        hitoId,
        estado: 'PENDIENTE' as const,
        fechaLogro: null,
        observaciones: null,
      };
    }

    let fechaLogro: Date | null = null;
    if (dto.estado === EstadoProgresoMiembro.LOGRADO) {
      if (dto.fechaLogro) {
        const { anio, mes, dia } = validarFechaCalendarioIso(dto.fechaLogro);
        fechaLogro = new Date(Date.UTC(anio, mes - 1, dia));
      } else {
        fechaLogro = hoyUtc();
      }
    }

    const guardado = await this.prisma.progresoMiembro.upsert({
      where: { usuarioId_hitoId: { usuarioId, hitoId } },
      create: {
        usuarioId,
        hitoId,
        estado: dto.estado,
        fechaLogro,
        validadoPorId: actor.sub,
        observaciones: dto.observaciones?.trim() || null,
      },
      update: {
        estado: dto.estado,
        fechaLogro,
        validadoPorId: actor.sub,
        ...(dto.observaciones !== undefined
          ? { observaciones: dto.observaciones?.trim() || null }
          : {}),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      ...guardado,
      fechaLogro: guardado.fechaLogro ? guardado.fechaLogro.toISOString().slice(0, 10) : null,
    };
  }

  // ---------------- Cartas de Exploración (Rama Scout) ----------------

  private async resolverContextoCartasMiembro(
    actor: AuthUser,
    alcanceVer: AlcanceAcceso,
    usuarioId: number,
  ): Promise<{
    esPropio: boolean;
    puedeEditar: boolean;
    puedeValidar: boolean;
  }> {
    const miembro = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        asignaciones: { where: { activo: true }, select: { unidadId: true } },
      },
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado');

    const unidadesMiembro = miembro.asignaciones.map((a) => a.unidadId);
    const esPropio = actor.sub === usuarioId;
    if (!esPropio) {
      this.assertMiembroEnAlcance(alcanceVer, unidadesMiembro);
    }

    const alcanceEdicion = resolverAlcance(actor, 'progresion.editar');
    const puedeValidar =
      alcanceEdicion?.tipo === 'GLOBAL' ||
      (alcanceEdicion?.tipo === 'UNIDAD' &&
        unidadesMiembro.some((id) => alcanceEdicion.unidadIds.includes(id)));

    return {
      esPropio,
      puedeEditar: esPropio || puedeValidar,
      puedeValidar,
    };
  }

  async obtenerCartasMiembro(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number) {
    const ctx = await this.resolverContextoCartasMiembro(actor, alcance, usuarioId);

    const [cartasDb, desafiosDb] = await Promise.all([
      this.prisma.cartaExploracionMiembro.findMany({
        where: { usuarioId },
        orderBy: { cartaNumero: 'asc' },
      }),
      this.prisma.progresoDesafioCarta.findMany({
        where: { usuarioId },
        include: {
          validadoPor: { select: { id: true, nombre: true, apellido: true } },
        },
        orderBy: [{ cartaNumero: 'asc' }, { desafioCodigo: 'asc' }],
      }),
    ]);

    return {
      usuarioId,
      esPropio: ctx.esPropio,
      puedeEditar: ctx.puedeEditar,
      puedeValidar: ctx.puedeValidar,
      cartas: cartasDb.map((c) => ({
        cartaNumero: c.cartaNumero,
        elegida: c.elegida,
        notas: c.notas,
        updatedAt: c.updatedAt.toISOString(),
      })),
      desafios: desafiosDb.map((d) => ({
        cartaNumero: d.cartaNumero,
        desafioCodigo: d.desafioCodigo,
        cumplidoPorMiembro: d.cumplidoPorMiembro,
        fechaCumplido: d.fechaCumplido ? d.fechaCumplido.toISOString().slice(0, 10) : null,
        validadoPor: d.validadoPor,
        fechaValidacion: d.fechaValidacion ? d.fechaValidacion.toISOString().slice(0, 10) : null,
      })),
    };
  }

  async actualizarCartaMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    cartaNumero: number,
    dto: ActualizarCartaMiembroDto,
  ) {
    if (!esCartaValida(cartaNumero)) {
      throw new BadRequestException('Número de carta de exploración inválido');
    }

    const ctx = await this.resolverContextoCartasMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para modificar las cartas de este miembro');
    }

    const existente = await this.prisma.cartaExploracionMiembro.findUnique({
      where: { usuarioId_cartaNumero: { usuarioId, cartaNumero } },
    });

    const nuevaElegida = dto.elegida !== undefined ? dto.elegida : (existente?.elegida ?? false);
    const nuevasNotas =
      dto.notas !== undefined ? (dto.notas?.trim() ? dto.notas : null) : (existente?.notas ?? null);

    if (!nuevaElegida && nuevasNotas === null) {
      await this.prisma.cartaExploracionMiembro.deleteMany({
        where: { usuarioId, cartaNumero },
      });
      return {
        cartaNumero,
        elegida: false,
        notas: null,
        updatedAt: new Date().toISOString(),
      };
    }

    const guardada = await this.prisma.cartaExploracionMiembro.upsert({
      where: { usuarioId_cartaNumero: { usuarioId, cartaNumero } },
      create: {
        usuarioId,
        cartaNumero,
        elegida: nuevaElegida,
        notas: nuevasNotas,
      },
      update: {
        elegida: nuevaElegida,
        notas: nuevasNotas,
      },
    });

    return {
      cartaNumero: guardada.cartaNumero,
      elegida: guardada.elegida,
      notas: guardada.notas,
      updatedAt: guardada.updatedAt.toISOString(),
    };
  }

  async actualizarDesafioCarta(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    cartaNumero: number,
    desafioCodigo: string,
    dto: ActualizarDesafioCartaDto,
  ) {
    if (!esCartaValida(cartaNumero) || !esDesafioValido(cartaNumero, desafioCodigo)) {
      throw new BadRequestException('Desafío de carta de exploración inválido');
    }

    const ctx = await this.resolverContextoCartasMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para actualizar desafíos de este miembro');
    }
    if (dto.validado !== undefined && !ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden validar desafíos de progresión');
    }

    const existente = await this.prisma.progresoDesafioCarta.findUnique({
      where: { usuarioId_desafioCodigo: { usuarioId, desafioCodigo } },
    });

    if (
      !ctx.puedeValidar &&
      existente?.validadoPorId !== null &&
      existente?.validadoPorId !== undefined &&
      dto.cumplido === false
    ) {
      throw new ForbiddenException(
        'Este desafío ya fue validado por un educador y no puede desmarcarse',
      );
    }

    const nuevoCumplido =
      dto.validado === true
        ? true
        : dto.cumplido !== undefined
          ? dto.cumplido
          : (existente?.cumplidoPorMiembro ?? false);

    const nuevoValidado =
      dto.validado !== undefined
        ? dto.validado
        : dto.cumplido === false
          ? false
          : Boolean(existente?.validadoPorId);

    if (!nuevoCumplido && !nuevoValidado) {
      await this.prisma.progresoDesafioCarta.deleteMany({
        where: { usuarioId, desafioCodigo },
      });
      return {
        cartaNumero,
        desafioCodigo,
        cumplidoPorMiembro: false,
        fechaCumplido: null,
        validadoPor: null,
        fechaValidacion: null,
      };
    }

    const hoy = hoyUtc();
    const fechaCumplido = nuevoCumplido ? (existente?.fechaCumplido ?? hoy) : null;
    const validadoPorId = nuevoValidado
      ? dto.validado === true
        ? actor.sub
        : (existente?.validadoPorId ?? actor.sub)
      : null;
    const fechaValidacion = nuevoValidado ? (existente?.fechaValidacion ?? hoy) : null;

    const guardado = await this.prisma.progresoDesafioCarta.upsert({
      where: { usuarioId_desafioCodigo: { usuarioId, desafioCodigo } },
      create: {
        usuarioId,
        cartaNumero,
        desafioCodigo,
        cumplidoPorMiembro: nuevoCumplido,
        fechaCumplido,
        validadoPorId,
        fechaValidacion,
      },
      update: {
        cumplidoPorMiembro: nuevoCumplido,
        fechaCumplido,
        validadoPorId,
        fechaValidacion,
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      cartaNumero: guardado.cartaNumero,
      desafioCodigo: guardado.desafioCodigo,
      cumplidoPorMiembro: guardado.cumplidoPorMiembro,
      fechaCumplido: guardado.fechaCumplido ? guardado.fechaCumplido.toISOString().slice(0, 10) : null,
      validadoPor: guardado.validadoPor,
      fechaValidacion: guardado.fechaValidacion
        ? guardado.fechaValidacion.toISOString().slice(0, 10)
        : null,
    };
  }
}
