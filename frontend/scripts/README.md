# Frontend Scripts (`frontend/scripts`)

## Overview

Node.js CLI scripts for build-time or manual asset preparation under `frontend/`. Currently provides `generar-acroform-legajos-2026.mjs`, which uses `pdf-lib` to inject interactive AcroForm text fields and checkboxes onto the official 2026 source PDF templates under `frontend/public/pdf-templates/`.

## Interface

- `[generar-acroform-legajos-2026.mjs:agregarCamposTexto]` — Helper `(form, page, fontBold, specs)` creating AcroForm text fields (`PDFTextField`) with optional multiline, centering, and white background styling.
- `[generar-acroform-legajos-2026.mjs:agregarCheckboxes]` — Helper `(form, page, specs)` creating AcroForm checkboxes (`PDFCheckBox`).
- `[generar-acroform-legajos-2026.mjs:construirPdfDesdeEspecificacion]` — Async builder loading a source PDF, copying `pageIndices`, populating form widgets via `poblarPaginas`, updating field appearances, saving bytes, and verifying output field count.
- `[generar-acroform-legajos-2026.mjs:main]` — CLI entrypoint generating three AcroForm PDFs (`planilla_salud_01_25_acroform.pdf`, `legajo_menores_2026_acroform.pdf`, `legajo_mayores_2026_acroform.pdf`).

## Invariants

- `[generar-acroform-legajos-2026.mjs:SOURCE_MENORES]` — Requires `frontend/public/pdf-templates/legajo_ingreso_menores_2026_original.pdf` to exist on disk; throws an error if missing.
- `[generar-acroform-legajos-2026.mjs:SOURCE_MAYORES]` — Requires at least one file matching `/mayores.*2026\.pdf$/i` in `frontend/public/pdf-templates/`; throws an error if missing.
- `[generar-acroform-legajos-2026.mjs:construirPdfDesdeEspecificacion]` — Throws if `srcDoc.getPageCount() <= Math.max(...pageIndices)`.
- `[generar-acroform-legajos-2026.mjs:main]` — Generates 1 page (`[1]`) for `planilla_salud_01_25_acroform.pdf`, 7 pages (`[0..6]`) for `legajo_menores_2026_acroform.pdf`, and 4 pages (`[0, 1, 3, 4]`, excluding page index 2) for `legajo_mayores_2026_acroform.pdf`.

## Side Effects

- `[generar-acroform-legajos-2026.mjs:SOURCE_MAYORES]` — Reads `frontend/public/pdf-templates/` directory entries via `fs.readdirSync`.
- `[generar-acroform-legajos-2026.mjs:construirPdfDesdeEspecificacion]` — Reads source PDF files via `fs.readFileSync`, writes generated PDF files to `frontend/public/pdf-templates/` via `fs.writeFileSync`, and logs summary output to `stdout`.
- `[generar-acroform-legajos-2026.mjs:main]` — On unhandled rejection, logs to `stderr` and sets `process.exitCode = 1`.

## Verification

- Run: `npm run build && npm run lint && npm test`
