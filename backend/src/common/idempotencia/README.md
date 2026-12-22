# Idempotencia (`backend/src/common/idempotencia`)

## Overview
Prevents duplicated creations when the browser retries because it never received the response.

## Interface
- `[idempotencia.interceptor.ts:Idempotente] () => MethodDecorator` — Applies `IdempotenciaInterceptor` to a route.
- `[idempotencia.interceptor.ts:IdempotenciaInterceptor]` — Runs the handler once per `[usuarioId, clave]`.
- `[idempotencia.interceptor.ts:CABECERA_IDEMPOTENCIA]` (`'idempotency-key'`) / `[idempotencia.interceptor.ts:CODIGO_OPERACION_EN_CURSO]`

## Invariants
- Without the header the request runs as usual. The key must match `[A-Za-z0-9-]{16,64}` (HTTP 400) and belongs to one route (HTTP 409).
- A completed key returns the stored response and sets `req.operacionRepetida`, so `AuditoriaInterceptor` does not log it again.
- A key still running returns HTTP 409 with `code: 'OPERACION_EN_CURSO'`; after 2 minutes it is considered interrupted and is taken over.
- If the handler fails, the key is released. Keys older than 24 h are deleted.
- The decorated routes must match the list in `frontend/src/api/operacionUnica.ts`.

## Side Effects
- Reads and writes `prisma.operacionIdempotente`.

## Verification
- Run: `npx vitest run src/common/idempotencia`
