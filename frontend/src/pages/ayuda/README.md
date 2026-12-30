# Ayuda (`frontend/src/pages/ayuda`)

## Overview
Capability-adaptive in-app help center (`AyudaPage.tsx`) mounted at `/ayuda`, backed by the pure guide catalog in `frontend/src/data/guiasAyuda.ts` with profiles for `familias`, `protagonistas`, `educadores`, and `cooperadora`.

## Interface
- `[AyudaPage.tsx:AyudaPage]` — Exported `React.FC` reading optional `?perfil=` from URL search params, rendering `SegmentedTabs` for visible profiles, instant accent-insensitive search across all visible profiles, "Primeros 5 minutos" quickstart cards, expandable step-by-step guides, and FAQs.
- `[../../data/guiasAyuda.ts:obtenerPerfilesVisiblesAyuda]` — Computes visible help profiles purely from `Capabilities` (always includes `familias` and `protagonistas`; gates `educadores` and `cooperadora` on real scoped permissions).
- `[../../data/guiasAyuda.ts:detectarPerfilAyudaInicial]` — Chooses the default profile from `Capabilities` without hardcoding role names.
- `[../../data/guiasAyuda.ts:filtrarGuiasAyuda]` / `[../../data/guiasAyuda.ts:obtenerFaqsVisibles]` — Filters guides and FAQs by active profile or across all visible profiles when a search query is entered.

## Invariants
- Never hardcodes role names (`'Tesorero'`, `'Educador'`, etc.); visibility and deep-links depend solely on `Capabilities`.
- Search queries never expose guides or FAQs belonging to profiles outside `obtenerPerfilesVisiblesAyuda(caps)`.
- Printable output (`Imprimir guía`) expands all currently visible guides before calling `window.print()`.

## Verification
- Run: `npm run build && npm run lint && npm test`
