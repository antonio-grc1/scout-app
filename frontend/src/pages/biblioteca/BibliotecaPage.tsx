import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Pencil,
  Pin,
  Plus,
  Search,
  Shield,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import { api } from '../../api/client';
import { Drawer } from '../../components/ui';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import { useConfirmar } from '../../hooks/useConfirmar';
import { normalizarTextoBusqueda, traducirErrorAmigable } from '../../lib/formatters';
import {
  bibliotecaArchivoBlobQueryKey,
  CATEGORIA_RECURSO_LABELS,
  eliminarRecursoBiblioteca,
  esRecursoImagen,
  guardarRecursoEnCacheOffline,
  invalidarBibliotecaQueries,
  listarIdsCacheadosOffline,
  listarRecursosBiblioteca,
  obtenerBlobRecursoBiblioteca,
  quitarRecursoDeCacheOffline,
  separarRecursosBiblioteca,
  type CategoriaRecurso,
  type RecursoBibliotecaItem,
} from '../../services/biblioteca.service';
import { useAuthStore } from '../../store/authStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { formatearTamanoArchivo } from '../../utils/prepararArchivoAdjunto';
import { ModalRecursoBiblioteca } from './ModalRecursoBiblioteca';
import { TarjetaImagenBiblioteca } from './TarjetaImagenBiblioteca';

const PdfViewerModal = lazy(() =>
  import('../../components/PdfViewerModal').then((m) => ({ default: m.PdfViewerModal })),
);

