# Core (`frontend/src/core`)

## Overview

Core client capabilities, active-unit selection, QR scanner modal state, and offline camp synchronization modules. Computes scoped RBAC capability flags from authenticated assignments (`capabilities.ts`), coordinates the global QR scanner modal (`qrModalStore.ts`), and delegates offline camp caching and draft synchronization to `./offline/README.md`.

## Interface

- `./offline/README.md` — Offline camp data pre-caching (`campamentoSync.ts`) and IndexedDB local legajo draft synchronization.
- `[capabilities.ts:ScopeNivel]` — `type 'PROPIO' | 'UNIDAD' | 'GLOBAL'`.
- `[capabilities.ts:AssignedUnitSummary]` — `interface { id: number; nombre: string; alcance: 'PROPIO' | 'UNIDAD' | 'GLOBAL' }`.
- `[capabilities.ts:Capabilities]` — Interface exposing scope flags (`scope`, `esGlobal`, `esUnidad`, `esPropio`, `esMultiRol`), assigned units (`unidadesAsignadasIds`, `unidadesAsignadas`, `rolPrincipalLabel`), permission helpers (`hasPermiso`, `hasAnyPermiso`), and module/action capability booleans across padrón, legajos, pases, tesorería, eventos, organización/roles/correo/auditoría, avisos, campamentos, asistencia, calendario, biblioteca, progresión, and QR scanner.
- `[capabilities.ts:computeCapabilities]` — `(asignaciones: readonly AsignacionUsuario[]) => Capabilities` pure capability evaluator.
- `[capabilities.ts:useActiveUnitStore]` — Zustand store hook managing `{ activeUnitId: 'ALL' | number; setActiveUnitId; resetActiveUnit }`.
- `[capabilities.ts:VisibleUnitOption]` — `interface { id: number; nombre: string; grupo?: string; miembrosActivos?: number }`.
- `[capabilities.ts:obtenerUnidadesVisibles]` — `(caps, unidadesOrg?) => VisibleUnitOption[]` resolves selectable units for global or unit-scoped users.
- `[capabilities.ts:obtenerNombreUnidadActiva]` — `(activeUnitId, caps, unidadesOrg?, etiquetaMultiUnidad?) => string` resolves the display label for the active unit filter.
- `[capabilities.ts:useCapabilities]` — React hook memoizing `computeCapabilities(asignaciones)` from `useAuthStore`.
- `[qrModalStore.ts:QrScope]` — `type 'auto' | 'legajo' | 'evento'`.
- `[qrModalStore.ts:useQrModalStore]` — Zustand store hook managing `{ abierto, scopeInicial, lastValidationAt, abrirQr, cerrarQr, notificarValidacion }`.

## Invariants

- `[capabilities.ts:computeCapabilities]` — Expands `.editar` permissions to imply `.ver` in `permisos`, evaluates module capabilities via `tienePermisoConAlcance` and `calcularPermisosPanelGlobal`, restricts `canConfigureEventos` and `canCreateGlobalEventos` to `'GLOBAL'` scope, restricts `canViewAuditoria` to `'GLOBAL'` `auditoria.ver`, and requires `veAlgunPadron` (`padron.ver` or `padron.editar` at `'UNIDAD'`) for `canViewProgresionUnidad`.
- `[capabilities.ts:obtenerUnidadesVisibles]` — For `caps.esGlobal` with non-empty `unidadesOrg`, includes only active units (`u.activa !== false`) grouped by rama, `'Jefatura'`, `'Sin rama / Apoyo'`, or `'Otras unidades'`; otherwise filters to `'UNIDAD'` assignments if any exist.
- `[capabilities.ts:useAuthStore.subscribe]` — Resets `useActiveUnitStore.activeUnitId` to `'ALL'` whenever the authenticated user ID changes.
- `[qrModalStore.ts:useAuthStore.subscribe]` — Closes the QR modal (`abierto: false`, `scopeInicial: 'auto'`) whenever the authenticated user ID changes.

## Side Effects

- `[capabilities.ts:useAuthStore.subscribe]` — Registers a module-level listener on `useAuthStore` at import time to reset `useActiveUnitStore`.
- `[capabilities.ts:useCapabilities]` — Subscribes to `useAuthStore(s => s.asignaciones)`.
- `[qrModalStore.ts:useAuthStore.subscribe]` — Registers a module-level listener on `useAuthStore` at import time to reset `useQrModalStore`.

## Verification

- Run: `npm run build && npm run lint && npm test`
