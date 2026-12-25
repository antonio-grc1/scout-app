import { api } from '../api/client';
import { DURACION_SIN_CONEXION_MS, guardarEnCache } from '../lib/offlineCache';

export interface MiCredencialScout {
  usuarioId: number;
  nombre: string;
  apellido: string;
  dni: string;
  activo: boolean;
  tipoMiembro: string;
  fotoArchivoId: number | null;
  unidadNombre: string | null;
  ramaNombre: string | null;
  rolNombre: string | null;
  cicloAnio: number;
  grupoSanguineo: string | null;
  obraSocial: string | null;
  fichaValidada: boolean;
  estadoFicha: string;
  emitidaEn: string;
  tokenQr: string;
}

export interface ResultadoVerificacionCredencial {
  valida: boolean;
  motivo: string | null;
  cicloAnio: number | null;
  fueraDeAlcance: boolean;
  miembro: {
    id: number;
    nombre: string;
    apellido: string;
    activo: boolean;
    tipoMiembro: string;
    fotoArchivoId: number | null;
    unidadNombre: string | null;
    ramaNombre: string | null;
    rolNombre: string | null;
    dni: string | null;
    fichaValidada: boolean | null;
    estadoFicha: string | null;
    grupoSanguineo: string | null;
  } | null;
}

export async function obtenerMiCredencial(): Promise<MiCredencialScout> {
  const res = await api.get<MiCredencialScout>('/miembros/mi-credencial');
  if (res.data) {
    guardarEnCache('/miembros/mi-credencial', undefined, res.data, {
      duracionMs: DURACION_SIN_CONEXION_MS,
    });
  }
  return res.data;
}

export async function verificarCredencialQr(
  tokenQr: string,
): Promise<ResultadoVerificacionCredencial> {
  const res = await api.post<ResultadoVerificacionCredencial>('/miembros/credencial/verificar', {
    tokenQr,
  });
  return res.data;
}
