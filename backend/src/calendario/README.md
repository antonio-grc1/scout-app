# Calendario (`backend/src/calendario`)

## Overview

Aggregates a unified group/section calendar (`ActividadCalendario`, `Campamento`, `Evento`, `ConceptoCuota`/`CargoMiembro` due dates, and member birthdays) in Argentina timezone (`-03:00`), manages CRUD for custom calendar activities, configures global and per-user birthday visibility (`ConfiguracionCalendario` and `Usuario.calendarioCumpleanosModo`), and generates token-authenticated iCalendar (`.ics`) feeds for external calendar subscriptions.

## Interface

- `[calendario.module.ts:CalendarioModule]` — NestJS module registering `CalendarioController` and providing/exporting `CalendarioService`.
- `[calendario.controller.ts:CalendarioController]` — REST controller mounted at `@Controller('calendario')`:
  - `[calendario.controller.ts:CalendarioController.listar]` — `GET /calendario` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`), validated by `ConsultarCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.obtenerConfiguracion]` — `GET /calendario/configuracion` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`).
  - `[calendario.controller.ts:CalendarioController.actualizarConfiguracion]` — `PATCH /calendario/configuracion` (`@RequirePermission('calendario.editar')`, `@Auditar({ entidad: 'ConfiguracionCalendario', accion: 'EDITAR' })`), validated by `ActualizarConfiguracionCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.obtenerPreferenciaCumpleanos]` — `GET /calendario/preferencias-cumpleanos` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`).
  - `[calendario.controller.ts:CalendarioController.actualizarPreferenciaCumpleanos]` — `PATCH /calendario/preferencias-cumpleanos` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`), validated by `ActualizarPreferenciaCumpleanosSchema`.
  - `[calendario.controller.ts:CalendarioController.obtenerSuscripcion]` — `GET /calendario/suscripcion` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`).
  - `[calendario.controller.ts:CalendarioController.activarSuscripcion]` — `POST /calendario/suscripcion` (`@HttpCode(200)`, `@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`), validated by `ActivarSuscripcionCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.actualizarSuscripcion]` — `PATCH /calendario/suscripcion` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`), validated by `ActualizarSuscripcionCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.revocarSuscripcion]` — `DELETE /calendario/suscripcion` (`@RequirePermission('calendario.ver')`, `@PermitirAutogestionPropia()`).
  - `[calendario.controller.ts:CalendarioController.descargarFeedIcs]` — `@Public() GET /calendario/feed/:token`. Serves RFC 5545 `text/calendar` feed (`Cache-Control: private, max-age=300`).
  - `[calendario.controller.ts:CalendarioController.crearActividad]` — `POST /calendario/actividades` (`@RequirePermission('calendario.editar')`, `@Auditar({ entidad: 'ActividadCalendario', accion: 'CREAR' })`), validated by `CrearActividadCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.editarActividad]` — `PATCH /calendario/actividades/:id` (`@RequirePermission('calendario.editar')`, `@Auditar({ entidad: 'ActividadCalendario', accion: 'EDITAR' })`), validated by `EditarActividadCalendarioSchema`.
  - `[calendario.controller.ts:CalendarioController.eliminarActividad]` — `DELETE /calendario/actividades/:id` (`@RequirePermission('calendario.editar')`, `@Auditar({ entidad: 'ActividadCalendario', accion: 'ELIMINAR' })`).
- `[calendario.dto.ts:DESTINATARIOS_CALENDARIO]` & `[calendario.dto.ts:CATEGORIAS_FEED_CALENDARIO]` — Allowed audience targets (`TODOS`, `PROTAGONISTAS`, `EDUCADORES`) and feed category enum (`ACTIVIDAD`, `CAMPAMENTO`, `EVENTO`, `CUMPLEANOS`, `VENCIMIENTO_CUOTA`).
- `[calendario.dto.ts:ConsultarCalendarioSchema]` / `[calendario.dto.ts:CrearActividadCalendarioSchema]` / `[calendario.dto.ts:EditarActividadCalendarioSchema]` / `[calendario.dto.ts:ActivarSuscripcionCalendarioSchema]` / `[calendario.dto.ts:ActualizarSuscripcionCalendarioSchema]` / `[calendario.dto.ts:ActualizarConfiguracionCalendarioSchema]` / `[calendario.dto.ts:ActualizarPreferenciaCumpleanosSchema]` — Strict Zod schemas and inferred DTOs.
- `[calendario.service.ts:OrigenCalendario]` / `[calendario.service.ts:ItemCalendario]` / `[calendario.service.ts:ConfiguracionCalendarioDto]` / `[calendario.service.ts:UnidadCumpleanosOpcion]` / `[calendario.service.ts:PreferenciaCumpleanosUsuarioDto]` / `[calendario.service.ts:EstadoSuscripcionCalendario]` — Exported types and DTO interfaces.
- `[calendario.service.ts:CalendarioService]` — Injectable service implementing unified listing, activity CRUD, birthday configuration/preferences, and iCalendar subscription token lifecycle.
- `[ics.util.ts:construirFeedIcs]` — Pure RFC 5545 serializer generating `VCALENDAR` / `VEVENT` payloads with line folding (`<= 75` chars) and `America/Argentina/Buenos_Aires` timezone metadata.

