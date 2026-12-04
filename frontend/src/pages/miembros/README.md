# Miembros (`frontend/src/pages/miembros`)

## Overview
Member roster and Expediente module comprising the filterable/sortable roster workspace (`MiembrosPage.tsx`), desktop slide-over drawer (`DrawerMiembro.tsx`), standalone detail route (`MiembroDetallePage.tsx`), and full polymorphic member expediente (`ExpedienteMiembro.tsx`) covering identity, fees, medical records, progression, attendance, passes, and security.

## Interface
- `[MiembrosPage.tsx:MiembrosPage]` — Exported `React.FC` (`/miembros`) managing URL-synced filters (`?filtro=`, `?medico=`, `?secciones=`, `?roles=`, `?camadas=`, `?orden=`, `?dir=`, `?miembro=`, `?tab=`), batch Camada transfers, Cruz del Sur and roster exports, `ModalAltaMiembro`, `ModalImportarMiembros`, and `DrawerMiembro`.
- `[MiembrosPage.tsx:ChipFiltroMiembros]` / `[MiembrosPage.tsx:SubFiltroAlertaMedica]` — Exported filter union types (`'TODOS' | 'FALTA_FICHA' | 'CON_DEUDA' | 'PASE_SUGERIDO' | 'ALERTA_MEDICA' | 'BAJAS'`; `'TODAS' | 'DIETA' | 'ALERGIA' | 'MEDICACION' | 'RESTRICCION'`).
- `[DrawerMiembro.tsx:DrawerMiembro]` / `[DrawerMiembro.tsx:DrawerMiembroProps]` — Exported drawer wrapper around `ExpedienteMiembro` with list navigation (`Alt+ArrowLeft` / `Alt+ArrowRight`), unsaved-changes guard (`ejecutarConGuard`), and `'Abrir completo'` transition.
- `[MiembroDetallePage.tsx:MiembroDetallePage]` / `[MiembroDetallePage.tsx:TABS_VALIDAS]` — Exported route page (`/miembros/:id`) validating positive integer `:id` and `?tab=` against `TABS_VALIDAS` before mounting `ExpedienteMiembro`.
- `[ExpedienteMiembro.tsx:ExpedienteMiembro]` / `[ExpedienteMiembro.tsx:ExpedienteMiembroProps]` / `[ExpedienteMiembro.tsx:TabExpediente]` — Exported `React.FC` and tab type (`'datos' | 'cuotas' | 'ficha' | 'progresion' | 'asistencia' | 'pase' | 'seguridad'`) integrating all member tabs and single-overlay inline sub-views (`SubVistaExpediente`).

## Invariants
- `[MiembrosPage.tsx]` — Workspace layout: `/miembros` uses `AppShell anchoCompleto` and the page root is `s-zona-tactil`. The padrón table replaces the cards from `@min-[64rem]/main` (fits a 1366px laptop with the sidebar open); below that, `MiembroCard` cards. On phones the header fits one row: secondary actions and Importar move into the icon-only "Más acciones" menu (`accionesMenuMovil`).
- `[ExpedienteMiembro.tsx]` / `[MiembroDetallePage.tsx]` — The Progresión tab is a full-width workspace like `/progresion`: the shell drops its max width (`App.tsx:ShellExpedienteMiembro`), the card padding shrinks, and the view is wrapped in `@container/main s-zona-tactil` so its `/main` container queries measure the real space left by the expediente sidebar and its controls get 40px touch targets.
- `[MiembrosPage.tsx:calcularDeudaMiembro]` / `[MiembrosPage.tsx:normalizarChip]` — Member debt sums overdue charges only (`separarDeuda(m?.cargos).vencida`); quick-filter chips and medical/fee columns gate on `puedeVerCuotas`, `puedeVerFichas`, and `puedeVerPases`; physical validation JSX render guard hides self-validation (`esPendienteFirma && puedeValidarFisico && m.id !== usuarioActual?.id`).
- `[MiembrosPage.tsx:miembrosFiltrados]` / `[MiembrosPage.tsx:handleEjecutarPaseCamada]` — `'BAJAS'` isolates `!m.activo` while other chips filter `m.activo`; `camadasDisponibles` and `camadasFiltro` exclude educators (`esRolDeEducador`); batch `'EGRESO'` or global passes require `puedeEjecutarEgreso`.
- `[DrawerMiembro.tsx:DrawerMiembro]` / `[MiembroDetallePage.tsx:MiembroDetallePage]` — `DrawerMiembro` returns `null` when `usuarioId === null` and guards `onCerrar`, `onAnterior`, `onSiguiente`, and `onAbrirCompleto` via `ejecutarConGuard` (`cambiosPendientesRef.current`, while tab transitions leaving `'datos'` with `hayCambiosDatos` are guarded inside `ExpedienteMiembro.tsx:cambiarTab`); `MiembroDetallePage` rejects non-positive/non-integer `:id`.
- `[ExpedienteMiembro.tsx:canEdit]` / `[ExpedienteMiembro.tsx:puedeResetearClave]` — Third-party member mutations require minimum `'UNIDAD'` scope (or global scope when `targetEsGlobal`), block self-validation/self-deactivation/self-deletion/self-password-reset, and restrict assignable roles to `rolesActivosDominados` (`actorDominaPermisosRol`).
- `[ExpedienteMiembro.tsx:subVista]` / `[ExpedienteMiembro.tsx:usuarioIdEnCursoRef]` — Single inline `subVista` keeps mounted tab state hidden rather than stacking overlays; `usuarioIdEnCursoRef` discards stale async responses across member switches; `guardOffline` blocks mutations when `!isOnline`.

## Side Effects
- `[MiembrosPage.tsx:cargarTodosLosMiembrosPaginados]` / `[MiembrosPage.tsx:handleEjecutarPaseCamada]` / `[MiembrosPage.tsx:handleExportarCruzDelSur]` — Paginates `/miembros`, fetches `/pases/*`, `/legajos/*`, `/organizacion/*`, and `/miembros/exportar-afiliacion`, posts `/pases/lote` and `/legajos/qr/validar/:hash`, downloads `.xlsx`/`.csv`, and maintains module-level `cachePadron` + scroll restoration (dropped when the session user or assignments change).
- `[DrawerMiembro.tsx:DrawerMiembro]` / `[MiembroDetallePage.tsx:MiembroDetallePage]` — Registers `Alt+Arrow` `keydown` listeners, scrolls to top on `:id` change, and mutates URL query params / router navigation.
- `[ExpedienteMiembro.tsx:cargarDatos]` — Fetches member, account, legajo, org catalog (cached in `queryClient`), pass candidates, and notes; persists `scout_expediente_sidebar_compacta` in `localStorage`; executes member/family/pass/role/fee/payment/legajo/password mutations and manages Blob PDF preview/download URLs.

## Verification
- Run: `npm run build && npm run lint && npm test`
