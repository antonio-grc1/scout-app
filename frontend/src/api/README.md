# API Client (`frontend/src/api`)

## Overview

Configures and exports the shared Axios HTTP client (`api`) for `/api` backend communication with `withCredentials: true`, a 7000ms read timeout (30000ms for writes and file downloads), duplicate-free Tesorería creations, in-flight GET deduplication, offline GET cache fallback, offline mutation blocking, and global 401/403 authentication and password-change error handling.

## Interface

- `[client.ts:api]` — Exported Axios instance configured with `baseURL` (`${VITE_API_URL}/api` or `/api`), `withCredentials: true`, `timeout: 7000`, and `'Content-Type': 'application/json'` header; `api.get` is wrapped to deduplicate concurrent identical GET requests.
- `[operacionUnica.ts:reservarClaveOperacion]` / `olvidarOperacion` / `quedoSinConfirmar` / `generarClaveOperacion` — Idempotency keys for the creations listed in `RUTAS_OPERACION_UNICA`.
- `[client.ts:setOnAuthError]` — `(cb: () => void) => void` registers a callback invoked upon a 401 response.
- `[client.ts:setOnRequirePasswordChange]` — `(cb: () => void) => void` registers a callback invoked upon a 403 response requiring a password change.

## Invariants

- `[client.ts:baseURL]` — Strips trailing slash from `import.meta.env.VITE_API_URL` and appends `/api`, defaulting to `/api` when `VITE_API_URL` is unset or empty.
- `[client.ts:api.get]` — Concurrent identical GET requests sharing the same `generarClaveCache(url, config?.params)` key reuse the same in-flight Promise unless `config?.signal` is set or `config?.responseType` is `'blob'` or `'arraybuffer'`.
- `[client.ts:api.interceptors.request]` — When `estaOfflineCliente()` is true (`navigator.onLine === false` or `useOfflineStore.getState().isOnline === false`), GET requests reject immediately with `__isOfflineFastFail: true`, and mutating requests (`post`, `put`, `patch`, `delete`) except `/auth/logout` reject with `__isOfflineFastFail: true` and `__isOfflineMutationBlocked: true`.
- `[client.ts:api.interceptors.response]` — Only HTTP 200 GET responses where `responseType` is neither `'blob'` nor `'arraybuffer'` are stored in the offline cache.
- `[operacionUnica.ts:reservarClaveOperacion]` — Sends the same `Idempotency-Key` when an identical creation is retried within 15 minutes and its outcome is unknown (no response, 502/503/504 or `OPERACION_EN_CURSO`); any other response discards the key. `RUTAS_OPERACION_UNICA` must match the backend `@Idempotente()` routes.
- `[client.ts:isHandlingAuthError]` — De-duplicates concurrent 401 error handling using a 1500ms lock window (`isHandlingAuthError`).
- `[client.ts:api.interceptors.response]` — Password change redirect triggers on HTTP 403 only when `error.response.data.code === 'REQUIERE_CAMBIO_CLAVE'` or `error.response.data.message` (lowercased) matches `/cambi(o|ar) (de |su )?(clave|contraseña)/`.

## Side Effects

- `[client.ts:api.interceptors.request]` — Shows a 5000ms `'advertencia'` toast via `useToastStore.getState().mostrarToast` when a non-logout mutation is blocked offline.
- `[client.ts:api.interceptors.response]` — Calls `guardarEnCache(config.url, config.params, data, { generacion })` on successful non-binary GET responses, with the cache generation captured by the request interceptor (stale responses after logout are not cached).
- `[client.ts:olvidarPeticionesEnVuelo]` — Clears the in-flight GET dedup map; called on 401 handling, logout and user change so a new session never receives a response requested by the previous one.
- `[client.ts:api.interceptors.response]` — Awaits `esperarCacheLista()`, reads offline cache via `obtenerDeCache(config.url, config.params)`, and mutates `useOfflineStore.getState().marcarUsoCache(cached.timestamp)` when a GET request fails due to network/timeout/offline errors.
- `[client.ts:api.interceptors.response]` — On HTTP 401, calls `limpiarCacheApi()`, removes `'scout_token'`, `'scout_user'`, `'scout_asignaciones'`, and `'scout_cambio_clave'` from `localStorage`, invokes `onAuthErrorCallback` (or redirects `window.location.href` to `'/login'` if unset and not already on `'/login'`), and sets a 1500ms `setTimeout` to reset `isHandlingAuthError`.
- `[client.ts:api.interceptors.response]` — On HTTP 403 requiring password change, invokes `onRequirePasswordChangeCallback` (or redirects `window.location.href` to `'/cambiar-clave'` if unset and not already on `'/cambiar-clave'`).

## Verification

- Run: `npm run build && npm run lint && npm test`
