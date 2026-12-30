import { EstadoCicloPrograma } from '@prisma/client';

const PRIORIDAD_ESTADO_CICLO: Record<EstadoCicloPrograma, number> = {
  [EstadoCicloPrograma.ACTIVO]: 0,
  [EstadoCicloPrograma.FINALIZADO]: 1,
  [EstadoCicloPrograma.BORRADOR]: 2,
};

export interface PlanTituloCandidato {
  id?: number;
  fecha: Date;
  titulo: string | null;
  updatedAt?: Date;
  cicloPrograma?: {
    estado?: EstadoCicloPrograma | null;
  } | null;
}

export function normalizarTituloActividad(titulo?: string | null): string | null {
  const limpio = (titulo ?? '').trim();
  return limpio.length > 0 ? limpio : null;
}

function prioridadCiclo(estado?: EstadoCicloPrograma | null): number {
  if (!estado) return 3;
  return PRIORIDAD_ESTADO_CICLO[estado] ?? 3;
}

function compararCandidatos(a: PlanTituloCandidato, b: PlanTituloCandidato): number {
  const diffEstado = prioridadCiclo(a.cicloPrograma?.estado) - prioridadCiclo(b.cicloPrograma?.estado);
  if (diffEstado !== 0) return diffEstado;

  const updatedA = a.updatedAt ? a.updatedAt.getTime() : 0;
  const updatedB = b.updatedAt ? b.updatedAt.getTime() : 0;
  if (updatedA !== updatedB) return updatedB - updatedA;

  return (b.id ?? 0) - (a.id ?? 0);
}

/**
 * Resuelve el nombre vigente por fecha ISO entre múltiples planes de reunión de la misma unidad.
 * Prioriza ciclo ACTIVO > FINALIZADO > BORRADOR, luego updatedAt DESC, luego id DESC.
 */
export function elegirTituloPlanPorFecha(planes: PlanTituloCandidato[]): Map<string, string> {
  const mejores = new Map<string, PlanTituloCandidato>();
  for (const plan of planes) {
    const titulo = normalizarTituloActividad(plan.titulo);
    if (!titulo) continue;
    const fechaIso = plan.fecha.toISOString().slice(0, 10);
    const actual = mejores.get(fechaIso);
    if (!actual || compararCandidatos(plan, actual) < 0) {
      mejores.set(fechaIso, { ...plan, titulo });
    }
  }
  const resultado = new Map<string, string>();
  for (const [fechaIso, plan] of mejores.entries()) {
    if (plan.titulo) resultado.set(fechaIso, plan.titulo);
  }
  return resultado;
}

export async function sincronizarTituloHaciaAsistencia(
  db: any,
  unidadId: number,
  fecha: Date,
  titulo: string | null,
): Promise<void> {
  const tituloNormalizado = normalizarTituloActividad(titulo);
  if (tituloNormalizado === null) {
    if (typeof db?.reunionAsistencia?.deleteMany === 'function') {
      await db.reunionAsistencia.deleteMany({
        where: { unidadId, fecha, registros: { none: {} } },
      });
    }
    if (typeof db?.reunionAsistencia?.updateMany === 'function') {
      await db.reunionAsistencia.updateMany({
        where: { unidadId, fecha },
        data: { titulo: null },
      });
    }
    return;
  }

  if (typeof db?.reunionAsistencia?.updateMany === 'function') {
    await db.reunionAsistencia.updateMany({
      where: { unidadId, fecha },
      data: { titulo: tituloNormalizado },
    });
  }
}

export async function sincronizarTituloHaciaPrograma(
  db: any,
  unidadId: number,
  fecha: Date,
  titulo: string | null,
  excluirPlanId?: number,
): Promise<number> {
  if (typeof db?.planReunion?.updateMany !== 'function') return 0;
  const tituloNormalizado = normalizarTituloActividad(titulo);
  const result = await db.planReunion.updateMany({
    where: {
      fecha,
      cicloPrograma: { unidadId },
      ...(excluirPlanId !== undefined ? { id: { not: excluirPlanId } } : {}),
    },
    data: { titulo: tituloNormalizado },
  });
  return result?.count ?? 0;
}

export async function obtenerTitulosAsistenciaPorFecha(
  db: any,
  unidadId: number,
  fechas: Date[],
): Promise<Map<string, string>> {
  const resultado = new Map<string, string>();
  if (fechas.length === 0 || typeof db?.reunionAsistencia?.findMany !== 'function') {
    return resultado;
  }
  const rows: Array<{ fecha: Date; titulo: string | null }> =
    await db.reunionAsistencia.findMany({
      where: {
        unidadId,
        fecha: { in: fechas },
        titulo: { not: null },
      },
      select: { fecha: true, titulo: true },
    });
  for (const row of rows) {
    const titulo = normalizarTituloActividad(row.titulo);
    if (titulo) resultado.set(row.fecha.toISOString().slice(0, 10), titulo);
  }
  return resultado;
}

export async function obtenerTitulosPlanPorFecha(
  db: any,
  unidadId: number,
  filtroFecha: Date | { gte: Date; lte: Date } | { in: Date[] },
): Promise<Map<string, string>> {
  if (typeof db?.planReunion?.findMany !== 'function') {
    return new Map<string, string>();
  }
  const rows: PlanTituloCandidato[] = await db.planReunion.findMany({
    where: {
      fecha: filtroFecha,
      cicloPrograma: { unidadId },
      titulo: { not: null },
    },
    select: {
      id: true,
      fecha: true,
      titulo: true,
      updatedAt: true,
      cicloPrograma: { select: { estado: true } },
    },
  });
  return elegirTituloPlanPorFecha(rows);
}
