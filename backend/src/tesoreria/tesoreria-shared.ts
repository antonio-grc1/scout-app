import { BadRequestException } from '@nestjs/common';
import { EstadoCargo, Prisma, VinculoFamiliar } from '@prisma/client';
import { validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export type MontoDecimal = Prisma.Decimal | number | string | null | undefined;

export type TablaBloqueable =
  | 'usuarios'
  | 'cargos_miembro'
  | 'cuentas_financieras'
  | 'pedidos_evento'
  | 'pagos'
  | 'eventos'
  | 'campamentos'
  | 'gastos'
  | 'movimientos_financieros'
  | 'conceptos_cuota'
  | 'planes_cuota_mensual';

export const NOMBRES_MESES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function asTrimmedString(valor: unknown): string {
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number' || typeof valor === 'bigint') return String(valor).trim();
  return '';
}

/**
 * Convierte un monto decimal (string, Decimal o number) a enteros de centavos exactos,
 * evitando deriva de punto flotante IEEE-754.
 */
export function aCentavos(valor: MontoDecimal): number {
  if (valor === null || valor === undefined) return 0;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return 0;
    return Math.round(valor * 100);
  }
  const str = typeof valor === 'string' ? valor.trim() : valor.toString().trim();
  if (!str) return 0;
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    const parsed = Number(str);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }
  const sign = match[1] === '-' ? -1 : 1;
  const entero = Number(match[2]);
  const fracRaw = (match[3] ?? '').padEnd(3, '0');
  const dosDecimales = Number(fracRaw.slice(0, 2));
  const redondeo = Number(fracRaw[2]) >= 5 ? 1 : 0;
  return sign * (entero * 100 + dosDecimales + redondeo);
}

export function deCentavos(centavos: number): number {
  return Math.trunc(centavos) / 100;
}

export function centavosADecimal(centavos: number): Prisma.Decimal {
  const c = Math.trunc(centavos);
  const negativo = c < 0;
  const abs = Math.abs(c);
  const pesos = Math.floor(abs / 100);
  const resto = String(abs % 100).padStart(2, '0');
  return new Prisma.Decimal(`${negativo ? '-' : ''}${pesos}.${resto}`);
}

/** Transacciones que tocan las cuotas de mucha gente: los 5 s por defecto no alcanzan. */
export const TX_MASIVA = { maxWait: 10_000, timeout: 20_000 } as const;

export function calcularDescuentoCentavos(montoBaseCentavos: number, porcentaje: MontoDecimal): number {
  const pctCentavos = aCentavos(porcentaje);
  if (pctCentavos <= 0 || montoBaseCentavos <= 0) return 0;
  return Math.round((montoBaseCentavos * pctCentavos) / 10000);
}

export const MAX_LARGO_CONCEPTO_MOVIMIENTO = 300;

export function truncarConceptoTexto(texto: string): string {
  return texto.length > MAX_LARGO_CONCEPTO_MOVIMIENTO
    ? `${texto.slice(0, MAX_LARGO_CONCEPTO_MOVIMIENTO - 1)}…`
    : texto;
}

export function round2(n: MontoDecimal): number {
  return deCentavos(aCentavos(n));
}

export function redondearDosDecimales(n: MontoDecimal): Prisma.Decimal {
  return centavosADecimal(aCentavos(n));
}

