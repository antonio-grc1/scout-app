import { api } from '../api/client';

export type EstadoPreinscripcion =
  | 'NUEVA'
  | 'EN_LISTA_ESPERA'
  | 'CONTACTADA'
  | 'CONVERTIDA'
  | 'DESCARTADA';

export const ESTADO_PREINSCRIPCION_LABEL: Record<EstadoPreinscripcion, string> = {
  NUEVA: 'Nueva',
  EN_LISTA_ESPERA: 'Lista de espera',
  CONTACTADA: 'Contactada',
  CONVERTIDA: 'Alta realizada',
  DESCARTADA: 'Descartada',
};

export interface RamaPublicaInfo {
  id: number;
  nombre: string;
  edadMinima: number;
  edadMaxima: number;
}

export interface InfoPublicaPreinscripcion {
  cicloAnio: number;
  ramas: RamaPublicaInfo[];
}

export interface PreinscripcionPublicaPayload {
  nombre: string;
  apellido: string;
  dni?: string | null;
  fechaNacimiento: string;
  nombreResponsable: string;
  telefonoContacto: string;
  emailContacto?: string | null;
  observacionesFamilia?: string | null;
  sitioWeb?: string;
}

export interface PreinscripcionItem {
  id: number;
  nombre: string;
  apellido: string;
  dni: string | null;
  fechaNacimiento: string;
  nombreResponsable: string;
  telefonoContacto: string;
  emailContacto: string | null;
  ramaSugeridaId: number | null;
  unidadSugeridaId: number | null;
  observacionesFamilia: string | null;
  estado: EstadoPreinscripcion;
  notasInternas: string | null;
  usuarioCreadoId: number | null;
  gestionadoPorId: number | null;
  createdAt: string;
  updatedAt: string;
  ramaSugerida: RamaPublicaInfo | null;
  unidadSugerida: { id: number; nombre: string } | null;
  usuarioCreado: { id: number; dni: string; nombre: string; apellido: string } | null;
  gestionadoPor: { id: number; nombre: string; apellido: string } | null;
}

export interface ConvertirPreinscripcionPayload {
  dni: string;
  unidadId: number;
  rolId: number;
  soloEnviarPorCorreo?: boolean;
}

export interface ConvertirPreinscripcionRespuesta {
  preinscripcion: PreinscripcionItem;
  miembro: {
    id: number;
    dni: string;
    nombre: string;
    apellido: string;
    claveTemporal?: string;
    emailEnviado?: boolean;
  };
}

export async function obtenerInfoPublicaPreinscripcion(): Promise<InfoPublicaPreinscripcion> {
  const { data } = await api.get<InfoPublicaPreinscripcion>(
    '/miembros/preinscripciones/publico/info',
  );
  return data;
}

export async function enviarPreinscripcionPublica(
  payload: PreinscripcionPublicaPayload,
): Promise<{ id: number; recibido: boolean; ramaSugeridaNombre: string | null }> {
  const { data } = await api.post('/miembros/preinscripciones/publico', payload);
  return data;
}

export async function listarPreinscripciones(params?: {
  estado?: EstadoPreinscripcion;
  unidadId?: number;
}): Promise<PreinscripcionItem[]> {
  const { data } = await api.get<PreinscripcionItem[]>('/miembros/preinscripciones', { params });
  return Array.isArray(data) ? data : [];
}

export async function actualizarPreinscripcion(
  id: number,
  payload: {
    estado?: Exclude<EstadoPreinscripcion, 'CONVERTIDA'>;
    unidadSugeridaId?: number | null;
    notasInternas?: string | null;
    dni?: string | null;
  },
): Promise<PreinscripcionItem> {
  const { data } = await api.patch<PreinscripcionItem>(`/miembros/preinscripciones/${id}`, payload);
  return data;
}

export async function convertirPreinscripcion(
  id: number,
  payload: ConvertirPreinscripcionPayload,
): Promise<ConvertirPreinscripcionRespuesta> {
  const { data } = await api.post<ConvertirPreinscripcionRespuesta>(
    `/miembros/preinscripciones/${id}/convertir`,
    payload,
  );
  return data;
}

export async function eliminarPreinscripcion(id: number): Promise<void> {
  await api.delete(`/miembros/preinscripciones/${id}`);
}
