# HTTP (`backend/src/common/http`)

## Overview
Express body parsers with a per-route size limit, and the allowed-origin rules (CORS, cross-site request check, secure cookies), all mounted from `main.ts`.

## Interface
- `[limites-body.ts:LIMITE_BODY_GENERAL]` (`'1mb'`) / `[limites-body.ts:LIMITE_BODY_ARCHIVOS]` (`'10mb'`)
- `[limites-body.ts:esRutaConArchivos] (path: string) => boolean`
- `[limites-body.ts:parsersConLimite] () => RequestHandler[]` — JSON parser picking the limit per route, plus `urlencoded` at the general limit.
- `[origenes.ts:origenesConfigurados] (cfg: ConfigOrigenes) => string[]` / `[origenes.ts:crearVerificadorOrigen] (cfg) => (origen: string) => boolean` / `[origenes.ts:esOrigenDesarrollo]` / `[origenes.ts:normalizarOrigen]`
- `[origenes.ts:esPedidoCruzadoRechazado] (pedido, origenPermitido) => boolean`
- `[origenes.ts:cookiesSeguras] (nodeEnv?, appUrl?) => boolean`

## Invariants
- `[limites-body.ts:esRutaConArchivos]` Only routes that receive base64 files get `LIMITE_BODY_ARCHIVOS`: `POST /api/tesoreria/comprobantes`, `/api/biblioteca` and `/api/biblioteca/:id`, `POST /api/tesoreria/pagos/:id/recibo/enviar-correo`, `/api/legajos/plantillas` and `/api/legajos/plantillas/:id` (the template may carry its base PDF). Every other route, including the profile photo (≤ 280 000 base64 chars), stays at `LIMITE_BODY_GENERAL`.

- `[origenes.ts:crearVerificadorOrigen]` Allows the origins of `CORS_ORIGIN` (comma-separated, `*` ignored) and `APP_URL`; outside production also localhost and private-network origins. Never allows any origin; in production a localhost `APP_URL` allows nothing.
- `[origenes.ts:esPedidoCruzadoRechazado]` Rejects only non-`GET`/`HEAD`/`OPTIONS` requests carrying an `Origin` that is neither allowed nor equal to the request's `X-Forwarded-Host`/`Host`. Requests without `Origin` (cron, server-to-server) pass.
- `[origenes.ts:cookiesSeguras]` `true` when `NODE_ENV === 'production'` or `APP_URL` is https.

## Side Effects
- None (parsers populate `req.body`; oversized bodies end in HTTP 413; the origin helpers are pure).

## Verification
- Run: `npx vitest run src/common/http`
