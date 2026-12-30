import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { enviarAsistenciaPendiente, useAsistenciaPendienteStore } from '../core/offline/asistenciaPendiente';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { useToastStore } from '../store/toastStore';

/** Con señal muy mala el teléfono cree que está conectado: no avisa cuando vuelve, hay que reintentar. */
const REINTENTO_MS = 60_000;

export const actualizarConsultasAsistencia = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({
    predicate: (q) =>
      [
        'asistencia-grilla',
        'asistencia-miembro',
        'asistencia-mia',
        'programa-ciclos',
        'programa-ciclo',
        'programa-calendario',
      ].includes(String(q.queryKey[0])),
  });

/** Envía sola la asistencia tomada sin señal: al recuperarla, al volver a entrar o al abrir la app. */
export function useEnviarAsistenciaPendiente(): void {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const usuarioId = useAuthStore((s) =>
    s.autenticado && !s.requiereCambioClave ? (s.usuario?.id ?? null) : null,
  );
  const hayParaEnviar = useAsistenciaPendienteStore((s) =>
    s.items.some((p) => p.ownerUserId === usuarioId && !p.problema),
  );
  const habilitado = isOnline && usuarioId !== null && hayParaEnviar;

  useEffect(() => {
    if (!habilitado) return;
    const enviar = () =>
      void enviarAsistenciaPendiente({ alEnviar: () => actualizarConsultasAsistencia(queryClient) })
        .then(({ enviados, conProblema }) => {
          const { mostrarToast } = useToastStore.getState();
          if (conProblema > 0) {
            mostrarToast('Hay asistencia tomada sin señal para revisar: entrá a Asistencia.', 'advertencia');
          } else if (enviados > 0) {
            mostrarToast('Se envió la asistencia que habías tomado sin señal.', 'exito');
          }
        })
        .catch(() => {
          // Sigue sin señal: queda guardada y se reintenta.
        });
    enviar();
    const reintento = setInterval(enviar, REINTENTO_MS);
    return () => clearInterval(reintento);
  }, [habilitado, usuarioId, queryClient]);
}
