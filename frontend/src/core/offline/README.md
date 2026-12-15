# Offline Camp Synchronization (`frontend/src/core/offline`)

## Overview

Provides offline-first camp synchronization and local legajo draft persistence (`campamentoSync.ts`), enabling bulk pre-caching of members, legajo deliveries, templates, units, branches, and transfer candidates into `localStorage` and IndexedDB, as well as queueing and synchronizing local legajo drafts when connectivity returns.

## Interface

- `[campamentoSync.ts:CampamentoSyncResumen]` — Exported interface `{ sincronizadoEn: number; totalMiembros: number; totalEntregas: number; totalPlantillas: number }`.
- `[campamentoSync.ts:SincronizarCampamentoOpciones]` — Exported interface `{ usuarioId?: number | null; onProgreso?: (mensaje: string, porcentaje: number) => void }`.
- `[campamentoSync.ts:BorradorLegajoLocal]` — Exported interface `{ clave: string; ownerUserId: number; usuarioId: number; plantillaId: number; cicloAnio: number; respuestas: Record<string, unknown>; actualizadoEn: number; estadoSync: 'PENDIENTE_SINCRONIZAR' }`.
- `[campamentoSync.ts:venceSyncCampamento]` — `(resumen: { sincronizadoEn: number }) => number` returning `resumen.sincronizadoEn + DURACION_SIN_CONEXION_MS`.
- `[campamentoSync.ts:generarClaveBorradorLegajo]` — `(params: { ownerUserId?: number | null; usuarioId: number; plantillaId: number; cicloAnio: number }) => string` returning `${owner}:${usuarioId}:${plantillaId}:${cicloAnio}`.
- `[campamentoSync.ts:guardarBorradorLegajoLocal]` — Async function persisting a `BorradorLegajoLocal` in memory (`borradoresMemoria`) and IndexedDB (`scout_campamento_db` / `legajo_borradores`).
- `[campamentoSync.ts:obtenerBorradorLegajoLocal]` — Async function retrieving a local draft by composite key from memory or IndexedDB.
- `[campamentoSync.ts:listarBorradoresLegajoLocales]` — `(ownerUserId?: number | null) => Promise<BorradorLegajoLocal[]>` merging IndexedDB and memory drafts, filtered by `ownerUserId` (returns none when the resolved owner is `0`, i.e. no session) and sorted by `actualizadoEn` descending.
- `[campamentoSync.ts:eliminarBorradorLegajoLocal]` — Async function deleting a draft from memory and IndexedDB; with `enviadoEn` it keeps a draft edited after that version was sent.
- `[campamentoSync.ts:limpiarBorradoresLegajoLocales]` — Async function clearing all in-memory and IndexedDB legajo drafts.
- `[campamentoSync.ts:eliminarBorradoresAjenosVencidos]` — `(usuarioId: number) => Promise<void>` deleting drafts owned by other accounts older than `DURACION_SIN_CONEXION_MS`.
- `[campamentoSync.ts:sincronizarBorradoresLegajoLocales]` — `(ownerUserId?: number | null, opciones?: { soloNuevos?: boolean }) => Promise<{ sincronizados: number; fallidos: number }>` (`soloNuevos`: skips drafts whose delivery already exists on the server; used by `hooks/useEnviarBorradoresLegajo.ts`) posting pending local drafts to `/legajos/entregas` and deleting each successfully synced draft.
- `[campamentoSync.ts:obtenerClaveSyncCampamento]` — `(usuarioId?: number | null) => string` returning `${PREFIJO_SYNC_CAMPAMENTO}${idResuelto}` (`scout_campamento_sync_...`).
- `[campamentoSync.ts:obtenerUltimoSyncCampamento]` — `(usuarioId?: number | null) => CampamentoSyncResumen | null` reading sync metadata from `localStorage`.
- `[campamentoSync.ts:limpiarSyncCampamento]` — `(usuarioId?: number | null) => void` removing one or all `scout_campamento_sync_` entries from `localStorage`.
- `[campamentoSync.ts:purgarCampamentoOffline]` — `() => Promise<void>` clearing both sync metadata and local legajo drafts.
- `[campamentoSync.ts:sincronizarParaCampamento]` — `(opciones?: SincronizarCampamentoOpciones) => Promise<CampamentoSyncResumen>` fetching paginated `/miembros`, `/legajos/entregas`, `/legajos/plantillas`, `/organizacion/unidades`, `/organizacion/ramas`, and `/pases/candidatos` and storing them in offline cache with `DURACION_SIN_CONEXION_MS` and the cache generation captured at start (nothing is stored if the session ends mid-download).
- `[asistenciaPendiente.ts]` — Attendance taken without signal, one record per account, section and date (`scout_asistencia_db` + `useAsistenciaPendienteStore`). `guardarAsistenciaPendiente` returns `false` when it could not be written to disk; `enviarAsistenciaPendiente` re-reads the day from the server (never from cache), merges mark by mark with `combinarDia` and sends it. If someone else changed the same mark differently, or the server rejects the day, the record gets a `problema` and waits for the user (`soloClave` sends it anyway). Records survive logout, are only sent by their owner, and other accounts' records expire after `DURACION_SIN_CONEXION_MS`.

## Invariants

- `[campamentoSync.ts:sincronizarBorradoresLegajoLocales]` — Throws an `Error` if `navigator.onLine === false`; posts drafts with `finalizarParaFirma: false` and `actualizarDatosFijos: true`, removing a draft only if the `POST /legajos/entregas` call succeeds.
- `[campamentoSync.ts:sincronizarParaCampamento]` — Throws an `Error` if `navigator.onLine === false`.
- `[campamentoSync.ts:resolverOwnerUserId]` — Non-positive or non-finite owner IDs normalize to `0`.
- `[campamentoSync.ts:useAuthStore.subscribe]` — Clears camp sync metadata whenever the session ends or the user changes. Drafts are deleted only on an explicit logout (`ultimoLogout`, that account's drafts); an expired session (401) keeps them for the next login.

## Side Effects

- `[campamentoSync.ts:abrirCampamentoIDB]` — Opens IndexedDB database `scout_campamento_db` (v1) and creates object store `legajo_borradores` (`keyPath: 'clave'`); read/write helpers mutate IndexedDB and module-level `borradoresMemoria`.
- `[campamentoSync.ts:sincronizarBorradoresLegajoLocales]` — Performs `POST /legajos/entregas` requests via `api.post`.
- `[campamentoSync.ts:sincronizarParaCampamento]` — Performs `GET` requests via `api.get` (`/miembros`, `/legajos/entregas`, `/legajos/plantillas`, `/organizacion/unidades`, `/organizacion/ramas`, `/pases/candidatos`), writes API cache via `guardarEnCache`, and stores `CampamentoSyncResumen` in `localStorage`.
- `[campamentoSync.ts:useAuthStore.subscribe]` — Registers a module-level Zustand listener on `useAuthStore` at import time.

## Verification

- Run: `npm run build && npm run lint && npm test`
