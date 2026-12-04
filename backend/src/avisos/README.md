# Avisos (`backend/src/avisos`)

## Overview

Manages internal announcements (`Aviso` and `AvisoDestinatario`), read-receipt tracking, Web Push browser subscriptions (`SuscripcionPush` via VAPID), and optional bulk email delivery through `MailerService`.

## Interface

- `[avisos.module.ts:AvisosModule]` — NestJS module registering `AvisosController`, providing and exporting `AvisosService` and `WebPushService`.
- `[avisos.controller.ts:AvisosController]` — REST controller mounted at `@Controller('avisos')`:
  - `[avisos.controller.ts:AvisosController.obtenerEstadoCanales]` — `GET /avisos/canales-estado` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`).
  - `[avisos.controller.ts:AvisosController.suscribirPush]` — `POST /avisos/push/suscribir` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`), validated by `SuscripcionPushSchema`.
  - `[avisos.controller.ts:AvisosController.desuscribirPush]` — `POST /avisos/push/desuscribir` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`), validated by `DesuscripcionPushSchema`.
  - `[avisos.controller.ts:AvisosController.listarBandeja]` — `GET /avisos/bandeja` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`), validated by `BandejaQuerySchema`.
  - `[avisos.controller.ts:AvisosController.contarNoLeidos]` — `GET /avisos/no-leidos/count` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`).
  - `[avisos.controller.ts:AvisosController.marcarTodosLeidos]` — `POST /avisos/leer-todos` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`).
  - `[avisos.controller.ts:AvisosController.listarEnviados]` — `GET /avisos/enviados` (`@RequirePermission('avisos.ver')`), validated by `EnviadosQuerySchema`.
  - `[avisos.controller.ts:AvisosController.marcarLeido]` — `PATCH /avisos/:id/leer` (`@RequirePermission('avisos.ver')`, `@PermitirAutogestionPropia()`).
  - `[avisos.controller.ts:AvisosController.obtenerLecturas]` — `GET /avisos/:id/lecturas` (`@RequirePermission('avisos.ver')`).
  - `[avisos.controller.ts:AvisosController.crear]` — `POST /avisos` (`@RequirePermission('avisos.editar')`), validated by `CrearAvisoSchema`.
  - `[avisos.controller.ts:AvisosController.eliminar]` — `DELETE /avisos/:id` (`@RequirePermission('avisos.editar')`).
- `[avisos.dto.ts:BandejaQuerySchema]` / `[avisos.dto.ts:BandejaQueryDto]` — Query filters (`soloNoLeidos`, `incluirExpirados`, `pagina`, `porPagina`).
- `[avisos.dto.ts:EnviadosQuerySchema]` / `[avisos.dto.ts:EnviadosQueryDto]` — Sent announcements query filters (`unidadId`, `pagina`, `porPagina`).
- `[avisos.dto.ts:CrearAvisoSchema]` / `[avisos.dto.ts:CrearAvisoDto]` — Creation schema (`titulo`, `mensaje`, `prioridad`, `destinatarioTipo`, `unidadId`, `usuariosIds`, `excepcionesIds`, `fechaExpiracion`, `enviarPush`, `enviarEmail`).
- `[avisos.dto.ts:SuscripcionPushSchema]` / `[avisos.dto.ts:SuscripcionPushDto]` — Web Push subscription schema (`endpoint`, `keys.p256dh`, `keys.auth`).
- `[avisos.dto.ts:esEndpointPushPermitido]` / `[avisos.dto.ts:SUFIJOS_HOSTS_PUSH]` — `https:` on port 443, no credentials, host equal to or a subdomain of `googleapis.com`, `push.services.mozilla.com`, `push.apple.com` or `notify.windows.com`. `SuscripcionPushSchema` refines `endpoint` with it and requires base64url keys.
- `[web-push.service.ts:MAX_SUSCRIPCIONES_PUSH_POR_USUARIO]` — `10`.
- `[avisos.dto.ts:DesuscripcionPushSchema]` / `[avisos.dto.ts:DesuscripcionPushDto]` — Web Push unsubscription schema (`endpoint`).
- `[avisos.service.ts:CrearAvisoInput]` — Internal service input type extending `CrearAvisoDto` with optional `campamentoId?: number | null`.
- `[avisos.service.ts:AvisosService]` — Injectable service implementing inbox, sent list, read tracking, announcement creation/deletion, and external channel dispatch (`despacharCanalesExternos`).
- `[web-push.service.ts:PayloadPushAviso]` — Exported interface `{ avisoId: number, titulo: string, mensaje: string, prioridad: string, url?: string }`.
- `[web-push.service.ts:WebPushService]` — Injectable service managing VAPID configuration (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), `SuscripcionPush` persistence, and batched Web Push delivery.

