import type { SetURLSearchParams } from 'react-router-dom';

export interface EstadoRetornoLista {
  returnTo: string;
  returnLabel?: string;
}

export interface RetornoListaResuelto {
  to: string;
  label: string;
  esPersonalizado: boolean;
}

/** Valida que una ruta de retorno sea interna y no permita redirecciones abiertas. */
export function esRutaInternaSegura(ruta: unknown): ruta is string {
  if (typeof ruta !== 'string') return false;
  if (!ruta.startsWith('/')) return false;
  if (ruta.startsWith('//')) return false;
  if (ruta.includes('\\')) return false;
  return true;
}

/** Construye el `location.state` para regresar a una lista conservando sus filtros en la URL. */
export function crearEstadoRetornoLista(
  returnTo: string,
  returnLabel?: string,
): EstadoRetornoLista {
  const destinoSeguro = esRutaInternaSegura(returnTo) ? returnTo : '/';
  return returnLabel ? { returnTo: destinoSeguro, returnLabel } : { returnTo: destinoSeguro };
}

/** Extrae y valida el estado de retorno guardado en `location.state`. */
export function leerEstadoRetornoLista(state: unknown): EstadoRetornoLista | null {
  if (!state || typeof state !== 'object') return null;
  const raw = state as Record<string, unknown>;
  if (!esRutaInternaSegura(raw.returnTo)) return null;
  const returnLabel =
    typeof raw.returnLabel === 'string' && raw.returnLabel.trim().length > 0
      ? raw.returnLabel.trim()
      : undefined;
  return returnLabel ? { returnTo: raw.returnTo, returnLabel } : { returnTo: raw.returnTo };
}

/** Resuelve el destino y etiqueta de "Volver" desde `location.state` o usa un valor por defecto. */
export function resolverRetornoLista(
  state: unknown,
  fallbackTo: string,
  fallbackLabel: string,
): RetornoListaResuelto {
  const estado = leerEstadoRetornoLista(state);
  if (!estado) {
    return { to: fallbackTo, label: fallbackLabel, esPersonalizado: false };
  }
  return {
    to: estado.returnTo,
    label: estado.returnLabel || fallbackLabel,
    esPersonalizado: true,
  };
}

/**
 * Construye una URL relativa a partir de `pathname` + `searchParams`,
 * permitiendo omitir claves (p. ej. un drawer abierto) o aplicar valores pendientes.
 */
export function construirUrlLista(
  pathname: string,
  searchParams: URLSearchParams,
  overrides?: Record<string, string | null | undefined>,
  omitKeys?: readonly string[],
): string {
  const next = new URLSearchParams(searchParams);
  if (omitKeys) {
    for (const key of omitKeys) next.delete(key);
  }
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === null || value === undefined || value === '') {
        next.delete(key);
      } else {
        next.set(key, value);
      }
    }
  }
  const qs = next.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Quita uno o más parámetros de consulta de una URL relativa interna. */
export function quitarParamsDeUrl(url: string, keys: readonly string[]): string {
  if (!esRutaInternaSegura(url)) return '/';
  const idx = url.indexOf('?');
  if (idx === -1) return url;
  const pathname = url.slice(0, idx);
  const params = new URLSearchParams(url.slice(idx + 1));
  for (const key of keys) params.delete(key);
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

export function parsearEnteroPositivoParam(valor: string | null): number | null {
  if (!valor) return null;
  const parsed = Number(valor);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

export function parsearIdsParam(valor: string | null): number[] {
  if (!valor) return [];
  const vistos = new Set<number>();
  const resultado: number[] = [];
  for (const parte of valor.split(',')) {
    const num = Number(parte.trim());
    if (Number.isInteger(num) && num > 0 && !vistos.has(num)) {
      vistos.add(num);
      resultado.push(num);
    }
  }
  return resultado;
}

export function serializarIdsParam(ids: readonly number[]): string | null {
  const vistos = new Set<number>();
  const limpios: number[] = [];
  for (const id of ids) {
    if (Number.isInteger(id) && id > 0 && !vistos.has(id)) {
      vistos.add(id);
      limpios.push(id);
    }
  }
  return limpios.length > 0 ? limpios.join(',') : null;
}

export function parsearEnumParam<T extends string>(
  valor: string | null,
  validos: readonly T[],
  defecto: T,
): T {
  if (valor && (validos as readonly string[]).includes(valor)) {
    return valor as T;
  }
  return defecto;
}

export function actualizarSearchParams(
  setSearchParams: SetURLSearchParams,
  cambios: Record<string, string | null | undefined>,
  opciones?: { replace?: boolean; state?: unknown },
): void {
  setSearchParams(
    (prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(cambios)) {
        if (value === null || value === undefined || value === '') {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      }
      return next;
    },
    { replace: opciones?.replace ?? true, state: opciones?.state },
  );
}
