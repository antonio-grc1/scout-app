# Recordatorios (`backend/src/recordatorios`)

## Overview

Provides the public health-check endpoint (`GET /salud`), automated daily reminder job execution (`POST /tareas/recordatorios` secured by `X-Cron-Secret`), and global configuration management (`ConfiguracionRecordatorios`) for sending upcoming fee-due and pending-dossier reminders via `AvisosService`.

## Interface

- `[recordatorios.module.ts:RecordatoriosModule]` — NestJS module importing `AvisosModule`, registering `RecordatoriosController`, and providing `RecordatoriosService`.
- `[recordatorios.controller.ts:RecordatoriosController]` — REST controller mounted at root `@Controller()`:
  - `[recordatorios.controller.ts:RecordatoriosController.salud]` — `@Public() GET /salud`. Lightweight liveness endpoint returning `{ ok: true }` without touching the database.
  - `[recordatorios.controller.ts:RecordatoriosController.ejecutarDesdeCron]` — `@Public() POST /tareas/recordatorios` (`@HttpCode(200)`). Validates `x-cron-secret` header against `env.CRON_SECRET` via `timingSafeEqual` and triggers `RecordatoriosService.ejecutar()`.
  - `[recordatorios.controller.ts:RecordatoriosController.obtener]` — `GET /configuracion/recordatorios` (`@RequirePermission('organizacion.editar')`, requires `GLOBAL` scope).
  - `[recordatorios.controller.ts:RecordatoriosController.guardar]` — `PUT /configuracion/recordatorios` (`@RequirePermission('organizacion.editar')`, `@Auditar({ entidad: 'Recordatorios', accion: 'EDITAR' })`, requires `GLOBAL` scope), validated by `GuardarConfigRecordatoriosSchema`.
  - `[recordatorios.controller.ts:RecordatoriosController.ejecutarAhora]` — `POST /configuracion/recordatorios/ejecutar` (`@RequirePermission('organizacion.editar')`, `@HttpCode(200)`, requires `GLOBAL` scope).
- `[recordatorios.dto.ts:GuardarConfigRecordatoriosSchema]` / `[recordatorios.dto.ts:GuardarConfigRecordatoriosDto]` — Zod schema and DTO `{ cuotasActivo: boolean, cuotasDiasAntes: int(0..30), legajosActivo: boolean, legajosCadaDias: int(1..90), enviarPush: boolean, enviarEmail: boolean }`.
- `[recordatorios.service.ts:ResultadoRecordatorios]` — Exported result interface `{ ejecutadoEn, omitido?, cuotas?, legajos?, errores? }`.
- `[recordatorios.service.ts:RecordatoriosService]` — Injectable service implementing `obtenerConfig`, `guardarConfig`, and `ejecutar`.

## Invariants

- `[recordatorios.controller.ts:RecordatoriosController.ejecutarDesdeCron]` — Throws `ServiceUnavailableException` when `env.CRON_SECRET` is unset, and `UnauthorizedException` when `x-cron-secret` fails constant-time `secretoValido` comparison.
- `[recordatorios.controller.ts:assertGlobal]` — Configuration read/write and manual execution endpoints forbid non-`GLOBAL` callers (`ForbiddenException`).
- `[recordatorios.service.ts:RecordatoriosService.ejecutar]` — Aborts early with `omitido` if both `cuotasActivo` and `legajosActivo` are `false` or if `remitenteUsuarioId` is null. Uses an atomic `updateMany` lock on `ConfiguracionRecordatorios(id = 1)` requiring `ultimaEjecucion` to be null or older than `PAUSA_ENTRE_EJECUCIONES_MS` (`5 * 60 * 1000` ms) to prevent duplicate concurrent/repeated runs.
- `[recordatorios.service.ts:RecordatoriosService.recordarCuotasPorVencer]` — Targets active users with `PENDIENTE` or `PARCIAL` `CargoMiembro` (`montoPagado < montoFinal`) whose concept `fechaVencimiento` falls between `fechaIsoArgentinaHoy()` and `hoy + diasAntes`; sends at most once per `(TIPO_CUOTA, 'concepto:<id>', usuarioId)` tracked in `RecordatorioEnviado`.
- `[recordatorios.service.ts:RecordatoriosService.registrarYEnviar]` / `renovarYEnviar` — Every reminder writes its `RecordatorioEnviado` rows before calling `AvisosService.crearDelSistema`; if the announcement fails, only the rows written by that call are removed (or restored to their previous `enviadoAt` for periodic reminders), so a failure is retried next run and a successful send is never repeated.
- `[recordatorios.service.ts:RecordatoriosService.recordarLegajosPendientes]` — Runs only if active `PlantillaFormulario` records exist for `anioActual()`; targets active users with at least one active assignment and zero non-`BORRADOR` `EntregaFormulario` in the current year; throttles per user using `legajosCadaDias` (`enviadoAt > Date.now() - cadaDias * DIA_MS + 3_600_000`).

## Side Effects

- `[recordatorios.service.ts:RecordatoriosService.obtenerConfig]` & `[recordatorios.service.ts:RecordatoriosService.guardarConfig]` — Upsert `prisma.configuracionRecordatorios` (`id = 1`).
- `[recordatorios.service.ts:RecordatoriosService.ejecutar]` — Updates `prisma.configuracionRecordatorios.ultimaEjecucion` and `ultimoResultadoJson`; dispatches announcements via `AvisosService.crear` (potentially triggering Web Push and email delivery) and inserts/upserts `prisma.recordatorioEnviado` deduplication records.

## Verification

- Run: `npm run typecheck && npm test`
