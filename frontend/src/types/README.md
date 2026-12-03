# Shared Types (`frontend/src/types`)

## Overview

Provides shared TypeScript interface definitions for member role/unit assignment histories and member notes (`miembro.ts`), plus ambient module declarations for the PDF.js worker bundle (`pdfjs-worker.d.ts`).

## Interface

- `[miembro.ts:TipoUnidad]` — `type 'SECCION_RAMA' | 'JEFATURA' | 'SIN_RAMA_APOYO'`.
- `[miembro.ts:RamaDetalle]` — `interface { id: number; nombre: string; ordenProgresion?: number; edadMinima?: number; edadMaxima?: number; activa?: boolean }`.
- `[miembro.ts:UnidadDetalle]` — `interface { id: number; nombre: string; tipo: TipoUnidad | string; activa?: boolean; ramaId?: number | null; rama?: RamaDetalle | null }`.
- `[miembro.ts:RolDetalle]` — `interface { id: number; nombre: string; alcancePorDefecto?: string; tipoMiembro?: 'PROTAGONISTA' | 'EDUCADOR' | 'COLABORADOR' | string; requiereRama?: boolean; tipoUnidad?: TipoUnidad | string; esSistema?: boolean; activo?: boolean; permisos?: string[]; permisosAlcance?: Record<string, 'PROPIO' | 'UNIDAD' | 'GLOBAL'> }`.
- `[miembro.ts:AsignacionHistorial]` — `interface { id: number; unidadId: number; rolId: number; cicloAnio: number; fechaInicio: string; fechaFin?: string | null; activo: boolean; unidad: UnidadDetalle; rol: RolDetalle }`.
- `[miembro.ts:NotaMiembroItem]` — `interface { id: number; usuarioId: number; autorId: number | null; contenido: string; createdAt: string; updatedAt: string; autor: { id: number; nombre: string; apellido: string } | null }`.
- `[pdfjs-worker.d.ts:'pdfjs-dist/build/pdf.worker.min.mjs']` — Ambient module declaration exporting `content: any`.

## Invariants

- None

## Side Effects

- None

## Verification

- Run: `npm run build && npm run lint && npm test`
