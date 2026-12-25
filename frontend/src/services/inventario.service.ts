import { api } from '../api/client';

export type EstadoElementoInventario = 'DISPONIBLE' | 'PRESTADO' | 'EN_REPARACION' | 'BAJA';
export type TipoNecesidadInventario = 'COMPRAR' | 'REPONER' | 'ARREGLAR';
export type PrioridadNecesidadInventario = 'BAJA' | 'MEDIA' | 'ALTA';
export type EstadoNecesidadInventario = 'PENDIENTE' | 'EN_PROGRESO' | 'RESUELTO';

export const ESTADO_ELEMENTO_LABEL: Record<EstadoElementoInventario, string> = {
  DISPONIBLE: 'Disponible',
  PRESTADO: 'Prestado',
  EN_REPARACION: 'En reparación',
  BAJA: 'Dado de baja',
};

export const TIPO_NECESIDAD_LABEL: Record<TipoNecesidadInventario, string> = {
  COMPRAR: 'Comprar',
  REPONER: 'Reponer',
  ARREGLAR: 'Arreglar',
};

export const PRIORIDAD_NECESIDAD_LABEL: Record<PrioridadNecesidadInventario, string> = {
  BAJA: 'Baja',
  MEDIA: 'Media',
  ALTA: 'Alta',
};

export const ESTADO_NECESIDAD_LABEL: Record<EstadoNecesidadInventario, string> = {
  PENDIENTE: 'Pendiente',
  EN_PROGRESO: 'En progreso',
  RESUELTO: 'Resuelto',
};

export const CATEGORIAS_INVENTARIO_SUGERIDAS = [
  'Carpas y Refugios',
  'Cocina',
  'Herramientas',
  'Botiquín',
  'Material de Juego',
  'Limpieza',
  'Otros',
] as const;

export interface UnidadInventario {
  id: number;
  nombre: string;
  tipo: string;
}

export interface ElementoInventarioItem {
  id: number;
  unidadId: number | null;
  nombre: string;
  categoria: string;
  cantidad: number;
  estado: EstadoElementoInventario;
  ubicacion: string | null;
  responsableId: number | null;
  responsableExterno: string | null;
  fechaDevolucionEstimada: string | null;
  observaciones: string | null;
  creadoPorId: number | null;
  createdAt: string;
  updatedAt: string;
  unidad: { id: number; nombre: string; tipo: string } | null;
  responsable: { id: number; nombre: string; apellido: string } | null;
  creadoPor: { id: number; nombre: string; apellido: string } | null;
  _count?: { necesidades: number };
}

export interface NecesidadInventarioItem {
  id: number;
  unidadId: number | null;
  elementoId: number | null;
  tipo: TipoNecesidadInventario;
  titulo: string;
  cantidad: number;
  prioridad: PrioridadNecesidadInventario;
  estado: EstadoNecesidadInventario;
  costoEstimado: number | string | null;
  notas: string | null;
  creadoPorId: number | null;
  resueltoPorId: number | null;
  resueltoAt: string | null;
  createdAt: string;
  updatedAt: string;
  unidad: { id: number; nombre: string; tipo: string } | null;
  elemento: { id: number; nombre: string; categoria: string } | null;
  creadoPor: { id: number; nombre: string; apellido: string } | null;
  resueltoPor: { id: number; nombre: string; apellido: string } | null;
}

export interface ElementoInventarioPayload {
  unidadId: number | null;
  nombre: string;
  categoria: string;
  cantidad: number;
  estado: EstadoElementoInventario;
  ubicacion?: string | null;
  responsableId?: number | null;
  responsableExterno?: string | null;
  fechaDevolucionEstimada?: string | null;
  observaciones?: string | null;
}

export interface NecesidadInventarioPayload {
  unidadId: number | null;
  elementoId?: number | null;
  tipo: TipoNecesidadInventario;
  titulo: string;
  cantidad: number;
  prioridad: PrioridadNecesidadInventario;
  estado?: EstadoNecesidadInventario;
  costoEstimado?: number | null;
  notas?: string | null;
}

export async function listarUnidadesInventario(): Promise<UnidadInventario[]> {
  const { data } = await api.get<UnidadInventario[]>('/inventario/unidades-accesibles');
  return Array.isArray(data) ? data : [];
}

export async function listarElementosInventario(params: {
  ambito?: 'GRUPO' | 'UNIDAD' | 'TODOS';
  unidadId?: number;
  estado?: EstadoElementoInventario;
  categoria?: string;
}): Promise<ElementoInventarioItem[]> {
  const { data } = await api.get<ElementoInventarioItem[]>('/inventario/elementos', { params });
  return Array.isArray(data) ? data : [];
}

export async function crearElementoInventario(
  payload: ElementoInventarioPayload,
): Promise<ElementoInventarioItem> {
  const { data } = await api.post<ElementoInventarioItem>('/inventario/elementos', payload);
  return data;
}

export async function actualizarElementoInventario(
  id: number,
  payload: Partial<ElementoInventarioPayload>,
): Promise<ElementoInventarioItem> {
  const { data } = await api.patch<ElementoInventarioItem>(`/inventario/elementos/${id}`, payload);
  return data;
}

export async function eliminarElementoInventario(id: number): Promise<void> {
  await api.delete(`/inventario/elementos/${id}`);
}

export async function listarNecesidadesInventario(params: {
  ambito?: 'GRUPO' | 'UNIDAD' | 'TODOS';
  unidadId?: number;
  tipo?: TipoNecesidadInventario;
  estado?: EstadoNecesidadInventario;
}): Promise<NecesidadInventarioItem[]> {
  const { data } = await api.get<NecesidadInventarioItem[]>('/inventario/necesidades', { params });
  return Array.isArray(data) ? data : [];
}

export async function crearNecesidadInventario(
  payload: NecesidadInventarioPayload,
): Promise<NecesidadInventarioItem> {
  const { data } = await api.post<NecesidadInventarioItem>('/inventario/necesidades', payload);
  return data;
}

export async function actualizarNecesidadInventario(
  id: number,
  payload: Partial<NecesidadInventarioPayload>,
): Promise<NecesidadInventarioItem> {
  const { data } = await api.patch<NecesidadInventarioItem>(
    `/inventario/necesidades/${id}`,
    payload,
  );
  return data;
}

export async function eliminarNecesidadInventario(id: number): Promise<void> {
  await api.delete(`/inventario/necesidades/${id}`);
}
