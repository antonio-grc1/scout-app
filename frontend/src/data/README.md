# Progression Catalogs (`frontend/src/data`)

## Overview

Static, immutable progression and badge catalogs for the Scout branches (Lobatos, Scout, Caminantes, Rovers). Defines card/trail/sheet items, Rover progression steps and terminal competencies, official badge definitions, specialties by area, and lookup/matching helpers.

## Interface

- `[cartasExploracionScout.ts:AreaCartaScoutId]` — `type 'salud-bienestar' | 'paz-desarrollo' | 'ambiente' | 'habilidades-vida'`.
- `[cartasExploracionScout.ts:TipoDesafioCarta]` — `type 'requerido' | 'opcional' | 'especialidad_rol'`.
- `[cartasExploracionScout.ts:DesafioCartaScout]` — `interface { codigo: string; tipo: TipoDesafioCarta; texto: string }`.
- `[cartasExploracionScout.ts:CartaExploracionScout]` — `interface { numero: number; area: AreaCartaScoutId; competencia: string; desafios: readonly DesafioCartaScout[] }`.
- `[cartasExploracionScout.ts:ConfigAreaCartaScout]` — `interface` for area metadata, card counts, and light/dark UI styling fields.
- `[cartasExploracionScout.ts:TOTAL_CARTAS_OFICIALES]` — Constant `53`.
- `[cartasExploracionScout.ts:AREAS_CARTAS_SCOUT]` — Readonly array of 4 `ConfigAreaCartaScout` entries.
- `[cartasExploracionScout.ts:AREAS_CARTAS_MAP]` — `Record<AreaCartaScoutId, ConfigAreaCartaScout>`.
- `[cartasExploracionScout.ts:LEYENDA_TIPOS_DESAFIO]` — Legend entries for `'requerido'`, `'opcional'`, and `'especialidad_rol'`.
- `[cartasExploracionScout.ts:PASOS_USO_CARTAS]` — 5 usage steps (`Elegir`, `Compartir`, `Actuar`, `Evaluar`, `Reconocer`).
- `[cartasExploracionScout.ts:formatearNumeroCarta]` — `(numero: number) => string` 2-digit zero-padded formatter.
- `[cartasExploracionScout.ts:CARTAS_EXPLORACION_SCOUT]` — Readonly `CartaExploracionScout[]` containing 53 cards.
- `[competenciasRovers.ts:RutaRoverId]` — `type 'corporalidad' | 'creatividad' | 'afectividad' | 'caracter' | 'sociabilidad' | 'espiritualidad'`.
- `[competenciasRovers.ts:EtapaRoverId]` — `type 'AMBIENTACION' | 'ENCUENTRO' | 'COMPROMISO' | 'REFLEXION_RUTA' | 'PROYECCION' | 'PARTIDA'`.
- `[competenciasRovers.ts:PasoProgresionRover]` — `interface { id: EtapaRoverId; orden: number; tipo: 'MOMENTO' | 'ETAPA'; nombre: string; duracion: string; simbolo: string; indicadores: readonly string[] }`.
- `[competenciasRovers.ts:CompetenciaTerminalRover]` — `interface { codigo: string; texto: string }`.
- `[competenciasRovers.ts:ConfigRutaRover]` — `interface { id: RutaRoverId; nombre: string; area: string; descripcion: string; primario: string; chipActiva: string; competencias: readonly CompetenciaTerminalRover[] }`.
- `[competenciasRovers.ts:IDEA_FUERZA_ROVERS]` — Constant `string`.
- `[competenciasRovers.ts:PASOS_PROGRESION_ROVER]` — Readonly `PasoProgresionRover[]` (6 steps).
- `[competenciasRovers.ts:RUTAS_ROVER]` — Readonly `ConfigRutaRover[]` (6 routes, 36 terminal competencies).
- `[competenciasRovers.ts:RUTAS_ROVER_MAP]` — `Readonly<Record<RutaRoverId, ConfigRutaRover>>`.
- `[competenciasRovers.ts:CAMPOS_ACCION_ROVERS]` — Readonly tuple of 5 action fields (`SOLIDARIDAD`, `NATURALEZA`, `VIAJE`, `TRABAJO`, `CULTURA`).
- `[competenciasRovers.ts:ETAPAS_PROYECTO_CATALOGO]` — Readonly tuple of 6 project stages (`SONAR`, `ELEGIR`, `ORGANIZAR`, `REALIZAR`, `EVALUAR`, `CELEBRAR`).
- `[competenciasRovers.ts:MARCO_MUNDO_MEJOR]` — Readonly tuple of 4 initiative names.
- `[fichasCaminantes.ts:AccionSugeridaFicha]` — `interface { readonly codigo: string; readonly tipo: 'sugerida'; readonly texto: string }`.
- `[fichasCaminantes.ts:FichaCaminante]` — `interface { readonly numero: number; readonly area: AreaCartaScoutId; readonly competencia: string; readonly desafios: readonly AccionSugeridaFicha[]; readonly preguntasOrientadoras: readonly string[]; readonly textoReflexivo?: string }`.
- `[fichasCaminantes.ts:CUATRO_ELEMENTOS_CAMINANTES]` — Readonly tuple of 4 elements (`TIERRA`, `AGUA`, `FUEGO`, `AIRE`).
- `[fichasCaminantes.ts:CAMPOS_ACCION_CAMINANTES]` — Readonly tuple of 5 action fields (`SOLIDARIDAD`, `NATURALEZA`, `VIAJE_AVENTURA`, `ARTE_CULTURA`, `VOCACION`).
- `[fichasCaminantes.ts:PASOS_USO_FICHAS_CAMINANTES]` — Readonly tuple of 5 usage steps.
- `[fichasCaminantes.ts:PREGUNTAS_REVISION_CAMINANTES]` — Readonly tuple of 7 review questions.
- `[fichasCaminantes.ts:TOTAL_FICHAS_CAMINANTES]` — Constant `49`.
- `[fichasCaminantes.ts:FICHAS_CAMINANTES]` — Readonly `FichaCaminante[]` containing 49 sheets.
- `[insigniasCatalogo.ts:RamaInsigniaClave]` — `type 'LOBATOS' | 'SCOUT' | 'CAMINANTES' | 'ROVERS'`.
- `[insigniasCatalogo.ts:InsigniaCatalogoItem]` — `interface { nombre: string; tipo: 'PROMESA' | 'ETAPA' | 'MUNDO_MEJOR' | 'MAXIMA'; color?: string; subtitulo?: string; descripcion: string }`.
- `[insigniasCatalogo.ts:CatalogoInsigniasRama]` — `interface { clave: RamaInsigniaClave; nombre: string; resumen: string; colorAcento: string; items: readonly InsigniaCatalogoItem[] }`.
- `[insigniasCatalogo.ts:detectarRamaInsignia]` — `(ramaNombre?: string | null) => RamaInsigniaClave | null`.
- `[insigniasCatalogo.ts:INSIGNIAS_OFICIALES_POR_RAMA]` — `Readonly<Record<RamaInsigniaClave, CatalogoInsigniasRama>>`.
- `[insigniasCatalogo.ts:RAMAS_INSIGNIA_ORDEN]` — `readonly RamaInsigniaClave[]`.
- `[insigniasCatalogo.ts:INSIGNIAS_MUNDO_MEJOR_CATALOGO]` — `readonly InsigniaCatalogoItem[]`.
- `[insigniasCatalogo.ts:ESPECIALIDADES_OFICIALES_POR_AREA]` — `ReadonlyArray<{ readonly area: string; readonly items: readonly string[] }>` (65 specialties across 4 areas).
- `[insigniasCatalogo.ts:FASES_ESPECIALIDAD_CATALOGO]` — Readonly tuple of 4 specialty phases (`EXPLORACION`, `TALLER`, `DESAFIO`, `COMPLETADA`).
- `[insigniasCatalogo.ts:TIPOS_INSIGNIA_CATALOGO]` — Readonly tuple of 6 badge types (`PROMESA`, `ETAPA`, `ESPECIALIDAD`, `MUNDO_MEJOR`, `MAXIMA`, `OTRA`).
- `[insigniasCatalogo.ts:buscarInfoInsigniaOficial]` — `(nombre: string, tipo?: string) => InsigniaCatalogoItem | null`.
- `[insigniasCatalogo.ts:coincideNombreInsignia]` — `(registrado: string, catalogo: string) => boolean`.
- `[rastrosLobatos.ts:InfoSenderoLobatos]` — `interface { readonly area: AreaCartaScoutId; readonly sendero: string; readonly viejoLobo: string; readonly rango: string }`.
- `[rastrosLobatos.ts:SENDEROS_LOBATOS]` — `Readonly<Record<AreaCartaScoutId, InfoSenderoLobatos>>`.
- `[rastrosLobatos.ts:PASOS_USO_RASTROS]` — Readonly tuple of 5 usage steps.
- `[rastrosLobatos.ts:PREGUNTAS_REFLEXION_LOBATOS]` — Readonly tuple of 5 reflection questions.
- `[rastrosLobatos.ts:TOTAL_RASTROS_OFICIALES]` — Constant `47`.
- `[rastrosLobatos.ts:RASTROS_LOBATOS]` — Readonly `CartaExploracionScout[]` containing 47 trails.

