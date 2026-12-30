import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  EstadoCargo,
  EstadoComprobanteTransferencia,
  MetodoPago,
  Prisma,
  TipoCuenta,
  TipoMovimientoFinanciero,
  TipoRubro,
  VinculoFamiliar,
} from '@prisma/client';
import {
  anioActual,
  fechaIsoArgentinaHoy,
  finDelDiaArgentina,
  hoyUtc,
  mesInicioCuotas,
  parsearDiaCalendario,
  parsearFechaOperacion,
  validarFechaCalendarioIso,
} from '../common/utils/fechas.util.js';
import { cicloOrigenDePreparacion, reemplazarAnio } from '../common/utils/ciclo.util.js';
import {
  assertUnidadEnAlcance,
  esRolEducadorEfectivo,
  filtroUsuariosPorAlcance,
  resolverAlcance,
  tipoMiembroEfectivo,
} from '../common/scope/alcance.util.js';
import { CLAVES_FAMILIARES_ESTANDAR } from '../common/utils/plantillas.util.js';
import { REFERENCIA_APLICACION_SALDO } from './tesoreria.dto.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import type {
  ActualizarDescuentoFamiliaDto,
  AjustarSaldoAFavorDto,
  AplicarSaldoAFavorDto,
  ConsultaMostradorQueryDto,
  CrearConceptoDto,
  CrearPlanCuotaMensualDto,
  DesvincularHermanoDto,
  EditarCargoIndividualDto,
  EditarConceptoDto,
  EditarPagoDto,
  EditarPlanCuotaMensualDto,
  GenerarCargoIndividualDto,
  GenerarCargosDto,
  ListarCargosQueryDto,
  PrepararPlanesCicloDto,
  RegistrarPagoDto,
  SincronizarMesesPlanDto,
  VincularHermanoDto,
} from './tesoreria.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MailerService } from '../mailer/mailer.service.js';
import {
  NOMBRES_MESES,
  truncarConceptoTexto,
  aCentavos,
  asTrimmedString,
  assertSaldoCuentaDisponibleEnTx,
  calcularEstadoCargo,
  calcularMontosCargo,
  contarProtagonistasActivosEnFamilia,
  difiereDelMontoGeneral,
  esProtagonistaEnFamilia,
  prepararGrupoFamiliarCalculo,
  resolverVinculoFamiliarEfectivo,
  SELECT_GRUPO_FAMILIAR_CALCULO,
  TX_MASIVA,
  calcularResumenRecaudacion,
  centavosADecimal,
  construirFiltroRol,
  deCentavos,
  descontarMontoCargoEnTx,
  esCuotaVencida,
  extraerExcepcionIds,
  extraerUnidadesConcepto,
  liberarMontoPagadoDeCargoEnTx,
  lockFilasPorIds,
  normalizarUnidadesIdsConcepto,
  redondearDosDecimales,
  serializarConceptoCompat,
  serializarPlanCompat,
} from './tesoreria-shared.js';

/** Teléfonos del miembro y de su familia (madre, padre, tutor) sin repetir, para enviarle el recibo. */
function telefonosDeContacto(
  telefonoMiembro: string | null,
  datosFijosJson: Prisma.JsonValue,
): { etiqueta: string; numero: string }[] {
  const datos =
    datosFijosJson && typeof datosFijosJson === 'object' && !Array.isArray(datosFijosJson)
      ? (datosFijosJson as Record<string, unknown>)
      : {};
  const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const candidatos = [
    { etiqueta: 'Miembro', numero: texto(telefonoMiembro) },
    { etiqueta: 'Madre', nombre: texto(datos.madre_nombres), numero: texto(datos.madre_telefono) },
    { etiqueta: 'Padre', nombre: texto(datos.padre_nombres), numero: texto(datos.padre_telefono) },
    { etiqueta: 'Tutor/a', nombre: texto(datos.tutor_nombres), numero: texto(datos.tutor_telefono) },
  ];
  const vistos = new Set<string>();
  const telefonos: { etiqueta: string; numero: string }[] = [];
  for (const c of candidatos) {
    const digitos = c.numero.replace(/\D/g, '');
    if (digitos.length < 6 || vistos.has(digitos)) continue;
    vistos.add(digitos);
    telefonos.push({ etiqueta: 'nombre' in c && c.nombre ? `${c.etiqueta} (${c.nombre})` : c.etiqueta, numero: c.numero });
  }
  return telefonos;
}

/** True si el concepto es una cuota mensual de un mes anterior al ingreso del miembro al grupo. */
function esCuotaAnteriorAlIngreso(
  concepto: { planCuotaMensualId?: number | null; mes?: number | null; cicloAnio: number },
  fechaIngreso: Date | null | undefined,
): boolean {
  if (concepto.planCuotaMensualId == null || concepto.mes == null) return false;
  const desde = mesInicioCuotas(fechaIngreso, concepto.cicloAnio);
  return desde === null || concepto.mes < desde;
}

/** Dos planes del mismo ciclo son "el mismo" si coinciden nombre, unidad y destinatarios. */
function identidadPlan(p: { nombre: string; unidadId: number | null; destinatarioTipo: string }): string {
  return `${p.nombre.trim().toLowerCase()}|${p.unidadId ?? 'grupo'}|${p.destinatarioTipo}`;
}

function mesesDePlan(json: unknown): number[] {
  return Array.isArray(json) ? json.filter((m): m is number => Number.isInteger(m)) : [];
}

export interface OpcionesRegistrarPago {
  /**
   * Paso extra que corre en la misma transacción que el cobro, ya guardado. Si falla, el cobro
   * tampoco queda: así la aprobación de un comprobante y su pago se guardan juntos o ninguno.
   */
  alRegistrarEnTx?: (tx: Prisma.TransactionClient, pago: { id: number }) => Promise<void>;
}

