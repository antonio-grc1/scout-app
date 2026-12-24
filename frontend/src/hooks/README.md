# Shared Hooks (`frontend/src/hooks`)

## Overview

Provides shared React hooks for modal overlay management (`useModalOverlay.ts`, re-exported via `index.ts`), menu keyboard navigation (`useMenuKeyboard.ts`), confirmation dialogs (`useConfirmar.tsx`), Web Push subscription management (`useAlertasPush.ts`), React Query domain helpers and cache invalidation (`useAvisos.ts`, `useCampamentos.ts`, `usePendientesGestion.ts`), camera QR scanning (`useHtml5QrScanner.ts`), revocable Blob URL state (`useBlobUrl.ts`), and URL-synced debounced text filtering (`useTextoFiltroUrl.ts`).

## Interface

- `[index.ts:useModalOverlay]`, `[index.ts:UseModalOverlayOptions]`, `[index.ts:shouldIgnorePopstateForTopModal]`, `[index.ts:lockScroll]`, `[index.ts:unlockScroll]` — Re-exported from `./useModalOverlay`.
- `[useAlertasPush.ts:useAlertasPush]` — Hook returning `{ cargando, pushHabilitado, soportado, iosSinInstalar, permiso, suscripto, procesando, activar, desactivar }` for Web Push notifications.
- `[useAvisos.ts:useAvisosNoLeidosCount]` — React Query hook for unread notice count (`['avisos-no-leidos', usuarioId]`).
- `[useAvisos.ts:useCanalesAvisosEstado]` — `(enabled?: boolean)` React Query hook for notice channel status (`['avisos-canales-estado', usuarioId]`).
- `[useAvisos.ts:invalidarAvisosQueries]` — `(queryClient: QueryClient) => void` invalidates `avisos-*` query keys.
- `[useCampamentos.ts:useMisCampamentos]` — React Query hook returning the user's camps (`['campamentos-mios', usuarioId]`).
- `[useCampamentos.ts:useCampamentosPendientesCount]` — Hook returning count of pending published non-expired camp registrations.
- `[useCampamentos.ts:invalidarCampamentosQueries]` — `(queryClient: QueryClient) => void` invalidates camp, calendar, inicio, and avisos query keys.
- `[useBlobUrl.ts:useBlobUrl]` — `() => [string | null, (url: string | null) => void]`; revokes the previous `blob:` URL when replaced or cleared and on unmount (used by the PDF previews in legajos, mi espacio and expediente).
- `[useConfirmar.tsx:OpcionesConfirmar]` — `interface { titulo: string; mensaje: React.ReactNode; impacto?: React.ReactNode; textoConfirmar?: string; peligroso?: boolean; tipoImpacto?: 'warn' | 'info' | 'danger' }`.
- `[useConfirmar.tsx:useConfirmar]` — Hook returning `{ pedir: (op: OpcionesConfirmar, accion: () => void | Promise<void>) => void, dialogo: JSX.Element }`.
- `[useEnviarBorradoresLegajo.ts:useEnviarBorradoresLegajo]` — `() => void`, mounted once in `App.tsx`; when online, signed in, and outside the legajo form routes, posts drafts saved offline that have no delivery on the server yet (`soloNuevos`), then shows a toast and invalidates `borradores-legajo`, `inicio-personal`, and `legajos-entregas`.
- `[useEnviarAsistenciaPendiente.ts:useEnviarAsistenciaPendiente]` — `() => void`, mounted once in `App.tsx`; while online, signed in and with attendance pending, sends it right away and every 60 s. `actualizarConsultasAsistencia(queryClient)` invalidates the attendance queries.
- `[useHtml5QrScanner.ts:UseHtml5QrScannerOptions]` — `interface { containerId: string; activo: boolean; qrboxRatio?: number; onDecode: (decodedText: string) => void | Promise<void>; mensajeErrorCamara?: string; onErrorCamara?: () => void; reinicioKey?: number }`.
- `[useHtml5QrScanner.ts:useHtml5QrScanner]` — Hook managing `Html5Qrcode` camera lifecycle, returning `{ iniciandoCamara, errorCamara, setErrorCamara, detenerCamara }`.
- `[useMenuKeyboard.ts:useMenuKeyboard]` — `(abierto: boolean, cerrar: () => void) => { menuRef, onKeyDown }` ARIA menu keyboard handler.
- `[useModalOverlay.ts:shouldIgnorePopstateForTopModal]` — `(eventStateModalId: unknown, topModalId: number | string | undefined) => boolean`.
- `[useModalOverlay.ts:lockScroll]`, `[useModalOverlay.ts:unlockScroll]` — Reference-counted viewport scroll lock on `document.documentElement.style.overflow`.
- `[useModalOverlay.ts:UseModalOverlayOptions]` — `interface { abierto?: boolean; isOpen?: boolean; onCerrar?: () => void; onClose?: () => void; bloqueado?: boolean; bloquearScroll?: boolean; cerrarConEsc?: boolean; cerrarAlClickAfuera?: boolean; manejarHistorial?: boolean; onEscape?: () => void }`.
- `[useModalOverlay.ts:useModalOverlay]` — Hook returning `{ handleBackdropClick, handleBackdropMouseDown, handleContentClick, backdropProps: { onMouseDown, onClick }, contentProps: { onClick, ref } }`.
- `[usePendientesGestion.ts:invalidarPendientesPases]` — `(queryClient: QueryClient) => void` invalidates `['pases-solicitudes']` and `['pases-candidatos']`.
- `[usePendientesGestion.ts:useComprobantesPendientes]` — Hook returning `{ puedeVer: boolean, count: number, isLoading: boolean }` for pending receipts.
- `[usePendientesGestion.ts:useProgresionPendientes]` — Hook returning `{ puedeVer: boolean, totalPendientes: number, conPendientes: number, isLoading: boolean }` for pending progression validations.
- `[usePendientesGestion.ts:useSolicitudesPasePendientesCount]` — Hook returning pending transfer request count for active unit scope.
- `[useTextoFiltroUrl.ts:ControlesTextoFiltroUrl]` — `interface { onBlur: () => void; sincronizarLocal: (nuevoValor?: string) => void }`.
- `[useTextoFiltroUrl.ts:useTextoFiltroUrl]` — `(paramKey: string, debounceMs?: number) => [string, (nuevoValor: string) => void, ControlesTextoFiltroUrl]`.

