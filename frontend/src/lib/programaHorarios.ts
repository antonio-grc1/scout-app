export interface BloqueHorarioInput {
  id: number;
  duracionMinutos: number;
}

export interface BloqueHorarioCalculado {
  id: number;
  horaInicio: string;
  horaFin: string;
  duracionMinutos: number;
}

export interface CronogramaCalculado {
  porBloque: Map<number, BloqueHorarioCalculado>;
  totalMinutos: number;
  horaCierre: string;
}

export function horaAMinutos(hhmm: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 14 * 60 + 30;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutosAHora(totalMinutos: number): string {
  const norm = ((totalMinutos % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calcularCronogramaBloques(
  horaInicio: string,
  bloques: readonly BloqueHorarioInput[],
): CronogramaCalculado {
  const porBloque = new Map<number, BloqueHorarioCalculado>();
  let cursor = horaAMinutos(horaInicio);
  let totalMinutos = 0;

  for (const b of bloques) {
    const dur = Math.max(1, Math.round(b.duracionMinutos || 0));
    const inicio = minutosAHora(cursor);
    cursor += dur;
    totalMinutos += dur;
    const fin = minutosAHora(cursor);
    porBloque.set(b.id, {
      id: b.id,
      horaInicio: inicio,
      horaFin: fin,
      duracionMinutos: dur,
    });
  }

  return {
    porBloque,
    totalMinutos,
    horaCierre: minutosAHora(cursor),
  };
}

export function listarSabadosEnRango(fechaInicioIso: string, fechaFinIso: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicioIso) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFinIso)) {
    return [];
  }
  if (fechaInicioIso > fechaFinIso) return [];
  const DIA_MS = 86_400_000;
  const inicio = Date.parse(`${fechaInicioIso}T00:00:00Z`);
  const fin = Date.parse(`${fechaFinIso}T00:00:00Z`);
  const dow = new Date(inicio).getUTCDay();
  let cursor = inicio + ((6 - dow + 7) % 7) * DIA_MS;
  const res: string[] = [];
  while (cursor <= fin) {
    res.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 7 * DIA_MS;
  }
  return res;
}

export function formatearDuracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
