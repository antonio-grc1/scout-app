# Miembros (`backend/src/miembros`)

## Overview

Manages member profiles (`Usuario`), sibling lookups and family group linking (`GrupoFamiliar`), unit/role assignments (`AsignacionMiembro`), internal member notes (`NotaMiembro`), and Cruz del Sur affiliation roster exports. Enforces scope-based (`GLOBAL`, `UNIDAD`, `PROPIO`), field-level, and dominance permissions (`assertActorDominaObjetivo`), protects against deactivating the last active global administrator for critical permissions, and synchronizes member lifecycle changes with treasury charges and welcome emails.

## Interface

- `[miembros.module.ts:MiembrosModule]` — NestJS module importing `TesoreriaModule`, registering `MiembrosController` and `MiembrosService`, and exporting `MiembrosService`.
- `[miembros.controller.ts:MiembrosController]` — REST controller mounted at `@Controller('miembros')`:
  - `[miembros.controller.ts:MiembrosController.listar]` — `GET /miembros` (`@RequirePermission('padron.ver')`), validated by `ListarMiembrosSchema`.
  - `[miembros.controller.ts:MiembrosController.exportarAfiliacion]` — `GET /miembros/exportar-afiliacion` (`@RequirePermission('padron.ver')`), validated by `ExportarAfiliacionSchema`.
  - `[miembros.controller.ts:MiembrosController.obtenerMiPerfil]` — `GET /miembros/mi-perfil` (authenticated user's own profile).
  - `[miembros.controller.ts:MiembrosController.actualizarMiPerfil]` — `PATCH /miembros/mi-perfil`, validated by `ActualizarMiPerfilSchema`.
  - `[miembros.controller.ts:MiembrosController.buscarHermanosPorCriterio]` — `GET /miembros/hermanos/buscar` (`@RequireAnyPermission('padron.editar', 'cobranzas.editar', 'caja.editar')`).
  - `[miembros.controller.ts:MiembrosController.buscarHermano]` — `GET /miembros/hermano/:dni` (`@RequirePermission('padron.editar')`).
  - `[miembros.controller.ts:MiembrosController.obtener]` — `GET /miembros/:id` (`@RequirePermission('padron.ver')`, `@PermitirAutogestionPropia()`), optional `cicloAnio`.
  - `[miembros.controller.ts:MiembrosController.obtenerFoto]` — `GET /miembros/:id/foto` (`@RequirePermission('padron.ver')`, `@PermitirAutogestionPropia()`): serves the profile photo bytes; with `?v=<fotoArchivoId>` it is cached as `private, immutable`, otherwise `private, no-cache`; answers `304` on a matching `ETag`.
  - `[miembros.controller.ts:MiembrosController.subirFoto]` — `PUT /miembros/:id/foto` (`@RequirePermission('padron.editar')`, `@PermitirAutogestionPropia()`, `@Auditar({ entidad: 'FotoMiembro', accion: 'EDITAR' })`), validated by `SubirFotoPerfilSchema`.
  - `[miembros.controller.ts:MiembrosController.eliminarFoto]` — `DELETE /miembros/:id/foto` (same permissions, `@Auditar({ entidad: 'FotoMiembro', accion: 'ELIMINAR' })`).
  - `[miembros.controller.ts:MiembrosController.crear]` — `POST /miembros` (`@RequirePermission('padron.editar')`), validated by `CrearMiembroSchema`.
  - `[miembros.controller.ts:MiembrosController.editar]` — `PATCH /miembros/:id` (`@RequirePermission('padron.editar')`), validated by `EditarMiembroSchema`.
  - `[miembros.controller.ts:MiembrosController.eliminarDefinitivo]` — `DELETE /miembros/:id` (`@RequirePermission('padron.editar')`, `@Auditar({ entidad: 'Miembro', accion: 'ELIMINAR' })`), optional query `forzarFichas?: boolean`.
  - `[miembros.controller.ts:MiembrosController.agregarAsignacion]` — `POST /miembros/:id/asignaciones` (`@RequirePermission('pases.editar')`, `@Auditar({ entidad: 'AsignacionRol', accion: 'CREAR' })`), validated by `CrearAsignacionSchema`.
  - `[miembros.controller.ts:MiembrosController.cerrarAsignacion]` — `DELETE /miembros/:id/asignaciones/:asignacionId` (`@RequirePermission('pases.editar')`, `@Auditar({ entidad: 'AsignacionRol', accion: 'ELIMINAR' })`).
  - `[miembros.controller.ts:MiembrosController.listarNotas]` — `GET /miembros/:id/notas` (`@RequirePermission('padron.ver')`), optional `cicloAnio`.
  - `[miembros.controller.ts:MiembrosController.crearNota]` — `POST /miembros/:id/notas` (`@RequirePermission('padron.editar')`, `@Auditar({ entidad: 'NotaMiembro', accion: 'CREAR' })`), validated by `CrearNotaMiembroSchema`.
  - `[miembros.controller.ts:MiembrosController.eliminarNota]` — `DELETE /miembros/:id/notas/:notaId` (`@RequirePermission('padron.editar')`, `@Auditar({ entidad: 'NotaMiembro', accion: 'ELIMINAR' })`).
- `[miembros.dto.ts:TipoMiembroSchema]` / `[miembros.dto.ts:CAMPOS_EDITABLES_PROPIOS]` — Member type enum (`'PROTAGONISTA' | 'EDUCADOR'`) and self-editable field tuple (`['emailContacto', 'telefonoContacto', 'datosFijosJson']`).
- `[miembros.dto.ts:CrearMiembroSchema]` / `[miembros.dto.ts:EditarMiembroSchema]` / `[miembros.dto.ts:ActualizarMiPerfilSchema]` / `[miembros.dto.ts:ListarMiembrosSchema]` / `[miembros.dto.ts:ExportarAfiliacionSchema]` / `[miembros.dto.ts:CrearAsignacionSchema]` / `[miembros.dto.ts:CrearNotaMiembroSchema]` — Zod schemas and inferred DTOs.
- `[miembros.dto.ts:SubirFotoPerfilSchema]` / `[miembros.dto.ts:LIMITE_FOTO_PERFIL_BYTES]` — Profile photo upload (JPEG/PNG/WebP base64; no authorization confirmation is asked) and its 200 KB cap.
- `[miembros.service.ts:MIEMBRO_SELECT]` — Prisma `UsuarioSelect` projection excluding `passwordHash` and `EstadoCargo.ANULADO` charges.
- `[miembros.service.ts:MiembrosService]` — Injectable service implementing member CRUD, affiliation export, sibling search, assignment lifecycle, internal notes, and anti-lockout guards.

## Invariants

- `[miembros.dto.ts:CrearMiembroSchema]` & `[miembros.dto.ts:EditarMiembroSchema]` — `dni` matches `/^[0-9A-Za-z]{6,20}$/`, `fechaNacimiento`/`fechaIngreso` are ISO dates (`YYYY-MM-DD`), `nombre`/`apellido` are 1–100 chars, `emailContacto` <= 150 chars, `telefonoContacto` <= 50 chars, `datosFijosJson` has <= 100 keys, and `cicloAnio` is in `2000..2100`.
- `[miembros.dto.ts:ListarMiembrosSchema]` — `pagina >= 1` (default `1`), `porPagina`/`limite` in `1..200` (default `50`), `ids` deduplicated up to `200` positive ints.
- `[miembros.service.ts:MIEMBRO_SELECT]` — Never exposes `passwordHash` and filters out `EstadoCargo.ANULADO` charges.
- `[miembros.service.ts:MiembrosService.exportarAfiliacion]` — Rejects `PROPIO` scope (`ForbiddenException`); enriches non-clinical dossier fields only when caller has `legajos.ver` (`GLOBAL` or matching `UNIDAD`).
- `[miembros.service.ts:MiembrosService.buscarHermano]` & `[miembros.service.ts:MiembrosService.buscarHermanosPorCriterio]` — Reject `PROPIO` scope (`ForbiddenException`), require active members within scope, and filter shared keys with `clavesCopiables()` (`clavesCopiablesEntreHermanos` + `CLAVES_FAMILIARES_ESTANDAR`), capping text search at `15` results.
- `[miembros.service.ts:MiembrosService.crear]` — When `soloEnviarPorCorreo` is `true`, requires `emailContacto` and an available `MailerService` (`BadRequestException`); sets a random initial password from `generarClaveTemporal()` (never the DNI) with `requiereCambioClave: true`, returning it as `claveTemporal` unless it was emailed successfully under `soloEnviarPorCorreo`; validates `hermanoDni !== dto.dni`, unit scope (`assertUnidadEnAlcance`), and role grantability (`assertPuedeOtorgar`); non-`GLOBAL` callers cannot grant educator roles.
- `[miembros.service.ts:MiembrosService.editar]` — `PROPIO` scope or self-edit without `GLOBAL` `padron.editar` is restricted to `CAMPOS_EDITABLES_PROPIOS`; editing sensitive fields (`nombre`, `apellido`, `dni`, `fechaNacimiento`, `fechaIngreso`, `tipoMiembro`, `activo`) with `UNIDAD` `padron.editar` requires covering every active unit of the target (`every()`); modifying health keys in `CLAVES_SALUD_DATOS_FIJOS` on another member additionally requires `legajos.editar` over the target's units; non-`GLOBAL` actors cannot edit `GLOBAL` users and must satisfy `assertActorDominaObjetivo`.
- `[miembros.service.ts:MiembrosService.editar]` & `[miembros.service.ts:MiembrosService.actualizarMiPerfil]` — Run `datosFijosJson` merge inside `$transaction` with `FOR UPDATE` row lock, sanitize keys via `sanitizarJsonPlano`, and delete keys whose incoming value is `null`.
- `[miembros.service.ts:MiembrosService.eliminarDefinitivo]` — Requires `GLOBAL` scope (`ForbiddenException`), forbids self-deletion, requires `objetivo.activo === false`, enforces `assertActorDominaObjetivo`, and blocks (`ConflictException` with optional `puedeForzarFichas: true`) if the user has non-void/paid/imputed charges, payments, movements, expenses, events/orders/tickets, positive `saldoAFavor`, validated other-member dossiers, or own non-draft dossiers (unless `forzarFichas = true`).
- `[miembros.service.ts:MiembrosService.agregarAsignacion]` & `[miembros.service.ts:MiembrosService.cerrarAsignacion]` — Forbid `PROPIO` scope, forbid non-`GLOBAL` actors from managing educators, `GLOBAL` users, or their own user, prevent duplicate active `(usuarioId, unidadId, rolId)` assignments (`ConflictException`), and soft-close assignments (`activo: false, fechaFin: hoyUtc()`) via optimistic `updateMany`.
- `[miembros.service.ts:MiembrosService.asegurarNoDesactivarUltimoAdmin]` — Prevents deactivating a user or closing an assignment if doing so would leave zero active global administrators holding any permission in `PERMISOS_CRITICOS_ADMIN`.
- `[miembros.service.ts:MiembrosService.subirFoto]` / `eliminarFoto` / `obtenerFoto` — The target must be inside `filtroUsuariosPorAlcance(alcance)` (`NotFoundException` otherwise); non-`GLOBAL` actors cannot change the photo of a `GLOBAL` user other than themselves. Uploads go through `StorageService.guardarBase64` restricted to images and `LIMITE_FOTO_PERFIL_BYTES`; the previous photo file is deleted in the same transaction, and the new file is deleted if assigning it fails.
- `[miembros.service.ts:MiembrosService.listarNotas]` / `crearNota` / `eliminarNota` — Forbid `PROPIO` scope (`ForbiddenException`); non-`GLOBAL` actors cannot create or delete notes on `GLOBAL` users (except self).

## Side Effects

- `[miembros.service.ts:MiembrosService.actualizarMiPerfil]` — Updates `prisma.usuario` inside a `FOR UPDATE` transaction.
- `[miembros.service.ts:MiembrosService.crear]` — Executes `prisma.$transaction` creating optional `prisma.grupoFamiliar`, `prisma.usuario`, and `prisma.asignacionMiembro`, and invoking `TesoreriaService.sincronizarCuotasMiembroActivoEnTx`; sends welcome email via `MailerService.enviarBienvenidaAlta` (synchronously when `soloEnviarPorCorreo`, fire-and-forget otherwise).
- `[miembros.service.ts:MiembrosService.editar]` — Updates `prisma.usuario` (incrementing `tokenVersion` on deactivation), runs `TesoreriaService.anularCargosImpagosDeMiembroEnTx` on deactivation or `sincronizarCuotasMiembroActivoEnTx` on activation / `tipoMiembro` / `fechaIngreso` change.
- `[miembros.service.ts:MiembrosService.eliminarDefinitivo]` — Deletes optional `prisma.entregaFormulario`, voided `prisma.cargoMiembro`, `prisma.usuario`, and singleton `prisma.grupoFamiliar` (recalculating remaining member's charges via `TesoreriaService.recalcularCargosPendientesDeUsuariosEnTx`).
- `[miembros.service.ts:MiembrosService.agregarAsignacion]` & `[miembros.service.ts:MiembrosService.cerrarAsignacion]` — Create or soft-close `prisma.asignacionMiembro` and invoke `TesoreriaService.sincronizarCuotasMiembroActivoEnTx` inside `$transaction`.
- `[miembros.service.ts:MiembrosService.crearNota]` & `[miembros.service.ts:MiembrosService.eliminarNota]` — Insert or delete `prisma.notaMiembro` rows.
- `[miembros.service.ts:MiembrosService.subirFoto]` & `[miembros.service.ts:MiembrosService.eliminarFoto]` — Create/delete `prisma.archivoAdjunto` rows and update `usuario.fotoArchivoId`. `eliminarDefinitivo` also deletes the member's photo file.

## Verification

- Run: `npm run typecheck && npm test`
