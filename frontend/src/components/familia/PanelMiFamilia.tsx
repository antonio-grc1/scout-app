import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Calendar,
  CalendarOff,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  FileText,
  Loader2,
  Tent,
  UploadCloud,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ESTADO_FICHA_CONFIG,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { responderCampamento } from '../../services/campamentos.service';
import type { ResumenMiFamilia } from '../../services/familia.service';
import { useToastStore } from '../../store/toastStore';
import { useOfflineStore } from '../../store/offlineStore';
import { AvatarMiembro, Button } from '../ui';
import { ModalAvisarInasistencia } from '../asistencia/ModalAvisarInasistencia';

interface PanelMiFamiliaProps {
  resumen: ResumenMiFamilia;
  esHistorico: boolean;
  onPagarVencidos?: (cargosIds: number[]) => void;
  onActualizado?: () => void;
  compacto?: boolean;
}

const ESTADO_INSCRIPCION_BADGE: Record<
  'PENDIENTE' | 'CONFIRMADO' | 'NO_ASISTE' | 'CANCELADO',
  { label: string; cls: string }
> = {
  PENDIENTE: { label: 'Sin confirmar', cls: 's-badge-warn' },
  CONFIRMADO: { label: 'Confirmado', cls: 's-badge-ok' },
  NO_ASISTE: { label: 'No asiste', cls: 'bg-paper-3 text-ink-muted border-rule' },
  CANCELADO: { label: 'Baja', cls: 's-badge-err' },
};

