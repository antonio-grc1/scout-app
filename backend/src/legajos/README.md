# Legajos (`backend/src/legajos`)

## Overview

Manages dynamic member dossier templates (`PlantillaFormulario`), form preloading from member and sibling fixed data (`datosFijosJson`), dossier submission snapshots (`EntregaFormulario`) with cryptographic SHA-256 verification hashes, QR/code verification and atomic physical signature validation workflows, and adult collaborator survey extraction.

## Interface

- `[legajos.module.ts:LegajosModule]` — NestJS module registering `LegajosController` and providing/exporting `LegajosService`.
- `[legajos.controller.ts:LegajosController]` — REST controller mounted at `@Controller('legajos')`:
  - `[legajos.controller.ts:LegajosController.listarPlantillas]` — `GET /legajos/plantillas` (`@RequirePermission('legajos.ver')`, `@PermitirAutogestionPropia()`), optional queries `incluirInactivas?: boolean`, `cicloAnio?: number`.
  - `[legajos.controller.ts:LegajosController.previsualizarPlantillasCiclo]` — `GET /legajos/plantillas/preparacion?cicloAnio=` (`@RequirePermission('plantillas.editar')`, GLOBAL scope): last year's active documents, which are already copied and what needs a manual check.
  - `[legajos.controller.ts:LegajosController.prepararPlantillasCiclo]` — `POST /legajos/plantillas/preparar-ciclo` (`@RequirePermission('plantillas.editar')`, GLOBAL scope): copies the chosen documents to the current or next cycle; repeating it never duplicates or overwrites. Sets `mapeoPdfJson.anioImpreso` so the PDF generator corrects the year printed on the official molds.
  - `[legajos.controller.ts:LegajosController.obtenerPlantilla]` — `GET /legajos/plantillas/:id` (`@RequirePermission('legajos.ver')`, `@PermitirAutogestionPropia()`).
  - `[legajos.controller.ts:LegajosController.crearPlantilla]` — `POST /legajos/plantillas` (`@RequirePermission('plantillas.editar')`), validated by `CrearPlantillaSchema`.
  - `[legajos.controller.ts:LegajosController.editarPlantilla]` — `PATCH /legajos/plantillas/:id` (`@RequirePermission('plantillas.editar')`), validated by `EditarPlantillaSchema`.
  - `[legajos.controller.ts:LegajosController.obtenerPrecarga]` — `GET /legajos/miembro/:usuarioId/plantilla/:plantillaId/precarga` (`@RequirePermission('legajos.editar')`, `@PermitirAutogestionPropia()`), required query `cicloAnio: number`.
  - `[legajos.controller.ts:LegajosController.guardarEntrega]` — `POST /legajos/entregas` (`@RequirePermission('legajos.editar')`, `@PermitirAutogestionPropia()`), validated by `GuardarEntregaSchema`.
  - `[legajos.controller.ts:LegajosController.listarEntregas]` — `GET /legajos/entregas` (`@RequirePermission('legajos.ver')`, `@PermitirAutogestionPropia()`), validated by `ListarEntregasQuerySchema`.
  - `[legajos.controller.ts:LegajosController.listarColaboradoresAdultos]` — `GET /legajos/colaboradores-adultos` (`@RequirePermission('legajos.ver')`), optional query `cicloAnio?: number`.
  - `[legajos.controller.ts:LegajosController.verificarQr]` — `GET /legajos/qr/verificar/:hash` (`@RequireAnyPermission('legajos.editar', 'legajos.ver')`). Resolves a verification hash, unambiguous hex prefix, or member DNI.
  - `[legajos.controller.ts:LegajosController.validarFisico]` — `POST /legajos/qr/validar/:hash` (`@HttpCode(200)`, `@RequirePermission('legajos.editar')`). Requires exact `hashVerificacion` and atomically validates physical signature.
- `[legajos.dto.ts:CrearPlantillaSchema]` / `[legajos.dto.ts:CrearPlantillaDto]` — Zod schema and DTO (`codigo`, `titulo`, `version`, `cicloAnio`, `esquemaCamposJson`, `mapeoPdfJson`, `activa`).
- `[legajos.dto.ts:EditarPlantillaSchema]` / `[legajos.dto.ts:EditarPlantillaDto]` — Partial Zod schema (`CrearPlantillaSchema.partial()`) and DTO.
- `[legajos.dto.ts:GuardarEntregaSchema]` / `[legajos.dto.ts:GuardarEntregaDto]` — Zod schema and DTO (`usuarioId`, `plantillaId`, `cicloAnio`, `respuestas`, `finalizarParaFirma`, `actualizarDatosFijos`); `respuestas` serializes to <= `MAX_BYTES_RESPUESTAS_LEGAJO` (256 KB).
- `[legajos.dto.ts:ListarEntregasQuerySchema]` / `[legajos.dto.ts:ListarEntregasQueryDto]` — Zod query schema and DTO (`usuarioId`, `unidadId`, `plantillaId`, `cicloAnio`, `estado`).
- `[legajos.service.ts:SELECT_DETALLE_ENTREGA_QR]` — Prisma `EntregaFormularioSelect` projection used by QR verification and physical validation.
- `[legajos.service.ts:CAMPOS_DATOS_FIJOS_PERMITIDOS]` — Read-only `Set<string>` of base response keys allowed to synchronize into `usuario.datosFijosJson`; its health keys come from `CLAVES_SALUD_DATOS_FIJOS` (`common/utils/datos-salud.util.ts`).
- `[legajos.service.ts:CAMPOS_FAMILIARES_PERMITIDOS_COMPARTIR]` — Read-only `Set<string>` (`CLAVES_FAMILIARES_CONTACTO_COMPARTIBLES`) eligible for prefill suggestions from siblings in the same `grupoFamiliar`.
- `[legajos.service.ts:calcularHashVerificacion]` — Generates a SHA-256 hex digest over `(usuarioId, plantillaId, cicloAnio, versionImpresion, respuestas, salt)`.
- `[legajos.service.ts:LegajosService]` — Injectable service implementing template management, preloading, submission persistence, listing, QR verification, physical validation, and adult collaborator extraction.

