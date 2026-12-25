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

/**
 * Orden para mostrar cuotas a una familia: primero las vencidas impagas (la más vieja arriba),
 * después las próximas (la más cercana arriba), luego las pagadas (la más reciente arriba) y al final las anuladas.
 */
export function ordenarCargosParaFamilia<T extends CargoLike & { id?: number | string }>(
  cargos: readonly T[] | null | undefined,
  hoyIso: string = hoyArgentinaIso(),
): T[] {
  const fechaVto = (c: T) => String(c.concepto?.fechaVencimiento ?? '').slice(0, 10);
  const grupo = (c: T) =>
    c.estado === 'ANULADO'
      ? 3
      : c.estado !== 'PENDIENTE' && c.estado !== 'PARCIAL'
        ? 2
        : esCargoVencido(c, hoyIso)
          ? 0
          : 1;
  return [...(cargos ?? [])].sort((a, b) => {
    const g = grupo(a) - grupo(b);
    if (g !== 0) return g;
    const f =
      grupo(a) === 2 ? fechaVto(b).localeCompare(fechaVto(a)) : fechaVto(a).localeCompare(fechaVto(b));
    return f !== 0 ? f : Number(a.id ?? 0) - Number(b.id ?? 0);
  });
}

/**
 * Cuotas que conviene marcar al informar una transferencia: las vencidas de quien informa o, si está
 * al día, la próxima a vencer. Nunca las que ya están en revisión ni las de los hermanos.
 */
export function cargosSugeridosParaPagar(
  cargos: ReadonlyArray<{
    id: number;
    esPropio: boolean;
    vencido: boolean;
    enRevision: boolean;
    fechaVencimiento: string | null;
  }>,
): number[] {
  const propios = cargos.filter((c) => c.esPropio && !c.enRevision);
  const vencidos = propios.filter((c) => c.vencido);
  if (vencidos.length > 0) return vencidos.map((c) => c.id);
  const proximo = [...propios].sort((a, b) =>
    String(a.fechaVencimiento).localeCompare(String(b.fechaVencimiento)),
  )[0];
  return proximo ? [proximo.id] : [];
}

/**
 * IDs de cuotas vencidas propias listas para incluir en un informe de transferencia
 * (excluye próximas, en revisión, sin saldo y cargos de hermanos).
 */
export function obtenerCargosVencidosPagablesIds(
  cargos: ReadonlyArray<{
    id: number;
    esPropio: boolean;
    vencido: boolean;
    enRevision: boolean;
    saldoPendiente: number;
  }>,
): number[] {
  return cargos
    .filter((c) => c.esPropio && c.vencido && !c.enRevision && c.saldoPendiente > 0)
    .map((c) => c.id);
}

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
