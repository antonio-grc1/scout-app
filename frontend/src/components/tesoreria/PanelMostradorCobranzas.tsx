import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  CreditCard,
  FileDown,
  Loader2,
  Lock,
  Pencil,
  Receipt,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AsignacionUsuario } from '../../store/authStore';
import {
  construirItemsMostrador,
  type FiltroMostrador,
  type RespuestaMostrador,
} from '../../lib/mostradorCobranzas';
import {
  METODO_PAGO_LABELS,
  contarProtagonistasActivosFamilia,
  esAdultoResponsableEnFamilia,
  formatearMoneda,
  obtenerRolPrincipal,
} from '../../lib/formatters';
import {
  puedeEditarFamiliaPorAlcance,
  tienePermisoSobreMiembro,
} from '../../lib/permisos';
import { descargarReciboPago } from '../../lib/reciboPago';
import { BotonesEnvioRecibo } from '../BotonesEnvioRecibo';
import { Button } from '../ui';

const LIMITE_INICIAL = 40;

const ChipsConceptos: React.FC<{
  conceptos: string[];
  max: number;
  proximo?: boolean;
}> = ({ conceptos, max, proximo = false }) => {
  if (conceptos.length === 0) return null;
  const visibles = conceptos.slice(0, max);
  const restantes = conceptos.length - visibles.length;
  return (
    <span className="flex flex-wrap gap-1 pt-1">
      {visibles.map((nombre) => (
        <span
          key={nombre}
          className={`px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
            proximo
              ? 'bg-paper-2/70 border-rule text-ink-muted'
              : 'bg-paper-2 border-rule text-ink-2'
          }`}
        >
          {nombre}
        </span>
      ))}
      {restantes > 0 && (
        <span
          title={conceptos.join(', ')}
          className="px-2 py-0.5 rounded-lg bg-paper-2 text-[11px] font-semibold text-ink-muted"
        >
          +{restantes} más
        </span>
      )}
    </span>
  );
};

function formatearHoraAR(fechaIso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(fechaIso));
  } catch {
    return '';
  }
}

interface PanelMostradorCobranzasProps {
  mostrador: RespuestaMostrador | undefined;
  cargandoMostrador: boolean;
  errorMostrador: boolean;
  familias: any[];
  activeUnitId: 'ALL' | number;
  esHistorico: boolean;
  busqueda: string;
  onBusquedaChange: (val: string) => void;
  onBusquedaBlur?: () => void;
  busquedaInputRef: React.RefObject<HTMLInputElement | null>;
  puedeCobrar: boolean;
  puedeVerMontos?: boolean;
  puedeEditarDescuentoFamilia: boolean;
  esGlobalCobranzas: boolean;
  esGlobalFamilias: boolean;
  puedeVerMiembros: boolean;
  asignaciones: AsignacionUsuario[];
  unidadesAsignadasIds: number[];
  esUnidad: boolean;
  onCobrarMiembro: (miembro: { id: number; nombre: string; apellido: string; dni: string }) => void;
  onCobrarFamilia: (fam: { nombreFamilia?: string; miembros?: any[] }) => void;
  onAbrirFichaCuotas: (miembroId: number) => void;
  onEditarFamilia: (fam: any) => void;
  onVerComprobantesDe: (criterioBusqueda: string) => void;
}

