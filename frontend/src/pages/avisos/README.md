# Avisos (`frontend/src/pages/avisos`)

## Overview
Internal notices and announcements module providing a personal inbox (`recibidos`), sent-messages management (`enviados`), a composer drawer (`ModalNuevoAviso.tsx`), and a read-receipts drawer (`DrawerLecturasAviso.tsx`).

## Interface
- `[AvisosPage.tsx:AvisosPage]` — Exported `React.FC` rendering the `'recibidos'` and `'enviados'` tabs (`[AvisosPage.tsx:TabAvisos]`), unread/expired filters, confirmation dialogs, `ModalNuevoAviso`, and `DrawerLecturasAviso`.
- `[DrawerLecturasAviso.tsx:DrawerLecturasAviso]` — Exported `React.FC<DrawerLecturasAvisoProps>` drawer showing read-receipt progress and recipient list filtered by `[DrawerLecturasAviso.tsx:FiltroLectura]` (`'TODOS' | 'PENDIENTES' | 'LEIDOS'`).
- `[DrawerLecturasAviso.tsx:DrawerLecturasAvisoProps]` — Props `{ avisoId: number | null; onCerrar: () => void }`.
- `[ModalNuevoAviso.tsx:ModalNuevoAviso]` — Exported `React.FC<ModalNuevoAvisoProps>` sheet drawer for composing and dispatching targeted notices (`[ModalNuevoAviso.tsx:MiembroResumen]`).
- `[ModalNuevoAviso.tsx:ModalNuevoAvisoProps]` — Props `{ abierto: boolean; onCerrar: () => void; unidades: Array<{ id: number; nombre: string }> }`.

## Invariants
- `[AvisosPage.tsx:useEffect]` — `?nuevo=1` opens `ModalNuevoAviso` only when `caps.canSendAvisos` is truthy; `tab === 'enviados'` resets to `'recibidos'` if `!caps.canViewAvisosEnviados`.
- `[AvisosPage.tsx:unidadesQuery]` — Enabled only when `Boolean(usuario?.id) && caps.canSendAvisos && caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar')` (`staleTime: 300000`); `[AvisosPage.tsx:unidadesActivas]` excludes `u.activa === false`.
- `[AvisosPage.tsx:bandejaQuery]` / `[AvisosPage.tsx:enviadosQuery]` — `bandejaQuery` runs only when `tab === 'recibidos'` (`porPagina: 50`, `staleTime: 15000`); `enviadosQuery` runs only when `tab === 'enviados' && caps.canViewAvisosEnviados`, passing `unidadId` only if `activeUnitId !== 'ALL'`.
- `[AvisosPage.tsx:tabsItems]` / `[AvisosPage.tsx:handleMarcarTodos]` — `'enviados'` tab requires `caps.canViewAvisosEnviados`; `'Nuevo aviso'` and `'Eliminar'` actions require `caps.canSendAvisos`; `handleMarcarTodos` early-returns when `marcandoTodos` is true or `noLeidos === 0`.
- `[DrawerLecturasAviso.tsx:query]` / `[DrawerLecturasAviso.tsx:porcentaje]` — Query and drawer open only when `avisoId !== null` (`staleTime: 10000`); read percentage evaluates to `0` unless `resumen.total > 0`.
- `[ModalNuevoAviso.tsx:unidadesPermitidas]` — Falls back to `caps.unidadesAsignadas` if `props.unidades` is empty; exposes all units only when `tienePermisoGlobal('avisos.editar')` (`esGlobalAvisos`) is true, otherwise filters via `filtrarUnidadesPorAlcance` using `obtenerUnidadesConPermiso('avisos.editar')`.
- `[ModalNuevoAviso.tsx:handleSubmit]` — Requires `titulo.trim().length >= 2` (`maxLength` 150), `mensaje.trim().length >= 2` (`maxLength` 4000), `usuariosSeleccionados.length > 0` when `destinatarioTipo === 'USUARIOS'`, and `unidadId !== null` when `!esGlobalAvisos && destinatarioTipo !== 'USUARIOS'`; coerces `enviarPush`/`enviarEmail` to `false` when channel flags are disabled and normalizes blank `fechaExpiracion` to `null`.
- `[ModalNuevoAviso.tsx:useEffect]` — Member search runs only when `abierto && destinatarioTipo === 'USUARIOS'` and `normalizarTextoBusqueda(busqueda).length >= 2`; `[ModalNuevoAviso.tsx:agregarUsuario]` deduplicates by `m.id`.

## Side Effects
- `[AvisosPage.tsx:useEffect]` — Strips `?nuevo` from URL params via `setSearchParams(next, { replace: true })`.
- `[AvisosPage.tsx:bandejaQuery]` / `[AvisosPage.tsx:enviadosQuery]` / `[AvisosPage.tsx:unidadesQuery]` — Executes `obtenerBandejaAvisos`, `obtenerAvisosEnviados`, `useAvisosNoLeidosCount`, and `api.get('/organizacion/unidades')`.
- `[AvisosPage.tsx:handleMarcarLeido]` / `[AvisosPage.tsx:handleMarcarTodos]` / `[AvisosPage.tsx:handleEliminarAviso]` — Mutates notices via `marcarAvisoLeido`, `marcarTodosAvisosLeidos`, and `eliminarAviso` (after `pedirConfirmacion`), calls `invalidarAvisosQueries(queryClient)`, and shows toasts via `mostrarToast`.
- `[DrawerLecturasAviso.tsx:query]` — Fetches recipient read status via `obtenerLecturasAviso(avisoId!)` (`['avisos-lecturas', avisoId]`).
- `[ModalNuevoAviso.tsx:useEffect]` — Polls channel availability via `useCanalesAvisosEstado` and performs debounced (`200` ms `setTimeout`) `api.get('/miembros', ...)` calls for recipient autocomplete.
- `[ModalNuevoAviso.tsx:handleSubmit]` — Persists notice via `crearAviso`, invalidates caches via `invalidarAvisosQueries(queryClient)`, emits toast via `mostrarToast`, and calls `onCerrar()`.

## Verification
- Run: `npm run build && npm run lint && npm test`
