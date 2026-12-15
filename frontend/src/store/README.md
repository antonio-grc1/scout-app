# store (`frontend/src/store`)

## Overview

Global client-side state management built on Zustand (`zustand`), managing authenticated user sessions and scoped RBAC permission checks (`authStore.ts`), unsaved-changes navigation guard dialogs (`cambiosSinGuardarStore.ts`), active operating cycle selection (`cicloStore.ts`), network connectivity and offline cache banner state (`offlineStore.ts`), theme mode and typography/logo customization (`themeStore.ts`), and transient toast notifications with optional pause/resume and undo actions (`toastStore.ts`).

## Interface

- `[authStore.ts:AsignacionUsuario]` — `interface { unidadId: number; unidadNombre: string; rolId?: number; rol: string; tipoMiembro?: string; requiereRama?: boolean; tipoUnidad?: TipoUnidad; alcance: 'PROPIO' | 'UNIDAD' | 'GLOBAL'; permisos: string[]; permisosAlcance?: Record<string, 'PROPIO' | 'UNIDAD' | 'GLOBAL'> }`.
- `[authStore.ts:UsuarioSesion]` — `interface { id: number; dni: string; nombre: string; apellido: string; tipoMiembro?: 'PROTAGONISTA' | 'EDUCADOR' | string }`.
- `[authStore.ts:clavesQueSatisfacenPermisoUI]` — `(permisosAsignacion: readonly string[], requerido: string) => string[]` expands implied `.ver` permissions from `.editar` and cross-module keys (`plantillas.*`, `caja.editar`, `organizacion.*`, `roles.*`).
- `[authStore.ts:asignacionOtorgaPermisoUI]` — `(permisosAsignacion: readonly string[], requerido: string) => boolean`.
- `[authStore.ts:obtenerAlcancePermisoEnAsignacionUI]` — Resolves the highest `Scope` (`'PROPIO' | 'UNIDAD' | 'GLOBAL' | null`) granted for a required permission in an assignment.
- `[authStore.ts:useAuthStore]` — Zustand store hook managing `AuthState` (`autenticado`, `usuario`, `requiereCambioClave`, `asignaciones`, `setSesion`, `setRequiereCambioClave`, `refrescarSesionDesdeServidor`, `limpiarSesionLocal`, `logout`, `tieneGlobal`, `tieneUnidad`, `tienePropio`, `tienePermiso`, `tienePermisoGlobal`, `tienePermisoUnidadOGlobal`, `obtenerUnidadesConPermiso`, `puedeVerPadron`, `puedeAccederPanelGestion`).
- `[cambiosSinGuardarStore.ts:useCambiosSinGuardarStore]` — Zustand store hook managing `CambiosSinGuardarState` (`pendiente`, `setPendiente`, `mensajeDialogo`, `resolverDialogo`, `responderDialogo`).
- `[cambiosSinGuardarStore.ts:pedirConfirmacionDescarte]` — `(mensaje?: string) => Promise<boolean>` opens the discard confirmation dialog and resolves with user choice.
- `[cambiosSinGuardarStore.ts:confirmarSalidaSiHayCambios]` — `() => Promise<boolean>` prompts only when `pendiente` is true and clears `pendiente` on confirmation.
- `[cambiosSinGuardarStore.ts:hayCambiosSinGuardar]` — `() => boolean` synchronous check of `pendiente`.
- `[cicloStore.ts:obtenerCiclosDisponibles]` — `(cicloActual?: number) => number[]` descending list of queryable cycles from `cicloActual` down to `Math.min(2024, cicloActual - 2)`.
- `[cicloStore.ts:obtenerCicloAPreparar]` — `(cicloActualVacio: boolean, fecha?: Date) => number | null` cycle worth preparing: the current one while it is empty, otherwise the next one from October on. The global selector never offers future cycles.
- `[cicloStore.ts:useCicloStore]` — Zustand store hook managing `cicloAnio`, `setCicloAnio`, `resetCicloAnio`.
- `[cicloStore.ts:useCicloActivo]` — Hook returning `{ cicloAnio, cicloActual, esHistorico, setCicloAnio, resetCicloAnio }`.
- `[offlineStore.ts:useOfflineStore]` — Zustand store hook managing `OfflineState` (`isOnline`, `isUsingCache`, `lastCachedAt`, `mostrarBanner`, `conexionRestablecida`, `marcarUsoCache`, `actualizarEstadoRed`, `descartarBanner`).
- `[themeStore.ts:ThemeMode]` — `type 'light' | 'dark' | 'system'`.
- `[themeStore.ts:ThemePreset]` — `type 'scout'`.
- `[themeStore.ts:FontScale]` — `type '100%' | '110%' | '125%'`.
- `[themeStore.ts:PresetTokens]` — Interface defining light/dark palette token properties.
- `[themeStore.ts:ThemePresetDefinition]` — Interface `{ id: ThemePreset; label: string; description: string; light: PresetTokens; dark: PresetTokens }`.
- `[themeStore.ts:ThemeCustomizationConfig]` — Interface `{ preset: ThemePreset; fontScale: FontScale; logoScale: number; logoUrl?: string }`.
- `[themeStore.ts:ThemeState]` — Interface defining state and actions exposed by `useThemeStore`.
- `[themeStore.ts:THEME_PRESETS]` — `Record<ThemePreset, ThemePresetDefinition>` defining the `'scout'` preset.
- `[themeStore.ts:DEFAULT_THEME_CUSTOMIZATION]` — `{ preset: 'scout', fontScale: '100%', logoScale: 1.0, logoUrl: '/brand/Logo%20Juancho%20Icono.png' }`.
- `[themeStore.ts:getContrastTextColor]` — `(hexColor: string) => '#ffffff' | '#090a0f'` WCAG relative luminance contrast helper.
- `[themeStore.ts:updateMetaThemeColor]` — `(color: string) => void` updates `<meta name="theme-color">`.
- `[themeStore.ts:esLogoUrlSegura]` — `(url: unknown) => url is string` validates local root-relative (not `//host`) or `https://` logo URLs without `..`.
- `[themeStore.ts:useThemeStore]` — Zustand store hook managing `ThemeState` (`theme`, `resolvedTheme`, `isCustomizerOpen`, `customization`, `openCustomizer`, `closeCustomizer`, `setTheme`, `toggleTheme`, `setPreset`, `setCustomization`, `setFontScale`, `setLogoScale`, `resetDefaults`, `resetThemeCustomization`).
- `[toastStore.ts:ToastAccion]` — `interface { label?: string; onEjecutar: () => void | Promise<void> }`.
- `[toastStore.ts:ToastItem]` — `interface { id: string; texto: string; tipo: 'exito' | 'error' | 'info' | 'advertencia'; accion?: ToastAccion; duracionMs: number; creadoEn: number }`.
- `[toastStore.ts:useToastStore]` — Zustand store hook managing `ToastState` (`toast`, `mostrarToast`, `mostrarToastConDeshacer`, `mostrarToastAccion`, `cerrarToast`, `pausarToast`, `reanudarToast`, `ejecutarAccion`).
- `[toastStore.ts:mostrarToast]` — Standalone helper invoking `useToastStore.getState().mostrarToast`.
- `[toastStore.ts:mostrarToastConDeshacer]` — Standalone helper invoking `useToastStore.getState().mostrarToastConDeshacer`.

