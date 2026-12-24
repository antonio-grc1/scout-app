import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useToastStore } from '../../store/toastStore';
import { RotateCcw, X, CheckCircle2, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { BotonesEnvioRecibo } from '../BotonesEnvioRecibo';

export const ToastGlobal: React.FC = () => {
  const { toast, cerrarToast, ejecutarAccion, pausarToast, reanudarToast } = useToastStore();
  const [ejecutando, setEjecutando] = useState(false);
  const [pausadoPorUsuario, setPausadoPorUsuario] = useState(false);
  const [pausadoPorRecibo, setPausadoPorRecibo] = useState(false);
  const estabaPausadoRef = useRef(false);

  const estaPausado = pausadoPorUsuario || pausadoPorRecibo;

  useEffect(() => {
    setPausadoPorRecibo(false);
    setPausadoPorUsuario(false);
    estabaPausadoRef.current = false;
  }, [toast?.id]);

  useEffect(() => {
    if (!toast) return;
    if (estaPausado && !estabaPausadoRef.current) {
      estabaPausadoRef.current = true;
      pausarToast();
    } else if (!estaPausado && estabaPausadoRef.current) {
      estabaPausadoRef.current = false;
      reanudarToast();
    }
  }, [estaPausado, toast, pausarToast, reanudarToast]);

  const pausar = () => setPausadoPorUsuario(true);
  const reanudar = () => setPausadoPorUsuario(false);

  if (!toast) return null;

  const duracion = toast.duracionMs || 4000;
  const tieneRecibo = toast.reciboPagoId !== undefined;

  const handleAccion = async () => {
    setEjecutando(true);
    try {
      await ejecutarAccion();
    } finally {
      setEjecutando(false);
    }
  };

  const getIcono = () => {
    if (toast.accion) {
      return <RotateCcw className="w-4 h-4 text-brand shrink-0" />;
    }
    switch (toast.tipo) {
      case 'exito':
        return <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />;
      case 'error':
        return <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />;
      case 'advertencia':
        return <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      case 'info':
      default:
        return <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    }
  };

  const borderToneClass =
    toast.tipo === 'error'
      ? 'border-[var(--s-err-border)]'
      : toast.tipo === 'advertencia'
        ? 'border-[var(--s-warn-border)]'
        : 'border-brand/70';

  const barToneClass = toast.accion
    ? 'bg-brand'
    : toast.tipo === 'error'
      ? 'bg-rose-500'
      : toast.tipo === 'advertencia'
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  const esError = toast.tipo === 'error';

  // Portal al <body> y z-index por encima de modales/drawers (z-50): si no, los avisos
  // disparados desde un modal quedaban detrás del fondo difuminado.
  return createPortal(
    <div
      key={toast.id}
      className={`s-anim-toast-in fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-full ${
        tieneRecibo ? 'sm:max-w-md' : 'sm:max-w-sm'
      } z-[600] pointer-events-none`}
      role={esError ? 'alert' : 'status'}
      aria-live={esError ? 'assertive' : 'polite'}
      onMouseEnter={pausar}
      onMouseLeave={reanudar}
      onFocus={pausar}
      onBlur={reanudar}
    >
      <div
        className={`pointer-events-auto relative rounded-xl bg-surface text-ink border shadow-xl ${borderToneClass}`}
      >
        <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-lg bg-paper-2 flex items-center justify-center shrink-0">
              {getIcono()}
            </div>
            <span className={`text-sm font-semibold leading-snug ${esError ? '' : 'line-clamp-2'}`}>
              {toast.texto}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {toast.accion && (
              <button
                type="button"
                onClick={handleAccion}
                disabled={ejecutando}
                className="s-btn-brand px-3 py-1.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${ejecutando ? 'animate-spin' : ''}`} />
                <span>{ejecutando ? 'Deshaciendo…' : toast.accion.label || 'Deshacer'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={cerrarToast}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition-colors cursor-pointer"
              aria-label="Cerrar notificación"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {toast.reciboPagoId !== undefined && (
          <div className="px-3.5 sm:px-4 pb-3 pt-2 border-t border-rule/70">
            <BotonesEnvioRecibo
              pagoId={toast.reciboPagoId}
              incluirDescarga
              direccionMenu="arriba"
              variante="boton"
              onInteraccionChange={setPausadoPorRecibo}
            />
          </div>
        )}

        <div className="h-1 w-full bg-paper-2 overflow-hidden rounded-b-xl">
          <div
            className={`h-full w-full s-toast-progress ${barToneClass}`}
            style={{ animationDuration: `${duracion}ms`, animationPlayState: estaPausado ? 'paused' : 'running' }}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
};