## Invariants

- `[avisos.dto.ts:CrearAvisoSchema]` — `titulo` is 2–150 chars, `mensaje` is 2–4000 chars, `prioridad` defaults to `'NORMAL'` (`'NORMAL' | 'IMPORTANTE' | 'URGENTE'`), `destinatarioTipo` is `'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES' | 'USUARIOS'`, and `usuariosIds` must be non-empty (max 500) when `destinatarioTipo === 'USUARIOS'`.
- `[avisos.service.ts:AvisosService.listarEnviados]` / `[avisos.service.ts:AvisosService.obtenerLecturas]` / `[avisos.service.ts:AvisosService.crear]` / `[avisos.service.ts:AvisosService.eliminar]` — Reject `PROPIO` scope (`ForbiddenException`); `UNIDAD` scope can only view/delete announcements created by the actor or targeting a unit in `alcance.unidadIds`, cannot broadcast group-wide (`unidadId === null` when `destinatarioTipo !== 'USUARIOS'`), and filters/verifies selected `usuariosIds` with `filtroUsuariosPorAlcance(alcance)`.
- `[avisos.service.ts:AvisosService.crear]` — Rejects `fechaExpiracion` earlier than now (`finDelDiaArgentina(dto.fechaExpiracion) < ahora`), inactive/non-existent `unidadId`, and empty active recipient sets (`BadRequestException`). Marks the sender as read (`leidoAt: ahora`) automatically only when `destinatarioTipo !== 'USUARIOS'`.
- `[avisos.service.ts:AvisosService.suscribirPush]` — Throws `BadRequestException` if `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` are not both configured.
- `[web-push.service.ts:WebPushService.enviarAUsuarios]` — Compacts notification body to 180 chars, sets `requireInteraction: payload.prioridad === 'URGENTE'`, sends in batches of `LOTE = 20`, and purges expired subscriptions returning HTTP `404` or `410`.
- `[avisos.service.ts:AvisosService.assertAccesoAvisoEnviado]` / `listarEnviados` — With `UNIDAD` scope, an announcement tied to a unit (`unidadId != null`) is visible only if that unit is in scope, even if the actor created it; group-wide announcements (`unidadId: null`) only to their creator.
- `[avisos.service.ts:AvisosService.obtenerLecturas]` — Recipient `dni` is returned only for people the actor can see in `padron.ver` (`idsConDniVisible`); otherwise `dni: null`.
- `[avisos.service.ts:AvisosService.crearConRemitente]` — With `UNIDAD` scope, `destinatarioTipo: 'USUARIOS'` plus `unidadId` requires every recipient to hold an active assignment in that unit (`BadRequestException('Un aviso de una sección solo puede ir a personas de esa sección')`).

## Side Effects

- `[avisos.service.ts:AvisosService.marcarLeido]` & `[avisos.service.ts:AvisosService.marcarTodosLeidos]` — Update `prisma.avisoDestinatario.leidoAt`.
- `[avisos.service.ts:AvisosService.crear]` — Inserts `prisma.aviso` and bulk `prisma.avisoDestinatario` rows; asynchronously dispatches Web Push (`WebPushService.enviarAUsuarios`) and emails (`MailerService.enviarAvisoMasivo`) to recipients (excluding the sender unless `destinatarioTipo === 'USUARIOS'`) and updates `prisma.aviso` counters (`pushEnviados`, `emailsEnviados`).
- `[avisos.service.ts:AvisosService.eliminar]` — Deletes the `prisma.aviso` row.
- `[web-push.service.ts:WebPushService.suscribir]` / `[web-push.service.ts:WebPushService.desuscribir]` / `[web-push.service.ts:WebPushService.enviarAUsuarios]` — Upsert or delete `prisma.suscripcionPush` rows and perform outbound Web Push HTTP requests via `web-push` (10 s timeout). `suscribir` deletes the user's least recently updated subscriptions when a new endpoint would exceed `MAX_SUSCRIPCIONES_PUSH_POR_USUARIO`; `enviarAUsuarios` deletes and skips stored subscriptions whose endpoint fails `esEndpointPushPermitido`.

## Verification

- Run: `npm run typecheck && npm test`
