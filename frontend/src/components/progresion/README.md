# Progresión (`progresion`)

## Overview
Provides all UI views, modals, SVG insignia/check primitives, and catalog administration panels for personal scout progression across branches: Lobatos (`Rastros`), Scout (`Cartas de Exploración`), Caminantes (`Fichas` / Diario de Marcha + `Proyectos y Raids`), Rovers (`Plan Personal Rover` + `Proyectos y Descubiertas`), branch stages/milestones (`etapas` / `hitos`), and badges/specialties (`Insignias` and `Marco Mundo Mejor`).

## Interface
- `[CartaExploracionModal.tsx:DesafioMazoItem]` — Exported interface `{ codigo, tipo: TipoDesafioCarta | 'sugerida', texto }`.
- `[CartaExploracionModal.tsx:ItemMazoProgresion]` — Exported interface defining a card/rastro/ficha item (`numero`, `area`, `competencia`, `desafios`, `preguntasOrientadoras?`, `textoReflexivo?`).
- `[CartaExploracionModal.tsx:CartaExploracionModalProps]` — Exported props interface for `CartaExploracionModal`.
- `[CartaExploracionModal.tsx:CartaExploracionModal]` — Exported `React.FC<CartaExploracionModalProps>` two-sided (`frente` / `dorso`) modal displaying challenges, educator validations, personal proposed actions (`accionesPropias`), and reflection notes.
- `[IconosCartasScout.tsx:IconoAreaCarta]` — Exported `React.FC<IconoAreaProps>` vector icon per growth area (`salud-bienestar`, `paz-desarrollo`, `ambiente`, `habilidades-vida`).
- `[IconosCartasScout.tsx:EmblemaBrujulaArea]` — Exported `React.FC` compass medallion for Scout cards.
- `[IconosCartasScout.tsx:EmblemaHuellaArea]` — Exported `React.FC` wolf-paw medallion for Lobatos Rastros.
- `[IconosCartasScout.tsx:EmblemaElementosArea]` — Exported `React.FC` 4-elements diamond medallion for Caminantes Fichas.
- `[IconosCartasScout.tsx:FormaCheckDesafio]` — Exported `React.FC<FormaCheckDesafioProps>` geometric checkbox (squircle for `requerido`/`sugerida`, circle for `opcional`, triangle for `especialidad_rol`).
- `[IconosCartasScout.tsx:SenderoPunteadoSvg]` — Exported `React.FC` dashed trail divider SVG.
- `[IconosCartasScout.tsx:TramaTopograficaFondo]` — Exported `React.FC` subtle topographic contour SVG background.
- `[PanelCatalogoProgresion.tsx:PanelCatalogoProgresion]` — Exported `React.FC` admin/educator panel to create, reorder, edit, and delete progression stages (`etapas`) and milestones (`hitos`) per branch.
- `[VistaCartasExploracion.tsx:VistaCartasExploracionProps]` — Exported props interface (`usuarioId`, `mazo?: MazoCartas`, `esHistorico?: boolean`).
- `[VistaCartasExploracion.tsx:VistaCartasExploracion]` — Exported `React.FC<VistaCartasExploracionProps>` interactive deck view supporting `LOBATOS`, `SCOUT`, and `CAMINANTES` decks with filtering, search, progress metrics, and `CartaExploracionModal`.
- `[VistaExperienciasRama.tsx:VistaExperienciasRamaProps]` — Exported props interface (`usuarioId`, `ramaCodigo: RamaExperienciaCodigo`, `esHistorico?: boolean`).
- `[VistaExperienciasRama.tsx:VistaExperienciasRama]` — Exported `React.FC<VistaExperienciasRamaProps>` tracking projects across the 5 priority action fields (`CAMPOS_ACCION_CAMINANTES` / `CAMPOS_ACCION_ROVERS`), rallies, raids, discoveries, and mentoring (`TUTORIA`).
- `[VistaInsigniasMiembro.tsx:VistaInsigniasMiembroProps]` — Exported props interface (`usuarioId`, `ramaActivaId?`, `ramaActivaNombre?`, `modoSoloLectura?`, `esHistorico?`).
- `[VistaInsigniasMiembro.tsx:VistaInsigniasMiembro]` — Exported `React.FC<VistaInsigniasMiembroProps>` branch-grouped badge guide and delivery/specialty tracker including `Marco Mundo Mejor`.
- `[VistaProgresionMiembro.tsx:VistaProgresionMiembroProps]` — Exported props interface (`usuarioId`, `modoSoloLectura?`, `esHistorico?`).
- `[VistaProgresionMiembro.tsx:VistaProgresionMiembro]` — Exported `React.FC<VistaProgresionMiembroProps>` main orchestrator detecting the active branch (`detectarTipoRama`), lazy-loading branch subviews, and managing stage/milestone (`etapas`/`hitos`) progression.
- `[VistaProgresionRover.tsx:VistaProgresionRoverProps]` — Exported props interface (`usuarioId`, `esHistorico?: boolean`).
- `[VistaProgresionRover.tsx:VistaProgresionRover]` — Exported `React.FC<VistaProgresionRoverProps>` managing the 6-step Rover journey (`PASOS_PROGRESION_ROVER`), personal vision/dates, and 6-route goals (`RUTAS_ROVER`) with 36 terminal competencies.