## Invariants

- `[authStore.ts:useAuthStore]` — Authentication uses HttpOnly cookies; `'scout_token'` is actively removed from `localStorage` at store initialization and on `setSesion`/`limpiarSesionLocal`.
- `[authStore.ts:limpiarDatosLocalesDeSesion]` — On `limpiarSesionLocal` and on `setSesion` with a different user: clears the API cache, in-flight GETs (`olvidarPeticionesEnVuelo`) and the offline library (`limpiarCacheBiblioteca`); the cache owner (`establecerDuenioCache`) follows the session user.
- `[authStore.ts:tieneGlobal]` / `[authStore.ts:tieneUnidad]` — Checks both `a.alcance` and `Object.values(a.permisosAlcance ?? {})` for `'GLOBAL'` / `'UNIDAD'`.
- `[authStore.ts:tienePropio]` — Returns `true` iff `asignaciones.length > 0`.
- `[authStore.ts:puedeVerPadron]` — Evaluates `tienePermisoUnidadOGlobal(['padron.ver', 'padron.editar'])`.
- `[authStore.ts:puedeAccederPanelGestion]` — Requires at least one assignment with `alcance === 'UNIDAD'` or `'GLOBAL'`, plus at least one unit/global or global-only management permission.
- `[authStore.ts:refrescarSesionDesdeServidor]` — No-op when `!autenticado` or when `/auth/me` returns `'x-from-cache': 'true'` or identical serialized user/assignments/password-change state. A response that arrives after logout or after another account signed in (user id changed since the request) is discarded, so it cannot sign the previous account back in.
- `[cambiosSinGuardarStore.ts:pedirConfirmacionDescarte]` — Cancels any existing pending dialog resolver with `false` before registering a new one.
- `[cicloStore.ts:setCicloAnio]` — Clamps `anio` into `[Math.min(2024, actual - 2), actual]`, defaulting to `actual` if non-integer.
- `[cicloStore.ts:useAuthStore.subscribe]` — Resets `cicloAnio` to the current cycle whenever the authenticated user ID changes.
- `[offlineStore.ts:actualizarEstadoRed]` — Transitioning to `online = true` sets `conexionRestablecida: true` and `mostrarBanner: true`, then schedules a `4000` ms timer to reset `conexionRestablecida: false`, `isUsingCache: false`, and `mostrarBanner: false`.
- `[themeStore.ts:applyDocumentCustomization]` — Strips legacy inline `--color-*` properties and `data-contrast` so CSS tokens govern WCAG contrast; sets `--font-scale`, `--brand-logo-scale`, and `--brand-logo-url` only when non-default and safe (`esLogoUrlSegura`).
- `[themeStore.ts:setLogoScale]` — Clamps `logoScale` to `[0.8, 1.4]` rounded to 2 decimal places.
- `[toastStore.ts:mostrarToast]` — Suppresses `'error'` toasts when `navigator.onLine === false` or when `texto` (lowercased) includes `'sin conexión'`, `'sin conexion'`, `'offline'`, or `'network error'`; defaults duration to `8000` ms for `'error'` and `4000` ms otherwise.
- `[toastStore.ts:pausarToast]` — Enforces a minimum remaining duration of `2500` ms (`Math.max(2500, venceEn - Date.now())`).
- `[toastStore.ts:ejecutarAccion]` — Clears `timeoutId` and resets `toast` to `null` before awaiting `accion.onEjecutar()`.

