# QR Scanner (`qr`)

## Overview
Provides the unified QR scanning modal (`QrScannerUniversalModal`) for verifying and physically receiving medical/authorization forms (`legajos`) and redeeming/collecting fundraising event vouchers (`eventos`), supporting camera scanning (`useHtml5QrScanner`), manual code/DNI entry, partial voucher pickup, continuous door mode, and an inline payment collection sub-view.

## Interface
- `[QrScannerUniversalModal.tsx:QrScannerUniversalModal]` — Exported `React.FC` connected to `useQrModalStore`, rendering a `Drawer` (`mode="sheet"`) with scope switcher (`auto` | `legajo` | `evento`), camera/manual input modes, result cards, partial item selection (`SELECCION`), and inline pending-payment registration (`subVistaCobro`).

## Invariants
- `[QrScannerUniversalModal.tsx:scanInProgressRef]` — Guards `onDecode` against concurrent scans; in single-scan mode stops the camera before processing and restarts only if no result card is shown; in `continuo` mode enforces a `2500ms` cooldown (`programarResetScan`) or `1200ms` reset after physical legajo validation.
- `[QrScannerUniversalModal.tsx:procesarCodigo]` — In `'auto'` scope, routes 6–11 digit DNIs (optionally hyphenated) and 64-char hex hashes to legajo verification and all other tokens to event voucher validation.
- `[QrScannerUniversalModal.tsx:handleValidarLegajoFisico]` — Guards against missing `resultadoLegajo?.hashVerificacion` or `!isOnline`, while the JSX render condition hides the physical validation button on self-validation (`resultadoLegajo.usuario?.id === usuarioActual?.id`), `VALIDADO_FISICAMENTE`, or `DESACTUALIZADO_REQUIERE_REIMPRESION`.
- `[QrScannerUniversalModal.tsx:subVistaCobro]` — Replaces nested modal portals with an inline payment sub-view inside the same `Drawer`; guarded by `enviandoCobroRef` against double submission and requires `!isOnline` checks before network mutations.

## Side Effects
- `[QrScannerUniversalModal.tsx:procesarLegajo]` — Calls `GET /legajos/qr/verificar/:codigo` and plays Web Audio feedback tones (`playFeedbackTone`).
- `[QrScannerUniversalModal.tsx:handleValidarLegajoFisico]` — Calls `POST /legajos/qr/validar/:hash`, notifies store listeners (`notificarValidacion()`), and triggers toast feedback.
- `[QrScannerUniversalModal.tsx:procesarEvento]` — Calls `POST /tesoreria/eventos/validar-qr`, optionally loads `GET /tesoreria/cuentas`, and calls `PATCH /tesoreria/eventos/pedidos/:id` when collecting pending door payments (`handleConfirmarCobroPuerta`).

## Verification
- Run: `npm run build && npm run lint && npm test`
