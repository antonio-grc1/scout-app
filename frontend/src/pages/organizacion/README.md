# Organización (`frontend/src/pages/organizacion`)

## Overview
Group governance and configuration workspace (`OrganizacionPage.tsx`) exposing capability-gated tabs for branches/sections (`PanelAdminRamas`), RBAC roles (`PanelGestorRoles`), SMTP mail settings (`PanelConfiguracionCorreo`), automated reminders (`PanelRecordatorios`), and audit history (`PanelHistorialCambios`).

## Interface
- `[OrganizacionPage.tsx:OrganizacionPage]` — Exported `React.FC` coordinating organization data loading, KPI cards, URL-synced tabs, and governance panels.
- `[OrganizacionPage.tsx:TabOrganizacion]` — Local union type `'ramas' | 'roles' | 'correo' | 'recordatorios' | 'historial'`.
- `[OrganizacionPage.tsx:resolverTabUrl]` — Resolves URL `?tab=` query param, mapping legacy `'organizacion'` to `'ramas'` and defaulting to `tabsDisponibles[0]?.id ?? 'ramas'`.
- `[OrganizacionPage.tsx:cargarDatos]` — Loads `/organizacion/ramas`, `/organizacion/unidades`, `/organizacion/roles`, and `/organizacion/permisos` via `api.get`.

## Invariants
- `[OrganizacionPage.tsx:tabsDisponibles]` — Gates `'ramas'` on `caps.canViewOrganizacion`, `'roles'` on `caps.canViewRoles`, `'correo'` and `'recordatorios'` on `caps.canEditCorreo`, and `'historial'` on `caps.canViewAuditoria`; renders a no-permissions state and skips API calls when empty.
- `[OrganizacionPage.tsx:cargarDatos]` — Appends `?incluirInactivas=true` / `?incluirInactivos=true` only when `caps.esGlobal` and the respective toggle are enabled; roles/permisos failures degrade per-request via `vacioSiFalla` while ramas/unidades errors reject; non-array responses normalize to `[]`.
- `[OrganizacionPage.tsx:metricas]` — Counts active branches/units (`activa !== false`) and total roles (`roles.length`); refresh button and KPI grid render only on `'ramas'` or `'roles'` tabs.

## Side Effects
- `[OrganizacionPage.tsx:cargarDatos]` — Executes parallel `api.get` requests on mount, dependency changes, or manual refresh.
- `[OrganizacionPage.tsx:cambiarTab]` — Updates `?tab` via `setSearchParams(..., { replace: true })` and locks container `minHeight` for `2000` ms via `window.setTimeout` / `window.clearTimeout` to prevent scroll jump.
- `[OrganizacionPage.tsx:OrganizacionPage]` — Invalidates `['unidades-org']`, `['organizacion-ramas']`, and `['organizacion-roles']` on panel updates, invokes `refrescarSesionDesdeServidor()` after role changes, and passes `mostrarToast` to child panels.

## Verification
- Run: `npm run build && npm run lint && npm test`
