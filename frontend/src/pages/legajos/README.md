# Legajos (`frontend/src/pages/legajos`)

## Overview
Medical record and official form management module covering group-wide compliance, health/diet alerts, adult collaborator tracking, and template administration (`LegajosPage.tsx`), a bidirectional visual PDF/form builder (`VisualPdfEditorDrawer.tsx`), and a multi-step completion wizard with offline IndexedDB draft persistence (`CompletarLegajoPage.tsx`).

## Interface
- `[LegajosPage.tsx:LegajosPage]` — Exported `React.FC` coordinating URL-synced tabs (`'cumplimiento' | 'salud' | 'colaboradores' | 'plantillas'`), Excel/CSV exports, QR/physical validation, PDF previews, and `VisualPdfEditorDrawer`.
- `[ModalPrepararDocumentosCiclo.tsx:ModalPrepararDocumentosCiclo]` — Copies last year's active documents to the given cycle (`POST /legajos/plantillas/preparar-ciclo`) and flags the ones that need a manual check.
- `[LegajosPage.tsx:FiltroEstadoEntrega]` / `[LegajosPage.tsx:FiltroSaludCategoria]` / `[LegajosPage.tsx:FiltroDisciplina]` / `[LegajosPage.tsx:FiltroMaterial]` / `[LegajosPage.tsx:normalizarEstadoFiltro]` — Filter union types and delivery status normalizer.
- `[VisualPdfEditorDrawer.tsx:VisualPdfEditorDrawer]` — Exported `React.FC<VisualPdfEditorDrawerProps>` supporting `'DISENO_SECCIONES'` (editable legal text + dynamic fields) and `'PDF_ACROFORM'` (external PDF upload + AcroForm auto-import) with live `pdfjsLib` canvas preview.
- `[CompletarLegajoPage.tsx:CompletarLegajoPage]` — Exported `React.FC` rendering the form wizard (`/legajos/completar` with `?usuarioId=` and `?plantillaId=`) via `DynamicFormRenderer`, offline local draft sync, and PDF preview/download.

## Invariants
- `[LegajosPage.tsx:puedeVerPlantillasTab]` / `[LegajosPage.tsx:puedeVerDatosLegajos]` — Template management requires global `plantillas.ver | plantillas.editar`; compliance/health/collaborators require `'UNIDAD'`-scoped `legajos.ver | legajos.editar`; `esHistorico` hides QR validation, form editing, and template mutations.
- `[LegajosPage.tsx:filasBaseCumplimiento]` / `[LegajosPage.tsx:kpisSalud]` — Excludes `m.activo === false` and filters by `activeUnitId`; `kpisSalud.conDietaOAlergia` deduplicates members with both diet and allergy alerts; `handleValidarFisico` prevents self-validation (`miembro?.id !== usuarioActual?.id`).
- `[VisualPdfEditorDrawer.tsx:handleSubirPdfExterno]` / `[VisualPdfEditorDrawer.tsx:handleGuardarCambios]` / `[VisualPdfEditorDrawer.tsx:handleEliminarSeccion]` — `handleSubirPdfExterno` rejects non-PDF files or files > 6 MB; `handleGuardarCambios` requires `tituloDoc.trim().length >= 2`; `handleEliminarSeccion` prevents removing the last section (`esquema.secciones.length <= 1`); `esLegajoOficial` locks mode reversion for `LEGAJO_(MENORES|ROVERS|EDUCADORES)_*` templates.
- `[CompletarLegajoPage.tsx:targetUserId]` / `[CompletarLegajoPage.tsx:valoresFormularioIniciales]` — Cross-member `?usuarioId=` requires `caps.canValidateQr`; initial values merge in precedence `protagonista < hermano < datosFijosJson < ultimaEntrega < borradorLocal`; submissions always target `obtenerCicloAnioActual()` and official PDF hash applies only when `estado !== 'BORRADOR' && !formDirty`.

## Side Effects
- `[LegajosPage.tsx:cargarCumplimiento]` / `[LegajosPage.tsx:handleValidarFisico]` / `[LegajosPage.tsx:handleToggleActivaPlantilla]` — Fetches `/miembros`, `/legajos/entregas`, `/legajos/plantillas`, and `/legajos/colaboradores-adultos`; posts QR validations (`/legajos/qr/validar/:hash`), toggles template status (`PATCH /legajos/plantillas/:id`), downloads `.xlsx`/`.csv`, and manages Blob URLs.
- `[VisualPdfEditorDrawer.tsx:VisualPdfEditorDrawer]` — Assigns `window.pdfjsWorker`, attaches a `ResizeObserver` (`contenedorPreviewRef`), renders debounced (`350` ms) `pdfjsLib` previews (`useEffect`), reads uploaded PDFs via `FileReader` (`handleSubirPdfExterno`), and `handleGuardarCambios` persists templates via `POST /legajos/plantillas` or `PATCH /legajos/plantillas/:id` and calls `onGuardado()`/`onCerrar()`.
- `[CompletarLegajoPage.tsx:handleSubmitFormulario]` — Posts `/legajos/entregas`, reads/writes/deletes IndexedDB drafts (`obtenerBorradorLegajoLocal`, `guardarBorradorLegajoLocal`, `eliminarBorradorLegajoLocal`), syncs `useCambiosSinGuardarStore` + `beforeunload`, and manages Blob PDF downloads/previews.

## Verification
- Run: `npm run build && npm run lint && npm test`
