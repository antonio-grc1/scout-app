import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoNecesidadInventario, Prisma } from '@prisma/client';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ActualizarElementoInventarioDto,
  ActualizarNecesidadInventarioDto,
  CrearElementoInventarioDto,
  CrearNecesidadInventarioDto,
  ListarElementosInventarioQueryDto,
  ListarNecesidadesInventarioQueryDto,
} from './inventario.dto.js';

const INCLUDE_ELEMENTO = {
  unidad: { select: { id: true, nombre: true, tipo: true } },
  responsable: { select: { id: true, nombre: true, apellido: true } },
  creadoPor: { select: { id: true, nombre: true, apellido: true } },
  _count: {
    select: {
      necesidades: {
        where: { estado: { not: EstadoNecesidadInventario.RESUELTO } },
      },
    },
  },
} satisfies Prisma.ElementoInventarioInclude;

const INCLUDE_NECESIDAD = {
  unidad: { select: { id: true, nombre: true, tipo: true } },
  elemento: { select: { id: true, nombre: true, categoria: true } },
  creadoPor: { select: { id: true, nombre: true, apellido: true } },
  resueltoPor: { select: { id: true, nombre: true, apellido: true } },
} satisfies Prisma.NecesidadInventarioInclude;

function normalizarTextoOpcional(valor: string | null | undefined): string | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const limpio = valor.trim();
  return limpio.length > 0 ? limpio : null;
}

