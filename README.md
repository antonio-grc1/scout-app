# Sistema de Gestión Scout — Grupo Scout Juan XXIII Blueprint

## System Overview
Monorepo full-stack para la gestión integral del **Grupo Scout Juan XXIII**, compuesto por una API REST en **NestJS 12 + Prisma ORM 6 (PostgreSQL)** bajo `backend/` y una aplicación SPA/PWA offline-first en **React 19 + TypeScript + Vite** bajo `frontend/`. Cubre autenticación por cookie HttpOnly, RBAC jerárquico por alcance (`GLOBAL`, `UNIDAD`, `PROPIO`), padrón de miembros, pases por camada, legajos dinámicos con PDFs AcroForm y validación QR, asistencia semanal, progresión personal por rama, campamentos, calendario unificado/iCal, biblioteca de recursos, avisos in-app/Web Push, recordatorios programados, auditoría y tesorería integral con eventos y comprobantes.

## Subdirectories & System Boundaries
- **backend**: [./backend/README.md](./backend/README.md) — API REST NestJS (`/api`), esquema y seeders Prisma PostgreSQL, autenticación, RBAC con alcance, auditoría, recordatorios y lógica de negocio.
- **frontend**: [./frontend/README.md](./frontend/README.md) — Aplicación React 19 / PWA offline-first, motor de capacidades UI, generación de PDFs en cliente, escáner QR universal y workspaces de dominio.

## Global Invariants
- **Autorización y fuente de verdad (`backend/` + `frontend/`)**: El frontend deriva capacidades de UI (`frontend/src/core/capabilities.ts`) desde los permisos hidratados en tiempo real por el backend (`backend/src/common/guards/scoped-rbac.guard.ts`), mientras que toda regla de acceso, alcance (`GLOBAL` > `UNIDAD` > `PROPIO`), transición de estado e integridad financiera se valida autoritativamente en el servidor.
- **Términos institucionales (`AGENTS.md`, `backend/test/terminos-prohibidos.spec.ts`)**: En código, textos, archivos y documentación se utiliza exclusivamente **Expediente** y **Cuota**; la suite `terminos-prohibidos.spec.ts` falla ante cualquier reaparición de términos retirados.
- **Cálculo de camada y ciclo operativo**: El corte de edad por camada se evalúa al 30 de junio (`backend/src/common/utils/fechas.util.ts`, `frontend/src/lib/formatters.ts`).

## Global Side Effects
- **Base de datos PostgreSQL**: Esquema administrado por migraciones de Prisma en `backend/prisma/migrations/` y mutado por la API REST y scripts seed.
- **Integraciones externas y almacenamiento cliente**: Envío de correo (SMTP/Brevo API), notificaciones Web Push (VAPID), monitoreo de errores (Sentry) y almacenamiento local del navegador (IndexedDB, Cache API y `localStorage` para caché offline y borradores).

## System Verification
- Backend: `cd backend && npm run typecheck && npm run lint && npm test`
- Frontend: `cd frontend && npm run build && npm run lint && npm test`