## Invariants

- `[cartasExploracionScout.ts:CARTAS_EXPLORACION_SCOUT]` — Contains 53 cards (`TOTAL_CARTAS_OFICIALES = 53`) numbered `1..53` across 4 areas (`salud-bienestar`: 14, `paz-desarrollo`: 16, `ambiente`: 9, `habilidades-vida`: 14); `crearCarta` generates deterministic codes `'<NN>-r<i+1>'`, `'<NN>-o<i+1>'`, `'<NN>-e<i+1>'`.
- `[competenciasRovers.ts:RUTAS_ROVER]` — Defines 6 routes totaling 36 competencies (`corp-01..05`, `crea-01..04`, `afec-01..06`, `cara-01..04`, `soci-01..13`, `espi-01..04`); `PASOS_PROGRESION_ROVER` defines 6 ordered steps `1..6`.
- `[fichasCaminantes.ts:FICHAS_CAMINANTES]` — Contains 49 readonly entries (`TOTAL_FICHAS_CAMINANTES = 49`) numbered `1..49` (`1..14` `'salud-bienestar'`, `15..28` `'paz-desarrollo'`, `29..35` `'ambiente'`, `36..49` `'habilidades-vida'`).
- `[rastrosLobatos.ts:RASTROS_LOBATOS]` — Contains 47 readonly entries (`TOTAL_RASTROS_OFICIALES = 47`) numbered `1..47` (`1..10` `'salud-bienestar'`, `11..23` `'paz-desarrollo'`, `24..31` `'ambiente'`, `32..47` `'habilidades-vida'`).
- `[insigniasCatalogo.ts:detectarRamaInsignia]` — Returns `null` for empty input; matches lowercase substrings in priority order `'lobat'/'manada' -> LOBATOS`, `'scout' -> SCOUT`, `'caminant' -> CAMINANTES`, `'rover' -> ROVERS`.
- `[insigniasCatalogo.ts:buscarInfoInsigniaOficial]` & `[insigniasCatalogo.ts:coincideNombreInsignia]` — Normalize strings via NFD decomposition, diacritic stripping, lowercase, and trim; `coincideNombreInsignia` also strips leading `'elemento '`, `'insignia '`, or `'lobo '` / `'loba '` when length >= 4.

## Side Effects

- None

## Verification

- Run: `npm run build && npm run lint && npm test`
