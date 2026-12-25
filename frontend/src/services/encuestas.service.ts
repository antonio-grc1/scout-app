import { api } from '../api/client';

export type EstadoEncuesta = 'ABIERTA' | 'CERRADA';
export type DestinatarioEncuestaTipo = 'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES';

export interface EncuestaOpcionItem {
  id: number;
  texto: string;
  orden: number;
  votosCount: number;
  votantes?: Array<{ id: number; nombre: string; apellido: string }>;
}

export interface EncuestaItem {
  id: number;
  titulo: string;
  descripcion: string | null;
  unidadId: number | null;
  unidad: { id: number; nombre: string } | null;
  destinatarioTipo: DestinatarioEncuestaTipo;
  permiteMultiples: boolean;
  anonima: boolean;
  estado: EstadoEncuesta;
  fechaCierre: string | null;
  creadoPorId: number;
  creadoPor: { id: number; nombre: string; apellido: string } | null;
  createdAt: string;
  updatedAt: string;
  estaCerrada: boolean;
  puedeVotar: boolean;
  puedeGestionar: boolean;
  totalVotantes: number;
  misOpcionesIds: number[];
  opciones: EncuestaOpcionItem[];
}

export interface CrearEncuestaPayload {
  titulo: string;
  descripcion?: string | null;
  unidadId: number | null;
  destinatarioTipo: DestinatarioEncuestaTipo;
  permiteMultiples: boolean;
  anonima: boolean;
  fechaCierre?: string | null;
  opciones: string[];
  notificarAviso: boolean;
}

export async function listarEncuestas(params?: {
  estado?: 'ABIERTA' | 'CERRADA' | 'TODAS';
  unidadId?: number;
}): Promise<EncuestaItem[]> {
  const { data } = await api.get<EncuestaItem[]>('/avisos/encuestas', { params });
  return Array.isArray(data) ? data : [];
}

export async function crearEncuesta(payload: CrearEncuestaPayload): Promise<EncuestaItem> {
  const { data } = await api.post<EncuestaItem>('/avisos/encuestas', payload);
  return data;
}

export async function votarEncuesta(
  encuestaId: number,
  opcionesIds: number[],
): Promise<EncuestaItem> {
  const { data } = await api.post<EncuestaItem>(`/avisos/encuestas/${encuestaId}/votar`, {
    opcionesIds,
  });
  return data;
}

export async function cambiarEstadoEncuesta(
  encuestaId: number,
  estado: EstadoEncuesta,
): Promise<EncuestaItem> {
  const { data } = await api.patch<EncuestaItem>(`/avisos/encuestas/${encuestaId}/estado`, {
    estado,
  });
  return data;
}

export async function eliminarEncuesta(encuestaId: number): Promise<void> {
  await api.delete(`/avisos/encuestas/${encuestaId}`);
}
