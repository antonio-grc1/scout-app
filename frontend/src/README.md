# Frontend Application (`frontend/src`) Blueprint

## System Overview
React 19 + TypeScript single-page and Progressive Web Application (PWA) frontend for the **Grupo Scout Juan XXIII** management platform. Coordinates capability-gated domain routing via React Router data router (`App.tsx` + `core/capabilities.ts`), unsaved-changes navigation blocking (`useBlocker`), unified navigation shell (`components/layout/AppShell.tsx`), HttpOnly-cookie authentication (`store/authStore.ts`, `api/client.ts`), offline-resilient IndexedDB caching & camp sync (`lib/offlineCache.ts`, `core/offline/campamentoSync.ts`), client-side vector PDF generation (`services/`), unified QR scanning (`components/qr/QrScannerUniversalModal.tsx`), and 14 domain workspaces (`pages/`).

## Local Interface & Invariants
- **Interface**:
  - `[App.tsx:App]` — Root component mounting `ErrorBoundary`, `QueryClientProvider`, and `RouterProvider` with data router (`RaizApp`), global overlays (`BannerOffline`, `ThemeCustomizerModal`, `ToastGlobal`, `DialogoDescartarCambios`), auth/offline window focus & `online` listeners, and domain routes (`/login`, `/restablecer-clave`, `/cambiar-clave`, `/inicio`, `/mi-espacio`, `/avisos`, `/asistencia`, `/progresion`, `/campamentos`, `/calendario`, `/biblioteca`, `/miembros`, `/miembros/:id`, `/legajos`, `/legajos/completar`, `/pases`, `/tesoreria`, `/eventos`, `/eventos/:id`, `/organizacion`).
  - `[App.tsx:RutaProtegida]` — Route guard (`allow?: (caps: Capabilities) => boolean`, `permitirCambioClave?: boolean`) enforcing authentication, mandatory password-change redirects, and capability-based access without hardcoded role names.
  - `[App.tsx:BloqueoCambiosSinGuardar]` — Uses React Router `useBlocker` to intercept pathname transitions (and query changes within `/mi-espacio`) when `useCambiosSinGuardarStore.pendiente` is `true` and prompt via `pedirConfirmacionDescarte()`.
  - `[App.tsx:queryClient]` — Module-scoped TanStack `QueryClient` instance (`staleTime: 180000`, `refetchOnWindowFocus: false`, `retry: 1`); a `useAuthStore` subscription calls `queryClient.clear()` whenever `usuario.id` changes (logout, login, account switch) so no cached data from the previous account stays visible.
- **Invariants**:
  - `[App.tsx:RutaProtegida]` — Unauthenticated users (`!autenticado`) redirect to `/login`; users with `requiereCambioClave === true` redirect to `/cambiar-clave` unless `permitirCambioClave` is `true`; unauthorized users redirect to `/inicio`.
  - `[App.tsx:OrganizacionRuta]` & `[App.tsx:GlobalLegacyRedirect]` — Redirect legacy URLs (`/organizacion?tab=progresion`, `/autogestion`, `/perfil`, `/rama`, `/unidad`, `/padron`, `/global`) to their unified domain equivalents.
  - `[core/capabilities.ts:computeCapabilities]` — Derives scope (`PROPIO | UNIDAD | GLOBAL`), active unit selection (`useActiveUnitStore`), and declarative capabilities strictly from `asignaciones` and permission strings.
- **Side Effects**:
  - `[main.tsx:pdfPolyfills]` — Loads `./lib/pdfPolyfills` before mounting React.
  - `[main.tsx:registerSW]` — Registers PWA Service Worker (`registerType: 'prompt'`) via `virtual:pwa-register`, checking for updates every hour (`60 * 60 * 1000` ms) and on `visibilitychange === 'visible'`.
  - `[main.tsx:iniciarAccesibilidadAutomatica]` — Attaches DOM accessibility observer before `createRoot(...).render()`.
  - `[App.tsx:useEffect]` — Synchronizes `/auth/me` on authentication/focus and invalidates queries + refreshes session on window `online` events.

