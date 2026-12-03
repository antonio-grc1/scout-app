# Filters (`backend/src/common/filters`)

## Overview
Provides a NestJS exception filter (`PrismaExceptionFilter`) that intercepts Prisma known-request and validation errors, maps known error codes to standardized HTTP status codes and JSON error responses without leaking internal metadata, and reports unexpected errors to Sentry.

## Interface
- `[prisma-exception.filter.ts:PrismaExceptionFilter]`
- `[prisma-exception.filter.ts:PrismaExceptionFilter.catch]`

## Invariants
- `[prisma-exception.filter.ts:PrismaExceptionFilter]` Catches `Prisma.PrismaClientKnownRequestError` and `Prisma.PrismaClientValidationError` via `@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)`.
- `[prisma-exception.filter.ts:PrismaExceptionFilter.catch]` Maps `PrismaClientValidationError` to `HttpStatus.BAD_REQUEST` (400, `code: 'VALIDATION_ERROR'`); maps known request error codes `P2002` -> `HttpStatus.CONFLICT` (409), `P2003` -> `HttpStatus.BAD_REQUEST` (400), `P2024` -> `HttpStatus.SERVICE_UNAVAILABLE` (503), `P2025` -> `HttpStatus.NOT_FOUND` (404), `P2028` -> `HttpStatus.SERVICE_UNAVAILABLE` (503), `P2034` -> `HttpStatus.CONFLICT` (409), and all other codes to `HttpStatus.INTERNAL_SERVER_ERROR` (500).

## Side Effects
- `[prisma-exception.filter.ts:PrismaExceptionFilter.catch]` Calls `reportarError(e)` (`../monitoreo/sentry.js`) on `PrismaClientValidationError` and unmapped `PrismaClientKnownRequestError` codes.
- `[prisma-exception.filter.ts:PrismaExceptionFilter.catch]` Mutates the Express HTTP response by setting the HTTP status and sending a JSON payload (`{ statusCode, message, code }`) via `res.status(status).json(...)`.

## Verification
- Run: `npm run typecheck && npm test`
