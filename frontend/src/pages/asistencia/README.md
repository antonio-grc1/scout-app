# Asistencia (`frontend/src/pages/asistencia`)

## Overview
Attendance tracking page (`AsistenciaPage.tsx`) allowing educators to mark and edit Saturday and extra-date attendance per section in either a mobile-friendly list view or a desktop spreadsheet grid, gated by capability and active cycle rules.

## Interface
- `[AsistenciaPage.tsx:AsistenciaPage]` — Exported `React.FC` rendering attendance controls in `'lista'` (default when `window.innerWidth < 768`) or `'planilla'` view, consuming `useCapabilities()`, `useActiveUnitStore`, `useCicloActivo()`, `useCambiosSinGuardarStore`, `useToastStore`, and `hoyArgentinaIso()`.
- `[AsistenciaPage.tsx:unidadesQ]` — `useQuery` (`['asistencia-unidades']`) calling `obtenerUnidadesAsistencia`.
- `[AsistenciaPage.tsx:grillaQ]` — `useQuery` (`['asistencia-grilla', unidadId, desde, hasta]`, `placeholderData: keepPreviousData`) calling `obtenerGrillaAsistencia(unidadId!, desde, hasta)`.
- `[AsistenciaPage.tsx:guardarM]` — `useMutation` calling `guardarGrillaAsistencia(unidadId!, ...)` for modified dates with `fecha`, normalized `titulo`, and non-null `registros` (`{ usuarioId, presente }`).

## Invariants
- `[AsistenciaPage.tsx]` — Workspace layout: the route uses `AppShell anchoCompleto` and the page root is `s-zona-tactil`. On phones the section and Saturday range collapse into a one-line summary that opens a `Drawer` sheet (`filtrosAbiertos`), so the roll call is visible on the first screen; from `sm` the same `filtrosPeriodo` selects render inline. "Agregar día extra" always opens a `Drawer` sheet (never inline). In "Pase de lista" the meeting navigator with the live present/absent/unmarked counters is `sticky top-16`, and the planilla table stretches to the available width (`min-w-full`).
- `[AsistenciaPage.tsx:editable]` — Editing requires `caps.canTomarAsistencia && !esHistorico`; per-date cells and titles are also disabled when `fecha > hoy` (`futura`).
- `[AsistenciaPage.tsx:desde]` — Date range enforces `desde <= hasta` (adjusting the opposite bound on cross-selection); `grillaQ` is only enabled when `unidadId !== null && desde <= hasta`.
- `[AsistenciaPage.tsx:opcionesSabados]` — Saturday selector spans all Saturdays of `cicloAnio` (reversed) when `esHistorico` is true, or 52 weeks before to 8 weeks after `ultimoSabado` (reversed) in the active cycle.
- `[AsistenciaPage.tsx:unidades]` — In the active cycle (`!esHistorico`), sections with `miembros === 0` are omitted unless `u.propia || u.id === unidadId`; all sections appear when `esHistorico` is true.
- `[AsistenciaPage.tsx:unidadGlobalAplicadaRef]` — Global `activeUnitId` overrides local `unidadId` only when `activeUnitId` changes, `!hayCambiosRef.current`, and the unit exists in `unidadesQ.data`; initial selection falls back to the first unit with `miembros !== 0` or `lista[0]`.
- `[AsistenciaPage.tsx:Marca]` — Attendance marks are tri-state (`true`, `false`, `null`): `alternar` cycles `null -> true -> false -> null`, `marcarValor` toggles `destino` vs `null`, and `totalFila` computes `presentes / total` ignoring `null`.
- `[AsistenciaPage.tsx:fechasModificadas]` — Unsaved changes (`hayCambios`) exist only when at least one date differs from `base` via `columnasIguales` or its `normalizarTitulo` differs from `baseTitulos`.
- `[AsistenciaPage.tsx:agregarExtra]` — Extra dates are bounded to `[desde, min(hasta, hoy)]`; titles enforce `maxLength={150}` and normalize via `normalizarTitulo` (`trim()` or `null`).
- `[AsistenciaPage.tsx:columnas]` — Rendered columns are the sorted unique union of `sabadosEntre(desde, hasta)`, `Object.keys(base)`, and `extras` within `[desde, hasta]`.
- `[AsistenciaPage.tsx:grupos]` — Members are grouped into `'Protagonistas'` (`tipo === 'PROTAGONISTA'`) and `'Educadores'` (`tipo === 'EDUCADOR'`), omitting empty groups.

- `[AsistenciaPage.tsx:guardarM]` — Without signal (or if the request never got a response) the modified days go to `asistenciaPendiente` instead of failing. `base` is the server data with those pending days merged on top, and a card lists them with the differences to review. Attendance queries use `networkMode: 'always'` (`SIN_PAUSA`), otherwise React Query pauses them offline and the page never leaves the skeleton.

## Side Effects
- `[AsistenciaPage.tsx:AsistenciaPage]` — Resets edits, extra dates, and `[desde, hasta]` on `[cicloAnio, esHistorico, ultimoSabado]` changes, and synchronizes `useCambiosSinGuardarStore.setPendiente(hayCambios)` (clearing on unmount).
- `[AsistenciaPage.tsx:tablaRef]` — Auto-scrolls `tablaRef.current.scrollLeft` to `scrollWidth` when `[grillaQ.data?.unidad.id, desde, hasta]` changes.
- `[AsistenciaPage.tsx:conConfirmacion]` — Prompts `pedirConfirmacionDescarte()` when `hayCambios` is true before switching `unidadId`, `desde`, or `hasta`.
- `[AsistenciaPage.tsx:guardarM]` — Persists attendance via `guardarGrillaAsistencia`, invalidates `['asistencia-grilla', unidadId]`, `['asistencia-miembro']`, and `['asistencia-mia']`, resets local edits via `descartar()`, and shows a toast via `mostrarToast`.

## Verification
- Run: `npm run build && npm run lint && npm test`
