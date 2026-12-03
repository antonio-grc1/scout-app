# Monitoreo (`backend/src/common/monitoreo`)

## Overview
Integrates privacy-scrubbed Sentry error reporting (`iniciarSentry`, `reportarError`) and a global NestJS catch-all exception filter (`SentryExceptionFilter`) that forwards unexpected 5xx/non-HTTP errors to Sentry while preserving NestJS's default exception response handling.

## Interface
- `[sentry.ts:iniciarSentry] () => void`
- `[sentry.ts:reportarError] (error: unknown) => void`
- `[sentry.ts:SentryExceptionFilter]` — Extends `BaseExceptionFilter` (`@Catch()`)
- `[sentry.ts:SentryExceptionFilter.catch] (exception: unknown, host: ArgumentsHost) => void`

## Invariants
- `[sentry.ts:iniciarSentry]` No-ops when `env.SENTRY_DSN` is unset or `activo` is already `true`; disables collection of `userInfo`, `cookies`, `httpHeaders`, `httpBodies`, and `urlQueryParams`, sets `tracesSampleRate: 0`, and strips `event.request.data`, `cookies`, `headers`, `query_string`, and `event.user` in `beforeSend`.
- `[sentry.ts:reportarError]` No-ops unless Sentry has been activated via `iniciarSentry()`.
- `[sentry.ts:SentryExceptionFilter.catch]` Skips calling `reportarError` for expected client `HttpException`s with HTTP status `< 500`, reporting all 5xx and non-HTTP exceptions before delegating to `super.catch(exception, host)`.

## Side Effects
- `[sentry.ts:iniciarSentry]` Reads `env.SENTRY_DSN` and `process.env.NODE_ENV`, initializes the `@sentry/node` SDK, and sets module-level `activo = true`.
- `[sentry.ts:reportarError]` Sends exception telemetry over the network to Sentry via `Sentry.captureException(error)` when active.

## Verification
- Run: `npm run typecheck && npm test`
