# Asistencia (`backend/src/asistencia`)

## Overview

Manages attendance tracking for active branch sections (`TipoUnidad.SECCION_RAMA`), exposing an editable date-range attendance grid (`ReunionAsistencia` and `AsistenciaRegistro`) for educators and annual attendance summaries for individual members or the authenticated user.

## Interface

- `[asistencia.module.ts:AsistenciaModule]` — NestJS module registering `AsistenciaController` and providing `AsistenciaService`.
- `[asistencia.controller.ts:AsistenciaController]` — REST controller mounted at `@Controller('asistencia')`:
  - `[asistencia.controller.ts:AsistenciaController.mia]` — `GET /asistencia/mia` (`@RequirePermission('asistencia.ver')`, `@PermitirAutogestionPropia()`), optional query `anio?: number`. Returns the authenticated user's annual attendance summary.
  - `[asistencia.controller.ts:AsistenciaController.porMiembro]` — `GET /asistencia/miembros/:usuarioId` (`@RequirePermission('asistencia.ver')`, `@PermitirAutogestionPropia()`), optional query `anio?: number`. Returns annual attendance for a specific member within caller scope.
  - `[asistencia.controller.ts:AsistenciaController.unidades]` — `GET /asistencia/unidades` (`@RequirePermission('asistencia.ver')`). Lists active branch sections visible to the caller.
  - `[asistencia.controller.ts:AsistenciaController.grilla]` — `GET /asistencia/unidades/:unidadId/grilla` (`@RequirePermission('asistencia.ver')`), validated by `GrillaQuerySchema`. Returns section members and recorded attendance meetings in `[desde, hasta]`.
  - `[asistencia.controller.ts:AsistenciaController.guardarGrilla]` — `PUT /asistencia/unidades/:unidadId/grilla` (`@RequirePermission('asistencia.editar')`), validated by `GuardarGrillaSchema`. Saves or deletes meeting attendance days in a transaction.
- `[asistencia.dto.ts:GrillaQuerySchema]` / `[asistencia.dto.ts:GrillaQueryDto]` — Zod query schema and inferred DTO `{ desde: iso.date, hasta: iso.date }`.
- `[asistencia.dto.ts:GuardarGrillaSchema]` / `[asistencia.dto.ts:GuardarGrillaDto]` — Zod body schema and inferred DTO `{ cambios: Array<{ fecha: iso.date, titulo?: string | null, registros: Array<{ usuarioId: number, presente: boolean }> }> }`.
- `[asistencia.service.ts:PersonaGrilla]` — Exported TypeScript interface `{ id: number, nombre: string, apellido: string, tipo: 'PROTAGONISTA' | 'EDUCADOR', actual: boolean }`.
- `[asistencia.service.ts:AsistenciaService]` — Injectable service implementing `unidades`, `grilla`, `guardarGrilla`, `mia`, and `porMiembro`.

## Invariants

- `[asistencia.dto.ts:GrillaQuerySchema]` — `desde` must be `<= hasta`, and the date range `hasta - desde` cannot exceed `400 * 86_400_000` ms.
- `[asistencia.dto.ts:GuardarGrillaSchema]` — `cambios` requires between `1` and `60` items with unique `fecha` values; each meeting's `titulo` is trimmed and capped at `150` chars; `registros` is capped at `300` entries with unique `usuarioId` values.
- `[asistencia.service.ts:AsistenciaService.unidades]` & `[asistencia.service.ts:AsistenciaService.unidadVisible]` — Derive effective member scope via `alcanceSobreMiembros(actor, alcanceModulo)`; callers with `PROPIO` scope receive `[]` in `unidades` and `ForbiddenException` in `grilla`/`guardarGrilla`. Only `TipoUnidad.SECCION_RAMA` units are listed in `unidades`.
- `[asistencia.service.ts:AsistenciaService.personasDeUnidad]` — When a member holds multiple active assignments in the same section, `'EDUCADOR'` takes precedence over `'PROTAGONISTA'`.
- `[asistencia.service.ts:AsistenciaService.guardarGrilla]` — Rejects any meeting date strictly after `fechaIsoArgentinaHoy()` (`BadRequestException`), and rejects any `usuarioId` not currently in the section or previously recorded on that date's `ReunionAsistencia` (`BadRequestException`). Saves for the same section are serialized (row lock on the unit), so concurrent saves never mix lists; a change without `titulo` keeps the day's existing title, and a titled day is only deleted when `titulo: null` and empty `registros` are sent.
- `[asistencia.service.ts:AsistenciaService.porMiembro]` & `[asistencia.service.ts:AsistenciaService.consultarPorUsuario]` — `anio` must be an integer in `2000..2100`; querying another user (`usuarioId !== actor.sub`) forbids `PROPIO` scope and enforces `filtroUsuariosPorAlcance(alcance, cicloHistorico)` (using `anio` as historical cycle when `anio < anioActual()`).

## Side Effects

- `[asistencia.service.ts:AsistenciaService.guardarGrilla]` — Executes `prisma.$transaction`: takes `SELECT … FROM unidades_organizativas … FOR NO KEY UPDATE` on the unit, then deletes `prisma.reunionAsistencia` rows for days with empty `registros` and no resulting title (sent or existing), or upserts `prisma.reunionAsistencia` (by `unidadId_fecha`), deletes existing `prisma.asistenciaRegistro` rows for that meeting, and bulk-inserts the updated `prisma.asistenciaRegistro` entries.

## Verification

- Run: `npm run typecheck && npm test`
