# Monitoreo (`backend/src/common/monitoreo`)

## Overview
Keeps the Render free-tier backend awake by pinging its own public health endpoint (`mantenerDespierto`), since Render sleeps the service after 15 minutes without inbound traffic.

## Interface
- `[mantener-despierto.ts:mantenerDespierto] (urlExterna = process.env.RENDER_EXTERNAL_URL) => void`

## Invariants
- `[mantener-despierto.ts:mantenerDespierto]` No-ops when `urlExterna` is unset (local development and any host other than Render); otherwise pings `${urlExterna}/api/salud` (trailing slashes stripped) every 10 minutes (`INTERVALO_MS`).

## Side Effects
- `[mantener-despierto.ts:mantenerDespierto]` Schedules an unref'd `setInterval` that issues `fetch` requests with a 30 s `AbortSignal.timeout`, silently ignoring network errors.

## Verification
- Run: `npm run typecheck && npm test`
