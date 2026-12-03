# Biblioteca (`frontend/src/pages/biblioteca`)

## Overview
Document, image, and external-link library (`BibliotecaPage.tsx`) supporting category filtering, lazy-loaded image previews (`TarjetaImagenBiblioteca.tsx`), offline file caching, and resource creation/editing (`ModalRecursoBiblioteca.tsx`).

## Interface
- `[BibliotecaPage.tsx:BibliotecaPage]` — Exported `React.FC` rendering search/category filters (`CATEGORIA_RECURSO_LABELS` + `'TODAS'`), image grid (`TarjetaImagenBiblioteca`), document/link cards, lazy `PdfViewerModal`, image preview `Drawer`, and `ModalRecursoBiblioteca`.
- `[ModalRecursoBiblioteca.tsx:ModalRecursoBiblioteca]` — Exported `React.FC<ModalRecursoBibliotecaProps>` drawer form for creating or editing library resources (`TipoRecurso: 'ARCHIVO' | 'ENLACE'`).
- `[ModalRecursoBiblioteca.tsx:ModalRecursoBibliotecaProps]` — `{ abierto: boolean; recursoAEditar?: RecursoBibliotecaItem | null; unidades: Array<{ id: number; nombre: string }>; onCerrar: () => void }`.
- `[TarjetaImagenBiblioteca.tsx:TarjetaImagenBiblioteca]` — Exported `React.FC<TarjetaImagenBibliotecaProps>` card with `IntersectionObserver` lazy blob preview and resource action callbacks.
- `[TarjetaImagenBiblioteca.tsx:TarjetaImagenBibliotecaProps]` — `{ recurso: RecursoBibliotecaItem; usuarioId: number | undefined; isOnline: boolean; guardadoOffline: boolean; guardandoOffline: boolean; ocupado: boolean; onVer; onDescargar; onToggleOffline; onEditar; onEliminar }`.

## Invariants
- `[BibliotecaPage.tsx:recursosQuery]` — Uses key `['biblioteca', usuario?.id, activeUnitId]` (`enabled: Boolean(usuario?.id)`, `staleTime: 30_000`), passing `unidadId` only when `activeUnitId !== 'ALL'`.
- `[BibliotecaPage.tsx:unidadesQuery]` — Enabled only when `Boolean(usuario?.id) && caps.canEditBiblioteca && caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar')` (`staleTime: 300_000`); `unidadesActivas` excludes `activa === false`.
- `[BibliotecaPage.tsx:obtenerBlobConCache]` — Caches blobs in React Query (`bibliotecaArchivoBlobQueryKey(usuario?.id, recurso.id, recurso.archivo.id)`, `staleTime: 600_000`, `gcTime: 900_000`) only when `recurso.archivo` exists and `esRecursoImagen(recurso)` is true; non-image files call `obtenerBlobRecursoBiblioteca(recurso.id)` directly.
- `[BibliotecaPage.tsx:BibliotecaPage]` — Resource creation requires `caps.canEditBiblioteca` and `isOnline`; edit/delete controls require `recurso.puedeEditar`; `handleToggleOffline` blocks saving offline when `!isOnline && !idsOffline.has(recurso.id)`.
- `[ModalRecursoBiblioteca.tsx:ModalRecursoBiblioteca]` — Scope derives from `tienePermisoGlobal('biblioteca.editar')`; non-global editors filter units via `filtrarUnidadesPorAlcance` using `obtenerUnidadesConPermiso('biblioteca.editar')` (fallback `caps.unidadesAsignadas`) and cannot submit without `unidadId`.
- `[ModalRecursoBiblioteca.tsx:handleSubmit]` — Requires trimmed `titulo` (`maxLength` 150), `urlExterna.trim().startsWith('https://')` (`maxLength` 1000) for `'ENLACE'`, and non-null `archivo` (`application/pdf,image/jpeg,image/png,image/webp`) when creating `'ARCHIVO'`; type toggle is hidden/locked in edit mode and `Drawer` sets `bloqueado={guardando || procesandoArchivo}`.
- `[TarjetaImagenBiblioteca.tsx:TarjetaImagenBiblioteca]` — Blob query is enabled only when `Boolean(archivoId) && visible && (isOnline || guardadoOffline)`, where `visible` flips via `IntersectionObserver` (`rootMargin: '200px'`) or defaults `true` if `IntersectionObserver` is undefined.

## Side Effects
- `[BibliotecaPage.tsx:BibliotecaPage]` — Reads offline cache IDs on mount (`listarIdsCacheadosOffline`) and creates/revokes object URLs (`URL.createObjectURL` / `URL.revokeObjectURL`) for PDF/image previews and `descargarBlobComo` (temporary `<a>` element revoked after `30_000` ms).
- `[BibliotecaPage.tsx:handleToggleOffline]` — Updates offline cache via `guardarRecursoEnCacheOffline` or `quitarRecursoDeCacheOffline`, updates `idsOffline`, and triggers `mostrarToast`.
- `[BibliotecaPage.tsx:handleEliminar]` — Prompts `pedirConfirmacion`, calls `eliminarRecursoBiblioteca(recurso.id)`, removes `['biblioteca-archivo-blob', usuario?.id ?? null, recurso.id]` from `queryClient`, invalidates library queries (`invalidarBibliotecaQueries`), and updates `idsOffline`.
- `[ModalRecursoBiblioteca.tsx:handleSubmit]` — Calls `editarRecursoBiblioteca` or `crearRecursoBiblioteca`, calls `invalidarBibliotecaQueries(queryClient)`, displays toast via `mostrarToast`, and invokes `onCerrar()`.
- `[TarjetaImagenBiblioteca.tsx:TarjetaImagenBiblioteca]` — Observes `cardRef` visibility, fetches image blobs via `obtenerBlobRecursoBiblioteca(recurso.id)`, and manages `URL.createObjectURL` / `URL.revokeObjectURL` lifecycle.

## Verification
- Run: `npm run build && npm run lint && npm test`
