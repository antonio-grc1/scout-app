# Frontend — Sistema de Gestión Scout (Grupo Scout Juan XXIII)

## System Overview
Aplicación web SPA y Progressive Web App (PWA) desarrollada con **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS v4**, **TanStack React Query** y **Zustand**. Incluye soporte offline con IndexedDB y Cache API (Modo Campamento), lectura/estampado de PDFs AcroForm en cliente (`pdf-lib` + `pdfjs-dist`), escáner QR universal, notificaciones Web Push y configuración de lint con `oxlint`.

## Requisitos previos y desarrollo local

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

## Subdirectories & System Boundaries
- **scripts**: [./scripts/README.md](./scripts/README.md) — Script Node.js `generar-acroform-legajos-2026.mjs` para generar los moldes PDF AcroForm oficiales en `public/pdf-templates/`.
- **src**: [./src/README.md](./src/README.md) — Código fuente de la aplicación React (router, capacidades RBAC, páginas, componentes, servicios, stores y modo offline).

## Configuración de Oxlint

El proyecto utiliza `oxlint` (ver `.oxlintrc.json`) con reglas de React, TypeScript y Oxc:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

## Global Invariants
- `[package.json:scripts.build]`: La compilación de producción ejecuta `tsc -b && vite build`, garantizando tipado estricto antes de empaquetar los assets y el Service Worker PWA.
- `[src/core/capabilities.ts]` & `[src/api/client.ts]`: La sesión utiliza cookies HttpOnly (`withCredentials: true`) y deriva capacidades en UI exclusivamente desde permisos y alcances entregados por el backend.

## Global Side Effects
- Emite artefactos estáticos y Service Worker PWA en `dist/` mediante `vite build` y `vite-plugin-pwa`.
- Lee y escribe en IndexedDB, Cache API y `localStorage` del navegador para caché offline y preferencias de UI.

## System Verification
- Run: `npm run build && npm run lint && npm test`
