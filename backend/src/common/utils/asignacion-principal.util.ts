/**
 * Garantiza que un miembro tenga exactamente una asignación activa marcada como principal.
 * Si no hay ninguna marcada (o quedaron varias), conserva una sola priorizando sección de rama
 * o rol protagonista y, en caso de empate, la más antigua.
 */
export async function asegurarAsignacionPrincipalEnTx(tx: any, usuarioId: number): Promise<void> {
  if (!tx?.asignacionMiembro?.findMany || !tx?.asignacionMiembro?.updateMany) {
    return;
  }

  const activas = (await tx.asignacionMiembro.findMany({
    where: { usuarioId, activo: true },
    select: {
      id: true,
      esPrincipal: true,
      unidad: { select: { tipo: true } },
      rol: { select: { tipoMiembro: true } },
    },
    orderBy: [{ fechaInicio: 'asc' }, { id: 'asc' }],
  })) as Array<{
    id: number;
    esPrincipal?: boolean;
    unidad?: { tipo?: string | null } | null;
    rol?: { tipoMiembro?: string | null } | null;
  }>;

  if (!Array.isArray(activas) || activas.length === 0) {
    return;
  }

  const principales = activas.filter((a) => a.esPrincipal === true);
  if (principales.length === 1) {
    return;
  }

  const elegida =
    principales[0] ??
    activas.find((a) => a.unidad?.tipo === 'SECCION_RAMA' || a.rol?.tipoMiembro === 'PROTAGONISTA') ??
    activas[0];

  await tx.asignacionMiembro.updateMany({
    where: { usuarioId, activo: true, esPrincipal: true, id: { not: elegida.id } },
    data: { esPrincipal: false },
  });

  await tx.asignacionMiembro.updateMany({
    where: { id: elegida.id },
    data: { esPrincipal: true },
  });
}