export const PanelMiFamilia: React.FC<PanelMiFamiliaProps> = ({
  resumen,
  esHistorico,
  onPagarVencidos,
  onActualizado,
  compacto = false,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const [respondiendoKey, setRespondiendoKey] = useState<string | null>(null);
  const [avisoFaltaTarget, setAvisoFaltaTarget] = useState<{ id: number; nombre: string } | null>(null);

  const { grupoFamiliar, totales, integrantes, avisosRecientes, actorEsAdulto } = resumen;

  const handleResponder = async (
    campamentoId: number,
    usuarioId: number,
    accion: 'CONFIRMAR' | 'NO_ASISTE',
    nombreHijo: string,
    tituloCamp: string,
  ) => {
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para confirmar asistencia.', 'advertencia');
      return;
    }
    const key = `${campamentoId}-${usuarioId}`;
    setRespondiendoKey(key);
    try {
      await responderCampamento(campamentoId, accion, undefined, usuarioId);
      mostrarToast(
        accion === 'CONFIRMAR'
          ? `Asistencia confirmada para ${nombreHijo} en "${tituloCamp}".`
          : `Se registró que ${nombreHijo} no asiste a "${tituloCamp}".`,
        'exito',
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['mi-familia-resumen'] }),
        queryClient.invalidateQueries({ queryKey: ['campamentos-mios'] }),
        queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] }),
      ]);
      onActualizado?.();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la confirmación.'), 'error');
    } finally {
      setRespondiendoKey(null);
    }
  };

  return (
    <section className="s-card rounded-2xl p-5 sm:p-6 space-y-5 min-w-0">
      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-rule pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-extrabold text-ink truncate">
              {grupoFamiliar.nombreFamilia}
            </h2>
            {grupoFamiliar.aplicaDescuentoHermanos && grupoFamiliar.porcentajeDescuentoHermanos > 0 && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand">
                -{grupoFamiliar.porcentajeDescuentoHermanos}% desc. hermanos
              </span>
            )}
          </div>
          <p className="text-[13px] text-ink-muted">
            {actorEsAdulto
              ? `Seguimiento consolidado de ${integrantes.length} ${integrantes.length === 1 ? 'hijo/a' : 'hijos/as'} · Ciclo ${resumen.cicloAnio}`
              : `Resumen compartido de ${integrantes.length} hermanos/as · Ciclo ${resumen.cicloAnio}`}
          </p>
        </div>

        {totales.cargosVencidosIds.length > 0 && !esHistorico && onPagarVencidos && (
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => onPagarVencidos(totales.cargosVencidosIds)}
            className="shrink-0"
          >
            <UploadCloud className="w-4 h-4" />
            <span>Pagar todo lo vencido ({formatearMoneda(totales.saldoVencido)})</span>
          </Button>
        )}
      </div>

      {/* Pills / KPIs consolidados */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-paper-2 border border-rule">
          <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-brand" />
            Deuda vencida
          </span>
          <span
            className={`text-base font-extrabold block mt-1 s-tabular ${
              totales.saldoVencido > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {totales.saldoVencido > 0 ? formatearMoneda(totales.saldoVencido) : 'Al día'}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-paper-2 border border-rule">
          <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-brand" />
            Legajos pendientes
          </span>
          <span className="text-base font-extrabold text-ink block mt-1 s-tabular">
            {totales.legajosPendientes}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-paper-2 border border-rule">
          <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
            <Tent className="w-3.5 h-3.5 text-brand" />
            Camp. sin confirmar
          </span>
          <span className="text-base font-extrabold text-ink block mt-1 s-tabular">
            {totales.campamentosSinConfirmar}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-paper-2 border border-rule">
          <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-brand" />
            Avisos sin leer
          </span>
          <span className="text-base font-extrabold text-ink block mt-1 s-tabular">
            {totales.avisosSinLeer}
          </span>
        </div>
      </div>

      {/* Tarjetas por hijo/hermano */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {integrantes.map((m) => {
          const fichaCfg = ESTADO_FICHA_CONFIG[m.estadoFicha] ?? ESTADO_FICHA_CONFIG.SIN_FICHA;
          return (
            <article
              key={m.id}
              className="s-panel rounded-2xl p-4 flex flex-col gap-3 min-w-0"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarMiembro
                    miembro={{ id: m.id, nombre: m.nombre, apellido: m.apellido, fotoArchivoId: m.fotoArchivoId }}
                    className="w-10 h-10 rounded-xl text-sm font-bold shrink-0"
                  />
                  <div className="min-w-0">
                    <h3 className="font-extrabold text-ink text-sm truncate">
                      {m.nombre} {m.apellido}
                      {m.esPropio ? ' (Vos)' : ''}
                    </h3>
                    <span className="text-xs text-ink-muted block truncate">
                      {m.unidadNombre || 'Sin sección'}
                    </span>
                  </div>
                </div>

                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0 ${fichaCfg.badgeClass}`}
                >
                  Legajo: {fichaCfg.shortLabel}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-bold s-tabular ${
                    m.saldoVencido > 0 ? 's-badge-err' : 's-badge-ok'
                  }`}
                >
                  {m.saldoVencido > 0
                    ? `Debe ${formatearMoneda(m.saldoVencido)}`
                    : 'Cuotas al día'}
                </span>
                {m.saldoProximo > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-paper-2 border border-rule text-ink-muted font-semibold s-tabular">
                    Próx.: {formatearMoneda(m.saldoProximo)}
                  </span>
                )}
                {m.asistenciaResumen.total > 0 && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-paper-2 border border-rule text-ink-2 font-semibold s-tabular">
                    <ClipboardCheck className="w-3 h-3 text-brand" />
                    {m.asistenciaResumen.presentes}/{m.asistenciaResumen.total} asist.
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {m.cargosVencidosIds.length > 0 && !esHistorico && onPagarVencidos && (
                  <button
                    type="button"
                    onClick={() => onPagarVencidos(m.cargosVencidosIds)}
                    className="s-btn-tonal min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Pagar vencidas de {m.nombre.split(/\s+/)[0]}</span>
                  </button>
                )}
                {actorEsAdulto && !esHistorico && (
                  <button
                    type="button"
                    onClick={() =>
                      setAvisoFaltaTarget({ id: m.id, nombre: m.nombre.split(/\s+/)[0] || m.nombre })
                    }
                    className="s-btn-sec min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CalendarOff className="w-3.5 h-3.5 text-brand" />
                    <span>Avisar falta</span>
                  </button>
                )}
                {actorEsAdulto &&
                  !esHistorico &&
                  m.estadoFicha !== 'VALIDADO_FISICAMENTE' &&
                  m.estadoFicha !== 'VALIDADO_FISICO' && (
                    <Link
                      to={`/legajos/completar?usuarioId=${m.id}`}
                      className="s-btn-tonal min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Completar legajo</span>
                    </Link>
                  )}
              </div>

              {m.campamentos.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-rule">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1">
                    <Tent className="w-3.5 h-3.5" />
                    Campamentos próximos
                  </span>
                  {m.campamentos.map((camp) => {
                    const estBadge = ESTADO_INSCRIPCION_BADGE[camp.estadoInscripcion];
                    const busy = respondiendoKey === `${camp.campamentoId}-${m.id}`;
                    return (
                      <div
                        key={camp.inscripcionId}
                        className="p-2.5 rounded-xl bg-surface border border-rule space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-ink block truncate">
                              {camp.titulo}
                            </span>
                            <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                              <Calendar className="w-3 h-3" />
                              {formatearFecha(String(camp.fechaInicio).slice(0, 10))}
                              {camp.costoBase > 0 ? ` · ${formatearMoneda(camp.costoBase)}` : ''}
                            </span>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${estBadge.cls}`}>
                            {estBadge.label}
                          </span>
                        </div>

                        {actorEsAdulto && !esHistorico && camp.puedeConfirmar && (
                          <div className="flex flex-wrap gap-1.5">
                            {camp.estadoInscripcion !== 'CONFIRMADO' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleResponder(
                                    camp.campamentoId,
                                    m.id,
                                    'CONFIRMAR',
                                    m.nombre,
                                    camp.titulo,
                                  )
                                }
                                className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {busy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                )}
                                <span>Confirmo</span>
                              </button>
                            )}
                            {camp.estadoInscripcion !== 'NO_ASISTE' && camp.puedeCancelar && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleResponder(
                                    camp.campamentoId,
                                    m.id,
                                    'NO_ASISTE',
                                    m.nombre,
                                    camp.titulo,
                                  )
                                }
                                className="min-h-[34px] px-3 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 text-ink-2 text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>No asisto</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Avisos sin leer agrupados */}
      {avisosRecientes.length > 0 && !compacto && (
        <div className="space-y-2.5 pt-3 border-t border-rule">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-brand" />
            Avisos recientes sin leer
          </h3>
          <div className="space-y-2">
            {avisosRecientes.map((a) => (
              <div
                key={a.id}
                className="p-3 rounded-xl bg-paper-2 border border-rule flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-ink block truncate">{a.titulo}</span>
                  <span className="text-ink-muted">
                    {a.unidadNombre || 'Todo el grupo'} · Para: {a.paraNombres.join(', ')}
                  </span>
                </div>
                <span className="text-ink-muted shrink-0">
                  {formatearFechaHora(a.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      <ModalAvisarInasistencia
        abierto={avisoFaltaTarget !== null}
        usuarioId={avisoFaltaTarget?.id}
        nombrePersona={avisoFaltaTarget?.nombre}
        onCerrar={() => setAvisoFaltaTarget(null)}
        onEnviado={() => {
          void queryClient.invalidateQueries({ queryKey: ['mi-familia-resumen'] });
          onActualizado?.();
        }}
      />
    </section>
  );
};