## Invariants
- `[VistaProgresionMiembro.tsx:puedeEditarEfectivo]` — Disables all mutations when `modoSoloLectura` or `esHistorico` is `true`, or when `!ramaActiva.esActual` for child deck/experience/Rover views.
- `[CartaExploracionModal.tsx:bloqueadoParaProtagonista]` / `[VistaExperienciasRama.tsx:VistaExperienciasRama]` / `[VistaProgresionRover.tsx:VistaProgresionRover]` — Prevent non-validators (`!puedeValidar`) from toggling off validated challenges/personal actions (`CartaExploracionModal.tsx:bloqueadoParaProtagonista`) or deleting already-validated branch experiences (`exp.validadoPor` in `VistaExperienciasRama.tsx`) and Rover goals (`meta.validadoPor` in `VistaProgresionRover.tsx`).
- `[PanelCatalogoProgresion.tsx:puedeEditarRama]` — Enforces read-only mode on branches where `rama.puedeEditar` is `false` and requires confirmation via `useConfirmar` before deleting stages or milestones.
- `[VistaCartasExploracion.tsx]` / `[VistaExperienciasRama.tsx]` / `[VistaInsigniasMiembro.tsx]` / `[VistaProgresionMiembro.tsx]` / `[VistaProgresionRover.tsx]` — Block mutating actions when `!isOnline` via `useOfflineStore`.
- `[VistaProgresionRover.tsx]` / `[VistaExperienciasRama.tsx]` / `[VistaInsigniasMiembro.tsx]` / `[PanelCatalogoProgresion.tsx]` — Creation forms (new Rover goal, 36-competency explorer, new experience, new badge record, new milestone) open in a `Drawer` with `mode="sheet"` (bottom sheet on mobile, centered dialog on desktop), never inline below the list, so they are always in view; their submit buttons live in the panel footer via the `form` attribute.
- Touch targets: `ProgresionPage` wraps everything in `s-zona-tactil` (`index.css`), which gives every button, select, input and `a.s-btn-sec` inside it a 40px minimum height (and icon-only `button[aria-label]` a 40px minimum width) from the `components` layer, so explicit utilities still override it.

## Side Effects
- `[PanelCatalogoProgresion.tsx:PanelCatalogoProgresion]` — Calls `crearEtapaProgresion`, `editarEtapaProgresion`, `eliminarEtapaProgresion`, `crearHitoProgresion`, `editarHitoProgresion`, `eliminarHitoProgresion`, and invalidates progression queries via `invalidarProgresionQueries`.
- `[VistaProgresionMiembro.tsx]` / `[VistaCartasExploracion.tsx]` / `[VistaExperienciasRama.tsx]` / `[VistaInsigniasMiembro.tsx]` / `[VistaProgresionRover.tsx]` — Execute progression queries and optimistic/cached updates against React Query via `progresion.service` and emit toast feedback via `useToastStore`.

## Verification
- Run: `npm run build && npm run lint && npm test`
