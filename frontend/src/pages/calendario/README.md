# Calendario (`frontend/src/pages/calendario`)

## Overview
Unified scout group calendar (`CalendarioPage.tsx`) combining activities, camps, events, birthdays, and fee due dates in monthly grid and agenda views, paired with activity CRUD (`ModalActividadCalendario.tsx`), personal/group iCal feed subscriptions (`ModalConectarCalendario.tsx`), and birthday visibility preferences (`ModalConfigCalendario.tsx`).

## Interface
- `[CalendarioPage.tsx:CalendarioPage]` — Exported `React.FC` reading URL search params `mes` (`YYYY-MM`), `origen` (`[CalendarioPage.tsx:FiltroOrigen]`), `vista` (`'mes' | 'agenda'`), and `nuevo` (`'1'`), linking items via `itemSeleccionado.rutaInterna` with return state.
- `[CalendarioPage.tsx:calendarioQuery]` / `[CalendarioPage.tsx:unidadesQuery]` — React Query hooks `['calendario', usuario?.id, rango.desde, rango.hasta, activeUnitId]` (`obtenerCalendario`) and `['unidades-org', usuario?.id]` (`api.get('/organizacion/unidades')`).
- `[ModalActividadCalendario.tsx:ModalActividadCalendario]` — Exported `React.FC<ModalActividadCalendarioProps>` drawer for creating/editing `'ACTIVIDAD'` entries (`DestinatarioCalendarioTipo`, `TIPO_ACTIVIDAD_LABELS`).
- `[ModalConectarCalendario.tsx:ModalConectarCalendario]` — Exported `React.FC<ModalConectarCalendarioProps>` drawer managing personal iCal/Google Calendar feed URLs (`[ModalConectarCalendario.tsx:OPCIONES_CATEGORIAS]`) and monthly `.ics` export.
- `[ModalConfigCalendario.tsx:ModalConfigCalendario]` — Exported `React.FC<ModalConfigCalendarioProps>` drawer configuring personal birthday visibility (`[ModalConfigCalendario.tsx:OPCIONES_PERSONALES]`) and group defaults (`[ModalConfigCalendario.tsx:OPCIONES_ALCANCE_GRUPO]`).

## Invariants
- `[CalendarioPage.tsx:puedeEditarEnCiclo]` — Create/edit actions require `caps.canEditCalendario && !esHistorico`; item edit/delete in the detail drawer additionally requires `itemSeleccionado.puedeEditar && itemSeleccionado.origen === 'ACTIVIDAD'`.
- `[CalendarioPage.tsx:CalendarioPage]` — `mes` query param requires `/^(\d{4})-(\d{2})$/` with year in `[2000, 2100]` and month in `[1, 12]`; `?origen=` and `?vista=` validate against `FILTROS_ORIGEN_VALIDOS` and `VISTAS_CALENDARIO_VALIDAS` and clear when reset to defaults.
- `[CalendarioPage.tsx:construirGrillaMes]` / `[CalendarioPage.tsx:itemsFiltrados]` — Grid starts on Monday (`Lunes = 0`), renders at most 3 pills per day cell, and matches `'CAMPAMENTO'` filter to both `'CAMPAMENTO'` and `'CAMPAMENTO_LIMITE'`.
- `[CalendarioPage.tsx:abrirNuevaActividad]` / `[CalendarioPage.tsx:handleExportarMesIcs]` — Blocks creating activities when `!isOnline` and blocks `.ics` export when `itemsFiltrados.length === 0`.
- `[ModalActividadCalendario.tsx:handleGuardar]` — Requires non-empty `titulo`, `fechaInicio`, and `unidadId` (when `!tienePermisoGlobal('calendario.editar')`); clamps `fechaFin >= fechaInicio` for all-day events and formats timed boundaries as `${fecha}T${hora}`.
- `[ModalConectarCalendario.tsx:handleToggleCategoria]` / `[ModalConectarCalendario.tsx:handleConfirmarRegenerar]` — Prevents deselecting the last category, requires `isOnline` for subscription mutations, and guards regenerate/revoke behind `useConfirmar`.
- `[ModalConfigCalendario.tsx:personalInvalido]` — Blocks saving personal preferences when `modoPersonal === 'SECCIONES' && unidadIdsPersonal.length === 0`; `'grupo'` tab requires `puedeConfigurarGrupo` (`caps.canCreateGlobalCalendario`).

## Side Effects
- `[CalendarioPage.tsx:calendarioQuery]` / `[CalendarioPage.tsx:handleEliminarActividad]` — Fetches calendar items, mutates URL params (`replace: true`), deletes activities via `eliminarActividadCalendario`, invalidates queries via `invalidarCalendarioQueries(queryClient)`, triggers `.ics` download (`descargarCalendarioIcs`), and opens external Google Calendar links.
- `[ModalActividadCalendario.tsx:handleGuardar]` — Calls `crearActividadCalendario` or `editarActividadCalendario`, invalidates calendar queries via `invalidarCalendarioQueries`, and emits toasts.
- `[ModalConectarCalendario.tsx:handleActivar]` / `[ModalConectarCalendario.tsx:handleCopiarUrl]` — Calls `activarSuscripcionCalendario`, `actualizarSuscripcionCalendario`, `revocarSuscripcionCalendario`, updates `['calendario-suscripcion']`, and copies URLs via `navigator.clipboard.writeText`.
- `[ModalConfigCalendario.tsx:handleGuardarPersonal]` / `[ModalConfigCalendario.tsx:handleGuardarGrupo]` — Updates `actualizarPreferenciaCumpleanos` / `actualizarConfiguracionCalendario`, updates query cache, and invalidates calendar queries.

## Verification
- Run: `npm run build && npm run lint && npm test`
