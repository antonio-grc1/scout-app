import React from 'react';
import { createPortal } from 'react-dom';
import { Camera, X } from 'lucide-react';
import { useModalOverlay } from '../../hooks/useModalOverlay';

export interface VisorFotoMiembroProps {
  abierto: boolean;
  onCerrar: () => void;
  url: string;
  nombre: string;
  /** Acción opcional bajo la foto (p. ej. "Cambiar foto" para quien puede editarla). */
  accion?: { etiqueta: string; onClick: () => void };
}

/**
 * Foto de perfil ampliada a pantalla completa (como en WhatsApp). Se cierra tocando afuera,
 * con la X, con Escape o con el botón Atrás del celular.
 */
export const VisorFotoMiembro: React.FC<VisorFotoMiembroProps> = ({
  abierto,
  onCerrar,
  url,
  nombre,
  accion,
}) => {
  const { backdropProps, contentProps } = useModalOverlay({ abierto, onCerrar });

  if (!abierto) return null;

  return createPortal(
    // Los eventos de un portal suben por el árbol de React: sin esto, tocar el visor también
    // "tocaría" la fila o tarjeta donde está el avatar (y abriría el expediente). Las teclas no se
    // frenan: Escape lo escucha useModalOverlay en window.
    <div onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="s-anim-backdrop fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        role="presentation"
        {...backdropProps}
      >
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar foto"
          className="absolute top-3 right-3 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="w-6 h-6" aria-hidden="true" />
        </button>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Foto de ${nombre}`}
          className="s-anim-modal-pop flex flex-col items-center gap-3"
          {...contentProps}
        >
          <img
            src={url}
            alt={`Foto de ${nombre}`}
            draggable={false}
            className="w-[min(88vw,70dvh,480px)] aspect-square rounded-2xl object-cover bg-paper-3 shadow-2xl select-none"
          />
          <div className="text-white text-base font-bold text-center max-w-[88vw] truncate">{nombre}</div>
          {accion && (
            <button
              type="button"
              onClick={() => {
                onCerrar();
                accion.onClick();
              }}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              {accion.etiqueta}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
};