function parsearFechaUtc(iso: string | null | undefined): Date | null | undefined {
  if (iso === undefined) return undefined;
  if (iso === null) return null;
  const { anio, mes, dia } = validarFechaCalendarioIso(iso);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

@Injectable()
export class InventarioService {
  constructor(private readonly prisma: PrismaService) {}

  private assertNoPropio(
    alcance: AlcanceAcceso,
  ): asserts alcance is Exclude<AlcanceAcceso, { tipo: 'PROPIO' }> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para acceder al inventario e intendencia');
    }
  }

  /**
   * Regla central de Ítem 13:
   * - Todos los educadores (GLOBAL o UNIDAD) pueden ver y editar lo del grupo (`unidadId = null`).
   * - Para una sección específica (`unidadId !== null`), solo GLOBAL o quien tenga esa unidad en su alcance.
   */
  private assertAccesoAmbito(alcance: AlcanceAcceso, unidadId: number | null): void {
    this.assertNoPropio(alcance);
    if (unidadId === null) return;
    if (alcance.tipo === 'GLOBAL') return;
    if (!alcance.unidadIds.includes(unidadId)) {
      throw new ForbiddenException('Este inventario pertenece a otra sección');
    }
  }

  private async verificarUnidadExiste(unidadId: number | null): Promise<void> {
    if (unidadId === null) return;
    const unidad = await this.prisma.unidadOrganizativa.findUnique({
      where: { id: unidadId },
      select: { id: true },
    });
    if (!unidad) {
      throw new NotFoundException(`La sección #${unidadId} no existe`);
    }
  }

  private async verificarElementoMismoAmbito(
    elementoId: number | null | undefined,
    targetUnidadId: number | null,
  ): Promise<void> {
    if (!elementoId) return;
    const el = await this.prisma.elementoInventario.findUnique({
      where: { id: elementoId },
      select: { id: true, unidadId: true },
    });
    if (!el) {
      throw new NotFoundException(`Elemento #${elementoId} no encontrado`);
    }
    if (el.unidadId !== targetUnidadId) {
      throw new BadRequestException(
        'El elemento vinculado debe pertenecer al mismo inventario (grupo o sección)',
      );
    }
  }

  private construirWhereAmbito(
    alcance: AlcanceAcceso,
    ambito?: 'GRUPO' | 'UNIDAD' | 'TODOS',
    unidadId?: number,
  ): { unidadId?: number | null | { not: null } | { in: number[] }; OR?: Array<{ unidadId: null } | { unidadId: { in: number[] } }> } {
    this.assertNoPropio(alcance);

    if (ambito === 'GRUPO') {
      if (unidadId !== undefined) {
        throw new BadRequestException('No podés indicar una sección al filtrar el inventario del grupo');
      }
      return { unidadId: null };
    }

    if (unidadId !== undefined) {
      this.assertAccesoAmbito(alcance, unidadId);
      return { unidadId };
    }

    if (ambito === 'UNIDAD') {
      if (alcance.tipo === 'GLOBAL') {
        return { unidadId: { not: null } };
      }
      return { unidadId: { in: alcance.unidadIds } };
    }

    if (alcance.tipo === 'GLOBAL') {
      return {};
    }
    return {
      OR: [{ unidadId: null }, { unidadId: { in: alcance.unidadIds } }],
    };
  }

  async listarUnidadesAccesibles(alcance: AlcanceAcceso) {
    this.assertNoPropio(alcance);
    return this.prisma.unidadOrganizativa.findMany({
      where: {
        activa: true,
        ...(alcance.tipo === 'UNIDAD' ? { id: { in: alcance.unidadIds } } : {}),
      },
      select: { id: true, nombre: true, tipo: true },
      orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }],
    });
  }

  async listarElementos(alcance: AlcanceAcceso, q: ListarElementosInventarioQueryDto) {
    const filtroAmbito = this.construirWhereAmbito(alcance, q.ambito, q.unidadId);
    const where: Prisma.ElementoInventarioWhereInput = {
      ...filtroAmbito,
      ...(q.estado ? { estado: q.estado } : {}),
      ...(q.categoria ? { categoria: q.categoria } : {}),
    };
    return this.prisma.elementoInventario.findMany({
      where,
      include: INCLUDE_ELEMENTO,
      orderBy: [{ categoria: 'asc' }, { nombre: 'asc' }],
    });
  }

  private async validarResponsableEnAlcance(
    alcance: AlcanceAcceso,
    responsableId: number | null | undefined,
    unidadDestinoId: number | null,
  ): Promise<void> {
    if (!responsableId) return;
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: responsableId },
      select: {
        id: true,
        activo: true,
        asignaciones: { where: { activo: true }, select: { unidadId: true } },
      },
    });
    if (!usuario || !usuario.activo) {
      throw new BadRequestException('El responsable seleccionado no existe o está dado de baja');
    }
    if (alcance.tipo === 'UNIDAD') {
      const enUnidad =
        unidadDestinoId !== null
          ? usuario.asignaciones.some((a) => a.unidadId === unidadDestinoId)
          : usuario.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId));
      if (!enUnidad) {
        throw new ForbiddenException('El responsable seleccionado está fuera de tu sección');
      }
    }
  }

  async crearElemento(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: CrearElementoInventarioDto,
  ) {
    this.assertAccesoAmbito(alcance, dto.unidadId);
    await this.verificarUnidadExiste(dto.unidadId);
    await this.validarResponsableEnAlcance(alcance, dto.responsableId, dto.unidadId);

    const fechaDevolucionEstimada = parsearFechaUtc(dto.fechaDevolucionEstimada) ?? null;

    return this.prisma.elementoInventario.create({
      data: {
        unidadId: dto.unidadId,
        nombre: dto.nombre,
        categoria: dto.categoria,
        cantidad: dto.cantidad,
        estado: dto.estado,
        ubicacion: normalizarTextoOpcional(dto.ubicacion) ?? null,
        responsableId: dto.responsableId ?? null,
        responsableExterno: normalizarTextoOpcional(dto.responsableExterno) ?? null,
        fechaDevolucionEstimada,
        observaciones: normalizarTextoOpcional(dto.observaciones) ?? null,
        creadoPorId: actor.sub,
      },
      include: INCLUDE_ELEMENTO,
    });
  }

  async actualizarElemento(
    alcance: AlcanceAcceso,
    id: number,
    dto: ActualizarElementoInventarioDto,
  ) {
    const actual = await this.prisma.elementoInventario.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Elemento #${id} no encontrado`);
    }
    this.assertAccesoAmbito(alcance, actual.unidadId);

    if (dto.unidadId !== undefined) {
      this.assertAccesoAmbito(alcance, dto.unidadId);
      await this.verificarUnidadExiste(dto.unidadId);
    }
    const unidadFinal = dto.unidadId !== undefined ? dto.unidadId : actual.unidadId;
    if (dto.responsableId !== undefined) {
      await this.validarResponsableEnAlcance(alcance, dto.responsableId, unidadFinal);
    }

    const data: Prisma.ElementoInventarioUpdateInput = {};
    if (dto.unidadId !== undefined) {
      data.unidad = dto.unidadId === null ? { disconnect: true } : { connect: { id: dto.unidadId } };
    }
    if (dto.nombre !== undefined) data.nombre = dto.nombre;
    if (dto.categoria !== undefined) data.categoria = dto.categoria;
    if (dto.cantidad !== undefined) data.cantidad = dto.cantidad;
    if (dto.estado !== undefined) data.estado = dto.estado;
    if (dto.ubicacion !== undefined) data.ubicacion = normalizarTextoOpcional(dto.ubicacion);
    if (dto.responsableId !== undefined) {
      data.responsable =
        dto.responsableId === null ? { disconnect: true } : { connect: { id: dto.responsableId } };
    }
    if (dto.responsableExterno !== undefined) {
      data.responsableExterno = normalizarTextoOpcional(dto.responsableExterno);
    }
    if (dto.fechaDevolucionEstimada !== undefined) {
      data.fechaDevolucionEstimada = parsearFechaUtc(dto.fechaDevolucionEstimada);
    }
    if (dto.observaciones !== undefined) {
      data.observaciones = normalizarTextoOpcional(dto.observaciones);
    }

    if (dto.unidadId !== undefined && dto.unidadId !== actual.unidadId && this.prisma.$transaction) {
      return this.prisma.$transaction(async (tx) => {
        if (tx.necesidadInventario?.updateMany) {
          await tx.necesidadInventario.updateMany({
            where: { elementoId: id },
            data: { unidadId: dto.unidadId },
          });
        }
        return tx.elementoInventario.update({
          where: { id },
          data,
          include: INCLUDE_ELEMENTO,
        });
      });
    }

    return this.prisma.elementoInventario.update({
      where: { id },
      data,
      include: INCLUDE_ELEMENTO,
    });
  }

  async eliminarElemento(alcance: AlcanceAcceso, id: number) {
    const actual = await this.prisma.elementoInventario.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Elemento #${id} no encontrado`);
    }
    this.assertAccesoAmbito(alcance, actual.unidadId);

    await this.prisma.elementoInventario.delete({ where: { id } });
    return { eliminado: true, id };
  }

  async listarNecesidades(alcance: AlcanceAcceso, q: ListarNecesidadesInventarioQueryDto) {
    const filtroAmbito = this.construirWhereAmbito(alcance, q.ambito, q.unidadId);
    const where: Prisma.NecesidadInventarioWhereInput = {
      ...filtroAmbito,
      ...(q.tipo ? { tipo: q.tipo } : {}),
      ...(q.estado ? { estado: q.estado } : {}),
    };
    return this.prisma.necesidadInventario.findMany({
      where,
      include: INCLUDE_NECESIDAD,
      orderBy: [{ estado: 'asc' }, { prioridad: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async crearNecesidad(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: CrearNecesidadInventarioDto,
  ) {
    this.assertAccesoAmbito(alcance, dto.unidadId);
    await this.verificarUnidadExiste(dto.unidadId);
    await this.verificarElementoMismoAmbito(dto.elementoId, dto.unidadId);

    const esResuelto = dto.estado === EstadoNecesidadInventario.RESUELTO;

    return this.prisma.necesidadInventario.create({
      data: {
        unidadId: dto.unidadId,
        elementoId: dto.elementoId ?? null,
        tipo: dto.tipo,
        titulo: dto.titulo,
        cantidad: dto.cantidad,
        prioridad: dto.prioridad,
        estado: dto.estado,
        costoEstimado:
          dto.costoEstimado !== undefined && dto.costoEstimado !== null
            ? new Prisma.Decimal(dto.costoEstimado.toFixed(2))
            : null,
        notas: normalizarTextoOpcional(dto.notas) ?? null,
        creadoPorId: actor.sub,
        resueltoPorId: esResuelto ? actor.sub : null,
        resueltoAt: esResuelto ? new Date() : null,
      },
      include: INCLUDE_NECESIDAD,
    });
  }

  async actualizarNecesidad(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: ActualizarNecesidadInventarioDto,
  ) {
    const actual = await this.prisma.necesidadInventario.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Necesidad #${id} no encontrada`);
    }
    this.assertAccesoAmbito(alcance, actual.unidadId);

    const targetUnidadId = dto.unidadId !== undefined ? dto.unidadId : actual.unidadId;
    if (dto.unidadId !== undefined) {
      this.assertAccesoAmbito(alcance, dto.unidadId);
      await this.verificarUnidadExiste(dto.unidadId);
    }

    const targetElementoId = dto.elementoId !== undefined ? dto.elementoId : actual.elementoId;
    if (dto.elementoId !== undefined || dto.unidadId !== undefined) {
      await this.verificarElementoMismoAmbito(targetElementoId, targetUnidadId);
    }

    const data: Prisma.NecesidadInventarioUpdateInput = {};
    if (dto.unidadId !== undefined) {
      data.unidad = dto.unidadId === null ? { disconnect: true } : { connect: { id: dto.unidadId } };
    }
    if (dto.elementoId !== undefined) {
      data.elemento =
        dto.elementoId === null ? { disconnect: true } : { connect: { id: dto.elementoId } };
    }
    if (dto.tipo !== undefined) data.tipo = dto.tipo;
    if (dto.titulo !== undefined) data.titulo = dto.titulo;
    if (dto.cantidad !== undefined) data.cantidad = dto.cantidad;
    if (dto.prioridad !== undefined) data.prioridad = dto.prioridad;
    if (dto.costoEstimado !== undefined) {
      data.costoEstimado =
        dto.costoEstimado === null ? null : new Prisma.Decimal(dto.costoEstimado.toFixed(2));
    }
    if (dto.notas !== undefined) data.notas = normalizarTextoOpcional(dto.notas);

    if (dto.estado !== undefined) {
      data.estado = dto.estado;
      if (dto.estado === EstadoNecesidadInventario.RESUELTO) {
        if (actual.estado !== EstadoNecesidadInventario.RESUELTO) {
          data.resueltoPor = { connect: { id: actor.sub } };
          data.resueltoAt = new Date();
        }
      } else {
        data.resueltoPor = { disconnect: true };
        data.resueltoAt = null;
      }
    }

    return this.prisma.necesidadInventario.update({
      where: { id },
      data,
      include: INCLUDE_NECESIDAD,
    });
  }

  async eliminarNecesidad(alcance: AlcanceAcceso, id: number) {
    const actual = await this.prisma.necesidadInventario.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Necesidad #${id} no encontrada`);
    }
    this.assertAccesoAmbito(alcance, actual.unidadId);

    await this.prisma.necesidadInventario.delete({ where: { id } });
    return { eliminado: true, id };
  }
}
