# Campamentos (`backend/src/campamentos`)

## Overview

Manages scout camps (`Campamento`, `CampamentoUnidad`, `CampamentoInscripcion`), self-service member attendance confirmation/cancellation, educator roster management, optional announcement dispatch via `AvisosService`, and automatic camp fee concept/charge (`ConceptoCuota` and `CargoMiembro`) creation, recalculation, and cancellation-to-credit (`saldoAFavor`) handling.

## Interface

- `[campamentos.module.ts:CampamentosModule]` — NestJS module importing `AvisosModule`, registering `CampamentosController`, and providing/exporting `CampamentosService`.
- `[campamentos.controller.ts:CampamentosController]` — REST controller mounted at `@Controller('campamentos')`:
  - `[campamentos.controller.ts:CampamentosController.listarMios]` — `GET /campamentos/mios` (`@RequirePermission('campamentos.ver')`, `@PermitirAutogestionPropia()`). Lists non-draft camps the user is invited to, along with estimated/linked charges and medical form (`EntregaFormulario`) status.
  - `[campamentos.controller.ts:CampamentosController.listarGestion]` — `GET /campamentos` (`@RequirePermission('campamentos.ver')`), validated by `ListarCampamentosQuerySchema`. Lists managed camps with attendance and financial summaries.
  - `[campamentos.controller.ts:CampamentosController.crear]` — `POST /campamentos` (`@RequirePermission('campamentos.editar')`), validated by `CrearCampamentoSchema`.
  - `[campamentos.controller.ts:CampamentosController.obtenerDetalle]` — `GET /campamentos/:id` (`@RequirePermission('campamentos.ver')`). Returns full roster, dossier validation status, and financial breakdown.
  - `[campamentos.controller.ts:CampamentosController.responder]` — `POST /campamentos/:id/responder` (`@RequirePermission('campamentos.ver')`, `@PermitirAutogestionPropia()`), validated by `ResponderCampamentoSchema`. Allows invited members to confirm or decline attendance.
  - `[campamentos.controller.ts:CampamentosController.editar]` — `PATCH /campamentos/:id` (`@RequirePermission('campamentos.editar')`), validated by `EditarCampamentoSchema`.
  - `[campamentos.controller.ts:CampamentosController.gestionarInscripcion]` — `PATCH /campamentos/:id/inscripciones/:usuarioId` (`@RequirePermission('campamentos.editar')`), validated by `GestionarInscripcionSchema`.
  - `[campamentos.controller.ts:CampamentosController.eliminar]` — `DELETE /campamentos/:id` (`@RequirePermission('campamentos.editar')`).
- `[campamentos.dto.ts:ListarCampamentosQuerySchema]` / `[campamentos.dto.ts:CrearCampamentoSchema]` / `[campamentos.dto.ts:EditarCampamentoSchema]` / `[campamentos.dto.ts:ResponderCampamentoSchema]` / `[campamentos.dto.ts:GestionarInscripcionSchema]` — Zod schemas and inferred DTOs.
- `[campamentos.service.ts:CrearCampamentoInput]` — Exported service input type for programmatic camp creation.
- `[campamentos.service.ts:CampamentosService]` — Injectable service implementing camp lifecycle, roster synchronization, and financial charge coordination.

## Invariants

