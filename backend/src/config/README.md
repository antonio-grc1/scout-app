# Config (`backend/src/config`)

## Overview
Loads environment variables from `.env` and validates required and optional runtime configuration at module load time using Zod.

## Interface
- `[env.ts:env]` — Exported parsed environment configuration object validated against `EnvSchema` (`DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `QR_HMAC_SECRET`, `ENCRYPTION_KEY?`, `PORT`, `CORS_ORIGIN?`, `APP_URL`, `SMTP_HOST?`, `SMTP_PORT`, `SMTP_USER?`, `SMTP_PASS?`, `SMTP_FROM?`, `CRON_SECRET?`, `SENTRY_DSN?`, `VAPID_PUBLIC_KEY?`, `VAPID_PRIVATE_KEY?`, `VAPID_SUBJECT?`)
- `[env.ts:Env]` — Exported TypeScript type inferred from `EnvSchema` (`z.infer<typeof EnvSchema>`)

## Invariants
- `[env.ts:EnvSchema.DATABASE_URL]` — Required non-empty string (`'DATABASE_URL es obligatoria'`).
- `[env.ts:EnvSchema.JWT_SECRET]` — Required string of at least 32 characters.
- `[env.ts:EnvSchema.JWT_EXPIRES_IN]` — Required non-empty string, defaults to `'8h'`.
- `[env.ts:EnvSchema.QR_HMAC_SECRET]` — Required string of at least 32 characters.
- `[env.ts:EnvSchema.ENCRYPTION_KEY]` — Optional string of at least 32 characters (empty/whitespace normalized to `undefined`).
- `[env.ts:EnvSchema.PORT]` — Coerced to positive integer, defaults to `3000`.
- `[env.ts:EnvSchema.CORS_ORIGIN]` — Optional string.
- `[env.ts:EnvSchema.APP_URL]` — HTTP/HTTPS URL string, defaults to `'http://localhost:5173'` when empty/unset.
- `[env.ts:EnvSchema.SMTP_*]` — Optional SMTP settings (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, coerced `SMTP_PORT` in `1..65535` defaulting to `587`).
- `[env.ts:EnvSchema.CRON_SECRET]` — Optional string of at least 32 characters (empty/whitespace normalized to `undefined`).
- `[env.ts:EnvSchema.SENTRY_DSN]` & `[env.ts:EnvSchema.VAPID_*]` — Optional trimmed non-empty strings (empty/whitespace normalized to `undefined`).

## Side Effects
- `[env.ts:dotenv/config]` — Side-effect import `import 'dotenv/config'` loads `.env` variables into `process.env` at module import time.
- `[env.ts:env]` — Calls `EnvSchema.parse(process.env)` eagerly at module load time, throwing a `ZodError` if validation fails.

## Verification
- Run: `npm run typecheck && npm test`
