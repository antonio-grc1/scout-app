# Tesorería (`tesoreria`)

## Overview
Provides the family-facing bank transfer submission drawer (`ModalInformarTransferencia`) and the treasury staff review/reconciliation panel (`PanelComprobantesTesoreria`) for inspecting uploaded image/PDF transfer proofs, imputing amounts across pending charges, approving payments with receipt generation, or rejecting with a reason.

## Interface
- `[ModalInformarTransferencia.tsx:CargoPendienteParaComprobante]` — Exported interface `{ id: number; conceptoNombre: string; saldoPendiente: number }` representing a pending charge selectable when reporting a transfer.
- Transfer data: the modal loads `obtenerDatosParaPagar()` itself (accounts to transfer to with copy buttons, and unpaid charges grouped by sibling); `cargosSugeridosParaPagar` preselects only the member's overdue charges or the next one.
- `[ModalInformarTransferencia.tsx:ModalInformarTransferencia]` — Exported `React.FC<ModalInformarTransferenciaProps>` (`abierto`, `cargosPendientes`, `onCerrar`, `onEnviado?`) drawer form for selecting charges, entering transfer amount/date/reference/notes, and attaching/compressing an image or PDF proof (`prepararArchivoAdjunto`).
- `[BotonComprobanteGasto.tsx:BotonComprobanteGasto]` — Paperclip button (`gastoId`, `archivo`, `conTexto?`) that opens the image/PDF attached to a cash expense via `abrirComprobanteGasto`; used by `PanelGastosTesoreria` and the `PanelTesoreriaCajaBanco` ledger.
- `[PanelComprobantesTesoreria.tsx:PanelComprobantesTesoreria]` — Exported `React.FC<PanelComprobantesTesoreriaProps>` (`unidadIdFiltro?`, `puedeCobrar`, `onPagoAprobado?`) panel with status filters (`PENDIENTE`, `APROBADO`, `RECHAZADO`, `TODOS`), proof preview drawer (lazy `PdfViewerModal` for PDFs or zoomable image viewer), greedy charge imputation (`distribucionImputaciones`), approve/reject controls, and PDF receipt download.

## Invariants
- `[ModalInformarTransferencia.tsx:handleSubmit]` — Requires `montoNum > 0`, non-empty `fechaTransferencia` (capped at today via `obtenerHoyLocalISO`), and an attached `archivo` before submission; revokes created `ObjectURL` previews on replace/unmount.
- `[PanelComprobantesTesoreria.tsx:distribucionImputaciones]` — Distributes `montoAprobadoNum` in integer cents greedily across checked `cargosDisponibles`, allocating any remainder as surplus credit (`excedente`).
- `[PanelComprobantesTesoreria.tsx:handleRechazar]` — Requires `motivoRechazo.trim().length >= 3`; approval/rejection controls render only when `seleccionado.estado === 'PENDIENTE' && puedeCobrar`.

## Side Effects
- `[ModalInformarTransferencia.tsx:handleSubmit]` — Calls `informarComprobante`, invalidates queries via `invalidarComprobantesQueries`, and shows toast feedback via `useToastStore`.
- `[PanelComprobantesTesoreria.tsx:PanelComprobantesTesoreria]` — Queries `listarComprobantesGestion` and `GET /tesoreria/cuentas`, fetches binary proof blobs via `obtenerBlobArchivoComprobante` (managing `URL.createObjectURL`/`revokeObjectURL`), invokes `aprobarComprobante` / `rechazarComprobante`, triggers `avisarCobroConRecibo` / `descargarReciboPago`, and downloads attachments via temporary anchor elements.

## Verification
- Run: `npm run build && npm run lint && npm test`
