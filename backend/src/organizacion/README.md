# Organizacion (`backend/src/organizacion`)

## Overview

Manages the scout group's organizational hierarchy and access-control catalog: branches (`Rama`), organizational units (`UnidadOrganizativa`), roles (`Rol` and `RolPermiso` with per-permission `AlcanceRol`), and the system permission catalog (`Permiso` enriched with `CATALOGO_PERMISOS_MAP`). Enforces global scope on structural mutations, referential integrity on hard deletions, privilege-escalation guards, and anti-lockout invariants protecting the last active global administrator for every critical permission.

## Interface

- `[organizacion.module.ts:OrganizacionModule]` — NestJS module registering `OrganizacionController` and providing/exporting `OrganizacionService`.
- `[organizacion.controller.ts:OrganizacionController]` — REST controller mounted at `@Controller('organizacion')`:
  - `[organizacion.controller.ts:OrganizacionController.listarRamas]` — `GET /organizacion/ramas` (`@RequirePermission('organizacion.ver')`, optional query `incluirInactivas?: boolean`).
  - `[organizacion.controller.ts:OrganizacionController.crearRama]` — `POST /organizacion/ramas` (`@RequirePermission('organizacion.editar')`), validated by `CrearRamaSchema`.
  - `[organizacion.controller.ts:OrganizacionController.editarRama]` — `PATCH /organizacion/ramas/:id` (`@RequirePermission('organizacion.editar')`), validated by `EditarRamaSchema`.
  - `[organizacion.controller.ts:OrganizacionController.eliminarRama]` — `DELETE /organizacion/ramas/:id` (`@RequirePermission('organizacion.editar')`, optional query `definitivo?: boolean`).
  - `[organizacion.controller.ts:OrganizacionController.listarUnidades]` — `GET /organizacion/unidades` (`@RequirePermission('organizacion.ver')`, optional query `incluirInactivas?: boolean`).
  - `[organizacion.controller.ts:OrganizacionController.obtenerHistorialUnidad]` — `GET /organizacion/unidades/:id/historial` (`@RequirePermission('organizacion.ver')`).
  - `[organizacion.controller.ts:OrganizacionController.crearUnidad]` — `POST /organizacion/unidades` (`@RequirePermission('organizacion.editar')`), validated by `CrearUnidadSchema`.
  - `[organizacion.controller.ts:OrganizacionController.editarUnidad]` — `PATCH /organizacion/unidades/:id` (`@RequirePermission('organizacion.editar')`), validated by `EditarUnidadSchema`.
  - `[organizacion.controller.ts:OrganizacionController.eliminarUnidad]` — `DELETE /organizacion/unidades/:id` (`@RequirePermission('organizacion.editar')`, optional query `definitivo?: boolean`).
  - `[organizacion.controller.ts:OrganizacionController.listarRoles]` — `GET /organizacion/roles` (`@RequireAnyPermission('organizacion.ver', 'roles.ver', 'roles.editar', 'organizacion.editar')`, optional query `incluirInactivos?: boolean`).
  - `[organizacion.controller.ts:OrganizacionController.crearRol]` — `POST /organizacion/roles` (`@RequirePermission('roles.editar')`, `@Auditar({ entidad: 'Rol', accion: 'CREAR' })`), validated by `CrearRolSchema`.
  - `[organizacion.controller.ts:OrganizacionController.editarRol]` — `PATCH /organizacion/roles/:id` (`@RequirePermission('roles.editar')`, `@Auditar({ entidad: 'Rol', accion: 'EDITAR' })`), validated by `EditarRolSchema`.
  - `[organizacion.controller.ts:OrganizacionController.eliminarRol]` — `DELETE /organizacion/roles/:id` (`@RequirePermission('roles.editar')`, `@Auditar({ entidad: 'Rol', accion: 'ELIMINAR' })`).
  - `[organizacion.controller.ts:OrganizacionController.listarPermisos]` — `GET /organizacion/permisos` (`@RequireAnyPermission('organizacion.ver', 'roles.ver', 'roles.editar', 'organizacion.editar')`).
- `[organizacion.dto.ts:CrearRamaSchema]` / `[organizacion.dto.ts:EditarRamaSchema]` / `[organizacion.dto.ts:CrearRamaDto]` / `[organizacion.dto.ts:EditarRamaDto]` — Branch schemas and DTOs.
- `[organizacion.dto.ts:CrearUnidadSchema]` / `[organizacion.dto.ts:EditarUnidadSchema]` / `[organizacion.dto.ts:CrearUnidadDto]` / `[organizacion.dto.ts:EditarUnidadDto]` — Unit schemas and DTOs.
- `[organizacion.dto.ts:TipoMiembroRolSchema]` / `[organizacion.dto.ts:CrearRolSchema]` / `[organizacion.dto.ts:EditarRolSchema]` / `[organizacion.dto.ts:CrearRolDto]` / `[organizacion.dto.ts:EditarRolDto]` — Role schemas and DTOs supporting `permisos` (up to 200 keys) and per-permission `permisosAlcance`.
- `[organizacion.service.ts:OrganizacionService]` — Injectable service implementing branch, unit, role, and permission operations.

## Invariants

