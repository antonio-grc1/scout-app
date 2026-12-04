# Types (`backend/src/common/types`)

## Overview
Defines TypeScript types and interfaces for lightweight JWT claims (`JwtTokenClaims`), hydrated authenticated user payloads (`JwtPayload`, `AuthUser`), active role assignments (`AsignacionToken`), scoped RBAC access levels (`AlcanceAcceso`), and authenticated Express requests (`AuthenticatedRequest`), while re-exporting `PERMISOS_SISTEMA` and `PermisoSistema`.

## Interface
- `[auth.types.ts:AsignacionToken]` — Interface representing an active unit/role assignment with `permisos` and optional `permisosAlcance`
- `[auth.types.ts:JwtTokenClaims]` — Minimal signed JWT claims (`sub`, `dni`, `tokenVersion?`, `sesionDesde?` — session start in epoch seconds)
- `[auth.types.ts:MAX_DURACION_SESION_S]` — Absolute session cap since the password was entered (30 days), even across token renewals
- `[auth.types.ts:JwtPayload]` — Hydrated user session interface extending `JwtTokenClaims` with `requiereCambioClave` and `asignaciones`
- `[auth.types.ts:AuthUser]` — Alias for `JwtPayload`
- `[auth.types.ts:AlcanceAcceso]` — Discriminated union for effective RBAC scope
- `[auth.types.ts:AuthenticatedRequest]` — Express `Request` extended with `user: AuthUser` and `alcance?: AlcanceAcceso`
- `[auth.types.ts:PERMISOS_SISTEMA]` / `[auth.types.ts:PermisoSistema]` — Re-exported from `../scope/permisos-catalogo.js`

## Invariants
- `[auth.types.ts:AlcanceAcceso]` Discriminated union restricting effective RBAC scope to `{ tipo: 'GLOBAL' }`, `{ tipo: 'UNIDAD'; unidadIds: number[]; usuarioIdPropio?: number }`, or `{ tipo: 'PROPIO'; usuarioId: number }`.
- `[auth.types.ts:PERMISOS_SISTEMA]` Read-only array of the 33 valid system permission strings from `../scope/permisos-catalogo.js`, typing `PermisoSistema`.

## Side Effects
- None

## Verification
- Run: `npm run typecheck && npm test`
