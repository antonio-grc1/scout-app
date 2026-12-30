import { api } from '../api/client';
import type {
  EstadoElementoInventario,
  PrioridadNecesidadInventario,
  TipoNecesidadInventario,
} from './inventario.service';

export type EstadoCicloPrograma = 'BORRADOR' | 'ACTIVO' | 'FINALIZADO';
export type EstadoPlanReunion = 'BORRADOR' | 'PLANIFICADA' | 'REALIZADA' | 'SUSPENDIDA';
export type ColorTipoActividad =
  | 'brand'
  | 'emerald'
  | 'sky'
  | 'violet'
  | 'amber'
  | 'rose'
  | 'neutral';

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

export const ESTADO_REUNION_LABEL: Record<EstadoPlanReunion, string> = {
  BORRADOR: 'Borrador',
  PLANIFICADA: 'Planificada',
  REALIZADA: 'Realizada',
  SUSPENDIDA: 'Suspendida',
};

export const COLOR_TIPO_ACTIVIDAD_LABEL: Record<ColorTipoActividad, string> = {
  brand: 'Ámbar',
  emerald: 'Verde',
  sky: 'Celeste',
  violet: 'Violeta',
  amber: 'Dorado',
  rose: 'Rojo',
  neutral: 'Gris',
};

export const COLOR_TIPO_ACTIVIDAD_OPTIONS: readonly ColorTipoActividad[] = [
  'brand',
  'emerald',
  'sky',
  'violet',
  'amber',
  'rose',
  'neutral',
];

export const COLOR_TIPO_BADGE_CLASS: Record<ColorTipoActividad, string> = {
  brand: 'bg-brand-soft text-brand-soft-ink border border-brand/30',
  emerald:
    'bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700',
  sky: 'bg-sky-100 text-sky-900 border border-sky-300 dark:bg-sky-950/70 dark:text-sky-200 dark:border-sky-700',
  violet:
    'bg-violet-100 text-violet-900 border border-violet-300 dark:bg-violet-950/70 dark:text-violet-200 dark:border-violet-700',
  amber:
    'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700',
  rose: 'bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-950/70 dark:text-rose-200 dark:border-rose-700',
  neutral: 'bg-paper-2 text-ink-2 border border-rule',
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

export const DURACION_PRESETS = [10, 15, 20, 30, 45, 60, 90, 120] as const;

export interface TipoActividadProgramaItem {
  id: number;
  unidadId: number;
  nombre: string;
  color: ColorTipoActividad;
}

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
  tiposActividad: TipoActividadProgramaItem[];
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
  reunionesRealizadas: number;
  totalBloques: number;
  puedeEditar: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CicloCalendarioPropioItem {
  id: number;
  titulo: string;
  estado: EstadoCicloPrograma;
  fechaInicio: string;
  fechaFin: string;
  marcoSimbolico: string | null;
}

export interface ReunionCalendarioPropioItem {
  id: number;
  cicloProgramaId: number;
  cicloTitulo: string;
  cicloEstado: EstadoCicloPrograma;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  titulo: string | null;
  estado: EstadoPlanReunion;
  lugar: string | null;
  objetivoReunion: string | null;
  materialesTraerFamilias: string | null;
  bloquesCount: number;
  duracionTotalMinutos: number;
}

export interface CalendarioPropioProgramaResponse {
  unidadId: number;
  puedeEditar: boolean;
  ciclos: CicloCalendarioPropioItem[];
  reuniones: ReunionCalendarioPropioItem[];
}

export interface BloqueProgramaItem {
  id: number;
  planReunionId: number;
  orden: number;
  tipo: TipoBloquePrograma;
  tipoPersonalizadoId: number | null;
  tipoPersonalizado: {
    id: number;
    nombre: string;
    color: ColorTipoActividad;
  } | null;
  titulo: string;
  descripcion: string | null;
  duracionMinutos: number;
  responsableId: number | null;
  responsable: { id: number; nombre: string; apellido: string } | null;
  responsables: Array<{ id: number; nombre: string; apellido: string }>;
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
  titulo: string | null;
  estado: EstadoPlanReunion;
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

export interface DuplicarCicloProgramaPayload {
  titulo: string;
  cicloAnio: number;
  fechaInicio: string;
  fechaFin: string;
  copiarBloques?: boolean;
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
  titulo?: string | null;
  estado?: EstadoPlanReunion;
  objetivoReunion?: string | null;
  lugar?: string | null;
  materialesTraerFamilias?: string | null;
  evaluacion?: string | null;
}

export interface BloqueProgramaPayload {
  tipo?: TipoBloquePrograma;
  tipoPersonalizadoId?: number | null;
  titulo: string;
  descripcion?: string | null;
  duracionMinutos: number;
  responsableId?: number | null;
  responsablesIds?: number[];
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

export const crearTipoActividadPrograma = async (
  unidadId: number,
  payload: { nombre: string; color: ColorTipoActividad },
): Promise<TipoActividadProgramaItem> => {
  const { data } = await api.post(`/programa/unidades/${unidadId}/tipos-actividad`, payload);
  return data;
};

export const actualizarTipoActividadPrograma = async (
  id: number,
  payload: { nombre?: string; color?: ColorTipoActividad },
): Promise<TipoActividadProgramaItem> => {
  const { data } = await api.patch(`/programa/tipos-actividad/${id}`, payload);
  return data;
};

export const eliminarTipoActividadPrograma = async (id: number) => {
  const { data } = await api.delete(`/programa/tipos-actividad/${id}`);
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

export const duplicarCicloPrograma = async (id: number, payload: DuplicarCicloProgramaPayload) => {
  const { data } = await api.post(`/programa/ciclos/${id}/duplicar`, payload);
  return data as { id: number; reunionesGeneradas: number };
};

export const actualizarCicloPrograma = async (
  id: number,
  payload: ActualizarCicloProgramaPayload,
) => {
  const { data } = await api.patch(`/programa/ciclos/${id}`, payload);
  return data;
};

export const obtenerCalendarioPropioPrograma = async (
  unidadId: number,
  cicloAnio?: number,
): Promise<CalendarioPropioProgramaResponse> => {
  const { data } = await api.get(`/programa/unidades/${unidadId}/calendario`, {
    params: cicloAnio !== undefined ? { cicloAnio } : undefined,
  });
  return data;
};

export const eliminarCicloPrograma = async (id: number) => {
  const { data } = await api.delete(`/programa/ciclos/${id}`);
  return data;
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

export const cargarPlantillaBaseReunion = async (id: number) => {
  const { data } = await api.post(`/programa/reuniones/${id}/cargar-plantilla-base`);
  return data as { ok: boolean; agregadas: number };
};

export const copiarBloquesReunion = async (reunionDestinoId: number, reunionOrigenId: number) => {
  const { data } = await api.post(`/programa/reuniones/${reunionDestinoId}/copiar-bloques`, {
    reunionOrigenId,
  });
  return data as { ok: boolean; copiadas: number };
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

export const duplicarBloquePrograma = async (bloqueId: number) => {
  const { data } = await api.post(`/programa/bloques/${bloqueId}/duplicar`);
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
