# HTTP (`backend/src/common/http`)

## Overview
Express body parsers with a per-route size limit, mounted from `main.ts`.

## Interface
- `[limites-body.ts:LIMITE_BODY_GENERAL]` (`'1mb'`) / `[limites-body.ts:LIMITE_BODY_ARCHIVOS]` (`'10mb'`)
- `[limites-body.ts:esRutaConArchivos] (path: string) => boolean`
- `[limites-body.ts:parsersConLimite] () => RequestHandler[]` — JSON parser picking the limit per route, plus `urlencoded` at the general limit.

## Invariants
- `[limites-body.ts:esRutaConArchivos]` Only routes that receive base64 files get `LIMITE_BODY_ARCHIVOS`: `POST /api/tesoreria/comprobantes`, `/api/biblioteca` and `/api/biblioteca/:id`, `POST /api/tesoreria/pagos/:id/recibo/enviar-correo`, `/api/legajos/plantillas` and `/api/legajos/plantillas/:id` (the template may carry its base PDF). Every other route, including the profile photo (≤ 280 000 base64 chars), stays at `LIMITE_BODY_GENERAL`.

## Side Effects
- None (parsers populate `req.body`; oversized bodies end in HTTP 413).

## Verification
- Run: `npx vitest run src/common/http`
