import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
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

function cacheKeyRecurso(id: number): string {
  return `${window.location.origin}/__biblioteca_offline/${id}`;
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
  return res.data;
}

export async function eliminarRecursoBiblioteca(id: number) {
  const res = await api.delete(`/biblioteca/${id}`);
  await quitarRecursoDeCacheOffline(id);
  return res.data;
}

export async function obtenerBlobRecursoBiblioteca(id: number): Promise<Blob> {
  // Primero intentar desde caché offline local si existe (permite abrir sin señal)
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
      const cached = await cache.match(cacheKeyRecurso(id));
      if (cached) return await cached.blob();
    } catch {
      // continuar con red
    }
  }
  const res = await api.get<Blob>(`/biblioteca/${id}/archivo`, { responseType: 'blob' });
  return res.data;
}

export async function guardarRecursoEnCacheOffline(id: number, mimeType: string): Promise<void> {
  if (typeof caches === 'undefined') {
    throw new Error('Este navegador no soporta guardado local sin conexión.');
  }
  const res = await api.get<Blob>(`/biblioteca/${id}/archivo`, { responseType: 'blob' });
  const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
  await cache.put(
    cacheKeyRecurso(id),
    new Response(res.data, { headers: { 'Content-Type': mimeType } }),
  );
}

export async function quitarRecursoDeCacheOffline(id: number): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
    await cache.delete(cacheKeyRecurso(id));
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
  try {
    const cache = await caches.open(CACHE_BIBLIOTECA_NAME);
    const keys = await cache.keys();
    for (const req of keys) {
      const m = /\/__biblioteca_offline\/(\d+)$/.exec(req.url);
      if (m) ids.add(Number(m[1]));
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
