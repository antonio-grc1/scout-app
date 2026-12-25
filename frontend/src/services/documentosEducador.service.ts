import { api } from '../api/client';

export type TipoDocumentoEducador =
  | 'ANTECEDENTES_PENALES'
  | 'APTO_FISICO'
  | 'RCP_PRIMEROS_AUXILIOS'
  | 'FORMACION_SCOUT'
  | 'CARNET_CONDUCIR'
  | 'OTRO';

export type EstadoDocumentoEducadorCalculado =
  | 'VENCIDO'
  | 'POR_VENCER'
  | 'VIGENTE'
  | 'EN_TRAMITE';

export const TIPO_DOC_EDUCADOR_LABEL: Record<TipoDocumentoEducador, string> = {
  ANTECEDENTES_PENALES: 'Antecedentes penales',
  APTO_FISICO: 'Apto físico',
  RCP_PRIMEROS_AUXILIOS: 'RCP / Primeros auxilios',
  FORMACION_SCOUT: 'Formación scout',
  CARNET_CONDUCIR: 'Carnet de conducir',
  OTRO: 'Otro',
};

export const ESTADO_DOC_EDUCADOR_LABEL: Record<EstadoDocumentoEducadorCalculado, string> = {
  VENCIDO: 'Vencido',
  POR_VENCER: 'Por vencer',
  VIGENTE: 'Vigente',
  EN_TRAMITE: 'En trámite',
};

export interface EducadorResumenDoc {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
}

export interface DocumentoEducadorItem {
  id: number;
  usuarioId: number;
  tipo: TipoDocumentoEducador;
  titulo: string;
  fechaEmision: string | null;
  fechaVencimiento: string | null;
  enTramite: boolean;
  archivoId: number | null;
  observaciones: string | null;
  registradoPorId: number | null;
  createdAt: string;
  updatedAt: string;
  estadoCalculado: EstadoDocumentoEducadorCalculado;
  diasRestantes: number | null;
  tieneArchivo: boolean;
  archivoNombre: string | null;
  usuario: EducadorResumenDoc;
  registradoPor: { id: number; nombre: string; apellido: string } | null;
}

export interface ArchivoUploadPayload {
  nombreOriginal: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
  contenidoBase64: string;
}

export interface CrearDocumentoEducadorPayload {
  usuarioId?: number;
  tipo: TipoDocumentoEducador;
  titulo: string;
  fechaEmision?: string | null;
  fechaVencimiento?: string | null;
  enTramite: boolean;
  observaciones?: string | null;
  archivo?: ArchivoUploadPayload;
}

export interface ActualizarDocumentoEducadorPayload {
  tipo?: TipoDocumentoEducador;
  titulo?: string;
  fechaEmision?: string | null;
  fechaVencimiento?: string | null;
  enTramite?: boolean;
  observaciones?: string | null;
  archivo?: ArchivoUploadPayload;
  eliminarArchivo?: boolean;
}

export async function listarDocumentosEducador(params?: {
  usuarioId?: number;
  unidadId?: number;
  tipo?: TipoDocumentoEducador;
  estado?: 'TODOS' | EstadoDocumentoEducadorCalculado;
}): Promise<DocumentoEducadorItem[]> {
  const { data } = await api.get<DocumentoEducadorItem[]>('/legajos/educadores-docs', { params });
  return Array.isArray(data) ? data : [];
}

export async function listarEducadoresParaDocs(): Promise<EducadorResumenDoc[]> {
  const { data } = await api.get<EducadorResumenDoc[]>('/legajos/educadores-docs/educadores');
  return Array.isArray(data) ? data : [];
}

export async function crearDocumentoEducador(
  payload: CrearDocumentoEducadorPayload,
): Promise<DocumentoEducadorItem> {
  const { data } = await api.post<DocumentoEducadorItem>('/legajos/educadores-docs', payload);
  return data;
}

export async function actualizarDocumentoEducador(
  id: number,
  payload: ActualizarDocumentoEducadorPayload,
): Promise<DocumentoEducadorItem> {
  const { data } = await api.patch<DocumentoEducadorItem>(
    `/legajos/educadores-docs/${id}`,
    payload,
  );
  return data;
}

export async function eliminarDocumentoEducador(id: number): Promise<void> {
  await api.delete(`/legajos/educadores-docs/${id}`);
}

export async function descargarArchivoDocumentoEducador(id: number): Promise<Blob> {
  const { data } = await api.get<Blob>(`/legajos/educadores-docs/${id}/archivo`, {
    responseType: 'blob',
  });
  return data;
}
