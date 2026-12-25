export type EstadoPasoApertura = 'LISTO' | 'PENDIENTE' | 'ATENCION' | 'SIN_PERMISO';

/**
 * Desde octubre hasta diciembre sugiere preparar el ciclo siguiente;
 * el resto del año apunta al ciclo en curso.
 */
export function obtenerCicloObjetivoApertura(fecha: Date = new Date()): number {
  const anio = fecha.getFullYear();
  return fecha.getMonth() >= 9 ? anio + 1 : anio;
}

export function obtenerOpcionesCicloApertura(fecha: Date = new Date()): number[] {
  const anio = fecha.getFullYear();
  return [anio, anio + 1];
}

export function calcularProgresoApertura(estados: readonly EstadoPasoApertura[]): {
  totalHabilitados: number;
  completados: number;
  porcentaje: number;
} {
  const habilitados = estados.filter((e) => e !== 'SIN_PERMISO');
  const totalHabilitados = habilitados.length;
  const completados = habilitados.filter((e) => e === 'LISTO').length;
  const porcentaje =
    totalHabilitados > 0 ? Math.round((completados / totalHabilitados) * 100) : 0;
  return { totalHabilitados, completados, porcentaje };
}
