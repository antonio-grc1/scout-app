import { api } from '../api/client';

export type EstadoSeguimientoMorosidad =
  | 'SIN_GESTION'
  | 'CONTACTADO'
  | 'ACUERDO_PAGO'
  | 'EN_BECA'
  | 'RESUELTO';

export const ESTADO_SEGUIMIENTO_LABEL: Record<EstadoSeguimientoMorosidad, string> = {
  SIN_GESTION: 'Sin gestión',
  CONTACTADO: 'Contactado',
  ACUERDO_PAGO: 'Acuerdo de pago',
  EN_BECA: 'En beca',
  RESUELTO: 'Resuelto',
};

export interface UsuarioResumenTesoreria {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
}

export interface BecaMiembroItem {
  id: number;
  usuarioId: number;
  cicloAnio: number;
  porcentaje: number | string;
  aplicaACuotas: boolean;
  aplicaACampamentos: boolean;
  motivo: string | null;
  activa: boolean;
  otorgadaPorId: number | null;
  createdAt: string;
  updatedAt: string;
  usuario: UsuarioResumenTesoreria;
  otorgadaPor: { id: number; nombre: string; apellido: string } | null;
}

export interface SeguimientoMorosidadItem {
  id: number;
  usuarioId: number;
  cicloAnio: number;
  estado: EstadoSeguimientoMorosidad;
  nota: string | null;
  fechaCompromiso: string | null;
  responsableId: number | null;
  createdAt: string;
  updatedAt: string;
  usuario: UsuarioResumenTesoreria;
  responsable: { id: number; nombre: string; apellido: string } | null;
}

export interface GuardarBecaPayload {
  cicloAnio: number;
  porcentaje: number;
  aplicaACuotas: boolean;
  aplicaACampamentos: boolean;
  motivo?: string | null;
  activa?: boolean;
  recalcularCargosPendientes?: boolean;
}

export interface GuardarBecaRespuesta {
  beca: BecaMiembroItem;
  cargosRecalculados: number;
  montoLiberadoTotal: number;
}

export interface GuardarSeguimientoPayload {
  cicloAnio: number;
  estado: EstadoSeguimientoMorosidad;
  nota?: string | null;
  fechaCompromiso?: string | null;
}

export async function listarBecas(params: {
  cicloAnio: number;
  unidadId?: number;
  soloActivas?: boolean;
}): Promise<BecaMiembroItem[]> {
  const { data } = await api.get<BecaMiembroItem[]>('/tesoreria/becas', { params });
  return Array.isArray(data) ? data : [];
}

export async function guardarBeca(
  usuarioId: number,
  payload: GuardarBecaPayload,
): Promise<GuardarBecaRespuesta> {
  const { data } = await api.put<GuardarBecaRespuesta>(`/tesoreria/becas/${usuarioId}`, payload);
  return data;
}

export async function desactivarBeca(id: number): Promise<GuardarBecaRespuesta> {
  const { data } = await api.delete<GuardarBecaRespuesta>(`/tesoreria/becas/${id}`);
  return data;
}

export async function listarSeguimientosMorosidad(params: {
  cicloAnio: number;
  unidadId?: number;
  estado?: EstadoSeguimientoMorosidad;
}): Promise<SeguimientoMorosidadItem[]> {
  const { data } = await api.get<SeguimientoMorosidadItem[]>('/tesoreria/morosidad/seguimientos', {
    params,
  });
  return Array.isArray(data) ? data : [];
}

export async function guardarSeguimientoMorosidad(
  usuarioId: number,
  payload: GuardarSeguimientoPayload,
): Promise<SeguimientoMorosidadItem> {
  const { data } = await api.put<SeguimientoMorosidadItem>(
    `/tesoreria/morosidad/seguimientos/${usuarioId}`,
    payload,
  );
  return data;
}
