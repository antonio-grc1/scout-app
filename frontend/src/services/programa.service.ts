import { api } from '../api/client';
import type {
  EstadoElementoInventario,
  PrioridadNecesidadInventario,
  TipoNecesidadInventario,
} from './inventario.service';

export type EstadoCicloPrograma = 'BORRADOR' | 'ACTIVO' | 'FINALIZADO';
export type TipoBloquePrograma =
  | 'APERTURA'
  | 'JUEGO'
  | 'TECNICA'
  | 'REFLEXION'
  | 'SERVICIO'
  | 'TALLER'
  | 'CIERRE'
  | 'OTRO';

export const ESTADO_CICLO_LABEL: Record<EstadoCicloPrograma, string> = {
  BORRADOR: 'Borrador',
  ACTIVO: 'Activo',
  FINALIZADO: 'Finalizado',
};

export const TIPO_BLOQUE_LABEL: Record<TipoBloquePrograma, string> = {
  APERTURA: 'Apertura',
  JUEGO: 'Juego',
  TECNICA: 'Técnica scout',
  REFLEXION: 'Reflexión / Espiritualidad',
  SERVICIO: 'Servicio',
  TALLER: 'Taller',
  CIERRE: 'Cierre',
  OTRO: 'Otro',
};

export const TIPO_BLOQUE_OPTIONS: readonly TipoBloquePrograma[] = [
  'APERTURA',
  'JUEGO',
  'TECNICA',
  'REFLEXION',
  'SERVICIO',
  'TALLER',
  'CIERRE',
  'OTRO',
];

export interface UnidadProgramaItem {
  id: number;
  nombre: string;
  tipo: string;
  ramaId: number | null;
  ramaNombre: string | null;
  puedeEditar: boolean;
}

export interface EducadorPickerItem {
  id: number;
  nombre: string;
  apellido: string;
}

export interface ElementoInventarioPickerItem {
  id: number;
  unidadId: number | null;
  nombre: string;
  categoria: string;
  cantidad: number;
  estado: EstadoElementoInventario;
}

export interface RecursoBibliotecaPickerItem {
  id: number;
  titulo: string;
  categoria: string;
  tipo: 'ARCHIVO' | 'ENLACE';
  urlExterna: string | null;
  archivoId: number | null;
  unidadId: number | null;
}

export interface HitoProgresionPickerItem {
  id: number;
  titulo: string;
  areaCrecimiento: string | null;
  etapa: { id: number; nombre: string; color: string | null; orden: number };
}

export interface RecursosIntegracionPrograma {
  educadores: EducadorPickerItem[];
  elementosInventario: ElementoInventarioPickerItem[];
  recursosBiblioteca: RecursoBibliotecaPickerItem[];
  hitosProgresion: HitoProgresionPickerItem[];
}

