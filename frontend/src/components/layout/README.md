# Layout (`layout`)

## Overview
Provides the unified application shell (`AppShell`) and global quick-search/command palette (`CommandPaletteModal`), handling capability-driven navigation, active unit and operating cycle (`cicloAnio`) switching, mobile bottom navigation, and global overlays (`QrScannerUniversalModal`, `InvitacionAlertasPush`, `CommandPaletteModal`).

## Interface
- `[AppShell.tsx:InsideAppShellContext]` — Exported React context indicating whether children render inside `AppShell`.
- `[AppShell.tsx:useInsideAppShell]` — Exported hook returning `InsideAppShellContext` boolean value.
- `[AppShell.tsx:AppShellBreadcrumb]` — Exported interface `{ parentLabel: string; parentTo: string; currentLabel?: string }` for detail-page breadcrumbs.
- `[AppShell.tsx:AppShell]` — Exported `React.FC<AppShellProps>` rendering desktop collapsible sidebar, sticky topbar (search trigger, Active Unit selector, `cicloAnio` selector, offline badge, PWA install, `CampanaAvisos`, `ThemeToggle`, QR button), historical-cycle banner, `ErrorBoundary` + `Suspense` main outlet (capped at `max-w-7xl`/`max-w-[1440px]`, or full width with tighter padding when `anchoCompleto` is set — used by `/progresion`, `/asistencia`, `/miembros`, `/tesoreria`, `/eventos/:id`; `anchoCompleto="movil"` only tightens the padding below `md` and keeps the usual cap on desktop — used by every tab of `/miembros/:id` via `App.tsx:ShellExpedienteMiembro`), mobile 5-slot bottom bar with QR FAB, and "Más" sheet `Drawer`.
- `[CommandPaletteModal.tsx:CommandPaletteModal]` — Exported `React.FC<CommandPaletteModalProps>` (`abierto`, `onCerrar`, `onAbrirQr?`) portal dialog triggered by `Ctrl/Cmd + K` for debounced member search (with deep links to `cuotas`, `ficha`, `progresion` tabs) and capability-filtered quick actions.

## Invariants
- `[AppShell.tsx:AppShell]` — Returns `null` if `usuario` is absent; resets `activeUnitId` to `'ALL'` whenever `visibleUnits.length <= 1` or the selected unit is no longer visible.
- `[AppShell.tsx:esHistorico]` & `[AppShell.tsx:handleCambiarCiclo]` / `[AppShell.tsx:handleLogout]` — `esHistorico` hides the navbar QR scanner button, mobile QR FAB, and `onAbrirQr` in `CommandPaletteModal` during historical cycles; `handleCambiarCiclo` and `handleLogout` unconditionally prompt `confirmarSalidaSiHayCambios` before switching `cicloAnio` or logging out.
- `[CommandPaletteModal.tsx:CommandPaletteModal]` — Member search query (`['cmdk-miembros', ...]`) executes only when `abierto && caps.canViewMiembros`, scoped by `activeUnitId`, and quick actions respect `caps` and `!esHistorico`.

## Side Effects
- `[AppShell.tsx:toggleSidebarCompacta]` — Persists compact sidebar preference in `localStorage` under `SIDEBAR_COMPACTA_KEY` (`'scout_sidebar_compacta'`) and registers a global `keydown` listener for `Ctrl/Cmd + K`.
- `[AppShell.tsx:unidadesOrg]` — Fetches `GET /organizacion/unidades` when `caps.esGlobal` and organization view/edit permissions are present; `logout()` clears auth state and navigates to `/login`.
- `[CommandPaletteModal.tsx:CommandPaletteModal]` — Queries `GET /miembros` with 180ms debounce, uses `createPortal` into `document.body`, and registers overlay focus/escape handling via `useModalOverlay`.

## Verification
- Run: `npm run build && npm run lint && npm test`
