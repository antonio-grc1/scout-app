import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export type EstadoHitoProgreso = 'PENDIENTE' | 'EN_PROGRESO' | 'LOGRADO';

export const AREAS_CRECIMIENTO_SUGERIDAS = [
  'Corporalidad',
  'Creatividad',
  'Carácter',
  'Afectividad',
  'Sociabilidad',
  'Espiritualidad',
] as const;

export interface HitoProgresoMiembro {
  id: number;
  titulo: string;
  areaCrecimiento: string | null;
  descripcion: string | null;
  orden: number;
  estado: EstadoHitoProgreso;
  fechaLogro: string | null;
  observaciones: string | null;
  validadoPor: { id: number; nombre: string; apellido: string } | null;
}

export interface EtapaProgresoMiembro {
  id: number;
  nombre: string;
  descripcion: string | null;
  orden: number;
  color: string | null;
  totalHitos: number;
  logrados: number;
  enProgreso: number;
  porcentaje: number;
  hitos: HitoProgresoMiembro[];
}

export interface RamaProgresoMiembro {
  ramaId: number;
  ramaNombre: string;
  esActual: boolean;
  totalHitos: number;
  logrados: number;
  enProgreso: number;
  porcentaje: number;
  etapas: EtapaProgresoMiembro[];
}

export interface RespuestaProgresoMiembro {
  usuarioId: number;
  ramaActual: { id: number; nombre: string } | null;
  puedeEditar: boolean;
  resumenActual: {
    totalHitos: number;
    logrados: number;
    enProgreso: number;
    porcentaje: number;
  };
  ramas: RamaProgresoMiembro[];
}

export interface HitoCatalogoProgresion {
  id: number;
  etapaId: number;
  titulo: string;
  areaCrecimiento: string | null;
  descripcion: string | null;
  orden: number;
  activo: boolean;
}

export interface EtapaCatalogoProgresion {
  id: number;
  ramaId: number;
  nombre: string;
  descripcion: string | null;
  orden: number;
  color: string | null;
  activa: boolean;
  hitos: HitoCatalogoProgresion[];
}

export interface RamaCatalogoProgresion {
  id: number;
  nombre: string;
  ordenProgresion: number;
  activa: boolean;
  puedeEditar: boolean;
  etapasProgresion: EtapaCatalogoProgresion[];
}

export interface CartaMiembroEstado {
  cartaNumero: number;
  elegida: boolean;
  notas: string | null;
  updatedAt: string;
}

export interface DesafioCartaEstado {
  cartaNumero: number;
  desafioCodigo: string;
  cumplidoPorMiembro: boolean;
  fechaCumplido: string | null;
  validadoPor: { id: number; nombre: string; apellido: string } | null;
  fechaValidacion: string | null;
}

export interface RespuestaCartasMiembro {
  usuarioId: number;
  esPropio: boolean;
  puedeEditar: boolean;
  puedeValidar: boolean;
  cartas: CartaMiembroEstado[];
  desafios: DesafioCartaEstado[];
}

export async function obtenerProgresoMiembro(
  usuarioId: number,
): Promise<RespuestaProgresoMiembro> {
  const { data } = await api.get<RespuestaProgresoMiembro>(`/progresion/miembros/${usuarioId}`);
  return data;
}

export async function actualizarProgresoHito(
  usuarioId: number,
  hitoId: number,
  payload: {
    estado: EstadoHitoProgreso;
    fechaLogro?: string | null;
    observaciones?: string | null;
  },
) {
  const { data } = await api.put(`/progresion/miembros/${usuarioId}/hitos/${hitoId}`, payload);
  return data;
}

export async function listarCatalogoProgresion(params?: {
  ramaId?: number;
  incluirInactivas?: boolean;
}): Promise<RamaCatalogoProgresion[]> {
  const qs = new URLSearchParams();
  if (params?.ramaId) qs.set('ramaId', String(params.ramaId));
  if (params?.incluirInactivas) qs.set('incluirInactivas', 'true');
  const sufijo = qs.toString() ? `?${qs.toString()}` : '';
  const { data } = await api.get<RamaCatalogoProgresion[]>(`/progresion/catalogo${sufijo}`);
  return Array.isArray(data) ? data : [];
}

export async function crearEtapaProgresion(payload: {
  ramaId: number;
  nombre: string;
  descripcion?: string | null;
  orden?: number;
  color?: string | null;
}) {
  const { data } = await api.post('/progresion/etapas', payload);
  return data;
}

export async function editarEtapaProgresion(
  id: number,
  payload: {
    nombre?: string;
    descripcion?: string | null;
    orden?: number;
    color?: string | null;
    activa?: boolean;
  },
) {
  const { data } = await api.patch(`/progresion/etapas/${id}`, payload);
  return data;
}

export async function eliminarEtapaProgresion(id: number) {
  const { data } = await api.delete(`/progresion/etapas/${id}`);
  return data;
}

export async function crearHitoProgresion(payload: {
  etapaId: number;
  titulo: string;
  areaCrecimiento?: string | null;
  descripcion?: string | null;
  orden?: number;
}) {
  const { data } = await api.post('/progresion/hitos', payload);
  return data;
}

export async function editarHitoProgresion(
  id: number,
  payload: {
    titulo?: string;
    areaCrecimiento?: string | null;
    descripcion?: string | null;
    orden?: number;
    activo?: boolean;
  },
) {
  const { data } = await api.patch(`/progresion/hitos/${id}`, payload);
  return data;
}

export async function eliminarHitoProgresion(id: number) {
  const { data } = await api.delete(`/progresion/hitos/${id}`);
  return data;
}

export async function obtenerCartasMiembro(
  usuarioId: number,
): Promise<RespuestaCartasMiembro> {
  const { data } = await api.get<RespuestaCartasMiembro>(
    `/progresion/miembros/${usuarioId}/cartas`,
  );
  return data;
}

export async function actualizarCartaMiembro(
  usuarioId: number,
  cartaNumero: number,
  payload: { elegida?: boolean; notas?: string | null },
): Promise<CartaMiembroEstado> {
  const { data } = await api.put<CartaMiembroEstado>(
    `/progresion/miembros/${usuarioId}/cartas/${cartaNumero}`,
    payload,
  );
  return data;
}

export async function actualizarDesafioCarta(
  usuarioId: number,
  cartaNumero: number,
  desafioCodigo: string,
  payload: { cumplido?: boolean; validado?: boolean },
): Promise<DesafioCartaEstado> {
  const { data } = await api.put<DesafioCartaEstado>(
    `/progresion/miembros/${usuarioId}/cartas/${cartaNumero}/desafios/${encodeURIComponent(desafioCodigo)}`,
    payload,
  );
  return data;
}

export function invalidarProgresionQueries(queryClient: QueryClient, usuarioId?: number) {
  void queryClient.invalidateQueries({ queryKey: ['progresion-catalogo'] });
  if (usuarioId) {
    void queryClient.invalidateQueries({ queryKey: ['progresion-miembro', usuarioId] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-cartas', usuarioId] });
  } else {
    void queryClient.invalidateQueries({ queryKey: ['progresion-miembro'] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-cartas'] });
  }
}
