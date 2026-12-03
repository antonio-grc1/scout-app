import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export type OrigenCalendario =
  | 'ACTIVIDAD'
  | 'CAMPAMENTO'
  | 'CAMPAMENTO_LIMITE'
  | 'EVENTO'
  | 'VENCIMIENTO_CUOTA'
  | 'CUMPLEANOS';

export type CategoriaFeedCalendario =
  | 'ACTIVIDAD'
  | 'CAMPAMENTO'
  | 'EVENTO'
  | 'CUMPLEANOS'
  | 'VENCIMIENTO_CUOTA';

export type AlcanceCumpleanosCalendario = 'NADIE' | 'PROPIO' | 'UNIDAD' | 'GLOBAL';
export type ModoCumpleanosUsuario = 'NADIE' | 'PROPIO' | 'UNIDAD' | 'SECCIONES' | 'GLOBAL';

export interface ConfiguracionCalendario {
  alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario;
  alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario;
  alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario;
  mostrarEdadAProtagonistas: boolean;
}

export interface UnidadCumpleanosOpcion {
  id: number;
  nombre: string;
  tipo: 'SECCION_RAMA' | 'JEFATURA' | 'SIN_RAMA_APOYO';
  ramaNombre: string | null;
}

export interface PreferenciaCumpleanosUsuario {
  modo: ModoCumpleanosUsuario | null;
  modoEfectivo: ModoCumpleanosUsuario;
  modoPorDefecto: AlcanceCumpleanosCalendario;
  unidadIds: number[];
  unidadesDisponibles: UnidadCumpleanosOpcion[];
}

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
  categorias: CategoriaFeedCalendario[];
  puedeVerCumpleanos: boolean;
  puedeVerEventos: boolean;
  puedeVerVencimientos: boolean;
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
  /** Solo al crear: avisar a los destinatarios. */
  notificarAviso?: boolean;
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
  incluirCumpleanos?: boolean;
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

export async function obtenerConfiguracionCalendario(): Promise<ConfiguracionCalendario> {
  const res = await api.get<ConfiguracionCalendario>('/calendario/configuracion');
  return res.data;
}

export async function actualizarConfiguracionCalendario(
  payload: Partial<ConfiguracionCalendario>,
): Promise<ConfiguracionCalendario> {
  const res = await api.patch<ConfiguracionCalendario>('/calendario/configuracion', payload);
  return res.data;
}

export async function obtenerPreferenciaCumpleanos(): Promise<PreferenciaCumpleanosUsuario> {
  const res = await api.get<PreferenciaCumpleanosUsuario>('/calendario/preferencias-cumpleanos');
  return res.data;
}

export async function actualizarPreferenciaCumpleanos(payload: {
  modo: ModoCumpleanosUsuario | null;
  unidadIds?: number[];
}): Promise<PreferenciaCumpleanosUsuario> {
  const res = await api.patch<PreferenciaCumpleanosUsuario>(
    '/calendario/preferencias-cumpleanos',
    payload,
  );
  return res.data;
}

export async function obtenerSuscripcionCalendario(): Promise<EstadoSuscripcionCalendario> {
  const res = await api.get<EstadoSuscripcionCalendario>('/calendario/suscripcion');
  return res.data;
}

export async function activarSuscripcionCalendario(
  opts: { regenerar?: boolean; categorias?: CategoriaFeedCalendario[] } = {},
): Promise<EstadoSuscripcionCalendario> {
  const res = await api.post<EstadoSuscripcionCalendario>('/calendario/suscripcion', opts);
  return res.data;
}

export async function actualizarSuscripcionCalendario(
  categorias: CategoriaFeedCalendario[],
): Promise<EstadoSuscripcionCalendario> {
  const res = await api.patch<EstadoSuscripcionCalendario>('/calendario/suscripcion', {
    categorias,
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
  void queryClient.invalidateQueries({ queryKey: ['calendario-configuracion'] });
  void queryClient.invalidateQueries({ queryKey: ['calendario-preferencias-cumpleanos'] });
  void queryClient.invalidateQueries({ queryKey: ['calendario-suscripcion'] });
}
