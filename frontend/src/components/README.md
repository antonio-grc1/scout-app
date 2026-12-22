# Components (`components`)

## Overview
Provides the unified navigation shell (`layout/`), push notification prompts (`avisos/`), universal QR scanner (`qr/`), design-system primitives (`ui/`), member dossier tabs (`detalle-miembro/`), personal progression views (`progresion/`), transfer proof workflows (`tesoreria/`), and reusable feature modals and management panels for members, dynamic medical/authorization forms (`legajos`), branch progression (`pases`), attendance, audit history, treasury accounts/ledgers, fee plans, fundraising events, SMTP/reminder settings, PDF viewing, offline status, PWA installation, and theme customization.

## Interface
- [Avisos](./avisos/README.md) — `PRIORIDAD_AVISO_CONFIG`, `DESTINATARIO_AVISO_LABELS`, `BannerActivarPush`, and `InvitacionAlertasPush` for push notification opt-in/out.
- [Detalle de Miembro](./detalle-miembro/README.md) — Modular tabs, shared family/notes blocks (`BloqueGrupoFamiliar`, `BloqueNotasMiembro`), and `TrayectoriaMiembro` timeline for `Expediente`.
- [Layout](./layout/README.md) — `AppShell`, `InsideAppShellContext`, `useInsideAppShell`, `AppShellBreadcrumb`, and `CommandPaletteModal` (`Ctrl/Cmd + K`).
- [Progresión](./progresion/README.md) — `VistaProgresionMiembro`, `VistaCartasExploracion`, `VistaProgresionRover`, `VistaExperienciasRama`, `VistaInsigniasMiembro`, `CartaExploracionModal`, `PanelCatalogoProgresion`, and `IconosCartasScout` SVG primitives.
- [QR Scanner](./qr/README.md) — `QrScannerUniversalModal` unifying legajo hash verification and event ticket QR scanning with continuous door mode and inline pending-payment collection.
- [Tesorería](./tesoreria/README.md) — `ModalInformarTransferencia` and `PanelComprobantesTesoreria` for family transfer proof submission and treasury reconciliation.
- [UI Primitives](./ui/README.md) — Reusable design-system primitives (`Badge`, `BotonExportar`, `BotonVerContrasena`, `BrandLogo`, `Button`, `ConfirmImpactDialog`, `Drawer`, `EmptyState`, `Input`, `Select`, `Textarea`, `KpiCard`, `SegmentedTabs`, `Skeleton`, `SkeletonPagina`, `SkeletonExpediente`, `ToastGlobal`).
- `[BannerOffline.tsx:BannerOffline]` — Sticky online/reconnected or offline/cached status banner using `useOfflineStore`.
- `[BannerFotoPerfil.tsx:BannerFotoPerfil]` — Inicio banner inviting anyone without a profile photo (`GET /miembros/mi-perfil` → `fotoArchivoId` null, query `['mi-perfil-foto', usuarioId]`) to add one through `ModalFotoMiembro` (`esPropio`); hidden offline and after "Ahora no" for `DIAS_POSPONER_FOTO` (14) days via `localStorage` key `scout_foto_banner_pospuesto_<usuarioId>`. Mi Espacio invalidates the query when the photo changes.
- `[BotonesEnvioRecibo.tsx:BotonesEnvioRecibo]` — WhatsApp (with multi-phone menu) and email PDF receipt delivery buttons for a given `pagoId`.
- `[BotonInstalarPwa.tsx:BotonInstalarPwa]` — PWA installation trigger (`navbar` | `card`) and iOS/Android fallback guide modal via portal.
- `[BotonLlamarMiembro.tsx:BotonLlamarMiembro]` — Call button and emergency/family phone sheet via portal.
- `[CampanaAvisos.tsx:CampanaAvisos]` — Navbar notification bell with unread badge and slide-over `Drawer` inbox embedding `BannerActivarPush`.
- `[DialogoDescartarCambios.tsx:DialogoDescartarCambios]` — Global `ConfirmImpactDialog` host connected to `useCambiosSinGuardarStore` for unsaved-changes navigation guards.
- `[DynamicFormRenderer.tsx:DynamicFormRenderer]` — Multi-step dynamic form renderer (`CampoSchema`, `EsquemaCampos`, `MembreteDocumento`, `SeccionSchema`) with conditional fields, family sync, draft saving, PDF preview hook, and validation on finalization; a failed `onSubmit` (already reported by the parent) is caught so it never becomes an unhandled rejection, and the form keeps its unsaved changes.
- `[ErrorBoundary.tsx:ErrorBoundary]` — React class error boundary logging render errors to the console with retry/reload fallback UI.
- `[MiembroCard.tsx:MiembroCard]` — Compact touch-friendly member summary card (`MiembroCardProps`, ~150px tall so about four fit on a phone screen): name + ficha status, one branch badge (secondary roles as `+N`), role · age · camada as one text line, and a single 40px action row (urgent actions with text — receive ficha, branch transfer, debt — and habitual ones as labelled icons: ficha, progresión, pase, call).
- `[ModalAltaMiembro.tsx:ModalAltaMiembro]` — New member creation form/sheet with sibling family lookup and temporary password delivery.
- `[ModalCargarPedidoEvento.tsx:ModalCargarPedidoEvento]` — Event order creation/edition modal (`PedidoAEditar`, `ModalCargarPedidoEventoProps`) preserving `'PENDIENTE'` payment state when editing and locking items if vouchers were redeemed.
- `[ModalCobrarDeuda.tsx:ModalCobrarDeuda]` — Partial/full debt collection form/drawer applying `Saldo a Favor`, surplus credit, and idempotency key (`claveIdempotenciaRef`).
- `[ModalCobroCampamento.tsx:ModalCobroCampamento]` — Camp and special charge concept creator/editor with `SelectorDestinatarios` and sibling discount options.
- `[ModalConfirmacion.tsx:ModalConfirmacion]` — Confirmation and alert modal (`ModalConfirmacionProps`).
- `[ModalCrearCuentaFinanciera.tsx:ModalCrearCuentaFinanciera]` — Financial account (`CuentaFinancieraItem`, `ModalCrearCuentaFinancieraProps`) CRUD modal.
- `[ModalCrearEventoEconomico.tsx:ModalCrearEventoEconomico]` — Economic event & item catalog (`EventoAEditar`, `ModalCrearEventoEconomicoProps`) CRUD modal.
- `[ModalCrearRubro.tsx:ModalCrearRubro]` — Accounting category (`RubroAEditarItem`, `ModalCrearRubroProps`) CRUD modal.
- `[ModalEditarFamilia.tsx:ModalEditarFamilia]` — Family group name, member unlinking, dissolution, and sibling discount editor.
- `[ModalGenerarDeudaManual.tsx:ModalGenerarDeudaManual]` — Individual manual charge generator.
- `[ModalGestionRubros.tsx:ModalGestionRubros]` — Accounting categories (`RubroContableCompleto`, `ModalGestionRubrosProps`) management modal.
- `[ModalHistorialSeccion.tsx:ModalHistorialSeccion]` — Historical unit assignments modal (`ModalHistorialSeccionProps`).
- `[ModalImportarMiembros.tsx:ModalImportarMiembros]` — Excel/CSV member importer supporting complete (46-column + guide sheet) and basic (7-column) templates, per-row branch/role/category overrides, sibling ordering, health-permission-aware payloads, and internal notes (`FilaImportada`, `ModalImportarMiembrosProps`, `construirPayloadActualizacionMiembro` re-exported from `../lib/importacionMiembros`).
- `[ModalPlanCuotaMensual.tsx:ModalPlanCuotaMensual]` — Monthly fee plan configurator (`PlanCuotaMensualData`).
- `[ModalPrepararPlanesCiclo.tsx:ModalPrepararPlanesCiclo]` — Copies last year's monthly fee plans to the given cycle with new amounts (`POST /tesoreria/planes-mensuales/preparar-ciclo`).
- `[ModalRegistrarGasto.tsx:ModalRegistrarGasto]` — Treasury expense (`GastoAEditarItem`, `ModalRegistrarGastoProps`, `RubroItem`, `CuentaItem`) creator/editor.
- `[ModalRegistrarIngreso.tsx:ModalRegistrarIngreso]` — Treasury income (`IngresoAEditarItem`, `ModalRegistrarIngresoProps`, `RubroItem`, `CuentaItem`) creator/editor.
- `[ModalTicketQR.tsx:ModalTicketQR]` — QR voucher viewer (`TicketData`, `ModalTicketQRProps`), PNG generator, clipboard copy, and fullscreen display.
- `[ModalTraspasoCuentas.tsx:ModalTraspasoCuentas]` — Account-to-account transfer modal (`CuentaFinancieraItem`, `ModalTraspasoCuentasProps`).
- `[ModalVincularHermano.tsx:ModalVincularHermano]` — Sibling family linking modal.
- `[PanelAdminRamas.tsx:PanelAdminRamas]` — Pedagogical branches (`ramas`) and units (`unidades`) manager.
- `[PanelConfiguracionCorreo.tsx:PanelConfiguracionCorreo]` — Institutional SMTP/email configuration and test-send panel (`PanelConfiguracionCorreoProps`).
- `[PanelCuadroResultados.tsx:PanelCuadroResultados]` — Annual/monthly income statement (`Cuadro de Resultados`, `PanelCuadroResultadosProps`) with print and Excel/CSV export.
- `[PanelGastosTesoreria.tsx:PanelGastosTesoreria]` — Expenses ledger (`GastoItem`, `PanelGastosTesoreriaProps`) with filter, void, and restore.
- `[PanelGestorRoles.tsx:PanelGestorRoles]` — RBAC roles and permissions editor (`PANELES_SISTEMA`) grouped by domain with anti-lockout guards.
- `[PanelHistorialCambios.tsx:PanelHistorialCambios]` — Read-only audit log viewer (`GET /auditoria`) with entity/date filters and diff details.
- `[PanelPasesPorCamada.tsx:PanelPasesPorCamada]` — Cohort-based branch progression with per-candidate destination override and batch execution.
- `[PanelRecordatorios.tsx:PanelRecordatorios]` — Automated fee/legajo reminder scheduler configuration and manual trigger panel (`GET/PUT /configuracion/recordatorios`).
- `[PanelSolicitudesPase.tsx:PanelSolicitudesPase]` — Pending inter-section branch transfer requests panel with approve/reject/cancel actions.
- `[PanelTesoreriaCajaBanco.tsx:PanelTesoreriaCajaBanco]` — Multi-account treasury ledger (`MovimientoFinancieroItem`, `LibroDiarioRespuesta`, `PanelTesoreriaCajaBancoProps`, `debeMostrarErrorOfflineLibro`), transfers, and Excel/CSV exports.
- `[PdfViewerModal.tsx:PdfViewerModal]` — PDF document canvas viewer (`pdfjs-dist`, `calcularAnchoPaginaPdf`) with lazy `IntersectionObserver` page rendering, zoom, and download controls.
- `[PestanaMiAsistencia.tsx:PestanaMiAsistencia]` — Annual cycle attendance summary and meeting log (`PestanaMiAsistenciaProps`).
- `[SelectorDestinatarios.tsx:SelectorDestinatarios]` — Target group and individual exclusion selector (`SelectorDestinatariosProps`) for fee plans and concepts.
- `[ThemeCustomizerModal.tsx:ThemeCustomizerModal]` — Theme mode selector (`light`, `dark`, `system`) and font scaling (`100%`, `110%`, `125%`) (`ThemeCustomizerModalProps`).
- `[ThemeToggle.tsx:ThemeToggle]` — Theme mode switcher (`icon` | `dropdown` | `segmented`).
- `[VisorFichaMiembro.tsx:VisorFichaMiembro]` — Read-only medical, family, and authorization summary viewer.

