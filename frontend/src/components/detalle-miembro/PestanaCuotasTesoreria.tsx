import React from 'react';
import {
  Wallet,
  CreditCard,
  PlusCircle,
  Pencil,
  Ban,
  RotateCcw,
  Trash2,
  Receipt,
  X,
  ChevronUp,
  ChevronDown,
  FileDown,
} from 'lucide-react';
import { descargarReciboPago } from '../../lib/reciboPago';
import { BotonesEnvioRecibo } from '../BotonesEnvioRecibo';
import {
  formatearFecha,
  formatearMoneda,
  ESTADO_CARGO_CONFIG,
  NOMBRES_MESES_CORTOS,
  METODO_PAGO_LABELS,
} from '../../lib/formatters';
import { puedeDesvincularIntegrantePorAlcance } from '../../lib/permisos';
import { BloqueGrupoFamiliar } from './BloqueGrupoFamiliar';
import { Button, EmptyState } from '../ui';

export interface CargoEditando {
  id: number;
  nombreConcepto: string;
  esIndividual: boolean;
  montoOriginal: string;
  montoDescuento: string;
  fechaVencimiento: string;
}

export interface PagoEditando {
  id: number;
  /** Se pagó con saldo a favor: no entró plata, así que no tiene medio de pago ni comprobante. */
  esAplicacionSaldoAFavor: boolean;
  metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'OTRO';
  referenciaComprobante: string;
  observaciones: string;
}

export interface PestanaCuotasTesoreriaProps {
  miembro: any;
  estadoCuenta: any;
  /** true si la consulta del estado de cuenta falló (no mostrar $0 como si fuera real). */
  estadoCuentaNoDisponible?: boolean;
  saldoPendiente: number;
  saldoAFavor: number;
  puedeGestionarTesoreria: boolean;
  puedeCobrarCuotas: boolean;
  puedeCrearCargoIndividual?: boolean;
  puedeAjustarCuotas?: boolean;
  puedeVincularHermano?: boolean;
  puedeEditarDescuentoFamilia?: boolean;
  esGlobal?: boolean;
  unidadesEnAlcanceIds?: readonly number[];
  ajustandoSaldo: boolean;
  setAjustandoSaldo: (val: boolean) => void;
  tipoAjusteSaldo: 'CARGAR' | 'DESCONTAR' | 'FIJAR';
  setTipoAjusteSaldo: (tipo: 'CARGAR' | 'DESCONTAR' | 'FIJAR') => void;
  montoAjusteSaldo: string;
  setMontoAjusteSaldo: (monto: string) => void;
  motivoAjusteSaldo: string;
  setMotivoAjusteSaldo: (motivo: string) => void;
  procesandoAccionCuota: boolean;
  desvinculandoMiembroId: number | null;
  cargoEditando: CargoEditando | null;
  setCargoEditando: (cargo: CargoEditando | null) => void;
  mostrarAnulados: boolean;
  setMostrarAnulados: (val: boolean) => void;
  pagoEditando: PagoEditando | null;
  setPagoEditando: (pago: PagoEditando | null) => void;
  onGuardarAjusteSaldo: (e: React.FormEvent) => Promise<void>;
  onIniciarEdicionCargo: (cargo: any) => void;
  onGuardarEdicionCargo: (e: React.FormEvent) => Promise<void>;
  onAnularCargo: (cargo: any) => void;
  onReactivarCargo: (cargoId: number, conceptoNombre: string) => Promise<void>;
  onEliminarCargoDefinitivo: (cargoId: number, conceptoNombre: string) => void;
  onRevertirPago: (pago: any) => void;
  onGuardarEdicionPago: (e: React.FormEvent) => Promise<void>;
  onDesvincularRapido: (targetUserId: number, targetNombre: string) => Promise<void>;
  onCobrarCargo: (cargoId: number | null) => void;
  onAbrirModalGenerarDeuda: () => void;
  onAbrirModalEditarFamilia: () => void;
  onAbrirModalVincularHermano: () => void;
}

