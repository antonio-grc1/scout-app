import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

export interface ControlesTextoFiltroUrl {
  /** Vuelca de inmediato el texto pendiente a la URL (p. ej. en `onBlur` antes de navegar). */
  onBlur: () => void;
  /** Limpia o sincroniza el estado local sin disparar otro `setSearchParams` (para limpiezas atómicas). */
  sincronizarLocal: (nuevoValor?: string) => void;
}

/**
 * Sincroniza un campo de búsqueda de texto con un parámetro de la URL sin lag al escribir:
 * mantiene estado local instantáneo, vuelca a la URL con debounce (`replace: true`) y en `onBlur`,
 * y reacciona a cambios externos de la URL (Atrás/Adelante, clic en el menú lateral o limpieza).
 */
export function useTextoFiltroUrl(
  paramKey: string,
  debounceMs = 180,
): [string, (nuevoValor: string) => void, ControlesTextoFiltroUrl] {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const urlValor = searchParams.get(paramKey) ?? '';

  const [valor, setValor] = useState<string>(urlValor);
  const valorRef = useRef<string>(valor);
  valorRef.current = valor;
  const ultimoEscritoRef = useRef<string>(urlValor);
  const timerRef = useRef<number | null>(null);
  const locationStateRef = useRef<unknown>(location.state);
  locationStateRef.current = location.state;

  const escribirEnUrl = useCallback(
    (texto: string) => {
      const normalizado = texto.trim();
      if (normalizado === ultimoEscritoRef.current) return;
      ultimoEscritoRef.current = normalizado;
      setSearchParams(
        (prev) => {
          const actual = prev.get(paramKey) ?? '';
          if (actual === normalizado) return prev;
          const next = new URLSearchParams(prev);
          if (normalizado) {
            next.set(paramKey, normalizado);
          } else {
            next.delete(paramKey);
          }
          return next;
        },
        { replace: true, state: locationStateRef.current },
      );
    },
    [paramKey, setSearchParams],
  );

  // Sincronización ante cambios externos de la URL (botón Atrás/Adelante, navegación desde sidebar, etc.)
  useEffect(() => {
    if (urlValor !== ultimoEscritoRef.current) {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      ultimoEscritoRef.current = urlValor;
      setValor(urlValor);
    }
  }, [urlValor]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const actualizar = useCallback(
    (nuevoValor: string) => {
      setValor(nuevoValor);
      valorRef.current = nuevoValor;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (nuevoValor === '') {
        escribirEnUrl('');
      } else {
        timerRef.current = window.setTimeout(() => {
          timerRef.current = null;
          escribirEnUrl(valorRef.current);
        }, debounceMs);
      }
    },
    [debounceMs, escribirEnUrl],
  );

  const onBlur = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    escribirEnUrl(valorRef.current);
  }, [escribirEnUrl]);

  const sincronizarLocal = useCallback((nuevoValor = '') => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    ultimoEscritoRef.current = nuevoValor.trim();
    valorRef.current = nuevoValor;
    setValor(nuevoValor);
  }, []);

  return [valor, actualizar, { onBlur, sincronizarLocal }];
}
