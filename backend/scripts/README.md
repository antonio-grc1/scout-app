# Scripts (`backend/scripts`)

## Overview
Operational developer helper scripts for local environment setup outside the NestJS runtime, currently providing a persistent embedded PostgreSQL launcher (`start-local-db.ts`) for local development without Docker.

## Interface
- `[rotar-claves-dni.ts:main]` — Finds active accounts with `requiereCambioClave` whose password still equals their DNI (the initial password before 2026-12). Report-only by default; `--aplicar` emails a random temporary password and only then updates the hash (failed emails leave the account untouched); `--incluir-sin-correo` also rotates accounts without email. Run with `npx tsx scripts/rotar-claves-dni.ts`.
- `[start-local-db.ts:main]` — Async entrypoint that initializes (when `.postgres-data` does not exist), starts, and keeps alive an `EmbeddedPostgres` instance on port `5432` with database `scout_app`

## Invariants
- `[start-local-db.ts:pg]` — Configures `EmbeddedPostgres` persistently at `<cwd>/.postgres-data` on port `5432` (`user: 'postgres'`, `password: 'postgres'`, `authMethod: 'password'`).
- `[start-local-db.ts:main]` — Removes any stale `postmaster.pid` lockfile before calling `pg.start()` when reusing an existing `.postgres-data` directory; only calls `pg.createDatabase('scout_app')` on initial setup (`isInitial`).

## Side Effects
- `[start-local-db.ts:main]` — Reads/creates `.postgres-data` on disk, removes orphan `postmaster.pid` if present, spawns a PostgreSQL process listening on TCP port `5432`, creates database `scout_app`, writes logs to stdout/stderr, resumes `process.stdin` to keep the process alive, and calls `process.exit(1)` on startup failure.

## Verification
- Run: `npm run typecheck && npm test`
