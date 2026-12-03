# Progresión (`frontend/src/pages/progresion`)

## Overview
Personal progression tracking and catalog management page (`ProgresionPage.tsx`) allowing educators to filter section members by advancement status, inspect individual progression (`VistaProgresionMiembro`), and manage progression catalogs (`PanelCatalogoProgresion`).

## Interface
- `[ProgresionPage.tsx:ProgresionPage]` — Exported `React.FC` reading URL params `tab`, `miembro`, `q`, `unidad`, and `filtro`, executing React Query `['progresion-panel', unidadQueryId ?? 'ALL']` via `obtenerPanelProgresion(unidadQueryId)`.
- `[ProgresionPage.tsx:TabPaginaProgresion]` — `'seguimiento' | 'catalogo'`.
- `[ProgresionPage.tsx:FiltroLista]` / `[ProgresionPage.tsx:FILTROS_PROGRESION_VALIDOS]` — `'todos' | 'pendientes' | 'sin_avance'`.
- `[ProgresionPage.tsx:etiquetaEtapaRover]` / `[ProgresionPage.tsx:esRamaTipo]` / `[ProgresionPage.tsx:colorDeRama]` — Branch and Rover-stage label/color helpers (`PASOS_PROGRESION_ROVER`, `RAMA_COLORS`).

## Invariants
- `[ProgresionPage.tsx:miembroSeleccionadoId]` / `[ProgresionPage.tsx:unidadFiltroLocal]` / `[ProgresionPage.tsx:filtroLista]` — `miembro` parses as positive integer or `null`; `unidad` resolves via `parsearEnteroPositivoParam` or `'ALL'`; `filtro` validates against `FILTROS_PROGRESION_VALIDOS` defaulting to `'todos'`.
- `[ProgresionPage.tsx:unidadQueryId]` — Global numeric `activeUnitId` overrides `unidadFiltroLocal`; local section filter pills appear only when `activeUnitId === 'ALL' && unidades.length > 1`.
- `[ProgresionPage.tsx:puedeEditarCatalogo]` / `[ProgresionPage.tsx:tabActiva]` — `'catalogo'` tab is active only when `tabParam === 'catalogo' && (caps.canEditProgresion || data?.puedeEditarCatalogo)`.
- `[ProgresionPage.tsx:miembrosFiltrados]` — Counts `'sin_avance'` only when `hitosLogrados === 0 && cartasElegidas === 0 && desafiosCumplidos === 0 && metasRoverTotal === 0 && insigniasTotal === 0`; progress bar clamps to `Math.min(100, m.porcentajeHitos)%`.
- `[ProgresionPage.tsx:esRamaTipo]` — Matches `'lobat'` or `'manada'` for Lobatos, and `'scout'`, `'caminant'`, `'rover'` case-insensitively.

## Side Effects
- `[ProgresionPage.tsx:ProgresionPage]` — Invalidates `['progresion-panel']` when returning from a selected member view (`prevMiembroRef.current !== null && prevMiembroRef.current !== miembroSeleccionadoId`).
- `[ProgresionPage.tsx:ProgresionPage]` — Queries `obtenerPanelProgresion(unidadQueryId)`, mutates URL search params (`tab`, `miembro`, `q`, `unidad`, `filtro`), and renders `<Link>` to `/miembros/${miembroSeleccionadoId}?tab=progresion`.

## Verification
- Run: `npm run build && npm run lint && npm test`
