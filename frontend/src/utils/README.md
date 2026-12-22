# Shared Utilities (`frontend/src/utils`)

## Overview

Provides client-side file and export utilities: RFC 5545 `.ics` calendar generation and Google Calendar URL building (`exportadorIcs.ts`), tabular CSV/Excel export with DDE formula sanitization (`exportadorPlanillas.ts`), and client-side validation/compression for image and PDF attachments (`prepararArchivoAdjunto.ts`).

## Interface

- `[exportadorIcs.ts:EventoIcs]` — `interface { uid: string; titulo: string; descripcion?: string | null; lugar?: string | null; fechaInicio: string; fechaFin?: string | null; todoElDia?: boolean }`.
- `[exportadorIcs.ts:construirContenidoIcs]` — `(eventos: readonly EventoIcs[], nombreCalendario?: string, ahora?: Date) => string` serializes an RFC 5545 `VCALENDAR` payload with CRLF endings and 75-char line folding.
- `[exportadorIcs.ts:descargarCalendarioIcs]` — `(eventos: readonly EventoIcs[], nombreArchivo: string) => void` triggers download of a `.ics` file.
- `[exportadorIcs.ts:construirUrlGoogleCalendar]` — `(evento: EventoIcs) => string` builds a `https://calendar.google.com/calendar/render?action=TEMPLATE...` URL.
- `[exportadorPlanillas.ts:ColumnaExportacion]` — Generic interface `{ header: string; clave?: keyof T | string; ancho?: number; formatear?: (fila: T) => string | number }`.
- `[exportadorPlanillas.ts:FilaResumen]` — Interface `{ etiqueta: string; valor: string | number }`.
- `[exportadorPlanillas.ts:HojaExtraExportacion]` — Interface `{ nombreHoja: string; columnas: ColumnaExportacion<Record<string, unknown>>[]; filas: Record<string, unknown>[] }`.
- `[exportadorPlanillas.ts:OpcionesExportacion]` — Generic interface `{ nombreArchivo: string; nombreHoja?: string; columnas: ColumnaExportacion<T>[]; filas: T[]; resumenSuperior?: FilaResumen[]; resumenInferior?: FilaResumen[]; hojasExtra?: HojaExtraExportacion[] }`.
- `[exportadorPlanillas.ts:sanitizarCeldaPlanilla]` — `(valor: unknown) => string | number` prefixes with `'` strings starting with tab/CR/LF or with `= + - @ |` (also fullwidth), even after leading whitespace.
- `[exportadorPlanillas.ts:exportarACSV]` — `<T>(opciones: OpcionesExportacion<T>) => void` exports semicolon-delimited UTF-8 with BOM `.csv`.
- `[exportadorPlanillas.ts:exportarAExcel]` — `<T>(opciones: OpcionesExportacion<T>) => Promise<void>` dynamically imports `xlsx` and writes `.xlsx`.
- `[prepararArchivoAdjunto.ts:MimeAdjunto]` — `type 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'`.
- `[prepararArchivoAdjunto.ts:ArchivoAdjuntoPreparado]` — `interface { nombreOriginal: string; mimeType: MimeAdjunto; tamanoBytes: number; contenidoBase64: string; fueComprimida: boolean }`.
- `[prepararArchivoAdjunto.ts:MAX_BYTES_IMAGEN_OBJETIVO]` — `400 * 1024` (400 KB).
- `[prepararArchivoAdjunto.ts:MAX_BYTES_IMAGEN_DURO]` — `512 * 1024` (512 KB).
- `[prepararArchivoAdjunto.ts:MAX_BYTES_PDF]` — `2 * 1024 * 1024` (2 MB).
- `[prepararArchivoAdjunto.ts:formatearTamanoArchivo]` — `(bytes: number) => string`.
- `[prepararArchivoAdjunto.ts:prepararArchivoAdjunto]` — `(file: File) => Promise<ArchivoAdjuntoPreparado>` validates MIME/size, compresses images > 400 KB onto `<canvas>`, and encodes Base64.

## Invariants

- `[exportadorIcs.ts:construirContenidoIcs]` — All-day events emit `DTSTART;VALUE=DATE` and exclusive `DTEND;VALUE=DATE` (`fechaFin + 1 day`); timed events default missing/invalid end times to `inicio + 1h` in UTC; lines > 75 chars are folded per RFC 5545 §3.1; timezone metadata is `America/Argentina/Buenos_Aires`.
- `[exportadorIcs.ts:construirUrlGoogleCalendar]` — Truncates `details` to 1500 chars and sets `ctz=America/Argentina/Buenos_Aires`.
- `[exportadorPlanillas.ts:sanitizarCeldaPlanilla]` — Neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `|`, fullwidth variants, after optional leading whitespace, or a leading `\t`/`\r`/`\n`) with a leading `'` while preserving native `number` values for `.xlsx`.
- `[exportadorPlanillas.ts:escaparValorCSV]` — Finite numbers format decimal points as `,` for `es-AR` Excel compatibility; `null`/`undefined` serialize to `''`; outputs UTF-8 BOM `\uFEFF` and `\r\n` line endings.
- `[exportadorPlanillas.ts:exportarAExcel]` — Worksheet name defaults to `'Datos'` truncated to 31 chars; column width defaults to `Math.max(col.header.length + 4, 12)`.
- `[prepararArchivoAdjunto.ts:prepararArchivoAdjunto]` — Rejects empty files, unsupported MIME types, PDFs > 2 MB, and compressed images > 512 KB; compresses images > 400 KB iteratively across max dimensions `1600/1400/1200/960` preferring `image/webp` with `image/jpeg` fallback.

## Side Effects

- `[exportadorIcs.ts:dispararDescargaIcs]` & `[exportadorPlanillas.ts:descargarBlob]` — Allocate Blob URLs via `URL.createObjectURL`, append/click/remove a temporary `<a>` in `document.body`, and revoke the URL after 30,000 ms via `setTimeout`.
- `[exportadorPlanillas.ts:exportarAExcel]` — Dynamically imports `'xlsx'` and triggers download via `XLSX.writeFile`.
- `[prepararArchivoAdjunto.ts:prepararArchivoAdjunto]` — Reads files via `FileReader`, creates/revokes temporary Object URLs on `Image` elements, and allocates offscreen `<canvas>` elements for image resizing/re-encoding.

## Verification

- Run: `npm run build && npm run lint && npm test`