@Injectable()
export class TesoreriaCuotasService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly mailer?: MailerService,
  ) {}

  private normalizarIdsExcepcion(ids?: number[]): number[] {
    if (!Array.isArray(ids)) return [];
    return Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)));
  }

  private async reemplazarExcepcionesPlanEnTx(
    tx: Prisma.TransactionClient,
    planCuotaMensualId: number,
    excepcionesIds: number[],
  ) {
    const ids = this.normalizarIdsExcepcion(excepcionesIds);
    if ((tx as any).planCuotaExcepcion?.deleteMany) {
      await (tx as any).planCuotaExcepcion.deleteMany({ where: { planCuotaMensualId } });
    }
    if (ids.length > 0 && (tx as any).planCuotaExcepcion?.createMany) {
      await (tx as any).planCuotaExcepcion.createMany({
        data: ids.map((usuarioId) => ({ planCuotaMensualId, usuarioId })),
        skipDuplicates: true,
      });
    }
  }

  private async reemplazarExcepcionesConceptoEnTx(
    tx: Prisma.TransactionClient,
    conceptoId: number,
    excepcionesIds: number[],
  ) {
    const ids = this.normalizarIdsExcepcion(excepcionesIds);
    if ((tx as any).conceptoExcepcion?.deleteMany) {
      await (tx as any).conceptoExcepcion.deleteMany({ where: { conceptoId } });
    }
    if (ids.length > 0 && (tx as any).conceptoExcepcion?.createMany) {
      await (tx as any).conceptoExcepcion.createMany({
        data: ids.map((usuarioId) => ({ conceptoId, usuarioId })),
        skipDuplicates: true,
      });
    }
  }

  private async reemplazarUnidadesConceptoEnTx(
    tx: Prisma.TransactionClient,
    conceptoId: number,
    unidadesIds: number[],
  ) {
    const ids = normalizarUnidadesIdsConcepto(unidadesIds);
    if ((tx as any).conceptoCuotaUnidad?.deleteMany) {
      await (tx as any).conceptoCuotaUnidad.deleteMany({ where: { conceptoId } });
    }
    if (ids.length > 0 && (tx as any).conceptoCuotaUnidad?.createMany) {
      await (tx as any).conceptoCuotaUnidad.createMany({
        data: ids.map((unidadId) => ({ conceptoId, unidadId })),
        skipDuplicates: true,
      });
    }
  }

  private async obtenerUnidadesIdsConceptoEnTx(
    tx: Prisma.TransactionClient,
    concepto: any,
  ): Promise<number[]> {
    const desdeObjeto = extraerUnidadesConcepto(concepto).unidadesIds;
    if (Array.isArray(concepto?.unidades) && concepto.unidades.length > 0) {
      return desdeObjeto;
    }
    if (
      !Array.isArray(concepto?.unidades) &&
      (tx as any).conceptoCuotaUnidad?.findMany &&
      concepto?.id
    ) {
      const rows = await (tx as any).conceptoCuotaUnidad.findMany({
        where: { conceptoId: concepto.id },
        select: { unidadId: true },
      });
      if (Array.isArray(rows) && rows.length > 0) {
        return Array.from(
          new Set(rows.map((r: { unidadId: number }) => r.unidadId).filter((id: number) => id > 0)),
        );
      }
    }
    return desdeObjeto;
  }

  private assertAccesoTotalConcepto(alcance: AlcanceAcceso, unidadesIds: number[]) {
    if (alcance.tipo === 'GLOBAL') return;
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para gestionar conceptos');
    }
    if (unidadesIds.length === 0) {
      throw new ForbiddenException(
        'Solo usuarios con alcance global pueden gestionar conceptos generales',
      );
    }
    const fuera = unidadesIds.some((id) => !alcance.unidadIds.includes(id));
    if (fuera) {
      if (unidadesIds.length === 1) {
        assertUnidadEnAlcance(alcance, unidadesIds[0]);
      }
      throw new ForbiddenException(
        'Este cobro incluye otras unidades: editarlo o eliminarlo requiere cubrir todas sus ramas o tener alcance global.',
      );
    }
  }

  private async obtenerMetricasPorConcepto(
    conceptoIds: number[],
    cargosWhere: Prisma.CargoMiembroWhereInput,
  ): Promise<Map<number, { totalCount: number; resumen: ReturnType<typeof calcularResumenRecaudacion> }> | null> {
    if (typeof (this.prisma.cargoMiembro as any)?.groupBy !== 'function') {
      return null;
    }
    const mapa = new Map<
      number,
      {
        totalCount: number;
        totalCargos: number;
        cargosPagados: number;
        cargosParciales: number;
        cargosPendientes: number;
        totalFacturadoCts: number;
        totalRecaudadoCts: number;
      }
    >();
    if (conceptoIds.length === 0) return new Map();

    const rows = await this.prisma.cargoMiembro.groupBy({
      by: ['conceptoId', 'estado'],
      where: {
        AND: [{ conceptoId: { in: conceptoIds } }, cargosWhere],
      },
      _count: { _all: true },
      _sum: { montoFinal: true, montoPagado: true },
    });

    for (const r of rows) {
      const entry = mapa.get(r.conceptoId) ?? {
        totalCount: 0,
        totalCargos: 0,
        cargosPagados: 0,
        cargosParciales: 0,
        cargosPendientes: 0,
        totalFacturadoCts: 0,
        totalRecaudadoCts: 0,
      };
      const cnt = r._count._all;
      entry.totalCount += cnt;
      if (r.estado !== EstadoCargo.ANULADO) {
        entry.totalCargos += cnt;
        entry.totalFacturadoCts += aCentavos(r._sum.montoFinal);
        entry.totalRecaudadoCts += aCentavos(r._sum.montoPagado);
        if (r.estado === EstadoCargo.PAGADO) entry.cargosPagados += cnt;
        else if (r.estado === EstadoCargo.PARCIAL) entry.cargosParciales += cnt;
        else if (r.estado === EstadoCargo.PENDIENTE) entry.cargosPendientes += cnt;
      }
      mapa.set(r.conceptoId, entry);
    }

    const resultado = new Map<
      number,
      { totalCount: number; resumen: ReturnType<typeof calcularResumenRecaudacion> }
    >();
    for (const [cid, e] of mapa.entries()) {
      const totalPendienteCts = Math.max(0, e.totalFacturadoCts - e.totalRecaudadoCts);
      const porcentajeCobrado =
        e.totalFacturadoCts > 0 ? Math.round((e.totalRecaudadoCts / e.totalFacturadoCts) * 100) : 0;
      resultado.set(cid, {
        totalCount: e.totalCount,
        resumen: {
          totalCargos: e.totalCargos,
          cargosPagados: e.cargosPagados,
          cargosParciales: e.cargosParciales,
          cargosPendientes: e.cargosPendientes,
          totalFacturado: deCentavos(e.totalFacturadoCts),
          totalRecaudado: deCentavos(e.totalRecaudadoCts),
          totalPendiente: deCentavos(totalPendienteCts),
          porcentajeCobrado,
        },
      });
    }
    return resultado;
  }

  /**
   * Elimina todos los cargos de un concepto y el concepto mismo.
   * Si algún cargo tenía pagos, devuelve automáticamente ese dinero al `saldoAFavor` del miembro.
   */
  private async eliminarConceptoConCargosEnTx(tx: Prisma.TransactionClient, conceptoId: number) {
    await lockFilasPorIds(tx, 'conceptos_cuota', [conceptoId]);
    const cargos = tx.cargoMiembro?.findMany
      ? await tx.cargoMiembro.findMany({ where: { conceptoId } })
      : [];
    await lockFilasPorIds(
      tx,
      'cargos_miembro',
      cargos.map((c) => c.id),
    );
    await lockFilasPorIds(
      tx,
      'usuarios',
      cargos.map((c) => c.usuarioId),
    );

    for (const cg of cargos) {
      const pagado = Number(cg.montoPagado);
      if (pagado > 0) {
        await liberarMontoPagadoDeCargoEnTx(tx, cg.id, cg.usuarioId, pagado);
      }
    }

    await tx.cargoMiembro.deleteMany({ where: { conceptoId } });
    return tx.conceptoCuota.delete({ where: { id: conceptoId } });
  }

  /**
   * Sincroniza los cargos de un concepto grupal (o mes de plan) con sus destinatarios actuales:
   * - Quita cargos de miembros excluidos o que ya no pertenecen al alcance (pasando lo pagado a Saldo a Favor).
   * - Recalcula montos y descuentos de cargos PENDIENTE o PARCIAL (respetando los ya PAGADO al 100%).
   * - Crea cargos para los nuevos miembros alcanzados.
   */
  async sincronizarCargosDeConceptoEnTx(tx: Prisma.TransactionClient, concepto: any) {
    if (
      !concepto ||
      concepto.destinatarioTipo === 'INDIVIDUAL' ||
      concepto.destinatarioTipo === 'POR_CONFIRMACION'
    ) {
      return;
    }

    let excepciones = extraerExcepcionIds(concepto);
    if (
      excepciones.length === 0 &&
      !Array.isArray(concepto.excepciones) &&
      !Array.isArray(concepto.excepcionesJson) &&
      (tx as any).conceptoExcepcion?.findMany
    ) {
      const rows = await (tx as any).conceptoExcepcion.findMany({
        where: { conceptoId: concepto.id },
        select: { usuarioId: true },
      });
      excepciones = rows.map((r: { usuarioId: number }) => r.usuarioId);
    }

    const tipoUsuarioFiltro = construirFiltroRol(concepto.destinatarioTipo, concepto.esParaEducadores);
    const unidadesIds = await this.obtenerUnidadesIdsConceptoEnTx(tx, concepto);

    const usuariosWhere: Prisma.UsuarioWhereInput = {
      activo: true,
      ...(excepciones.length > 0 ? { id: { notIn: excepciones } } : {}),
      ...tipoUsuarioFiltro,
      asignaciones: {
        some: {
          activo: true,
          ...(unidadesIds.length > 0 ? { unidadId: { in: unidadesIds } } : {}),
        },
      },
    };

    const candidatos = await tx.usuario.findMany({
      where: usuariosWhere,
      include: { grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO } },
    });

    const candidatosMap = new Map<number, any>(candidatos.map((u) => [u.id, u]));

    let cargosExistentes = tx.cargoMiembro?.findMany
      ? await tx.cargoMiembro.findMany({
          where: { conceptoId: concepto.id },
        })
      : [];
    if (cargosExistentes.length > 0 && typeof (tx as any)?.$queryRaw === 'function') {
      await lockFilasPorIds(
        tx,
        'cargos_miembro',
        cargosExistentes.map((c) => c.id),
      );
      cargosExistentes = await tx.cargoMiembro.findMany({
        where: { conceptoId: concepto.id },
      });
    }

    const montoBaseNum = Number(concepto.montoBase);
    const esCampamentoConcepto = concepto.tipo === 'CAMPAMENTO';
    const becaPorUsuario = new Map<number, Prisma.Decimal>();
    if (candidatos.length > 0 && tx.becaMiembro?.findMany) {
      const becas = await tx.becaMiembro.findMany({
        where: {
          usuarioId: { in: candidatos.map((u) => u.id) },
          cicloAnio: concepto.cicloAnio,
          activa: true,
          ...(esCampamentoConcepto ? { aplicaACampamentos: true } : { aplicaACuotas: true }),
        },
        select: { usuarioId: true, porcentaje: true },
      });
      for (const b of Array.isArray(becas) ? becas : []) {
        becaPorUsuario.set(b.usuarioId, b.porcentaje);
      }
    }

    for (const cargo of cargosExistentes) {
      // Si el cargo estaba ANULADO manualmente o ya estaba PAGADO (salvo cubierto 100% por beca: montoPagado === 0), se respeta
      const pagadoCeroExplicito =
        cargo.montoPagado !== undefined &&
        cargo.montoPagado !== null &&
        Number(cargo.montoPagado) === 0;
      if (
        cargo.estado === EstadoCargo.ANULADO ||
        (cargo.estado === EstadoCargo.PAGADO && !pagadoCeroExplicito)
      ) {
        candidatosMap.delete(cargo.usuarioId);
        continue;
      }

      const candidato = candidatosMap.get(cargo.usuarioId);

      if (!candidato) {
        // El miembro fue excluido (becado) o dejó de pertenecer a los destinatarios
        const pagado = Number(cargo.montoPagado);
        if (pagado > 0) {
          await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, cargo.usuarioId, pagado);
        }
        await tx.cargoMiembro.delete({ where: { id: cargo.id } });
        continue;
      }

      candidatosMap.delete(cargo.usuarioId);

      // El monto que alguien fijó a mano (p. ej. una beca) se respeta
      if (cargo.montoManual) continue;

      // Recalcular cargo PENDIENTE o PARCIAL
      const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
        candidato,
        candidato.grupoFamiliar,
      );
      const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
        montoBaseNum,
        concepto.permiteDescuentoHermanos ?? true,
        concepto.porcentajeDescuentoHermanos,
        grupoCalculo,
        aplicaDescuentoAlMiembro,
        becaPorUsuario.get(candidato.id),
      );

      const pagadoActualCts = aCentavos(cargo.montoPagado);
      const nuevoFinalCts = aCentavos(montoFinal);

      if (pagadoActualCts > nuevoFinalCts) {
        const excesoCts = pagadoActualCts - nuevoFinalCts;
        await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, cargo.usuarioId, deCentavos(excesoCts));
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
      } else {
        const nuevoEstado = calcularEstadoCargo(cargo.estado, cargo.montoPagado, montoFinal);
        const cambioCargo =
          aCentavos(cargo.montoOriginal) !== aCentavos(montoOriginal) ||
          aCentavos(cargo.montoDescuento) !== aCentavos(montoDescuento) ||
          aCentavos(cargo.montoFinal) !== nuevoFinalCts ||
          cargo.estado !== nuevoEstado;

        if (cambioCargo) {
          await tx.cargoMiembro.update({
            where: { id: cargo.id },
            data: {
              montoOriginal,
              montoDescuento,
              montoFinal,
              estado: nuevoEstado,
            },
          });
        }
      }
    }

    // Crear cargos para candidatos que aún no tenían cargo en este concepto
    const nuevosCargos: Prisma.CargoMiembroCreateManyInput[] = [];
    for (const u of candidatosMap.values()) {
      // Cuota mensual de un mes anterior a su ingreso al grupo: no se le cobra (los cargos ya existentes no se tocan)
      if (esCuotaAnteriorAlIngreso(concepto, u.fechaIngreso)) continue;
      const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
        u,
        u.grupoFamiliar,
      );
      const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
        montoBaseNum,
        concepto.permiteDescuentoHermanos ?? true,
        concepto.porcentajeDescuentoHermanos,
        grupoCalculo,
        aplicaDescuentoAlMiembro,
        becaPorUsuario.get(u.id),
      );
      const nuevoFinalNum = Number(montoFinal);
      const estadoInicial = nuevoFinalNum <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;

      nuevosCargos.push({
        usuarioId: u.id,
        conceptoId: concepto.id,
        montoOriginal,
        montoDescuento,
        montoFinal,
        montoPagado: new Prisma.Decimal(0),
        estado: estadoInicial,
      });
    }

    if (nuevosCargos.length > 0) {
      if (tx.cargoMiembro?.createMany) {
        await tx.cargoMiembro.createMany({ data: nuevosCargos });
      } else {
        for (const data of nuevosCargos) {
          await tx.cargoMiembro.create({ data });
        }
      }
    }
  }

  /**
   * Bloquea los cargos impagos y después los usuarios, en el mismo orden que los cobros: al revés,
   * un cobro y un cambio de familia simultáneos se trababan entre sí. Con `grupoFamiliarIds` suma a
   * todos los integrantes de esas familias.
   */
  private async bloquearCargosYUsuariosEnTx(
    tx: Prisma.TransactionClient,
    usuarioIds: number[],
    grupoFamiliarIds: Array<number | null> = [],
  ) {
    if (typeof (tx as any)?.$queryRaw !== 'function') return;
    const grupos = grupoFamiliarIds.filter((id): id is number => id != null);
    const integrantes =
      grupos.length > 0
        ? await tx.usuario.findMany({ where: { grupoFamiliarId: { in: grupos } }, select: { id: true } })
        : [];
    const ids = [...new Set([...usuarioIds, ...integrantes.map((u) => u.id)])];
    const cargos = await tx.cargoMiembro.findMany({
      where: { usuarioId: { in: ids }, estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] } },
      select: { id: true },
    });
    await lockFilasPorIds(
      tx,
      'cargos_miembro',
      cargos.map((c) => c.id),
    );
    await lockFilasPorIds(tx, 'usuarios', ids);
  }

  /**
   * Recalcula automáticamente todas las cuotas PENDIENTE o PARCIAL de los miembros indicados
   * cuando cambia su Grupo Familiar o el porcentaje de descuento familiar.
   */
  async recalcularCargosPendientesDeUsuariosEnTx(tx: Prisma.TransactionClient, usuarioIds: number[]) {
    if (usuarioIds.length === 0) return;

    await this.bloquearCargosYUsuariosEnTx(tx, usuarioIds);
    const usuarios = await tx.usuario.findMany({
      where: { id: { in: usuarioIds } },
      include: {
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
        cargos: {
          where: {
            OR: [
              { estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] } },
              { estado: EstadoCargo.PAGADO, montoPagado: 0 },
            ],
          },
          include: { concepto: true },
        },
      },
    });

    const becaPorUsuarioCiclo = new Map<
      string,
      { porcentaje: Prisma.Decimal; aplicaACuotas: boolean; aplicaACampamentos: boolean }
    >();
    const ciclosPresentes = [
      ...new Set(
        usuarios.flatMap((u) =>
          u.cargos
            .map((c) => c.concepto?.cicloAnio)
            .filter((n): n is number => typeof n === 'number'),
        ),
      ),
    ];
    if (ciclosPresentes.length > 0 && tx.becaMiembro?.findMany) {
      const becas = await tx.becaMiembro.findMany({
        where: {
          usuarioId: { in: usuarioIds },
          cicloAnio: { in: ciclosPresentes },
          activa: true,
        },
        select: {
          usuarioId: true,
          cicloAnio: true,
          porcentaje: true,
          aplicaACuotas: true,
          aplicaACampamentos: true,
        },
      });
      for (const b of Array.isArray(becas) ? becas : []) {
        becaPorUsuarioCiclo.set(`${b.usuarioId}:${b.cicloAnio}`, b);
      }
    }

    for (const u of usuarios) {
      for (const cargo of u.cargos) {
        if (!cargo.concepto || cargo.concepto.destinatarioTipo === 'INDIVIDUAL' || cargo.montoManual) continue;

        const montoBaseNum = Number(cargo.concepto.montoBase);
        const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
          u,
          u.grupoFamiliar,
        );
        const beca = becaPorUsuarioCiclo.get(`${u.id}:${cargo.concepto.cicloAnio}`);
        const porcentajeBeca = beca
          ? cargo.concepto.tipo === 'CAMPAMENTO'
            ? beca.aplicaACampamentos
              ? beca.porcentaje
              : null
            : beca.aplicaACuotas
              ? beca.porcentaje
              : null
          : null;
        const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
          montoBaseNum,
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
          await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, u.id, deCentavos(excesoCts));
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
        } else {
          const nuevoEstado = calcularEstadoCargo(cargo.estado, cargo.montoPagado, montoFinal);
          const cambioCargo =
            aCentavos(cargo.montoOriginal) !== aCentavos(montoOriginal) ||
            aCentavos(cargo.montoDescuento) !== aCentavos(montoDescuento) ||
            aCentavos(cargo.montoFinal) !== nuevoFinalCts ||
            cargo.estado !== nuevoEstado;

          if (cambioCargo) {
            await tx.cargoMiembro.update({
              where: { id: cargo.id },
              data: {
                montoOriginal,
                montoDescuento,
                montoFinal,
                estado: nuevoEstado,
              },
            });
          }
        }
      }
    }
  }

  /**
   * Asigna automáticamente las cuotas vigentes a un miembro recién dado de alta o reactivado: las del
   * ciclo indicado (por defecto el actual) desde el mes dado, y las del ciclo siguiente si ya está
   * preparado. Sin esto último, quien entra en diciembre se quedaría sin las cuotas del año nuevo.
   */
  async sincronizarCuotasMiembroActivoEnTx(
    tx: Prisma.TransactionClient,
    usuarioId: number,
    mesDesde?: number,
    cicloAnio?: number,
  ) {
    const hoyArg = hoyUtc();
    const mesEfectivo = mesDesde ?? hoyArg.getUTCMonth() + 1;
    const cicloEfectivo = cicloAnio ?? anioActual();

    const usuario = await tx.usuario.findUnique({
      where: { id: usuarioId },
      include: {
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
        asignaciones: {
          where: { activo: true },
          include: { rol: true, unidad: true },
        },
        cargos: true,
      },
    });
    if (!usuario || !usuario.activo) return;

    const unidadesMiembro = new Set(usuario.asignaciones.map((a) => a.unidadId));
    const tipoExplicitoUsuario = (usuario as { tipoMiembro?: string | null }).tipoMiembro;
    const esProtagonista =
      tipoExplicitoUsuario === 'PROTAGONISTA'
        ? true
        : tipoExplicitoUsuario === 'EDUCADOR'
          ? false
          : usuario.asignaciones.some((a) => tipoMiembroEfectivo(a.rol) === 'PROTAGONISTA');
    // Regla de Prevalencia Multirrol: Protagonista prevalece sobre Educador para cuotas cuando no hay categoría explícita en Usuario
    const esEducador =
      tipoExplicitoUsuario === 'EDUCADOR'
        ? true
        : tipoExplicitoUsuario === 'PROTAGONISTA'
          ? false
          : !esProtagonista && usuario.asignaciones.some((a) => esRolEducadorEfectivo(a.rol));

    const conceptosVigentes = await tx.conceptoCuota.findMany({
      where: {
        cicloAnio: cicloEfectivo >= anioActual() ? { gte: cicloEfectivo } : cicloEfectivo,
        destinatarioTipo: { notIn: ['INDIVIDUAL', 'POR_CONFIRMACION'] },
      },
      include: {
        excepciones: { select: { usuarioId: true } },
        unidades: { select: { unidadId: true } },
      },
    });

    // Anular cuotas pendientes futuras si el miembro dejó la unidad o cambió su categoría scout y no hubo pagos
    if (tx.cargoMiembro?.updateMany) {
      const conceptosPorId = new Map(conceptosVigentes.map((c) => [c.id, c]));
      const idsCargosAAnular: number[] = [];
      for (const c of usuario.cargos) {
        if (c.estado !== EstadoCargo.PENDIENTE || Number(c.montoPagado) > 0) continue;
        const concepto = conceptosPorId.get(c.conceptoId);
        if (
          !concepto ||
          concepto.destinatarioTipo === 'INDIVIDUAL' ||
          concepto.destinatarioTipo === 'POR_CONFIRMACION'
        ) {
          continue;
        }
        const tipoDestCargo =
          concepto.destinatarioTipo || (concepto.esParaEducadores ? 'EDUCADORES' : 'TODOS');
        const unidadesConcepto = extraerUnidadesConcepto(concepto).unidadesIds;
        const fueraDeUnidad =
          unidadesConcepto.length > 0 && !unidadesConcepto.some((uid) => unidadesMiembro.has(uid));
        const fueraDeCategoria =
          (tipoDestCargo === 'EDUCADORES' && !esEducador) ||
          (tipoDestCargo === 'PROTAGONISTAS' && !esProtagonista);
        if (fueraDeUnidad || fueraDeCategoria) {
          if (
            concepto.planCuotaMensualId === null ||
            concepto.mes === null ||
            concepto.cicloAnio > cicloEfectivo ||
            concepto.mes >= mesEfectivo
          ) {
            idsCargosAAnular.push(c.id);
          }
        }
      }
      if (idsCargosAAnular.length > 0) {
        await tx.cargoMiembro.updateMany({
          where: { id: { in: idsCargosAAnular }, estado: EstadoCargo.PENDIENTE, montoPagado: 0 },
          data: { estado: EstadoCargo.ANULADO },
        });
      }
    }

    const hoy = hoyArg;

    const becaPorCicloUsuario = new Map<
      number,
      { porcentaje: Prisma.Decimal; aplicaACuotas: boolean; aplicaACampamentos: boolean }
    >();
    const ciclosConceptos = [...new Set(conceptosVigentes.map((c) => c.cicloAnio))];
    if (ciclosConceptos.length > 0 && tx.becaMiembro?.findMany) {
      const becas = await tx.becaMiembro.findMany({
        where: {
          usuarioId: usuario.id,
          cicloAnio: { in: ciclosConceptos },
          activa: true,
        },
        select: {
          cicloAnio: true,
          porcentaje: true,
          aplicaACuotas: true,
          aplicaACampamentos: true,
        },
      });
      for (const b of Array.isArray(becas) ? becas : []) {
        becaPorCicloUsuario.set(b.cicloAnio, b);
      }
    }

    for (const concepto of conceptosVigentes) {
      // Si es cuota mensual, solo asignar desde mesDesde en adelante (el ciclo siguiente va completo)
      if (
        concepto.planCuotaMensualId !== null &&
        concepto.mes !== null &&
        concepto.cicloAnio <= cicloEfectivo &&
        concepto.mes < mesEfectivo
      ) {
        continue;
      }
      if (esCuotaAnteriorAlIngreso(concepto, usuario.fechaIngreso)) continue;
      // Si es evento suelto con fecha de vencimiento ya pasada, no asignar retroactivamente
      if (
        concepto.planCuotaMensualId === null &&
        concepto.fechaVencimiento &&
        new Date(concepto.fechaVencimiento) < hoy
      ) {
        continue;
      }

      // Verificar unidad(es)
      const unidadesConcepto = extraerUnidadesConcepto(concepto).unidadesIds;
      if (unidadesConcepto.length > 0 && !unidadesConcepto.some((uid) => unidadesMiembro.has(uid))) {
        continue;
      }

      // Verificar rol destinatario
      const tipoDest = concepto.destinatarioTipo || (concepto.esParaEducadores ? 'EDUCADORES' : 'TODOS');
      if (tipoDest === 'EDUCADORES' && !esEducador) continue;
      if (tipoDest === 'PROTAGONISTAS' && !esProtagonista) continue;

      // Verificar excepciones
      const excepciones = extraerExcepcionIds(concepto);
      if (excepciones.includes(usuario.id)) continue;

      const cargosDelConcepto = usuario.cargos.filter((c) => c.conceptoId === concepto.id);
      const cargoExistente =
        cargosDelConcepto.find((c) => c.estado !== EstadoCargo.ANULADO) ??
        cargosDelConcepto.find((c) => c.anuladoManual) ??
        cargosDelConcepto[0];
      const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
        usuario,
        usuario.grupoFamiliar,
      );
      const becaConcepto = becaPorCicloUsuario.get(concepto.cicloAnio);
      const porcentajeBecaConcepto = becaConcepto
        ? concepto.tipo === 'CAMPAMENTO'
          ? becaConcepto.aplicaACampamentos
            ? becaConcepto.porcentaje
            : null
          : becaConcepto.aplicaACuotas
            ? becaConcepto.porcentaje
            : null
        : null;
      const { montoOriginal, montoDescuento, montoFinal } = cargoExistente?.montoManual
        ? cargoExistente
        : calcularMontosCargo(
            Number(concepto.montoBase),
            concepto.permiteDescuentoHermanos ?? true,
            concepto.porcentajeDescuentoHermanos,
            grupoCalculo,
            aplicaDescuentoAlMiembro,
            porcentajeBecaConcepto,
          );

      if (cargoExistente) {
        // Lo que se anuló solo (baja, cambio de rama) vuelve; lo que anuló Tesorería a mano, no
        if (cargoExistente.estado === EstadoCargo.ANULADO && !cargoExistente.anuladoManual) {
          const nuevoFinalNum = Number(montoFinal);
          const estadoReactivado = nuevoFinalNum <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;
          await tx.cargoMiembro.update({
            where: { id: cargoExistente.id },
            data: {
              montoOriginal,
              montoDescuento,
              montoFinal,
              montoPagado: new Prisma.Decimal(0),
              estado: estadoReactivado,
            },
          });
        }
      } else {
        const nuevoFinalNum = Number(montoFinal);
        const estadoInicial = nuevoFinalNum <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;
        await tx.cargoMiembro.create({
          data: {
            usuarioId: usuario.id,
            conceptoId: concepto.id,
            montoOriginal,
            montoDescuento,
            montoFinal,
            montoPagado: new Prisma.Decimal(0),
            estado: estadoInicial,
          },
        });
      }
    }

    await this.reactivarCargosDeCampamentosConfirmadosEnTx(tx, usuario);
  }

  /**
   * La baja anula el cargo del campamento pero la inscripción sigue confirmada: al volver, se le
   * cobra de nuevo si el campamento todavía no terminó ni se canceló.
   */
  private async reactivarCargosDeCampamentosConfirmadosEnTx(
    tx: Prisma.TransactionClient,
    usuario: {
      id: number;
      tipoMiembro?: string | null;
      vinculoFamiliar?: VinculoFamiliar | null;
      grupoFamiliar: {
        porcentajeDescuentoHermanos: Prisma.Decimal;
        miembros?: Array<{
          activo?: boolean;
          tipoMiembro?: string | null;
          vinculoFamiliar?: VinculoFamiliar | null;
        }>;
      } | null;
    },
  ) {
    if (!tx.campamentoInscripcion?.findMany) return;
    const inscripciones = await tx.campamentoInscripcion.findMany({
      where: {
        usuarioId: usuario.id,
        estado: 'CONFIRMADO',
        cargo: { estado: EstadoCargo.ANULADO, anuladoManual: false },
        campamento: { estado: { not: 'CANCELADO' }, fechaFin: { gte: hoyUtc() }, costoBase: { gt: 0 } },
      },
      include: { cargo: true, campamento: true },
    });
    const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
      usuario,
      usuario.grupoFamiliar,
    );
    const becaCampPorCiclo = new Map<number, Prisma.Decimal>();
    const ciclosCamp = [...new Set(inscripciones.map((i) => i.campamento.cicloAnio))];
    if (ciclosCamp.length > 0 && tx.becaMiembro?.findMany) {
      const becas = await tx.becaMiembro.findMany({
        where: {
          usuarioId: usuario.id,
          cicloAnio: { in: ciclosCamp },
          activa: true,
          aplicaACampamentos: true,
        },
        select: { cicloAnio: true, porcentaje: true },
      });
      for (const b of Array.isArray(becas) ? becas : []) {
        becaCampPorCiclo.set(b.cicloAnio, b.porcentaje);
      }
    }
    for (const { cargo, campamento } of inscripciones) {
      if (!cargo) continue;
      const { montoOriginal, montoDescuento, montoFinal } = cargo.montoManual
        ? cargo
        : calcularMontosCargo(
            campamento.costoBase,
            campamento.permiteDescuentoHermanos,
            campamento.porcentajeDescuentoHermanos,
            grupoCalculo,
            aplicaDescuentoAlMiembro,
            becaCampPorCiclo.get(campamento.cicloAnio),
          );
      await tx.cargoMiembro.update({
        where: { id: cargo.id },
        data: {
          montoOriginal,
          montoDescuento,
          montoFinal,
          montoPagado: new Prisma.Decimal(0),
          estado: Number(montoFinal) <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE,
        },
      });
    }
  }

  /** Un confirmado en un campamento vigente no puede quedar sin cobro: se gestiona desde Campamentos. */
  private assertNoDejaConfirmadoSinCobro(
    inscripcion: { estado: string; campamento: { estado: string } } | null | undefined,
  ) {
    if (inscripcion?.estado === 'CONFIRMADO' && inscripcion.campamento.estado !== 'CANCELADO') {
      throw new ConflictException(
        'Está confirmado en el campamento. Si no va, cambiá su asistencia en Campamentos; si no paga, editá la cuota y poné un descuento por el total.',
      );
    }
  }

  /**
   * Al dar de baja a un miembro (`activo = false`), anula automáticamente todas sus cuotas impagas (`PENDIENTE`).
   */
  async anularCargosImpagosDeMiembroEnTx(tx: Prisma.TransactionClient, usuarioId: number) {
    await tx.cargoMiembro.updateMany({
      where: {
        usuarioId,
        estado: EstadoCargo.PENDIENTE,
        montoPagado: 0,
      },
      data: {
        estado: EstadoCargo.ANULADO,
      },
    });
  }

  // ===========================================================================
  // 1. PLANES DE CUOTA MENSUAL (CUADROS ANUALES)
  // ===========================================================================

  async listarPlanesCuotaMensual(alcance: AlcanceAcceso, cicloAnio?: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para ver planes generales');
    }

    const where: Prisma.PlanCuotaMensualWhereInput = {
      ...(cicloAnio ? { cicloAnio } : {}),
      ...(alcance.tipo === 'UNIDAD'
        ? { OR: [{ unidadId: null }, { unidadId: { in: alcance.unidadIds } }] }
        : {}),
    };

    const cargosWhere: Prisma.CargoMiembroWhereInput =
      alcance.tipo === 'UNIDAD' ? { usuario: filtroUsuariosPorAlcance(alcance) } : {};
    const usarGroupBy = typeof (this.prisma.cargoMiembro as any)?.groupBy === 'function';

    const planes = await this.prisma.planCuotaMensual.findMany({
      where,
      orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
      take: 200,
      include: {
        unidad: { select: { id: true, nombre: true } },
        rubro: { select: { id: true, nombre: true } },
        excepciones: { select: { usuarioId: true } },
        conceptos: {
          orderBy: { mes: 'asc' },
          include: {
            excepciones: { select: { usuarioId: true } },
            _count: { select: { cargos: { where: cargosWhere } } },
            ...(usarGroupBy
              ? {}
              : {
                  cargos: {
                    where: cargosWhere,
                    select: {
                      id: true,
                      montoFinal: true,
                      montoPagado: true,
                      estado: true,
                    },
                  },
                }),
          },
        },
      },
    });

    const metricasPorConcepto = usarGroupBy
      ? await this.obtenerMetricasPorConcepto(
          planes.flatMap((p) => p.conceptos.map((c) => c.id)),
          cargosWhere,
        )
      : null;

    return planes.map((p) => {
      const conceptosConResumen = p.conceptos.map((c: any) => {
        const metrica = metricasPorConcepto?.get(c.id);
        const resumenMes = metrica
          ? metrica.resumen
          : calcularResumenRecaudacion(c.cargos || []);
        return {
          ...serializarConceptoCompat(c),
          resumenMes,
        };
      });

      const resumenRecaudacion = usarGroupBy
        ? this.combinarResumenesRecaudacion(conceptosConResumen.map((c) => c.resumenMes))
        : calcularResumenRecaudacion(p.conceptos.flatMap((c: any) => c.cargos || []));

      return {
        ...serializarPlanCompat(p),
        resumenRecaudacion,
        conceptos: conceptosConResumen,
      };
    });
  }

  private combinarResumenesRecaudacion(
    resumenes: Array<ReturnType<typeof calcularResumenRecaudacion>>,
  ) {
    let totalCargos = 0;
    let cargosPagados = 0;
    let cargosParciales = 0;
    let cargosPendientes = 0;
    let totalFacturadoCts = 0;
    let totalRecaudadoCts = 0;

    for (const r of resumenes) {
      totalCargos += r.totalCargos;
      cargosPagados += r.cargosPagados;
      cargosParciales += r.cargosParciales;
      cargosPendientes += r.cargosPendientes;
      totalFacturadoCts += aCentavos(r.totalFacturado);
      totalRecaudadoCts += aCentavos(r.totalRecaudado);
    }

    const totalPendienteCts = Math.max(0, totalFacturadoCts - totalRecaudadoCts);
    const porcentajeCobrado =
      totalFacturadoCts > 0 ? Math.round((totalRecaudadoCts / totalFacturadoCts) * 100) : 0;

    return {
      totalCargos,
      cargosPagados,
      cargosParciales,
      cargosPendientes,
      totalFacturado: deCentavos(totalFacturadoCts),
      totalRecaudado: deCentavos(totalRecaudadoCts),
      totalPendiente: deCentavos(totalPendienteCts),
      porcentajeCobrado,
    };
  }

  async crearPlanCuotaMensual(alcance: AlcanceAcceso, dto: CrearPlanCuotaMensualDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    if (dto.unidadId) {
      assertUnidadEnAlcance(alcance, dto.unidadId);
    } else if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Solo usuarios con alcance global pueden crear planes generales');
    }
    if (dto.rubroId != null) {
      await this.validarRubroIngresoEnAlcance(this.prisma, alcance, dto.rubroId);
    }

    return this.prisma.$transaction((tx) => this.crearPlanEnTx(tx, dto), { timeout: 20000 });
  }

  /** Crea el plan y las cuotas de sus meses. Los permisos y el rubro se validan antes. */
  private async crearPlanEnTx(tx: Prisma.TransactionClient, dto: CrearPlanCuotaMensualDto) {
    const mesesUnicos = [...new Set(dto.mesesHabilitados)].sort((a, b) => a - b);
    let rubroIdPlan = dto.rubroId ?? null;
    if (!rubroIdPlan) {
      const rubroCuota = await tx.rubroContable.findFirst({
        where: {
          tipo: TipoRubro.INGRESO,
          activo: true,
          nombre: { contains: 'Cuota', mode: 'insensitive' },
        },
      });
      if (rubroCuota) rubroIdPlan = rubroCuota.id;
    }

    const excepcionesIds = this.normalizarIdsExcepcion(dto.excepcionesIds);
    const plan = await tx.planCuotaMensual.create({
      data: {
        nombre: dto.nombre,
        cicloAnio: dto.cicloAnio,
        montoMensual: redondearDosDecimales(dto.montoMensual),
        diaVencimiento: dto.diaVencimiento,
        mesesHabilitadosJson: mesesUnicos,
        destinatarioTipo: dto.destinatarioTipo,
        unidadId: dto.unidadId ?? null,
        rubroId: rubroIdPlan,
        permiteDescuentoHermanos: dto.permiteDescuentoHermanos ?? true,
        porcentajeDescuentoHermanos:
          dto.porcentajeDescuentoHermanos !== undefined && dto.porcentajeDescuentoHermanos !== null
            ? redondearDosDecimales(dto.porcentajeDescuentoHermanos)
            : null,
        ...(excepcionesIds.length > 0
          ? {
              excepciones: {
                create: excepcionesIds.map((usuarioId) => ({ usuarioId })),
              },
            }
          : {}),
      },
      include: {
        unidad: true,
        excepciones: { select: { usuarioId: true } },
      },
    });

    for (const m of mesesUnicos) {
      await this.sincronizarMesDePlanEnTx(tx, plan, m);
    }

    return serializarPlanCompat(plan);
  }

  /**
   * Cobros mensuales activos del año anterior, con el nombre que tendrían en `cicloDestino`.
   * Quien tiene alcance de unidad solo ve (y copia) los de sus unidades.
   */
  async previsualizarPlanesCiclo(alcance: AlcanceAcceso, cicloDestino: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const cicloOrigen = cicloOrigenDePreparacion(cicloDestino);
    const filtroAlcance: Prisma.PlanCuotaMensualWhereInput =
      alcance.tipo === 'UNIDAD' ? { unidadId: { in: alcance.unidadIds } } : {};
    const [origen, destino] = await Promise.all([
      this.prisma.planCuotaMensual.findMany({
        where: { ...filtroAlcance, cicloAnio: cicloOrigen, activa: true },
        orderBy: { id: 'asc' },
        include: {
          unidad: { select: { id: true, nombre: true } },
          excepciones: { select: { usuarioId: true } },
        },
      }),
      this.prisma.planCuotaMensual.findMany({
        where: { ...filtroAlcance, cicloAnio: cicloDestino },
        select: { nombre: true, unidadId: true, destinatarioTipo: true },
      }),
    ]);
    const yaEnDestino = new Set(destino.map(identidadPlan));

    return {
      cicloOrigen,
      cicloDestino,
      items: origen.map((p) => {
        const nombreNuevo = reemplazarAnio(p.nombre, cicloOrigen, cicloDestino);
        return {
          planId: p.id,
          nombre: p.nombre,
          nombreNuevo,
          montoMensual: Number(p.montoMensual),
          destinatarioTipo: p.destinatarioTipo,
          unidad: p.unidad,
          mesesHabilitados: mesesDePlan(p.mesesHabilitadosJson),
          becados: p.excepciones.length,
          yaPreparado: yaEnDestino.has(identidadPlan({ ...p, nombre: nombreNuevo })),
        };
      }),
    };
  }

  /**
   * Copia los cobros elegidos al ciclo indicado con su monto nuevo y genera las cuotas de cada mes.
   * Todo o nada, y repetirla no duplica: los que ya están en el ciclo se saltean.
   */
  async prepararPlanesCiclo(alcance: AlcanceAcceso, dto: PrepararPlanesCicloDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const cicloOrigen = cicloOrigenDePreparacion(dto.cicloAnio);
    const montoPorPlan = new Map(dto.planes.map((p) => [p.planId, p.montoMensual]));
    const ids = [...montoPorPlan.keys()];

    return this.prisma.$transaction(
      async (tx) => {
        // Dos copias simultáneas esperan acá: la segunda ya ve lo que creó la primera.
        await lockFilasPorIds(tx, 'planes_cuota_mensual', ids);
        const origen = await tx.planCuotaMensual.findMany({
          where: { id: { in: ids }, cicloAnio: cicloOrigen, activa: true },
          orderBy: { id: 'asc' },
          include: {
            rubro: { select: { activo: true } },
            excepciones: { select: { usuarioId: true } },
          },
        });
        if (origen.length !== ids.length) {
          throw new BadRequestException(
            `Algún cobro elegido ya no está en el ciclo ${cicloOrigen}. Actualizá la lista y probá de nuevo.`,
          );
        }
        for (const p of origen) {
          if (p.unidadId) assertUnidadEnAlcance(alcance, p.unidadId);
          else if (alcance.tipo !== 'GLOBAL') {
            throw new ForbiddenException('Solo usuarios con alcance global pueden crear planes generales');
          }
        }

        const existentes = await tx.planCuotaMensual.findMany({
          where: { cicloAnio: dto.cicloAnio },
          select: { nombre: true, unidadId: true, destinatarioTipo: true },
        });
        const yaEnDestino = new Set(existentes.map(identidadPlan));

        let creados = 0;
        for (const p of origen) {
          const nombre = reemplazarAnio(p.nombre, cicloOrigen, dto.cicloAnio);
          const identidad = identidadPlan({ ...p, nombre });
          if (yaEnDestino.has(identidad)) continue;
          await this.crearPlanEnTx(tx, {
            nombre,
            cicloAnio: dto.cicloAnio,
            montoMensual: montoPorPlan.get(p.id) as number,
            diaVencimiento: p.diaVencimiento,
            mesesHabilitados: mesesDePlan(p.mesesHabilitadosJson),
            destinatarioTipo: p.destinatarioTipo as CrearPlanCuotaMensualDto['destinatarioTipo'],
            unidadId: p.unidadId,
            // Un rubro desactivado no se arrastra: queda el de cuotas por defecto.
            rubroId: p.rubro?.activo ? p.rubroId : null,
            permiteDescuentoHermanos: p.permiteDescuentoHermanos,
            porcentajeDescuentoHermanos:
              p.porcentajeDescuentoHermanos === null ? null : Number(p.porcentajeDescuentoHermanos),
            excepcionesIds: p.excepciones.map((e) => e.usuarioId),
          });
          yaEnDestino.add(identidad);
          creados++;
        }
        return {
          cicloAnio: dto.cicloAnio,
          creados,
          yaExistian: origen.length - creados,
          mensaje: `${creados} cobros mensuales copiados al ciclo ${dto.cicloAnio}`,
        };
      },
      { maxWait: 10000, timeout: 60000 },
    );
  }

  async sincronizarMesesPlan(alcance: AlcanceAcceso, planId: number, dto: SincronizarMesesPlanDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const plan = await this.prisma.planCuotaMensual.findUnique({
      where: { id: planId },
      include: {
        unidad: true,
        conceptos: true,
        excepciones: { select: { usuarioId: true } },
      },
    });
    if (!plan) throw new NotFoundException('Plan no encontrado');

    if (plan.unidadId) {
      assertUnidadEnAlcance(alcance, plan.unidadId);
    } else if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException();
    }

    const nuevosMeses = [...new Set(dto.mesesHabilitados)].sort((a, b) => a - b);
    const nuevosMesesSet = new Set(nuevosMeses);

    return this.prisma.$transaction(async (tx) => {
      const planActualizado = await tx.planCuotaMensual.update({
        where: { id: planId },
        data: {
          mesesHabilitadosJson: nuevosMeses,
        },
        include: {
          unidad: true,
          excepciones: { select: { usuarioId: true } },
        },
      });

      // 1. Eliminar los meses que fueron desmarcados (acreditando pagos previos a Saldo a Favor)
      for (const conceptoExistente of plan.conceptos) {
        if (conceptoExistente.mes !== null && !nuevosMesesSet.has(conceptoExistente.mes)) {
          await this.eliminarConceptoConCargosEnTx(tx, conceptoExistente.id);
        }
      }

      // 2. Crear o sincronizar los meses habilitados
      for (const m of nuevosMeses) {
        await this.sincronizarMesDePlanEnTx(tx, planActualizado, m);
      }

      return serializarPlanCompat(planActualizado);
    }, { timeout: 20000 });
  }

  async editarPlanCuotaMensual(alcance: AlcanceAcceso, id: number, dto: EditarPlanCuotaMensualDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const actual = await this.prisma.planCuotaMensual.findUnique({
      where: { id },
      include: {
        conceptos: true,
        excepciones: { select: { usuarioId: true } },
      },
    });
    if (!actual) throw new NotFoundException('Plan no encontrado');

    if (actual.unidadId) {
      assertUnidadEnAlcance(alcance, actual.unidadId);
    } else if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException();
    }

    if (dto.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, dto.unidadId);
    }
    // Si no cambia, no se revalida: el plan o concepto puede tener un rubro ya desactivado.
    if (dto.rubroId != null && dto.rubroId !== actual.rubroId) {
      await this.validarRubroIngresoEnAlcance(this.prisma, alcance, dto.rubroId);
    }

    const mesesFinales: number[] = dto.mesesHabilitados
      ? [...new Set(dto.mesesHabilitados)].sort((a, b) => a - b)
      : Array.isArray(actual.mesesHabilitadosJson)
        ? (actual.mesesHabilitadosJson as number[])
        : [];
    const mesesFinalesSet = new Set(mesesFinales);

    return this.prisma.$transaction(async (tx) => {
      if (dto.excepcionesIds !== undefined) {
        await this.reemplazarExcepcionesPlanEnTx(tx, id, dto.excepcionesIds);
      }

      const planActualizado = await tx.planCuotaMensual.update({
        where: { id },
        data: {
          nombre: dto.nombre,
          cicloAnio: dto.cicloAnio,
          montoMensual: dto.montoMensual !== undefined ? redondearDosDecimales(dto.montoMensual) : undefined,
          diaVencimiento: dto.diaVencimiento,
          mesesHabilitadosJson: mesesFinales,
          destinatarioTipo: dto.destinatarioTipo,
          unidadId: dto.unidadId !== undefined ? dto.unidadId : undefined,
          rubroId: dto.rubroId !== undefined ? dto.rubroId : undefined,
          permiteDescuentoHermanos: dto.permiteDescuentoHermanos,
          porcentajeDescuentoHermanos:
            dto.porcentajeDescuentoHermanos !== undefined
              ? dto.porcentajeDescuentoHermanos !== null
                ? redondearDosDecimales(dto.porcentajeDescuentoHermanos)
                : null
              : undefined,
        },
        include: {
          unidad: true,
          excepciones: { select: { usuarioId: true } },
        },
      });

      // 1. Eliminar conceptos/cargos de meses que hayan sido desmarcados
      for (const conceptoExistente of actual.conceptos) {
        if (conceptoExistente.mes !== null && !mesesFinalesSet.has(conceptoExistente.mes)) {
          await this.eliminarConceptoConCargosEnTx(tx, conceptoExistente.id);
        }
      }

      // 2. Actualizar y recalcular todos los meses habilitados del plan
      for (const m of mesesFinales) {
        await this.sincronizarMesDePlanEnTx(tx, planActualizado, m);
      }

      return serializarPlanCompat(planActualizado);
    }, { timeout: 20000 });
  }

  async eliminarPlanCuotaMensual(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const plan = await this.prisma.planCuotaMensual.findUnique({
      where: { id },
      include: {
        conceptos: true,
      },
    });
    if (!plan) throw new NotFoundException('Plan no encontrado');

    if (plan.unidadId) {
      assertUnidadEnAlcance(alcance, plan.unidadId);
    } else if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException();
    }

    return this.prisma.$transaction(async (tx) => {
      for (const c of plan.conceptos) {
        await this.eliminarConceptoConCargosEnTx(tx, c.id);
      }
      return tx.planCuotaMensual.delete({ where: { id } });
    }, { timeout: 20000 });
  }

  async sincronizarMesDePlanEnTx(tx: Prisma.TransactionClient, plan: any, mesNum: number) {
    const nombreMes = NOMBRES_MESES[mesNum - 1] || `Mes ${mesNum}`;
    const ultimoDiaDelMes = new Date(Date.UTC(plan.cicloAnio, mesNum, 0)).getUTCDate();
    const diaReal = Math.min(plan.diaVencimiento || 10, ultimoDiaDelMes);
    const fechaVto = new Date(Date.UTC(plan.cicloAnio, mesNum - 1, diaReal));

    let concepto = await tx.conceptoCuota.findFirst({
      where: {
        planCuotaMensualId: plan.id,
        mes: mesNum,
      },
    });

    const excepcionesPlan = extraerExcepcionIds(plan);
    const datosConcepto = {
      nombre: `${plan.nombre} - ${nombreMes}`,
      tipo: 'CUOTA_MENSUAL',
      montoBase: plan.montoMensual,
      cicloAnio: plan.cicloAnio,
      mes: mesNum,
      fechaVencimiento: fechaVto,
      planCuotaMensualId: plan.id,
      destinatarioTipo: plan.destinatarioTipo,
      unidadId: plan.unidadId,
      rubroId: plan.rubroId ?? null,
      permiteDescuentoHermanos: plan.permiteDescuentoHermanos,
      porcentajeDescuentoHermanos: plan.porcentajeDescuentoHermanos,
      esParaEducadores: plan.destinatarioTipo === 'EDUCADORES',
    };

    if (!concepto) {
      concepto = await tx.conceptoCuota.create({
        data: datosConcepto,
      });
    } else {
      concepto = await tx.conceptoCuota.update({
        where: { id: concepto.id },
        data: datosConcepto,
      });
    }

    await this.reemplazarExcepcionesConceptoEnTx(tx, concepto.id, excepcionesPlan);

    await this.sincronizarCargosDeConceptoEnTx(tx, {
      ...concepto,
      excepciones: excepcionesPlan.map((usuarioId) => ({ usuarioId })),
    });
  }

  // ===========================================================================
  // 2. CONCEPTOS DE CUOTA (CAMPAMENTOS, EVENTOS Y COBROS EXTRAORDINARIOS)
  // ===========================================================================

  async listarConceptos(alcance: AlcanceAcceso, cicloAnio?: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para ver conceptos generales');
    }

    const where: Prisma.ConceptoCuotaWhereInput = {
      ...(cicloAnio ? { cicloAnio } : {}),
      destinatarioTipo: { not: 'INDIVIDUAL' },
      ...(alcance.tipo === 'UNIDAD'
        ? {
            OR: [
              {
                AND: [
                  { unidadId: null },
                  { unidades: { none: {} } },
                  {
                    OR: [
                      { campamento: { is: null } },
                      { campamento: { unidades: { none: {} } } },
                    ],
                  },
                ],
              },
              { unidadId: { in: alcance.unidadIds } },
              { unidades: { some: { unidadId: { in: alcance.unidadIds } } } },
              { campamento: { unidades: { some: { unidadId: { in: alcance.unidadIds } } } } },
            ],
          }
        : {}),
    };

    const cargosWhere: Prisma.CargoMiembroWhereInput =
      alcance.tipo === 'UNIDAD' ? { usuario: filtroUsuariosPorAlcance(alcance) } : {};
    const usarGroupBy = typeof (this.prisma.cargoMiembro as any)?.groupBy === 'function';

    const conceptos = await this.prisma.conceptoCuota.findMany({
      where,
      orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
      take: 200,
      include: {
        unidad: { select: { id: true, nombre: true } },
        unidades: { include: { unidad: { select: { id: true, nombre: true } } } },
        campamento: {
          select: {
            unidades: { include: { unidad: { select: { id: true, nombre: true } } } },
          },
        },
        rubro: { select: { id: true, nombre: true } },
        excepciones: { select: { usuarioId: true } },
        _count: { select: { cargos: { where: cargosWhere } } },
        ...(usarGroupBy
          ? {}
          : {
              cargos: {
                where: cargosWhere,
                select: {
                  id: true,
                  montoFinal: true,
                  montoPagado: true,
                  estado: true,
                },
              },
            }),
      },
    });

    const metricasPorConcepto = usarGroupBy
      ? await this.obtenerMetricasPorConcepto(
          conceptos.map((c) => c.id),
          cargosWhere,
        )
      : null;

    return conceptos.map((c: any) => {
      const metrica = metricasPorConcepto?.get(c.id);
      return {
        ...serializarConceptoCompat(c),
        resumenRecaudacion: metrica ? metrica.resumen : calcularResumenRecaudacion(c.cargos || []),
      };
    });
  }

  private async validarRubroIngresoEnAlcance(
    db: { rubroContable?: { findUnique?: (...args: any[]) => Promise<any> } },
    alcance: AlcanceAcceso,
    rubroId: number | null | undefined,
  ): Promise<void> {
    if (rubroId == null || !db?.rubroContable?.findUnique) return;
    const rubro = await db.rubroContable.findUnique({
      where: { id: rubroId },
      select: { id: true, activo: true, tipo: true, unidadId: true },
    });
    if (!rubro) throw new NotFoundException('El rubro contable especificado no existe');
    if (!rubro.activo) throw new BadRequestException('El rubro contable seleccionado está inactivo');
    if (rubro.tipo !== TipoRubro.INGRESO) {
      throw new BadRequestException('El rubro seleccionado debe ser de tipo INGRESO');
    }
    if (rubro.unidadId != null) {
      assertUnidadEnAlcance(alcance, rubro.unidadId);
    }
  }

  async crearConcepto(alcance: AlcanceAcceso, dto: CrearConceptoDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para gestionar conceptos');
    }
    const unidadesIds = normalizarUnidadesIdsConcepto(dto.unidadesIds, dto.unidadId);
    this.assertAccesoTotalConcepto(alcance, unidadesIds);
    if (unidadesIds.length > 0 && (this.prisma as any).unidadOrganizativa?.findMany) {
      const validas = await (this.prisma as any).unidadOrganizativa.findMany({
        where: { id: { in: unidadesIds }, activa: true },
        select: { id: true },
      });
      if (!Array.isArray(validas) || validas.length !== unidadesIds.length) {
        throw new BadRequestException('Una o más ramas seleccionadas no existen o están inactivas');
      }
    }
    if (dto.rubroId != null) {
      await this.validarRubroIngresoEnAlcance(this.prisma, alcance, dto.rubroId);
    }
    if (dto.planCuotaMensualId != null && this.prisma.planCuotaMensual?.findUnique) {
      const plan = await this.prisma.planCuotaMensual.findUnique({
        where: { id: dto.planCuotaMensualId },
        select: { id: true, unidadId: true },
      });
      if (!plan) throw new NotFoundException('El plan mensual especificado no existe');
      if (plan.unidadId) {
        assertUnidadEnAlcance(alcance, plan.unidadId);
      } else if (alcance.tipo !== 'GLOBAL') {
        throw new ForbiddenException('Solo usuarios con alcance global pueden vincular conceptos a planes generales');
      }
    }

    const unidadIdPrincipal = unidadesIds.length === 1 ? unidadesIds[0] : null;
    const destinatarioTipo = dto.destinatarioTipo ?? (dto.esParaEducadores ? 'EDUCADORES' : 'TODOS');
    const excepcionesIds = this.normalizarIdsExcepcion(dto.excepcionesIds);
    const dataCreacion: Prisma.ConceptoCuotaCreateInput = {
      nombre: dto.nombre,
      tipo: dto.tipo ?? 'CAMPAMENTO',
      montoBase: redondearDosDecimales(dto.montoBase),
      cicloAnio: dto.cicloAnio,
      fechaVencimiento: dto.fechaVencimiento ? parsearDiaCalendario(dto.fechaVencimiento) : null,
      permiteDescuentoHermanos: dto.permiteDescuentoHermanos ?? true,
      porcentajeDescuentoHermanos:
        dto.porcentajeDescuentoHermanos !== undefined && dto.porcentajeDescuentoHermanos !== null
          ? redondearDosDecimales(dto.porcentajeDescuentoHermanos)
          : null,
      esParaEducadores: dto.esParaEducadores ?? destinatarioTipo === 'EDUCADORES',
      destinatarioTipo,
      mes: dto.mes ?? null,
      ...(dto.planCuotaMensualId ? { planCuotaMensual: { connect: { id: dto.planCuotaMensualId } } } : {}),
      ...(unidadIdPrincipal ? { unidad: { connect: { id: unidadIdPrincipal } } } : {}),
      ...(dto.rubroId ? { rubro: { connect: { id: dto.rubroId } } } : {}),
      ...(excepcionesIds.length > 0
        ? {
            excepciones: {
              create: excepcionesIds.map((usuarioId) => ({ usuarioId })),
            },
          }
        : {}),
      ...(unidadesIds.length > 0 && (this.prisma as any).conceptoCuotaUnidad
        ? {
            unidades: {
              create: unidadesIds.map((unidadId) => ({ unidadId })),
            },
          }
        : {}),
    };
    const includeConcepto = {
      unidad: { select: { id: true, nombre: true } },
      excepciones: { select: { usuarioId: true } },
      ...((this.prisma as any).conceptoCuotaUnidad
        ? { unidades: { include: { unidad: { select: { id: true, nombre: true } } } } }
        : {}),
    };

    if (this.prisma.$transaction && dto.generarCargosInmediatos !== false && destinatarioTipo !== 'INDIVIDUAL') {
      return this.prisma.$transaction(async (tx) => {
        const concepto = await tx.conceptoCuota.create({
          data: dataCreacion,
          include: includeConcepto,
        });

        await this.sincronizarCargosDeConceptoEnTx(tx, concepto);
        return serializarConceptoCompat(concepto);
      }, TX_MASIVA);
    }

    const creado = await this.prisma.conceptoCuota.create({
      data: dataCreacion,
      include: includeConcepto,
    });
    return serializarConceptoCompat(creado);
  }

  /**
   * Los conceptos `POR_CONFIRMACION` pertenecen a un campamento: sus cargos se generan al
   * confirmar asistencia. Editarlos o eliminarlos desde Tesorería rompería ese vínculo.
   */
  private assertNoEsConceptoDeCampamento(concepto: { destinatarioTipo?: string | null }) {
    if (concepto.destinatarioTipo === 'POR_CONFIRMACION') {
      throw new ConflictException(
        'Este cobro pertenece a un campamento. Editalo o eliminalo desde la sección Campamentos.',
      );
    }
  }

  async editarConcepto(alcance: AlcanceAcceso, id: number, dto: EditarConceptoDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const actual = await this.prisma.conceptoCuota.findUnique({
      where: { id },
      ...((this.prisma as any).conceptoCuotaUnidad
        ? { include: { unidades: { select: { unidadId: true } } } }
        : {}),
    });
    if (!actual) throw new NotFoundException('Concepto no encontrado');
    this.assertNoEsConceptoDeCampamento(actual);

    const unidadesActualesIds = extraerUnidadesConcepto(actual as any).unidadesIds;
    this.assertAccesoTotalConcepto(alcance, unidadesActualesIds);

    const actualizaUnidades = dto.unidadesIds !== undefined || dto.unidadId !== undefined;
    const nuevasUnidadesIds = actualizaUnidades
      ? normalizarUnidadesIdsConcepto(dto.unidadesIds, dto.unidadId)
      : unidadesActualesIds;

    if (actualizaUnidades) {
      this.assertAccesoTotalConcepto(alcance, nuevasUnidadesIds);
      if (nuevasUnidadesIds.length > 0 && (this.prisma as any).unidadOrganizativa?.findMany) {
        const validas = await (this.prisma as any).unidadOrganizativa.findMany({
          where: { id: { in: nuevasUnidadesIds }, activa: true },
          select: { id: true },
        });
        if (!Array.isArray(validas) || validas.length !== nuevasUnidadesIds.length) {
          throw new BadRequestException('Una o más ramas seleccionadas no existen o están inactivas');
        }
      }
    }
    // Si no cambia, no se revalida: el plan o concepto puede tener un rubro ya desactivado.
    if (dto.rubroId != null && dto.rubroId !== actual.rubroId) {
      await this.validarRubroIngresoEnAlcance(this.prisma, alcance, dto.rubroId);
    }
    if (dto.planCuotaMensualId != null && this.prisma.planCuotaMensual?.findUnique) {
      const plan = await this.prisma.planCuotaMensual.findUnique({
        where: { id: dto.planCuotaMensualId },
        select: { id: true, unidadId: true },
      });
      if (!plan) throw new NotFoundException('El plan mensual especificado no existe');
      if (plan.unidadId) {
        assertUnidadEnAlcance(alcance, plan.unidadId);
      } else if (alcance.tipo !== 'GLOBAL') {
        throw new ForbiddenException('Solo usuarios con alcance global pueden vincular conceptos a planes generales');
      }
    }

    const data: Prisma.ConceptoCuotaUpdateInput = {};
    if (dto.nombre !== undefined) data.nombre = dto.nombre;
    if (dto.tipo !== undefined) data.tipo = dto.tipo;
    if (dto.montoBase !== undefined) data.montoBase = redondearDosDecimales(dto.montoBase);
    if (dto.cicloAnio !== undefined) data.cicloAnio = dto.cicloAnio;
    if (dto.fechaVencimiento !== undefined) {
      data.fechaVencimiento = dto.fechaVencimiento ? parsearDiaCalendario(dto.fechaVencimiento) : null;
    }
    if (dto.permiteDescuentoHermanos !== undefined) {
      data.permiteDescuentoHermanos = dto.permiteDescuentoHermanos;
    }
    if (dto.porcentajeDescuentoHermanos !== undefined) {
      data.porcentajeDescuentoHermanos =
        dto.porcentajeDescuentoHermanos !== null
          ? redondearDosDecimales(dto.porcentajeDescuentoHermanos)
          : null;
    }
    if (dto.esParaEducadores !== undefined) {
      data.esParaEducadores = dto.esParaEducadores;
    }
    if (dto.destinatarioTipo !== undefined) {
      data.destinatarioTipo = dto.destinatarioTipo;
      data.esParaEducadores = dto.destinatarioTipo === 'EDUCADORES';
    }
    if (dto.mes !== undefined) {
      data.mes = dto.mes;
    }
    if (actualizaUnidades) {
      const unidadIdPrincipal = nuevasUnidadesIds.length === 1 ? nuevasUnidadesIds[0] : null;
      data.unidad = unidadIdPrincipal ? { connect: { id: unidadIdPrincipal } } : { disconnect: true };
    }
    if (dto.rubroId !== undefined) {
      data.rubro = dto.rubroId ? { connect: { id: dto.rubroId } } : { disconnect: true };
    }
    if (dto.planCuotaMensualId !== undefined) {
      data.planCuotaMensual = dto.planCuotaMensualId
        ? { connect: { id: dto.planCuotaMensualId } }
        : { disconnect: true };
    }

    const includeConcepto = {
      unidad: { select: { id: true, nombre: true } },
      excepciones: { select: { usuarioId: true } },
      ...((this.prisma as any).conceptoCuotaUnidad
        ? { unidades: { include: { unidad: { select: { id: true, nombre: true } } } } }
        : {}),
    };

    if (this.prisma.$transaction && dto.sincronizarCargos !== false) {
      return this.prisma.$transaction(async (tx) => {
        if (dto.excepcionesIds !== undefined) {
          await this.reemplazarExcepcionesConceptoEnTx(tx, id, dto.excepcionesIds);
        }
        if (actualizaUnidades) {
          await this.reemplazarUnidadesConceptoEnTx(tx, id, nuevasUnidadesIds);
        }
        const actualizado = await tx.conceptoCuota.update({
          where: { id },
          data,
          include: includeConcepto,
        });
        await this.sincronizarCargosDeConceptoEnTx(tx, actualizado);
        return serializarConceptoCompat(actualizado);
      }, TX_MASIVA);
    }

    if (dto.excepcionesIds !== undefined) {
      await this.reemplazarExcepcionesConceptoEnTx(this.prisma as unknown as Prisma.TransactionClient, id, dto.excepcionesIds);
    }
    if (actualizaUnidades) {
      await this.reemplazarUnidadesConceptoEnTx(this.prisma as unknown as Prisma.TransactionClient, id, nuevasUnidadesIds);
    }
    const actualizado = await this.prisma.conceptoCuota.update({
      where: { id },
      data,
      include: includeConcepto,
    });
    return serializarConceptoCompat(actualizado);
  }

  async eliminarConcepto(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    const actual = await this.prisma.conceptoCuota.findUnique({
      where: { id },
      include: {
        _count: {
          select: { cargos: true },
        },
        ...((this.prisma as any).conceptoCuotaUnidad
          ? { unidades: { select: { unidadId: true } } }
          : {}),
      },
    });
    if (!actual) throw new NotFoundException('Concepto no encontrado');
    this.assertNoEsConceptoDeCampamento(actual);

    this.assertAccesoTotalConcepto(alcance, extraerUnidadesConcepto(actual as any).unidadesIds);

    if (actual._count.cargos > 0) {
      return this.prisma.$transaction(async (tx) => {
        return this.eliminarConceptoConCargosEnTx(tx, id);
      }, TX_MASIVA);
    }

    return this.prisma.conceptoCuota.delete({ where: { id } });
  }

  // ===========================================================================
  // 3. GRUPOS FAMILIARES Y DESCUENTO POR HERMANOS
  // ===========================================================================

  async listarGruposFamiliares(alcance?: AlcanceAcceso) {
    if (alcance?.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para ver grupos familiares');
    }
    const where: Prisma.GrupoFamiliarWhereInput =
      alcance?.tipo === 'UNIDAD'
        ? {
            miembros: {
              some: {
                asignaciones: {
                  some: { activo: true, unidadId: { in: alcance.unidadIds } },
                },
              },
            },
          }
        : {};

    const grupos = await this.prisma.grupoFamiliar.findMany({
      where,
      orderBy: { nombreFamilia: 'asc' },
      include: {
        miembros: {
          select: {
            id: true,
            dni: true,
            nombre: true,
            apellido: true,
            activo: true,
            tipoMiembro: true,
            vinculoFamiliar: true,
            asignaciones: {
              where: { activo: true },
              select: {
                unidad: { select: { id: true, nombre: true, tipo: true } },
                rol: { select: { id: true, nombre: true } },
              },
            },
          },
        },
      },
    });
    return grupos.map((g) => {
      const protagonistasActivos = contarProtagonistasActivosEnFamilia(g.miembros) ?? 0;
      return {
        ...g,
        protagonistasActivos,
        aplicaDescuentoHermanos: protagonistasActivos >= 2,
      };
    });
  }

  async actualizarDescuentoFamilia(alcance: AlcanceAcceso, id: number, dto: ActualizarDescuentoFamiliaDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede modificar grupos familiares');

    const familiar = await this.prisma.grupoFamiliar.findUnique({
      where: { id },
      include: {
        miembros: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!familiar) throw new NotFoundException('Grupo familiar no encontrado');

    if (alcance.tipo === 'UNIDAD') {
      const tieneMiembroEnAlcance = familiar.miembros.some((m) =>
        m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
      );
      if (!tieneMiembroEnAlcance) {
        throw new ForbiddenException('El grupo familiar no tiene miembros dentro de su unidad');
      }
      const tieneMiembroFueraDeAlcance = familiar.miembros.some(
        (m) =>
          m.asignaciones.length > 0 &&
          !m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
      );
      if (tieneMiembroFueraDeAlcance) {
        throw new ForbiddenException(
          'El grupo familiar incluye integrantes de otras secciones; requiere alcance global',
        );
      }
    }

    const idsMiembrosFamilia = new Set(familiar.miembros.map((m) => m.id));
    if (dto.vinculos && dto.vinculos.length > 0) {
      for (const v of dto.vinculos) {
        if (!idsMiembrosFamilia.has(v.usuarioId)) {
          throw new BadRequestException(
            `El usuario #${v.usuarioId} no pertenece a este grupo familiar`,
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.vinculos && dto.vinculos.length > 0) {
        for (const v of dto.vinculos) {
          await tx.usuario.update({
            where: { id: v.usuarioId },
            data: { vinculoFamiliar: v.vinculoFamiliar },
          });
        }
      }

      const actualizado = await tx.grupoFamiliar.update({
        where: { id },
        data: {
          nombreFamilia: dto.nombreFamilia,
          porcentajeDescuentoHermanos: new Prisma.Decimal(dto.porcentajeDescuentoHermanos),
        },
      });

      const miembroIds = familiar.miembros.map((m) => m.id);
      await this.recalcularCargosPendientesDeUsuariosEnTx(tx, miembroIds);

      return actualizado;
    }, TX_MASIVA);
  }

  async vincularHermano(alcance: AlcanceAcceso, dto: VincularHermanoDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede vincular hermanos');

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: dto.usuarioId },
      select: {
        id: true,
        activo: true,
        apellido: true,
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliarId: true,
        datosFijosJson: true,
        asignaciones: {
          where: { activo: true },
          select: {
            unidadId: true,
            unidad: { select: { id: true, tipo: true } },
            rol: {
              select: {
                alcancePorDefecto: true,
                tipoMiembro: true,
                permisos: { select: { alcance: true } },
              },
            },
          },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado');
    if (usuario.activo === false) {
      throw new BadRequestException('No se puede vincular a un miembro dado de baja o inactivo');
    }

    if (alcance.tipo === 'UNIDAD') {
      const enUnidad = usuario.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId));
      if (!enUnidad) throw new ForbiddenException('El miembro no pertenece a su unidad');
      const asigsCheck = usuario.asignaciones as Array<{
        unidad?: { tipo?: string } | null;
        rol?: {
          alcancePorDefecto?: string;
          tipoMiembro?: string | null;
          permisos?: Array<{ alcance?: string }>;
        } | null;
      }>;
      if (asigsCheck.length > 0) {
        const esGlobalU = asigsCheck.some(
          (a) =>
            a.rol?.alcancePorDefecto === 'GLOBAL' ||
            a.rol?.permisos?.some((p) => p.alcance === 'GLOBAL'),
        );
        const esEduNoApoyo =
          (usuario.tipoMiembro === 'EDUCADOR' ||
            asigsCheck.some((a) => a.rol?.tipoMiembro === 'EDUCADOR')) &&
          !asigsCheck.every((a) => a.unidad?.tipo === 'SIN_RAMA_APOYO');
        if (esGlobalU || esEduNoApoyo) {
          throw new ForbiddenException(
            'Solo usuarios con alcance global pueden modificar el grupo familiar de un educador o usuario global',
          );
        }
      }
    }

    const hermano = await this.prisma.usuario.findUnique({
      where: { dni: dto.hermanoDni },
      select: {
        id: true,
        activo: true,
        apellido: true,
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliarId: true,
        datosFijosJson: true,
        asignaciones: {
          where: { activo: true },
          select: {
            unidadId: true,
            unidad: { select: { id: true, tipo: true } },
            rol: {
              select: {
                alcancePorDefecto: true,
                tipoMiembro: true,
                permisos: { select: { alcance: true } },
              },
            },
          },
        },
      },
    });
    if (!hermano) throw new NotFoundException(`No existe un miembro registrado con el DNI ${dto.hermanoDni}`);
    if (hermano.activo === false) {
      throw new BadRequestException(`El miembro con DNI ${dto.hermanoDni} se encuentra inactivo`);
    }
    let hermanoEnAlcanceUnidad = true;
    if (alcance.tipo === 'UNIDAD') {
      hermanoEnAlcanceUnidad = hermano.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId));
      if (!hermanoEnAlcanceUnidad) {
        const hermanoEsGlobal = hermano.asignaciones.some(
          (a) =>
            a.rol?.alcancePorDefecto === 'GLOBAL' ||
            a.rol?.permisos?.some((p) => p.alcance === 'GLOBAL'),
        );
        const soloUnidadesApoyo =
          hermano.asignaciones.length > 0 &&
          hermano.asignaciones.every((a) => a.unidad?.tipo === 'SIN_RAMA_APOYO');
        const hermanoEsEducador =
          hermano.tipoMiembro === 'EDUCADOR' ||
          hermano.asignaciones.some((a) => a.rol?.tipoMiembro === 'EDUCADOR');
        if (hermanoEsGlobal || (hermanoEsEducador && !soloUnidadesApoyo)) {
          throw new ForbiddenException(
            'Solo usuarios con alcance global pueden vincular a un educador o usuario global de otra sección',
          );
        }
      }
    }
    if (hermano.id === usuario.id) throw new BadRequestException('No puede vincular a un miembro consigo mismo');
    if (usuario.grupoFamiliarId && usuario.grupoFamiliarId === hermano.grupoFamiliarId) {
      throw new BadRequestException('Este miembro ya pertenece a ese grupo familiar');
    }

    const vinculoUsuarioFinal: VinculoFamiliar =
      dto.vinculoUsuario ?? usuario.vinculoFamiliar ?? resolverVinculoFamiliarEfectivo(usuario);
    const vinculoHermanoFinal: VinculoFamiliar =
      dto.vinculoHermano ?? hermano.vinculoFamiliar ?? resolverVinculoFamiliarEfectivo(hermano);

    const datosUsuario = ((usuario.datosFijosJson ?? {}) as Record<string, unknown>);
    const datosHermano = ((hermano.datosFijosJson ?? {}) as Record<string, unknown>);
    const mergedUsuario = { ...datosUsuario };
    const mergedHermano = { ...datosHermano };

    // No copiar datos de contacto/familiares desde un hermano de otra rama fuera del alcance
    // ni cuando alguno de los dos es adulto responsable (Cooperadora/padre/madre).
    if (
      hermanoEnAlcanceUnidad &&
      vinculoUsuarioFinal === VinculoFamiliar.PROTAGONISTA &&
      vinculoHermanoFinal === VinculoFamiliar.PROTAGONISTA
    ) {
      for (const clave of CLAVES_FAMILIARES_ESTANDAR) {
        const valU = asTrimmedString(mergedUsuario[clave]);
        const valH = asTrimmedString(mergedHermano[clave]);
        if (!valU && valH) mergedUsuario[clave] = mergedHermano[clave];
        if (!valH && valU) mergedHermano[clave] = mergedUsuario[clave];
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await this.bloquearCargosYUsuariosEnTx(
        tx,
        [usuario.id, hermano.id],
        [usuario.grupoFamiliarId, hermano.grupoFamiliarId],
      );
      let grupoUsuarioActual = usuario.grupoFamiliarId;
      let grupoHermanoActual = hermano.grupoFamiliarId;
      if (tx.usuario?.findMany) {
        const frescos = await tx.usuario.findMany({
          where: { id: { in: [usuario.id, hermano.id] } },
          select: { id: true, grupoFamiliarId: true },
        });
        if (Array.isArray(frescos)) {
          const uFresco = frescos.find((f) => f.id === usuario.id);
          const hFresco = frescos.find((f) => f.id === hermano.id);
          if (uFresco) grupoUsuarioActual = uFresco.grupoFamiliarId;
          if (hFresco) grupoHermanoActual = hFresco.grupoFamiliarId;
        }
      }
      if (grupoUsuarioActual && grupoUsuarioActual === grupoHermanoActual) {
        throw new BadRequestException('Este miembro ya pertenece a ese grupo familiar');
      }

      let grupoId = grupoUsuarioActual || grupoHermanoActual;

      if (
        grupoUsuarioActual &&
        grupoHermanoActual &&
        grupoUsuarioActual !== grupoHermanoActual
      ) {
        if (alcance.tipo === 'UNIDAD' && tx.usuario?.findMany) {
          const miembrosGrupoHermano = await tx.usuario.findMany({
            where: { grupoFamiliarId: grupoHermanoActual, activo: true, id: { not: hermano.id } },
            select: {
              id: true,
              asignaciones: { where: { activo: true }, select: { unidadId: true } },
            },
          });
          const hayAjenos =
            Array.isArray(miembrosGrupoHermano) &&
            miembrosGrupoHermano.some(
              (m) => !m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
            );
          if (hayAjenos) {
            throw new ForbiddenException(
              'El otro integrante pertenece a un grupo familiar con miembros de otra sección; requiere alcance global para fusionarlos.',
            );
          }
        }
        if (tx.grupoFamiliar?.findMany && tx.grupoFamiliar?.update) {
          const grupos = await tx.grupoFamiliar.findMany({
            where: { id: { in: [grupoUsuarioActual, grupoHermanoActual] } },
            select: { id: true, porcentajeDescuentoHermanos: true },
          });
          const gUsuario = grupos.find((g) => g.id === grupoUsuarioActual);
          const gHermano = grupos.find((g) => g.id === grupoHermanoActual);
          const pctUsuario = Number(gUsuario?.porcentajeDescuentoHermanos ?? 0);
          const pctHermano = Number(gHermano?.porcentajeDescuentoHermanos ?? 0);
          if (pctHermano > pctUsuario) {
            await tx.grupoFamiliar.update({
              where: { id: grupoUsuarioActual },
              data: { porcentajeDescuentoHermanos: new Prisma.Decimal(pctHermano) },
            });
          }
        }
        await tx.usuario.updateMany({
          where: { grupoFamiliarId: grupoHermanoActual },
          data: { grupoFamiliarId: grupoUsuarioActual },
        });
        if (tx.grupoFamiliar?.deleteMany) {
          await tx.grupoFamiliar.deleteMany({ where: { id: grupoHermanoActual } });
        } else {
          await tx.grupoFamiliar.delete({ where: { id: grupoHermanoActual } });
        }
        grupoId = grupoUsuarioActual;
      } else if (!grupoId) {
        const nuevoGrupo = await tx.grupoFamiliar.create({
          data: {
            nombreFamilia: `Familia ${hermano.apellido || usuario.apellido}`,
            porcentajeDescuentoHermanos: new Prisma.Decimal(0),
          },
        });
        grupoId = nuevoGrupo.id;
      }

      await tx.usuario.update({
        where: { id: usuario.id },
        data: {
          grupoFamiliarId: grupoId,
          vinculoFamiliar: vinculoUsuarioFinal,
          datosFijosJson: mergedUsuario as Prisma.InputJsonObject,
        },
      });
      await tx.usuario.update({
        where: { id: hermano.id },
        data: {
          grupoFamiliarId: grupoId,
          ...(hermanoEnAlcanceUnidad || !hermano.vinculoFamiliar
            ? { vinculoFamiliar: vinculoHermanoFinal }
            : {}),
          datosFijosJson: mergedHermano as Prisma.InputJsonObject,
        },
      });

      const grupoActualizado = await tx.grupoFamiliar.findUnique({
        where: { id: grupoId },
        include: {
          miembros: {
            select: {
              id: true,
              dni: true,
              nombre: true,
              apellido: true,
              activo: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              asignaciones: {
                where: { activo: true },
                select: {
                  unidad: { select: { id: true, nombre: true, tipo: true } },
                  rol: { select: { id: true, nombre: true } },
                },
              },
            },
          },
        },
      });

      const miembroIds = (grupoActualizado?.miembros || []).map((m) => m.id);
      await this.recalcularCargosPendientesDeUsuariosEnTx(tx, miembroIds);

      return grupoActualizado;
    }, TX_MASIVA);
  }

  async desvincularHermano(alcance: AlcanceAcceso, dto: DesvincularHermanoDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede desvincular hermanos');

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: dto.usuarioId },
      select: {
        id: true,
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliarId: true,
        grupoFamiliar: { select: { porcentajeDescuentoHermanos: true } },
        asignaciones: { where: { activo: true }, select: { unidadId: true } },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado');
    if (!usuario.grupoFamiliarId) {
      throw new BadRequestException('El miembro no pertenece a ningún grupo familiar');
    }

    if (alcance.tipo === 'UNIDAD') {
      const enUnidad = usuario.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId));
      if (!enUnidad) throw new ForbiddenException('El miembro no pertenece a su unidad');
    }

    const grupoIdAnterior = usuario.grupoFamiliarId;

    if (alcance.tipo === 'UNIDAD') {
      const miembrosFamilia = this.prisma.usuario?.findMany
        ? await this.prisma.usuario.findMany({
            where: { grupoFamiliarId: grupoIdAnterior, activo: true },
            select: {
              id: true,
              activo: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              asignaciones: { where: { activo: true }, select: { unidadId: true } },
            },
          })
        : null;
      if (!miembrosFamilia) {
        throw new ForbiddenException('No se puede verificar el alcance del grupo familiar');
      }
      const tieneMiembroFueraDeAlcance = miembrosFamilia.some(
        (m) => !m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
      );
      if (tieneMiembroFueraDeAlcance) {
        const descuentoEsCero =
          usuario.grupoFamiliar != null &&
          Number(usuario.grupoFamiliar.porcentajeDescuentoHermanos ?? 0) === 0;
        const esAdulto = !esProtagonistaEnFamilia(usuario);
        const protagonistasRestantes = miembrosFamilia.filter(
          (m) => m.id !== usuario.id && m.activo !== false && esProtagonistaEnFamilia(m),
        ).length;
        const noAlteraDescuentoAjeno =
          descuentoEsCero || esAdulto || protagonistasRestantes >= 2;
        if (!noAlteraDescuentoAjeno) {
          throw new ForbiddenException(
            'Desvincular a este integrante quitaría el descuento por hermanos a miembros de otra rama; requiere alcance global.',
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await this.bloquearCargosYUsuariosEnTx(tx, [usuario.id], [grupoIdAnterior]);
      await tx.usuario.update({
        where: { id: usuario.id },
        data: { grupoFamiliarId: null, vinculoFamiliar: null },
      });

      // Recalcular cuotas del miembro desvinculado (ahora sin descuento familiar)
      await this.recalcularCargosPendientesDeUsuariosEnTx(tx, [usuario.id]);

      // Si el grupo familiar quedó con 1 o 0 miembros, limpiar el grupo familiar.
      // Si quedaron 2 o más miembros activos, igual recalcular sus cargos (ej: 3 -> 2 hermanos).
      const restantes = await tx.usuario.findMany({
        where: { grupoFamiliarId: grupoIdAnterior },
        select: { id: true, activo: true },
      });

      let grupoEliminado = false;
      if (restantes.length <= 1) {
        if (restantes.length === 1) {
          await tx.usuario.update({
            where: { id: restantes[0].id },
            data: { grupoFamiliarId: null, vinculoFamiliar: null },
          });
          await this.recalcularCargosPendientesDeUsuariosEnTx(tx, [restantes[0].id]);
        }
        if (tx.grupoFamiliar?.deleteMany) {
          await tx.grupoFamiliar.deleteMany({ where: { id: grupoIdAnterior } });
        } else {
          await tx.grupoFamiliar.delete({ where: { id: grupoIdAnterior } });
        }
        grupoEliminado = true;
      } else {
        const restantesActivosIds = restantes
          .filter((r) => r.activo !== false)
          .map((r) => r.id);
        if (restantesActivosIds.length > 0) {
          await this.recalcularCargosPendientesDeUsuariosEnTx(tx, restantesActivosIds);
        }
      }

      return {
        mensaje: 'Miembro desvinculado del grupo familiar y cuotas recalculadas.',
        grupoEliminado,
      };
    }, TX_MASIVA);
  }

  async eliminarGrupoFamiliar(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede eliminar grupos familiares');

    const grupo = await this.prisma.grupoFamiliar.findUnique({
      where: { id },
      include: {
        miembros: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!grupo) throw new NotFoundException('Grupo familiar no encontrado');

    if (alcance.tipo === 'UNIDAD') {
      const tieneMiembroEnAlcance = grupo.miembros.some((m) =>
        m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
      );
      if (!tieneMiembroEnAlcance) {
        throw new ForbiddenException('El grupo familiar no tiene miembros dentro de su unidad');
      }
      const tieneMiembroFueraDeAlcance = grupo.miembros.some(
        (m) =>
          m.asignaciones.length > 0 &&
          !m.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)),
      );
      if (tieneMiembroFueraDeAlcance) {
        throw new ForbiddenException(
          'El grupo familiar incluye integrantes de otras secciones; requiere alcance global',
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const miembroIds = grupo.miembros.map((m) => m.id);
      await this.bloquearCargosYUsuariosEnTx(tx, miembroIds);
      await tx.usuario.updateMany({
        where: { grupoFamiliarId: id },
        data: { grupoFamiliarId: null, vinculoFamiliar: null },
      });
      await this.recalcularCargosPendientesDeUsuariosEnTx(tx, miembroIds);
      await tx.grupoFamiliar.delete({ where: { id } });
      return { mensaje: 'Grupo familiar eliminado y cuotas recalculadas.' };
    }, TX_MASIVA);
  }

  // ===========================================================================
  // 4. GENERACIÓN, EDICIÓN, ANULACIÓN Y REACTIVACIÓN DE CARGOS
  // ===========================================================================

  async generarCargos(alcance: AlcanceAcceso, dto: GenerarCargosDto) {
    const concepto = await this.prisma.conceptoCuota.findUnique({
      where: { id: dto.conceptoId },
      include: {
        unidad: true,
        excepciones: { select: { usuarioId: true } },
        ...((this.prisma as any).conceptoCuotaUnidad
          ? { unidades: { select: { unidadId: true } } }
          : {}),
      },
    });
    if (!concepto) throw new NotFoundException('Concepto no encontrado');
    // Los cargos de un campamento se generan cuando cada miembro confirma: generarlos acá en
    // bloque le cobraba el campamento a gente que no va.
    if (concepto.destinatarioTipo === 'POR_CONFIRMACION') {
      throw new ConflictException(
        'Este cobro pertenece a un campamento: los cargos se generan cuando cada miembro confirma su asistencia.',
      );
    }

    const unidadesConcepto = extraerUnidadesConcepto(concepto as any).unidadesIds;
    if (unidadesConcepto.length > 0) {
      if (dto.unidadId && !unidadesConcepto.includes(dto.unidadId)) {
        throw new BadRequestException('No puede indicar una unidad diferente a la del concepto');
      }
      if (alcance.tipo === 'UNIDAD' && !unidadesConcepto.some((id) => alcance.unidadIds.includes(id))) {
        assertUnidadEnAlcance(alcance, unidadesConcepto[0]);
      }
    } else if (alcance.tipo !== 'GLOBAL' && !dto.unidadId) {
      throw new ForbiddenException(
        'Para generar cargos de un concepto general con alcance de unidad, debe especificar su unidadId',
      );
    }

    let targetUnidadesIds: number[] = [];
    if (dto.unidadId) {
      assertUnidadEnAlcance(alcance, dto.unidadId);
      targetUnidadesIds = [dto.unidadId];
    } else if (unidadesConcepto.length > 0) {
      targetUnidadesIds =
        alcance.tipo === 'UNIDAD'
          ? unidadesConcepto.filter((id) => alcance.unidadIds.includes(id))
          : unidadesConcepto;
    }

    const excepcionesConcepto = extraerExcepcionIds(concepto);
    const excluirIds = [...new Set([...(dto.excluirUsuarioIds ?? []), ...excepcionesConcepto])];

    const tipoUsuarioFiltro = construirFiltroRol(concepto.destinatarioTipo, concepto.esParaEducadores);

    // `in` y `notIn` van en el mismo filtro: con dos spreads de `id`, el segundo pisaba al primero
    // y, si había excluidos, se generaban cargos para todo el grupo en vez de los elegidos.
    const filtroId: Prisma.IntFilter = {
      ...(dto.usuarioIds ? { in: dto.usuarioIds } : {}),
      ...(excluirIds.length > 0 ? { notIn: excluirIds } : {}),
    };
    const usuariosWhere: Prisma.UsuarioWhereInput = {
      activo: true,
      ...(Object.keys(filtroId).length > 0 ? { id: filtroId } : {}),
      ...tipoUsuarioFiltro,
      asignaciones: {
        some: {
          activo: true,
          ...(targetUnidadesIds.length === 1
            ? { unidadId: targetUnidadesIds[0] }
            : targetUnidadesIds.length > 1
              ? { unidadId: { in: targetUnidadesIds } }
              : {}),
        },
      },
    };

    const candidatos = await this.prisma.usuario.findMany({
      where: usuariosWhere,
      include: {
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
        cargos: {
          where: { conceptoId: concepto.id, estado: { not: EstadoCargo.ANULADO } },
        },
      },
    });

    if (candidatos.length === 0) {
      return { totalGenerados: 0, cargos: [] };
    }

    const montoBaseNum = Number(concepto.montoBase);

    return this.prisma.$transaction(async (tx) => {
      // Toma el concepto y vuelve a mirar quién ya tiene cargo: dos generaciones simultáneas (un
      // doble clic alcanza) leían a los mismos candidatos sin cargo y creaban cada cargo dos veces.
      await lockFilasPorIds(tx, 'conceptos_cuota', [concepto.id]);
      const yaConCargo = new Set<number>();
      if (tx.cargoMiembro?.findMany) {
        const existentes = await tx.cargoMiembro.findMany({
          where: {
            conceptoId: concepto.id,
            estado: { not: EstadoCargo.ANULADO },
            usuarioId: { in: candidatos.map((u) => u.id) },
          },
          select: { usuarioId: true },
        });
        for (const c of Array.isArray(existentes) ? existentes : []) yaConCargo.add(c.usuarioId);
      }
      const becaPorUsuario = new Map<number, Prisma.Decimal>();
      if (tx.becaMiembro?.findMany) {
        const esCampamento = concepto.tipo === 'CAMPAMENTO';
        const becas = await tx.becaMiembro.findMany({
          where: {
            usuarioId: { in: candidatos.map((u) => u.id) },
            cicloAnio: concepto.cicloAnio,
            activa: true,
            ...(esCampamento ? { aplicaACampamentos: true } : { aplicaACuotas: true }),
          },
          select: { usuarioId: true, porcentaje: true },
        });
        for (const b of Array.isArray(becas) ? becas : []) {
          becaPorUsuario.set(b.usuarioId, b.porcentaje);
        }
      }
      const cargosCreados = [];

      for (const u of candidatos) {
        if (u.cargos.length > 0 || yaConCargo.has(u.id)) continue;
        if (esCuotaAnteriorAlIngreso(concepto, u.fechaIngreso)) continue;

        const permiteDesc = Boolean(dto.aplicarDescuentoFamiliar && (concepto.permiteDescuentoHermanos ?? true));
        const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
          u,
          u.grupoFamiliar,
        );
        const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
          montoBaseNum,
          permiteDesc,
          concepto.porcentajeDescuentoHermanos,
          grupoCalculo,
          aplicaDescuentoAlMiembro,
          becaPorUsuario.get(u.id),
        );
        const nuevoFinalNum = Number(montoFinal);
        const estadoInicial = nuevoFinalNum <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;

        const cargo = await tx.cargoMiembro.create({
          data: {
            usuarioId: u.id,
            conceptoId: concepto.id,
            montoOriginal,
            montoDescuento,
            montoFinal,
            montoPagado: new Prisma.Decimal(0),
            estado: estadoInicial,
          },
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
            concepto: { select: { id: true, nombre: true } },
          },
        });
        cargosCreados.push(cargo);
      }

      return {
        totalGenerados: cargosCreados.length,
        cargos: cargosCreados,
      };
    }, { timeout: 20000 });
  }

  async generarCargoIndividual(actor: AuthUser, alcance: AlcanceAcceso, dto: GenerarCargoIndividualDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para generar cargos');
    }

    if (dto.montoDescuento !== undefined && dto.montoDescuento > dto.monto) {
      throw new BadRequestException('El descuento no puede superar el monto original');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: dto.usuarioId },
      include: {
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
        asignaciones: { where: { activo: true }, select: { unidadId: true } },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado');
    if (usuario.activo === false) {
      throw new BadRequestException('No se pueden generar cargos para un miembro inactivo');
    }

    if (alcance.tipo === 'UNIDAD') {
      const unidadesMiembro = usuario.asignaciones.map((a) => a.unidadId);
      const tieneUnidad = unidadesMiembro.some((uId) => alcance.unidadIds.includes(uId));
      if (!tieneUnidad) throw new ForbiddenException('El miembro no pertenece a su unidad');
    }

    if ((dto.montoDescuento ?? 0) > 0) {
      const alcanceAjuste = resolverAlcance(actor, ['cobranzas.editar', 'caja.editar']);
      if (!alcanceAjuste || alcanceAjuste.tipo === 'PROPIO') {
        throw new ForbiddenException(
          'Aplicar descuentos en cargos individuales requiere permiso cobranzas.editar o caja.editar',
        );
      }
      if (alcanceAjuste.tipo === 'UNIDAD') {
        const cubierto = usuario.asignaciones.some((a) => alcanceAjuste.unidadIds.includes(a.unidadId));
        if (!cubierto) {
          throw new ForbiddenException(
            'No tiene permiso cobranzas.editar o caja.editar sobre la unidad de este miembro',
          );
        }
      }
    }

    let montoManual = false;
    if (dto.conceptoId) {
      const conceptoExistente = await this.prisma.conceptoCuota.findUnique({
        where: { id: dto.conceptoId },
        ...((this.prisma as any).conceptoCuotaUnidad
          ? { include: { unidades: { select: { unidadId: true } } } }
          : {}),
      });
      if (!conceptoExistente) throw new NotFoundException('Concepto no encontrado');
      this.assertNoEsConceptoDeCampamento(conceptoExistente);
      if (conceptoExistente.destinatarioTipo === 'INDIVIDUAL') {
        throw new BadRequestException('No se puede reutilizar un concepto individual existente');
      }
      const unidadesConceptoIds = extraerUnidadesConcepto(conceptoExistente as any).unidadesIds;
      if (unidadesConceptoIds.length > 0) {
        this.assertAccesoTotalConcepto(alcance, unidadesConceptoIds);
      } else if (conceptoExistente.unidadId) {
        assertUnidadEnAlcance(alcance, conceptoExistente.unidadId);
      } else if (alcance.tipo !== 'GLOBAL') {
        throw new ForbiddenException(
          'Solo usuarios con alcance global pueden generar cargos individuales sobre conceptos generales',
        );
      }
      let porcentajeBeca: Prisma.Decimal | number | null = null;
      if (this.prisma.becaMiembro?.findFirst) {
        const esCampamento = conceptoExistente.tipo === 'CAMPAMENTO';
        const beca = await this.prisma.becaMiembro.findFirst({
          where: {
            usuarioId: usuario.id,
            cicloAnio: conceptoExistente.cicloAnio,
            activa: true,
            ...(esCampamento ? { aplicaACampamentos: true } : { aplicaACuotas: true }),
          },
          select: { porcentaje: true },
        });
        porcentajeBeca = beca?.porcentaje ?? null;
      }
      const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
        usuario,
        usuario.grupoFamiliar,
      );
      montoManual = difiereDelMontoGeneral(
        conceptoExistente,
        grupoCalculo,
        dto.monto,
        dto.montoDescuento ?? 0,
        aplicaDescuentoAlMiembro,
        porcentajeBeca,
      );
    }

    const originalCts = aCentavos(dto.monto);
    const descuentoCts = aCentavos(dto.montoDescuento ?? 0);
    const nuevoFinalCts = Math.max(0, originalCts - descuentoCts);
    const montoOriginal = centavosADecimal(originalCts);
    const montoDescuento = centavosADecimal(descuentoCts);
    const montoFinal = centavosADecimal(nuevoFinalCts);
    const estadoInicial = nuevoFinalCts <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;

    return this.prisma.$transaction(async (tx) => {
      let conceptoId = dto.conceptoId;
      if (!conceptoId) {
        const nombreConcepto = dto.nombreConcepto?.trim() || 'Cargo Individual Extraordinario';
        const unidadIdConcepto =
          alcance.tipo === 'UNIDAD'
            ? (usuario.asignaciones.find((a) => alcance.unidadIds.includes(a.unidadId))?.unidadId ??
              alcance.unidadIds[0])
            : usuario.asignaciones[0]?.unidadId;

        const conceptoNuevo = await tx.conceptoCuota.create({
          data: {
            nombre: nombreConcepto,
            tipo: dto.tipo ?? 'OTRO',
            montoBase: new Prisma.Decimal(dto.monto),
            cicloAnio: dto.cicloAnio ?? anioActual(),
            fechaVencimiento: dto.fechaVencimiento ? parsearDiaCalendario(dto.fechaVencimiento) : null,
            permiteDescuentoHermanos: false,
            destinatarioTipo: 'INDIVIDUAL',
            ...(unidadIdConcepto ? { unidadId: unidadIdConcepto } : {}),
          },
        });
        conceptoId = conceptoNuevo.id;
      }

      return tx.cargoMiembro.create({
        data: {
          usuarioId: dto.usuarioId,
          conceptoId,
          montoOriginal,
          montoDescuento,
          montoFinal,
          montoManual,
          montoPagado: new Prisma.Decimal(0),
          estado: estadoInicial,
        },
        include: {
          concepto: true,
          usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
        },
      });
    });
  }

  async editarCargoIndividual(alcance: AlcanceAcceso, id: number, dto: EditarCargoIndividualDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();
    if (dto.montoDescuento > dto.montoOriginal) {
      throw new BadRequestException('El descuento no puede superar el monto original');
    }

    const originalCts = aCentavos(dto.montoOriginal);
    const descuentoCts = aCentavos(dto.montoDescuento);
    const nuevoFinalCts = Math.max(0, originalCts - descuentoCts);
    const montoOriginal = centavosADecimal(originalCts);
    const montoDescuento = centavosADecimal(descuentoCts);
    const montoFinal = centavosADecimal(nuevoFinalCts);

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'cargos_miembro', [id]);

      const cargo = await tx.cargoMiembro.findUnique({
        where: { id },
        include: {
          concepto: true,
          usuario: {
            select: {
              id: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
              asignaciones: { where: { activo: true }, select: { unidadId: true } },
            },
          },
        },
      });
      if (!cargo) throw new NotFoundException('Cargo no encontrado');

      if (alcance.tipo === 'UNIDAD') {
        const uIds = cargo.usuario.asignaciones.map((a) => a.unidadId);
        const enAlcance = uIds.some((uId) => alcance.unidadIds.includes(uId));
        if (!enAlcance) throw new ForbiddenException('El cargo pertenece a un miembro fuera de su unidad');
      }

      // Si es un concepto INDIVIDUAL propio/en alcance (sin compartir), permitir actualizar nombre/vencimiento
      if (dto.nombreConcepto !== undefined || dto.fechaVencimiento !== undefined) {
        if (cargo.concepto?.destinatarioTipo !== 'INDIVIDUAL') {
          throw new ForbiddenException('No se puede modificar el nombre o vencimiento de un concepto grupal desde un cargo');
        }
        if (cargo.concepto.unidadId != null) {
          assertUnidadEnAlcance(alcance, cargo.concepto.unidadId);
        }
        if (tx.cargoMiembro?.count) {
          const totalCargosConcepto = await tx.cargoMiembro.count({
            where: { conceptoId: cargo.conceptoId },
          });
          if (totalCargosConcepto > 1) {
            throw new ForbiddenException('No se puede modificar un concepto compartido por múltiples cargos');
          }
        }
        await tx.conceptoCuota.update({
          where: { id: cargo.conceptoId },
          data: {
            ...(dto.nombreConcepto ? { nombre: dto.nombreConcepto } : {}),
            montoBase: montoOriginal,
            ...(dto.fechaVencimiento !== undefined
              ? { fechaVencimiento: dto.fechaVencimiento ? parsearDiaCalendario(dto.fechaVencimiento) : null }
              : {}),
          },
        });
      }

      const pagadoActualCts = aCentavos(cargo.montoPagado);
      const nuevoFinalCts = aCentavos(montoFinal);
      let montoPagadoFinal = cargo.montoPagado;
      let nuevoEstado = cargo.estado;

      if (cargo.estado !== EstadoCargo.ANULADO) {
        if (pagadoActualCts > nuevoFinalCts) {
          const excesoCts = pagadoActualCts - nuevoFinalCts;
          await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, cargo.usuarioId, deCentavos(excesoCts));
          montoPagadoFinal = montoFinal;
          nuevoEstado = EstadoCargo.PAGADO;
        } else {
          nuevoEstado = calcularEstadoCargo(cargo.estado, cargo.montoPagado, montoFinal);
        }
      }

      let porcentajeBecaEdit: Prisma.Decimal | number | null = null;
      if (
        cargo.concepto != null &&
        cargo.concepto.destinatarioTipo !== 'INDIVIDUAL' &&
        tx.becaMiembro?.findFirst
      ) {
        const esCampamento = cargo.concepto.tipo === 'CAMPAMENTO';
        const beca = await tx.becaMiembro.findFirst({
          where: {
            usuarioId: cargo.usuarioId,
            cicloAnio: cargo.concepto.cicloAnio,
            activa: true,
            ...(esCampamento ? { aplicaACampamentos: true } : { aplicaACuotas: true }),
          },
          select: { porcentaje: true },
        });
        porcentajeBecaEdit = beca?.porcentaje ?? null;
      }

      return tx.cargoMiembro.update({
        where: { id },
        data: {
          montoOriginal,
          montoDescuento,
          montoFinal,
          // Volver a poner el monto general lo deja otra vez sujeto a los recálculos automáticos
          montoManual:
            cargo.concepto != null &&
            cargo.concepto.destinatarioTipo !== 'INDIVIDUAL' &&
            (() => {
              const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
                cargo.usuario,
                cargo.usuario.grupoFamiliar,
              );
              return difiereDelMontoGeneral(
                cargo.concepto,
                grupoCalculo,
                dto.montoOriginal,
                dto.montoDescuento,
                aplicaDescuentoAlMiembro,
                porcentajeBecaEdit,
              );
            })(),
          montoPagado: montoPagadoFinal,
          estado: nuevoEstado,
        },
        include: {
          concepto: true,
          usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
        },
      });
    });
  }

  /**
   * Anula un cargo. Si tenía pagos imputados (parciales o totales), libera lo pagado
   * acreditándolo automáticamente en el `saldoAFavor` del miembro.
   */
  async anularCargo(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();

    const ejecutar = async (tx: Prisma.TransactionClient | PrismaService) => {
      await lockFilasPorIds(tx as Prisma.TransactionClient, 'cargos_miembro', [id]);

      const cargo = await tx.cargoMiembro.findUnique({
        where: { id },
        include: {
          imputaciones: true,
          usuario: { select: { id: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
          inscripcionCampamento: { select: { estado: true, campamento: { select: { estado: true } } } },
        },
      });
      if (!cargo) throw new NotFoundException('Cargo no encontrado');

      if (alcance.tipo === 'UNIDAD') {
        const uIds = cargo.usuario.asignaciones.map((a) => a.unidadId);
        const enAlcance = uIds.some((uId) => alcance.unidadIds.includes(uId));
        if (!enAlcance) throw new ForbiddenException('El cargo pertenece a un miembro fuera de su unidad');
      }

      if (cargo.estado !== EstadoCargo.ANULADO) this.assertNoDejaConfirmadoSinCobro(cargo.inscripcionCampamento);

      if (cargo.estado === EstadoCargo.ANULADO) {
        throw new ConflictException('El cargo ya se encuentra anulado');
      }

      const pagado = Number(cargo.montoPagado);
      if (pagado > 0) {
        await liberarMontoPagadoDeCargoEnTx(tx as Prisma.TransactionClient, cargo.id, cargo.usuario.id, pagado);
      }

      return tx.cargoMiembro.update({
        where: { id },
        data: {
          montoPagado: new Prisma.Decimal(0),
          estado: EstadoCargo.ANULADO,
          anuladoManual: true,
        },
        include: {
          concepto: true,
          usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
        },
      });
    };

    return this.prisma.$transaction ? this.prisma.$transaction(ejecutar) : ejecutar(this.prisma);
  }

  /**
   * Reactiva un cargo que había sido anulado, volviéndolo a estado PENDIENTE (o PAGADO si su monto final es 0).
   */
  async reactivarCargo(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();

    const ejecutar = async (tx: Prisma.TransactionClient | PrismaService) => {
      await lockFilasPorIds(tx as Prisma.TransactionClient, 'cargos_miembro', [id]);

      const cargo = await tx.cargoMiembro.findUnique({
        where: { id },
        include: {
          concepto: true,
          usuario: {
            select: {
              id: true,
              activo: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
              asignaciones: { where: { activo: true }, select: { unidadId: true } },
            },
          },
        },
      });
      if (!cargo) throw new NotFoundException('Cargo no encontrado');
      if (cargo.usuario.activo === false) {
        throw new BadRequestException('No se pueden reactivar cargos de un miembro inactivo');
      }

      if (alcance.tipo === 'UNIDAD') {
        const uIds = cargo.usuario.asignaciones.map((a) => a.unidadId);
        const enAlcance = uIds.some((uId) => alcance.unidadIds.includes(uId));
        if (!enAlcance) throw new ForbiddenException('El cargo pertenece a un miembro fuera de su unidad');
      }

      if (cargo.estado !== EstadoCargo.ANULADO) {
        throw new BadRequestException('Solo se pueden reactivar cargos que estén anulados');
      }
      // La base admite un solo cargo activo por concepto: sin este aviso salía un error genérico.
      const activo = await tx.cargoMiembro.findFirst?.({
        where: {
          usuarioId: cargo.usuarioId,
          conceptoId: cargo.conceptoId,
          id: { not: id },
          estado: { not: EstadoCargo.ANULADO },
        },
        select: { id: true },
      });
      if (activo) {
        throw new ConflictException('Ya tiene otra cuota activa de este mismo cobro: no hace falta reactivar esta.');
      }

      let montoOriginal = cargo.montoOriginal;
      let montoDescuento = cargo.montoDescuento;
      let montoFinal = cargo.montoFinal;

      if (cargo.concepto && cargo.concepto.destinatarioTipo !== 'INDIVIDUAL' && !cargo.montoManual) {
        const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
          cargo.usuario,
          cargo.usuario.grupoFamiliar,
        );
        const beca = tx.becaMiembro?.findFirst
          ? await tx.becaMiembro.findFirst({
              where: {
                usuarioId: cargo.usuarioId,
                cicloAnio: cargo.concepto.cicloAnio,
                activa: true,
                ...(cargo.concepto.tipo === 'CAMPAMENTO'
                  ? { aplicaACampamentos: true }
                  : { aplicaACuotas: true }),
              },
              select: { porcentaje: true },
            })
          : null;
        const calc = calcularMontosCargo(
          Number(cargo.concepto.montoBase),
          cargo.concepto.permiteDescuentoHermanos ?? true,
          cargo.concepto.porcentajeDescuentoHermanos,
          grupoCalculo,
          aplicaDescuentoAlMiembro,
          beca?.porcentaje,
        );
        montoOriginal = calc.montoOriginal;
        montoDescuento = calc.montoDescuento;
        montoFinal = calc.montoFinal;
      }

      const nuevoEstado = Number(montoFinal) <= 0 ? EstadoCargo.PAGADO : EstadoCargo.PENDIENTE;

      return tx.cargoMiembro.update({
        where: { id },
        data: {
          montoOriginal,
          montoDescuento,
          montoFinal,
          montoPagado: new Prisma.Decimal(0),
          estado: nuevoEstado,
          anuladoManual: false,
        },
        include: {
          concepto: true,
          usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
        },
      });
    };

    return this.prisma.$transaction ? this.prisma.$transaction(ejecutar) : ejecutar(this.prisma);
  }

  /**
   * Elimina definitivamente un cargo individual. Si tenía pagos, pasan a Saldo a Favor.
   */
  async eliminarCargo(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'cargos_miembro', [id]);

      const cargo = await tx.cargoMiembro.findUnique({
        where: { id },
        include: {
          concepto: true,
          usuario: { select: { id: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
          inscripcionCampamento: { select: { estado: true, campamento: { select: { estado: true } } } },
        },
      });
      if (!cargo) throw new NotFoundException('Cargo no encontrado');

      if (alcance.tipo === 'UNIDAD') {
        const uIds = cargo.usuario.asignaciones.map((a) => a.unidadId);
        const enAlcance = uIds.some((uId) => alcance.unidadIds.includes(uId));
        if (!enAlcance) throw new ForbiddenException('El cargo pertenece a un miembro fuera de su unidad');
      }

      if (cargo.estado !== EstadoCargo.ANULADO) this.assertNoDejaConfirmadoSinCobro(cargo.inscripcionCampamento);

      const pagado = Number(cargo.montoPagado);
      if (pagado > 0) {
        await liberarMontoPagadoDeCargoEnTx(tx, cargo.id, cargo.usuario.id, pagado);
      }

      // Si el miembro pertenece a un concepto grupal y se elimina su cargo, registrarlo como excepción relacional atómicamente
      if (cargo.concepto && cargo.concepto.destinatarioTipo !== 'INDIVIDUAL') {
        if ((tx as any).conceptoExcepcion?.createMany) {
          await (tx as any).conceptoExcepcion.createMany({
            data: [{ conceptoId: cargo.conceptoId, usuarioId: cargo.usuario.id }],
            skipDuplicates: true,
          });
        }
      }

      await tx.cargoMiembro.delete({ where: { id } });

      // Si era un concepto individual exclusivo, borrar también el concepto huérfano sin ocultar errores en tx
      if (cargo.concepto?.destinatarioTipo === 'INDIVIDUAL') {
        if (tx.conceptoCuota?.deleteMany) {
          await tx.conceptoCuota.deleteMany({
            where: { id: cargo.conceptoId, cargos: { none: {} } },
          });
        } else {
          await tx.conceptoCuota.delete({ where: { id: cargo.conceptoId } });
        }
      }

      return { mensaje: 'Cargo eliminado correctamente.' };
    });
  }

  // ===========================================================================
  // 5. LISTADO DE CARGOS Y ESTADO DE CUENTA COMPLETO
  // ===========================================================================

  async listarCargos(alcance: AlcanceAcceso, q: ListarCargosQueryDto) {
    const where: Prisma.CargoMiembroWhereInput = {
      AND: [
        { usuario: filtroUsuariosPorAlcance(alcance) },
        q.usuarioId ? { usuarioId: q.usuarioId } : {},
        q.conceptoId ? { conceptoId: q.conceptoId } : {},
        q.planCuotaMensualId ? { concepto: { planCuotaMensualId: q.planCuotaMensualId } } : {},
        q.estado
          ? { estado: q.estado }
          : q.soloImpagos
            ? { estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] } }
            : {},
        q.cicloAnio ? { concepto: { cicloAnio: q.cicloAnio } } : {},
        q.unidadId
          ? {
              usuario: {
                asignaciones: { some: { activo: true, unidadId: q.unidadId } },
              },
            }
          : {},
      ],
    };

    return this.prisma.cargoMiembro.findMany({
      where,
      orderBy: [{ estado: 'asc' }, { id: 'desc' }],
      include: {
        usuario: {
          select: {
            id: true,
            dni: true,
            nombre: true,
            apellido: true,
            asignaciones: {
              where: { activo: true },
              select: { unidad: { select: { id: true, nombre: true } } },
            },
          },
        },
        concepto: {
          select: {
            id: true,
            nombre: true,
            tipo: true,
            cicloAnio: true,
            mes: true,
            fechaVencimiento: true,
            destinatarioTipo: true,
          },
        },
      },
    });
  }

  async obtenerEstadoCuenta(alcance: AlcanceAcceso, usuarioId: number) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        saldoAFavor: true,
        grupoFamiliar: {
          select: {
            id: true,
            nombreFamilia: true,
            porcentajeDescuentoHermanos: true,
            miembros: {
              where: { activo: true },
              select: {
                id: true,
                nombre: true,
                apellido: true,
                dni: true,
                tipoMiembro: true,
                vinculoFamiliar: true,
              },
            },
          },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado en su alcance');

    const todosLosCargos = await this.prisma.cargoMiembro.findMany({
      where: { usuarioId },
      orderBy: [{ concepto: { cicloAnio: 'desc' } }, { concepto: { mes: 'asc' } }, { id: 'desc' }],
      include: {
        concepto: {
          select: {
            id: true,
            nombre: true,
            tipo: true,
            cicloAnio: true,
            mes: true,
            fechaVencimiento: true,
            planCuotaMensualId: true,
            destinatarioTipo: true,
          },
        },
        imputaciones: {
          include: { pago: { select: { id: true, fechaPago: true, metodoPago: true, referenciaComprobante: true } } },
        },
      },
    });

    const cargos = todosLosCargos.filter((c) => c.estado !== EstadoCargo.ANULADO);
    const cargosAnulados = todosLosCargos.filter((c) => c.estado === EstadoCargo.ANULADO);

    const pagos = await this.prisma.pago.findMany({
      where: {
        OR: [{ usuarioId }, { imputaciones: { some: { cargo: { usuarioId } } } }],
      },
      orderBy: { fechaPago: 'desc' },
      take: 50,
      include: {
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
        imputaciones: {
          include: {
            cargo: { select: { id: true, concepto: { select: { nombre: true } } } },
          },
        },
      },
    });

    let totalOriginalCts = 0;
    let totalDescuentoCts = 0;
    let totalFinalCts = 0;
    let totalPagadoCts = 0;
    let saldoVencidoCts = 0;
    let saldoProximoCts = 0;
    const hoyIso = fechaIsoArgentinaHoy();

    const cargosConVencimiento = cargos.map((c) => {
      totalOriginalCts += aCentavos(c.montoOriginal);
      totalDescuentoCts += aCentavos(c.montoDescuento);
      totalFinalCts += aCentavos(c.montoFinal);
      totalPagadoCts += aCentavos(c.montoPagado);
      const vencido = esCuotaVencida(c.concepto?.fechaVencimiento, hoyIso);
      const restanteCts = Math.max(0, aCentavos(c.montoFinal) - aCentavos(c.montoPagado));
      if (vencido) saldoVencidoCts += restanteCts;
      else saldoProximoCts += restanteCts;
      return { ...c, vencido };
    });

    const saldoPendienteCts = Math.max(0, totalFinalCts - totalPagadoCts);

    const protagonistasActivos = contarProtagonistasActivosEnFamilia(usuario.grupoFamiliar?.miembros) ?? 0;
    const usuarioConMetaFamilia = usuario.grupoFamiliar
      ? {
          ...usuario,
          grupoFamiliar: {
            ...usuario.grupoFamiliar,
            protagonistasActivos,
            aplicaDescuentoHermanos: protagonistasActivos >= 2,
          },
        }
      : usuario;

    return {
      usuario: usuarioConMetaFamilia,
      resumen: {
        totalCargos: cargos.length,
        totalAnulados: cargosAnulados.length,
        totalOriginal: deCentavos(totalOriginalCts),
        totalDescuento: deCentavos(totalDescuentoCts),
        totalFinal: deCentavos(totalFinalCts),
        totalPagado: deCentavos(totalPagadoCts),
        saldoPendiente: deCentavos(saldoPendienteCts),
        /** Lo que ya venció (o no tiene vencimiento): la deuda real. */
        saldoVencido: deCentavos(saldoVencidoCts),
        /** Cuotas que todavía no vencieron. */
        saldoProximo: deCentavos(saldoProximoCts),
        saldoAFavor: deCentavos(aCentavos(usuario.saldoAFavor ?? 0)),
      },
      cargos: cargosConVencimiento,
      cargosAnulados,
      pagos,
    };
  }

  // ===========================================================================
  // 6. REGISTRO UNIFICADO, EDICIÓN Y REVERSIÓN DE PAGOS + SALDO A FAVOR
  // ===========================================================================

  /**
   * Registra un cobro. Si trae `claveIdempotencia` y ya hay un pago con esa clave (el navegador
   * reintentó, p. ej. tras un timeout, un cobro que sí se había guardado), devuelve ese pago con
   * `repetido: true` en lugar de registrar otro.
   */
  async registrarPago(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: RegistrarPagoDto,
    opciones: OpcionesRegistrarPago = {},
  ) {
    const clave = dto.claveIdempotencia;
    if (clave) {
      const previo = await this.buscarPagoPorClaveIdempotencia(actor, clave);
      if (previo) return previo;
    }
    try {
      return await this.registrarPagoNuevo(actor, alcance, dto, opciones);
    } catch (e) {
      // Dos reintentos simultáneos: el segundo choca con el índice único y se responde con el primero.
      if (clave && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const previo = await this.buscarPagoPorClaveIdempotencia(actor, clave);
        if (previo) return previo;
      }
      throw e;
    }
  }

  private async buscarPagoPorClaveIdempotencia(actor: AuthUser, clave: string) {
    const pago = await this.prisma.pago.findUnique({
      where: { claveIdempotencia: clave },
      include: { registradoPor: { select: { id: true, nombre: true, apellido: true } } },
    });
    if (!pago) return null;
    if (pago.registradoPorUsuarioId !== actor.sub) {
      throw new ConflictException('La clave de la operación ya fue usada por otro usuario');
    }
    return { ...pago, repetido: true as const };
  }

  private async registrarPagoNuevo(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: RegistrarPagoDto,
    opciones: OpcionesRegistrarPago,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para registrar pagos');
    }

    const cargoIds = dto.imputaciones.map((i) => i.cargoId);
    if (new Set(cargoIds).size !== cargoIds.length) {
      throw new BadRequestException('No se permiten cargos duplicados en las imputaciones');
    }

    const sumaImputacionesCts = dto.imputaciones.reduce((acc, curr) => acc + aCentavos(curr.monto), 0);
    const montoTotalCts = aCentavos(dto.montoTotal);
    const montoTotalRedondeado = deCentavos(montoTotalCts);

    let fechaPagoEfectiva: Date | undefined;
    if (dto.fechaPago) {
      if (dto.fechaPago > fechaIsoArgentinaHoy()) {
        throw new BadRequestException('La fecha de pago no puede ser futura');
      }
      fechaPagoEfectiva = parsearFechaOperacion(dto.fechaPago);
    }

    const ejecutar = async (tx: Prisma.TransactionClient) => {
      await lockFilasPorIds(tx, 'cargos_miembro', cargoIds);

      let targetUsuarioId = dto.usuarioId;
      if (!targetUsuarioId && dto.imputaciones.length > 0) {
        const primerCargo = await tx.cargoMiembro.findUnique({
          where: { id: dto.imputaciones[0].cargoId },
          select: { usuarioId: true },
        });
        if (primerCargo) {
          targetUsuarioId = primerCargo.usuarioId;
        }
      }

      if (targetUsuarioId) {
        await lockFilasPorIds(tx, 'usuarios', [targetUsuarioId]);
      }

      let saldoDisponibleCts = 0;
      let targetUsuario: any = null;

      if (targetUsuarioId && tx.usuario?.findUnique) {
        targetUsuario = await tx.usuario.findUnique({
          where: { id: targetUsuarioId },
          include: {
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        });
        if (targetUsuario) {
          saldoDisponibleCts = aCentavos(targetUsuario.saldoAFavor);
          if (alcance.tipo === 'UNIDAD') {
            const uIds = targetUsuario.asignaciones.map((a: any) => a.unidadId);
            if (!uIds.some((uid: number) => alcance.unidadIds.includes(uid))) {
              throw new ForbiddenException('El miembro no pertenece a su unidad');
            }
          }
        }
      }

      // Calcular cuánto saldo a favor se usa en este cobro unificado
      let saldoAAplicarCts = 0;
      if (dto.usarSaldoAFavor && sumaImputacionesCts > 0) {
        const pedidoCts =
          dto.montoSaldoAFavor !== undefined
            ? aCentavos(dto.montoSaldoAFavor)
            : Math.min(saldoDisponibleCts, sumaImputacionesCts);
        saldoAAplicarCts = Math.max(0, Math.min(pedidoCts, saldoDisponibleCts, sumaImputacionesCts));
      }

      const requeridoEnCajaCts = Math.max(0, sumaImputacionesCts - saldoAAplicarCts);
      const requeridoEnCaja = deCentavos(requeridoEnCajaCts);

      if (montoTotalCts < requeridoEnCajaCts) {
        throw new BadRequestException(
          `El monto recibido ($${montoTotalRedondeado}) no puede ser inferior al saldo a cubrir ($${requeridoEnCaja})`,
        );
      }

      if (sumaImputacionesCts === 0 && montoTotalCts <= 0) {
        throw new BadRequestException('Debe indicar un monto a pagar o seleccionar al menos una cuota a cancelar');
      }
      if (dto.imputaciones.length === 0 && !targetUsuarioId) {
        throw new BadRequestException('Debe indicar un miembro titular o al menos una cuota a imputar');
      }

      const excedenteCts = Math.max(0, montoTotalCts - requeridoEnCajaCts);
      const saldoAAplicar = deCentavos(saldoAAplicarCts);
      const excedente = deCentavos(excedenteCts);

      // 1. Si se aplicó Saldo a Favor, descontarlo atómicamente antes de mutar cargos
      if (saldoAAplicarCts > 0 && targetUsuarioId) {
        let count = 1;
        const saldoDec = centavosADecimal(saldoAAplicarCts);
        if (tx.usuario?.updateMany) {
          const resSaldo = await tx.usuario.updateMany({
            where: {
              id: targetUsuarioId,
              saldoAFavor: { gte: saldoDec },
            },
            data: {
              saldoAFavor: { decrement: saldoDec },
            },
          });
          count = resSaldo.count;
        } else if (tx.usuario?.update) {
          await tx.usuario.update({
            where: { id: targetUsuarioId },
            data: { saldoAFavor: { decrement: saldoDec } },
          });
        }
        if (count === 0) {
          throw new BadRequestException('Saldo a favor insuficiente para aplicar a este cobro');
        }
      }

      // Validar y actualizar cada cargo imputado
      const imputacionesSaldo: Array<{ cargoId: number; montoCts: number }> = [];
      const imputacionesCaja: Array<{ cargoId: number; montoCts: number }> = [];
      let saldoRestanteCts = saldoAAplicarCts;

      for (const imp of dto.imputaciones) {
        const cargo = await tx.cargoMiembro.findUnique({
          where: { id: imp.cargoId },
          include: {
            usuario: {
              select: {
                id: true,
                grupoFamiliarId: true,
                asignaciones: { where: { activo: true }, select: { unidadId: true } },
              },
            },
          },
        });
        if (!cargo) throw new NotFoundException(`Cargo con ID ${imp.cargoId} no encontrado`);

        if (!targetUsuarioId) {
          targetUsuarioId = cargo.usuario.id;
        }

        if (targetUsuarioId) {
          const mismoUsuario = cargo.usuario.id === targetUsuarioId;
          const mismaFamilia =
            Boolean(targetUsuario?.grupoFamiliarId) &&
            Boolean(cargo.usuario.grupoFamiliarId) &&
            cargo.usuario.grupoFamiliarId === targetUsuario.grupoFamiliarId;

          if (!mismoUsuario && !mismaFamilia) {
            throw new BadRequestException(
              `El cargo #${imp.cargoId} no pertenece al titular ni a su grupo familiar`,
            );
          }
        }

        if (alcance.tipo === 'UNIDAD') {
          const unidadesMiembro = cargo.usuario.asignaciones.map((a) => a.unidadId);
          const tieneUnidad = unidadesMiembro.some((uId) => alcance.unidadIds.includes(uId));
          if (!tieneUnidad) {
            throw new ForbiddenException(`El cargo ${imp.cargoId} pertenece a un miembro fuera de su unidad`);
          }
        }

        if (cargo.estado === EstadoCargo.ANULADO) {
          throw new BadRequestException(`El cargo ${imp.cargoId} se encuentra anulado`);
        }
        if (cargo.estado === EstadoCargo.PAGADO) {
          throw new ConflictException(`El cargo ${imp.cargoId} ya se encuentra totalmente saldado`);
        }

        const saldoPendienteCts = Math.max(0, aCentavos(cargo.montoFinal) - aCentavos(cargo.montoPagado));
        const impCts = aCentavos(imp.monto);

        if (impCts > saldoPendienteCts) {
          throw new BadRequestException(
            `El monto a imputar ($${deCentavos(impCts)}) supera el saldo pendiente ($${deCentavos(saldoPendienteCts)}) del cargo #${cargo.id}`,
          );
        }

        const nuevoPagadoCts = aCentavos(cargo.montoPagado) + impCts;
        const nuevoEstado =
          nuevoPagadoCts >= aCentavos(cargo.montoFinal) ? EstadoCargo.PAGADO : EstadoCargo.PARCIAL;

        await tx.cargoMiembro.update({
          where: { id: cargo.id },
          data: {
            montoPagado: centavosADecimal(nuevoPagadoCts),
            estado: nuevoEstado,
          },
        });

        // Distribuir entre el pago por Saldo a Favor y el pago en Caja
        if (saldoRestanteCts > 0) {
          const porSaldoCts = Math.min(saldoRestanteCts, impCts);
          if (porSaldoCts > 0) {
            imputacionesSaldo.push({ cargoId: imp.cargoId, montoCts: porSaldoCts });
            saldoRestanteCts -= porSaldoCts;
          }
          const porCajaCts = impCts - porSaldoCts;
          if (porCajaCts > 0) {
            imputacionesCaja.push({ cargoId: imp.cargoId, montoCts: porCajaCts });
          }
        } else {
          imputacionesCaja.push({ cargoId: imp.cargoId, montoCts: impCts });
        }
      }

      // 2. Si se aplicó Saldo a Favor, registrar el comprobante de pago interno
      let pagoSaldoCreado: any = null;
      if (saldoAAplicarCts > 0 && targetUsuarioId) {
        pagoSaldoCreado = await tx.pago.create({
          data: {
            montoTotal: centavosADecimal(saldoAAplicarCts),
            metodoPago: MetodoPago.OTRO,
            referenciaComprobante: REFERENCIA_APLICACION_SALDO,
            esAplicacionSaldoAFavor: true,
            observaciones: dto.observaciones
              ? `${dto.observaciones} (Aplicación de saldo a favor)`
              : 'Imputación de saldo a favor del miembro',
            registradoPorUsuarioId: actor.sub,
            usuarioId: targetUsuarioId,
            ...(fechaPagoEfectiva ? { fechaPago: fechaPagoEfectiva } : {}),
            // Este es el pago que se devuelve solo si no entra plata (si entra, la clave va en el de caja).
            claveIdempotencia: montoTotalCts > 0 ? undefined : dto.claveIdempotencia,
            imputaciones: {
              create: imputacionesSaldo.map((imp) => ({
                cargoId: imp.cargoId,
                montoImputado: centavosADecimal(imp.montoCts),
              })),
            },
          },
        });
      }

      // 2. Si hubo excedente (o pago a cuenta / adelanto), acreditarlo en el saldo a favor
      if (excedenteCts > 0 && targetUsuarioId) {
        await tx.usuario.update({
          where: { id: targetUsuarioId },
          data: {
            saldoAFavor: { increment: centavosADecimal(excedenteCts) },
          },
        });
      }

      // 3. Crear el registro de pago de caja (si montoTotalRedondeado > 0 o si no hubo uso de saldo)
      if (montoTotalCts > 0 || !pagoSaldoCreado) {
        const esAdelantoPuro = imputacionesCaja.length === 0 && excedenteCts > 0;
        const conceptoLimpio = dto.concepto?.trim() || null;
        const conceptoPago = esAdelantoPuro ? (conceptoLimpio || 'Adelanto') : conceptoLimpio;
        const pago = await tx.pago.create({
          data: {
            montoTotal: centavosADecimal(montoTotalCts),
            metodoPago: dto.metodoPago,
            referenciaComprobante: dto.referenciaComprobante,
            ...(conceptoPago ? { concepto: conceptoPago } : {}),
            observaciones: dto.observaciones,
            registradoPorUsuarioId: actor.sub,
            usuarioId: targetUsuarioId ?? null,
            ...(fechaPagoEfectiva ? { fechaPago: fechaPagoEfectiva } : {}),
            claveIdempotencia: dto.claveIdempotencia,
            imputaciones: {
              create: imputacionesCaja.map((imp) => ({
                cargoId: imp.cargoId,
                montoImputado: centavosADecimal(imp.montoCts),
              })),
            },
          },
          include: {
            registradoPor: { select: { id: true, nombre: true, apellido: true } },
            imputaciones: {
              include: {
                cargo: {
                  select: {
                    id: true,
                    montoOriginal: true,
                    montoFinal: true,
                    montoPagado: true,
                    estado: true,
                    concepto: { select: { id: true, nombre: true, rubroId: true } },
                    usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
                  },
                },
              },
            },
          },
        });

        // Generar movimiento financiero si ingresó dinero físico o bancario
        if (montoTotalRedondeado > 0 && tx.movimientoFinanciero?.create) {
          const targetCuentaId = await this.resolverCuentaPagoEnTx(tx, alcance, dto);

          if (targetCuentaId) {
            let nombreMiembro = '';
            if (targetUsuarioId && tx.usuario?.findUnique) {
              const u = await tx.usuario.findUnique({
                where: { id: targetUsuarioId },
                select: { id: true, nombre: true, apellido: true },
              });
              if (u?.nombre) {
                nombreMiembro = `${u.nombre} ${u.apellido ?? ''}`.trim();
              }
            }

            const imputacionesList: any[] = Array.isArray(pago.imputaciones)
              ? pago.imputaciones
              : Array.isArray((pago.imputaciones as any)?.create)
              ? (pago.imputaciones as any).create
              : [];

            if (!nombreMiembro && imputacionesList[0]?.cargo?.usuario?.nombre) {
              const cu = imputacionesList[0].cargo.usuario;
              nombreMiembro = `${cu.nombre} ${cu.apellido ?? ''}`.trim();
            }

            const nombresConceptos = Array.from(
              new Set(
                imputacionesList
                  .map((imp: any) => imp.cargo?.concepto?.nombre)
                  .filter(Boolean),
              ),
            );

            const detalleConcepto =
              nombresConceptos.length > 0
                ? `Cobro: ${nombresConceptos.join(', ')}`
                : conceptoPago || 'Adelanto';

            const titularTexto = nombreMiembro ? ` - ${nombreMiembro}` : '';
            const refTexto = dto.referenciaComprobante ? ` - Ref: ${dto.referenciaComprobante}` : '';
            await tx.movimientoFinanciero.create({
              data: {
                cuentaId: targetCuentaId,
                fecha: pago.fechaPago ?? new Date(),
                tipo: TipoMovimientoFinanciero.INGRESO_COBRANZA,
                montoIngreso: centavosADecimal(montoTotalCts),
                montoEgreso: 0,
                conceptoTexto: truncarConceptoTexto(`${detalleConcepto}${titularTexto}${refTexto}`),
                pagoId: pago.id,
                rubroId: imputacionesList[0]?.cargo?.concepto?.rubroId ?? null,
                creadoPorUsuarioId: actor.sub,
              },
            });
          }
        }

        return {
          ...pago,
          saldoAFavorAplicado: saldoAAplicar,
          saldoAFavorUsado: saldoAAplicar,
          excedenteAcreditado: excedente,
        };
      }

      return {
        ...pagoSaldoCreado,
        saldoAFavorAplicado: saldoAAplicar,
        saldoAFavorUsado: saldoAAplicar,
        excedenteAcreditado: excedente,
      };
    };

    return this.prisma.$transaction(async (tx) => {
      const resultado = await ejecutar(tx);
      if (opciones.alRegistrarEnTx) {
        await opciones.alRegistrarEnTx(tx, { id: resultado.id });
      }
      return resultado;
    });
  }

  private assertUsuariosPagoEnAlcanceUnidad(
    alcance: AlcanceAcceso,
    pago: {
      usuario?: { id: number; asignaciones?: Array<{ unidadId: number }> } | null;
      imputaciones?: Array<{
        cargo?: { usuario?: { id: number; asignaciones?: Array<{ unidadId: number }> } | null } | null;
      }>;
    },
  ): void {
    if (alcance.tipo !== 'UNIDAD') return;
    const afectados = new Map<number, Array<{ unidadId: number }>>();
    if (pago.usuario) {
      afectados.set(pago.usuario.id, pago.usuario.asignaciones ?? []);
    }
    for (const imp of pago.imputaciones ?? []) {
      const u = imp.cargo?.usuario;
      if (u) {
        afectados.set(u.id, u.asignaciones ?? []);
      }
    }
    if (afectados.size === 0) {
      throw new ForbiddenException('No se puede verificar la unidad del pago');
    }
    for (const asignaciones of afectados.values()) {
      if (!asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId))) {
        throw new ForbiddenException('El pago involucra a miembros fuera de su unidad');
      }
    }
  }

  async editarPago(alcance: AlcanceAcceso, id: number, dto: EditarPagoDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();

    const pago = await this.prisma.pago.findUnique({
      where: { id },
      include: {
        usuario: { select: { id: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
        imputaciones: {
          include: {
            cargo: {
              include: {
                usuario: { select: { id: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
              },
            },
          },
        },
      },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');

    this.assertUsuariosPagoEnAlcanceUnidad(alcance, pago);

    if (alcance.tipo === 'UNIDAD' && this.prisma.movimientoFinanciero?.findMany) {
      const movsCuenta = await this.prisma.movimientoFinanciero.findMany({
        where: { pagoId: id },
        select: { cuenta: { select: { unidadId: true } } },
      });
      if (Array.isArray(movsCuenta)) {
        for (const mov of movsCuenta) {
          assertUnidadEnAlcance(alcance, mov.cuenta?.unidadId);
        }
      }
    }

    if (pago.esAplicacionSaldoAFavor && (dto.metodoPago !== undefined || dto.referenciaComprobante !== undefined)) {
      throw new BadRequestException(
        'Una aplicación de saldo a favor no tiene medio de pago ni comprobante: solo se pueden editar la fecha y las observaciones.',
      );
    }

    if (dto.metodoPago !== undefined && dto.metodoPago !== pago.metodoPago) {
      // El medio de pago tiene que seguir coincidiendo con la cuenta donde entró la plata.
      const tipoRequerido =
        dto.metodoPago === MetodoPago.EFECTIVO
          ? TipoCuenta.CAJA_EFECTIVO
          : dto.metodoPago === MetodoPago.TRANSFERENCIA
            ? TipoCuenta.BANCO
            : null;
      if (tipoRequerido) {
        const cuentaIncompatible = await this.prisma.movimientoFinanciero.findFirst({
          where: { pagoId: id, cuenta: { tipo: { not: tipoRequerido } } },
          select: { id: true },
        });
        if (cuentaIncompatible) {
          throw new BadRequestException(
            dto.metodoPago === MetodoPago.EFECTIVO
              ? 'El cobro ingresó a una cuenta bancaria: no puede figurar como efectivo. Revertilo y registralo de nuevo en la caja.'
              : 'El cobro ingresó a la caja de efectivo: no puede figurar como transferencia. Revertilo y registralo de nuevo en el banco.',
          );
        }
      }
    }

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'pagos', [id]);
      if (dto.fechaPago !== undefined && dto.fechaPago > fechaIsoArgentinaHoy()) {
        throw new BadRequestException('La fecha de pago no puede ser futura');
      }
      const fechaOp = dto.fechaPago !== undefined ? parsearFechaOperacion(dto.fechaPago) : undefined;
      const pagoActualizado = await tx.pago.update({
        where: { id },
        data: {
          ...(dto.metodoPago !== undefined ? { metodoPago: dto.metodoPago } : {}),
          ...(dto.referenciaComprobante !== undefined ? { referenciaComprobante: dto.referenciaComprobante } : {}),
          ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
          ...(fechaOp !== undefined ? { fechaPago: fechaOp } : {}),
        },
      });

      if (fechaOp !== undefined) {
        await tx.movimientoFinanciero.updateMany({
          where: { pagoId: id },
          data: {
            fecha: fechaOp,
          },
        });
      }

      return pagoActualizado;
    });
  }

  /**
   * Revierte y elimina un pago registrado:
   * - Descuenta los montos imputados de cada cuota (volviéndolas a PENDIENTE o PARCIAL).
   * - Si fue una APLICACION_SALDO_A_FAVOR, devuelve ese monto al `saldoAFavor` del miembro.
   * - Si fue un pago común que había generado excedente (o pago a cuenta), descuenta ese excedente del `saldoAFavor`
   *   (y si parte de ese excedente ya se había aplicado a otra cuota mediante APLICACION_SALDO_A_FAVOR, revierte también esa aplicación).
   */
  async revertirPago(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException();

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'pagos', [id]);

      const findPago = tx.pago?.findUnique
        ? tx.pago.findUnique.bind(tx.pago)
        : this.prisma.pago.findUnique.bind(this.prisma.pago);

      const pago = await findPago({
        where: { id },
        include: {
          usuario: { select: { id: true, saldoAFavor: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
          imputaciones: {
            include: {
              cargo: {
                include: {
                  usuario: {
                    select: {
                      id: true,
                      saldoAFavor: true,
                      asignaciones: { where: { activo: true }, select: { unidadId: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!pago) throw new NotFoundException('Pago no encontrado');

      this.assertUsuariosPagoEnAlcanceUnidad(alcance, pago);

    const movRepo = tx.movimientoFinanciero ?? this.prisma.movimientoFinanciero;
    if (alcance.tipo === 'UNIDAD' && movRepo?.findMany) {
      const movsCuenta = await movRepo.findMany({
        where: { pagoId: id },
        select: { cuenta: { select: { unidadId: true } } },
      });
      if (Array.isArray(movsCuenta)) {
        for (const mov of movsCuenta) {
          assertUnidadEnAlcance(alcance, mov.cuenta?.unidadId);
        }
      }
    }
      const titular = pago.usuario || pago.imputaciones[0]?.cargo?.usuario;

      const targetUsuarioId = titular?.id;
      await lockFilasPorIds(
        tx,
        'cargos_miembro',
        pago.imputaciones.map((imp: any) => imp.cargoId),
      );
      await lockFilasPorIds(tx, 'usuarios', [targetUsuarioId]);

      let sumaImputadaCts = 0;

      // 1. Revertir cada imputación sobre los cargos
      for (const imp of pago.imputaciones) {
        const montoImpCts = aCentavos(imp.montoImputado);
        sumaImputadaCts += montoImpCts;
        await descontarMontoCargoEnTx(tx, imp.cargoId, deCentavos(montoImpCts));
      }

      const pagoTotalCts = aCentavos(pago.montoTotal);

      // 2. Revertir impacto en Saldo a Favor
      if (targetUsuarioId) {
        if (pago.esAplicacionSaldoAFavor) {
          const devolverASaldoCts = Math.max(sumaImputadaCts, pagoTotalCts);
          if (devolverASaldoCts > 0) {
            await tx.usuario.update({
              where: { id: targetUsuarioId },
              data: {
                saldoAFavor: { increment: centavosADecimal(devolverASaldoCts) },
              },
            });
          }
        } else {
          const excedenteGeneradoCts = Math.max(0, pagoTotalCts - sumaImputadaCts);
          if (excedenteGeneradoCts > 0) {
            const usuarioFresca = await tx.usuario.findUnique({ where: { id: targetUsuarioId } });
            const saldoActualCts = aCentavos(usuarioFresca?.saldoAFavor ?? 0);

            if (saldoActualCts >= excedenteGeneradoCts) {
              await tx.usuario.update({
                where: { id: targetUsuarioId },
                data: {
                  saldoAFavor: { decrement: centavosADecimal(excedenteGeneradoCts) },
                },
              });
            } else {
              // El miembro ya había usado parte de ese excedente en otra cuota:
              // dejamos su saldoAFavor en 0 y revertimos la diferencia de sus aplicaciones de saldo más recientes
              let faltanteRevertirCts = excedenteGeneradoCts - saldoActualCts;
              await tx.usuario.update({
                where: { id: targetUsuarioId },
                data: { saldoAFavor: new Prisma.Decimal(0) },
              });

              const aplicacionesSaldo = await tx.pago.findMany({
                where: {
                  usuarioId: targetUsuarioId,
                  esAplicacionSaldoAFavor: true,
                  id: { not: pago.id },
                },
                orderBy: { id: 'desc' },
                include: {
                  imputaciones: {
                    include: {
                      cargo: {
                        include: {
                          usuario: {
                            select: {
                              asignaciones: { where: { activo: true }, select: { unidadId: true } },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              });

              if (alcance.tipo === 'UNIDAD') {
                for (const app of aplicacionesSaldo) {
                  for (const impApp of app.imputaciones as any[]) {
                    const asigs = impApp.cargo?.usuario?.asignaciones;
                    if (Array.isArray(asigs) && !asigs.some((a: any) => alcance.unidadIds.includes(a.unidadId))) {
                      throw new ForbiddenException(
                        'La reversión afecta aplicaciones de saldo en cuotas de otra sección; requiere alcance global',
                      );
                    }
                  }
                }
              }

              await lockFilasPorIds(
                tx,
                'cargos_miembro',
                aplicacionesSaldo.flatMap((a: any) => a.imputaciones.map((i: any) => i.cargoId)),
              );
              await lockFilasPorIds(
                tx,
                'pagos',
                aplicacionesSaldo.map((a: any) => a.id),
              );

              for (const app of aplicacionesSaldo) {
                if (faltanteRevertirCts <= 0) break;
                for (const impApp of app.imputaciones) {
                  if (faltanteRevertirCts <= 0) break;
                  const impAppCts = aCentavos(impApp.montoImputado);
                  const quitarCts = Math.min(faltanteRevertirCts, impAppCts);
                  await descontarMontoCargoEnTx(tx, impApp.cargoId, deCentavos(quitarCts));

                  if (quitarCts >= impAppCts) {
                    await tx.pagoImputacion.delete({ where: { id: impApp.id } });
                  } else {
                    await tx.pagoImputacion.update({
                      where: { id: impApp.id },
                      data: { montoImputado: centavosADecimal(impAppCts - quitarCts) },
                    });
                  }
                  faltanteRevertirCts -= quitarCts;
                }

                const impsRestantes = await tx.pagoImputacion.findMany({ where: { pagoId: app.id } });
                if (impsRestantes.length === 0) {
                  await tx.pago.delete({ where: { id: app.id } });
                } else {
                  const nuevoTotalAppCts = impsRestantes.reduce(
                    (acc, cur) => acc + aCentavos(cur.montoImputado),
                    0,
                  );
                  await tx.pago.update({
                    where: { id: app.id },
                    data: { montoTotal: centavosADecimal(nuevoTotalAppCts) },
                  });
                }
              }
            }
          }
        }
      }

      // 3. Validar y eliminar movimientos financieros asociados al pago
      if (tx.movimientoFinanciero) {
        if (tx.movimientoFinanciero.findMany) {
          const movsFinancieros = await tx.movimientoFinanciero.findMany({
            where: { pagoId: pago.id },
            include: { cuenta: true },
          });
          await lockFilasPorIds(
            tx,
            'cuentas_financieras',
            movsFinancieros.map((m: any) => m.cuentaId),
          );
          for (const mov of movsFinancieros) {
            // Revertir saca la plata de esa cuenta: una unidad no puede tocar cuentas ajenas ni centrales.
            if (alcance.tipo === 'UNIDAD') {
              assertUnidadEnAlcance(alcance, mov.cuenta?.unidadId);
            }
            if (mov.cuenta && 'activa' in mov.cuenta && !mov.cuenta.activa) {
              throw new BadRequestException(`La cuenta financiera ${mov.cuenta.nombre} se encuentra inactiva.`);
            }
            const impactoEgreso = Number(mov.montoIngreso);
            if (impactoEgreso > 0) {
              await assertSaldoCuentaDisponibleEnTx(
                tx,
                mov.cuentaId,
                impactoEgreso,
                (saldoDisponible) =>
                  `No se puede revertir el pago porque la cuenta ${mov.cuenta?.nombre ?? mov.cuentaId} no tiene saldo suficiente para devolver los fondos ($${saldoDisponible} disponibles vs $${impactoEgreso} a revertir).`,
              );
            }
          }
        }

        if (tx.movimientoFinanciero.deleteMany) {
          await tx.movimientoFinanciero.deleteMany({
            where: { pagoId: pago.id },
          });
        }
      }

      // 4. Si el pago salió de aprobar un comprobante de transferencia, el comprobante vuelve a
      // pendiente: antes quedaba APROBADO sin pago, figurando como acreditado sin estarlo.
      if (tx.comprobanteTransferencia?.updateMany) {
        await tx.comprobanteTransferencia.updateMany({
          where: { pagoId: pago.id },
          data: {
            estado: EstadoComprobanteTransferencia.PENDIENTE,
            pagoId: null,
            revisadoPorId: null,
            revisadoAt: null,
          },
        });
      }

      // 5. Eliminar el pago (cascada borra sus PagoImputacion)
      await tx.pago.delete({ where: { id: pago.id } });

      return {
        mensaje: 'Pago revertido correctamente y estado de cuenta actualizado.',
      };
    });
  }

  async aplicarSaldoAFavor(actor: AuthUser, alcance: AlcanceAcceso, dto: AplicarSaldoAFavorDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para aplicar saldo a favor');
    }

    const cargoIds = dto.imputaciones.map((i) => i.cargoId);
    if (new Set(cargoIds).size !== cargoIds.length) {
      throw new BadRequestException('No se permiten cargos duplicados en las imputaciones');
    }

    const sumaCts = dto.imputaciones.reduce((acc, curr) => acc + aCentavos(curr.monto), 0);
    const sumaRedondeada = deCentavos(sumaCts);

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'cargos_miembro', cargoIds);
      await lockFilasPorIds(tx, 'usuarios', [dto.usuarioId]);

      const findUsuario = tx.usuario?.findUnique
        ? tx.usuario.findUnique.bind(tx.usuario)
        : this.prisma.usuario.findUnique.bind(this.prisma.usuario);

      const usuario = await findUsuario({
        where: { id: dto.usuarioId },
        include: { asignaciones: { where: { activo: true }, select: { unidadId: true } } },
      });
      if (!usuario) throw new NotFoundException('Miembro no encontrado');

      if (alcance.tipo === 'UNIDAD') {
        const unidadesMiembro = usuario.asignaciones.map((a: any) => a.unidadId);
        const tieneUnidad = unidadesMiembro.some((uId: number) => alcance.unidadIds.includes(uId));
        if (!tieneUnidad) throw new ForbiddenException('El miembro no pertenece a su unidad');
      }

      const saldoDisponibleCts = aCentavos(usuario.saldoAFavor);
      const saldoDisponible = deCentavos(saldoDisponibleCts);
      if (sumaCts > saldoDisponibleCts) {
        throw new BadRequestException(
          `Saldo a favor insuficiente. Disponible: $${saldoDisponible.toFixed(2)}, Requerido: $${sumaRedondeada.toFixed(2)}`,
        );
      }

      let count = 1;
      const sumaDec = centavosADecimal(sumaCts);
      if (tx.usuario?.updateMany) {
        const resSaldo = await tx.usuario.updateMany({
          where: {
            id: dto.usuarioId,
            saldoAFavor: { gte: sumaDec },
          },
          data: {
            saldoAFavor: { decrement: sumaDec },
          },
        });
        count = resSaldo.count;
      } else if (tx.usuario?.update) {
        await tx.usuario.update({
          where: { id: dto.usuarioId },
          data: { saldoAFavor: { decrement: sumaDec } },
        });
      }
      if (count === 0) {
        throw new BadRequestException('Saldo a favor insuficiente para aplicar a las cuotas seleccionadas');
      }

      const cargosMap = new Map<number, any>();
      if (tx.cargoMiembro?.findMany) {
        const cargosExistentes = await tx.cargoMiembro.findMany({
          where: { id: { in: cargoIds } },
          include: {
            usuario: {
              select: {
                id: true,
                grupoFamiliarId: true,
                asignaciones: { where: { activo: true }, select: { unidadId: true } },
              },
            },
          },
        });
        for (const c of cargosExistentes) {
          cargosMap.set(c.id, c);
        }
      }

      for (const imp of dto.imputaciones) {
        const cargo = cargosMap.has(imp.cargoId)
          ? cargosMap.get(imp.cargoId)
          : await tx.cargoMiembro.findUnique({
              where: { id: imp.cargoId },
              include: {
                usuario: {
                  select: {
                    id: true,
                    grupoFamiliarId: true,
                    asignaciones: { where: { activo: true }, select: { unidadId: true } },
                  },
                },
              },
            });
        if (!cargo) {
          throw new BadRequestException(`El cargo #${imp.cargoId} no existe`);
        }
        const mismoUsuario = cargo.usuarioId === dto.usuarioId;
        const mismaFamilia =
          usuario.grupoFamiliarId !== null &&
          usuario.grupoFamiliarId !== undefined &&
          cargo.usuario?.grupoFamiliarId === usuario.grupoFamiliarId;

        if (!mismoUsuario && !mismaFamilia) {
          throw new BadRequestException(
            `El cargo #${imp.cargoId} no pertenece al miembro ni a su grupo familiar`,
          );
        }
        if (alcance.tipo === 'UNIDAD' && !mismoUsuario) {
          const enUnidadCargo = (cargo.usuario?.asignaciones ?? []).some((a: any) =>
            alcance.unidadIds.includes(a.unidadId),
          );
          if (!enUnidadCargo) {
            throw new ForbiddenException(
              'No puede aplicar saldo a favor sobre cargos de miembros fuera de su unidad',
            );
          }
        }
        if (cargo.estado === EstadoCargo.PAGADO || cargo.estado === EstadoCargo.ANULADO) {
          throw new BadRequestException(`El cargo #${imp.cargoId} ya está saldado o anulado`);
        }

        const impCts = aCentavos(imp.monto);
        const finalCts = aCentavos(cargo.montoFinal);
        const pagadoCts = aCentavos(cargo.montoPagado);
        const saldoPendienteCts = Math.max(0, finalCts - pagadoCts);
        if (impCts > saldoPendienteCts) {
          throw new BadRequestException(
            `El monto $${deCentavos(impCts)} excede el saldo pendiente de $${deCentavos(saldoPendienteCts).toFixed(2)} en cargo #${cargo.id}`,
          );
        }

        const nuevoPagadoCts = pagadoCts + impCts;
        const nuevoEstado = nuevoPagadoCts >= finalCts ? EstadoCargo.PAGADO : EstadoCargo.PARCIAL;

        await tx.cargoMiembro.update({
          where: { id: cargo.id },
          data: {
            montoPagado: centavosADecimal(nuevoPagadoCts),
            estado: nuevoEstado,
          },
        });
      }

      const pago = await tx.pago.create({
        data: {
          montoTotal: sumaDec,
          metodoPago: MetodoPago.OTRO,
          referenciaComprobante: REFERENCIA_APLICACION_SALDO,
          esAplicacionSaldoAFavor: true,
          observaciones: 'Imputación de saldo a favor del miembro para cancelación de deuda',
          registradoPorUsuarioId: actor.sub,
          usuarioId: dto.usuarioId,
          imputaciones: {
            create: dto.imputaciones.map((imp) => ({
              cargoId: imp.cargoId,
              montoImputado: centavosADecimal(aCentavos(imp.monto)),
            })),
          },
        },
      });

      return {
        mensaje: `Se imputaron $${sumaRedondeada.toFixed(2)} de saldo a favor exitosamente`,
        pagoId: pago.id,
      };
    });
  }

  /**
   * Permite ajustar manualmente el Saldo a Favor de un miembro (cargar saldo, descontar/devolver en efectivo, o fijar monto).
   */
  async ajustarSaldoAFavor(actor: AuthUser, alcance: AlcanceAcceso, dto: AjustarSaldoAFavorDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para ajustar el saldo a favor');
    }

    return this.prisma.$transaction(async (tx) => {
      await lockFilasPorIds(tx, 'usuarios', [dto.usuarioId]);

      const usuario = await tx.usuario.findUnique({
        where: { id: dto.usuarioId },
        include: { asignaciones: { where: { activo: true }, select: { unidadId: true } } },
      });
      if (!usuario) throw new NotFoundException('Miembro no encontrado');

      if (alcance.tipo === 'UNIDAD') {
        const unidadesMiembro = usuario.asignaciones.map((a) => a.unidadId);
        if (!unidadesMiembro.some((uId) => alcance.unidadIds.includes(uId))) {
          throw new ForbiddenException('El miembro no pertenece a su unidad');
        }
      }

      const saldoActualCts = aCentavos(usuario.saldoAFavor);
      const montoAjusteCts = aCentavos(dto.monto);
      let nuevoSaldoCts = saldoActualCts;

      if (dto.tipoAjuste === 'CARGAR') {
        if (montoAjusteCts <= 0) throw new BadRequestException('El monto a acreditar debe ser mayor a 0');
        nuevoSaldoCts = saldoActualCts + montoAjusteCts;
        await tx.usuario.update({
          where: { id: dto.usuarioId },
          data: { saldoAFavor: { increment: centavosADecimal(montoAjusteCts) } },
        });
      } else if (dto.tipoAjuste === 'DESCONTAR') {
        if (montoAjusteCts <= 0) throw new BadRequestException('El monto a descontar debe ser mayor a 0');
        const dec = centavosADecimal(montoAjusteCts);
        const res = await tx.usuario.updateMany({
          where: {
            id: dto.usuarioId,
            saldoAFavor: { gte: dec },
          },
          data: {
            saldoAFavor: { decrement: dec },
          },
        });
        if (res.count === 0) {
          throw new BadRequestException(
            `El monto a descontar ($${deCentavos(montoAjusteCts)}) supera el saldo actual ($${deCentavos(saldoActualCts)})`,
          );
        }
        nuevoSaldoCts = Math.max(0, saldoActualCts - montoAjusteCts);
      } else if (dto.tipoAjuste === 'FIJAR') {
        nuevoSaldoCts = Math.max(0, montoAjusteCts);
        await tx.usuario.update({
          where: { id: dto.usuarioId },
          data: { saldoAFavor: centavosADecimal(nuevoSaldoCts) },
        });
      }

      const actualizado = await tx.usuario.findUnique({
        where: { id: dto.usuarioId },
        select: { id: true, nombre: true, apellido: true, saldoAFavor: true },
      });

      return {
        mensaje: `Saldo a favor actualizado a $${deCentavos(nuevoSaldoCts).toFixed(2)}`,
        usuario: actualizado,
      };
    });
  }

  private async resolverCuentaPagoEnTx(
    tx: Prisma.TransactionClient,
    alcance: AlcanceAcceso,
    dto: RegistrarPagoDto,
  ): Promise<number | null> {
    if (!tx.cuentaFinanciera?.findFirst) return null;

    const tipoEsperado: TipoCuenta | undefined =
      dto.metodoPago === MetodoPago.EFECTIVO
        ? TipoCuenta.CAJA_EFECTIVO
        : dto.metodoPago === MetodoPago.TRANSFERENCIA
          ? TipoCuenta.BANCO
          : undefined;

    if (dto.cuentaId) {
      const c = await tx.cuentaFinanciera.findFirst({
        where: { id: dto.cuentaId, activa: true, ...(tipoEsperado ? { tipo: tipoEsperado } : {}) },
      });
      if (!c) {
        if (dto.metodoPago === MetodoPago.EFECTIVO) {
          throw new BadRequestException('La cuenta seleccionada no corresponde a una caja de efectivo activa');
        }
        if (dto.metodoPago === MetodoPago.TRANSFERENCIA) {
          throw new BadRequestException('La cuenta bancaria seleccionada no es válida o no está activa');
        }
        throw new BadRequestException('La cuenta seleccionada no es válida o no está activa');
      }
      if (alcance.tipo === 'UNIDAD') {
        assertUnidadEnAlcance(alcance, c.unidadId);
      }
      return c.id;
    }

    // "Otro medio" sin cuenta elegida no entra en ninguna caja ni banco (así lo avisa la pantalla
    // de cobro). Antes caía en la caja de efectivo y descuadraba el arqueo.
    if (!tipoEsperado) return null;

    // Una unidad solo imputa en sus propias cuentas: no ve las centrales en Caja, así que el
    // ingreso no puede ir a parar ahí (ni crearlas). Sin cuenta propia, el cobro queda fuera del
    // libro diario, como avisa la pantalla.
    if (alcance.tipo === 'UNIDAD') {
      if (alcance.unidadIds.length === 0) return null;
      const propia = await tx.cuentaFinanciera.findFirst({
        where: { activa: true, tipo: tipoEsperado, unidadId: { in: alcance.unidadIds } },
        orderBy: { id: 'asc' },
      });
      return propia?.id ?? null;
    }

    let c =
      (await tx.cuentaFinanciera.findFirst({
        where: { activa: true, tipo: tipoEsperado, unidadId: null },
        orderBy: { id: 'asc' },
      })) ??
      (await tx.cuentaFinanciera.findFirst({
        where: { activa: true, tipo: tipoEsperado },
        orderBy: { id: 'asc' },
      }));

    if (!c && tx.cuentaFinanciera.create) {
      c = await tx.cuentaFinanciera.create({
        data:
          tipoEsperado === TipoCuenta.CAJA_EFECTIVO
            ? { nombre: 'Caja Chica Central', tipo: TipoCuenta.CAJA_EFECTIVO, unidadId: null, activa: true }
            : { nombre: 'Banco Principal', tipo: TipoCuenta.BANCO, unidadId: null, activa: true },
      });
    }

    return c?.id ?? null;
  }

  async listarPagos(alcance: AlcanceAcceso, usuarioId?: number) {
    const conditions: Prisma.PagoWhereInput[] = [];

    if (usuarioId) {
      conditions.push({
        OR: [{ usuarioId }, { imputaciones: { some: { cargo: { usuarioId } } } }],
      });
    }
    conditions.push(...this.condicionesAlcancePagos(alcance));

    const where: Prisma.PagoWhereInput = conditions.length > 0 ? { AND: conditions } : {};

    return this.prisma.pago.findMany({
      where,
      orderBy: { fechaPago: 'desc' },
      take: 500,
      include: {
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
        usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
        imputaciones: {
          include: {
            cargo: {
              select: {
                id: true,
                concepto: { select: { nombre: true } },
              },
            },
          },
        },
      },
    });
  }

  /**
   * Datos para emitir el recibo de un pago (lo ve quien cobra y también la familia del miembro),
   * con los contactos del titular para enviárselo (solo teléfonos y email, no el resto de la ficha).
   */
  async obtenerReciboPago(alcance: AlcanceAcceso, id: number) {
    const pago = await this.prisma.pago.findFirst({
      where: { AND: [{ id }, ...this.condicionesAlcancePagos(alcance)] },
      select: {
        id: true,
        fechaPago: true,
        montoTotal: true,
        metodoPago: true,
        referenciaComprobante: true,
        concepto: true,
        observaciones: true,
        usuario: {
          select: {
            nombre: true,
            apellido: true,
            dni: true,
            emailContacto: true,
            telefonoContacto: true,
            datosFijosJson: true,
          },
        },
        registradoPor: { select: { nombre: true, apellido: true } },
        imputaciones: {
          orderBy: { id: 'asc' },
          select: {
            montoImputado: true,
            cargo: {
              select: {
                concepto: { select: { nombre: true } },
                usuario: { select: { nombre: true, apellido: true } },
              },
            },
          },
        },
      },
    });
    if (!pago) throw new NotFoundException('Pago no encontrado');
    const { usuario, ...resto } = pago;
    if (!usuario) return { ...resto, usuario: null, contactos: { email: null, telefonos: [] } };
    const { emailContacto, telefonoContacto, datosFijosJson, ...titular } = usuario;
    return {
      ...resto,
      usuario: titular,
      contactos: {
        email: emailContacto?.trim() || null,
        telefonos: telefonosDeContacto(telefonoContacto, datosFijosJson),
      },
    };
  }

  /** Envía por correo el recibo (PDF generado en el navegador) al email del titular del pago. */
  async enviarReciboPorCorreo(alcance: AlcanceAcceso, id: number, pdfBase64: string) {
    const recibo = await this.obtenerReciboPago(alcance, id);
    const email = recibo.contactos.email;
    if (!recibo.usuario || !email) {
      throw new BadRequestException('El miembro no tiene un email de contacto cargado en su ficha.');
    }
    const pdf = Buffer.from(pdfBase64, 'base64');
    if (pdf.length === 0 || pdf.length > 2 * 1024 * 1024 || pdf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new BadRequestException('El archivo del recibo no es un PDF válido.');
    }
    if (!this.mailer || !(await this.mailer.estaDisponibleParaEnvio())) {
      throw new BadRequestException(
        'El envío de correos no está configurado o está deshabilitado. Configuralo en Organización → Correo institucional.',
      );
    }

    const numero = String(recibo.id).padStart(6, '0');
    const conceptosImputados = [
      ...new Set(recibo.imputaciones.map((i) => i.cargo?.concepto?.nombre).filter(Boolean)),
    ];
    const conceptos =
      conceptosImputados.length > 0
        ? conceptosImputados.join(', ')
        : recibo.concepto?.trim() || 'Adelanto';
    const enviado = await this.mailer.enviarReciboPago({
      destinatario: email,
      nombre: `${recibo.usuario.nombre} ${recibo.usuario.apellido}`,
      numero,
      monto: new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' }).format(
        Number(recibo.montoTotal),
      ),
      conceptos,
      nombreArchivo: `Recibo_${numero}.pdf`,
      pdf,
    });
    if (!enviado) {
      throw new BadRequestException('No se pudo enviar el correo. Revisá la configuración de correo e intentá de nuevo.');
    }
    return { enviado: true, destinatario: email };
  }

  async obtenerMostradorCobranzas(alcance: AlcanceAcceso, q: ConsultaMostradorQueryDto = {}) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para ver el mostrador de cobranzas');
    }
    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
    }

    const fechaIso = q.fecha ? q.fecha : fechaIsoArgentinaHoy();
    validarFechaCalendarioIso(fechaIso);
    const hoyIso = fechaIsoArgentinaHoy();
    const inicioDia = new Date(`${fechaIso}T00:00:00.000-03:00`);
    const finDia = finDelDiaArgentina(fechaIso);

    const whereUsuario: Prisma.UsuarioWhereInput = {
      AND: [
        { activo: true },
        filtroUsuariosPorAlcance(alcance),
        q.unidadId
          ? {
              OR: [
                { asignaciones: { some: { activo: true, unidadId: q.unidadId } } },
                {
                  grupoFamiliar: {
                    miembros: {
                      some: {
                        activo: true,
                        asignaciones: { some: { activo: true, unidadId: q.unidadId } },
                      },
                    },
                  },
                },
              ],
            }
          : {},
      ],
    };

    const usuarios = await this.prisma.usuario.findMany({
      where: whereUsuario,
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        saldoAFavor: true,
        grupoFamiliarId: true,
        grupoFamiliar: { select: { id: true, nombreFamilia: true } },
        asignaciones: {
          where: { activo: true },
          select: {
            unidadId: true,
            esPrincipal: true,
            unidad: { select: { id: true, nombre: true } },
            rol: { select: { id: true, nombre: true } },
          },
        },
      },
    });

    const usuarioIds = usuarios.map((u) => u.id);

    const wherePagosDia: Prisma.PagoWhereInput = {
      AND: [
        { fechaPago: { gte: inicioDia, lte: finDia } },
        ...this.condicionesAlcancePagos(alcance),
        ...(q.unidadId
          ? [
              {
                OR: [
                  { usuario: { asignaciones: { some: { activo: true, unidadId: q.unidadId } } } },
                  {
                    imputaciones: {
                      some: {
                        cargo: {
                          usuario: { asignaciones: { some: { activo: true, unidadId: q.unidadId } } },
                        },
                      },
                    },
                  },
                ],
              },
            ]
          : []),
      ],
    };

    const [cargosImpagos, comprobantesPend, pagosDia, todosPagosDiaResumen] = await Promise.all([
      usuarioIds.length === 0
        ? Promise.resolve([])
        : this.prisma.cargoMiembro.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
            },
            orderBy: [{ concepto: { fechaVencimiento: 'asc' } }, { id: 'asc' }],
            select: {
              usuarioId: true,
              montoFinal: true,
              montoPagado: true,
              concepto: { select: { nombre: true, fechaVencimiento: true } },
            },
          }),
      usuarioIds.length === 0
        ? Promise.resolve([])
        : this.prisma.comprobanteTransferencia.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              estado: EstadoComprobanteTransferencia.PENDIENTE,
              pedidoEventoId: null,
            },
            select: { usuarioId: true },
          }),
      this.prisma.pago.findMany({
        where: wherePagosDia,
        orderBy: [{ fechaPago: 'desc' }, { id: 'desc' }],
        take: 100,
        include: {
          registradoPor: { select: { id: true, nombre: true, apellido: true } },
          usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
          imputaciones: {
            select: {
              cargo: {
                select: {
                  concepto: { select: { nombre: true } },
                  usuario: { select: { nombre: true, apellido: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.pago.findMany({
        where: wherePagosDia,
        select: {
          montoTotal: true,
          metodoPago: true,
          esAplicacionSaldoAFavor: true,
        },
      }),
    ]);

    const acumuladorPorUsuario = new Map<
      number,
      {
        vencidaCts: number;
        proximaCts: number;
        cantidadCargosVencidos: number;
        cantidadCargosProximos: number;
        conceptosVencidos: string[];
        conceptosProximos: string[];
        comprobantesPendientes: number;
      }
    >();

    const obtenerAcum = (id: number) => {
      let acc = acumuladorPorUsuario.get(id);
      if (!acc) {
        acc = {
          vencidaCts: 0,
          proximaCts: 0,
          cantidadCargosVencidos: 0,
          cantidadCargosProximos: 0,
          conceptosVencidos: [],
          conceptosProximos: [],
          comprobantesPendientes: 0,
        };
        acumuladorPorUsuario.set(id, acc);
      }
      return acc;
    };

    for (const c of cargosImpagos) {
      const pendienteCts = Math.max(0, aCentavos(c.montoFinal) - aCentavos(c.montoPagado));
      if (pendienteCts <= 0) continue;
      const acc = obtenerAcum(c.usuarioId);
      const nombreConcepto = c.concepto?.nombre?.trim() || '';
      if (esCuotaVencida(c.concepto?.fechaVencimiento, hoyIso)) {
        acc.vencidaCts += pendienteCts;
        acc.cantidadCargosVencidos += 1;
        if (nombreConcepto && !acc.conceptosVencidos.includes(nombreConcepto)) {
          acc.conceptosVencidos.push(nombreConcepto);
        }
      } else {
        acc.proximaCts += pendienteCts;
        acc.cantidadCargosProximos += 1;
        if (nombreConcepto && !acc.conceptosProximos.includes(nombreConcepto)) {
          acc.conceptosProximos.push(nombreConcepto);
        }
      }
    }

    for (const comp of comprobantesPend) {
      obtenerAcum(comp.usuarioId).comprobantesPendientes += 1;
    }

    const miembros = usuarios.map((u) => {
      const acc = acumuladorPorUsuario.get(u.id);
      const asigPrincipal = u.asignaciones.find((a) => a.esPrincipal) ?? u.asignaciones[0] ?? null;
      return {
        id: u.id,
        dni: u.dni,
        nombre: u.nombre,
        apellido: u.apellido,
        grupoFamiliarId: u.grupoFamiliarId ?? null,
        grupoFamiliarNombre: u.grupoFamiliar?.nombreFamilia ?? null,
        unidadId: asigPrincipal?.unidad?.id ?? asigPrincipal?.unidadId ?? null,
        unidadNombre: asigPrincipal?.unidad?.nombre ?? 'Sin sección',
        asignaciones: u.asignaciones,
        saldoAFavor: deCentavos(aCentavos(u.saldoAFavor)),
        deudaVencida: deCentavos(acc?.vencidaCts ?? 0),
        cuotasProximas: deCentavos(acc?.proximaCts ?? 0),
        cantidadCargosVencidos: acc?.cantidadCargosVencidos ?? 0,
        cantidadCargosProximos: acc?.cantidadCargosProximos ?? 0,
        conceptosVencidos: acc?.conceptosVencidos ?? [],
        conceptosProximos: acc?.conceptosProximos ?? [],
        comprobantesPendientes: acc?.comprobantesPendientes ?? 0,
      };
    });

    let totalEfectivoCts = 0;
    let totalTransferenciaCts = 0;
    let totalOtroCts = 0;
    let totalCobradoCts = 0;
    let totalSaldoAFavorAplicadoCts = 0;
    let cantidadPagos = 0;

    const fuenteResumenDia =
      Array.isArray(todosPagosDiaResumen) && todosPagosDiaResumen.length > 0
        ? todosPagosDiaResumen
        : pagosDia;
    for (const p of fuenteResumenDia) {
      const montoCts = aCentavos(p.montoTotal);
      if (p.esAplicacionSaldoAFavor) {
        totalSaldoAFavorAplicadoCts += montoCts;
      } else {
        cantidadPagos += 1;
        totalCobradoCts += montoCts;
        if (p.metodoPago === MetodoPago.EFECTIVO) {
          totalEfectivoCts += montoCts;
        } else if (p.metodoPago === MetodoPago.TRANSFERENCIA) {
          totalTransferenciaCts += montoCts;
        } else {
          totalOtroCts += montoCts;
        }
      }
    }

    const pagos = pagosDia.map((p) => {
      const montoCts = aCentavos(p.montoTotal);
      const esAplicacion = Boolean(p.esAplicacionSaldoAFavor);

      const conceptosRaw = Array.from(
        new Set(
          p.imputaciones
            .map((imp) => imp.cargo?.concepto?.nombre?.trim())
            .filter((n): n is string => Boolean(n)),
        ),
      );
      const conceptos =
        conceptosRaw.length === 0 && !esAplicacion
          ? [p.concepto?.trim() || 'Adelanto']
          : conceptosRaw;
      const integrantes = Array.from(
        new Set(
          p.imputaciones
            .map((imp) =>
              imp.cargo?.usuario
                ? `${imp.cargo.usuario.nombre} ${imp.cargo.usuario.apellido}`.trim()
                : '',
            )
            .filter((n) => n.length > 0),
        ),
      );

      return {
        id: p.id,
        fechaPago: p.fechaPago,
        montoTotal: deCentavos(montoCts),
        metodoPago: p.metodoPago,
        esAplicacionSaldoAFavor: esAplicacion,
        referenciaComprobante: p.referenciaComprobante ?? null,
        usuario: p.usuario,
        registradoPor: p.registradoPor,
        conceptos,
        integrantes,
      };
    });

    return {
      fecha: fechaIso,
      miembros,
      resumenDia: {
        totalCobrado: deCentavos(totalCobradoCts),
        totalEfectivo: deCentavos(totalEfectivoCts),
        totalTransferencia: deCentavos(totalTransferenciaCts),
        totalOtro: deCentavos(totalOtroCts),
        totalSaldoAFavorAplicado: deCentavos(totalSaldoAFavorAplicadoCts),
        cantidadPagos,
        pagos,
      },
    };
  }

  /** Filtro de pagos visibles según el alcance (unidad: de sus miembros; propio: los suyos). */
  private condicionesAlcancePagos(alcance: AlcanceAcceso): Prisma.PagoWhereInput[] {
    const conditions: Prisma.PagoWhereInput[] = [];
    if (alcance.tipo === 'UNIDAD') {
      conditions.push({
        OR: [
          {
            usuario: {
              asignaciones: { some: { activo: true, unidadId: { in: alcance.unidadIds } } },
            },
          },
          {
            imputaciones: {
              some: {
                cargo: {
                  usuario: {
                    asignaciones: { some: { activo: true, unidadId: { in: alcance.unidadIds } } },
                  },
                },
              },
            },
          },
          ...(alcance.usuarioIdPropio !== undefined
            ? [
                { usuarioId: alcance.usuarioIdPropio },
                { imputaciones: { some: { cargo: { usuarioId: alcance.usuarioIdPropio } } } },
              ]
            : []),
        ],
      });
    } else if (alcance.tipo === 'PROPIO') {
      conditions.push({
        OR: [
          { usuarioId: alcance.usuarioId },
          { imputaciones: { some: { cargo: { usuarioId: alcance.usuarioId } } } },
        ],
      });
    }
    return conditions;
  }
}