export const PestanaCuotasTesoreria: React.FC<PestanaCuotasTesoreriaProps> = ({
  miembro,
  estadoCuenta,
  estadoCuentaNoDisponible = false,
  saldoPendiente,
  saldoAFavor,
  puedeGestionarTesoreria,
  puedeCobrarCuotas,
  puedeCrearCargoIndividual,
  puedeAjustarCuotas,
  puedeVincularHermano,
  puedeEditarDescuentoFamilia,
  esGlobal = true,
  unidadesEnAlcanceIds = [],
  ajustandoSaldo,
  setAjustandoSaldo,
  tipoAjusteSaldo,
  setTipoAjusteSaldo,
  montoAjusteSaldo,
  setMontoAjusteSaldo,
  motivoAjusteSaldo,
  setMotivoAjusteSaldo,
  procesandoAccionCuota,
  desvinculandoMiembroId,
  cargoEditando,
  setCargoEditando,
  mostrarAnulados,
  setMostrarAnulados,
  pagoEditando,
  setPagoEditando,
  onGuardarAjusteSaldo,
  onIniciarEdicionCargo,
  onGuardarEdicionCargo,
  onAnularCargo,
  onReactivarCargo,
  onEliminarCargoDefinitivo,
  onRevertirPago,
  onGuardarEdicionPago,
  onDesvincularRapido,
  onCobrarCargo,
  onAbrirModalGenerarDeuda,
  onAbrirModalEditarFamilia,
  onAbrirModalVincularHermano,
}) => {
  const familiar = miembro?.grupoFamiliar || estadoCuenta?.grupoFamiliar;
  const integrantesFamilia = familiar?.miembros || [];
  const pctDesc = familiar ? Number(familiar.porcentajeDescuentoHermanos ?? 0) : 0;
  const habilitarCargoIndividual =
    puedeCrearCargoIndividual ?? (puedeGestionarTesoreria || puedeCobrarCuotas);
  const habilitarAjustes = puedeAjustarCuotas ?? puedeGestionarTesoreria;
  const habilitarVincularHermano = puedeVincularHermano ?? puedeGestionarTesoreria;
  const habilitarEditarDescuento = puedeEditarDescuentoFamilia ?? puedeGestionarTesoreria;
  // Deuda = solo lo vencido; lo que todavía no venció se muestra aparte como "próximas".
  const saldoVencido = Number(estadoCuenta?.resumen?.saldoVencido ?? saldoPendiente);
  const saldoProximo = Number(estadoCuenta?.resumen?.saldoProximo ?? 0);
  const puedeDesvincularIntegrante = (h: any) =>
    habilitarVincularHermano &&
    puedeDesvincularIntegrantePorAlcance(h, {
      esGlobal,
      unidadesEnAlcanceIds,
      miembroActualId: miembro?.id,
      familia: familiar
        ? { porcentajeDescuentoHermanos: pctDesc, miembros: integrantesFamilia }
        : null,
    });
  const esFamiliaMultiRamaSoloLectura = Boolean(
    familiar &&
      !esGlobal &&
      !habilitarEditarDescuento &&
      integrantesFamilia.length > 0,
  );

  return (
    <div className="space-y-4">
      {estadoCuentaNoDisponible && (
        <div role="alert" className="s-badge-warn rounded-2xl p-3.5 text-[13px] font-semibold">
          No se pudo consultar el estado de cuenta. Los montos de abajo no son reales: actualizá el
          expediente antes de cobrar o ajustar.
        </div>
      )}
      {/* Resumen Financiero + Botones de Acción Directa */}
      <div className="p-4 sm:p-5 rounded-2xl bg-paper-2 border border-rule flex flex-col @md:flex-row @md:items-center justify-between gap-3.5">
        <div className="flex items-center gap-5 flex-wrap">
          <div>
            <span className="text-xs sm:text-[13px] font-semibold text-ink-muted block">
              Deuda vencida
            </span>
            <span
              className={`text-2xl font-black ${
                saldoVencido > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-ink'
              }`}
            >
              {formatearMoneda(saldoVencido)}
            </span>
            {saldoProximo > 0 && (
              <span className="block text-xs sm:text-[13px] text-ink-muted mt-0.5">
                Próximas: <strong className="s-tabular">{formatearMoneda(saldoProximo)}</strong>
              </span>
            )}
          </div>

          <div className="pl-5 border-l border-rule">
            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-[13px] font-semibold text-teal-600 dark:text-teal-400">
                Saldo a favor
              </span>
              {habilitarAjustes && (
                <button
                  type="button"
                  onClick={() => {
                    setAjustandoSaldo(!ajustandoSaldo);
                    setMontoAjusteSaldo('');
                    setMotivoAjusteSaldo('');
                  }}
                  className="text-xs font-bold text-teal-700 dark:text-teal-300 underline hover:opacity-80 cursor-pointer"
                >
                  {ajustandoSaldo ? 'Cerrar' : 'Ajustar'}
                </button>
              )}
            </div>
            <span className="text-2xl font-black text-teal-600 dark:text-teal-400">
              {formatearMoneda(saldoAFavor)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {habilitarCargoIndividual && (
            <Button
              type="button"
              variant="secondary"
              onClick={onAbrirModalGenerarDeuda}
              leftIcon={<PlusCircle className="w-4 h-4" />}
            >
              + Cargo
            </Button>
          )}

          {puedeCobrarCuotas && (
            <Button
              type="button"
              variant="primary"
              onClick={() => onCobrarCargo(null)}
            >
              <CreditCard className="w-4 h-4" />
              <span>{saldoPendiente > 0 ? 'Cobrar / pagar' : 'Registrar adelanto'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Panel desplegable de Ajuste Manual de Saldo a Favor */}
      {ajustandoSaldo && (
        <form
          onSubmit={onGuardarAjusteSaldo}
          className="p-4 sm:p-5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800/60 space-y-3.5 animate-in fade-in"
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-teal-950 dark:text-teal-100 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-teal-600" />
              Ajustar saldo a favor manualmente
            </span>
            <button
              type="button"
              onClick={() => setAjustandoSaldo(false)}
              className="text-ink-muted hover:text-ink cursor-pointer p-1 s-touch-icon"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 @md:grid-cols-3 gap-2">
            {([
              { k: 'CARGAR', label: '+ Cargar saldo' },
              { k: 'DESCONTAR', label: '- Devolver / descontar' },
              { k: 'FIJAR', label: '= Fijar saldo exacto' },
            ] as const).map((opt) => (
              <button
                key={opt.k}
                type="button"
                onClick={() => setTipoAjusteSaldo(opt.k)}
                className={`min-h-[40px] py-2 px-2.5 rounded-xl text-xs sm:text-[13px] font-bold border transition cursor-pointer ${
                  tipoAjusteSaldo === opt.k
                    ? 'bg-teal-600 text-white border-teal-600'
                    : 'bg-surface text-ink-2 border-rule'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 @md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs sm:text-[13px] font-bold text-teal-900 dark:text-teal-200 mb-1.5">
                {tipoAjusteSaldo === 'FIJAR' ? 'Nuevo Saldo ($)' : 'Monto ($)'} *
              </label>
              <input
                type="number"
                step="0.01"
                min={tipoAjusteSaldo === 'FIJAR' ? 0 : 0.01}
                required
                value={montoAjusteSaldo}
                onChange={(e) => setMontoAjusteSaldo(e.target.value)}
                placeholder="Ej: 5000"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-teal-300 dark:border-teal-700 bg-surface text-sm font-bold text-ink"
              />
            </div>
            <div>
              <label className="block text-xs sm:text-[13px] font-bold text-teal-900 dark:text-teal-200 mb-1.5">
                Motivo / nota (opcional)
              </label>
              <input
                type="text"
                value={motivoAjusteSaldo}
                onChange={(e) => setMotivoAjusteSaldo(e.target.value)}
                placeholder="Ej: Devolución en mano, saldo año anterior..."
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-teal-300 dark:border-teal-700 bg-surface text-sm text-ink"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAjustandoSaldo(false)}
              className="s-btn-ghost min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 py-1.5 rounded-[10px] text-[13px] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={procesandoAccionCuota || montoAjusteSaldo === ''}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[13px] font-bold cursor-pointer disabled:opacity-50"
            >
              {procesandoAccionCuota ? 'Guardando...' : 'Aplicar ajuste'}
            </button>
          </div>
        </form>
      )}

      {/* Grupo Familiar y Descuento Hermanos (bloque compartido con la pestaña Datos) */}
      <BloqueGrupoFamiliar
        familiar={familiar}
        pctDesc={pctDesc}
        integrantesFamilia={integrantesFamilia}
        habilitarVincularHermano={habilitarVincularHermano}
        habilitarEditarDescuento={habilitarEditarDescuento}
        esFamiliaMultiRamaSoloLectura={esFamiliaMultiRamaSoloLectura}
        onEditarFamilia={onAbrirModalEditarFamilia}
        onVincularHermano={onAbrirModalVincularHermano}
        puedeDesvincularIntegrante={puedeDesvincularIntegrante}
        desvinculandoMiembroId={desvinculandoMiembroId}
        onDesvincularRapido={onDesvincularRapido}
      />

      {/* Cuotas activas/anuladas + Historial de pagos (en 2 columnas separadas en escritorio ancho) */}
      <div
        className={
          estadoCuenta?.pagos?.length > 0
            ? 'grid grid-cols-1 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-6 items-start'
            : 'space-y-4'
        }
      >
        <div className="space-y-4 min-w-0">
          {/* Lista de Cuotas / Cargos en Tarjetas Mobile-First */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
              <span className="text-xs uppercase font-extrabold tracking-wider text-ink-muted flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>Cuotas y conceptos activos</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-xs font-extrabold text-ink-2 s-tabular">
                {estadoCuenta?.cargos?.length || 0}
              </span>
            </div>

        {estadoCuenta?.cargos?.length > 0 ? (
          <div className="space-y-2.5">
            {estadoCuenta.cargos.map((c: any) => {
              const pendiente = Math.max(
                0,
                Number(c.montoFinal) - Number(c.montoPagado),
              );
              const desc = Number(c.montoDescuento ?? 0);
              const cfgEstado =
                ESTADO_CARGO_CONFIG[c.estado] || ESTADO_CARGO_CONFIG.PENDIENTE;
              const puedeCobrar =
                puedeCobrarCuotas && c.estado !== 'PAGADO' && c.estado !== 'ANULADO';
              const estaEditandoEste = cargoEditando?.id === c.id;

              return (
                <div
                  key={c.id}
                  className="@container/cuota p-4 rounded-2xl bg-surface border border-rule space-y-3"
                >
                  <div className="flex flex-col @md/cuota:flex-row @md/cuota:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-ink text-[15px]">
                          {c.concepto?.nombre || 'Cuota'}
                        </span>
                        {c.concepto?.mes && (
                          <span className="px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-xs font-bold">
                            {NOMBRES_MESES_CORTOS[c.concepto.mes]}
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${cfgEstado.badgeClass}`}
                        >
                          {cfgEstado.label}
                        </span>
                        {pendiente > 0 && c.concepto?.fechaVencimiento && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                              c.vencido === false
                                ? 'bg-paper-2 text-ink-muted border border-rule'
                                : 's-badge-err'
                            }`}
                          >
                            {c.vencido === false ? 'Vence' : 'Venció'} el{' '}
                            {formatearFecha(c.concepto.fechaVencimiento)}
                          </span>
                        )}
                      </div>

                      <div className="text-[13px] text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Total: <strong>{formatearMoneda(c.montoFinal)}</strong>
                        </span>
                        {desc > 0 && (
                          <span className="text-brand font-semibold">
                            (Base {formatearMoneda(c.montoOriginal)} • Desc. -{formatearMoneda(desc)})
                          </span>
                        )}
                        {Number(c.montoPagado) > 0 && (
                          <span className="text-teal-700 dark:text-teal-300 font-semibold">
                            Abonado: {formatearMoneda(c.montoPagado)}
                          </span>
                        )}
                        {pendiente > 0 && c.estado !== 'ANULADO' && (
                          <span className="text-rose-600 dark:text-rose-400 font-bold">
                            Resta: {formatearMoneda(pendiente)}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Acciones 1-Tap por Cuota */}
                    <div className="flex items-center gap-2 shrink-0">
                      {puedeCobrar && (
                        <Button
                          type="button"
                          variant="tonal"
                          onClick={() => onCobrarCargo(c.id)}
                          size="sm"
                        >
                          <CreditCard className="w-4 h-4" />
                          <span>Cobrar {formatearMoneda(pendiente)}</span>
                        </Button>
                      )}

                      {habilitarAjustes && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              estaEditandoEste
                                ? setCargoEditando(null)
                                : onIniciarEdicionCargo(c)
                            }
                            title="Editar monto o descuento de esta cuota"
                            className="min-h-[42px] px-3 rounded-xl border border-rule text-ink-2 hover:bg-paper-2 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onAnularCargo(c)}
                            title="Anular cuota (si tiene pagos, pasan a Saldo a Favor)"
                            className="min-h-[42px] px-3 rounded-xl border border-rose-200/70 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold text-xs flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Editor en línea de la cuota */}
                  {estaEditandoEste && cargoEditando && (
                    <form
                      onSubmit={onGuardarEdicionCargo}
                      className="pt-3 border-t border-rule grid grid-cols-1 @md/cuota:grid-cols-2 @2xl/cuota:grid-cols-3 gap-3 animate-in fade-in"
                    >
                      {cargoEditando.esIndividual && (
                        <div className="@md/cuota:col-span-2 @2xl/cuota:col-span-3">
                          <label className="block text-xs font-bold text-ink-2 mb-1">
                            Concepto / motivo
                          </label>
                          <input
                            type="text"
                            required
                            value={cargoEditando.nombreConcepto}
                            onChange={(e) =>
                              setCargoEditando({
                                ...cargoEditando,
                                nombreConcepto: e.target.value,
                              })
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-rule bg-paper-2 text-sm"
                          />
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-bold text-ink-2 mb-1">
                          Monto original ($)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={cargoEditando.montoOriginal}
                          onChange={(e) =>
                            setCargoEditando({
                              ...cargoEditando,
                              montoOriginal: e.target.value,
                            })
                          }
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-rule bg-paper-2 text-sm font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-ink-2 mb-1">
                          Descuento ($)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max={cargoEditando.montoOriginal || undefined}
                          value={cargoEditando.montoDescuento}
                          onChange={(e) =>
                            setCargoEditando({
                              ...cargoEditando,
                              montoDescuento: e.target.value,
                            })
                          }
                          className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-rule bg-paper-2 text-sm font-bold text-brand"
                        />
                      </div>
                      <div className="flex items-end justify-end gap-2 @md/cuota:col-span-2 @2xl/cuota:col-span-1">
                        <button
                          type="button"
                          onClick={() => setCargoEditando(null)}
                          className="s-btn-ghost min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 rounded-[10px] text-[13px] cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={procesandoAccionCuota}
                          size="sm"
                        >
                          Guardar
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            compact
            icon={<CreditCard className="w-5 h-5" />}
            title="Sin cuotas activas asignadas"
            description="No hay cargos vigentes para este miembro en el ciclo actual."
            action={
              habilitarCargoIndividual ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onAbrirModalGenerarDeuda}
                  leftIcon={<PlusCircle className="w-4 h-4 text-ink-muted" />}
                >
                  Generar cargo individual
                </Button>
              ) : undefined
            }
          />
        )}
      </div>

      {/* Cuotas Anuladas (Colapsable, permite Reactivar o Eliminar definitivamente) */}
      {estadoCuenta?.cargosAnulados?.length > 0 && (
        <div className="border border-rule rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => setMostrarAnulados(!mostrarAnulados)}
            className="w-full p-3.5 bg-paper-2 flex items-center justify-between text-[13px] font-bold text-ink-2 cursor-pointer"
          >
            <span>
              Cuotas anuladas ({estadoCuenta.cargosAnulados.length})
            </span>
            {mostrarAnulados ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>

          {mostrarAnulados && (
            <div className="p-3.5 space-y-2.5 bg-surface divide-y divide-rule">
              {estadoCuenta.cargosAnulados.map((ca: any) => (
                <div
                  key={ca.id}
                  className="pt-2.5 first:pt-0 flex items-center justify-between gap-2 text-[13px]"
                >
                  <div>
                    <span className="font-bold text-ink-2 line-through">
                      {ca.concepto?.nombre || 'Cuota'}
                    </span>
                    <span className="ml-2 text-ink-muted">
                      ({formatearMoneda(ca.montoFinal)})
                    </span>
                  </div>
                  {habilitarAjustes && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={procesandoAccionCuota}
                        onClick={() =>
                          onReactivarCargo(ca.id, ca.concepto?.nombre || 'Cuota')
                        }
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-brand/10 text-brand border border-brand/30 font-bold text-xs flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reactivar</span>
                      </button>
                      <button
                        type="button"
                        disabled={procesandoAccionCuota}
                        onClick={() =>
                          onEliminarCargoDefinitivo(
                            ca.id,
                            ca.concepto?.nombre || 'Cuota',
                          )
                        }
                        title="Eliminar definitivamente"
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        )}
        </div>

        {/* Historial de Pagos (con Edición y Reversión) */}
        {estadoCuenta?.pagos?.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-rule @3xl:pt-0 @3xl:border-t-0 @3xl:border-l @3xl:pl-6 min-w-0">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
              <span className="text-xs uppercase font-extrabold tracking-wider text-ink-muted flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>Pagos registrados</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-xs font-extrabold text-ink-2 s-tabular">
                {estadoCuenta.pagos.length}
              </span>
            </div>

          <div className="space-y-2">
            {estadoCuenta.pagos.map((p: any) => {
              const editandoEstePago = pagoEditando?.id === p.id;
              const conceptosImputados =
                p.imputaciones
                  ?.map((imp: any) => imp.cargo?.concepto?.nombre)
                  .filter(Boolean)
                  .join(', ') ||
                p.concepto?.trim() ||
                'Adelanto';

              return (
                <div
                  key={p.id}
                  className="@container/pago p-3.5 rounded-xl bg-paper-2 border border-rule space-y-2"
                >
                  <div className="space-y-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="font-extrabold text-brand text-[15px] s-tabular whitespace-nowrap">
                          +{formatearMoneda(p.montoTotal)}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-surface text-ink-2 text-xs font-bold border border-rule whitespace-nowrap">
                          {METODO_PAGO_LABELS[p.metodoPago] || p.metodoPago}
                        </span>
                      </div>
                      <p className="text-[13px] text-ink-2 font-semibold break-words">
                        {conceptosImputados}
                      </p>
                      <p className="text-xs text-ink-muted break-words">
                        {formatearFecha(p.fechaPago)}
                        {p.referenciaComprobante &&
                          ` • Comprobante: ${p.referenciaComprobante}`}
                        {p.observaciones && ` • ${p.observaciones}`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-rule">
                      <button
                        type="button"
                        onClick={() => void descargarReciboPago(p.id)}
                        title="Descargar el recibo en PDF"
                        className="min-h-[34px] px-2.5 py-1 rounded-lg text-ink-2 hover:bg-paper-3 font-bold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>Recibo</span>
                      </button>
                      {(puedeCobrarCuotas || puedeGestionarTesoreria) && (
                        <BotonesEnvioRecibo pagoId={p.id} />
                      )}
                    {habilitarAjustes && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            editandoEstePago
                              ? setPagoEditando(null)
                              : setPagoEditando({
                                  id: p.id,
                                  esAplicacionSaldoAFavor: Boolean(p.esAplicacionSaldoAFavor),
                                  metodoPago: p.metodoPago || 'EFECTIVO',
                                  referenciaComprobante: p.referenciaComprobante || '',
                                  observaciones: p.observaciones || '',
                                })
                          }
                          title={p.esAplicacionSaldoAFavor ? 'Editar observaciones' : 'Editar método o comprobante'}
                          className="p-2 rounded-lg text-ink-muted hover:bg-paper-3 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRevertirPago(p)}
                          title="Revertir / Anular este pago"
                          className="min-h-[34px] px-2.5 py-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-bold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Revertir</span>
                        </button>
                      </>
                    )}
                    </div>
                  </div>

                  {editandoEstePago && pagoEditando && (
                    <form
                      onSubmit={onGuardarEdicionPago}
                      className="pt-2.5 border-t border-rule grid grid-cols-1 @md/pago:grid-cols-2 gap-2.5 animate-in fade-in"
                    >
                      {!pagoEditando.esAplicacionSaldoAFavor && (
                      <>
                      <select
                        value={pagoEditando.metodoPago}
                        onChange={(e) =>
                          setPagoEditando({
                            ...pagoEditando,
                            metodoPago: e.target.value as any,
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rule bg-surface text-[13px] font-semibold"
                      >
                        <option value="EFECTIVO">Efectivo</option>
                        <option value="TRANSFERENCIA">Transferencia</option>
                        <option value="OTRO">Otro</option>
                      </select>
                      <input
                        type="text"
                        value={pagoEditando.referenciaComprobante}
                        onChange={(e) =>
                          setPagoEditando({
                            ...pagoEditando,
                            referenciaComprobante: e.target.value,
                          })
                        }
                        placeholder="N° comprobante"
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rule bg-surface text-[13px]"
                      />
                      </>
                      )}
                      <div className="flex items-center gap-2 @md/pago:col-span-2">
                        <input
                          type="text"
                          value={pagoEditando.observaciones}
                          onChange={(e) =>
                            setPagoEditando({
                              ...pagoEditando,
                              observaciones: e.target.value,
                            })
                          }
                          placeholder="Observaciones"
                          className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl border border-rule bg-surface text-[13px]"
                        />
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={procesandoAccionCuota}
                          size="sm"
                        >
                          OK
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