## Invariants

- `[calendario.service.ts:CalendarioService.listarUnificado]` — Defaults range to the current Argentina month, enforces `hasta >= desde` and range `<= MAX_DIAS_RANGO` (`400` days), restricts non-`GLOBAL` callers querying `q.unidadId` to `unidadesVisibles`, includes `EVENTO` items only if `resolverAlcance(user, 'eventos.ver') !== null` and `EstadoEvento.PUBLICADO`, includes `ConceptoCuota` due dates only for `GLOBAL`/`UNIDAD` callers with `'cobranzas.ver'` or `'planes.ver'` (a requested `q.unidadId` must also be inside that treasury scope), maps Feb 29 birthdays to Feb 28 in non-leap years, and hides ages from `PROPIO` callers unless `mostrarEdadAProtagonistas` is `true` or `miembro.id === user.sub`.
- `[calendario.service.ts:CalendarioService.crearActividad]` / `[calendario.service.ts:CalendarioService.editarActividad]` / `[calendario.service.ts:CalendarioService.eliminarActividad]` — Reject `PROPIO` scope (`ForbiddenException`); `UNIDAD` scope cannot create/edit/delete group-wide (`unidadId === null`) activities (on `crearActividad`, auto-selects `alcance.unidadIds[0]` when length is 1 and `unidadId` is omitted); `fechaFin` must be `>= fechaInicio` (`BadRequestException`); any target `unidadId` must be active.
- `[calendario.service.ts:CalendarioService.actualizarConfiguracion]` — Requires `alcance.tipo === 'GLOBAL'` (`ForbiddenException`).
- `[calendario.service.ts:CalendarioService.actualizarPreferenciaCumpleanos]` — Mode `ModoCumpleanosUsuario.SECCIONES` requires a non-empty list of active `unidadIds`.
- `[calendario.service.ts:CalendarioService.resolverPreferenciaCumpleanosEfectiva]` — Without a personal preference, the group rule applies. For `PROPIO` callers (protagonists and families) `alcanceCumpleanosProtagonistas` is a ceiling: `NADIE` hides everything, `PROPIO` allows only `NADIE`/`PROPIO`, `UNIDAD` downgrades `GLOBAL` to `UNIDAD` and keeps only the caller's own units in `SECCIONES`; `GLOBAL` allows any preference. `UNIDAD`/`GLOBAL` callers choose freely.
- `[calendario.service.ts:CalendarioService.generarFeedIcsPorToken]` — Validates token format against `FEED_TOKEN_REGEX` (`/^[A-Za-z0-9_-]{20,80}$/`, stripping optional `.ics` suffix), requires an active `Usuario` with at least one active assignment (active unit and role) and `requiereCambioClave: false` (`NotFoundException` otherwise), rebuilds `AuthUser` and `calendario.ver` scope dynamically, queries `[-30, +365]` days around today, and filters items by the user's saved `calendarioFeedOrigenes` (`CATEGORIAS_FEED_DEFAULT` = `['ACTIVIDAD', 'CAMPAMENTO', 'EVENTO']`).
- `[calendario.service.ts:CalendarioService.crearActividad]` — `notificarAviso: true` requires `avisos.editar` scope `GLOBAL` or `UNIDAD` covering the activity's unit (`ForbiddenException` otherwise).
- `[calendario.service.ts:CalendarioService.generarFeedIcsPorToken]` — `VENCIMIENTO_CUOTA` items never carry amounts in the feed: their description is replaced with `'Mirá el monto y tus recibos en la app.'`.

## Side Effects

- `[calendario.service.ts:CalendarioService.crearActividad]` / `[calendario.service.ts:CalendarioService.editarActividad]` / `[calendario.service.ts:CalendarioService.eliminarActividad]` — Insert, update, or delete `prisma.actividadCalendario` rows.
- `[calendario.service.ts:CalendarioService.actualizarConfiguracion]` — Upserts `prisma.configuracionCalendario` (`id = 1`).
- `[calendario.service.ts:CalendarioService.actualizarPreferenciaCumpleanos]` — Updates `prisma.usuario.calendarioCumpleanosModo` and `calendarioCumpleanosUnidadIds`.
- `[calendario.service.ts:CalendarioService.activarSuscripcion]` / `[calendario.service.ts:CalendarioService.actualizarCategoriasSuscripcion]` / `[calendario.service.ts:CalendarioService.revocarSuscripcion]` — Generate random 32-byte `base64url` tokens (`randomBytes(32)`) and update `prisma.usuario.calendarioFeedToken` and `calendarioFeedOrigenes`.

## Verification

- Run: `npm run typecheck && npm test`
