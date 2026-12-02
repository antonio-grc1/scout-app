import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ClipboardCheck, X } from 'lucide-react';
import { formatearFecha, traducirErrorAmigable } from '../lib/formatters';
import { obtenerAsistenciaMiembro, obtenerMiAsistencia } from '../services/asistencia.service';
import { useAuthStore } from '../store/authStore';
import { useCicloActivo } from '../store/cicloStore';

export interface PestanaMiAsistenciaProps {
  /** Si se indica, consulta la asistencia de ese miembro (Expediente 360°); si no, la del usuario actual. */
  usuarioId?: number;
}

/** Asistencia anual del ciclo seleccionado (Mi espacio → Mi asistencia o Expediente 360°). */
export const PestanaMiAsistencia: React.FC<PestanaMiAsistenciaProps> = ({ usuarioId }) => {
  const usuarioActualId = useAuthStore((s) => s.usuario?.id);
  const { cicloAnio } = useCicloActivo();
  const esOtro = typeof usuarioId === 'number' && usuarioId !== usuarioActualId;
  const q = useQuery({
    queryKey: esOtro ? ['asistencia-miembro', usuarioId, cicloAnio] : ['asistencia-mia', usuarioActualId, cicloAnio],
    queryFn: () => (esOtro ? obtenerAsistenciaMiembro(usuarioId!, cicloAnio) : obtenerMiAsistencia(cicloAnio)),
  });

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

  const { anio, presentes, total, porcentaje, registros } = q.data;
  return (
    <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
      <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
        <ClipboardCheck className="w-5 h-5 text-brand shrink-0" />
        Asistencia {anio}
      </h2>
      {total === 0 ? (
        <p className="text-sm text-ink-muted py-4 text-center">
          No hay registros de asistencia para el ciclo {anio}.
        </p>
      ) : (
        <>
          <div className="s-panel rounded-xl p-4 flex items-baseline gap-3">
            <span className="text-3xl font-black text-ink s-tabular">{porcentaje}%</span>
            <span className="text-sm text-ink-muted">
              Asistió a {presentes} de {total} reuniones
            </span>
          </div>
          <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
            {registros.map((r) => (
              <li key={`${r.fecha}-${r.unidad}`} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-surface text-sm">
                <div className="min-w-0">
                  <div>
                    <span className="font-semibold text-ink">{formatearFecha(r.fecha)}</span>
                    <span className="text-ink-muted"> · {r.unidad}</span>
                  </div>
                  {r.titulo && (
                    <div className="text-xs font-medium text-ink-muted truncate mt-0.5" title={r.titulo}>
                      {r.titulo}
                    </div>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold shrink-0 ${
                    r.presente ? 's-badge-ok' : 'bg-paper-2 text-ink-muted border border-rule'
                  }`}
                >
                  {r.presente ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  {r.presente ? 'Presente' : 'Ausente'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};
