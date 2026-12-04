# Campamentos (`frontend/src/pages/campamentos`)

## Overview
Camp management and personal RSVP module (`CampamentosPage.tsx`) featuring a personal registrations view (`'mios'`), educator management view (`'gestion'`), camp creation/editing drawer (`ModalCampamento.tsx`), and participant roster drawer (`DrawerDetalleCampamento.tsx`) with medical/fee cross-links.

## Interface
- `[CampamentosPage.tsx:CampamentosPage]` — Exported `React.FC` managing `'mios' | 'gestion'` tabs (`[CampamentosPage.tsx:TabCampamentos]`), URL params `?tab=` and `?nuevo=1`, offline camp prep button, and `[CampamentosPage.tsx:ESTADO_CAMP_BADGE]` statuses.
- `[DrawerDetalleCampamento.tsx:DrawerDetalleCampamento]` — Exported `React.FC<DrawerDetalleCampamentoProps>` displaying camp participants filtered by `[DrawerDetalleCampamento.tsx:FiltroDetalle]` (`'TODOS' | 'CONFIRMADO' | 'PENDIENTE' | 'NO_ASISTE' | 'SIN_FICHA' | 'CON_DEUDA'`) with direct links to `/miembros/:id`, `?tab=ficha`, and `?tab=cuotas`.
- `[ModalCampamento.tsx:ModalCampamento]` — Exported `React.FC<ModalCampamentoProps>` drawer form supporting recipient modes `'PROTAGONISTAS' | 'EDUCADORES' | 'TODOS' | 'USUARIOS'`, unit scoping, sibling discounts, accounting categories, and notice dispatch.

## Invariants
- `[CampamentosPage.tsx:tab]` / `[CampamentosPage.tsx:misItems]` — `'gestion'` tab requires `caps.canManageCampamentos`; `'mios'` filters items by `c.campamento.cicloAnio === cicloAnio`; historical cycles (`esHistorico`) hide offline sync, create/edit/delete, and attendance mutation controls.
- `[CampamentosPage.tsx:unidadesQuery]` / `[CampamentosPage.tsx:gestionQuery]` — `unidadesQuery` runs only when `caps.canEditCampamentos && caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar')`; `gestionQuery` runs only when `tab === 'gestion' && caps.canManageCampamentos`. Edit and delete buttons show only with `caps.canEditCampamentos` and when the camp's `puedeEditar` is not `false` (the backend sets it to `false` when the camp includes units outside the user's scope).
- `[CampamentosPage.tsx:handleGuardarOfflineCampamento]` — Gated in UI by `caps.canViewMiembros && !caps.esPropio && !esHistorico` and aborts if `!isOnline || sincronizandoOffline`.
- `[DrawerDetalleCampamento.tsx:inscripcionesFiltradas]` — `'NO_ASISTE'` includes `'NO_ASISTE' | 'CANCELADO'`; `'SIN_FICHA'` requires `estado === 'CONFIRMADO' && !fichaValidada`; `'CON_DEUDA'` requires an unpaid/non-voided `cargo`; member/ficha/cuota links require respective capabilities (`canViewMiembros`, `legajos.ver`, `canViewCuotas`).
- `[ModalCampamento.tsx:esGlobal]` / `[ModalCampamento.tsx:handleSubmit]` — Non-global editors restrict unit choices via `filtrarUnidadesPorAlcance` (`obtenerUnidadesConPermiso('campamentos.editar')`) and auto-select permitted units; validation requires `titulo.trim().length >= 2`, `lugar.trim().length >= 2`, `fechaFin >= fechaInicio`, finite `costoNum >= 0`, and non-empty recipients/units; status `<Select>` disables when `campamentoAEditar?.estado === 'CANCELADO'`.
- `[ModalCampamento.tsx:notificarAviso]` — Notification section renders only when `caps.canSendAvisos && estado === 'PUBLICADO' && (!esEdicion || campamentoAEditar?.estado === 'BORRADOR')`.

## Side Effects
- `[CampamentosPage.tsx:CampamentosPage]` — Fetches `useMisCampamentos()`, `api.get('/organizacion/unidades')`, and `obtenerCampamentosGestion()`; strips `?nuevo` param via `setSearchParams`; executes `sincronizarParaCampamento`, `responderCampamento`, and `eliminarCampamento` with query invalidation (`invalidarCampamentosQueries`) and toasts.
- `[DrawerDetalleCampamento.tsx:handleConfirmarPorEducador]` / `[DrawerDetalleCampamento.tsx:handleBajaPorEducador]` — Fetches `obtenerDetalleCampamento(campamentoId)` (`['campamentos-detalle', campamentoId]`) and mutates enrollments via `gestionarInscripcionCampamento`, invalidating camp queries and calling `onCerrar()` on member navigation.
- `[ModalCampamento.tsx:handleSubmit]` — Loads `/tesoreria/rubros?tipo=INGRESO` on open, runs debounced (`200` ms) `/miembros` search in `'USUARIOS'` mode, persists via `crearCampamento` / `editarCampamento`, invalidates camp queries, and emits toasts.

## Verification
- Run: `npm run build && npm run lint && npm test`
