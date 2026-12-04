# Biblioteca (`backend/src/biblioteca`)

## Overview

Manages the digital resource library (`RecursoBiblioteca`), supporting both external HTTPS links (`TipoRecursoBiblioteca.ENLACE`) and uploaded files (`TipoRecursoBiblioteca.ARCHIVO` stored via `StorageService`), scoped by organizational unit (`unidadId`) and target audience (`DestinatarioAvisoTipo`), with offline highlight flags (`destacadoOffline`).

## Interface

- `[biblioteca.module.ts:BibliotecaModule]` — NestJS module registering `BibliotecaController` and providing/exporting `BibliotecaService`.
- `[biblioteca.controller.ts:BibliotecaController]` — REST controller mounted at `@Controller('biblioteca')`:
  - `[biblioteca.controller.ts:BibliotecaController.listar]` — `GET /biblioteca` (`@RequirePermission('biblioteca.ver')`, `@PermitirAutogestionPropia()`), validated by `ListarRecursosBibliotecaQuerySchema`.
  - `[biblioteca.controller.ts:BibliotecaController.descargarArchivo]` — `GET /biblioteca/:id/archivo` (`@RequirePermission('biblioteca.ver')`, `@PermitirAutogestionPropia()`). Sends the binary attachment with `enviarArchivoInline` (Unicode-safe `Content-Disposition`, `nosniff`, CSP `sandbox`).
  - `[biblioteca.controller.ts:BibliotecaController.crear]` — `POST /biblioteca` (`@RequirePermission('biblioteca.editar')`, `@Auditar({ entidad: 'RecursoBiblioteca', accion: 'CREAR' })`), validated by `CrearRecursoBibliotecaSchema`.
  - `[biblioteca.controller.ts:BibliotecaController.editar]` — `PATCH /biblioteca/:id` (`@RequirePermission('biblioteca.editar')`, `@Auditar({ entidad: 'RecursoBiblioteca', accion: 'EDITAR' })`), validated by `EditarRecursoBibliotecaSchema`.
  - `[biblioteca.controller.ts:BibliotecaController.eliminar]` — `DELETE /biblioteca/:id` (`@RequirePermission('biblioteca.editar')`, `@Auditar({ entidad: 'RecursoBiblioteca', accion: 'ELIMINAR' })`).
- `[biblioteca.dto.ts:DESTINATARIOS_BIBLIOTECA]` — Allowed audience tuple `[DestinatarioAvisoTipo.TODOS, DestinatarioAvisoTipo.PROTAGONISTAS, DestinatarioAvisoTipo.EDUCADORES]`.
- `[biblioteca.dto.ts:esUrlHttpsSegura]` — Validates that a string parses as a URL with `https:` protocol and non-empty hostname.
- `[biblioteca.dto.ts:ListarRecursosBibliotecaQuerySchema]` / `[biblioteca.dto.ts:ListarRecursosBibliotecaQueryDto]` — Query filters (`categoria`, `unidadId`, `q`, `soloOffline`).
- `[biblioteca.dto.ts:CrearRecursoBibliotecaSchema]` / `[biblioteca.dto.ts:CrearRecursoBibliotecaDto]` — Strict creation schema (`titulo`, `descripcion`, `categoria`, `tipo`, `urlExterna`, `archivo`, `unidadId`, `destinatarioTipo`, `destacadoOffline`).
- `[biblioteca.dto.ts:EditarRecursoBibliotecaSchema]` / `[biblioteca.dto.ts:EditarRecursoBibliotecaDto]` — Strict partial update schema.
- `[biblioteca.service.ts:BibliotecaService]` — Injectable service implementing `listar`, `obtenerArchivo`, `crear`, `editar`, and `eliminar`.

## Invariants

- `[biblioteca.dto.ts:CrearRecursoBibliotecaSchema]` — Requires `urlExterna` (valid `https://` URL) when `tipo === TipoRecursoBiblioteca.ENLACE`, and `archivo` (MIME in `MIMES_ADJUNTOS_PERMITIDOS`, base64 length `10..3_200_000`) when `tipo === TipoRecursoBiblioteca.ARCHIVO`.
- `[biblioteca.service.ts:BibliotecaService.listar]` & `[biblioteca.service.ts:BibliotecaService.puedeVerRecurso]` — `GLOBAL` scope sees all active resources; `UNIDAD` scope sees resources of visible units plus group-wide (`unidadId === null`) resources matching the user's `destinatariosDelUsuario`; `PROPIO` scope only sees group-wide or own-unit resources matching `destinatariosDelUsuario`.
- `[biblioteca.service.ts:BibliotecaService.crear]` / `[biblioteca.service.ts:BibliotecaService.editar]` / `[biblioteca.service.ts:BibliotecaService.eliminar]` — Reject `PROPIO` scope (`ForbiddenException`); `UNIDAD` scope cannot create/edit/delete group-wide (`unidadId === null`) resources (on `crear`, if `unidadId` is omitted and `alcance.unidadIds` has length 1, it auto-assigns that unit; otherwise throws `ForbiddenException`), and any target `unidadId` must be active and in scope.
- `[biblioteca.service.ts:BibliotecaService.editar]` — Forbids attaching `archivo` to an `ENLACE` resource or setting `urlExterna` on an `ARCHIVO` resource (`BadRequestException`), and forbids clearing `urlExterna` to `null` on an `ENLACE` resource.
- `[biblioteca.service.ts:BibliotecaService.obtenerArchivo]` — Rejects inactive resources (`NotFoundException`), unauthorized viewers (`ForbiddenException`), and `ENLACE` resources or entries without `archivoId` (`BadRequestException`).

## Side Effects

- `[biblioteca.service.ts:BibliotecaService.crear]` — Saves base64 attachment via `StorageService.guardarBase64` and inserts a `prisma.recursoBiblioteca` row (rolling back the stored file via `StorageService.eliminar` if DB insert fails).
- `[biblioteca.service.ts:BibliotecaService.editar]` — Optionally saves a replacement file via `StorageService.guardarBase64`, updates `prisma.recursoBiblioteca`, and deletes the previous file (or the newly uploaded file on DB failure).
- `[biblioteca.service.ts:BibliotecaService.eliminar]` — Hard-deletes the `prisma.recursoBiblioteca` row and deletes its linked file via `StorageService.eliminar`.

## Verification

- Run: `npm run typecheck && npm test`