export const PanelMostradorCobranzas: React.FC<PanelMostradorCobranzasProps> = ({
  mostrador,
  cargandoMostrador,
  errorMostrador,
  familias,
  activeUnitId,
  esHistorico,
  busqueda,
  onBusquedaChange,
  onBusquedaBlur,
  busquedaInputRef,
  puedeCobrar,
  puedeVerMontos = true,
  puedeEditarDescuentoFamilia,
  esGlobalCobranzas,
  esGlobalFamilias,
  puedeVerMiembros,
  asignaciones,
  unidadesAsignadasIds,
  esUnidad,
  onCobrarMiembro,
  onCobrarFamilia,
  onAbrirFichaCuotas,
  onEditarFamilia,
  onVerComprobantesDe,
}) => {
  const [filtro, setFiltro] = useState<FiltroMostrador>('TODOS');
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const [pagosHoyAbierto, setPagosHoyAbierto] = useState(false);
  const [descargandoReciboId, setDescargandoReciboId] = useState<number | null>(null);

  const miembrosMostrador = useMemo(
    () => (Array.isArray(mostrador?.miembros) ? mostrador.miembros : []),
    [mostrador?.miembros],
  );
  const resumenDia = mostrador?.resumenDia;

  const { items, conteos } = useMemo(
    () =>
      construirItemsMostrador({
        familias,
        miembrosMostrador,
        busqueda,
        filtro,
        activeUnitId,
      }),
    [familias, miembrosMostrador, busqueda, filtro, activeUnitId],
  );

  // Si un filtro queda en 0 porque se aprobaron comprobantes (o no ve montos), no dejar la vista vacía sin razón.
  const filtroEfectivo: FiltroMostrador =
    !puedeVerMontos && (filtro === 'CON_DEUDA' || filtro === 'CON_COMPROBANTE')
      ? 'TODOS'
      : filtro === 'CON_COMPROBANTE' && conteos.conComprobante === 0
        ? 'TODOS'
        : filtro;

  const itemsEfectivos = useMemo(() => {
    if (filtroEfectivo === filtro) return items;
    return construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda,
      filtro: filtroEfectivo,
      activeUnitId,
    }).items;
  }, [filtroEfectivo, filtro, items, familias, miembrosMostrador, busqueda, activeUnitId]);

  const hayBusqueda = busqueda.trim().length > 0;
  const itemsVisibles =
    hayBusqueda || mostrarTodos ? itemsEfectivos : itemsEfectivos.slice(0, LIMITE_INICIAL);
  const faltanMostrar = !hayBusqueda && !mostrarTodos ? Math.max(0, itemsEfectivos.length - LIMITE_INICIAL) : 0;

  const handleDescargarRecibo = async (pagoId: number) => {
    setDescargandoReciboId(pagoId);
    try {
      await descargarReciboPago(pagoId);
    } finally {
      setDescargandoReciboId(null);
    }
  };

  const handleKeyDownBusqueda = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !puedeCobrar || itemsEfectivos.length !== 1) return;
    const unico = itemsEfectivos[0];
    if (unico.tipo === 'INDIVIDUAL') {
      if (tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], unico.miembro)) {
        e.preventDefault();
        onCobrarMiembro(unico.miembro);
      }
      return;
    }
    const cobrables = (unico.familia.miembros || []).filter(
      (m: any) =>
        m &&
        m.activo !== false &&
        tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m),
    );
    if (cobrables.length > 1) {
      e.preventDefault();
      onCobrarFamilia(unico.familia);
    } else if (cobrables.length === 1) {
      e.preventDefault();
      onCobrarMiembro(cobrables[0]);
    }
  };

  return (
    <div className="space-y-4">
      {/* Resumen compacto de lo cobrado hoy */}
      {puedeVerMontos && !esHistorico && resumenDia && (
        <section className="s-card rounded-2xl p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 min-w-0">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-brand/10 text-brand shrink-0">
                  <Wallet className="w-4 h-4" />
                </span>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block leading-tight">
                    Cobrado hoy
                  </span>
                  <span className="text-lg font-black text-ink s-tabular leading-tight">
                    {formatearMoneda(resumenDia.totalCobrado)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-[13px] text-ink-muted">
                <span>
                  Efectivo:{' '}
                  <strong className="text-ink s-tabular">
                    {formatearMoneda(resumenDia.totalEfectivo)}
                  </strong>
                </span>
                <span>
                  Transferencia:{' '}
                  <strong className="text-ink s-tabular">
                    {formatearMoneda(resumenDia.totalTransferencia)}
                  </strong>
                </span>
                {resumenDia.totalOtro > 0 && (
                  <span>
                    Otros:{' '}
                    <strong className="text-ink s-tabular">
                      {formatearMoneda(resumenDia.totalOtro)}
                    </strong>
                  </span>
                )}
                {resumenDia.totalSaldoAFavorAplicado > 0 && (
                  <span className="text-teal-700 dark:text-teal-300 font-semibold">
                    Saldo a favor aplicado:{' '}
                    <strong className="s-tabular">
                      {formatearMoneda(resumenDia.totalSaldoAFavorAplicado)}
                    </strong>
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPagosHoyAbierto((v) => !v)}
              aria-expanded={pagosHoyAbierto}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-paper-2 hover:bg-paper-3 border border-rule text-xs font-bold text-ink inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <span>Cobros de hoy ({resumenDia.pagos.length})</span>
              {pagosHoyAbierto ? (
                <ChevronUp className="w-4 h-4 text-ink-muted" />
              ) : (
                <ChevronDown className="w-4 h-4 text-ink-muted" />
              )}
            </button>
          </div>

          {pagosHoyAbierto && (
            <div className="pt-3 border-t border-rule">
              {resumenDia.pagos.length === 0 ? (
                <p className="text-[13px] text-ink-muted text-center py-3">
                  Todavía no se registraron cobros hoy.
                </p>
              ) : (
                <div className="divide-y divide-rule max-h-80 overflow-y-auto">
                  {resumenDia.pagos.map((p) => (
                    <div
                      key={p.id}
                      className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-ink-muted s-tabular">
                            {formatearHoraAR(p.fechaPago)}
                          </span>
                          <span className="font-bold text-ink truncate">
                            {p.usuario
                              ? `${p.usuario.apellido}, ${p.usuario.nombre}`
                              : 'Sin titular'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              p.esAplicacionSaldoAFavor
                                ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60'
                                : 'bg-paper-2 text-ink-2 border border-rule'
                            }`}
                          >
                            {p.esAplicacionSaldoAFavor
                              ? 'Saldo a favor'
                              : METODO_PAGO_LABELS[p.metodoPago] || p.metodoPago}
                          </span>
                        </div>
                        {p.conceptos.length > 0 && (
                          <p className="text-xs text-ink-muted truncate">
                            {p.conceptos.join(', ')}
                            {p.integrantes.length > 1 ? ` · ${p.integrantes.join(', ')}` : ''}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 flex-wrap">
                        <span className="font-black text-ink s-tabular">
                          {formatearMoneda(p.montoTotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDescargarRecibo(p.id)}
                          disabled={descargandoReciboId === p.id}
                          title="Descargar recibo PDF"
                          className="min-h-[34px] px-2.5 py-1 rounded-lg text-ink-2 hover:bg-paper-3 font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {descargandoReciboId === p.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <FileDown className="w-3.5 h-3.5" />
                          )}
                          <span>PDF</span>
                        </button>
                        <BotonesEnvioRecibo pagoId={p.id} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Buscador de mostrador y filtros rápidos */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={busquedaInputRef}
            type="text"
            value={busqueda}
            onChange={(e) => onBusquedaChange(e.target.value)}
            onBlur={onBusquedaBlur}
            onKeyDown={handleKeyDownBusqueda}
            aria-label="Buscar por apellido, nombre, DNI o familia"
            placeholder="Buscar por apellido, nombre, DNI o familia…"
            className="w-full min-h-[48px] pl-10 pr-24 py-2.5 rounded-xl border border-rule bg-paper-2 text-base sm:text-[15px] text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none transition-colors"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {puedeCobrar && hayBusqueda && itemsEfectivos.length === 1 && (
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-lg bg-brand/10 text-brand text-[11px] font-bold">
                Enter para cobrar
              </span>
            )}
            {busqueda && (
              <button
                type="button"
                onClick={() => {
                  onBusquedaChange('');
                  busquedaInputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda"
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'TODOS', label: `Todos (${conteos.todos})` },
              ...(puedeVerMontos ? [{ id: 'CON_DEUDA', label: `Con deuda (${conteos.conDeuda})` }] : []),
              { id: 'SOLO_FAMILIAS', label: `Familias (${conteos.soloFamilias})` },
            ] as ReadonlyArray<{ id: FiltroMostrador; label: string }>
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              aria-pressed={filtroEfectivo === pill.id}
              onClick={() => setFiltro(pill.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold border transition cursor-pointer ${
                filtroEfectivo === pill.id
                  ? 'bg-brand text-brand-contrast border-brand'
                  : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
              }`}
            >
              {pill.label}
            </button>
          ))}

          {puedeVerMontos && conteos.conComprobante > 0 && (
            <button
              type="button"
              aria-pressed={filtroEfectivo === 'CON_COMPROBANTE'}
              onClick={() => setFiltro('CON_COMPROBANTE')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold border inline-flex items-center gap-1.5 transition cursor-pointer ${
                filtroEfectivo === 'CON_COMPROBANTE'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/60 hover:border-amber-400'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Comprobantes pend. ({conteos.conComprobante})</span>
            </button>
          )}
        </div>

        {puedeVerMontos && errorMostrador && (
          <div className="s-badge-warn rounded-xl p-3 text-xs sm:text-[13px] font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>No se pudieron cargar los saldos actualizados. Igual podés abrir cada ficha para cobrar.</span>
          </div>
        )}
      </section>

      {/* Grilla unificada de Familias e Integrantes */}
      <div className="grid grid-cols-1 @3xl/main:grid-cols-2 @6xl/main:grid-cols-3 @[100rem]/main:grid-cols-4 gap-3 sm:gap-4">
        {cargandoMostrador && itemsEfectivos.length === 0 &&
          Array.from({ length: 6 }).map((_, i) => (
            <div
              key={`skel-most-${i}`}
              className="s-card rounded-2xl p-4 animate-pulse space-y-3"
            >
              <div className="h-5 w-40 rounded bg-paper-3" />
              <div className="h-3.5 w-28 rounded bg-paper-2" />
              <div className="h-12 w-full rounded-xl bg-paper-2" />
            </div>
          ))}

        {itemsVisibles.map((item) => {
          if (item.tipo === 'FAMILIA') {
            const fam = item.familia;
            const pct = Number(fam.porcentajeDescuentoHermanos ?? 0);
            const miembros: any[] = Array.isArray(fam.miembros) ? fam.miembros : [];
            const protagonistasActivos =
              typeof fam.protagonistasActivos === 'number'
                ? fam.protagonistasActivos
                : contarProtagonistasActivosFamilia(miembros);
            const descuentoActivo = pct > 0 && protagonistasActivos >= 2;
            const editablePorAlcance = puedeEditarFamiliaPorAlcance(fam, {
              esGlobal: esGlobalFamilias,
              unidadesEnAlcanceIds: unidadesAsignadasIds,
            });
            const puedeEditarFamilia = puedeEditarDescuentoFamilia && editablePorAlcance;
            const cobrablesFamilia = miembros.filter(
              (m: any) =>
                m?.activo !== false &&
                tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m),
            );
            const criterioComprobante =
              item.hermanos.find((h) => (h.resumen?.comprobantesPendientes ?? 0) > 0)?.miembro
                ?.apellido || fam.nombreFamilia;

            return (
              <article
                key={item.clave}
                className="s-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Users className="w-4 h-4 text-brand shrink-0" />
                        <h3 className="font-extrabold text-ink text-base truncate">
                          {item.etiqueta}
                        </h3>
                      </div>
                      <span className="text-xs text-ink-muted">
                        {miembros.length} {miembros.length === 1 ? 'integrante' : 'integrantes'}
                        {pct > 0
                          ? descuentoActivo
                            ? ` · ${pct}% desc.`
                            : ` · ${pct}% config. (req. 2+ prot.)`
                          : ''}
                      </span>
                    </div>

                    {puedeEditarFamilia && (
                      <button
                        type="button"
                        onClick={() => onEditarFamilia(fam)}
                        aria-label={`Editar grupo ${item.etiqueta}`}
                        title="Editar grupo / descuento"
                        className="min-h-[34px] min-w-[34px] rounded-lg bg-paper-2 hover:bg-paper-3 text-ink-muted hover:text-ink inline-flex items-center justify-center border border-rule cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Badges financieros consolidados */}
                  {puedeVerMontos && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.deudaVencida > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold s-badge-err s-tabular">
                        Debe {formatearMoneda(item.deudaVencida)}
                      </span>
                    ) : item.cuotasProximas > 0 ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-info s-tabular">
                        Próximas {formatearMoneda(item.cuotasProximas)}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-ok">
                        Al día
                      </span>
                    )}

                    {item.deudaVencida > 0 && item.cuotasProximas > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-paper-2 text-ink-muted border border-rule s-tabular">
                        + {formatearMoneda(item.cuotasProximas)} próx.
                      </span>
                    )}

                    {item.saldoAFavor > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60 s-tabular">
                        A favor {formatearMoneda(item.saldoAFavor)}
                      </span>
                    )}

                    {item.comprobantesPendientes > 0 && (
                      <button
                        type="button"
                        onClick={() => onVerComprobantesDe(String(criterioComprobante || ''))}
                        className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        <Receipt className="w-3 h-3" />
                        <span>
                          {item.comprobantesPendientes}{' '}
                          {item.comprobantesPendientes === 1
                            ? 'comprobante pend.'
                            : 'comprobantes pend.'}
                        </span>
                      </button>
                    )}
                  </div>
                  )}

                  {/* Lista de hermanos */}
                  <div className="space-y-1.5">
                    {item.hermanos.map(({ miembro: m, resumen }) => {
                      const asig = obtenerRolPrincipal(m);
                      const uId = asig?.unidadId ?? asig?.unidad?.id ?? null;
                      const uNombre = resumen?.unidadNombre || asig?.unidad?.nombre || 'Sin rama';
                      const enAlcanceUnidad =
                        esGlobalCobranzas ||
                        (typeof uId === 'number' && unidadesAsignadasIds.includes(uId));

                      return (
                        <div
                          key={m.id}
                          className="p-2.5 rounded-xl bg-paper-2 border border-rule/80 flex items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              puedeVerMiembros
                                ? onAbrirFichaCuotas(m.id)
                                : puedeCobrar && enAlcanceUnidad && onCobrarMiembro(m)
                            }
                            className="min-w-0 text-left flex-1 cursor-pointer group"
                            title="Ver cuenta corriente en ficha"
                          >
                            <span className="text-[13px] font-bold text-ink group-hover:text-brand group-hover:underline inline-flex items-center gap-1.5 max-w-full">
                              <span className="truncate">
                                {m.nombre} {m.apellido}
                              </span>
                              {esAdultoResponsableEnFamilia(m) && (
                                <span className="px-1.5 py-0.5 rounded bg-paper-3 text-[11px] font-bold text-ink-2 shrink-0 no-underline">
                                  Adulto
                                </span>
                              )}
                            </span>
                            <span className="text-xs text-ink-muted flex flex-wrap items-center gap-x-1.5">
                              <span className="truncate">{uNombre}</span>
                              {puedeVerMontos && resumen && resumen.deudaVencida > 0 && (
                                <span className="font-bold text-rose-600 dark:text-rose-400 s-tabular">
                                  · Debe {formatearMoneda(resumen.deudaVencida)}
                                </span>
                              )}
                              {puedeVerMontos && resumen && resumen.deudaVencida === 0 && (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  · Al día
                                </span>
                              )}
                              {puedeVerMontos && resumen && resumen.saldoAFavor > 0 && (
                                <span className="font-semibold text-teal-700 dark:text-teal-300 s-tabular">
                                  · A favor {formatearMoneda(resumen.saldoAFavor)}
                                </span>
                              )}
                            </span>
                            {puedeVerMontos && resumen && (resumen.conceptosVencidos?.length ?? 0) > 0 && (
                              <ChipsConceptos conceptos={resumen.conceptosVencidos!} max={3} />
                            )}
                            {puedeVerMontos &&
                              resumen &&
                              (resumen.conceptosVencidos?.length ?? 0) === 0 &&
                              (resumen.conceptosProximos?.length ?? 0) > 0 && (
                                <ChipsConceptos
                                  conceptos={resumen.conceptosProximos!}
                                  max={2}
                                  proximo
                                />
                              )}
                          </button>

                          {puedeCobrar &&
                            (enAlcanceUnidad ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => onCobrarMiembro(m)}
                                className="shrink-0"
                              >
                                <CreditCard className="w-4 h-4" />
                                <span>Cobrar</span>
                              </Button>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-paper-3 text-ink-muted text-xs font-semibold shrink-0"
                                title="Este integrante pertenece a otra sección"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>Otra rama</span>
                              </span>
                            ))}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-rule space-y-2">
                  {puedeCobrar && cobrablesFamilia.length > 1 && (
                    <Button
                      type="button"
                      variant="tonal"
                      size="sm"
                      className="w-full"
                      onClick={() => onCobrarFamilia(fam)}
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>Cobrar a toda la familia</span>
                    </Button>
                  )}
                  {!puedeEditarFamilia && puedeEditarDescuentoFamilia && esUnidad && (
                    <div className="p-2.5 rounded-xl bg-paper-2 border border-rule text-xs text-ink-muted flex items-start gap-2">
                      <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <span>
                        Hay hermanos en otras secciones: solo podés cobrar a quienes están en tu alcance.
                      </span>
                    </div>
                  )}
                </div>
              </article>
            );
          }

          // Integrante individual (hijo único / sin grupo multi-hermano visible)
          const m = item.miembro;
          const puedeCobrarEste =
            puedeCobrar &&
            tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m);

          return (
            <article
              key={item.clave}
              className="s-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      puedeVerMiembros
                        ? onAbrirFichaCuotas(m.id)
                        : puedeCobrarEste && onCobrarMiembro(m)
                    }
                    className="min-w-0 text-left cursor-pointer group"
                    title="Ver cuenta corriente en ficha"
                  >
                    <h3 className="font-extrabold text-ink text-base group-hover:text-brand group-hover:underline truncate">
                      {m.apellido}, {m.nombre}
                    </h3>
                    <span className="text-xs text-ink-muted block truncate">
                      DNI {m.dni} • {m.unidadNombre}
                    </span>
                  </button>
                </div>

                {puedeVerMontos && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.deudaVencida > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold s-badge-err s-tabular">
                      Debe {formatearMoneda(item.deudaVencida)}
                    </span>
                  ) : item.cuotasProximas > 0 ? (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-info s-tabular">
                      Próximas {formatearMoneda(item.cuotasProximas)}
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-ok">
                      Al día
                    </span>
                  )}

                  {item.deudaVencida > 0 && item.cuotasProximas > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-paper-2 text-ink-muted border border-rule s-tabular">
                      + {formatearMoneda(item.cuotasProximas)} próx.
                    </span>
                  )}

                  {item.saldoAFavor > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60 s-tabular">
                      A favor {formatearMoneda(item.saldoAFavor)}
                    </span>
                  )}

                  {item.comprobantesPendientes > 0 && (
                    <button
                      type="button"
                      onClick={() => onVerComprobantesDe(m.apellido)}
                      className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Receipt className="w-3 h-3" />
                      <span>
                        {item.comprobantesPendientes}{' '}
                        {item.comprobantesPendientes === 1
                          ? 'comprobante pend.'
                          : 'comprobantes pend.'}
                      </span>
                    </button>
                  )}
                </div>
                )}

                {puedeVerMontos && item.conceptosVencidos.length > 0 && (
                  <ChipsConceptos conceptos={item.conceptosVencidos} max={4} />
                )}
                {puedeVerMontos &&
                  item.conceptosVencidos.length === 0 &&
                  item.conceptosProximos.length > 0 && (
                    <ChipsConceptos conceptos={item.conceptosProximos} max={3} proximo />
                  )}
              </div>

              {puedeCobrarEste && (
                <div className="pt-2.5 border-t border-rule">
                  <Button
                    type="button"
                    variant="tonal"
                    size="sm"
                    className="w-full"
                    onClick={() => onCobrarMiembro(m)}
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>Cobrar</span>
                  </Button>
                </div>
              )}
            </article>
          );
        })}

        {itemsEfectivos.length === 0 && !cargandoMostrador && (
          <div className="col-span-full s-card rounded-2xl p-10 text-center text-sm text-ink-muted">
            {hayBusqueda
              ? `No encontramos familias ni integrantes que coincidan con “${busqueda.trim()}”.`
              : filtroEfectivo === 'CON_DEUDA'
                ? 'No hay familias ni integrantes con deuda vencida.'
                : filtroEfectivo === 'SOLO_FAMILIAS'
                  ? 'No hay grupos familiares registrados aún.'
                  : 'No hay integrantes para mostrar.'}
          </div>
        )}
      </div>

      {faltanMostrar > 0 && (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setMostrarTodos(true)}
          >
            Mostrar todos ({itemsEfectivos.length})
          </Button>
        </div>
      )}
    </div>
  );
};
