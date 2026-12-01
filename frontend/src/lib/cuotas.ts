/**
 * Deuda vencida vs. cuotas próximas (misma regla que el backend, tesoreria-shared.esCuotaVencida):
 * una cuota vence recién después de su día de vencimiento; sin fecha de vencimiento es exigible.
 */

interface CargoLike {
  estado?: string;
  montoFinal?: number | string | null;
  montoPagado?: number | string | null;
  vencido?: boolean;
  concepto?: { fechaVencimiento?: string | null } | null;
}

/** Hoy (AAAA-MM-DD) en Argentina, para comparar con fechas de vencimiento. */
export function hoyArgentinaIso(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora);
}

export function esCargoVencido(c: CargoLike, hoyIso: string = hoyArgentinaIso()): boolean {
  if (typeof c.vencido === 'boolean') return c.vencido;
  const vto = c.concepto?.fechaVencimiento;
  if (!vto) return true;
  return String(vto).slice(0, 10) < hoyIso;
}

const restante = (c: CargoLike) => Math.max(0, Number(c.montoFinal || 0) - Number(c.montoPagado || 0));
const redondear = (n: number) => Math.round(n * 100) / 100;

/** Saldo de cuotas vencidas (la deuda real) y de cuotas que todavía no vencieron. */
export function separarDeuda(cargos: readonly CargoLike[] | null | undefined): { vencida: number; proxima: number } {
  const hoy = hoyArgentinaIso();
  let vencida = 0;
  let proxima = 0;
  for (const c of cargos ?? []) {
    if (c.estado === 'ANULADO') continue;
    if (esCargoVencido(c, hoy)) vencida += restante(c);
    else proxima += restante(c);
  }
  return { vencida: redondear(vencida), proxima: redondear(proxima) };
}