- `[organizacion.dto.ts:nombre]` & `[organizacion.dto.ts:RamaBase]` — Names are trimmed non-empty strings (`100` chars for `Rama`, `120` for `UnidadOrganizativa`, `80` for `Rol`); `edadMinima` and `edadMaxima` are integers in `0..120` with `edadMinima <= edadMaxima`; `ordenProgresion >= 1`.
- `[organizacion.service.ts:OrganizacionService.editarRama]` — Merged `edadMinima <= edadMaxima` must hold (`BadRequestException`).
- `[organizacion.dto.ts:CrearUnidadSchema]` & `[organizacion.service.ts:OrganizacionService.validarRamaDeUnidad]` — `TipoUnidad.SECCION_RAMA` requires a valid `ramaId`; `JEFATURA` and `SIN_RAMA_APOYO` require `ramaId == null`.
- `[organizacion.service.ts:OrganizacionService.assertGlobal]` — All mutating operations (`crearRama`, `editarRama`, `eliminarRama`, `crearUnidad`, `editarUnidad`, `eliminarUnidad`, `crearRol`, `editarRol`, `eliminarRol`) require `alcance.tipo === 'GLOBAL'` (`ForbiddenException`).
- `[organizacion.service.ts:OrganizacionService.obtenerHistorialUnidad]` — Enforces unit scope access via `assertUnidadEnAlcance(alcance, id)`. Each person's `dni` is returned only when the actor's `padron.ver` scope (`resolverAlcance(actor, 'padron.ver')`) is `GLOBAL` or a `UNIDAD` covering this unit; otherwise `dni: null`.
- `[organizacion.service.ts:OrganizacionService.asegurarNoDejarSinUnidadAlUltimoAdmin]` — Forbids deactivating a branch or unit (`editarRama`, `eliminarRama`, `editarUnidad`, `eliminarUnidad`) if it would leave zero active units for the last active global administrator of any permission in `PERMISOS_CRITICOS_ADMIN`.
- `[organizacion.service.ts:OrganizacionService.eliminarRama]` & `[organizacion.service.ts:OrganizacionService.eliminarUnidad]` — Hard deletion (`definitivo = true`) throws `ConflictException` (listing the counts) if the unit, or any unit of the branch, has anything in `CONTEO_DEPENDENCIAS_UNIDAD` (asignaciones, conceptos, planes, rubros, cuentas, pases, avisos, campamentos, asistencia, calendario, biblioteca), or the branch has `etapasProgresion`/`insigniasMiembro`; otherwise the FKs would turn unit-only records into global ones (`SET NULL`) or delete attendance/progress (`CASCADE`).
- `[organizacion.service.ts:OrganizacionService.resolverYValidarConfiguracionRol]` — Enforces consistency between `tipoUnidad` and `requiereRama` (`SECCION_RAMA` <-> `true`); `PROTAGONISTA` roles must have `AlcanceRol.PROPIO` (so no `UNIDAD`/`GLOBAL` permission, also with custom `permisosAlcance`), `requiereRama: true`, and `TipoUnidad.SECCION_RAMA`.
- `[organizacion.service.ts:OrganizacionService.crearRol]` & `[organizacion.service.ts:OrganizacionService.editarRol]` — `alcancePorDefecto` is always the highest scope among the role's permissions (`maximoAlcance`), regardless of the requested value; `editarRol` also corrects older roles saved below that maximum. Guards that read only `alcancePorDefecto` (global-user protection, last-admin, pases) therefore never see less than what the role grants. Migration `20261204120200_alcance_rol_maximo_permisos` raised existing roles.
- `[organizacion.service.ts:OrganizacionService.crearRol]` / `editarRol` / `eliminarRol` — Enforce `assertActorCubrePermisosConAlcance` (an actor cannot create, modify, grant, or delete roles with permissions or scopes exceeding their own) and validate permission keys against `prisma.permiso` and `normalizarYValidarPermisosConAlcance`.
- `[organizacion.service.ts:OrganizacionService.editarRol]` & `[organizacion.service.ts:OrganizacionService.eliminarRol]` — System roles (`esSistema: true`) cannot be archived or deleted (`BadRequestException`); roles with active assignments (`_count.asignaciones > 0`) cannot be archived or deleted (`ConflictException`); `asegurarNoBloquearUltimoAdmin` prevents removing `GLOBAL` scope for any permission in `PERMISOS_CRITICOS_ADMIN` if it would leave zero active global admin roles or zero active global admin assignments for that permission.

## Side Effects

- `[organizacion.service.ts:OrganizacionService.crearRama]` & `[organizacion.service.ts:OrganizacionService.editarRama]` — Insert or update `prisma.rama`.
- `[organizacion.service.ts:OrganizacionService.eliminarRama]` — Executes `prisma.$transaction` to either hard-delete child `prisma.unidadOrganizativa` rows and `prisma.rama` (`definitivo = true`) or deactivate them (`activa: false`).
- `[organizacion.service.ts:OrganizacionService.crearUnidad]` & `[organizacion.service.ts:OrganizacionService.editarUnidad]` — Insert or update `prisma.unidadOrganizativa`.
- `[organizacion.service.ts:OrganizacionService.eliminarUnidad]` — Hard-deletes (`definitivo = true`) or deactivates (`activa: false`) `prisma.unidadOrganizativa` inside a transaction.
- `[organizacion.service.ts:OrganizacionService.crearRol]` — Inserts `prisma.rol` with nested `prisma.rolPermiso` links (`esSistema: false`, `activo: true`).
- `[organizacion.service.ts:OrganizacionService.editarRol]` — Runs `runInTx` to replace `prisma.rolPermiso` rows (`deleteMany` + `createMany` when permissions change) and update `prisma.rol`.
- `[organizacion.service.ts:OrganizacionService.eliminarRol]` — Runs `runInTx` to archive `prisma.rol` (`activo: false`) if historical `asignacionMiembro` or `solicitudPase` rows reference it, or hard-delete `prisma.rol` otherwise.

## Verification

- Run: `npm run typecheck && npm test`
