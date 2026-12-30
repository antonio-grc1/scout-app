import React, { useState } from 'react';
import { Lock, Plus, StickyNote, Trash2 } from 'lucide-react';
import { useConfirmar } from '../../hooks/useConfirmar';
import type { NotaMiembroItem } from '../../types/miembro';
import { Button, EmptyState } from '../ui';

const MAX_CARACTERES_NOTA = 2000;

function formatearFechaHoraNota(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return '';
  return fecha.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface BloqueNotasMiembroProps {
  notas: NotaMiembroItem[];
  notasNoDisponibles?: boolean;
  puedeGestionarNotas: boolean;
  guardandoNota: boolean;
  eliminandoNotaId: number | null;
  onAgregarNota: (contenido: string) => Promise<boolean>;
  onEliminarNota: (notaId: number) => Promise<void>;
  puedeEliminarNota?: (nota: NotaMiembroItem) => boolean;
}

/**
 * Historial de notas internas en el expediente del miembro.
 * Solo se renderiza y consulta para usuarios con permiso de ver el padrón (alcance UNIDAD o GLOBAL).
 */
export const BloqueNotasMiembro: React.FC<BloqueNotasMiembroProps> = ({
  notas,
  notasNoDisponibles = false,
  puedeGestionarNotas,
  guardandoNota,
  eliminandoNotaId,
  onAgregarNota,
  onEliminarNota,
  puedeEliminarNota,
}) => {
  const [texto, setTexto] = useState('');
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const contenidoLimpio = texto.trim();

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!contenidoLimpio || guardandoNota) return;
    const ok = await onAgregarNota(contenidoLimpio);
    if (ok) {
      setTexto('');
    }
  };

  return (
    <div className="rounded-2xl border border-rule bg-paper-2 overflow-hidden">
      {dialogoConfirmacion}

      <div className="p-4 sm:p-4.5 bg-surface flex flex-wrap items-center justify-between gap-2 border-b border-rule">
        <div className="flex items-center gap-2.5 flex-wrap">
          <StickyNote className="w-[18px] h-[18px] text-brand shrink-0" />
          <span className="font-extrabold text-ink text-sm sm:text-[15px]">
            Notas internas
          </span>
          {notas.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-brand/15 text-brand font-bold text-xs">
              {notas.length} {notas.length === 1 ? 'nota' : 'notas'}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-muted">
          <Lock className="w-3 h-3 shrink-0" />
          <span>Solo equipo educativo</span>
        </span>
      </div>

      <div className="p-4 sm:p-4.5 space-y-3.5">
        {puedeGestionarNotas && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
            <textarea
              rows={3}
              maxLength={MAX_CARACTERES_NOTA}
              placeholder="Agregá una nota interna sobre este miembro…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              disabled={guardandoNota}
              className="w-full min-h-[84px] px-3.5 py-2.5 rounded-xl border border-rule bg-surface text-ink text-base sm:text-[14px] focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none transition-colors resize-y"
            />
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs text-ink-muted">
                {texto.length > 0
                  ? `${texto.length}/${MAX_CARACTERES_NOTA} caracteres`
                  : 'Ctrl+Enter para guardar rápido'}
              </span>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={!contenidoLimpio || guardandoNota}
              >
                <Plus className="w-4 h-4" />
                <span>{guardandoNota ? 'Guardando…' : 'Agregar nota'}</span>
              </Button>
            </div>
          </form>
        )}

        {notasNoDisponibles ? (
          <div className="p-3.5 rounded-xl bg-surface border border-rule text-xs font-semibold text-ink-muted">
            No se pudieron cargar las notas de este miembro.
          </div>
        ) : notas.length === 0 ? (
          <EmptyState
            compact
            icon={<StickyNote className="w-5 h-5" />}
            title="Sin notas internas todavía"
            description={
              puedeGestionarNotas
                ? 'Usá el recuadro de arriba para dejar observaciones internas de seguimiento.'
                : 'No hay observaciones registradas para este miembro.'
            }
            className="bg-surface"
          />
        ) : (
          <div className="space-y-2.5">
            {notas.map((nota) => {
              const autorNombre = nota.autor
                ? `${nota.autor.nombre} ${nota.autor.apellido}`
                : 'Autor eliminado';
              const fechaTexto = formatearFechaHoraNota(nota.createdAt);
              const eliminando = eliminandoNotaId === nota.id;

              return (
                <div
                  key={nota.id}
                  className="p-3.5 rounded-xl bg-surface border border-rule/80 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap text-xs text-ink-muted min-w-0">
                      <span className="font-bold text-ink">{autorNombre}</span>
                      {fechaTexto && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{fechaTexto}</span>
                        </>
                      )}
                    </div>
                    {puedeGestionarNotas && (!puedeEliminarNota || puedeEliminarNota(nota)) && (
                      <button
                        type="button"
                        disabled={eliminando}
                        aria-label="Eliminar nota"
                        onClick={() =>
                          pedirConfirmacion(
                            {
                              titulo: 'Eliminar nota',
                              mensaje: '¿Querés eliminar esta nota interna?',
                              impacto: 'La nota se borrará de forma permanente.',
                              textoConfirmar: 'Eliminar nota',
                              peligroso: true,
                              tipoImpacto: 'danger',
                            },
                            () => onEliminarNota(nota.id),
                          )
                        }
                        className="p-1.5 rounded-lg text-ink-muted hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-[14px] text-ink whitespace-pre-wrap break-words leading-relaxed">
                    {nota.contenido}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
