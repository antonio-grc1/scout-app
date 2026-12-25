import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Phone, X, User } from 'lucide-react';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { extraerTelefonosMiembro, type OpcionTelefonoContacto } from '../lib/formatters';

interface Props {
  miembro: any;
  entrega?: any;
  className?: string;
  onAbrirCustom?: (telefonos: OpcionTelefonoContacto[]) => void;
}

const BADGE_POR_ETIQUETA: Record<string, string> = {
  Miembro:
    'bg-brand/15 text-brand border-brand/30',
  Madre:
    'bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950/70 dark:text-purple-300 dark:border-purple-800',
  Padre:
    'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-800',
  'Tutor/a':
    'bg-paper-2 text-ink border-rule',
  Emergencia:
    'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
};

export const BotonLlamarMiembro: React.FC<Props> = ({ miembro, entrega, className, onAbrirCustom }) => {
  const [abierto, setAbierto] = useState(false);
  const telefonos = extraerTelefonosMiembro(miembro, entrega);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto,
    onCerrar: () => setAbierto(false),
  });

  if (telefonos.length === 0) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (onAbrirCustom) {
            onAbrirCustom(telefonos);
            return;
          }
          setAbierto(true);
        }}
        title="Elegir a quién llamar"
        aria-label={
          telefonos.length > 1 ? `Llamar: elegir entre ${telefonos.length} teléfonos` : 'Llamar'
        }
        className={
          className ||
          'min-h-[42px] min-w-[42px] px-2.5 rounded-xl bg-paper-2 hover:bg-brand/10 text-ink-2 hover:text-brand flex items-center justify-center gap-1 transition-colors ml-auto cursor-pointer'
        }
      >
        <Phone className="w-4 h-4" />
        {telefonos.length > 1 && (
          // Solo el número ("3") no explicaba qué era.
          <span className="text-xs font-extrabold">{telefonos.length} tel.</span>
        )}
      </button>

      {abierto &&
        createPortal(
          <div
            role="presentation"
            className="fixed inset-0 z-[100] bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
            {...backdropProps}
          >
            <div
              role="dialog"
              aria-modal="true"
              className="bg-surface border-t sm:border border-rule rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden text-ink"
              {...contentProps}
            >
              <div className="p-4 sm:p-5 border-b border-rule flex items-center justify-between bg-paper-2 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-base font-extrabold text-ink truncate">
                      ¿A quién querés llamar?
                    </h4>
                    <p className="text-[13px] text-ink-muted truncate">
                      Contactos de {miembro?.nombre} {miembro?.apellido}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAbierto(false)}
                  className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2.5 flex-1 min-h-0 overflow-y-auto overscroll-contain">
                {telefonos.map((item, idx) => {
                  const badgeClase =
                    BADGE_POR_ETIQUETA[item.etiqueta] ||
                    'bg-paper-2 text-ink border-rule';

                  return (
                    <a
                      key={`${item.etiqueta}-${idx}`}
                      href={`tel:${item.telefono}`}
                      onClick={() => setAbierto(false)}
                      className="w-full min-h-[62px] p-3.5 rounded-2xl border border-rule bg-paper-2 hover:border-brand hover:bg-brand/10 flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold border ${badgeClase}`}
                          >
                            {item.etiqueta}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[15px] font-extrabold text-ink truncate">
                          <User className="w-4 h-4 text-ink-muted shrink-0" />
                          <span className="truncate">{item.nombre || `${miembro?.nombre} ${miembro?.apellido}`}</span>
                        </div>
                        <span className="text-[13px] font-mono font-semibold text-ink-muted block">
                          {item.telefono}
                        </span>
                      </div>
                      <div className="min-h-[40px] px-4 py-2 rounded-xl bg-brand hover:opacity-90 active:opacity-100 text-brand-contrast text-[13px] font-bold flex items-center gap-1.5 shrink-0 transition-colors">
                        <Phone className="w-4 h-4" />
                        <span>Llamar</span>
                      </div>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
