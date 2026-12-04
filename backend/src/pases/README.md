# Pases (`backend/src/pases`)

## Overview

Manages member progression and role/unit transitions (`pases`) across branches and units within the scout group. Provides pure age/cohort progression suggestion logic (`sugerirPase`) based on the school-cycle cutoff date (June 30), transactional execution of single or batch passes, and a two-step inter-unit `SolicitudPase` approval workflow when non-global actors transfer members to multi-section branches outside their scope, synchronizing treasury quotas.

## Interface

- `[pases.module.ts:PasesModule]` — NestJS module importing `forwardRef(() => TesoreriaModule)`, registering `PasesController` and `PasesService`, and exporting `PasesService`.
- `[pases.controller.ts:PasesController]` — REST controller mounted at `@Controller('pases')`:
  - `[pases.controller.ts:PasesController.candidatos]` — `GET /pases/candidatos` (`@RequirePermission('pases.ver')`), validated by `CandidatosQuerySchema`.
  - `[pases.controller.ts:PasesController.listarSolicitudes]` — `GET /pases/solicitudes` (`@RequirePermission('pases.ver')`). Lists pending `SolicitudPase` records visible to the caller.
  - `[pases.controller.ts:PasesController.ejecutar]` — `POST /pases` (`@RequirePermission('pases.editar')`), validated by `PaseSchema`.
  - `[pases.controller.ts:PasesController.ejecutarLote]` — `POST /pases/lote` (`@RequirePermission('pases.editar')`), validated by `PasesLoteSchema`.
  - `[pases.controller.ts:PasesController.aprobarSolicitud]` — `POST /pases/solicitudes/:id/aprobar` (`@RequirePermission('pases.editar')`), validated by `AprobarSolicitudPaseSchema`.
  - `[pases.controller.ts:PasesController.rechazarSolicitud]` — `POST /pases/solicitudes/:id/rechazar` (`@RequirePermission('pases.editar')`), validated by `RechazarSolicitudPaseSchema`.
- `[pases.service.ts:PasesService]` — Injectable service exposing `candidatos`, `ejecutar`, `ejecutarLote`, `listarSolicitudes`, `aprobarSolicitud`, and `rechazarSolicitud`.
- `[pases.logic.ts:sugerirPase]` — Pure function `(fechaNacimiento: Date, ramaActual: RamaLite, ramas: RamaLite[], fechaReferencia?: Date) => { edad: number; camada: number; sugerencia: SugerenciaPase } | null`.
- `[pases.logic.ts:RamaLite]` — Interface `{ id: number, nombre: string, edadMinima: number, edadMaxima: number, ordenProgresion: number }`.
- `[pases.logic.ts:SugerenciaPase]` — Discriminated union `{ tipo: 'PROGRESION'; ramaSugerida: RamaLite } | { tipo: 'EGRESO' }`.
- `[pases.logic.ts:calcularAnioCamada]` & `[pases.logic.ts:fechaCorteCicloEscolar]` — Re-exported utilities from `../common/utils/fechas.util.js`.
- `[pases.dto.ts:CandidatosQuerySchema]` / `[pases.dto.ts:CandidatosQueryDto]` — Query parameters (`fechaReferencia?: iso.date`, `unidadId?: positive int`).
- `[pases.dto.ts:PaseSchema]` / `[pases.dto.ts:PaseDto]` — Single pass DTO (`asignacionOrigenId`, `unidadDestinoId?`, `rolDestinoId?`, `cicloAnio?`).
- `[pases.dto.ts:PasesLoteSchema]` / `[pases.dto.ts:PasesLoteDto]` — Batch pass DTO (`pases: PaseSchema[]`, 1..200 items, unique `asignacionOrigenId`).
- `[pases.dto.ts:AprobarSolicitudPaseSchema]` / `[pases.dto.ts:AprobarSolicitudPaseDto]` — Approval DTO (`unidadDestinoId?: positive int`).
- `[pases.dto.ts:RechazarSolicitudPaseSchema]` / `[pases.dto.ts:RechazarSolicitudPaseDto]` — Rejection/cancellation DTO (`motivo?: string <= 255`).

## Invariants

