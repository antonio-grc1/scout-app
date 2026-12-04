import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Estado para una URL `blob:` (vista previa de un PDF, por ejemplo). Al reemplazarla, borrarla o
 * desmontar el componente libera la anterior: cada vista previa retenía el PDF entero en memoria
 * hasta cerrar la pestaña.
 */
export function useBlobUrl(): [string | null, (url: string | null) => void] {
  const [url, setUrlEstado] = useState<string | null>(null);
  const actual = useRef<string | null>(null);

  const setUrl = useCallback((nueva: string | null) => {
    const previa = actual.current;
    actual.current = nueva;
    setUrlEstado(nueva);
    if (previa && previa !== nueva && previa.startsWith('blob:')) URL.revokeObjectURL(previa);
  }, []);

  useEffect(
    () => () => {
      if (actual.current?.startsWith('blob:')) URL.revokeObjectURL(actual.current);
      actual.current = null;
    },
    [],
  );

  return [url, setUrl];
}