## Invariants

- `[legajos.dto.ts:CrearPlantillaSchema]` — `codigo` is 2–50 chars, `titulo` is 2–150 chars, `version` is 1–20 chars, `cicloAnio` is an integer in `2000..2100`, `mapeoPdfJson` has at most 500 keys, and `activa` defaults to `true`.
- `[legajos.dto.ts:GuardarEntregaSchema]` — `usuarioId` and `plantillaId` must be positive integers, `cicloAnio` in `2000..2100`, `respuestas` at most 500 keys, `finalizarParaFirma` defaults to `false`, and `actualizarDatosFijos` defaults to `true`.
- `[legajos.service.ts:LegajosService.listarPlantillas]` & `[legajos.service.ts:LegajosService.obtenerPlantilla]` — Inactive templates (`activa: false`) are only visible when `alcance.tipo === 'GLOBAL'`.
- `[legajos.service.ts:LegajosService.crearPlantilla]` & `[legajos.service.ts:LegajosService.editarPlantilla]` — Require `alcance.tipo === 'GLOBAL'` (`ForbiddenException`).
- `[legajos.service.ts:LegajosService.obtenerDatosPrecarga]` — Requires `cicloAnio` in `2000..2100`, target `usuario` matching `filtroUsuariosPorAlcance(alcance)`, and active `plantilla`; sibling suggestions copy only keys in `CAMPOS_FAMILIARES_PERMITIDOS_COMPARTIR` from up to 5 siblings in the same `grupoFamiliar`.
- `[legajos.service.ts:LegajosService.guardarEntrega]` — Requires active target `usuario` in scope and active `plantilla`; validates eligibility via `validarDestinatarioPlantilla(plantilla, { edad, esEducador })`; sanitizes `dto.respuestas` with `sanitizarJsonPlano`.
- `[legajos.service.ts:LegajosService.guardarEntrega]` — State transition invariants for `EstadoEntrega`:
  - `finalizarParaFirma === true`: sets `PENDIENTE_FIRMA_FISICA`, sets `fechaGeneracionPdf = new Date()`, clears `fechaValidacionFisica` and `validadoPorUsuarioId`, and increments `versionImpresion` if prior state was not `BORRADOR`.
  - `finalizarParaFirma === false` from `VALIDADO_FISICAMENTE`: transitions to `DESACTUALIZADO_REQUIERE_REIMPRESION` and increments `versionImpresion`.
  - `finalizarParaFirma === false` from `PENDIENTE_FIRMA_FISICA`: reverts to `BORRADOR`, increments `versionImpresion`, and clears `fechaGeneracionPdf`.
  - Otherwise preserves prior state or initializes to `BORRADOR`.
- `[legajos.service.ts:LegajosService.guardarEntrega]` — When `actualizarDatosFijos` is `true`, only keys returned by `extraerClavesPersistiblesEsquema(plantilla.esquemaCamposJson, CAMPOS_DATOS_FIJOS_PERMITIDOS)` with primitive or flat string/number-array values are merged into `usuario.datosFijosJson`, locking the `usuarios` row (`SELECT ... FOR UPDATE`) and re-reading `datosFijosJson` inside the transaction so concurrent submissions do not overwrite each other's fields.
- `[legajos.service.ts:LegajosService.resolverEntregaPorCodigo]` — Strips optional `verif:`/`codigo:` prefixes and trailing `...`, then resolves by case-insensitive exact `hashVerificacion`, hex prefix (`>= 6` chars, throwing `ConflictException` if ambiguous), or 6–10 digit numeric `dni`.
- `[legajos.service.ts:LegajosService.validarFisico]` — Requires exact `hashVerificacion` (`permitirPrefijo: false, permitirDni: false`), forbids `PROPIO` scope and self-validation (`entrega.usuario.id === actor.sub`), requires active member with active assignments, rejects `VALIDADO_FISICAMENTE` (`ConflictException`) and `DESACTUALIZADO_REQUIERE_REIMPRESION`/`BORRADOR` (`BadRequestException`), and performs atomic `updateMany` conditioned on `estado: EstadoEntrega.PENDIENTE_FIRMA_FISICA` and the scanned `hashVerificacion` (a form re-saved between reading and validating is not validated with the old QR).

## Side Effects

- `[legajos.service.ts:calcularHashVerificacion]` — Reads 8 random bytes via `crypto.randomBytes(8)` and computes a SHA-256 digest.
- `[legajos.service.ts:LegajosService.crearPlantilla]` & `[legajos.service.ts:LegajosService.editarPlantilla]` — Insert or update rows in `prisma.plantillaFormulario`.
- `[legajos.service.ts:LegajosService.guardarEntrega]` — Runs `prisma.$transaction` to create or update `prisma.entregaFormulario` and conditionally merge allowed keys into `prisma.usuario.datosFijosJson`.
- `[legajos.service.ts:LegajosService.validarFisico]` — Updates `prisma.entregaFormulario` (`estado: EstadoEntrega.VALIDADO_FISICAMENTE`, `fechaValidacionFisica: new Date()`, `validadoPorUsuarioId: actor.sub`).

## Verification

- Run: `npm run typecheck && npm test`
