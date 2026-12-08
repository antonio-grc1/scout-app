import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { obtenerGeneracionCache } from '../lib/offlineCache';
import { useAuthStore } from '../store/authStore';
import type { ArchivoAdjuntoPreparado } from '../utils/prepararArchivoAdjunto';

export type CategoriaRecurso =
  | 'EQUIPO_CAMPAMENTO'
  | 'REGLAMENTO'
  | 'PEDAGOGICO'
  | 'CANCIONERO'
  | 'AUTORIZACIONES'
  | 'OTRO';

export type TipoRecurso = 'ARCHIVO' | 'ENLACE';
export type DestinatarioRecurso = 'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES';

export interface RecursoBibliotecaItem {
  id: number;
  titulo: string;
  descripcion: string | null;
  categoria: CategoriaRecurso;
  tipo: TipoRecurso;
  archivoId: number | null;
  urlExterna: string | null;
  unidadId: number | null;
  destinatarioTipo: DestinatarioRecurso;
  destacadoOffline: boolean;
  createdAt: string;
  updatedAt: string;
  archivo: {
    id: number;
    nombreOriginal: string;
    mimeType: string;
    tamanoBytes: number;
  } | null;
  unidad: { id: number; nombre: string } | null;
  creadoPor: { id: number; nombre: string; apellido: string };
  puedeEditar: boolean;
}

export const CATEGORIA_RECURSO_LABELS: Record<CategoriaRecurso, string> = {
  EQUIPO_CAMPAMENTO: 'Equipo de campamento',
  REGLAMENTO: 'Reglamento',
  PEDAGOGICO: 'Material pedagógico',
  CANCIONERO: 'Cancionero',
  AUTORIZACIONES: 'Autorizaciones',
  OTRO: 'Otros recursos',
};

const CACHE_BIBLIOTECA_NAME = 'scout-biblioteca-offline-v1';

function usuarioIdCacheActual(): string {
  const id = useAuthStore.getState().usuario?.id;
  return typeof id === 'number' && Number.isFinite(id) ? String(id) : 'anon';
}

function cacheKeyRecurso(id: number, usuarioId?: string | number | null): string {
  const uid =
    usuarioId !== undefined && usuarioId !== null && usuarioId !== ''
      ? String(usuarioId)
      : usuarioIdCacheActual();
  return `${window.location.origin}/__biblioteca_offline/u_${uid}/${id}`;
}

/**
 * Pasa a la clave por usuario los documentos guardados con la clave vieja (sin usuario). Son de quien
 * tiene la sesión abierta: la caché se borra al cerrar sesión o entrar con otra cuenta.
 */
async function migrarClavesViejas(cache: Cache, uid: string): Promise<void> {
  if (uid === 'anon') return;
  for (const req of await cache.keys()) {
    const m = /\/__biblioteca_offline\/(\d+)$/.exec(req.url);
    if (!m) continue;
    const nueva = cacheKeyRecurso(Number(m[1]), uid);
    const guardado = await cache.match(req.url);
    if (guardado && !(await cache.match(nueva))) await cache.put(nueva, guardado);
    await cache.delete(req.url);
  }
}

export async function listarRecursosBiblioteca(params?: {
  categoria?: CategoriaRecurso;
  unidadId?: number;
  q?: string;
}): Promise<RecursoBibliotecaItem[]> {
  const res = await api.get<RecursoBibliotecaItem[]>('/biblioteca', { params });
  return Array.isArray(res.data) ? res.data : [];
}

export async function crearRecursoBiblioteca(payload: {
  titulo: string;
  descripcion?: string | null;
  categoria: CategoriaRecurso;
  tipo: TipoRecurso;
  urlExterna?: string | null;
  archivo?: Pick<ArchivoAdjuntoPreparado, 'nombreOriginal' | 'mimeType' | 'contenidoBase64'> | null;
  unidadId?: number | null;
  destinatarioTipo: DestinatarioRecurso;
  destacadoOffline: boolean;
}) {
  const res = await api.post<RecursoBibliotecaItem>('/biblioteca', payload);
  return res.data;
}

export async function editarRecursoBiblioteca(
  id: number,
  payload: {
    titulo?: string;
    descripcion?: string | null;
    categoria?: CategoriaRecurso;
    urlExterna?: string | null;
    archivo?: Pick<ArchivoAdjuntoPreparado, 'nombreOriginal' | 'mimeType' | 'contenidoBase64'>;
    unidadId?: number | null;
    destinatarioTipo?: DestinatarioRecurso;
    destacadoOffline?: boolean;
  },
) {
  const res = await api.patch<RecursoBibliotecaItem>(`/biblioteca/${id}`, payload);
  if (payload.archivo) {
    await quitarRecursoDeCacheOffline(id);
  }
  return res.data;
}

