# Backend Source (`backend/src`) Blueprint

## System Overview
Core NestJS 12 REST API source tree for the **Grupo Scout Juan XXIII** management backend. Served under the global `/api` prefix and backed by PostgreSQL via Prisma ORM, it enforces HttpOnly-cookie JWT authentication, real-time database role/permission hydration, hierarchical scoped RBAC (`GLOBAL` > `UNIDAD` > `PROPIO`), append-only audit logging, privacy-scrubbed Sentry error monitoring, and domain workflows across attendance, announcements, resource library, unified calendar, camps, dynamic dossiers (`legajos`), member profiles, organizational structure, cohort passes, scout progression, automated reminders, and treasury/events (`tesoreria`).

## Local Interface & Invariants
- **Interface**:
  - `[app.module.ts:AppModule]`: Root NestJS `@Module` importing `PrismaModule`, `StorageModule`, `MailerModule`, `AuthModule`, `OrganizacionModule`, `MiembrosModule`, `PasesModule`, `LegajosModule`, `TesoreriaModule`, `AvisosModule`, `BibliotecaModule`, `CalendarioModule`, `CampamentosModule`, `AuditoriaModule`, `AsistenciaModule`, `ProgresionModule`, and `RecordatoriosModule`; registers global `APP_GUARD` providers `JwtAuthGuard` and `ScopedRbacGuard`.
  - `[main.ts:bootstrap]`: Top-level async entrypoint that initializes Sentry (`iniciarSentry()`), creates the NestJS application from `AppModule`, disables `x-powered-by`, attaches security headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`), configures 10 MB JSON/urlencoded limits, sets global prefix `'api'`, registers `SentryExceptionFilter` and `PrismaExceptionFilter`, configures CORS with `credentials: true`, enables shutdown hooks, and listens on `env.PORT`.
- **Invariants**:
  - `[app.module.ts:AppModule]`: Global guard execution order is fixed: `JwtAuthGuard` runs first (cookie JWT validation, `tokenVersion` check, active assignment hydration, pending password-change enforcement), followed by `ScopedRbacGuard` (scoped RBAC authorization).
  - `[main.ts:bootstrap]`: Global exception filters are ordered `[SentryExceptionFilter, PrismaExceptionFilter]` so Prisma errors are mapped cleanly before catch-all 5xx reporting, and all HTTP routes live under `/api`.
  - `[main.ts:bootstrap]`: CORS allows explicit comma-separated `env.CORS_ORIGIN` entries when set; in `production` without `CORS_ORIGIN`, falls back to non-localhost `env.APP_URL` origin (or `false`); in non-production allows all origins (`true`).
- **Side Effects**:
  - `[main.ts:bootstrap]`: Calls `iniciarSentry()`, instantiates the NestJS HTTP server with Express body parsers and security middleware, registers OS shutdown hooks (`app.enableShutdownHooks()`), and binds to `env.PORT`.

## Subdirectories & System Boundaries
- **asistencia**: [./asistencia/README.md](./asistencia/README.md) — Attendance grid and annual member/unit attendance reporting for active `SECCION_RAMA` sections.
- **auditoria**: [./auditoria/README.md](./auditoria/README.md) — Append-only audit logging via global `AuditoriaInterceptor` (`@Auditar`) with before/after diffing and secret redaction, plus `GLOBAL`-scoped query endpoint.
- **auth**: [./auth/README.md](./auth/README.md) — DNI authentication, HttpOnly cookie JWT sessions, `tokenVersion` revocation, public auth rate limiting, password recovery/reset, and scope-enforced admin password resets.
- **avisos**: [./avisos/README.md](./avisos/README.md) — Internal announcements, read-receipt tracking, VAPID Web Push subscriptions, and optional bulk email dispatch.
- **biblioteca**: [./biblioteca/README.md](./biblioteca/README.md) — Digital resource library supporting HTTPS links and binary attachments scoped by unit and audience with offline flags.
- **calendario**: [./calendario/README.md](./calendario/README.md) — Unified group calendar aggregating activities, camps, economic events, fee due dates, and birthdays plus token-authenticated iCalendar feeds.
- **campamentos**: [./campamentos/README.md](./campamentos/README.md) — Camp management, member attendance confirmation, educator roster management, optional notices, and automatic camp fee charge lifecycle.
- **common**: [./common/README.md](./common/README.md) — Shared cross-cutting infrastructure: decorators, Prisma exception filter, auth/RBAC guards, Sentry monitoring, Zod validation pipe, 33-permission RBAC scope engine, PostgreSQL file storage, auth types, and pure domain utilities.
- **config**: [./config/README.md](./config/README.md) — Eager Zod-validated environment configuration loader (`env`, `Env`).
- **legajos**: [./legajos/README.md](./legajos/README.md) — Dynamic dossier templates (`PlantillaFormulario`), sibling preloading, submission snapshots (`EntregaFormulario`) with SHA-256 verification hashes, QR verification/physical validation, and adult collaborator extraction.
- **mailer**: [./mailer/README.md](./mailer/README.md) — Global outbound email service supporting AES-256-GCM encrypted DB configuration, env fallback, Brevo HTTPS API or `nodemailer` SMTP transport, and global admin endpoints.
- **miembros**: [./miembros/README.md](./miembros/README.md) — Member profiles (`Usuario`), sibling lookup/linking (`GrupoFamiliar`), unit/role assignments (`AsignacionMiembro`), internal notes (`NotaMiembro`), Cruz del Sur affiliation export, and last-admin lockout protection.
- **organizacion**: [./organizacion/README.md](./organizacion/README.md) — Scout group branches (`Rama`), organizational units (`UnidadOrganizativa`), roles (`Rol`) with per-permission scopes, and permission catalog metadata.
- **pases**: [./pases/README.md](./pases/README.md) — Age/cohort progression suggestions (June 30 cutoff), single/batch member passes, and two-step inter-unit `SolicitudPase` approval workflow with treasury fee sync.
- **prisma**: [./prisma/README.md](./prisma/README.md) — Global `PrismaModule` and `PrismaService` managing `PrismaClient` lifecycle connections.
- **progresion**: [./progresion/README.md](./progresion/README.md) — Scout progression dashboard, stage/milestone catalog, interactive card decks (`Lobatos`/`Scout`/`Caminantes`) with custom actions, Rover personal plans, branch experiences, and badges.
- **recordatorios**: [./recordatorios/README.md](./recordatorios/README.md) — Public liveness endpoint (`/salud`), `x-cron-secret`-protected daily reminder execution, and global reminder configuration.
- **tesoreria**: [./tesoreria/README.md](./tesoreria/README.md) — Treasury facade and domain services for fee plans/concepts/charges/payments/receipts, family groups, transfer proof review, cash/bank accounts, ledgers, expenses/incomes, financial statements, and QR-ticketed events.

## Global Invariants
- `[common/guards/jwt-auth.guard.ts:JwtAuthGuard.canActivate]` & `[common/guards/scoped-rbac.guard.ts:ScopedRbacGuard.canActivate]`: Every non-`@Public()` route validates the `scout_access_token` HttpOnly cookie against `tokenVersion` and `activo === true`, enforces `requiereCambioClave` unless `@PermitirClavePendiente()` is present, and resolves effective access scope (`GLOBAL` > `UNIDAD` > `PROPIO`) before handler execution.
- `[common/scope/alcance.util.ts:assertPuedeOtorgar]` & `[organizacion/organizacion.service.ts:OrganizacionService.asegurarNoBloquearUltimoAdmin]` & `[miembros/miembros.service.ts:MiembrosService.asegurarNoDesactivarUltimoAdmin]`: Non-`GLOBAL` actors cannot grant `GLOBAL` scope or dominate users with broader assignments, and active global administrators covering `PERMISOS_CRITICOS_ADMIN` cannot be locked out.
- `[common/filters/prisma-exception.filter.ts:PrismaExceptionFilter.catch]` & `[common/monitoreo/sentry.ts:SentryExceptionFilter.catch]`: Prisma errors map deterministically (`P2002` -> 409, `P2003` -> 400, `P2024`/`P2028` -> 503, `P2025` -> 404, `P2034` -> 409) without leaking internal metadata, and 5xx/unhandled exceptions are scrubbed of PII before reporting to Sentry.

## Global Side Effects
- **PostgreSQL Database (`PrismaService`)**: Mutates and queries the 47 relational models defined in `[../prisma/schema.prisma]`, including binary attachments via `StorageService` (`ArchivoAdjunto`) and append-only audit rows (`RegistroAuditoria`).
- **Outbound Email & Web Push (`MailerService`, `WebPushService`)**: Dispatches transactional HTML emails via Brevo HTTPS API or `nodemailer` SMTP and batch Web Push payloads via VAPID.
- **Process & Environment (`config/env.ts`, `main.ts`)**: Loads and validates `.env` eagerly at startup, initializes Sentry when `SENTRY_DSN` is present, and listens on `env.PORT`.

## System Verification
- Run: `npm run typecheck && npm test`