## Invariants

- `[useAlertasPush.ts:useAlertasPush]` — Local subscription query runs only when `soportaWebPush()` is true with `staleTime: Infinity`; `activar` returns `false` if `!canales?.pushPublicKey || procesando`; both `activar` and `desactivar` always refresh and reset `procesando` in `finally`.
- `[useAvisos.ts:useAvisosNoLeidosCount]` & `[useAvisos.ts:useCanalesAvisosEstado]` — Enabled only when `autenticado && !requiereCambioClave && usuarioId` (plus `enabled` parameter on `useCanalesAvisosEstado`).
- `[useCampamentos.ts:useMisCampamentos]` — Enabled only when `autenticado && !requiereCambioClave && usuarioId`; `[useCampamentos.ts:useCampamentosPendientesCount]` counts only items with `estadoInscripcion === 'PENDIENTE' && campamento.estado === 'PUBLICADO' && !limiteVencido`.
- `[useConfirmar.tsx:useConfirmar]` — `confirmar` is a no-op when `accionRef.current` is null and always clears state via `cerrar()` in `finally`; `ConfirmImpactDialog` defaults `peligroso` to `true`.
- `[useHtml5QrScanner.ts:useHtml5QrScanner]` — Serializes camera start/stop/clear operations through `transicionRef.current`; starts only when `activo` is true, `#containerId` exists after 100ms, and `!scannerRef.current?.isScanning`; scans at `fps: 10` with `facingMode: 'environment'` and `qrboxRatio` defaulting to `0.8`.
- `[useMenuKeyboard.ts:useMenuKeyboard]` — Operates on `[role="menuitem"]:not([disabled]),[role="menuitemradio"]:not([disabled])`, wrapping `ArrowDown`/`ArrowUp` modulo item count, jumping on `Home`/`End`, and closing on `Escape` or `Tab`.
- `[useModalOverlay.ts:modalStack]` — LIFO stack governs `Escape`, `popstate`, and `Tab` focus-trap handling on the topmost non-closing entry; `scrollLockCount` is reference-counted and clamped `>= 0`; backdrop click closes only when `cerrarAlClickAfuera` is true, not on a scrollbar, both `mousedown` and `click` hit `e.currentTarget`, and `!bloqueadoRef.current`.
- `[usePendientesGestion.ts]` — All three hooks disable queries when `!autenticado || requiereCambioClave || !usuarioId || esHistorico` and additionally enforce unit permissions/active-unit scope (`useComprobantesPendientes` checks `'UNIDAD'` scope, `useProgresionPendientes` checks `canViewProgresionUnidad || canEditProgresion`, `useSolicitudesPasePendientesCount` checks `caps.canViewPases`).
- `[useTextoFiltroUrl.ts:useTextoFiltroUrl]` — Defaults `debounceMs` to `180`; trims values before writing URL params, writes empty string `''` immediately without timer, and skips redundant `setSearchParams` calls.

## Side Effects

- `[useAlertasPush.ts:useAlertasPush]` — Queries `PushManager` subscriptions, subscribes/unsubscribes Web Push, calls `suscribirPushAviso`/`desuscribirPushAviso`, shows toasts via `useToastStore`, and invalidates push/avisos queries.
- `[useAvisos.ts]` / `[useCampamentos.ts]` / `[usePendientesGestion.ts]` — Execute React Query HTTP requests (`obtenerCountNoLeidos`, `obtenerEstadoCanalesAvisos`, `obtenerMisCampamentos`, `listarComprobantesGestion`, `obtenerPanelProgresion`, `api.get('/pases/solicitudes')`) and invalidate `QueryClient` caches.
- `[useConfirmar.tsx:useConfirmar]` — Invokes caller-provided `accion()` callback on confirmation.
- `[useHtml5QrScanner.ts:useHtml5QrScanner]` — Starts/stops `Html5Qrcode` camera stream, mutates `#containerId` DOM, schedules a 100ms `setTimeout`, logs `console.warn` on errors, and invokes `onDecode`/`onErrorCamara`.
- `[useMenuKeyboard.ts:useMenuKeyboard]` — Focuses the first menu item via `window.setTimeout(..., 0)` and restores `document.activeElement` on cleanup.
- `[useModalOverlay.ts:useModalOverlay]` — Registers module-level `window` `popstate` and `keydown` listeners, mutates `document.documentElement.style.overflow`, manipulates `window.history` (`pushState`/`replaceState`/`history.back()`), adds/removes capturing `document` `keydown` focus-trap listeners, sets dialog ARIA/focus attributes, and restores DOM focus on close.
- `[useTextoFiltroUrl.ts:useTextoFiltroUrl]` — Mutates URL search params via `setSearchParams(..., { replace: true })` and manages `window.setTimeout`/`clearTimeout`.

## Verification

- Run: `npm run build && npm run lint && npm test`