- `[pases.dto.ts:PaseSchema]` & `[pases.dto.ts:PasesLoteSchema]` — `cicloAnio` must be an integer in `2000..2100`; `pases` batch has 1..200 unique `asignacionOrigenId` entries.
- `[pases.logic.ts:sugerirPase]` — Returns `null` if age at `fechaReferencia` (default `fechaCorteCicloEscolar()`, June 30) is `<= ramaActual.edadMaxima`; returns `{ tipo: 'EGRESO' }` if no higher `ordenProgresion` branch exists or age exceeds the highest branch's `edadMaxima`; otherwise returns `{ tipo: 'PROGRESION', ramaSugerida }`.
- `[pases.service.ts:PasesService.candidatos]` — Returns `[]` for `PROPIO` scope; enforces `assertUnidadEnAlcance(alcance, q.unidadId)` when `q.unidadId` is given; evaluates active assignments of active users in active `SECCION_RAMA` units whose `tipoMiembroEfectivo` is `'PROTAGONISTA'`.
- `[pases.service.ts:PasesService.aplicarPases]` — Origin assignment must exist (`NotFoundException`), have `activo: true` (`ConflictException`), and belong to an active user (`BadRequestException`). Actor must have scope over `origen.unidadId` (`assertUnidadEnAlcance`) and privilege to grant `origen.rol` (`assertPuedeOtorgar`); non-`GLOBAL` actors cannot transfer educators or execute self-passes, nor move a user with any other active `GLOBAL` assignment or any active assignment they do not dominate (`assertActorDominaObjetivo` over all of the user's active assignments) (`ForbiddenException`).
- `[pases.service.ts:PasesService.aplicarPases]` — Destination unit must exist and be active; `TipoUnidad.JEFATURA` requires explicit `rolDestinoId`; when `rolDestinoId` is omitted for `SECCION_RAMA` and origin is `'PROTAGONISTA'` with `edad >= edadEgreso` (highest active branch `edadMaxima`, default `21`), auto-selects a non-privileged `'EDUCADOR'` role (`requiereRama: true`); non-`GLOBAL` actors can only assign non-educator roles within the same or immediately next `SECCION_RAMA` branch.
- `[pases.service.ts:PasesService.aplicarPases]` — Rejects no-op passes (`unidadDestino.id === origen.unidadId && rolDestino.id === origen.rolId`), duplicate active `(usuarioId, unidadId, rolId)` assignments (`ConflictException`), and passes that remove the last active global administrator holding any permission in `PERMISOS_CRITICOS_ADMIN`.
- `[pases.service.ts:PasesService.aplicarPases]` — Two-step flow: when a non-`GLOBAL` actor passes to a `unidadDestino` outside their scope whose `ramaId` has `> 1` active `SECCION_RAMA` units, creates a `SolicitudPase` (`EstadoSolicitudPase.PENDIENTE`) instead of executing immediately (rejecting duplicates with `ConflictException`).
- `[pases.service.ts:PasesService.cerrarYCrearAsignacionEnTx]` — Uses optimistic `updateMany({ where: { id: asignacionOrigenId, activo: true } })` requiring `count === 1` (`ConflictException`).
- `[pases.service.ts:PasesService.aprobarSolicitud]` & `[pases.service.ts:PasesService.rechazarSolicitud]` — Approval requires `GLOBAL` or destination unit (`esReceptor`) scope, allows overriding `unidadDestinoId` only to another active `SECCION_RAMA` in the same `ramaId` within scope, and uses optimistic `updateMany({ where: { id: solicitudId, estado: EstadoSolicitudPase.PENDIENTE } })`. Rejection sets `RECHAZADA` when called by receptor (`GLOBAL` or destination unit) or `CANCELADA` when called by emitter (`unidadOrigenId`).

## Side Effects

- `[pases.service.ts:PasesService.ejecutar]` & `[pases.service.ts:PasesService.ejecutarLote]` — Execute atomic Prisma `$transaction` blocks (`timeout: 30_000` ms for batch).
- `[pases.service.ts:PasesService.aplicarPases]` — Inserts `prisma.solicitudPase` (`PENDIENTE`) when two-step approval is triggered.
- `[pases.service.ts:PasesService.cerrarYCrearAsignacionEnTx]` — Soft-closes origin `prisma.asignacionMiembro` (`activo: false, fechaFin: hoyUtc()`), optionally promotes `prisma.usuario.tipoMiembro = 'EDUCADOR'`, creates the new active `prisma.asignacionMiembro`, and invokes `TesoreriaService.sincronizarCuotasMiembroActivoEnTx` when injected.
- `[pases.service.ts:PasesService.aprobarSolicitud]` & `[pases.service.ts:PasesService.rechazarSolicitud]` — Update `prisma.solicitudPase` (`APROBADA`, `RECHAZADA`, or `CANCELADA`) inside `$transaction` (and execute `cerrarYCrearAsignacionEnTx` on approval).

## Verification

- Run: `npm run typecheck && npm test`
