import { create } from 'zustand';
import { obtenerCicloAnioActual } from '../lib/formatters';
import { useAuthStore } from './authStore';

const CICLO_BASE_MINIMO = 2024;

/**
 * Devuelve la lista descendente de ciclos consultables: desde el año actual hacia atrás
 * hasta CICLO_BASE_MINIMO (o al menos los últimos 3 ciclos).
 */
export function obtenerCiclosDisponibles(cicloActual = obtenerCicloAnioActual()): number[] {
  const minimo = Math.min(CICLO_BASE_MINIMO, cicloActual - 2);
  const lista: number[] = [];
  for (let y = cicloActual; y >= minimo; y -= 1) {
    lista.push(y);
  }
  return lista;
}

/**
 * Ciclo que conviene preparar (copiar cobros y documentos del año anterior), o null si no hay nada
 * para hacer: desde octubre, el año que viene; antes, el actual solo si todavía está vacío.
 */
export function obtenerCicloAPreparar(cicloActualVacio: boolean, fecha: Date = new Date()): number | null {
  const actual = obtenerCicloAnioActual(fecha);
  if (cicloActualVacio) return actual;
  return fecha.getMonth() >= 9 ? actual + 1 : null;
}

interface CicloState {
  cicloAnio: number;
  setCicloAnio: (anio: number) => void;
  resetCicloAnio: () => void;
}

export const useCicloStore = create<CicloState>((set) => ({
  cicloAnio: obtenerCicloAnioActual(),
  setCicloAnio: (anio) => {
    const actual = obtenerCicloAnioActual();
    const minimo = Math.min(CICLO_BASE_MINIMO, actual - 2);
    const normalizado = Number.isInteger(anio)
      ? Math.max(minimo, Math.min(actual, anio))
      : actual;
    set({ cicloAnio: normalizado });
  },
  resetCicloAnio: () => set({ cicloAnio: obtenerCicloAnioActual() }),
}));

let ultimoUsuarioCicloId = useAuthStore.getState().usuario?.id ?? null;
useAuthStore.subscribe((state) => {
  const nextId = state.usuario?.id ?? null;
  if (nextId !== ultimoUsuarioCicloId) {
    ultimoUsuarioCicloId = nextId;
    useCicloStore.getState().resetCicloAnio();
  }
});

/**
 * Hook de lectura del ciclo operativo activo.
 * Cuando `esHistorico` es true, el usuario está consultando un ciclo anterior en modo solo lectura.
 */
export function useCicloActivo() {
  const cicloAnio = useCicloStore((s) => s.cicloAnio);
  const setCicloAnio = useCicloStore((s) => s.setCicloAnio);
  const resetCicloAnio = useCicloStore((s) => s.resetCicloAnio);
  const cicloActual = obtenerCicloAnioActual();
  const esHistorico = cicloAnio < cicloActual;
  return {
    cicloAnio,
    cicloActual,
    esHistorico,
    setCicloAnio,
    resetCicloAnio,
  };
}