function extraerDominio(url: string | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export const BibliotecaPage: React.FC = () => {
  const usuario = useAuthStore((s) => s.usuario);
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const [busqueda, setBusqueda] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<CategoriaRecurso | 'TODAS'>('TODAS');
  const [modalAbierto, setModalAbierto] = useState(false);
  const [recursoAEditar, setRecursoAEditar] = useState<RecursoBibliotecaItem | null>(null);
  const [idsOffline, setIdsOffline] = useState<Set<number>>(new Set());
  const [guardandoOfflineId, setGuardandoOfflineId] = useState<number | null>(null);
  const [abriendoId, setAbriendoId] = useState<number | null>(null);

  // Vista previa in-app (PDF o imagen)
  const [pdfPreview, setPdfPreview] = useState<{
    url: string;
    titulo: string;
    nombreArchivo: string;
  } | null>(null);
  const [imagenPreview, setImagenPreview] = useState<{
    url: string;
    titulo: string;
    nombreArchivo: string;
    descripcion: string | null;
  } | null>(null);

  useEffect(() => {
    void listarIdsCacheadosOffline().then(setIdsOffline);
  }, []);

  useEffect(() => {
    const url = pdfPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [pdfPreview?.url]);

  useEffect(() => {
    const url = imagenPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [imagenPreview?.url]);

  const recursosQuery = useQuery({
    queryKey: ['biblioteca', usuario?.id, activeUnitId],
    enabled: Boolean(usuario?.id),
    staleTime: 30_000,
    queryFn: () =>
      listarRecursosBiblioteca({
        unidadId: activeUnitId !== 'ALL' ? activeUnitId : undefined,
      }),
  });

  useEffect(() => {
    if (!recursosQuery.data) return;
    void listarIdsCacheadosOffline(recursosQuery.data).then(setIdsOffline);
  }, [recursosQuery.data]);

  const unidadesQuery = useQuery({
    queryKey: ['unidades-org', usuario?.id],
    enabled:
      Boolean(usuario?.id) &&
      caps.canEditBiblioteca &&
      caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar'),
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const res = await api.get('/organizacion/unidades');
      return Array.isArray(res.data)
        ? (res.data as Array<{ id: number; nombre: string; activa?: boolean }>)
        : [];
    },
  });

  const unidadesActivas = useMemo(
    () => (unidadesQuery.data ?? []).filter((u) => u.activa !== false),
    [unidadesQuery.data],
  );

  const recursosFiltrados = useMemo(() => {
    const lista = recursosQuery.data ?? [];
    const q = normalizarTextoBusqueda(busqueda);
    return lista.filter((r) => {
      if (categoriaFiltro !== 'TODAS' && r.categoria !== categoriaFiltro) return false;
      if (!q) return true;
      return normalizarTextoBusqueda(
        `${r.titulo} ${r.descripcion ?? ''} ${r.unidad?.nombre ?? ''} ${r.archivo?.nombreOriginal ?? ''}`,
      ).includes(q);
    });
  }, [recursosQuery.data, categoriaFiltro, busqueda]);

  const { imagenes: recursosImagenes, documentos: recursosDocumentos } = useMemo(
    () => separarRecursosBiblioteca(recursosFiltrados),
    [recursosFiltrados],
  );

  const obtenerBlobConCache = (recurso: RecursoBibliotecaItem) => {
    if (!recurso.archivo || !esRecursoImagen(recurso)) {
      return obtenerBlobRecursoBiblioteca(recurso.id, recurso.archivo?.id);
    }
    return queryClient.fetchQuery({
      queryKey: bibliotecaArchivoBlobQueryKey(usuario?.id, recurso.id, recurso.archivo.id),
      staleTime: 1000 * 60 * 10,
      gcTime: 1000 * 60 * 15,
      queryFn: () => obtenerBlobRecursoBiblioteca(recurso.id, recurso.archivo?.id),
    });
  };

  const descargarBlobComo = (url: string, nombreArchivo: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleVerArchivo = async (recurso: RecursoBibliotecaItem) => {
    if (!recurso.archivo) return;
    setAbriendoId(recurso.id);
    try {
      const blob = await obtenerBlobConCache(recurso);
      const url = URL.createObjectURL(blob);
      if (recurso.archivo.mimeType === 'application/pdf') {
        setPdfPreview({
          url,
          titulo: recurso.titulo,
          nombreArchivo: recurso.archivo.nombreOriginal,
        });
      } else {
        setImagenPreview({
          url,
          titulo: recurso.titulo,
          nombreArchivo: recurso.archivo.nombreOriginal,
          descripcion: recurso.descripcion,
        });
      }
    } catch (err) {
      mostrarToast(
        !isOnline && !idsOffline.has(recurso.id)
          ? 'Sin conexión. Guardá este recurso antes de salir para abrirlo offline.'
          : traducirErrorAmigable(err),
        'error',
      );
    } finally {
      setAbriendoId(null);
    }
  };

  const handleDescargarArchivo = async (recurso: RecursoBibliotecaItem) => {
    if (!recurso.archivo) return;
    setAbriendoId(recurso.id);
    try {
      const blob = await obtenerBlobConCache(recurso);
      const url = URL.createObjectURL(blob);
      descargarBlobComo(url, recurso.archivo.nombreOriginal);
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setAbriendoId(null);
    }
  };

  const handleToggleOffline = async (recurso: RecursoBibliotecaItem) => {
    if (!recurso.archivo) return;
    const yaGuardado = idsOffline.has(recurso.id);
    setGuardandoOfflineId(recurso.id);
    try {
      if (yaGuardado) {
        await quitarRecursoDeCacheOffline(recurso.id);
        setIdsOffline((prev) => {
          const next = new Set(prev);
          next.delete(recurso.id);
          return next;
        });
        mostrarToast('Se quitó la copia local sin conexión.');
      } else {
        if (!isOnline) {
          mostrarToast('Necesitás conexión para descargar el archivo.', 'advertencia');
          return;
        }
        await guardarRecursoEnCacheOffline(
          recurso.id,
          recurso.archivo.mimeType,
          recurso.archivo.id,
        );
        setIdsOffline((prev) => new Set(prev).add(recurso.id));
        mostrarToast('Guardado para consultar sin conexión.');
      }
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : traducirErrorAmigable(err),
        'error',
      );
    } finally {
      setGuardandoOfflineId(null);
    }
  };

  const handleEliminar = (recurso: RecursoBibliotecaItem) => {
    pedirConfirmacion(
      {
        titulo: `Eliminar "${recurso.titulo}"`,
        mensaje: 'El recurso dejará de estar disponible en la biblioteca para todos.',
        textoConfirmar: 'Eliminar recurso',
        peligroso: true,
        tipoImpacto: 'danger',
      },
      async () => {
        try {
          await eliminarRecursoBiblioteca(recurso.id);
          queryClient.removeQueries({
            queryKey: ['biblioteca-archivo-blob', usuario?.id ?? null, recurso.id],
          });
          invalidarBibliotecaQueries(queryClient);
          setIdsOffline((prev) => {
            const next = new Set(prev);
            next.delete(recurso.id);
            return next;
          });
          mostrarToast('Recurso eliminado.');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err), 'error');
        }
      },
    );
  };

  return (
    <div className="s-anim-view max-w-7xl mx-auto space-y-5">
      {dialogoConfirmacion}

      {/* Cabecera */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-ink tracking-tight">
            Biblioteca
          </h1>
          <p className="text-sm text-ink-muted mt-0.5">
            Documentos, listas de equipo, reglamentos y enlaces útiles del grupo y de tu rama.
          </p>
        </div>

        {caps.canEditBiblioteca && (
          <button
            type="button"
            onClick={() => {
              if (!isOnline) {
                mostrarToast('Sin conexión. Conectate para subir un recurso.', 'advertencia');
                return;
              }
              setRecursoAEditar(null);
              setModalAbierto(true);
            }}
            className="s-btn-brand min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Nuevo recurso</span>
          </button>
        )}
      </div>

      {/* Buscador + filtros de categoría */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-[18px] h-[18px] text-ink-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar documento, lista de equipo, cancionero…"
            aria-label="Buscar en biblioteca"
            className="w-full min-h-[46px] pl-11 pr-4 rounded-2xl bg-surface border border-rule text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand/35"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => setCategoriaFiltro('TODAS')}
            className={`min-h-[34px] px-3.5 rounded-full text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
              categoriaFiltro === 'TODAS'
                ? 'bg-brand text-white border-brand'
                : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
            }`}
          >
            Todo
          </button>
          {(Object.keys(CATEGORIA_RECURSO_LABELS) as CategoriaRecurso[]).map((cat) => {
            const activo = categoriaFiltro === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoriaFiltro(cat)}
                className={`min-h-[34px] px-3.5 rounded-full text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                  activo
                    ? 'bg-brand text-white border-brand'
                    : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                }`}
              >
                {CATEGORIA_RECURSO_LABELS[cat]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido */}
      {recursosQuery.isPending ? (
        <div className="s-card rounded-2xl p-10 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          <span>Cargando biblioteca…</span>
        </div>
      ) : recursosQuery.isError ? (
        <div className="s-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-ink-2">
            {traducirErrorAmigable(recursosQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => void recursosQuery.refetch()}
            className="s-btn-sec min-h-[40px] px-4 rounded-xl text-sm font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : recursosFiltrados.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center space-y-2.5">
          <BookOpen className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
          <p className="text-base font-extrabold text-ink">No hay recursos para mostrar</p>
          <p className="text-sm text-ink-muted">
            {busqueda || categoriaFiltro !== 'TODAS'
              ? 'Probá limpiar los filtros o buscar con otra palabra.'
              : 'Cuando los educadores publiquen guías, listas de equipo o documentos, aparecerán acá.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {recursosImagenes.length > 0 && (
            <section aria-label="Imágenes de la biblioteca" className="space-y-3">
              {recursosDocumentos.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted inline-flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-brand" />
                    <span>Imágenes</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 text-ink-2">
                      {recursosImagenes.length}
                    </span>
                  </h2>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                {recursosImagenes.map((recurso) => (
                  <TarjetaImagenBiblioteca
                    key={recurso.id}
                    recurso={recurso}
                    usuarioId={usuario?.id}
                    isOnline={isOnline}
                    guardadoOffline={idsOffline.has(recurso.id)}
                    guardandoOffline={guardandoOfflineId === recurso.id}
                    ocupado={abriendoId === recurso.id}
                    onVer={(r) => void handleVerArchivo(r)}
                    onDescargar={(r) => void handleDescargarArchivo(r)}
                    onToggleOffline={(r) => void handleToggleOffline(r)}
                    onEditar={(r) => {
                      setRecursoAEditar(r);
                      setModalAbierto(true);
                    }}
                    onEliminar={handleEliminar}
                  />
                ))}
              </div>
            </section>
          )}

          {recursosDocumentos.length > 0 && (
            <section aria-label="Documentos y enlaces de la biblioteca" className="space-y-3">
              {recursosImagenes.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted inline-flex items-center gap-2">
                    <FileText className="w-4 h-4 text-brand" />
                    <span>Documentos y enlaces</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 text-ink-2">
                      {recursosDocumentos.length}
                    </span>
                  </h2>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {recursosDocumentos.map((recurso) => {
                  const esArchivo = recurso.tipo === 'ARCHIVO' && recurso.archivo !== null;
                  const esPdf = recurso.archivo?.mimeType === 'application/pdf';
                  const guardadoOffline = idsOffline.has(recurso.id);
                  const ocupado = abriendoId === recurso.id;

                  return (
                    <div
                      key={recurso.id}
                      className="s-card rounded-2xl p-4 flex flex-col justify-between gap-3.5"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold s-badge-brand">
                              {CATEGORIA_RECURSO_LABELS[recurso.categoria]}
                            </span>
                            {recurso.destacadoOffline && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-ok inline-flex items-center gap-1">
                                <Pin className="w-3 h-3" />
                                <span>Destacado</span>
                              </span>
                            )}
                            {recurso.destinatarioTipo === 'EDUCADORES' && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-warn inline-flex items-center gap-1">
                                <Shield className="w-3 h-3" />
                                <span>Educadores</span>
                              </span>
                            )}
                          </div>

                          {recurso.puedeEditar && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRecursoAEditar(recurso);
                                  setModalAbierto(true);
                                }}
                                aria-label={`Editar ${recurso.titulo}`}
                                className="w-8 h-8 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEliminar(recurso)}
                                aria-label={`Eliminar ${recurso.titulo}`}
                                className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex items-start gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0 mt-0.5">
                            {!esArchivo ? (
                              <LinkIcon className="w-4 h-4" />
                            ) : esPdf ? (
                              <FileText className="w-4 h-4" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-base font-extrabold text-ink leading-snug">
                              {recurso.titulo}
                            </h3>
                            <div className="text-xs text-ink-muted mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center gap-1">
                                <Users className="w-3 h-3" />
                                <span>{recurso.unidad?.nombre ?? 'Todo el grupo'}</span>
                              </span>
                              <span>·</span>
                              <span>
                                {esArchivo && recurso.archivo
                                  ? `${esPdf ? 'PDF' : 'Archivo'} · ${formatearTamanoArchivo(recurso.archivo.tamanoBytes)}`
                                  : extraerDominio(recurso.urlExterna)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {recurso.descripcion && (
                          <p className="text-xs text-ink-2 leading-relaxed line-clamp-3">
                            {recurso.descripcion}
                          </p>
                        )}
                      </div>

                      {/* Acciones */}
                      <div className="pt-3 border-t border-rule flex flex-wrap items-center gap-2">
                        {esArchivo ? (
                          <>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => void handleVerArchivo(recurso)}
                              className="s-btn-tonal min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs inline-flex items-center gap-1.5 cursor-pointer flex-1 justify-center disabled:opacity-45"
                            >
                              {ocupado ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                              <span>{esPdf ? 'Ver PDF' : 'Ver archivo'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => void handleDescargarArchivo(recurso)}
                              title="Descargar archivo"
                              aria-label={`Descargar ${recurso.titulo}`}
                              className="s-btn-sec min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={guardandoOfflineId === recurso.id}
                              onClick={() => void handleToggleOffline(recurso)}
                              title={
                                guardadoOffline
                                  ? 'Disponible sin conexión (clic para quitar copia local)'
                                  : 'Guardar en este dispositivo para usar sin conexión'
                              }
                              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 border cursor-pointer transition ${
                                guardadoOffline
                                  ? 's-badge-ok'
                                  : 's-btn-sec'
                              }`}
                            >
                              {guardandoOfflineId === recurso.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : guardadoOffline ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <WifiOff className="w-3.5 h-3.5" />
                              )}
                              <span>{guardadoOffline ? 'Offline' : 'Guardar'}</span>
                            </button>
                          </>
                        ) : /^https?:\/\//i.test((recurso.urlExterna ?? '').trim()) ? (
                          <a
                            href={recurso.urlExterna!.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="s-btn-tonal min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs inline-flex items-center justify-center gap-1.5 flex-1"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Abrir enlace</span>
                          </a>
                        ) : (
                          <span className="text-xs text-ink-muted italic">Enlace inválido</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Visor PDF reutilizando PdfViewerModal (100% offline-friendly) */}
      {pdfPreview && (
        <Suspense fallback={null}>
          <PdfViewerModal
            url={pdfPreview.url}
            titulo={pdfPreview.titulo}
            subtitulo={pdfPreview.nombreArchivo}
            onCerrar={() => {
              URL.revokeObjectURL(pdfPreview.url);
              setPdfPreview(null);
            }}
            onDescargar={() => descargarBlobComo(pdfPreview.url, pdfPreview.nombreArchivo)}
          />
        </Suspense>
      )}

      {/* Visor de imagen */}
      <Drawer
        abierto={imagenPreview !== null}
        onCerrar={() => {
          if (imagenPreview) URL.revokeObjectURL(imagenPreview.url);
          setImagenPreview(null);
        }}
        maxWidthClass="sm:max-w-2xl"
        allowFullscreen
        titulo={imagenPreview?.titulo ?? ''}
        subtitulo={imagenPreview?.nombreArchivo}
        footer={
          imagenPreview ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => descargarBlobComo(imagenPreview.url, imagenPreview.nombreArchivo)}
                className="s-btn-brand min-h-[42px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Descargar</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {imagenPreview && (
          <div className="space-y-3">
            <img
              src={imagenPreview.url}
              alt={imagenPreview.titulo}
              className="w-full max-h-[70vh] object-contain rounded-xl border border-rule bg-paper-2"
            />
            {imagenPreview.descripcion && (
              <p className="text-sm text-ink-2 leading-relaxed whitespace-pre-line">
                {imagenPreview.descripcion}
              </p>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal crear / editar recurso */}
      <ModalRecursoBiblioteca
        abierto={modalAbierto}
        recursoAEditar={recursoAEditar}
        unidades={unidadesActivas}
        onCerrar={() => {
          setModalAbierto(false);
          setRecursoAEditar(null);
        }}
      />
    </div>
  );
};
