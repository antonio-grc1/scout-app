# Mi Espacio (`frontend/src/pages/mi-espacio`)

## Overview
Personal self-service portal (`MiEspacioPage.tsx`) mounted at `/mi-espacio` with capability- and role-gated tabs for legajo submission (`legajo`), personal fees and transfer receipts (`cuotas`), event orders and QR vouchers (`pedidos`), attendance (`asistencia`), personal progression (`progresion`), and contact/password profile settings (`perfil`).

## Interface
- `[MiEspacioPage.tsx:MiEspacioPage]` — Exported `React.FC` orchestrating URL-synced tabs, independent legajo and account loading, PDF preview/download, offline legajo draft sync, and `ModalInformarTransferencia` / `ModalCargarPedidoEvento` / `ModalTicketQR`.
- `[MiEspacioPage.tsx:TabMiEspacio]` — Exported union type `'cuotas' | 'progresion' | 'pedidos' | 'asistencia' | 'legajo' | 'perfil'` (tab strip order, by frequency of use).
- `[MiEspacioPage.tsx:TABS_VALIDAS]` — Valid tab identifiers list.
- `[MiEspacioPage.tsx:resolverTabDesdeParams]` — Resolves `?tab=` and legacy `?vista=` (`'cuotas'`, `'eventos' -> 'pedidos'`, `'papeles' -> 'legajo'`) defaulting to `TAB_INICIAL` (`'cuotas'`).

## Invariants
- `[MiEspacioPage.tsx:resolverTabPermitida]` — `'pedidos'` requires `caps.canViewEventos`; `'asistencia'` and `'progresion'` require `usuario?.tipoMiembro !== 'EDUCADOR'`; disallowed tabs fall back to `TAB_INICIAL`.
- `[MiEspacioPage.tsx:cambiarTab]` — Switching away from `'legajo'` or switching templates while `formDirty` is true requires `confirmarDescartarCambios()`; `useCambiosSinGuardarStore` and `beforeunload` are active only while editing a dirty `'legajo'`.
- `[MiEspacioPage.tsx:saldoVencido]` / `[MiEspacioPage.tsx:estadoCuentaEstado]` — Account loading state is isolated from legajo loading; `saldoVencido` (`saldoVencido ?? saldoPendiente ?? 0`) is tracked separately from `saldoProximo` and `saldoAFavor`.
- `[MiEspacioPage.tsx:generarBytesPdfPropio]` / `[MiEspacioPage.tsx:handleSubmitFormulario]` — Official `hashVerificacion` applies only when `estado !== 'BORRADOR' && !formDirty` (otherwise draft hash prefix); `handleSubmitFormulario` aborts when `esHistorico` is true.
- `[MiEspacioPage.tsx:eventosHabilitados]` / `[MiEspacioPage.tsx:modalCargarPedidoAbierto]` — `'pedidos'` exposes `'PUBLICADO'` (active) and `'FINALIZADO'` (past) events, allows new sales only for `'PUBLICADO'`, disables order editing when `algunoRetirado || p.gananciaAcreditada`, and keeps `ModalCargarPedidoEvento` and `ModalTicketQR` mutually exclusive.
- `[MiEspacioPage.tsx:handleGuardarContacto]` / `[MiEspacioPage.tsx:handleCambiarClave]` — Profile save aborts if `!perfil || !isOnline`; parent/guardian contact fields render only when `edadPerfil === null || edadPerfil < 18`; password change enforces `isOnline` and `validarNuevaContrasena`.

## Side Effects
- `[MiEspacioPage.tsx:inicializarMiEspacio]` — Fetches `/tesoreria/estado-cuenta/:id`, `/legajos/plantillas`, `/miembros/:id`, `/legajos/entregas`, and `/legajos/miembro/:id/plantilla/:id/precarga`, plus tab-scoped `/tesoreria/mis-pedidos`, `/tesoreria/eventos`, `listarMisComprobantes()`, and `/miembros/mi-perfil`.
- `[MiEspacioPage.tsx:handleSubmitFormulario]` — Submits `POST /legajos/entregas`, reads/writes/removes offline IndexedDB drafts (`obtenerBorradorLegajoLocal`, `guardarBorradorLegajoLocal`, `eliminarBorradorLegajoLocal`), and refreshes session/profile state.
- `[MiEspacioPage.tsx:handleGuardarContacto]` / `[MiEspacioPage.tsx:handleCambiarClave]` — Calls `PATCH /miembros/mi-perfil` and `POST /auth/cambiar-clave` (updating `useAuthStore.setSesion`).
- `[MiEspacioPage.tsx:handleVerArchivoComprobanteMio]` — Generates/downloads legajo and receipt PDFs, creates/revokes Blob URLs (`URL.revokeObjectURL` on cleanup or `60_000` ms timer), opens tabs via `window.open`, and mutates URL query params.

## Verification
- Run: `npm run build && npm run lint && npm test`
