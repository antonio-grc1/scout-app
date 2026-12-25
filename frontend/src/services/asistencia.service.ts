import { api } from '../api/client';

export interface UnidadAsistencia {
  id: number;
  nombre: string;
  rama: { id: number; nombre: string } | null;
  /** Asignaciones activas en la sección. */
  miembros?: number;
  /** true si quien consulta tiene asignación en esa sección. */
  propia: boolean;
}

export interface PersonaGrilla {
  id: number;
  nombre: string;
  apellido: string;
  tipo: 'PROTAGONISTA' | 'EDUCADOR';
  /** Id del archivo de la foto de perfil; null = sin foto. */
  fotoArchivoId?: number | null;
  /** false = ya no está en la sección pero figura en días del rango. */
  actual: boolean;
}

export type EstadoAsistencia = 'PRESENTE' | 'AUSENTE' | 'AUSENTE_CON_AVISO';

export interface GrillaAsistencia {
  unidad: { id: number; nombre: string };
  desde: string;
  hasta: string;
  hoy: string;
  personas: PersonaGrilla[];
  /** Días con asistencia cargada; `registros` va de usuarioId a presente, `estados` a EstadoAsistencia. */
  reuniones: Array<{
    id: number;
    fecha: string;
    titulo: string | null;
    registros: Record<string, boolean>;
    estados?: Record<string, EstadoAsistencia>;
    motivos?: Record<string, string>;
  }>;
}

export interface MiAsistencia {
  anio: number;
  presentes: number;
  ausentes?: number;
  ausentesConAviso?: number;
  total: number;
  porcentaje: number | null;
  registros: Array<{
    fecha: string;
    unidad: string;
    titulo: string | null;
    presente: boolean;
    estado?: EstadoAsistencia;
    motivoAviso?: string | null;
    esFutura?: boolean;
  }>;
}

export const obtenerUnidadesAsistencia = async () =>
  (await api.get<UnidadAsistencia[]>('/asistencia/unidades')).data;

export const obtenerGrillaAsistencia = async (unidadId: number, desde: string, hasta: string) =>
  (await api.get<GrillaAsistencia>(`/asistencia/unidades/${unidadId}/grilla`, { params: { desde, hasta } })).data;

/** Cada fecha lleva título opcional y la lista completa de marcas; sin marcas ni título borra ese día. */
export const guardarGrillaAsistencia = async (
  unidadId: number,
  cambios: Array<{
    fecha: string;
    titulo?: string | null;
    registros: Array<{
      usuarioId: number;
      presente: boolean;
      estado?: EstadoAsistencia;
      motivoAviso?: string | null;
    }>;
  }>,
) =>
  (await api.put<{ guardados: number; borrados: number }>(`/asistencia/unidades/${unidadId}/grilla`, { cambios }, { timeout: 30000 }))
    .data;

export const avisarInasistencia = async (payload: {
  fecha: string;
  motivo?: string | null;
  usuarioId?: number;
  cancelar?: boolean;
}) => (await api.post('/asistencia/avisar-inasistencia', payload)).data;

export const obtenerMiAsistencia = async (anio?: number) =>
  (await api.get<MiAsistencia>('/asistencia/mia', { params: anio ? { anio } : undefined })).data;

export const obtenerAsistenciaMiembro = async (usuarioId: number, anio?: number) =>
  (
    await api.get<MiAsistencia>(`/asistencia/miembros/${usuarioId}`, {
      params: anio ? { anio } : undefined,
    })
  ).data;