export async function eliminarRecursoBiblioteca(id: number) {
  const res = await api.delete(`/biblioteca/${id}`);
  await quitarRecursoDeCacheOffline(id);
  return res.data;
}

export async function obtenerBlobRecursoBiblioteca(id: number): Promise<Blob> {
  const uid = usuarioIdCacheActual();
  const leerDeCache = async (): Promise<Blob | null> => {
    if (typeof caches === 'undefined') return null;
    try {
      const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
      await migrarClavesViejas(cache, uid);
      const cached = await cache.match(cacheKeyRecurso(id, uid));
      return cached ? await cached.blob() : null;
    } catch {
      return null;
    }
  };

  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (!online) {
    const cachedBlob = await leerDeCache();
    if (cachedBlob) return cachedBlob;
  }

  try {
    const res = await api.get<Blob>(`/biblioteca/${id}/archivo`, { responseType: 'blob' });
    return res.data;
  } catch (err) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status === 401 || status === 403 || status === 404) {
      throw err;
    }
    const cachedBlob = await leerDeCache();
    if (cachedBlob) return cachedBlob;
    throw err;
  }
}

export async function guardarRecursoEnCacheOffline(id: number, mimeType: string): Promise<void> {
  if (typeof caches === 'undefined') {
    throw new Error('Este navegador no soporta guardado local sin conexión.');
  }
  const uid = useAuthStore.getState().usuario?.id ?? null;
  const gen = obtenerGeneracionCache();
  const res = await api.get<Blob>(`/biblioteca/${id}/archivo`, { responseType: 'blob' });
  if (useAuthStore.getState().usuario?.id !== uid || obtenerGeneracionCache() !== gen) {
    return;
  }
  const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
  if (useAuthStore.getState().usuario?.id !== uid || obtenerGeneracionCache() !== gen) {
    return;
  }
  await cache.put(
    cacheKeyRecurso(id, uid ?? 'anon'),
    new Response(res.data, { headers: { 'Content-Type': mimeType } }),
  );
}

export async function quitarRecursoDeCacheOffline(id: number): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
    await cache.delete(cacheKeyRecurso(id));
    await cache.delete(`${window.location.origin}/__biblioteca_offline/${id}`);
  } catch {
    // ignorar
  }
}

/**
 * Borra los documentos guardados sin conexión. Se llama al cerrar sesión o cambiar de usuario:
 * pueden ser recursos solo para educadores y no deben quedar para quien use el dispositivo después.
 */
export async function limpiarCacheBiblioteca(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(CACHE_BIBLIOTECA_NAME);
  } catch {
    // ignorar
  }
}

export async function listarIdsCacheadosOffline(): Promise<Set<number>> {
  const ids = new Set<number>();
  if (typeof caches === 'undefined') return ids;
  const uid = usuarioIdCacheActual();
  const prefijo = `/__biblioteca_offline/u_${uid}/`;
  try {
    const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
    await migrarClavesViejas(cache, uid);
    const keys = await cache.keys();
    for (const req of keys) {
      const idx = req.url.indexOf(prefijo);
      if (idx === -1) continue;
      const idNum = Number(req.url.slice(idx + prefijo.length));
      if (Number.isInteger(idNum) && idNum > 0) ids.add(idNum);
    }
  } catch {
    // ignorar
  }
  return ids;
}

export function esRecursoImagen(recurso: RecursoBibliotecaItem): boolean {
  return (
    recurso.tipo === 'ARCHIVO' &&
    recurso.archivo !== null &&
    recurso.archivo.mimeType.startsWith('image/')
  );
}

export function separarRecursosBiblioteca(recursos: RecursoBibliotecaItem[]): {
  imagenes: RecursoBibliotecaItem[];
  documentos: RecursoBibliotecaItem[];
} {
  const imagenes: RecursoBibliotecaItem[] = [];
  const documentos: RecursoBibliotecaItem[] = [];
  for (const recurso of recursos) {
    if (esRecursoImagen(recurso)) {
      imagenes.push(recurso);
    } else {
      documentos.push(recurso);
    }
  }
  return { imagenes, documentos };
}

export function bibliotecaArchivoBlobQueryKey(
  usuarioId: number | undefined,
  recursoId: number,
  archivoId: number,
) {
  return ['biblioteca-archivo-blob', usuarioId ?? null, recursoId, archivoId] as const;
}

export function invalidarBibliotecaQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['biblioteca'] });
}
