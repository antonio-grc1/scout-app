# Tesorería (`frontend/src/pages/tesoreria`)

## Overview
Capability-gated treasury module (`TesoreriaPage.tsx`) coordinating member/family collections (`cobranzas`), payment proof approvals (`comprobantes`), monthly fee plans and one-off concepts (`planes`), cash/bank/expenses (`caja-gastos`), and financial statements (`balance`).

## Interface
- `[TesoreriaPage.tsx:TesoreriaPage]` — Exported `React.FC` orchestrating URL-synced sub-tabs (`?sub=`, `?q=`), KPI cards, member quick search, drawers (`ModalCobrarDeuda`, `ModalEditarFamilia`), modals (`ModalPlanCuotaMensual`, `ModalCobroCampamento`, `ModalGestionRubros`), and sub-panels (`PanelComprobantesTesoreria`, `PanelTesoreriaCajaBanco`, `PanelGastosTesoreria`, `PanelCuadroResultados`).
- `[TesoreriaPage.tsx:SubTabTesoreria]` — `'cobranzas' | 'comprobantes' | 'planes' | 'caja-gastos' | 'balance'`.
- `[TesoreriaPage.tsx:ImpactoDialogState]` — Local confirmation dialog state interface for destructive/impactful operations (`ConfirmImpactDialog`).
- `[TesoreriaPage.tsx:comprobantesBadgeQuery]` / `[TesoreriaPage.tsx:planesQuery]` / `[TesoreriaPage.tsx:conceptosQuery]` / `[TesoreriaPage.tsx:familiasQuery]` / `[TesoreriaPage.tsx:unidadesQuery]` / `[TesoreriaPage.tsx:cuentasQuery]` — React Query hooks loading pending payment proofs (`staleTime: 20_000`), units, and (`refetchOnMount: 'always'`) monthly plans, concepts, families, and accounts.

## Invariants
- `[TesoreriaPage.tsx]` — Workspace layout: `/tesoreria` uses `AppShell anchoCompleto` and the page root is `s-zona-tactil`; the "Cuadro de resultados" report also fills the width, with income and expense tables side by side from a `72rem` container. On phones the header drops its description and shows "Cobrar a…" plus icon-only Rubros/Actualizar in one row; the caja/gastos panel renders without its wrapping card (it already has its own) and family/plan grids use `/main` container queries up to 4 columns.
- `[TesoreriaPage.tsx:tabsDisponibles]` — Gates sub-tabs by capabilities (`canSeeCajaContabilidad || canRegistrarGastos`, `canSeeBalance`, `canGestionarPlanes || planes/cobranzas/caja`, `canViewFamiliasTesoreria || canViewCuotas || canCobrar`); returns early with permission message when empty.
- `[TesoreriaPage.tsx:puedeCrearConceptosYPlanes]` / `[TesoreriaPage.tsx:puedeCobrarEnCiclo]` — All write capabilities (`puedeCrearConceptosYPlanes`, `puedeEditarDescuentoFamilia`, `puedeCobrarEnCiclo`) require `!esHistorico`; `resolverSubTab` maps legacy `?sub=` aliases (`familias`, `campamentos`, `caja-banco`, `gastos`).
- `[TesoreriaPage.tsx:esGlobalCobranzas]` / `[TesoreriaPage.tsx:puedeEditarFamiliaPorAlcance]` — Enforces unit-scope lock on family member collection (`'Otra rama'` badge when out of scope), family discount editing, plan month toggles, and punctual concept edits/deletes (`POR_CONFIRMACION` camp concepts must be edited in Campamentos).
- `[TesoreriaPage.tsx:sincronizandoPlanKey]` — Disables all 12 month toggle buttons on a plan while `sincronizandoPlanKey?.startsWith(\`${plan.id}-\`)` and requires `ConfirmImpactDialog` before disabling an enabled month.
- `[TesoreriaPage.tsx:busquedaCobranzas]` — Instant search runs only on `'cobranzas'` when `puedeBuscarMiembros && trimmed.length >= 2` (`220` ms debounce), switching between `/miembros` and `/miembros/hermanos/buscar` based on `caps.canViewMiembros`.
- `[TesoreriaPage.tsx:cobroEnCurso]` / `[TesoreriaPage.tsx:ejecutandoImpacto]` — Locks the collection drawer and impact dialog while async mutations are in flight.

## Side Effects
- `[TesoreriaPage.tsx:cuentasQuery]` — Pre-caches `/tesoreria/cuentas/:id/libro-diario` for up to 10 accounts when `navigator.onLine !== false`.
- `[TesoreriaPage.tsx:abrirCobroMiembro]` — Fetches `/tesoreria/estado-cuenta/:id` to open the collection drawer (or navigates to `/miembros/:id?tab=cuotas` when `caps.canViewMiembros` is true on search click).
- `[TesoreriaPage.tsx:ejecutarSyncMesPlan]` / `[TesoreriaPage.tsx:solicitarEliminarPlan]` / `[TesoreriaPage.tsx:solicitarEliminarConcepto]` — Calls `POST /tesoreria/planes-mensuales/:id/sincronizar-meses` or `DELETE` on plans/concepts, invalidates treasury queries via `cargarDatos()`, and offers undo toasts (`mostrarToastConDeshacer`) when `cobrado === 0`.
- `[TesoreriaPage.tsx:cambiarSubTab]` — Updates `?sub` via `setSearchParams` and manages `?q` via `useTextoFiltroUrl('q')`.

## Verification
- Run: `npm run build && npm run lint && npm test`
