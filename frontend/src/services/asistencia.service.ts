import { api } from '../api/client';

export interface UnidadAsistencia {
  id: number;
  nombre: string;
  rama: { id: number; nombre: string } | null;
}

export interface PlanillaAsistencia {
  unidad: { id: number; nombre: string };
  fecha: string;
  reunionId: number | null;
  tomadaPor: { nombre: string; apellido: string } | null;
  miembros: Array<{ id: number; nombre: string; apellido: string; presente: boolean | null }>;
}

export interface ResumenAsistencia {
  unidad: { id: number; nombre: string };
  desde: string;
  hasta: string;
  reuniones: Array<{ id: number; fecha: string; presentes: number; total: number }>;
  miembros: Array<{
    id: number;
    nombre: string;
    apellido: string;
    presentes: number;
    total: number;
    porcentaje: number | null;
  }>;
}

export interface MiAsistencia {
  anio: number;
  presentes: number;
  total: number;
  porcentaje: number | null;
  registros: Array<{ fecha: string; unidad: string; presente: boolean }>;
}

export const obtenerUnidadesAsistencia = async () =>
  (await api.get<UnidadAsistencia[]>('/asistencia/unidades')).data;

export const obtenerPlanillaAsistencia = async (unidadId: number, fecha: string) =>
  (await api.get<PlanillaAsistencia>(`/asistencia/unidades/${unidadId}/planilla`, { params: { fecha } })).data;

export const obtenerResumenAsistencia = async (unidadId: number) =>
  (await api.get<ResumenAsistencia>(`/asistencia/unidades/${unidadId}/resumen`)).data;

export const guardarAsistencia = async (
  unidadId: number,
  fecha: string,
  registros: Array<{ usuarioId: number; presente: boolean }>,
) => (await api.put(`/asistencia/unidades/${unidadId}/reuniones`, { fecha, registros })).data;

export const eliminarReunionAsistencia = async (reunionId: number) =>
  (await api.delete(`/asistencia/reuniones/${reunionId}`)).data;

export const obtenerMiAsistencia = async () => (await api.get<MiAsistencia>('/asistencia/mia')).data;
