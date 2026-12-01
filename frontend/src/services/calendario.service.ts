import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export type OrigenCalendario =
  | 'ACTIVIDAD'
  | 'CAMPAMENTO'
  | 'CAMPAMENTO_LIMITE'
  | 'EVENTO'
  | 'VENCIMIENTO_CUOTA';

export type TipoActividadCalendario =
  | 'REUNION_ESPECIAL'
  | 'SALIDA'
  | 'CEREMONIA'
  | 'REUNION_FAMILIAS'
  | 'OTRO';

export type DestinatarioCalendarioTipo = 'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES';

export interface ItemCalendario {
  id: string;
  entidadId: number;
  origen: OrigenCalendario;
  subtipo: string;
  titulo: string;
  descripcion: string | null;
  fechaInicio: string;
  fechaFin: string | null;
  fechaInicioLocal: string;
  fechaFinLocal: string;
  todoElDia: boolean;
  lugar: string | null;
  unidadId: number | null;
  unidadNombre: string | null;
  destinatarioTipo: DestinatarioCalendarioTipo | null;
  rutaInterna: string | null;
  puedeEditar: boolean;
}

export interface RespuestaCalendario {
  desde: string;
  hasta: string;
  items: ItemCalendario[];
}

export interface EstadoSuscripcionCalendario {
  activo: boolean;
  url: string | null;
  urlWebcal: string | null;
  urlGoogleCalendar: string | null;
}

export interface PayloadActividadCalendario {
  titulo: string;
  descripcion?: string | null;
  tipo: TipoActividadCalendario;
  fechaInicio: string;
  fechaFin?: string | null;
  todoElDia: boolean;
  lugar?: string | null;
  unidadId?: number | null;
  destinatarioTipo: DestinatarioCalendarioTipo;
}

export const TIPO_ACTIVIDAD_LABELS: Record<TipoActividadCalendario, string> = {
  REUNION_ESPECIAL: 'Reunión especial',
  SALIDA: 'Salida / Excursión',
  CEREMONIA: 'Ceremonia',
  REUNION_FAMILIAS: 'Reunión de familias',
  OTRO: 'Otra actividad',
};

export async function obtenerCalendario(params: {
  desde: string;
  hasta: string;
  unidadId?: number;
  incluirVencimientos?: boolean;
}): Promise<RespuestaCalendario> {
  const res = await api.get<RespuestaCalendario>('/calendario', { params });
  return res.data;
}

export async function crearActividadCalendario(payload: PayloadActividadCalendario) {
  const res = await api.post('/calendario/actividades', payload);
  return res.data;
}

export async function editarActividadCalendario(
  id: number,
  payload: Partial<PayloadActividadCalendario>,
) {
  const res = await api.patch(`/calendario/actividades/${id}`, payload);
  return res.data;
}

export async function eliminarActividadCalendario(id: number) {
  const res = await api.delete(`/calendario/actividades/${id}`);
  return res.data;
}

export async function obtenerSuscripcionCalendario(): Promise<EstadoSuscripcionCalendario> {
  const res = await api.get<EstadoSuscripcionCalendario>('/calendario/suscripcion');
  return res.data;
}

export async function activarSuscripcionCalendario(
  regenerar = false,
): Promise<EstadoSuscripcionCalendario> {
  const res = await api.post<EstadoSuscripcionCalendario>('/calendario/suscripcion', {
    regenerar,
  });
  return res.data;
}

export async function revocarSuscripcionCalendario(): Promise<EstadoSuscripcionCalendario> {
  const res = await api.delete<EstadoSuscripcionCalendario>('/calendario/suscripcion');
  return res.data;
}

export function invalidarCalendarioQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['calendario'] });
  void queryClient.invalidateQueries({ queryKey: ['inicio-calendario'] });
}