## Invariants
- `[PanelTesoreriaCajaBanco.tsx:PanelTesoreriaCajaBanco]` — Narrow layout (`< @xl/caja`): accounts strip and icon-only "archivadas"/"nueva cuenta" share one row, account name and balance share one row, the four account actions sit in one row (icon above text), and the exact from/to dates stay folded behind the "Fechas" chip (`mostrarFechas`); from `@xl/caja` everything is inline as before.
- `[ThemeCustomizerModal.tsx:ThemeCustomizerModal]` — Exposes strictly the audited theme modes (`light`, `dark`, `system`) and typography scaling (`100%`, `110%`, `125%`) without arbitrary hex color pickers or button glow styles.
- `[qr/QrScannerUniversalModal.tsx:procesarCodigo]` — Auto-routes between legajo hashes and event ticket tokens, while `[qr/QrScannerUniversalModal.tsx:scanInProgressRef]` enforces the camera scan lock and `[qr/QrScannerUniversalModal.tsx:subVistaCobro]` provides inline pending-payment collection without nested modals.
- `[PanelGestorRoles.tsx:solicitarEliminarRol]` — Blocks deleting system roles (`r.esSistema`), the last active global admin role for `roles.editar` or `organizacion.editar`, and roles with active assignments (`Number(r.asignacionesActivas || 0) > 0`, showing an informational modal), prompting confirmation before deleting/archiving roles with `asignacionesActivas === 0`.
- `[PanelGestorRoles.tsx:PANELES_SISTEMA]` — Must list every `.ver`/`.editar` pair of the backend `permisos-catalogo.ts`: a pair without a panel cannot be granted from the Roles screen (roles created after a backfill migration silently lack it). Single-key permissions (`auditoria.ver`) have no panel and are preserved untouched on save.
- `[PanelCuadroResultados.tsx:handleExportarExcel]` / `[PanelTesoreriaCajaBanco.tsx:prepararColumnasLibroDiario]` — Delegate Excel/CSV exports through `exportadorPlanillas.ts` (`exportarAExcel`, `exportarACSV`).
- `[PanelConfiguracionCorreo.tsx:errorCarga]` — Hides the SMTP configuration form if loading fails so saving an empty form cannot overwrite existing credentials.
- `[PanelConfiguracionCorreo.tsx:handleGuardar]` — Accepts only the ports the backend allows (25, 443, 465, 587, 2525) before saving.

## Side Effects
- Direct modal and panel components execute REST calls via `api` (`../api/client`), manage React Query caches, register backdrop/Escape/`popstate`/focus-trap/scroll-lock behavior via `useModalOverlay` (with `createPortal(..., document.body)` in `BotonInstalarPwa.tsx`, `BotonLlamarMiembro.tsx`, `PanelGestorRoles.tsx`, and `Drawer`), and trigger PDF/spreadsheet downloads.

## Verification
- Run: `npm run build && npm run lint && npm test`
