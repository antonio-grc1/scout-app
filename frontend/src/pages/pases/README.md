# Pases (`frontend/src/pages/pases`)

## Overview
Section-progression and transfer management page (`PasesPage.tsx`) displaying June 30 (`30/06`) cohort pass candidates, inter-section transfer requests, and pass KPIs via `PanelPasesPorCamada`.

## Interface
- `[PasesPage.tsx:PasesPage]` — Exported `React.FC` coordinating candidate/request fetching, cut-off date selection (`?corte=YYYY-MM-DD`), KPI cards, and `PanelPasesPorCamada`.
- `[PasesPage.tsx:fechaCorteDefault]` / `[PasesPage.tsx:fechaReferencia]` / `[PasesPage.tsx:setFechaReferencia]` — Cut-off date state defaulting to `${cicloAnio}-06-30` and synced with URL param `corte`.
- `[PasesPage.tsx:cargarDatos]` — Parallel fetcher for `/pases/candidatos`, `/pases/solicitudes`, and conditional `/organizacion/unidades`.
- `[PasesPage.tsx:metricas]` — Memoized counts of candidates, unique branch-cohort groups (`totalCamadas`), and egresos (`c.tipo === 'EGRESO'`).

## Invariants
- `[PasesPage.tsx:fechaCorteDefault]` / `[PasesPage.tsx:fechaReferencia]` — Accepts `?corte=` only when matching `/^\d{4}-\d{2}-\d{2}$/`, otherwise defaults to `${cicloAnio}-06-30`; clears `corte` (`null`) when reset to `fechaCorteDefault`.
- `[PasesPage.tsx:cargarDatos]` — Includes `params.unidadId` only when `activeUnitId !== 'ALL'`; queries `/organizacion/unidades` only when `caps.canViewOrganizacion` is truthy; catches `/pases/solicitudes` and `/organizacion/unidades` errors as `{ data: [] }` and coerces non-array responses to `[]`.
- `[PasesPage.tsx:PasesPage]` — Shows skeleton placeholders while `cargando && candidatos.length === 0` and suppresses `PanelPasesPorCamada` when `error && candidatos.length === 0`.

## Side Effects
- `[PasesPage.tsx:cargarDatos]` — Runs `api.get('/pases/candidatos', { params })`, `api.get('/pases/solicitudes')`, and optionally `api.get('/organizacion/unidades')` on mount and filter/unit changes.
- `[PasesPage.tsx:setFechaReferencia]` — Replaces URL query param `corte` via `actualizarSearchParams(..., { replace: true })`.
- `[PasesPage.tsx:PasesPage]` — Navigates to `/miembros/${id}?tab=pase` with return state for `/pases` via `PanelPasesPorCamada` `onAbrirMiembro`, and passes `mostrarToast` as `onToast`.

## Verification
- Run: `npm run build && npm run lint && npm test`
