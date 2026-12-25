import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarOff, Check, ClipboardCheck, Clock, X } from 'lucide-react';
import { formatearFecha, traducirErrorAmigable } from '../lib/formatters';
import {
  avisarInasistencia,
  obtenerAsistenciaMiembro,
  obtenerMiAsistencia,
} from '../services/asistencia.service';
import { useAuthStore } from '../store/authStore';
import { useCicloActivo } from '../store/cicloStore';
import { useOfflineStore } from '../store/offlineStore';
import { useToastStore } from '../store/toastStore';
import { ModalAvisarInasistencia } from './asistencia/ModalAvisarInasistencia';
import { Button } from './ui';

export interface PestanaMiAsistenciaProps {
  /** Si se indica, consulta la asistencia de ese miembro; si no, la del usuario actual. */
  usuarioId?: number;
}

/** Asistencia anual del ciclo seleccionado (Mi espacio → Mi asistencia o Expediente). */
export const PestanaMiAsistencia: React.FC<PestanaMiAsistenciaProps> = ({ usuarioId }) => {
  const usuarioActualId = useAuthStore((s) => s.usuario?.id);
  const { cicloAnio, esHistorico } = useCicloActivo();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const [modalAvisoAbierto, setModalAvisoAbierto] = useState(false);
  const [cancelandoFecha, setCancelandoFecha] = useState<string | null>(null);

  const esOtro = typeof usuarioId === 'number' && usuarioId !== usuarioActualId;
  const q = useQuery({
    queryKey: esOtro ? ['asistencia-miembro', usuarioId, cicloAnio] : ['asistencia-mia', usuarioActualId, cicloAnio],
    queryFn: () => (esOtro ? obtenerAsistenciaMiembro(usuarioId!, cicloAnio) : obtenerMiAsistencia(cicloAnio)),
  });

  const handleCancelarAviso = async (fecha: string) => {
    if (!isOnline) {
      mostrarToast('Necesitás conexión para cancelar el aviso.', 'advertencia');
      return;
    }
    setCancelandoFecha(fecha);
    try {
      await avisarInasistencia({ fecha, cancelar: true });
      mostrarToast(`Aviso del ${formatearFecha(fecha)} cancelado.`, 'exito');
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['asistencia-mia'] }),
        queryClient.invalidateQueries({ queryKey: ['asistencia-grilla'] }),
        queryClient.invalidateQueries({ queryKey: ['mi-familia-resumen'] }),
      ]);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo cancelar el aviso.'), 'error');
    } finally {
      setCancelandoFecha(null);
    }
  };

  if (q.isPending) return <div className="s-card rounded-2xl p-8 text-center text-sm text-ink-muted">Cargando…</div>;
  if (q.isError) {
    return (
      <div role="alert" className="s-badge-warn rounded-2xl p-4 text-sm font-semibold">
        {traducirErrorAmigable(
          q.error,
          esOtro ? 'No se pudo cargar la asistencia del miembro.' : 'No se pudo cargar tu asistencia.',
        )}
      </div>
    );
  }

  const { anio, presentes, ausentesConAviso = 0, total, porcentaje, registros } = q.data;
  return (
    <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-brand shrink-0" />
          Asistencia {anio}
        </h2>
        {!esOtro && !esHistorico && (
          <Button
            type="button"
            variant="tonal"
            size="sm"
            onClick={() => setModalAvisoAbierto(true)}
          >
            <CalendarOff className="w-4 h-4" />
            <span>Avisar que no asisto</span>
          </Button>
        )}
      </div>

      {registros.length === 0 ? (
        <p className="text-sm text-ink-muted py-4 text-center">
          No hay registros de asistencia para el ciclo {anio}.
        </p>
      ) : (
        <>
          {total > 0 && (
            <div className="s-panel rounded-xl p-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="text-3xl font-black text-ink s-tabular">{porcentaje}%</span>
              <span className="text-sm text-ink-muted">
                Asistió a {presentes} de {total} reuniones
                {ausentesConAviso > 0
                  ? ` · ${ausentesConAviso} ${ausentesConAviso === 1 ? 'ausencia con aviso' : 'ausencias con aviso'}`
                  : ''}
              </span>
            </div>
          )}
          <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
            {registros.map((r) => {
              const estado = r.estado ?? (r.presente ? 'PRESENTE' : 'AUSENTE');
              const esConAviso = estado === 'AUSENTE_CON_AVISO';
              return (
                <li
                  key={`${r.fecha}-${r.unidad}`}
                  className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 bg-surface text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-ink">{formatearFecha(r.fecha)}</span>
                      <span className="text-ink-muted">· {r.unidad}</span>
                      {r.esFutura && (
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-muted">
                          Próxima
                        </span>
                      )}
                    </div>
                    {r.titulo && (
                      <div className="text-xs font-medium text-ink-muted truncate mt-0.5" title={r.titulo}>
                        {r.titulo}
                      </div>
                    )}
                    {esConAviso && r.motivoAviso && (
                      <div className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
                        Aviso: {r.motivoAviso}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold text-xs ${
                        estado === 'PRESENTE'
                          ? 's-badge-ok'
                          : esConAviso
                            ? 's-badge-warn'
                            : 'bg-paper-2 text-ink-muted border border-rule'
                      }`}
                    >
                      {estado === 'PRESENTE' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : esConAviso ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <X className="w-3.5 h-3.5" />
                      )}
                      {estado === 'PRESENTE'
                        ? 'Presente'
                        : esConAviso
                          ? 'Con aviso'
                          : 'Ausente'}
                    </span>
                    {!esOtro && !esHistorico && esConAviso && r.esFutura && (
                      <button
                        type="button"
                        disabled={cancelandoFecha === r.fecha}
                        onClick={() => void handleCancelarAviso(r.fecha)}
                        className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {cancelandoFecha === r.fecha ? 'Cancelando…' : 'Cancelar'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <ModalAvisarInasistencia
        abierto={modalAvisoAbierto}
        onCerrar={() => setModalAvisoAbierto(false)}
      />
    </section>
  );
};
