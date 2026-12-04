# Eventos (`frontend/src/pages/eventos`)

## Overview
Fundraising and festival events module comprising the event catalog (`EventosCatalogoPage.tsx`) and the operational event workspace (`EventoWorkspacePage.tsx`) with POS quick sale, order/QR voucher management, and per-member profit liquidation.

## Interface
- `[EventosCatalogoPage.tsx:EventosCatalogoPage]` — Exported `React.FC` rendering event cards (`/eventos`), status filter tabs (`[EventosCatalogoPage.tsx:FILTROS_EVENTO_VALIDOS]`), global KPI summary, QR scanner trigger, and `ModalCrearEventoEconomico`.
- `[EventosCatalogoPage.tsx:EventoCatalogoItem]` — Exported interface defining catalog event metadata, items, and metrics.
- `[EventoWorkspacePage.tsx:EventoWorkspacePage]` — Exported `React.FC` workspace (`/eventos/:id`) reading route param `id` and query param `tab` (`[EventoWorkspacePage.tsx:TabWorkspace]`: `'pos' | 'pedidos' | 'liquidacion'`), integrating `ModalCrearEventoEconomico`, `ModalCargarPedidoEvento`, `ModalTicketQR`, and `ConfirmImpactDialog`. Rendered with `AppShell anchoCompleto` inside an `s-zona-tactil` root (40px touch targets); layout follows the real width via `/main` container queries: POS catalog is its own `@container/catalogo` (1–3 product columns), a mobile-only sticky total bar (`@4xl/main:hidden`) scrolls to `#pos-datos-cobro`, orders switch table/cards at `@4xl/main`, and liquidation shows per-seller cards below `@3xl/main`.
- `[EventoWorkspacePage.tsx:FiltroPedidos]` / `[EventoWorkspacePage.tsx:ramaDelPedido]` / `[EventoWorkspacePage.tsx:contarPedidos]` — Order filter union (`'TODOS' | 'PENDIENTES' | 'PENDIENTE_RETIRADO' | 'PAGADOS'`) and grouping/counting helpers (`[EventoWorkspacePage.tsx:SIN_VENDEDOR]`).

## Invariants
- `[EventosCatalogoPage.tsx:filtro]` / `[EventosCatalogoPage.tsx:kpisGlobales]` — `'BORRADORES'` tab requires `caps.canConfigureEventos && counts.borradores > 0`; `'FINALIZADOS'` groups both `'FINALIZADO'` and `'CANCELADO'`; `kpisGlobales` excludes `'BORRADOR'` and `'CANCELADO'`; sales KPIs require `caps.canSellEventos` and creation/QR require `!esHistorico`.
- `[EventosCatalogoPage.tsx:cargarEventos]` — On `esErrorOffline`, retains previously loaded events and suppresses error toast.
- `[EventoWorkspacePage.tsx:cargarTodo]` — Rejects non-finite or `<= 0` `eventoId`; restricts `pedidosSource` to `misPedidosPropios` filtered by `eventoId` when `!caps.canSellEventos`.
- `[EventoWorkspacePage.tsx:posBloqueado]` / `[EventoWorkspacePage.tsx:handleRegistrarPos]` — POS is blocked when `esHistorico || evento.estado !== 'PUBLICADO'`; item quantities clamp to `[0, stockDisponible]`; `'EFECTIVO'` filters accounts to `CAJA_EFECTIVO` and `'TRANSFERENCIA'` to `BANCO | MERCADOPAGO`; `'Venta general'` seller option requires `caps.canCreateGlobalEventos`.
- `[EventoWorkspacePage.tsx:setPedidoModalState]` / `[EventoWorkspacePage.tsx:liquidacionPorScout]` — Order `'Cobrar'` requires `caps.canCreateGlobalEventos && p.estado === 'PENDIENTE' && !p.gananciaAcreditada`; `'Eliminar'` is blocked when `p.gananciaAcreditada || algunoRetirado`, `'Editar'` is disabled when `p.gananciaAcreditada || (!caps.canSellEventos && algunoRetirado)` (and edit/delete buttons require `caps.canCreateGlobalEventos || (caps.canSellEventos && p.estado !== 'PAGADO')`); profit accreditation counts orders with `!p.gananciaAcreditada && p.estado === 'PAGADO' && g >= 0`, `Array.isArray(p.tickets) && p.tickets.length > 0`, and all tickets `'UTILIZADO'`.

## Side Effects
- `[EventosCatalogoPage.tsx:cargarEventos]` — Calls `GET /tesoreria/eventos`, navigates to `/eventos/:id` with return state, triggers `abrirQr('evento')`, and invalidates `['calendario']` and `['inicio-calendario']` on event save.
- `[EventoWorkspacePage.tsx:cargarTodo]` — Executes `GET /tesoreria/eventos/:id`, conditional `GET /tesoreria/mis-pedidos`, `GET /tesoreria/cuentas`, and `GET /miembros` (plus 250 ms debounced seller search).
- `[EventoWorkspacePage.tsx:handleRegistrarPos]` / `[EventoWorkspacePage.tsx:ejecutarEliminarPedido]` / `[EventoWorkspacePage.tsx:ejecutarAcreditarGanancias]` / `[EventoWorkspacePage.tsx:ejecutarEliminarEvento]` — Posts POS orders (`POST /tesoreria/eventos/pedidos`), deletes orders/events with conditional undo toasts (`mostrarToastConDeshacer`), credits earnings (`POST /tesoreria/eventos/acreditar-ganancias`), exports Excel/CSV (`exportarAExcel` / `exportarACSV`), and invalidates calendar queries.

## Verification
- Run: `npm run build && npm run lint && npm test`
