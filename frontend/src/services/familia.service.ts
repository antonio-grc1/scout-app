import { api } from '../api/client';

export interface CampamentoMiFamilia {
  inscripcionId: number;
  campamentoId: number;
  titulo: string;
  lugar: string;
  fechaInicio: string;
  fechaFin: string;
  fechaLimiteConfirmacion: string | null;
  costoBase: number;
  estadoInscripcion: 'PENDIENTE' | 'CONFIRMADO' | 'NO_ASISTE' | 'CANCELADO';
  limiteVencido: boolean;
  puedeConfirmar: boolean;
  puedeCancelar: boolean;
}

export interface IntegranteMiFamilia {
  id: number;
  nombre: string;
  apellido: string;
  dni: string;
  fotoArchivoId: number | null;
  unidadNombre: string | null;
  rolNombre: string | null;
  esPropio: boolean;
  saldoVencido: number;
  saldoProximo: number;
  saldoAFavor: number;
  cargosVencidosIds: number[];
  estadoFicha: string;
  campamentos: CampamentoMiFamilia[];
  asistenciaResumen: {
    presentes: number;
    total: number;
  };
}

export interface AvisoMiFamilia {
  id: number;
  titulo: string;
  prioridad: 'NORMAL' | 'IMPORTANTE' | 'URGENTE';
  createdAt: string;
  unidadNombre: string | null;
  paraNombres: string[];
}

export interface ResumenMiFamilia {
  grupoFamiliar: {
    id: number;
    nombreFamilia: string;
    porcentajeDescuentoHermanos: number;
    protagonistasActivos: number;
    aplicaDescuentoHermanos: boolean;
  };
  actorEsAdulto: boolean;
  cicloAnio: number;
  totales: {
    saldoVencido: number;
    saldoProximo: number;
    saldoAFavor: number;
    cargosVencidosIds: number[];
    legajosPendientes: number;
    campamentosSinConfirmar: number;
    avisosSinLeer: number;
  };
  integrantes: IntegranteMiFamilia[];
  avisosRecientes: AvisoMiFamilia[];
}

export async function obtenerResumenMiFamilia(cicloAnio?: number): Promise<ResumenMiFamilia | null> {
  const { data } = await api.get<ResumenMiFamilia | null>('/miembros/mi-familia/resumen', {
    params: cicloAnio ? { cicloAnio } : undefined,
  });
  return data ?? null;
}