## Side Effects

- `[authStore.ts:useAuthStore]` — Reads/writes/removes `'scout_user'`, `'scout_asignaciones'`, `'scout_cambio_clave'`, and removes `'scout_token'` in `localStorage` (guarded against storage errors); invokes `limpiarCacheApi()`, `/auth/me`, `/auth/logout`, and push subscription/unsubscription services (`suscribirPushAviso`, `desuscribirPushAviso`); registers `setOnAuthError` and `setOnRequirePasswordChange` callbacks at module load.
- `[cicloStore.ts:useAuthStore.subscribe]` — Registers a module-level listener on `useAuthStore` at import time.
- `[offlineStore.ts:useOfflineStore]` — Reads `navigator.onLine`, registers `'online'` and `'offline'` listeners on `window` at module load, and manages `timeoutRestablecido`.
- `[themeStore.ts:useThemeStore]` — Reads/writes `'scout-theme'` and `'scout-theme-customization'` in `localStorage`, mutates `document.documentElement` class/style and `<meta name="theme-color">` at module load and on updates, and listens to `window.matchMedia('(prefers-color-scheme: dark)')`.
- `[toastStore.ts:useToastStore]` — Manages module-scoped `timeoutId` via `clearTimeout`/`setTimeout` and logs action errors via `console.error`.

## Verification

- Run: `npm run build && npm run lint && npm test`
