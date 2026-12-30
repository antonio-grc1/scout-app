import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Loader2, UserPlus, X } from 'lucide-react';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { traducirErrorAmigable } from '../lib/formatters';
import { useAuthStore } from '../store/authStore';
import { useToastStore } from '../store/toastStore';

interface ModalAgregarCuentaProps {
  abierto: boolean;
  onCerrar: () => void;
  totalCuentasActuales: number;
}

export const ModalAgregarCuenta: React.FC<ModalAgregarCuentaProps> = ({
  abierto,
  onCerrar,
  totalCuentasActuales,
}) => {
  const agregarCuenta = useAuthStore((s) => s.agregarCuenta);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const navigate = useNavigate();

  const [dni, setDni] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const dniRef = useRef<HTMLInputElement>(null);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto,
    onCerrar: () => {
      if (!enviando) onCerrar();
    },
  });

  useEffect(() => {
    if (!abierto) {
      setDni('');
      setPassword('');
      setError(null);
      setEnviando(false);
      return;
    }
    const t = setTimeout(() => dniRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [abierto]);

  if (!abierto) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dniLimpio = dni.replace(/[.\s-]/g, '').trim();
    if (!dniLimpio || !password) {
      setError('Completá tu DNI y contraseña.');
      return;
    }
    setError(null);
    setEnviando(true);
    try {
      await agregarCuenta(dniLimpio, password);
      const u = useAuthStore.getState().usuario;
      mostrarToast(
        u ? `Cuenta agregada. Estás usando ${u.nombre} ${u.apellido}.` : 'Cuenta agregada.',
      );
      onCerrar();
      navigate('/inicio', { replace: true });
    } catch (err) {
      setError(traducirErrorAmigable(err));
    } finally {
      setEnviando(false);
    }
  };

  return createPortal(
    <div
      className="s-anim-backdrop fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="presentation"
      {...backdropProps}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Agregar otra cuenta"
        className="s-anim-modal-pop w-full max-w-md max-h-[92dvh] flex flex-col rounded-2xl bg-surface text-ink border border-rule shadow-2xl overflow-hidden"
        {...contentProps}
      >
        <div className="px-5 py-4 border-b border-rule flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
              <UserPlus className="w-4.5 h-4.5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-extrabold text-ink truncate">Agregar otra cuenta</h2>
              <p className="text-xs text-ink-muted">
                Cambiá entre cuentas en 1 toque ({totalCuentasActuales}/5 en este navegador)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={enviando}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-xl text-ink-muted hover:text-ink hover:bg-paper-2 flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 overscroll-contain">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="agregar-cuenta-dni" className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
              DNI
            </label>
            <input
              ref={dniRef}
              id="agregar-cuenta-dni"
              type="text"
              inputMode="numeric"
              autoComplete="username"
              value={dni}
              onChange={(e) => setDni(e.target.value)}
              placeholder="Ej. 40123456"
              className="s-input w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="agregar-cuenta-pass" className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
              Contraseña
            </label>
            <input
              id="agregar-cuenta-pass"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña de esa cuenta"
              className="s-input w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm"
              required
            />
          </div>

          <p className="text-xs text-ink-muted">
            Tus sesiones se guardan en cookies seguras del navegador. Usalo solo en dispositivos de confianza.
          </p>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={enviando}
              onClick={onCerrar}
              className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[11px] text-sm cursor-pointer disabled:opacity-45"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={enviando}
              className="s-btn-brand min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-5 rounded-[11px] text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
            >
              {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Agregar e ingresar</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
};