export interface CicloProgramaResumen {
  id: number;
  unidadId: number;
  unidad: { id: number; nombre: string; tipo: string };
  cicloAnio: number;
  titulo: string;
  objetivo: string;
  marcoSimbolico: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: EstadoCicloPrograma;
  creadoPor: { id: number; nombre: string; apellido: string } | null;
  totalReuniones: number;
  publicadasCalendario: number;
  totalBloques: number;
  puedeEditar: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BloqueProgramaItem {
  id: number;
  planReunionId: number;
  orden: number;
  tipo: TipoBloquePrograma;
  titulo: string;
  descripcion: string | null;
  duracionMinutos: number;
  responsableId: number | null;
  responsable: { id: number; nombre: string; apellido: string } | null;
  encargadosTexto: string | null;
  materialesTexto: string | null;
  elementoInventarioId: number | null;
  elementoInventario: {
    id: number;
    nombre: string;
    categoria: string;
    cantidad: number;
    estado: EstadoElementoInventario;
    unidadId: number | null;
  } | null;
  recursoBibliotecaId: number | null;
  recursoBiblioteca: {
    id: number;
    titulo: string;
    categoria: string;
    tipo: 'ARCHIVO' | 'ENLACE';
    urlExterna: string | null;
    archivoId: number | null;
  } | null;
  hitoProgresionId: number | null;
  hitoProgresion: {
    id: number;
    titulo: string;
    areaCrecimiento: string | null;
    etapa: { id: number; nombre: string; color: string | null };
  } | null;
}

export interface PlanReunionItem {
  id: number;
  cicloProgramaId: number;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  titulo: string;
  objetivoReunion: string | null;
  lugar: string | null;
  materialesTraerFamilias: string | null;
  evaluacion: string | null;
  actividadCalendarioId: number | null;
  actividadCalendario: {
    id: number;
    titulo: string;
    fechaInicio: string;
    fechaFin: string | null;
  } | null;
  bloques: BloqueProgramaItem[];
}

export interface CicloProgramaDetalle {
  id: number;
  unidadId: number;
  unidad: {
    id: number;
    nombre: string;
    tipo: string;
    ramaId: number | null;
    rama: { id: number; nombre: string } | null;
  };
  cicloAnio: number;
  titulo: string;
  objetivo: string;
  marcoSimbolico: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado: EstadoCicloPrograma;
  creadoPor: { id: number; nombre: string; apellido: string } | null;
  puedeEditar: boolean;
  reuniones: PlanReunionItem[];
}

export interface CrearCicloProgramaPayload {
  unidadId: number;
  cicloAnio: number;
  titulo: string;
  objetivo: string;
  marcoSimbolico?: string | null;
  fechaInicio: string;
  fechaFin: string;
  estado?: EstadoCicloPrograma;
  generarSabados?: boolean;
  horaInicioDefecto?: string;
  horaFinDefecto?: string;
  lugarDefecto?: string | null;
}

export interface ActualizarCicloProgramaPayload {
  titulo?: string;
  objetivo?: string;
  marcoSimbolico?: string | null;
  fechaInicio?: string;
  fechaFin?: string;
  estado?: EstadoCicloPrograma;
}

export interface PlanReunionPayload {
  fecha: string;
  horaInicio?: string;
  horaFin?: string;
  titulo: string;
  objetivoReunion?: string | null;
  lugar?: string | null;
  materialesTraerFamilias?: string | null;
  evaluacion?: string | null;
}

export interface BloqueProgramaPayload {
  tipo?: TipoBloquePrograma;
  titulo: string;
  descripcion?: string | null;
  duracionMinutos: number;
  responsableId?: number | null;
  encargadosTexto?: string | null;
  materialesTexto?: string | null;
  elementoInventarioId?: number | null;
  recursoBibliotecaId?: number | null;
  hitoProgresionId?: number | null;
}

export interface MandarBloqueInventarioPayload {
  ambito: 'GRUPO' | 'SECCION';
  tipo: TipoNecesidadInventario;
  titulo: string;
  cantidad: number;
  prioridad: PrioridadNecesidadInventario;
  notas?: string | null;
}

export interface AvisarFamiliasReunionPayload {
  destinatarioTipo: 'TODOS' | 'PROTAGONISTAS';
  titulo: string;
  mensaje: string;
  enviarPush?: boolean;
  enviarEmail?: boolean;
}

export const listarUnidadesPrograma = async (): Promise<UnidadProgramaItem[]> => {
  const { data } = await api.get('/programa/unidades');
  return data;
};

export const obtenerRecursosIntegracionPrograma = async (
  unidadId: number,
): Promise<RecursosIntegracionPrograma> => {
  const { data } = await api.get(`/programa/unidades/${unidadId}/recursos-integracion`);
  return data;
};

export const listarCiclosPrograma = async (params: {
  unidadId?: number;
  cicloAnio?: number;
}): Promise<CicloProgramaResumen[]> => {
  const { data } = await api.get('/programa/ciclos', { params });
  return data;
};

export const obtenerCicloPrograma = async (id: number): Promise<CicloProgramaDetalle> => {
  const { data } = await api.get(`/programa/ciclos/${id}`);
  return data;
};

export const crearCicloPrograma = async (payload: CrearCicloProgramaPayload) => {
  const { data } = await api.post('/programa/ciclos', payload);
  return data as { id: number; reunionesGeneradas: number };
};

export const actualizarCicloPrograma = async (
  id: number,
  payload: ActualizarCicloProgramaPayload,
) => {
  const { data } = await api.patch(`/programa/ciclos/${id}`, payload);
  return data;
};

export const eliminarCicloPrograma = async (id: number) => {
  const { data } = await api.delete(`/programa/ciclos/${id}`);
  return data;
};

export const publicarCicloEnCalendario = async (id: number) => {
  const { data } = await api.post(`/programa/ciclos/${id}/publicar-calendario`);
  return data as { publicadas: number; actualizadas: number; total: number };
};

export const crearReunionPrograma = async (cicloId: number, payload: PlanReunionPayload) => {
  const { data } = await api.post(`/programa/ciclos/${cicloId}/reuniones`, payload);
  return data as PlanReunionItem;
};

export const actualizarReunionPrograma = async (
  id: number,
  payload: Partial<PlanReunionPayload>,
) => {
  const { data } = await api.patch(`/programa/reuniones/${id}`, payload);
  return data as PlanReunionItem;
};

export const eliminarReunionPrograma = async (id: number) => {
  const { data } = await api.delete(`/programa/reuniones/${id}`);
  return data;
};

export const publicarReunionEnCalendario = async (id: number) => {
  const { data } = await api.post(`/programa/reuniones/${id}/publicar-calendario`);
  return data as { accion: 'CREADA' | 'ACTUALIZADA'; actividadCalendario: { id: number } };
};

export const avisarFamiliasReunion = async (
  id: number,
  payload: AvisarFamiliasReunionPayload,
) => {
  const { data } = await api.post(`/programa/reuniones/${id}/avisar-familias`, payload);
  return data as { id: number; totalDestinatarios: number };
};

export const crearBloquePrograma = async (reunionId: number, payload: BloqueProgramaPayload) => {
  const { data } = await api.post(`/programa/reuniones/${reunionId}/bloques`, payload);
  return data as BloqueProgramaItem;
};

export const actualizarBloquePrograma = async (
  id: number,
  payload: Partial<BloqueProgramaPayload>,
) => {
  const { data } = await api.patch(`/programa/bloques/${id}`, payload);
  return data as BloqueProgramaItem;
};

export const eliminarBloquePrograma = async (id: number) => {
  const { data } = await api.delete(`/programa/bloques/${id}`);
  return data;
};

export const reordenarBloquesPrograma = async (reunionId: number, ordenIds: number[]) => {
  const { data } = await api.post(`/programa/reuniones/${reunionId}/bloques/reordenar`, {
    ordenIds,
  });
  return data;
};

export const mandarBloqueAInventario = async (
  bloqueId: number,
  payload: MandarBloqueInventarioPayload,
) => {
  const { data } = await api.post(`/programa/bloques/${bloqueId}/mandar-a-inventario`, payload);
  return data;
};
