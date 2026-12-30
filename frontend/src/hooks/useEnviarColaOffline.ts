import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  sincronizarColaOperacionesOffline,
  useColaOperacionesOfflineStore,
} from '../core/offline/colaOperacionesOffline';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { useToastStore } from '../store/toastStore';

const REINTENTO_MS = 60_000;

export function useEnviarColaOffline(): void {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const usuarioId = useAuthStore((s) =>
    s.autenticado && !s.requiereCambioClave ? (s.usuario?.id ?? null) : null,
  );
  const hayPendientes = useColaOperacionesOfflineStore((s) =>
    s.items.some((x) => x.ownerUserId === usuarioId && !x.errorRechazo),
  );
  const habilitado = isOnline && usuarioId !== null && hayPendientes;

  useEffect(() => {
    if (!habilitado) return;
    const enviar = () =>
      void sincronizarColaOperacionesOffline({
        alEnviar: (tipos) => {
          if (tipos.includes('CAMPAMENTO_CHECKIN') || tipos.includes('CAMPAMENTO_RETIRO')) {
            void queryClient.invalidateQueries({ queryKey: ['campamentos'] });
            void queryClient.invalidateQueries({ queryKey: ['campamento-detalle'] });
          }
          if (tipos.includes('NOTA_MIEMBRO')) {
            void queryClient.invalidateQueries({ queryKey: ['miembros-notas'] });
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('scout:notas-sincronizadas'));
            }
          }
          if (tipos.includes('GASTO_EFECTIVO')) {
            void queryClient.invalidateQueries({ queryKey: ['tesoreria-gastos'] });
            void queryClient.invalidateQueries({ queryKey: ['tesoreria-cuentas'] });
          }
        },
      })
        .then(({ enviados, conError }) => {
          const { mostrarToast } = useToastStore.getState();
          if (enviados > 0) {
            mostrarToast(
              enviados === 1
                ? 'Se sincronizó 1 cambio guardado sin señal.'
                : `Se sincronizaron ${enviados} cambios guardados sin señal.`,
              'exito',
            );
          }
          if (conError > 0) {
            mostrarToast(
              'Uno o más cambios guardados sin señal fueron rechazados por el servidor.',
              'advertencia',
            );
          }
        })
        .catch(() => {
          // Queda en cola para reintentar.
        });

    enviar();
    const timer = setInterval(enviar, REINTENTO_MS);
    return () => clearInterval(timer);
  }, [habilitado, usuarioId, queryClient]);
}
