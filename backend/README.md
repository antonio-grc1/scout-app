# Backend — Sistema de Gestión Scout (Grupo Scout Juan XXIII)

## System Overview
API REST institucional desarrollada con **NestJS 12**, **Prisma ORM 6 (PostgreSQL)**, **Zod** y **Vitest**. Expone los servicios de autenticación por cookie HttpOnly, RBAC jerárquico por alcance (`GLOBAL`, `UNIDAD`, `PROPIO`), legajos dinámicos con validación QR, padrón de miembros, pases, asistencia, progresión personal, avisos in-app/Web Push, biblioteca, calendario unificado/iCal, campamentos, recordatorios programados, auditoría y tesorería integral.

## Requisitos previos

- Node.js 22+
- PostgreSQL 15+ (o usar PostgreSQL embebido local incluido con `npm run db:local`)

## Configuración rápida (entorno local)

```bash
cd backend
npm install
cp .env.example .env
```

Completar en `.env` los secretos obligatorios:
- `DATABASE_URL`: cadena de conexión PostgreSQL
- `JWT_SECRET`: mínimo 32 caracteres
- `QR_HMAC_SECRET`: mínimo 32 caracteres
- `CORS_ORIGIN`: orígenes permitidos separados por coma (ej. `http://localhost:5173`)
- Opcionales de correo/URL/cron/push/monitoreo: `APP_URL`, `ENCRYPTION_KEY`, `CRON_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SENTRY_DSN`

Luego inicializar base de datos y datos semilla:

```bash
# Opcional si no tenés Postgres instalado localmente:
npm run db:local

# En otra terminal, aplicar migraciones y seed:
npx prisma migrate deploy
npm run prisma:seed
```

## Ejecución

```bash
# Desarrollo (watch)
npm run start:dev

# Compilar
npm run build

# Producción / Render (aplica migraciones, sincroniza plantillas y progresión base, e inicia)
npm run start:prod
npm run start:render
```

## Subdirectories & System Boundaries
- **prisma**: [./prisma/README.md](./prisma/README.md) — Esquema relacional PostgreSQL (`schema.prisma`, 25 enums y 47 modelos) y seeders idempotentes de organización, permisos, plantillas 2026, progresión base y datos demo.
- **scripts**: [./scripts/README.md](./scripts/README.md) — Script `start-local-db.ts` para iniciar un PostgreSQL embebido persistente en el puerto 5432 durante el desarrollo local.
- **src**: [./src/README.md](./src/README.md) — Código fuente NestJS (módulos de dominio, guards RBAC, filtros globales, utilidades y servicios).

## Global Invariants
- `[src/config/env.ts:EnvSchema]`: Valida variables críticas (`DATABASE_URL`, `JWT_SECRET`, `QR_HMAC_SECRET`) al iniciar el proceso antes de levantar NestJS.
- `[package.json:scripts.start:render]`: En despliegue (`start:render`), ejecuta `prisma migrate deploy`, `seed-plantillas.ts` y `seed-progresion.ts` antes de iniciar `node dist/main.js`.
- `[test/terminos-prohibidos.spec.ts]`: Garantiza que no reaparezcan términos retirados en el código ni en la documentación (`Expediente` sin sufijos numéricos, `Cuota` sin sufijos legacy).

## Global Side Effects
- Mutates PostgreSQL schema and rows via Prisma migrations, seeders, and NestJS services.
- Sends outbound SMTP/Brevo emails, Web Push notifications, and optional Sentry error events.

## System Verification
- Run: `npm run typecheck && npm run lint && npm test` (y `npm run test:e2e` / `npm run test:integration` según corresponda)
