import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EstadoCargo, Prisma } from '@prisma/client';
import {
  assertUnidadEnAlcance,
  filtroUsuariosPorAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  GuardarBecaDto,
  GuardarSeguimientoMorosidadDto,
  ListarBecasQueryDto,
  ListarSeguimientosMorosidadQueryDto,
} from './tesoreria-becas.dto.js';
import {
  SELECT_GRUPO_FAMILIAR_CALCULO,
  aCentavos,
  calcularEstadoCargo,
  calcularMontosCargo,
  deCentavos,
  liberarMontoPagadoDeCargoEnTx,
  lockFilasPorIds,
  prepararGrupoFamiliarCalculo,
} from './tesoreria-shared.js';

const SELECT_USUARIO_RESUMEN = {
  id: true,
  dni: true,
  nombre: true,
  apellido: true,
  asignaciones: {
    where: { activo: true },
    select: {
      unidad: { select: { id: true, nombre: true } },
    },
  },
} satisfies Prisma.UsuarioSelect;

@Injectable()
export class TesoreriaBecasService {
  constructor(private readonly prisma: PrismaService) {}

  private assertGestionPermitida(alcance: AlcanceAcceso): void {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para gestionar becas ni seguimiento de morosidad');
    }
  }

  private async verificarUsuarioEnAlcance(
    alcance: AlcanceAcceso,
    usuarioId: number,
  ) {
    this.assertGestionPermitida(alcance);
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        dni: true,
        tipoMiembro: true,
        vinculoFamiliar: true,
        asignaciones: {
          where: { activo: true },
          select: { unidadId: true },
        },
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
      },
    });
    if (!usuario) {
      throw new NotFoundException(`Miembro #${usuarioId} no encontrado`);
    }
    if (alcance.tipo === 'UNIDAD') {
      const coincide = usuario.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId));
      if (!coincide) {
        throw new ForbiddenException('Este miembro no pertenece a tu unidad');
      }
    }
    return usuario;
  }

  private construirFiltroUnidad(
    alcance: AlcanceAcceso,
    unidadId?: number,
  ): Prisma.UsuarioWhereInput {
    const filtroAlcance = filtroUsuariosPorAlcance(alcance);
    if (unidadId) {
      assertUnidadEnAlcance(alcance, unidadId);
      return {
        AND: [
          filtroAlcance,
          { asignaciones: { some: { activo: true, unidadId } } },
        ],
      };
    }
    return filtroAlcance;
  }

  private async recalcularCargosPendientesUsuarioEnTx(
    tx: Prisma.TransactionClient,
    usuario: {
      id: number;
      tipoMiembro?: string | null;
      vinculoFamiliar?: Prisma.UsuarioGetPayload<{ select: { vinculoFamiliar: true } }>['vinculoFamiliar'];
      grupoFamiliar: {
        porcentajeDescuentoHermanos: Prisma.Decimal | number;
        miembros?: Array<{
          activo?: boolean | null;
          tipoMiembro?: string | null;
          vinculoFamiliar?: Prisma.UsuarioGetPayload<{ select: { vinculoFamiliar: true } }>['vinculoFamiliar'];
        }>;
      } | null;
    },
    cicloAnio: number,
    beca: {
      activa: boolean;
      porcentaje: Prisma.Decimal | number;
      aplicaACuotas: boolean;
      aplicaACampamentos: boolean;
    } | null,
  ): Promise<{ cargosRecalculados: number; montoLiberadoTotalCts: number }> {
    const whereCargos: Prisma.CargoMiembroWhereInput = {
      usuarioId: usuario.id,
      OR: [
        { estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] } },
        { estado: EstadoCargo.PAGADO, montoPagado: 0 },
      ],
      montoManual: false,
      concepto: {
        cicloAnio,
        destinatarioTipo: { not: 'INDIVIDUAL' },
      },
    };
    const cargosPrevios = await tx.cargoMiembro.findMany({
      where: whereCargos,
      include: { concepto: true },
    });

    if (cargosPrevios.length === 0) {
      return { cargosRecalculados: 0, montoLiberadoTotalCts: 0 };
    }

    await lockFilasPorIds(
      tx,
      'cargos_miembro',
      cargosPrevios.map((c) => c.id),
    );

    // Releer tras tomar el lock para evitar carreras con cobros concurrentes.
    const cargosReleidos = await tx.cargoMiembro.findMany({
      where: {
        id: { in: cargosPrevios.map((c) => c.id) },
        OR: [
          { estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] } },
          { estado: EstadoCargo.PAGADO, montoPagado: 0 },
        ],
        montoManual: false,
      },
      include: { concepto: true },
    });
    const cargos = Array.isArray(cargosReleidos) && cargosReleidos.length > 0 ? cargosReleidos : cargosPrevios;

    const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
      usuario,
      usuario.grupoFamiliar,
    );

    let cargosRecalculados = 0;
    let montoLiberadoTotalCts = 0;

    for (const cargo of cargos) {
      if (!cargo.concepto) continue;
      const esCampamento = cargo.concepto.tipo === 'CAMPAMENTO';
      const porcentajeBeca =
        beca && beca.activa && (esCampamento ? beca.aplicaACampamentos : beca.aplicaACuotas)
          ? beca.porcentaje
          : null;

      const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
        cargo.concepto.montoBase,
        cargo.concepto.permiteDescuentoHermanos ?? true,
        cargo.concepto.porcentajeDescuentoHermanos,
        grupoCalculo,
        aplicaDescuentoAlMiembro,
        porcentajeBeca,
      );

      const pagadoActualCts = aCentavos(cargo.montoPagado);
      const nuevoFinalCts = aCentavos(montoFinal);

      if (pagadoActualCts > nuevoFinalCts) {
        const excesoCts = pagadoActualCts - nuevoFinalCts;
        await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, usuario.id, deCentavos(excesoCts));
        montoLiberadoTotalCts += excesoCts;
        await tx.cargoMiembro.update({
          where: { id: cargo.id },
          data: {
            montoOriginal,
            montoDescuento,
            montoFinal,
            montoPagado: montoFinal,
            estado: EstadoCargo.PAGADO,
          },
        });
        cargosRecalculados += 1;
        continue;
      }

      const nuevoEstado = calcularEstadoCargo(cargo.estado, cargo.montoPagado, montoFinal);
      const cambio =
        aCentavos(cargo.montoOriginal) !== aCentavos(montoOriginal) ||
        aCentavos(cargo.montoDescuento) !== aCentavos(montoDescuento) ||
        aCentavos(cargo.montoFinal) !== nuevoFinalCts ||
        cargo.estado !== nuevoEstado;

      if (cambio) {
        await tx.cargoMiembro.update({
          where: { id: cargo.id },
          data: {
            montoOriginal,
            montoDescuento,
            montoFinal,
            estado: nuevoEstado,
          },
        });
        cargosRecalculados += 1;
      }
    }

    return { cargosRecalculados, montoLiberadoTotalCts };
  }

  async listarBecas(alcance: AlcanceAcceso, q: ListarBecasQueryDto) {
    this.assertGestionPermitida(alcance);
    const usuarioWhere = this.construirFiltroUnidad(alcance, q.unidadId);
    const where: Prisma.BecaMiembroWhereInput = {
      cicloAnio: q.cicloAnio,
      ...(q.soloActivas !== undefined ? { activa: q.soloActivas } : {}),
      usuario: usuarioWhere,
    };
    return this.prisma.becaMiembro.findMany({
      where,
      include: {
        usuario: { select: SELECT_USUARIO_RESUMEN },
        otorgadaPor: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: [{ activa: 'desc' }, { usuario: { apellido: 'asc' } }, { usuario: { nombre: 'asc' } }],
    });
  }

  async guardarBeca(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: GuardarBecaDto,
  ) {
    this.assertGestionPermitida(alcance);
    if (actor.sub === usuarioId) {
      throw new ForbiddenException('No podés otorgarte ni modificar tu propia beca');
    }
    const usuario = await this.verificarUsuarioEnAlcance(alcance, usuarioId);

    if (dto.activa && dto.porcentaje > 0 && !dto.aplicaACuotas && !dto.aplicaACampamentos) {
      throw new BadRequestException(
        'Seleccioná al menos un destino para la beca (cuotas o campamentos)',
      );
    }

    const porcentajeDec = new Prisma.Decimal(dto.porcentaje.toFixed(2));
    const motivoNorm = dto.motivo ? dto.motivo.trim() || null : null;

    return this.prisma.$transaction(async (tx) => {
      const beca = await tx.becaMiembro.upsert({
        where: {
          usuarioId_cicloAnio: { usuarioId, cicloAnio: dto.cicloAnio },
        },
        create: {
          usuarioId,
          cicloAnio: dto.cicloAnio,
          porcentaje: porcentajeDec,
          aplicaACuotas: dto.aplicaACuotas,
          aplicaACampamentos: dto.aplicaACampamentos,
          motivo: motivoNorm,
          activa: dto.activa,
          otorgadaPorId: actor.sub,
        },
        update: {
          porcentaje: porcentajeDec,
          aplicaACuotas: dto.aplicaACuotas,
          aplicaACampamentos: dto.aplicaACampamentos,
          motivo: motivoNorm,
          activa: dto.activa,
          otorgadaPorId: actor.sub,
        },
        include: {
          usuario: { select: SELECT_USUARIO_RESUMEN },
          otorgadaPor: { select: { id: true, nombre: true, apellido: true } },
        },
      });

      let cargosRecalculados = 0;
      let montoLiberadoTotal = 0;

      if (dto.recalcularCargosPendientes) {
        const res = await this.recalcularCargosPendientesUsuarioEnTx(tx, usuario, dto.cicloAnio, {
          activa: beca.activa,
          porcentaje: beca.porcentaje,
          aplicaACuotas: beca.aplicaACuotas,
          aplicaACampamentos: beca.aplicaACampamentos,
        });
        cargosRecalculados = res.cargosRecalculados;
        montoLiberadoTotal = deCentavos(res.montoLiberadoTotalCts);
      }

      return { beca, cargosRecalculados, montoLiberadoTotal };
    });
  }

  async desactivarBeca(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    this.assertGestionPermitida(alcance);
    const existente = await this.prisma.becaMiembro.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundException(`Beca #${id} no encontrada`);
    }
    if (actor.sub === existente.usuarioId) {
      throw new ForbiddenException('No podés revocar tu propia beca');
    }
    const usuario = await this.verificarUsuarioEnAlcance(alcance, existente.usuarioId);

    return this.prisma.$transaction(async (tx) => {
      const beca = await tx.becaMiembro.update({
        where: { id },
        data: { activa: false },
        include: {
          usuario: { select: SELECT_USUARIO_RESUMEN },
          otorgadaPor: { select: { id: true, nombre: true, apellido: true } },
        },
      });
      const res = await this.recalcularCargosPendientesUsuarioEnTx(
        tx,
        usuario,
        existente.cicloAnio,
        null,
      );
      return {
        beca,
        cargosRecalculados: res.cargosRecalculados,
        montoLiberadoTotal: deCentavos(res.montoLiberadoTotalCts),
      };
    });
  }

  async listarSeguimientos(
    alcance: AlcanceAcceso,
    q: ListarSeguimientosMorosidadQueryDto,
  ) {
    this.assertGestionPermitida(alcance);
    const usuarioWhere = this.construirFiltroUnidad(alcance, q.unidadId);
    const where: Prisma.SeguimientoMorosidadWhereInput = {
      cicloAnio: q.cicloAnio,
      ...(q.estado ? { estado: q.estado } : {}),
      usuario: usuarioWhere,
    };
    return this.prisma.seguimientoMorosidad.findMany({
      where,
      include: {
        usuario: { select: SELECT_USUARIO_RESUMEN },
        responsable: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async guardarSeguimiento(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: GuardarSeguimientoMorosidadDto,
  ) {
    this.assertGestionPermitida(alcance);
    await this.verificarUsuarioEnAlcance(alcance, usuarioId);

    let fechaCompromiso: Date | null = null;
    if (dto.fechaCompromiso) {
      const { anio, mes, dia } = validarFechaCalendarioIso(dto.fechaCompromiso);
      fechaCompromiso = new Date(Date.UTC(anio, mes - 1, dia));
    }
    const notaNorm = dto.nota ? dto.nota.trim() || null : null;

    return this.prisma.seguimientoMorosidad.upsert({
      where: {
        usuarioId_cicloAnio: { usuarioId, cicloAnio: dto.cicloAnio },
      },
      create: {
        usuarioId,
        cicloAnio: dto.cicloAnio,
        estado: dto.estado,
        nota: notaNorm,
        fechaCompromiso,
        responsableId: actor.sub,
      },
      update: {
        estado: dto.estado,
        nota: notaNorm,
        fechaCompromiso,
        responsableId: actor.sub,
      },
      include: {
        usuario: { select: SELECT_USUARIO_RESUMEN },
        responsable: { select: { id: true, nombre: true, apellido: true } },
      },
    });
  }
}
