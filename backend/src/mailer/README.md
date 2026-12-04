# Mailer (`backend/src/mailer`)

## Overview
Provides global outbound email delivery (onboarding welcome, payment PDF receipts, temporary passwords, password-recovery links, bulk institutional notices, and SMTP/Brevo test messages) with AES-256-GCM encrypted DB configuration (`ConfiguracionCorreo` `id = 1`), environment fallback, Brevo HTTPS API or `nodemailer` SMTP transport, and administrative configuration endpoints.

## Interface
- `[mailer.module.ts:MailerModule]` — `@Global()` `@Module` registering `MailerController` and providing/exporting `MailerService`
- `[mailer.dto.ts:GuardarConfigCorreoSchema]` / `[mailer.dto.ts:GuardarConfigCorreoDto]` — `{ habilitado, host?, port, user?, pass?, from?, appUrl? }`; `port` must be one of `PUERTOS_SMTP_PERMITIDOS` (`25, 443, 465, 587, 2525`).
- `[mailer.service.ts:motivoFallaCorreo] (err: unknown) => string` — Safe failure reason for the admin UI.
- `[mailer.dto.ts:ProbarCorreoSchema]` / `[mailer.dto.ts:ProbarCorreoDto]` — `{ destinatario }`
- `[mailer.controller.ts:MailerController]` — `@Controller('configuracion/correo')` (`@RequirePermission('organizacion.editar')`, global-only):
  - `[mailer.controller.ts:MailerController.obtener]` — `GET /configuracion/correo`
  - `[mailer.controller.ts:MailerController.guardar]` — `PUT /configuracion/correo`
  - `[mailer.controller.ts:MailerController.probar]` — `POST /configuracion/correo/probar` (`@HttpCode(200)`)
- `[mailer.service.ts:DatosEmailBienvenida]`, `[mailer.service.ts:DatosEmailNuevaClave]`, `[mailer.service.ts:DatosEmailEnlaceRecuperacion]`, `[mailer.service.ts:DatosEmailRecibo]`, `[mailer.service.ts:DatosEmailAviso]`, `[mailer.service.ts:ConfiguracionCorreoPublica]`
- `[mailer.service.ts:MailerService.estaDisponibleParaEnvio]` — `() => Promise<boolean>`
- `[mailer.service.ts:MailerService.obtenerConfiguracionPublica]` — `() => Promise<ConfiguracionCorreoPublica>`
- `[mailer.service.ts:MailerService.guardarConfiguracion]` — `(dto: GuardarConfigCorreoDto) => Promise<ConfiguracionCorreoPublica>`
- `[mailer.service.ts:MailerService.enviarCorreoPrueba]` — `(destinatario: string) => Promise<{ ok: true; mensaje: string }>`
- `[mailer.service.ts:MailerService.enviarBienvenidaAlta]` — `(datos: DatosEmailBienvenida) => Promise<boolean>`
- `[mailer.service.ts:MailerService.enviarReciboPago]` — `(datos: DatosEmailRecibo) => Promise<boolean>`
- `[mailer.service.ts:MailerService.enviarNuevaClaveTemporal]` — `(datos: DatosEmailNuevaClave) => Promise<boolean>`
- `[mailer.service.ts:MailerService.enviarEnlaceRecuperacion]` — `(datos: DatosEmailEnlaceRecuperacion) => Promise<boolean>`
- `[mailer.service.ts:MailerService.enviarAvisoMasivo]` — `(emails: readonly (string | null | undefined)[], datos: DatosEmailAviso) => Promise<{ enviados: number; fallidos: number; destinatariosUnicos: number }>`

## Invariants
- `[mailer.controller.ts:MailerController.assertAlcanceGlobal]` — Rejects non-`GLOBAL` callers with `ForbiddenException`.
- `[mailer.service.ts:cifrarSecreto]` & `[mailer.service.ts:descifrarSecretoConMigracion]` — Encrypts/decrypts `passEncrypted` with AES-256-GCM using SHA-256 of `env.ENCRYPTION_KEY ?? env.JWT_SECRET`, transparently decrypting legacy `JWT_SECRET`-encrypted rows and re-encrypting them on read when `ENCRYPTION_KEY` is configured.
- `[mailer.service.ts:esModoBrevoApi]` — Selects Brevo HTTPS API (`https://api.brevo.com/v3/smtp/email`) when `host === 'api.brevo.com'` or `pass` starts with `'xkeysib-'` (rejecting `'xsmtpsib-'` keys in API mode); otherwise uses a cached `nodemailer` transporter (`secure: port === 465`).
- `[mailer.service.ts:escapeHtml]` & `[mailer.service.ts:sanitizarAsuntoTextoPlano]` — Escapes HTML entities in interpolated user/domain text and strips CR/LF from email subjects.
- `[mailer.service.ts:MailerService.enviarCorreoPrueba]` — Throws `BadRequestException` if mail is disabled, credentials are missing, or dispatch fails; the dispatch reason comes from `motivoFallaCorreo` (messages this service builds, or a generic text per nodemailer `code`), never the raw connection error, which is only logged.
- `[mailer.service.ts:MailerService.resolverConfiguracionActiva]` — If the DB row defines any of `host`, `user` or password, it is used alone (`fuente: 'sin_configurar'` when incomplete) and never completed with `SMTP_*` credentials from the environment; environment server settings apply only when the DB defines none (DB `habilitado`, `from` and `appUrl` still override).
- `[mailer.service.ts:MailerService.enviarCorreoHtml]` & `[mailer.service.ts:MailerService.enviarAvisoMasivo]` — Never throw on disabled/unconfigured/failed delivery (returning `false` or `{ enviados, fallidos, destinatariosUnicos }` after deduplicating emails and sending in batches of 5).
- `[mailer.service.ts:MailerService.guardarConfiguracion]` — A new `appUrl` (different from the stored one) must be one of the server's allowed origins (`crearVerificadorOrigen` over `CORS_ORIGIN`/`APP_URL`; `BadRequestException` otherwise), because recovery emails carry the reset token in a link to it.
- `[mailer.controller.ts:MailerController.guardar]` — Audited (`@Auditar({ entidad: 'ConfiguracionCorreo', accion: 'EDITAR' })`; the password is masked by the interceptor).

## Side Effects
- `[mailer.service.ts:MailerService]` — Reads/upserts/updates `prisma.configuracionCorreo` (`id = 1`), reads `env` (`SMTP_*`, `APP_URL`, `ENCRYPTION_KEY`, `JWT_SECRET`), caches `nodemailer.Transporter`, sends outbound SMTP mail or HTTPS `fetch` requests to Brevo (`10s` timeout), and writes info/warn logs via `Logger`.

## Verification
- Run: `npm run typecheck && npm test`
