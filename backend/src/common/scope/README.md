# Scope (`backend/src/common/scope`)

## Overview
Defines the canonical system permission catalog (`CATALOGO_PERMISOS`), permission-scope validation (`normalizarYValidarPermisosConAlcance`), access-scope resolution across assignments (`resolverAlcance`, `alcanceSobreMiembros`), Prisma query filter builders (`filtroUsuariosPorAlcance`, `filtroAsignacionVigenteEnCiclo`), and dominance/anti-escalation assertions (`assertActorDominaAsignacion`, `assertActorDominaObjetivo`, `assertPuedeOtorgar`).

## Interface
- `[permisos-catalogo.ts:PermisoCatalogoItem]` — Metadata interface for catalog entries (`clave`, `modulo`, `nombre`, `descripcion`, `alcanceMinimo`, `requiere`)
- `[permisos-catalogo.ts:CATALOGO_PERMISOS]` — Read-only tuple of the 33 system permissions across modules
- `[permisos-catalogo.ts:PermisoSistema]` / `[permisos-catalogo.ts:PERMISOS_SISTEMA]` — Union type and array of valid permission keys
- `[permisos-catalogo.ts:CATALOGO_PERMISOS_MAP]` / `[permisos-catalogo.ts:PERMISOS_CRITICOS_ADMIN]` — Lookup map and critical admin keys (`['roles.editar', 'organizacion.editar']`)
- `[permisos-catalogo.ts:nivelAlcance]` / `[permisos-catalogo.ts:maximoAlcance]` — Numeric scope ordering (`GLOBAL: 3`, `UNIDAD: 2`, `PROPIO: 1`)
- `[permisos-catalogo.ts:normalizarYValidarPermisosConAlcance]` / `[permisos-catalogo.ts:validarPermisosParaAlcance]` — Validates permissions against the catalog, `alcanceMinimo`, and `requiere` dependencies
- `[alcance.util.ts:clavesQueSatisfacenPermiso]` / `[alcance.util.ts:asignacionOtorgaPermiso]` / `[alcance.util.ts:obtenerAlcancePermisoEnAsignacion]`
- `[alcance.util.ts:resolverAlcance]` — `(user: AuthUser, permiso: string | string[]) => AlcanceAcceso | null`
- `[alcance.util.ts:alcanceSobreMiembros]` — `(actor: AuthUser, alcanceModulo: AlcanceAcceso) => AlcanceAcceso`
- `[alcance.util.ts:filtroAsignacionVigenteEnCiclo]` / `[alcance.util.ts:esAsignacionVigenteEnCiclo]` — Annual cycle (`cicloAnio`) assignment filters
- `[alcance.util.ts:filtroUsuariosPorAlcance]` / `[alcance.util.ts:filtroPorDuenioSegunAlcance]` — Prisma `WhereInput` builders
- `[alcance.util.ts:assertUnidadEnAlcance]` — `(alcance: AlcanceAcceso, unidadId: number | null | undefined) => void`
- `[alcance.util.ts:alcanceEfectivo]` / `[alcance.util.ts:tipoMiembroEfectivo]` / `[alcance.util.ts:esRolEducadorEfectivo]`
- `[alcance.util.ts:RolPermisoRelLike]` / `[alcance.util.ts:RolConPermisosLike]` / `[alcance.util.ts:AsignacionObjetivoLike]`
- `[alcance.util.ts:extraerClavesPermisosRol]` / `[alcance.util.ts:extraerPermisosConAlcanceRol]` / `[alcance.util.ts:rolTienePermisoConAlcanceGlobal]`
- `[alcance.util.ts:assertActorCubrePermisosGlobales]` / `[alcance.util.ts:assertActorCubrePermisosConAlcance]`
- `[alcance.util.ts:assertActorDominaAsignacion]` / `[alcance.util.ts:assertActorDominaObjetivo]` / `[alcance.util.ts:assertPuedeOtorgar]`

## Invariants
- `[permisos-catalogo.ts:normalizarYValidarPermisosConAlcance]` & `[permisos-catalogo.ts:validarPermisosParaAlcance]` Reject unknown permission keys, scopes below `alcanceMinimo`, or missing `requiere` dependencies with `BadRequestException`; when `permisosAlcance` is provided, dependency `.ver` scopes are automatically elevated to at least the scope of the requiring `.editar` permission.
- `[alcance.util.ts:clavesQueSatisfacenPermiso]` Granting `<panel>.editar` implicitly satisfies `<panel>.ver`; `plantillas.ver`/`plantillas.editar` satisfy `legajos.ver`; `caja.editar` satisfies `cobranzas.ver`, `planes.ver`, and `eventos.ver`; `organizacion.*` satisfies `roles.ver`; `roles.*` satisfies `organizacion.ver`.
- `[alcance.util.ts:resolverAlcance]` Aggregates active assignments using per-permission `permisosAlcance[clave] ?? asig.alcance` with precedence `GLOBAL` > `UNIDAD` (deduplicated `unidadIds` plus `usuarioIdPropio: user.sub`) > `PROPIO`.
- `[alcance.util.ts:alcanceSobreMiembros]` Intersects a module scope with `padron.ver` scope so a user never accesses member-attached data outside their roster scope, falling back to `{ tipo: 'PROPIO', usuarioId: actor.sub }` when disjoint.
- `[alcance.util.ts:filtroUsuariosPorAlcance]` `UNIDAD` scope filters by active assignments (or `filtroAsignacionVigenteEnCiclo(cicloHistorico)` when `cicloHistorico` is provided) in `alcance.unidadIds`, plus `id: alcance.usuarioIdPropio` if defined.
- `[alcance.util.ts:assertUnidadEnAlcance]` Throws `ForbiddenException('La unidad está fuera de su alcance')` unless `alcance.tipo === 'GLOBAL'` or `unidadId` is non-null/defined and present in `alcance.unidadIds`.
- `[alcance.util.ts:assertActorDominaAsignacion]` & `[alcance.util.ts:assertPuedeOtorgar]` Prevent privilege escalation by requiring the actor to hold equal or greater scope across the target's unit and every permission in the target role. Unit coverage comes only from `alcanceGestion` (the scope of the permission the caller operates with, e.g. `padron.editar`); other permissions of the actor, even `GLOBAL` read-only ones, never widen it.
- `[alcance.util.ts:assertActorCubrePermisosConAlcance]` A role is a template whose `UNIDAD` permissions apply in whatever unit it is assigned, so granting a permission with `UNIDAD` or `GLOBAL` scope requires the actor to hold that permission `GLOBAL`; holding it in some units only allows granting it as `PROPIO`.

## Side Effects
- None

## Verification
- Run: `npm run typecheck && npm test`