export function extraerExcepcionIds(
  registro:
    | {
        excepciones?: Array<{ usuarioId: number }> | null;
        excepcionesJson?: unknown;
      }
    | null
    | undefined,
): number[] {
  if (!registro) return [];
  if (Array.isArray(registro.excepciones)) {
    return Array.from(
      new Set(
        registro.excepciones
          .map((e) => Number(e.usuarioId))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );
  }
  if (Array.isArray(registro.excepcionesJson)) {
    return Array.from(
      new Set(
        (registro.excepcionesJson as unknown[])
          .map((x) => Number(x))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    );
  }
  return [];
}

export function normalizarUnidadesIdsConcepto(
  unidadesIds?: readonly number[],
  unidadId?: number | null,
): number[] {
  if (unidadesIds !== undefined) {
    return Array.from(new Set(unidadesIds.filter((id) => Number.isInteger(id) && id > 0)));
  }
  if (unidadId != null && Number.isInteger(unidadId) && unidadId > 0) {
    return [unidadId];
  }
  return [];
}

export function extraerUnidadesConcepto(
  registro:
    | {
        unidadId?: number | null;
        unidad?: { id: number; nombre: string } | null;
        unidades?: Array<{ unidadId?: number; unidad?: { id: number; nombre: string } | null }> | null;
        campamento?: {
          unidades?: Array<{ unidadId?: number; unidad?: { id: number; nombre: string } | null }> | null;
        } | null;
      }
    | null
    | undefined,
): { unidades: Array<{ id: number; nombre: string }>; unidadesIds: number[] } {
  if (!registro) return { unidades: [], unidadesIds: [] };

  const fuenteRelacion =
    Array.isArray(registro.unidades) && registro.unidades.length > 0
      ? registro.unidades
      : Array.isArray(registro.campamento?.unidades) && registro.campamento.unidades.length > 0
        ? registro.campamento.unidades
        : null;

  if (fuenteRelacion) {
    const mapa = new Map<number, string>();
    const ids = new Set<number>();
    for (const item of fuenteRelacion) {
      if (item?.unidad && Number.isInteger(item.unidad.id) && item.unidad.id > 0) {
        mapa.set(item.unidad.id, item.unidad.nombre);
        ids.add(item.unidad.id);
      } else if (typeof item?.unidadId === 'number' && Number.isInteger(item.unidadId) && item.unidadId > 0) {
        ids.add(item.unidadId);
      }
    }
    const unidades = Array.from(mapa.entries()).map(([id, nombre]) => ({ id, nombre }));
    const unidadesIds = Array.from(ids);
    return { unidades, unidadesIds };
  }

  if (registro.unidad && Number.isInteger(registro.unidad.id) && registro.unidad.id > 0) {
    return {
      unidades: [{ id: registro.unidad.id, nombre: registro.unidad.nombre }],
      unidadesIds: [registro.unidad.id],
    };
  }

  if (typeof registro.unidadId === 'number' && Number.isInteger(registro.unidadId) && registro.unidadId > 0) {
    return { unidades: [], unidadesIds: [registro.unidadId] };
  }

  return { unidades: [], unidadesIds: [] };
}

export function serializarConceptoCompat<T extends Record<string, any>>(
  concepto: T,
): T & {
  excepcionesJson: number[];
  unidades: Array<{ id: number; nombre: string }>;
  unidadesIds: number[];
} {
  const excepcionesJson = extraerExcepcionIds(concepto);
  const { unidades, unidadesIds } = extraerUnidadesConcepto(concepto);
  return { ...concepto, excepcionesJson, unidades, unidadesIds };
}

export function serializarPlanCompat<T extends Record<string, any>>(
  plan: T,
): T & { excepcionesJson: number[] } {
  const excepcionesJson = extraerExcepcionIds(plan);
  return {
    ...plan,
    excepcionesJson,
    ...(Array.isArray(plan.conceptos)
      ? { conceptos: plan.conceptos.map((c: any) => serializarConceptoCompat(c)) }
      : {}),
  };
}

/**
 * Una cuota está vencida si su fecha de vencimiento ya pasó (el mismo día del vencimiento todavía
 * no). Sin fecha de vencimiento se considera exigible desde ya.
 */
export function esCuotaVencida(fechaVencimiento: Date | null | undefined, hoyIso: string): boolean {
  if (!fechaVencimiento) return true;
  return fechaVencimiento.toISOString().slice(0, 10) < hoyIso;
}

export function parsearLimiteDia(fechaStr: string, finDelDia: boolean): Date {
  const limpio = fechaStr.trim();
  if (!limpio.includes('T')) {
    validarFechaCalendarioIso(limpio);
    const sufijo = finDelDia ? 'T23:59:59.999-03:00' : 'T00:00:00.000-03:00';
    return new Date(`${limpio}${sufijo}`);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(limpio)) {
    validarFechaCalendarioIso(limpio.slice(0, 10));
  }
  const d = new Date(limpio);
  if (isNaN(d.getTime())) {
    throw new BadRequestException(`Fecha inválida: "${fechaStr}"`);
  }
  return d;
}

/** Adquiere locks pesimistas (`FOR UPDATE`) en orden ascendente de ID para serializar mutaciones concurrentes. */
export async function lockFilasPorIds(
  tx: any,
  tabla: TablaBloqueable,
  ids: Array<number | null | undefined>,
): Promise<void> {
  const uniqueIds = Array.from(
    new Set(ids.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0)),
  ).sort((a, b) => a - b);

  if (uniqueIds.length === 0 || typeof tx?.$queryRaw !== 'function') {
    return;
  }

  const joinedIds = Prisma.join(uniqueIds);
  switch (tabla) {
    case 'usuarios':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM usuarios WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'cargos_miembro':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM cargos_miembro WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'cuentas_financieras':
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM cuentas_financieras WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`,
      );
      break;
    case 'pedidos_evento':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM pedidos_evento WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'pagos':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM pagos WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'eventos':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM eventos WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'campamentos':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM campamentos WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'conceptos_cuota':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM conceptos_cuota WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'planes_cuota_mensual':
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM planes_cuota_mensual WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`,
      );
      break;
    case 'gastos':
      await tx.$queryRaw(Prisma.sql`SELECT id FROM gastos WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`);
      break;
    case 'movimientos_financieros':
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM movimientos_financieros WHERE id IN (${joinedIds}) ORDER BY id ASC FOR UPDATE`,
      );
      break;
  }
}

export async function runInTransaction<T>(
  prisma: PrismaService,
  fn: (tx: any) => Promise<T>,
): Promise<T> {
  if (typeof (prisma as any)?.$transaction === 'function') {
    return prisma.$transaction(fn);
  }
  return fn(prisma);
}

export async function obtenerSaldoCuentaEnTx(tx: any, cuentaId: number): Promise<number | null> {
  await lockFilasPorIds(tx, 'cuentas_financieras', [cuentaId]);
  if (typeof tx?.movimientoFinanciero?.aggregate !== 'function') {
    return null;
  }
  const agg = await tx.movimientoFinanciero.aggregate({
    where: { cuentaId },
    _sum: { montoIngreso: true, montoEgreso: true },
  });
  const saldoCentavos = aCentavos(agg?._sum?.montoIngreso) - aCentavos(agg?._sum?.montoEgreso);
  return deCentavos(saldoCentavos);
}

export async function assertSaldoCuentaDisponibleEnTx(
  tx: any,
  cuentaId: number,
  montoRequerido: MontoDecimal,
  buildMessage: (saldoActual: number) => string,
): Promise<number | null> {
  const saldoDisponible = await obtenerSaldoCuentaEnTx(tx, cuentaId);
  if (saldoDisponible !== null && aCentavos(saldoDisponible) < aCentavos(montoRequerido)) {
    throw new BadRequestException(buildMessage(saldoDisponible));
  }
  return saldoDisponible;
}

export function construirFiltroRol(destinatarioTipo?: string | null, esParaEducadores?: boolean) {
  const tipo = destinatarioTipo || (esParaEducadores ? 'EDUCADORES' : 'TODOS');
  if (tipo === 'EDUCADORES') {
    return { tipoMiembro: 'EDUCADOR' };
  }
  if (tipo === 'PROTAGONISTAS') {
    return { tipoMiembro: 'PROTAGONISTA' };
  }
  return undefined;
}

export function calcularEstadoCargo(
  estadoActual: EstadoCargo,
  montoPagado: MontoDecimal,
  montoFinal: MontoDecimal,
): EstadoCargo {
  if (estadoActual === EstadoCargo.ANULADO) return EstadoCargo.ANULADO;
  const pagadoCts = aCentavos(montoPagado);
  const finalCts = aCentavos(montoFinal);
  if (finalCts <= 0 || pagadoCts >= finalCts) {
    return EstadoCargo.PAGADO;
  }
  return pagadoCts > 0 ? EstadoCargo.PARCIAL : EstadoCargo.PENDIENTE;
}

export async function descontarMontoCargoEnTx(
  tx: Prisma.TransactionClient,
  cargoId: number,
  montoARevertir: MontoDecimal,
): Promise<void> {
  const cargoActual = await tx.cargoMiembro.findUnique({ where: { id: cargoId } });
  if (!cargoActual) return;
  const nuevoPagadoCts = Math.max(0, aCentavos(cargoActual.montoPagado) - aCentavos(montoARevertir));
  const nuevoEstado = calcularEstadoCargo(
    cargoActual.estado,
    deCentavos(nuevoPagadoCts),
    cargoActual.montoFinal,
  );
  await tx.cargoMiembro.update({
    where: { id: cargoActual.id },
    data: {
      montoPagado: centavosADecimal(nuevoPagadoCts),
      estado: nuevoEstado,
    },
  });
}

export type GrupoFamiliarCalculo = {
  porcentajeDescuentoHermanos: Prisma.Decimal | number;
  protagonistasActivos?: number;
};

export type MiembroVinculoLike = {
  activo?: boolean | null;
  tipoMiembro?: string | null;
  vinculoFamiliar?: VinculoFamiliar | null;
};

export const SELECT_GRUPO_FAMILIAR_CALCULO = {
  id: true,
  nombreFamilia: true,
  porcentajeDescuentoHermanos: true,
  miembros: {
    where: { activo: true },
    select: {
      id: true,
      activo: true,
      tipoMiembro: true,
      vinculoFamiliar: true,
    },
  },
} satisfies Prisma.GrupoFamiliarSelect;

/**
 * Determina si un integrante cuenta como protagonista dentro de un GrupoFamiliar.
 * Los adultos responsables (madre/padre/Cooperadora) nunca suman ni reciben descuento por hermanos.
 */
export function esProtagonistaEnFamilia(usuario: MiembroVinculoLike | null | undefined): boolean {
  if (!usuario) return true;
  if (usuario.vinculoFamiliar === VinculoFamiliar.ADULTO_RESPONSABLE) return false;
  if (usuario.vinculoFamiliar === VinculoFamiliar.PROTAGONISTA) return true;
  return usuario.tipoMiembro !== 'EDUCADOR';
}

export function resolverVinculoFamiliarEfectivo(
  usuario: MiembroVinculoLike | null | undefined,
): VinculoFamiliar {
  return esProtagonistaEnFamilia(usuario)
    ? VinculoFamiliar.PROTAGONISTA
    : VinculoFamiliar.ADULTO_RESPONSABLE;
}

/**
 * Cuenta los protagonistas activos en una lista de integrantes de un GrupoFamiliar.
 * Si no se pasó `miembros` (undefined/null), devuelve `undefined` para preservar
 * compatibilidad con mocks simples que solo incluyen `porcentajeDescuentoHermanos`.
 */
export function contarProtagonistasActivosEnFamilia(
  miembros?: ReadonlyArray<MiembroVinculoLike> | null,
): number | undefined {
  if (!Array.isArray(miembros)) return undefined;
  let total = 0;
  for (const m of miembros) {
    if (m.activo !== false && esProtagonistaEnFamilia(m)) total += 1;
  }
  return total;
}

export function prepararGrupoFamiliarCalculo(
  usuario: MiembroVinculoLike | null | undefined,
  grupoFamiliar:
    | {
        porcentajeDescuentoHermanos: Prisma.Decimal | number;
        miembros?: ReadonlyArray<MiembroVinculoLike> | null;
      }
    | null
    | undefined,
): {
  grupoCalculo: GrupoFamiliarCalculo | null;
  aplicaDescuentoAlMiembro: boolean;
} {
  if (!grupoFamiliar) {
    return { grupoCalculo: null, aplicaDescuentoAlMiembro: false };
  }
  return {
    grupoCalculo: {
      porcentajeDescuentoHermanos: grupoFamiliar.porcentajeDescuentoHermanos,
      protagonistasActivos: contarProtagonistasActivosEnFamilia(grupoFamiliar.miembros),
    },
    aplicaDescuentoAlMiembro: esProtagonistaEnFamilia(usuario),
  };
}

export function calcularMontosCargo(
  montoBase: MontoDecimal,
  permiteDescuentoHermanos: boolean,
  porcentajeConcepto: Prisma.Decimal | number | null | undefined,
  grupoFamiliar: GrupoFamiliarCalculo | null | undefined,
  aplicaDescuentoAlMiembro = true,
  porcentajeBeca?: Prisma.Decimal | number | null,
) {
  const montoBaseCts = aCentavos(montoBase);
  let pctHermanosCts = 0;
  const hayDosOMasProtagonistas =
    grupoFamiliar != null &&
    (grupoFamiliar.protagonistasActivos === undefined || grupoFamiliar.protagonistasActivos >= 2);
  if (permiteDescuentoHermanos && aplicaDescuentoAlMiembro && grupoFamiliar && hayDosOMasProtagonistas) {
    const pct =
      porcentajeConcepto !== null && porcentajeConcepto !== undefined
        ? porcentajeConcepto
        : (grupoFamiliar.porcentajeDescuentoHermanos ?? 0);
    pctHermanosCts = Math.max(0, aCentavos(pct));
  }

  const pctBecaCts =
    porcentajeBeca !== null && porcentajeBeca !== undefined
      ? Math.max(0, Math.min(10000, aCentavos(porcentajeBeca)))
      : 0;

  const pctEfectivoCts = Math.max(pctHermanosCts, pctBecaCts);
  const descuentoCts =
    pctEfectivoCts > 0 ? calcularDescuentoCentavos(montoBaseCts, deCentavos(pctEfectivoCts)) : 0;

  const montoOriginal = centavosADecimal(montoBaseCts);
  const montoDescuento = centavosADecimal(descuentoCts);
  const montoFinal = centavosADecimal(Math.max(0, montoBaseCts - descuentoCts));

  return { montoOriginal, montoDescuento, montoFinal };
}

/** `true` si el monto o el descuento de un cargo no son los que le tocan por el concepto y su familia. */
export function difiereDelMontoGeneral(
  concepto: {
    montoBase: MontoDecimal;
    permiteDescuentoHermanos: boolean | null;
    porcentajeDescuentoHermanos: Prisma.Decimal | number | null;
  },
  grupoFamiliar: GrupoFamiliarCalculo | null | undefined,
  montoOriginal: MontoDecimal,
  montoDescuento: MontoDecimal,
  aplicaDescuentoAlMiembro = true,
  porcentajeBeca?: Prisma.Decimal | number | null,
): boolean {
  const general = calcularMontosCargo(
    concepto.montoBase,
    concepto.permiteDescuentoHermanos ?? true,
    concepto.porcentajeDescuentoHermanos,
    grupoFamiliar,
    aplicaDescuentoAlMiembro,
    porcentajeBeca,
  );
  return (
    aCentavos(montoOriginal) !== aCentavos(general.montoOriginal) ||
    aCentavos(montoDescuento) !== aCentavos(general.montoDescuento)
  );
}

export function calcularResumenRecaudacion(
  cargos: Array<{ montoFinal: Prisma.Decimal | number | string; montoPagado: Prisma.Decimal | number | string; estado: EstadoCargo }>,
) {
  const activos = cargos.filter((c) => c.estado !== EstadoCargo.ANULADO);
  let totalFacturadoCts = 0;
  let totalRecaudadoCts = 0;
  let cargosPagados = 0;
  let cargosParciales = 0;
  let cargosPendientes = 0;

  for (const c of activos) {
    totalFacturadoCts += aCentavos(c.montoFinal);
    totalRecaudadoCts += aCentavos(c.montoPagado);
    if (c.estado === EstadoCargo.PAGADO) cargosPagados++;
    else if (c.estado === EstadoCargo.PARCIAL) cargosParciales++;
    else if (c.estado === EstadoCargo.PENDIENTE) cargosPendientes++;
  }

  const totalPendienteCts = Math.max(0, totalFacturadoCts - totalRecaudadoCts);
  const porcentajeCobrado =
    totalFacturadoCts > 0 ? Math.round((totalRecaudadoCts / totalFacturadoCts) * 100) : 0;

  return {
    totalCargos: activos.length,
    cargosPagados,
    cargosParciales,
    cargosPendientes,
    totalFacturado: deCentavos(totalFacturadoCts),
    totalRecaudado: deCentavos(totalRecaudadoCts),
    totalPendiente: deCentavos(totalPendienteCts),
    porcentajeCobrado,
  };
}

/**
 * Libera un monto abonado en un cargo (por anulación, baja de mes, beca o reducción de monto)
 * y lo acredita íntegramente en el `saldoAFavor` del miembro manteniendo consistencia con `PagoImputacion`.
 */
export async function liberarMontoPagadoDeCargoEnTx(
  tx: Prisma.TransactionClient,
  cargoId: number,
  usuarioId: number,
  montoALiberar: MontoDecimal,
) {
  const montoCts = aCentavos(montoALiberar);
  if (montoCts <= 0) return;

  const imputaciones = await tx.pagoImputacion.findMany({
    where: { cargoId },
    orderBy: { id: 'desc' },
    include: { pago: true },
  });

  let restanteCts = montoCts;
  const liberadoPorUsuarioCts = new Map<number, number>();

  for (const imp of imputaciones) {
    if (restanteCts <= 0) break;
    const impCts = aCentavos(imp.montoImputado);
    const quitarCts = Math.min(restanteCts, impCts);

    if (quitarCts >= impCts) {
      await tx.pagoImputacion.delete({ where: { id: imp.id } });
    } else {
      await tx.pagoImputacion.update({
        where: { id: imp.id },
        data: { montoImputado: centavosADecimal(impCts - quitarCts) },
      });
    }

    if (imp.pago?.esAplicacionSaldoAFavor) {
      const nuevoTotalCts = aCentavos(imp.pago.montoTotal) - quitarCts;
      if (nuevoTotalCts <= 0) {
        if (tx.pago?.deleteMany) {
          await tx.pago.deleteMany({ where: { id: imp.pago.id } });
        } else {
          await tx.pago.delete({ where: { id: imp.pago.id } });
        }
      } else {
        await tx.pago.update({
          where: { id: imp.pago.id },
          data: { montoTotal: centavosADecimal(nuevoTotalCts) },
        });
      }
    }

    const pagadorId = imp.pago?.usuarioId ?? usuarioId;
    liberadoPorUsuarioCts.set(pagadorId, (liberadoPorUsuarioCts.get(pagadorId) ?? 0) + quitarCts);

    restanteCts -= quitarCts;
  }

  if (restanteCts > 0) {
    liberadoPorUsuarioCts.set(usuarioId, (liberadoPorUsuarioCts.get(usuarioId) ?? 0) + restanteCts);
  }

  for (const [uid, montoUsuarioCts] of liberadoPorUsuarioCts.entries()) {
    if (montoUsuarioCts > 0) {
      await tx.usuario.update({
        where: { id: uid },
        data: {
          saldoAFavor: { increment: centavosADecimal(montoUsuarioCts) },
        },
      });
    }
  }
}
