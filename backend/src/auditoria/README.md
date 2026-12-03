# Auditoria (`backend/src/auditoria`)

## Overview
Provides append-only audit logging (`AuditoriaModule`, `AuditoriaInterceptor`, `@Auditar` decorator) that records sensitive mutations in PostgreSQL (`RegistroAuditoria` / `registros_auditoria`) with before/after snapshots and secret scrubbing, plus a global-scope paginated query endpoint (`AuditoriaController`).

## Interface
- `[auditoria.module.ts:AuditoriaModule]` — Registers `AuditoriaController` and binds `AuditoriaInterceptor` globally via `APP_INTERCEPTOR`
- `[auditoria.interceptor.ts:AUDITAR_KEY] = 'auditoria:auditar'`
- `[auditoria.interceptor.ts:OpcionesAuditar]` — `{ entidad: string; accion: string }`
- `[auditoria.interceptor.ts:Auditar] (opciones: OpcionesAuditar) => CustomDecorator<string>`
- `[auditoria.interceptor.ts:resumirParaAuditoria] (valor: unknown, profundidad?: number) => unknown`
- `[auditoria.interceptor.ts:valoresAnteriores] (registro: Record<string, unknown> | null, datos: unknown) => Record<string, unknown> | null`
- `[auditoria.interceptor.ts:AuditoriaInterceptor]` — Global `NestInterceptor`
- `[auditoria.controller.ts:ListarAuditoriaSchema]` / `[auditoria.controller.ts:ListarAuditoriaDto]` — Query schema (`entidad?`, `usuarioId?`, `desde?`, `hasta?`, `pagina` default `1`, `porPagina` `1..100` default `50`)
- `[auditoria.controller.ts:AuditoriaController]` — `@Controller('auditoria')`
- `[auditoria.controller.ts:AuditoriaController.listar]` — `GET /auditoria` (`@RequirePermission('auditoria.ver')`)

## Invariants
- `[auditoria.controller.ts:AuditoriaController.listar]` — Requires `alcance.tipo === 'GLOBAL'` (throws `ForbiddenException` otherwise); parses `desde`/`hasta` day boundaries via `parsearLimiteDia`.
- `[auditoria.interceptor.ts:AuditoriaInterceptor]` — Only activates on route handlers decorated with `@Auditar(opciones)`.
- `[auditoria.interceptor.ts:resumirParaAuditoria]` & `[auditoria.interceptor.ts:valoresAnteriores]` — Redacts keys matching `CLAVES_OCULTAS` (`/pass|clave|token|secret|pdfBase64|contenidoBase64|p256dh|auth$/i`), truncates strings to `300` chars, caps arrays at `50` items, and caps object nesting at depth `3`.
- `[auditoria.interceptor.ts:AuditoriaInterceptor.leerAntes]` — Only queries pre-change DB state when `opciones.accion === 'EDITAR'` and `opciones.entidad` is mapped in `ORIGEN_EDICION` with a valid positive 32-bit integer route parameter.
- `[auditoria.interceptor.ts:AuditoriaInterceptor.registrar]` — Fire-and-forget write: failures to insert into `registroAuditoria` are logged and sent to `reportarError` without failing or delaying the audited HTTP response.

## Side Effects
- `[auditoria.interceptor.ts:AuditoriaInterceptor]` — Conditionally queries the target Prisma model before handler execution (`findUnique`), inserts a row into `prisma.registroAuditoria`, and logs/reports errors via `Logger` and `reportarError` (`../common/monitoreo/sentry.js`) on failure.
- `[auditoria.controller.ts:AuditoriaController.listar]` — Queries `prisma.registroAuditoria.count` and `findMany`.

## Verification
- Run: `npm run typecheck && npm test`
