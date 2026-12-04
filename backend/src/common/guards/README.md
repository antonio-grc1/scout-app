# Guards (`backend/src/common/guards`)

## Overview
Contains HTTP cookie JWT extraction (`extraerTokenDeRequest`) and two NestJS execution guards (`JwtAuthGuard` and `ScopedRbacGuard`) that enforce cookie-based JWT authentication with real-time database role/permission hydration, `tokenVersion` revocation checks, mandatory password-change gating, and scoped RBAC permission evaluation.

## Interface
- `[jwt-auth.guard.ts:AUTH_COOKIE_NAME] = 'scout_access_token'`
- `[jwt-auth.guard.ts:extraerTokenDeRequest] (req?: { headers?: { cookie?: string } }) => string | null`
- `[jwt-auth.guard.ts:JwtAuthGuard]`
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]`
- `[scoped-rbac.guard.ts:ScopedRbacGuard]`
- `[scoped-rbac.guard.ts:ScopedRbacGuard.canActivate]`

## Invariants
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Routes or controllers with truthy `IS_PUBLIC_KEY` metadata (from `../decorators/auth.decorators.ts`) bypass JWT authentication and return `true`.
- `[jwt-auth.guard.ts:extraerTokenDeRequest]` & `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Non-public requests must carry the JWT in the HttpOnly cookie `scout_access_token` (`UnauthorizedException('Token ausente')`) and pass `JwtService.verifyAsync<JwtTokenClaims>` (`UnauthorizedException('Token inválido o vencido')`).
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Requires `prisma.usuario.findUnique` (`UnauthorizedException('Servicio de autenticación no disponible')`); the user (`claims.sub`) must exist and have `activo === true` (`UnauthorizedException('Usuario inactivo o inexistente')`), and when `usuarioDb.tokenVersion` is numeric it must equal `claims.tokenVersion` (`UnauthorizedException('Sesión revocada; vuelva a iniciar sesión')`). A token whose `sesionDesde` is older than `MAX_DURACION_SESION_S` (30 days) is rejected (`UnauthorizedException('La sesión venció; volvé a iniciar sesión')`), and `sesionDesde` is copied to `req.user`.
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Hydrates `req.user.asignaciones` only from active assignments (`activo: true`) where `unidad?.activa !== false` and `rol?.activo !== false`, mapping `permisos` and per-permission `permisosAlcance`.
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` If `usuarioHidratado.requiereCambioClave` is true and `PERMITIR_CLAVE_PENDIENTE_KEY` metadata (from `../decorators/auth.decorators.ts`) is not truthy on the handler/class, throws `ForbiddenException` with `code: 'REQUIERE_CAMBIO_CLAVE'`.
- `[scoped-rbac.guard.ts:ScopedRbacGuard.canActivate]` Routes without `REQUIRED_PERMISSION_KEY` metadata (from `../decorators/auth.decorators.ts`, or with an empty array) bypass permission checks and return `true`.
- `[scoped-rbac.guard.ts:ScopedRbacGuard.canActivate]` When `REQUIRED_PERMISSION_KEY` is present, `req.user` must be defined (`UnauthorizedException`) and `resolverAlcance(req.user, permiso)` must return a truthy scope — falling back to `{ tipo: 'PROPIO', usuarioId: req.user.sub }` only if `PERMITIR_AUTOGESTION_PROPIA_KEY` metadata is truthy and `req.user.asignaciones` is non-empty — otherwise throws `ForbiddenException('Permiso requerido: ...')`.

## Side Effects
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Queries PostgreSQL via `prisma.usuario.findUnique` (including active `asignaciones`, `unidad`, `rol`, and `permisos`) on every non-public authenticated request.
- `[jwt-auth.guard.ts:JwtAuthGuard.canActivate]` Mutates the HTTP request object by assigning the hydrated `AuthUser` to `req.user`.
- `[scoped-rbac.guard.ts:ScopedRbacGuard.canActivate]` Mutates the HTTP request object by assigning the resolved `AlcanceAcceso` to `req.alcance` when a permission is required and granted.

## Verification
- Run: `npm run typecheck && npm test`
