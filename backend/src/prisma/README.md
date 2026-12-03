# Prisma (`backend/src/prisma`)

## Overview
Provides a global NestJS `PrismaModule` and `PrismaService` wrapper around `PrismaClient` that manages PostgreSQL database connection lifecycle hooks on application startup and shutdown.

## Interface
- `[prisma.module.ts:PrismaModule]` — `@Global()` `@Module` providing and exporting `PrismaService`
- `[prisma.service.ts:PrismaService]` — `@Injectable()` class extending `PrismaClient`, implementing `OnModuleInit` and `OnModuleDestroy`
- `[prisma.service.ts:PrismaService.onModuleInit]` — `(): Promise<void>`
- `[prisma.service.ts:PrismaService.onModuleDestroy]` — `(): Promise<void>`

## Invariants
- None

## Side Effects
- `[prisma.service.ts:PrismaService.onModuleInit]` — Establishes the database connection via `this.$connect()` and logs connection status via NestJS `Logger`.
- `[prisma.service.ts:PrismaService.onModuleDestroy]` — Closes the database connection via `this.$disconnect()`.

## Verification
- Run: `npm run typecheck && npm test`
