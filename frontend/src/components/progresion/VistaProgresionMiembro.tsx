import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Circle,
  Clock,
  Compass,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import {
  actualizarProgresoHito,
  invalidarProgresionQueries,
  obtenerProgresoMiembro,
  type EstadoHitoProgreso,
  type HitoProgresoMiembro,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button } from '../ui';

const VistaCartasExploracion = lazy(() =>
  import('./VistaCartasExploracion').then((m) => ({ default: m.VistaCartasExploracion })),
);

function esRamaScout(ramaNombre: string): boolean {
  return ramaNombre.toLowerCase().includes('scout');
}

export interface VistaProgresionMiembroProps {
  usuarioId: number;
  modoSoloLectura?: boolean;
  esHistorico?: boolean;
}

const ESTADOS_HITO: readonly {
  id: EstadoHitoProgreso;
  label: string;
  claseActiva: string;
}[] = [
  { id: 'PENDIENTE', label: 'Pendiente', claseActiva: 'bg-paper-3 text-ink border-rule-strong' },
  { id: 'EN_PROGRESO', label: 'En progreso', claseActiva: 's-badge-warn border-transparent' },
  { id: 'LOGRADO', label: 'Logrado', claseActiva: 's-badge-ok border-transparent' },
];

function formatearFechaIsoLocal(fechaIso: string | null): string | null {
  if (!fechaIso) return null;
  const partes = fechaIso.slice(0, 10).split('-');
  if (partes.length !== 3) return fechaIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

export const VistaProgresionMiembro: React.FC<VistaProgresionMiembroProps> = ({
  usuarioId,
  modoSoloLectura = false,
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [ramaSeleccionadaId, setRamaSeleccionadaId] = useState<number | null>(null);
  const [subVistaScout, setSubVistaScout] = useState<'cartas' | 'etapas'>('cartas');
  const [guardandoHitoId, setGuardandoHitoId] = useState<number | null>(null);
  const [notaEditandoHitoId, setNotaEditandoHitoId] = useState<number | null>(null);
  const [notaTexto, setNotaTexto] = useState('');
  const [notaFecha, setNotaFecha] = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['progresion-miembro', usuarioId],
    queryFn: () => obtenerProgresoMiembro(usuarioId),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  useEffect(() => {
    setRamaSeleccionadaId(null);
    setSubVistaScout('cartas');
    setNotaEditandoHitoId(null);
  }, [usuarioId]);

  const ramas = data?.ramas ?? [];
  const ramaActiva =
    ramas.find((r) => r.ramaId === ramaSeleccionadaId) ??
    ramas.find((r) => r.esActual) ??
    ramas[0] ??
    null;

  const tieneCartasScout = Boolean(ramaActiva && esRamaScout(ramaActiva.ramaNombre));
  const mostrandoCartasScout = tieneCartasScout && subVistaScout === 'cartas';

  const puedeEditarEfectivo = Boolean(data?.puedeEditar && !modoSoloLectura && !esHistorico);

  const abrirEditorNota = (hito: HitoProgresoMiembro) => {
    setNotaEditandoHitoId(hito.id);
    setNotaTexto(hito.observaciones ?? '');
    setNotaFecha(hito.fechaLogro ?? '');
  };

  const cambiarEstado = async (hito: HitoProgresoMiembro, nuevoEstado: EstadoHitoProgreso) => {
    if (!puedeEditarEfectivo || hito.estado === nuevoEstado) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para registrar avances.', 'advertencia');
      return;
    }

    setGuardandoHitoId(hito.id);
    try {
      await actualizarProgresoHito(usuarioId, hito.id, {
        estado: nuevoEstado,
        ...(nuevoEstado === 'LOGRADO' && hito.fechaLogro ? { fechaLogro: hito.fechaLogro } : {}),
        ...(nuevoEstado !== 'PENDIENTE' && hito.observaciones !== null
          ? { observaciones: hito.observaciones }
          : {}),
      });
      invalidarProgresionQueries(queryClient, usuarioId);
      if (nuevoEstado === 'PENDIENTE' && notaEditandoHitoId === hito.id) {
        setNotaEditandoHitoId(null);
      }
      mostrarToast(
        nuevoEstado === 'LOGRADO'
          ? 'Hito marcado como logrado.'
          : nuevoEstado === 'EN_PROGRESO'
            ? 'Hito marcado en progreso.'
            : 'Hito vuelto a pendiente.',
        'exito',
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el avance.'), 'error');
    } finally {
      setGuardandoHitoId(null);
    }
  };

  const guardarNota = async (hito: HitoProgresoMiembro) => {
    if (!puedeEditarEfectivo || hito.estado === 'PENDIENTE') return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para guardar la observación.', 'advertencia');
      return;
    }

    setGuardandoHitoId(hito.id);
    try {
      await actualizarProgresoHito(usuarioId, hito.id, {
        estado: hito.estado,
        ...(hito.estado === 'LOGRADO' && notaFecha.trim() ? { fechaLogro: notaFecha.trim() } : {}),
        observaciones: notaTexto.trim() || null,
      });
      invalidarProgresionQueries(queryClient, usuarioId);
      setNotaEditandoHitoId(null);
      mostrarToast('Detalle de progresión guardado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar el detalle.'), 'error');
    } finally {
      setGuardandoHitoId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando progresión personal…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudo cargar la progresión personal.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </Button>
      </div>
    );
  }

  if (!ramaActiva) {
    return (
      <div className="s-card rounded-2xl p-7 text-center space-y-2">
        <Compass className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
        <h3 className="text-base font-extrabold text-ink">Sin rama de progresión asignada</h3>
        <p className="text-sm text-ink-muted max-w-md mx-auto">
          Cuando el miembro esté asignado a una sección de rama con etapas configuradas, su recorrido
          aparecerá aquí.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Resumen general + selector de ramas (actual e historial tras pases) */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Award className="w-5 h-5 text-brand shrink-0" />
              <h2 className="text-base sm:text-lg font-extrabold text-ink">
                Progresión · Rama {ramaActiva.ramaNombre}
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  ramaActiva.esActual ? 's-badge-brand' : 'bg-paper-3 text-ink-2 border border-rule'
                }`}
              >
                {ramaActiva.esActual ? 'Rama actual' : 'Historial'}
              </span>
            </div>
            <p className="text-xs sm:text-[13px] text-ink-muted">
              {mostrandoCartasScout
                ? 'Progresión personal por Cartas de Exploración interactivas y etapas de la rama.'
                : puedeEditarEfectivo
                  ? 'Marcá los hitos en progreso o logrados; cada validación queda registrada automáticamente.'
                  : 'Seguimiento de etapas e hitos validados por el equipo de educadores.'}
            </p>
          </div>

          {!mostrandoCartasScout && (
            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right">
                <div className="text-xl font-extrabold text-ink s-tabular leading-tight">
                  {ramaActiva.porcentaje}%
                </div>
                <div className="text-xs text-ink-muted font-semibold s-tabular">
                  {ramaActiva.logrados}/{ramaActiva.totalHitos} logrados
                  {ramaActiva.enProgreso > 0 ? ` · ${ramaActiva.enProgreso} en curso` : ''}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Barra de progreso global de etapas (oculta cuando se ven Cartas de Exploración) */}
        {!mostrandoCartasScout && (
          <div
            className="h-2.5 w-full rounded-full bg-paper-3 overflow-hidden"
            role="progressbar"
            aria-valuenow={ramaActiva.porcentaje}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Avance en rama ${ramaActiva.ramaNombre}`}
          >
            <div
              className="h-full rounded-full bg-brand transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, ramaActiva.porcentaje))}%` }}
            />
          </div>
        )}

        {/* Sub-pestañas exclusivas de Rama Scout: Cartas de Exploración + Etapas e hitos */}
        {tieneCartasScout && (
          <div
            className="inline-flex rounded-xl border border-rule bg-paper-2 p-1 gap-1"
            role="tablist"
            aria-label="Vistas de progresión de Rama Scout"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subVistaScout === 'cartas'}
              onClick={() => setSubVistaScout('cartas')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-extrabold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                subVistaScout === 'cartas'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-ink-2 hover:text-ink hover:bg-paper-3'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Cartas de Exploración</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subVistaScout === 'etapas'}
              onClick={() => setSubVistaScout('etapas')}
              className={`px-3.5 py-1.5 rounded-lg text-xs sm:text-[13px] font-extrabold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                subVistaScout === 'etapas'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-2 hover:text-ink hover:bg-paper-3'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Etapas e hitos</span>
              <span className="opacity-70 s-tabular">
                ({ramaActiva.logrados}/{ramaActiva.totalHitos})
              </span>
            </button>
          </div>
        )}

        {ramas.length > 1 && (
          <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-rule">
            <span className="text-xs font-bold text-ink-muted">Recorrido por rama:</span>
            {ramas.map((r) => {
              const activa = r.ramaId === ramaActiva.ramaId;
              return (
                <button
                  key={r.ramaId}
                  type="button"
                  onClick={() => {
                    setRamaSeleccionadaId(r.ramaId);
                    setNotaEditandoHitoId(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                    activa
                      ? 'bg-brand text-brand-contrast border-brand'
                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                  }`}
                >
                  {r.ramaNombre}
                  {r.esActual ? ' (Actual)' : ''} · {r.porcentaje}%
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Contenido según sub-vista activa */}
      {mostrandoCartasScout ? (
        <Suspense
          fallback={
            <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
              <Loader2 className="w-6 h-6 animate-spin text-brand" />
              <span className="text-sm font-bold">Cargando Cartas de Exploración…</span>
            </div>
          }
        >
          <VistaCartasExploracion usuarioId={usuarioId} esHistorico={esHistorico} />
        </Suspense>
      ) : ramaActiva.etapas.length === 0 ? (
        <div className="s-panel rounded-2xl p-6 text-center space-y-1.5">
          <p className="text-sm font-bold text-ink">
            Todavía no hay etapas configuradas para la rama {ramaActiva.ramaNombre}.
          </p>
          <p className="text-xs text-ink-muted">
            Los educadores pueden definir etapas e hitos desde Organización → Progresión.
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {ramaActiva.etapas.map((etapa) => (
            <section key={etapa.id} className="s-card rounded-2xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-rule">
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-paper-3 text-xs font-extrabold text-ink-2 shrink-0">
                      {etapa.orden}
                    </span>
                    <h3 className="text-[15px] font-extrabold text-ink">{etapa.nombre}</h3>
                    {etapa.totalHitos > 0 && etapa.logrados === etapa.totalHitos && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-ok">
                        Completa
                      </span>
                    )}
                  </div>
                  {etapa.descripcion && (
                    <p className="text-xs text-ink-muted leading-relaxed">{etapa.descripcion}</p>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="w-24 h-2 rounded-full bg-paper-3 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-brand transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, etapa.porcentaje))}%` }}
                    />
                  </div>
                  <span className="text-xs font-extrabold text-ink-2 s-tabular whitespace-nowrap">
                    {etapa.logrados}/{etapa.totalHitos}
                  </span>
                </div>
              </div>

              {etapa.hitos.length === 0 ? (
                <p className="text-xs text-ink-muted italic">
                  Sin hitos cargados en esta etapa todavía.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {etapa.hitos.map((hito) => {
                    const estaGuardando = guardandoHitoId === hito.id;
                    const editandoNota = notaEditandoHitoId === hito.id;
                    const fechaFmt = formatearFechaIsoLocal(hito.fechaLogro);

                    return (
                      <li
                        key={hito.id}
                        className="s-panel rounded-xl p-3 sm:p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-col md:flex-row md:items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-0.5 shrink-0">
                              {hito.estado === 'LOGRADO' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              ) : hito.estado === 'EN_PROGRESO' ? (
                                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                              ) : (
                                <Circle className="w-4 h-4 text-ink-muted opacity-60" />
                              )}
                            </span>
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className={`text-sm font-bold ${
                                    hito.estado === 'LOGRADO' ? 'text-ink' : 'text-ink'
                                  }`}
                                >
                                  {hito.titulo}
                                </span>
                                {hito.areaCrecimiento && (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-info">
                                    {hito.areaCrecimiento}
                                  </span>
                                )}
                              </div>
                              {hito.descripcion && (
                                <p className="text-xs text-ink-muted leading-relaxed">
                                  {hito.descripcion}
                                </p>
                              )}
                              {(fechaFmt || hito.validadoPor) && hito.estado !== 'PENDIENTE' && (
                                <div className="text-[11px] text-ink-muted flex items-center gap-2 flex-wrap">
                                  {fechaFmt && <span>Logrado el {fechaFmt}</span>}
                                  {hito.validadoPor && (
                                    <span>
                                      · Registrado por {hito.validadoPor.nombre}{' '}
                                      {hito.validadoPor.apellido}
                                    </span>
                                  )}
                                </div>
                              )}
                              {hito.observaciones && !editandoNota && (
                                <p className="text-xs text-ink-2 bg-surface/70 border border-rule rounded-lg px-2.5 py-1.5">
                                  {hito.observaciones}
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Estado: controles de edición (educadores) o badge (solo lectura) */}
                          <div className="flex items-center gap-1.5 flex-wrap shrink-0 md:justify-end">
                            {puedeEditarEfectivo ? (
                              <>
                                <div
                                  className="inline-flex rounded-xl border border-rule bg-surface p-0.5 gap-0.5"
                                  role="group"
                                  aria-label={`Estado del hito ${hito.titulo}`}
                                >
                                  {ESTADOS_HITO.map((opt) => {
                                    const seleccionado = hito.estado === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        disabled={estaGuardando}
                                        onClick={() => void cambiarEstado(hito, opt.id)}
                                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                          seleccionado
                                            ? opt.claseActiva
                                            : 'border-transparent text-ink-muted hover:text-ink hover:bg-paper-2'
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    );
                                  })}
                                </div>
                                {hito.estado !== 'PENDIENTE' && (
                                  <button
                                    type="button"
                                    disabled={estaGuardando}
                                    onClick={() =>
                                      editandoNota
                                        ? setNotaEditandoHitoId(null)
                                        : abrirEditorNota(hito)
                                    }
                                    title="Editar fecha u observación"
                                    aria-label="Editar fecha u observación"
                                    className="s-btn-sec min-h-[30px] px-2 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">Nota</span>
                                  </button>
                                )}
                                {estaGuardando && (
                                  <Loader2 className="w-4 h-4 animate-spin text-brand" />
                                )}
                              </>
                            ) : (
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                                  hito.estado === 'LOGRADO'
                                    ? 's-badge-ok'
                                    : hito.estado === 'EN_PROGRESO'
                                      ? 's-badge-warn'
                                      : 'bg-paper-3 text-ink-muted border border-rule'
                                }`}
                              >
                                {hito.estado === 'LOGRADO'
                                  ? 'Logrado'
                                  : hito.estado === 'EN_PROGRESO'
                                    ? 'En progreso'
                                    : 'Pendiente'}
                              </span>
                            )}
                          </div>
                        </div>

                        {editandoNota && puedeEditarEfectivo && (
                          <div className="pt-2.5 border-t border-rule grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 items-end">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              {hito.estado === 'LOGRADO' && (
                                <label className="space-y-1 text-xs font-bold text-ink-2">
                                  <span>Fecha de logro</span>
                                  <input
                                    type="date"
                                    value={notaFecha}
                                    onChange={(e) => setNotaFecha(e.target.value)}
                                    className="s-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                                  />
                                </label>
                              )}
                              <label
                                className={`space-y-1 text-xs font-bold text-ink-2 ${
                                  hito.estado === 'LOGRADO' ? 'sm:col-span-2' : 'sm:col-span-3'
                                }`}
                              >
                                <span>Observación del educador (opcional)</span>
                                <input
                                  type="text"
                                  maxLength={500}
                                  value={notaTexto}
                                  onChange={(e) => setNotaTexto(e.target.value)}
                                  placeholder="Ej.: Presentado en fogón de campamento"
                                  className="s-input w-full px-2.5 py-1.5 rounded-lg text-xs"
                                />
                              </label>
                            </div>
                            <div className="flex items-center gap-1.5 justify-end">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => setNotaEditandoHitoId(null)}
                              >
                                <X className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                loading={estaGuardando}
                                onClick={() => void guardarNota(hito)}
                              >
                                <Save className="w-3.5 h-3.5" />
                                Guardar
                              </Button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
