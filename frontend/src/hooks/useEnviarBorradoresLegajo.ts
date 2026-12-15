import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { sincronizarBorradoresLegajoLocales } from '../core/offline/campamentoSync';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { useToastStore } from '../store/toastStore';

/** Pantallas con el formulario del legajo: ahí el borrador puede estar en edición y tiene su propio botón. */
const RUTAS_CON_FORMULARIO = ['/mi-espacio', '/legajos/completar'];

/**
 * Envía solos los legajos guardados sin conexión al recuperar señal, al volver a entrar o al abrir
 * la app. Los que ya existen en el servidor no se tocan: quedan en el cartel de Inicio.
 */
export function useEnviarBorradoresLegajo(): void {
  const queryClient = useQueryClient();
  const { pathname } = useLocation();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const usuarioId = useAuthStore((s) =>
    s.autenticado && !s.requiereCambioClave ? (s.usuario?.id ?? null) : null,
  );
  const habilitado = isOnline && usuarioId !== null && !RUTAS_CON_FORMULARIO.includes(pathname);

  useEffect(() => {
    if (!habilitado) return;
    void sincronizarBorradoresLegajoLocales(usuarioId, { soloNuevos: true })
      .then(({ sincronizados }) => {
        if (sincronizados === 0) return;
        useToastStore
          .getState()
          .mostrarToast(
            sincronizados === 1
              ? 'Se envió la ficha que habías guardado sin conexión.'
              : `Se enviaron ${sincronizados} fichas que habías guardado sin conexión.`,
            'exito',
          );
        const afectadas = ['borradores-legajo', 'inicio-personal', 'legajos-entregas'];
        return queryClient.invalidateQueries({
          predicate: (q) => afectadas.includes(String(q.queryKey[0])),
        });
      })
      .catch(() => {
        // Se cortó la señal: los borradores siguen guardados y se reintenta al recuperarla.
      });
  }, [habilitado, usuarioId, queryClient]);
}
