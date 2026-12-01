import React, { useEffect, useState } from 'react';
import { Fingerprint, Loader2, Plus, Smartphone, Trash2 } from 'lucide-react';
import { useConfirmar } from '../hooks/useConfirmar';
import { formatearFechaHora, traducirErrorAmigable } from '../lib/formatters';
import {
  listarMisPasskeys,
  registrarNuevaPasskey,
  revocarPasskey,
  soportaBiometria,
  sugerirNombreDispositivo,
  traducirErrorBiometria,
  type PasskeyDispositivoItem,
} from '../services/passkeys.service';
import { useOfflineStore } from '../store/offlineStore';
import { useToastStore } from '../store/toastStore';

export const SeccionBiometriaPerfil: React.FC = () => {
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const compatible = soportaBiometria();
  const [dispositivos, setDispositivos] = useState<PasskeyDispositivoItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [registrando, setRegistrando] = useState(false);
  const [revocandoId, setRevocandoId] = useState<number | null>(null);
  const [nombreDispositivo, setNombreDispositivo] = useState(() => sugerirNombreDispositivo());

  const cargar = async () => {
    setCargando(true);
    try {
      setDispositivos(await listarMisPasskeys());
    } catch {
      // Silencioso si está offline
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    void cargar();
  }, []);

  const handleRegistrar = async () => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para activar el acceso biométrico.', 'advertencia');
      return;
    }
    setRegistrando(true);
    try {
      const nueva = await registrarNuevaPasskey(nombreDispositivo);
      setDispositivos((prev) => [nueva, ...prev]);
      mostrarToast('Acceso con huella / FaceID activado en este dispositivo.');
    } catch (err) {
      const msgBio = traducirErrorBiometria(err);
      mostrarToast(msgBio || traducirErrorAmigable(err), 'error');
    } finally {
      setRegistrando(false);
    }
  };

  const handleRevocar = (item: PasskeyDispositivoItem) => {
    pedirConfirmacion(
      {
        titulo: `Quitar "${item.nombreDispositivo}"`,
        mensaje:
          'Este dispositivo dejará de poder ingresar con huella o FaceID. Siempre podrás seguir entrando con tu DNI y contraseña.',
        textoConfirmar: 'Quitar dispositivo',
        peligroso: true,
        tipoImpacto: 'danger',
      },
      async () => {
        setRevocandoId(item.id);
        try {
          await revocarPasskey(item.id);
          setDispositivos((prev) => prev.filter((d) => d.id !== item.id));
          mostrarToast('Dispositivo biométrico quitado.');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err), 'error');
        } finally {
          setRevocandoId(null);
        }
      },
    );
  };

  return (
    <div className="s-card rounded-2xl p-5 sm:p-6 space-y-4">
      {dialogoConfirmacion}

      <div className="flex items-center gap-2.5 border-b border-rule pb-3.5">
        <Fingerprint className="w-5 h-5 text-brand shrink-0" />
        <div>
          <h2 className="text-base font-extrabold text-ink">
            Acceso biométrico (Huella / FaceID)
          </h2>
          <p className="text-xs sm:text-[13px] text-ink-muted">
            Ingresá más rápido en este dispositivo sin escribir tu contraseña. Tu DNI y clave siempre siguen activos como respaldo.
          </p>
        </div>
      </div>

      {!compatible ? (
        <p className="text-xs text-ink-muted s-panel rounded-xl p-3.5">
          Este navegador o conexión no admite Passkeys/biometría (requiere HTTPS y un navegador moderno).
        </p>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="nombre-dispositivo-passkey"
              className="block text-xs font-bold text-ink-muted mb-1"
            >
              Nombre de este dispositivo
            </label>
            <input
              id="nombre-dispositivo-passkey"
              type="text"
              maxLength={120}
              value={nombreDispositivo}
              onChange={(e) => setNombreDispositivo(e.target.value)}
              placeholder="Ej. Celular de mamá, Mi iPhone"
              className="s-input w-full min-h-[44px] px-3.5 py-2 rounded-xl text-sm"
            />
          </div>
          <button
            type="button"
            disabled={registrando}
            onClick={() => void handleRegistrar()}
            className="s-btn-brand min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shrink-0"
          >
            {registrando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            <span>{registrando ? 'Confirmando…' : 'Activar en este dispositivo'}</span>
          </button>
        </div>
      )}

      {cargando ? (
        <div className="py-3 text-xs text-ink-muted flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Consultando dispositivos vinculados…</span>
        </div>
      ) : dispositivos.length > 0 ? (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
            Dispositivos vinculados ({dispositivos.length})
          </p>
          <div className="space-y-2">
            {dispositivos.map((d) => (
              <div
                key={d.id}
                className="s-panel rounded-xl px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Smartphone className="w-4 h-4 text-brand shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink truncate">{d.nombreDispositivo}</p>
                    <p className="text-xs text-ink-muted">
                      Activado {formatearFechaHora(d.createdAt)}
                      {d.ultimoUsoAt ? ` · Último uso ${formatearFechaHora(d.ultimoUsoAt)}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={revocandoId === d.id}
                  onClick={() => handleRevocar(d)}
                  aria-label={`Quitar ${d.nombreDispositivo}`}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Quitar</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        compatible && (
          <p className="text-xs text-ink-muted">
            Todavía no activaste el acceso biométrico en ningún dispositivo.
          </p>
        )
      )}
    </div>
  );
};
