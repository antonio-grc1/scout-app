# Frontend Route Pages (`frontend/src/pages`)

## Overview
Top-level route page views for the Scout application frontend, containing standalone authentication/password-recovery/password-change screens (`Login.tsx`, `CambiarClave.tsx`, `RestablecerClave.tsx`) and 14 domain workspaces mounted inside `AppShell`.

## Interface
- `[Login.tsx:Login]` — DNI + password authentication (`POST /auth/login`), password recovery toggle (`POST /auth/recuperar-clave`), and capability-aware redirect via `obtenerRutaInicialUsuario`.
- `[CambiarClave.tsx:CambiarClave]` — Mandatory initial (standalone) or voluntary (`AppShell`) password update screen (`POST /auth/cambiar-clave`).
- `[RestablecerClave.tsx:RestablecerClave]` — Token-based password reset screen (`POST /auth/restablecer-clave`) reading `?token=` from URL search params.
- `./asistencia/README.md` — [Asistencia](./asistencia/README.md): Saturday and extra-date section attendance in mobile list or desktop spreadsheet grid (`AsistenciaPage.tsx`).
- `./avisos/README.md` — [Avisos](./avisos/README.md): Notices inbox and sent history (`AvisosPage.tsx`), composer drawer (`ModalNuevoAviso.tsx`), and read-receipts drawer (`DrawerLecturasAviso.tsx`).
- `./biblioteca/README.md` — [Biblioteca](./biblioteca/README.md): Document, image, and external-link library (`BibliotecaPage.tsx`), lazy image card (`TarjetaImagenBiblioteca.tsx`), and resource modal (`ModalRecursoBiblioteca.tsx`).
- `./calendario/README.md` — [Calendario](./calendario/README.md): Unified calendar grid/agenda (`CalendarioPage.tsx`), activity CRUD (`ModalActividadCalendario.tsx`), iCal feed/export (`ModalConectarCalendario.tsx`), and birthday preferences (`ModalConfigCalendario.tsx`).
- `./campamentos/README.md` — [Campamentos](./campamentos/README.md): Personal RSVP and camp management (`CampamentosPage.tsx`), camp modal (`ModalCampamento.tsx`), and participant drawer (`DrawerDetalleCampamento.tsx`).
- `./eventos/README.md` — [Eventos](./eventos/README.md): Event catalog cards (`/eventos`, `EventosCatalogoPage.tsx`) and 3-tab operational workspace (`/eventos/:id`, `EventoWorkspacePage.tsx`: POS quick sale, orders & QR vouchers, family earnings liquidation).
- `./inicio/README.md` — [Inicio](./inicio/README.md): Role-adaptive home (`/inicio`, `InicioPage.tsx`), personal status bar, operational KPIs, emergency alerts drawer, and **Modo Campamento** offline sync (`Preparar para Campamento` + pending draft sync).
- `./legajos/README.md` — [Legajos](./legajos/README.md): Compliance dashboard, adult collaborators, template CRUD + bidirectional visual PDF coordinate editor (`/legajos`, `LegajosPage.tsx`, `VisualPdfEditorDrawer.tsx`), and completion wizard (`/legajos/completar`, `CompletarLegajoPage.tsx`) with IndexedDB offline draft persistence.
- `./mi-espacio/README.md` — [Mi Espacio](./mi-espacio/README.md): Personal portal (`/mi-espacio`, `MiEspacioPage.tsx`) with sub-tabs `Mi Legajo`, `Mis cuotas`, `Mis Pedidos y Vales`, `Mi Asistencia`, `Mi Progresión`, and `Mi Perfil`.
- `./miembros/README.md` — [Miembros](./miembros/README.md): Polymorphic member roster (`/miembros`, `MiembrosPage.tsx`), slide-over drawer (`DrawerMiembro.tsx`), and dedicated expediente view (`/miembros/:id`, `MiembroDetallePage.tsx`, `ExpedienteMiembro.tsx`).
- `./organizacion/README.md` — [Organización](./organizacion/README.md): Group governance (`/organizacion`, `OrganizacionPage.tsx`) with `Ramas y Unidades`, `Roles RBAC`, `Correo SMTP`, `Recordatorios`, and `Historial`.
- `./pases/README.md` — [Pases](./pases/README.md): Branch progression by June 30 cohort (`30/06`) and inter-section transfer requests inbox (`/pases`, `PasesPage.tsx`).
- `./progresion/README.md` — [Progresión](./progresion/README.md): Personal progression tracking and catalog management (`/progresion`, `ProgresionPage.tsx`).
- `./tesoreria/README.md` — [Tesorería](./tesoreria/README.md): Capability-gated treasury module (`/tesoreria`, `TesoreriaPage.tsx`) with `Cobranzas y Familias`, `Comprobantes`, `Planes y Conceptos`, `Caja, Bancos y Gastos`, and `Cuadro de Resultados`.

## Invariants
- `[Login.tsx:Login]` / `[CambiarClave.tsx:CambiarClave]` / `[RestablecerClave.tsx:RestablecerClave]` — `Login` redirects authenticated users without pending password change to `/inicio` via `obtenerRutaInicialUsuario` on mount and on submit; `CambiarClave` and `RestablecerClave` redirect via `obtenerRutaInicialUsuario` after form submission (authenticated users without pending password change can stay on `CambiarClave` for voluntary password updates).
- `[Login.tsx:dni]` — Strips non-digits (`/\D/g`) from DNI input in both login and recovery forms and trims `dni` on submit; blocks login while `rateLimitSecs > 0` (HTTP 429 sets `30`s countdown).
- `[CambiarClave.tsx:formularioValido]` — Preserves exact password characters (no `.trim()`), enforces `claveNueva.length >= 8`, `claveNueva !== usuario?.dni`, `claveNueva === claveRepetir`, and (when `!requiereCambioClave`) `claveActual.length > 0 && claveNueva !== claveActual`.
- `[RestablecerClave.tsx:token]` — Captures `?token=` into state on mount and strips the token from the URL; withholds the reset form when `token` is empty and enforces `validarNuevaContrasena` (`claveNueva.length >= 8` and `claveNueva === claveRepetir`).

## Side Effects
- `[Login.tsx:handleSubmit]` / `[Login.tsx:handleRecuperarClave]` / `[Login.tsx:useEffect]` — `handleSubmit` calls `POST /auth/login`, updates `useAuthStore.setSesion`, runs a 1s countdown interval on HTTP 429, and navigates with `{ replace: true }`; `handleRecuperarClave` calls `POST /auth/recuperar-clave`; the `useEffect` on `modoRecuperar` focuses `#dni` / `#dni-recuperar`.
- `[CambiarClave.tsx:handleSubmit]` — Calls `POST /auth/cambiar-clave`, updates `useAuthStore` (`setSesion`, `setRequiereCambioClave(false)`), and schedules a `900` ms `setTimeout` before navigating (while the mandatory-mode sign-out button invokes `logout()` and navigates to `/login`).
- `[RestablecerClave.tsx:useEffect]` / `[RestablecerClave.tsx:handleSubmit]` — Replaces URL to `/restablecer-clave` to remove `?token=`, calls `POST /auth/restablecer-clave`, updates `useAuthStore.setSesion`, and navigates with `{ replace: true }`.

## Verification
- Run: `npm run build && npm run lint && npm test`
