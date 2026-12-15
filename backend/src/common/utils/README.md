# Utils (`backend/src/common/utils`)

## Overview
Pure utility modules providing Argentina (GMT-3) / UTC calendar date and scout cohort (`camada` with June 30 cutoff) helpers (`fechas.util.ts`), CSPRNG temporary password generation (`password.util.ts`), the single list of health keys in `datosFijosJson` (`datos-salud.util.ts`), Zod schema validation, prototype-pollution sanitization, and sibling-copyable field filtering for form templates (`plantillas.util.ts`), and HMAC-SHA256 signed QR token generation and timing-safe verification (`qr-token.util.ts`).

## Interface
- `[ciclo.util.ts:reemplazarAnio] (texto, desde, hacia): string` / `[ciclo.util.ts:mencionaAnio] (texto, anio): boolean` / `[ciclo.util.ts:cicloOrigenDePreparacion] (cicloDestino): number` — year text helpers and the guard that only allows preparing the current or next cycle.
- `[fechas.util.ts:fechaIsoArgentinaHoy] (ahora?: Date): string`
- `[fechas.util.ts:validarFechaCalendarioIso] (fechaStr: string): { anio: number; mes: number; dia: number }`
- `[fechas.util.ts:finDelDiaArgentina] (fechaIso: string): Date`
- `[fechas.util.ts:hoyUtc] (): Date`
- `[fechas.util.ts:mesInicioCuotas] (fechaIngreso: Date | null | undefined, cicloAnio: number): number | null`
- `[fechas.util.ts:calcularEdad] (fechaNacimiento: Date, referencia?: Date): number`
- `[fechas.util.ts:anioActual] (): number`
- `[fechas.util.ts:fechaCorteCicloEscolar] (anio?: number): Date`
- `[fechas.util.ts:calcularAnioCamada] (fechaNacimiento: Date): number`
- `[fechas.util.ts:parsearFechaOperacion] (fechaStr?: string | null): Date`
- `[password.util.ts:generarClaveTemporal] (longitud?: number): string`
- `[datos-salud.util.ts:CLAVES_SALUD_DATOS_FIJOS]` — `ReadonlySet<string>` of clinical keys copied from the legajo to `datosFijosJson`.
- `[datos-salud.util.ts:quitarDatosSalud] <T>(datos: T): T` — Copy without the health keys (non-objects returned as is).
- `[datos-salud.util.ts:cambiaDatosSalud] (entrante: unknown, actual: unknown): boolean` — True if `entrante` changes any health key.
- `[plantillas.util.ts:OpcionCampoSchema]` / `[plantillas.util.ts:CampoFormularioSchema]` / `[plantillas.util.ts:SeccionFormularioSchema]`
- `[plantillas.util.ts:DestinatarioPlantillaSchema]` / `[plantillas.util.ts:DestinatarioPlantilla]`
- `[plantillas.util.ts:MembreteDocumentoSchema]` / `[plantillas.util.ts:MembreteDocumento]`
- `[plantillas.util.ts:EsquemaCamposSchema]` / `[plantillas.util.ts:EsquemaCampos]`
- `[plantillas.util.ts:validarDestinatarioPlantilla] (plantilla, ctx): string | null`
- `[plantillas.util.ts:extraerClavesPersistiblesEsquema] (esquemaRaw: unknown, basePermitidas: Set<string>): Set<string>`
- `[plantillas.util.ts:clavesCopiablesEntreHermanos] (esquemas: unknown[]): Set<string>`
- `[plantillas.util.ts:CLAVES_FAMILIARES_CONTACTO_COMPARTIBLES]` / `[plantillas.util.ts:CLAVES_FAMILIARES_ESTANDAR]`
- `[plantillas.util.ts:sanitizarValorJson]` / `[plantillas.util.ts:sanitizarJsonPlano]` / `[plantillas.util.ts:queryBooleanOptionalSchema]` / `[plantillas.util.ts:filtrarClaves]`
- `[qr-token.util.ts:QrTokenContext]` / `[qr-token.util.ts:QrTokenVerificationResult]`
- `[qr-token.util.ts:generateTokenQR] (context?: { eventoId: number; pedidoId: number }): string`
- `[qr-token.util.ts:verifyTokenQR] (token: string, expectedContext?: QrTokenContext): QrTokenVerificationResult`

## Invariants
- `[fechas.util.ts:validarFechaCalendarioIso]` & `[fechas.util.ts:parsearFechaOperacion]` Validate real calendar dates (no rollover) and throw `BadRequestException` on malformed or nonexistent dates; empty/null input in `parsearFechaOperacion` returns `new Date()`, `YYYY-MM-DD` matching today in `America/Argentina/Buenos_Aires` returns `new Date()`, other `YYYY-MM-DD` dates return `T15:00:00.000Z` (12:00 GMT-3), and zoneless `YYYY-MM-DDTHH:mm(:ss)?` strings append `-03:00`.
- `[fechas.util.ts:hoyUtc]` Returns current `America/Argentina/Buenos_Aires` calendar date normalized to `00:00:00.000` UTC.
- `[fechas.util.ts:calcularAnioCamada]` Birth dates in UTC months Jan–Jun (`mesNac < 6`) belong to cohort year `anioNac`; Jul–Dec belong to `anioNac + 1`.
- `[password.util.ts:generarClaveTemporal]` Enforces minimum length `8` using `crypto.randomInt` over `ALFABETO_CLAVE_TEMPORAL` (excluding ambiguous `0/O/1/l/I`).
- `[plantillas.util.ts:sanitizarValorJson]` & `[plantillas.util.ts:filtrarClaves]` Strip prototype-pollution keys (`__proto__`, `constructor`, `prototype`) and cap recursion depth at `10`.
- `[plantillas.util.ts:validarDestinatarioPlantilla]` Enforces `destinatario` (`MENORES` < 18, `MAYORES`/`EDUCADORES` >= 18), `tipoMiembro`, and `edadMinima`/`edadMaxima` constraints.
- `[qr-token.util.ts:getQrHmacSecret]` Requires `process.env.QR_HMAC_SECRET` (length >= 32), falling back to an ephemeral per-process secret only when `VITEST === 'true'` or `NODE_ENV === 'test'`.
- `[qr-token.util.ts:generateTokenQR]` & `[qr-token.util.ts:verifyTokenQR]` Produce/verify `<uuid>[:<eventoId>:<pedidoId>].<64-char-hex-hmac-sha256>` using `crypto.timingSafeEqual` and optional `expectedContext` matching.

## Side Effects
- `[fechas.util.ts:fechaIsoArgentinaHoy]` Reads system clock via `new Date()` when `ahora` is omitted.
- `[password.util.ts:generarClaveTemporal]` Consumes cryptographic randomness via `crypto.randomInt`.
- `[qr-token.util.ts:generateTokenQR]` & `[qr-token.util.ts:verifyTokenQR]` Read `process.env.QR_HMAC_SECRET`, `process.env.VITEST`, and `process.env.NODE_ENV`; `generateTokenQR` invokes `crypto.randomUUID()`, and `getQrHmacSecret` lazily caches `ephemeralTestSecret` via `crypto.randomBytes(32)` in test environments.

## Verification
- Run: `npm run typecheck && npm test`