- `[campamentos.dto.ts:CrearCampamentoSchema]` & `[campamentos.dto.ts:EditarCampamentoSchema]` — `fechaFin` must be `>= fechaInicio`; `destinatarioTipo === 'USUARIOS'` requires a non-empty `usuariosIds` list (max 500).
- `[campamentos.service.ts:CampamentosService.assertGestionPermitida]` & `[campamentos.service.ts:CampamentosService.accesoCampamento]` — Management operations forbid `PROPIO` scope (`ForbiddenException`). Access is `TOTAL` for `GLOBAL` or a `UNIDAD` scope covering every unit of the camp, `PARCIAL` when it covers only some, and denied otherwise; the creator keeps access only for unit-less invitation camps (never after leaving the camp's units). `editar`/`eliminar` require `TOTAL` (`assertAccesoTotalCampamento`). `listarGestion` and `obtenerDetalle` only include inscriptions of members inside `filtroUsuariosPorAlcance(alcance)` (summaries count only those) and return `puedeEditar`; `gestionarInscripcion` rejects members outside the actor's units. `UNIDAD` scope cannot create group-wide camps (`unidadesIds.length === 0` when `destinatarioTipo !== 'USUARIOS'`).
- `[campamentos.service.ts:CampamentosService.bloquearCampamentoEnTx]` & `[campamentos.service.ts:CampamentosService.releerCargosBloqueadosEnTx]` — `responder`, `gestionarInscripcion`, `editar` and `eliminar` lock the `campamentos` row first, then lock and re-read the involved `cargos_miembro` rows; payment checks and credits to `saldoAFavor` always use the re-read `montoPagado`, never the value read before the transaction.
- `[campamentos.service.ts:CampamentosService.responder]` — Rejects `BORRADOR` or non-`PUBLICADO` camps, inscriptions with `estado === 'CANCELADO'` (`ForbiddenException`), expired `fechaLimiteConfirmacion` (`BadRequestException`), and `'NO_ASISTE'` responses when the linked `CargoMiembro` already has `montoPagado > 0` (`BadRequestException`).
- `[campamentos.service.ts:CampamentosService.asegurarCargoDeConfirmacionEnTx]` — Creates a `CargoMiembro` for `costoBase > 0` using `calcularMontosCargo` and links it via optimistic `updateMany({ where: { id: inscripcion.id, cargoId: inscripcion.cargoId } })` (`ConflictException` on concurrent double confirmation).
- `[campamentos.service.ts:CampamentosService.editar]` — Forbids reactivating a `'CANCELADO'` camp (`ConflictException`); forbids removing invited users who have active charges with `montoPagado > 0` (`ConflictException`, re-checked on the locked, re-read inscriptions).
- `[campamentos.service.ts:CampamentosService.eliminar]` — Forbids deleting a camp if any active inscription charge or any charge linked to its `conceptoCuotaId` has `montoPagado > 0` (`ConflictException`), re-checked inside the transaction on the locked charges of the concept.

## Side Effects

- `[campamentos.service.ts:CampamentosService.vencimientoDelCobro]` — The camp concept is due on the calendar day of `fechaLimiteConfirmacion` in Argentina (stored as that day's last instant), or on `fechaInicio` without a limit.
- `[campamentos.service.ts:CampamentosService.crear]` — Runs transaction to optionally create a `'CAMPAMENTO'` `prisma.conceptoCuota` (`destinatarioTipo: 'POR_CONFIRMACION'`), create `prisma.campamento`, `prisma.campamentoUnidad`, and `prisma.campamentoInscripcion` rows; if `notificarAviso` is true and state is `'PUBLICADO'`, dispatches an announcement via `AvisosService.crear` (only if the actor has `'avisos.editar'` permission with non-`PROPIO` scope).
- `[campamentos.service.ts:CampamentosService.responder]` & `[campamentos.service.ts:CampamentosService.gestionarInscripcion]` — Update `prisma.campamentoInscripcion`; create or void (`EstadoCargo.ANULADO`) `prisma.cargoMiembro` rows; when an educator removes/cancels a member with `montoPagado > 0`, credits the paid amount to `usuario.saldoAFavor` via `liberarMontoPagadoDeCargoEnTx`.
- `[campamentos.service.ts:CampamentosService.editar]` — Updates/creates `prisma.conceptoCuota`, syncs `campamentoUnidad` and `campamentoInscripcion` rows, recalculates unpaid `PENDIENTE`/`PAGADO` (`montoPagado === 0`) charges on price/discount changes, creates charges for already-confirmed members if a free camp becomes paid, voids charges while crediting `saldoAFavor` via `liberarMontoPagadoDeCargoEnTx` when transitioning to `'CANCELADO'`, and dispatches an announcement via `notificarCampamentoPublicado` / `AvisosService.crear` when transitioning from `'BORRADOR'` to `'PUBLICADO'` with `dto.notificarAviso` truthy (if the actor has `'avisos.editar'` permission with non-`PROPIO` scope).
- `[campamentos.service.ts:CampamentosService.eliminar]` — Runs transaction deleting zero-payment `cargoMiembro` rows, camp `aviso` rows, the `campamento`, and the orphaned `conceptoCuota`.

## Verification

- Run: `npm run typecheck && npm test`
