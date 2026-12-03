# Inicio (`frontend/src/pages/inicio`)

## Overview
Role-adaptive home dashboard (`InicioPage.tsx`) combining personal status (medical record, fee balance, camp RSVPs, attendance, unread notices), operational management KPIs, medical alerts drawer with inline emergency phone dialing, and **Modo Campamento** offline synchronization.

## Interface
- `[InicioPage.tsx:InicioPage]` — Exported `React.FC` rendering the personal checklist/status header, **Modo Campamento** offline sync banner (`[InicioPage.tsx:bannerSync]`), operational board (`[InicioPage.tsx:tableroOperativo]`), management KPIs (`[InicioPage.tsx:statsGestion]`), financial summary, quick access grid (`[InicioPage.tsx:accesosRapidos]`), and medical alerts `Drawer`.
- `[InicioPage.tsx:ResumenBalance]` — Local interface for treasury income/expense/net summary and cash/bank availability.
- `[InicioPage.tsx:calcularDeudaMiembro]` / `[InicioPage.tsx:formatearSyncFecha]` — Helpers computing overdue debt via `separarDeuda(m?.cargos).vencida` and formatting offline sync timestamps.
- `[InicioPage.tsx:handleSincronizarCampamento]` / `[InicioPage.tsx:handleSincronizarBorradores]` / `[InicioPage.tsx:refrescarInicio]` / `[InicioPage.tsx:handleMarcarAvisoLeidoInicio]` — Sync, cache invalidation, and notice-read handlers.

## Invariants
- `[InicioPage.tsx:miCuentaError]` / `[InicioPage.tsx:miSaldoPendiente]` — Marks account error if `personalQuery.isError || miEstadoCuenta == null` so failed loads never appear up-to-date; `miSaldoPendiente` tracks overdue charges (`saldoVencido ?? saldoPendiente ?? 0`) separately from upcoming charges (`miSaldoProximo`).
- `[InicioPage.tsx:gestionHabilitada]` / `[InicioPage.tsx:miembrosQuery]` — Management queries run only when `Boolean(usuarioId) && !caps.esPropio`; `/miembros` paginates at `porPagina = 200` using `&cicloAnio=${ciclo}` in historical cycles and `&incluirInactivos=false` in active cycles.
- `[InicioPage.tsx:miembrosEnFoco]` / `[InicioPage.tsx:statsGestion]` — Excludes inactive members (`m.activo === false`), filters by `activeUnitId` when not `'ALL'`, prioritizes `VALIDADO_FISICAMENTE` for compliance while keeping all deliveries in `entregasListaPorUsuario` for `extraerInfoMedicaMiembro`, and filters out global/egress pass candidates when `!caps.canExecuteEgreso`.
- `[InicioPage.tsx:miembrosConAlertaMedica]` — Includes only members with `info.tieneAlertas`, sorted by `criticasCount` descending then name ascending; medical alerts card requires `caps.canViewMiembros && caps.canViewLegajosModule && caps.hasAnyPermiso('legajos.ver', 'legajos.editar')`.
- `[InicioPage.tsx:InicioPage]` — Medical alerts `Drawer` stays single-overlay by swapping to an inline `telefonosEmergencia` sub-view (`onEscape` returns to the list before closing the drawer); **Modo Campamento** sync and draft sync require `isOnline` and guard against concurrent execution.

## Side Effects
- `[InicioPage.tsx:InicioPage]` — Runs React Query hooks against `/tesoreria/estado-cuenta/:id`, `/legajos/plantillas`, `/legajos/miembro/:id/plantilla/:id/precarga`, `/miembros`, `/legajos/entregas`, `/pases/candidatos`, `/pases/solicitudes`, `/tesoreria/cuadro-resultados`, `/organizacion/unidades`, `obtenerBandejaAvisos`, `obtenerMiAsistencia`, and `obtenerCalendario`.
- `[InicioPage.tsx:InicioPage]` — Reads offline sync timestamp (`obtenerUltimoSyncCampamento`) and IndexedDB drafts (`listarBorradoresLegajoLocales`) on mount, and invalidates legajo/personal queries when `lastValidationAt > 0`.
- `[InicioPage.tsx:handleSincronizarCampamento]` / `[InicioPage.tsx:handleSincronizarBorradores]` / `[InicioPage.tsx:bannerSync]` — Calls `sincronizarParaCampamento`, `sincronizarBorradoresLegajoLocales`, or (after `pedirConfirmacion`) `limpiarCacheApi()` + `limpiarSyncCampamento(usuarioId)`, refreshing dashboard queries and emitting toasts.
- `[InicioPage.tsx:refrescarInicio]` / `[InicioPage.tsx:handleMarcarAvisoLeidoInicio]` — Invalidates all dashboard query prefixes and marks notices read via `marcarAvisoLeido` + `invalidarAvisosQueries`.

## Verification
- Run: `npm run build && npm run lint && npm test`