## Subdirectories & System Boundaries
- **api**: [./api/README.md](./api/README.md) — Shared Axios HTTP client (`api`) with `/api` baseURL, `withCredentials: true`, GET deduplication, offline GET cache fallback, and offline mutation blocking.
- **components**: [./components/README.md](./components/README.md) — App shell (`layout/`), notices (`avisos/`), member detail tabs (`detalle-miembro/`), progression decks/catalog (`progresion/`), unified QR scanner (`qr/`), treasury transfers (`tesoreria/`), UI primitives (`ui/`), and 44 direct modals/panels.
- **core**: [./core/README.md](./core/README.md) — Scoped RBAC capability engine (`capabilities.ts`), QR modal store (`qrModalStore.ts`), and Modo Campamento offline sync + IndexedDB local legajo drafts (`./offline/README.md`).
- **data**: [./data/README.md](./data/README.md) — Static readonly progression catalogs (Scout exploration cards, Caminantes sheets, Lobatos trails, Rover competencies) and official badge/specialty catalogs.
- **hooks**: [./hooks/README.md](./hooks/README.md) — LIFO modal overlay hook (`useModalOverlay`), keyboard menu navigation, confirmation dialogs, Web Push alerts, React Query domain hooks, camera QR scanner, and URL-synced debounced text filter.
- **lib**: [./lib/README.md](./lib/README.md) — Formatting helpers, June 30 cohort math, scoped RBAC permission checks, medical alerts, legajo validation, fee sorting, audit diffing, IndexedDB offline cache, DOM auto-accessibility, URL list navigation, receipts, QR vouchers, Web Push, and PDF polyfills.
- **pages**: [./pages/README.md](./pages/README.md) — Auth screens (`Login`, `CambiarClave`, `RestablecerClave`) and 14 domain workspaces (`asistencia`, `avisos`, `biblioteca`, `calendario`, `campamentos`, `eventos`, `inicio`, `legajos`, `mi-espacio`, `miembros`, `organizacion`, `pases`, `progresion`, `tesoreria`).
- **services**: [./services/README.md](./services/README.md) — Domain HTTP services (attendance, notices, library, calendar, camps, payment proofs, organization, progression) and client-side AcroForm/sectioned PDF builders (`pdfGenerator.ts`).
- **store**: [./store/README.md](./store/README.md) — Zustand stores (`useAuthStore`, `useCambiosSinGuardarStore`, `useCicloStore`, `useOfflineStore`, `useThemeStore`, `useToastStore`).
- **types**: [./types/README.md](./types/README.md) — Shared TypeScript interfaces (`AsignacionHistorial`, `NotaMiembroItem`, `pdfjs-worker.d.ts`).
- **utils**: [./utils/README.md](./utils/README.md) — RFC 5545 `.ics`/Google Calendar builders, DDE-sanitized CSV/Excel spreadsheet exporters, and image/PDF attachment compression.

## Global Invariants
- `[api/client.ts:api.interceptors.request]` / `[lib/offlineCache.ts:obtenerDeCache]` — Offline GET requests resolve from memory/IndexedDB/localStorage cache without waiting for timeout; offline server mutations (`POST`, `PUT`, `PATCH`, `DELETE`, excluding `/auth/logout`) fail fast with a visible warning toast.
- `[core/offline/campamentoSync.ts]` — Proactive download caches roster, entregas, plantillas, units, branches, and pases candidates; legajo drafts edited offline persist in IndexedDB (`PENDIENTE_SINCRONIZAR`) and are purged along with `offlineCache` on logout or user switch.
- `[store/themeStore.ts:useThemeStore]` — Exposes a single WCAG-audited preset (`scout`) with `light`, `dark`, and `system` modes, plus typography scaling (`100%`, `110%`, `125%`) and clamped logo scaling (`0.8..1.4`).

## Global Side Effects
- **IndexedDB, Cache API & `localStorage`**: Persists API offline cache (`scout_offline_db`), offline legajo drafts (`scout_campamento_db`), library offline files (`scout-biblioteca-offline-v1`), session metadata, sidebar state, and theme customization.
- **Browser APIs**: Registers PWA Service Worker (`virtual:pwa-register`) and PushManager/Web Push subscriptions, spawns Blob URLs for PDFs/downloads/previews, and accesses camera hardware for QR scanning.

## System Verification
- Run: `npm run build && npm run lint && npm test`
