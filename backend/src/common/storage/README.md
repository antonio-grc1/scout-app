# Storage (`backend/src/common/storage`)

## Overview
Global NestJS file-attachment storage module (`StorageModule`, `StorageService`) that validates base64-encoded uploads (MIME allowlist, size limits, and binary magic-byte inspection) and persists/retrieves binary payloads in PostgreSQL (`ArchivoAdjunto` / `archivos_adjuntos`) for transfer receipts, cash expense receipts (`Gasto.comprobanteArchivo`) and library resources.

## Interface
- `[storage.module.ts:StorageModule]` — `@Global()` `@Module` providing and exporting `StorageService`
- `[storage.service.ts:MIMES_ADJUNTOS_PERMITIDOS]` — `['image/jpeg', 'image/png', 'image/webp', 'application/pdf']` (`MimeAdjuntoPermitido`)
- `[storage.service.ts:LIMITE_IMAGEN_BYTES]` (`512 * 1024`) / `[storage.service.ts:LIMITE_PDF_BYTES]` (`2 * 1024 * 1024`)
- `[storage.service.ts:GuardarArchivoBase64Input]` / `[storage.service.ts:ArchivoGuardadoResumen]`
- `[storage.service.ts:sanitizarNombreArchivo] (nombre: string) => string`
- `[storage.service.ts:validarMagicBytes] (buffer: Buffer, mimeType: MimeAdjuntoPermitido) => boolean`
- `[storage.service.ts:StorageService.guardarBase64] (input: GuardarArchivoBase64Input) => Promise<ArchivoGuardadoResumen>`
- `[storage.service.ts:StorageService.obtener] (archivoId: number) => Promise<{ id, nombreOriginal, mimeType, tamanoBytes, contenido: Buffer }>`
- `[storage.service.ts:StorageService.eliminar] (archivoId: number) => Promise<void>`
- `[descarga.util.ts:contentDispositionInline] (nombre?: string | null) => string`
- `[descarga.util.ts:enviarArchivoInline] (res: Response, archivo: ArchivoParaEnviar) => void`

## Invariants
- `[storage.service.ts:StorageService.guardarBase64]` Rejects disallowed MIME types, malformed/empty base64 payloads, buffers exceeding `maxBytesPdf ?? LIMITE_PDF_BYTES` (for PDFs) or `maxBytesImagen ?? LIMITE_IMAGEN_BYTES` (for images), and payloads failing `validarMagicBytes` with `BadRequestException`.
- `[storage.service.ts:validarMagicBytes]` Verifies file headers against JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), WebP (`RIFF....WEBP`), or PDF (`%PDF-`).
- `[storage.service.ts:sanitizarNombreArchivo]` Strips control characters, replaces filesystem-unsafe characters with `_`, truncates to 200 characters, and falls back to `'archivo'`.
- `[storage.service.ts:StorageService.obtener]` Throws `NotFoundException('Archivo no encontrado')` when `archivoId` does not exist.
- `[descarga.util.ts:contentDispositionInline]` Always yields a header Node accepts: an ASCII `filename="…"` fallback (diacritics stripped, other non-ASCII, quotes and backslashes → `_`) plus the real NFC name in `filename*=UTF-8''…` (RFC 6266/5987); empty → `archivo`.
- `[descarga.util.ts:enviarArchivoInline]` Sets `Content-Type`, `Content-Length`, that `Content-Disposition`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`, so a user-uploaded PDF/image opened directly cannot run scripts on the API origin. The app fetches files as Blob via XHR, so it is unaffected.

## Side Effects
- `[storage.service.ts:StorageService.guardarBase64]` Inserts a row with binary `Bytes` into `prisma.archivoAdjunto`.
- `[storage.service.ts:StorageService.obtener]` Queries `prisma.archivoAdjunto.findUnique`.
- `[storage.service.ts:StorageService.eliminar]` Deletes `prisma.archivoAdjunto` by `id`, swallowing errors if already absent.

## Verification
- Run: `npm run typecheck && npm test`
