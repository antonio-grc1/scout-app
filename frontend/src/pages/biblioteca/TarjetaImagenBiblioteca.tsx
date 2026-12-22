import React, { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Pin,
  Shield,
  Trash2,
  Users,
  WifiOff,
  ZoomIn,
} from 'lucide-react';
import {
  bibliotecaArchivoBlobQueryKey,
  CATEGORIA_RECURSO_LABELS,
  obtenerBlobRecursoBiblioteca,
  type RecursoBibliotecaItem,
} from '../../services/biblioteca.service';
import { formatearTamanoArchivo } from '../../utils/prepararArchivoAdjunto';

interface TarjetaImagenBibliotecaProps {
  recurso: RecursoBibliotecaItem;
  usuarioId: number | undefined;
  isOnline: boolean;
  guardadoOffline: boolean;
  guardandoOffline: boolean;
  ocupado: boolean;
  onVer: (recurso: RecursoBibliotecaItem) => void;
  onDescargar: (recurso: RecursoBibliotecaItem) => void;
  onToggleOffline: (recurso: RecursoBibliotecaItem) => void;
  onEditar: (recurso: RecursoBibliotecaItem) => void;
  onEliminar: (recurso: RecursoBibliotecaItem) => void;
}

export const TarjetaImagenBiblioteca: React.FC<TarjetaImagenBibliotecaProps> = ({
  recurso,
  usuarioId,
  isOnline,
  guardadoOffline,
  guardandoOffline,
  ocupado,
  onVer,
  onDescargar,
  onToggleOffline,
  onEditar,
  onEliminar,
}) => {
  const cardRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    if (visible) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visible]);

  const archivoId = recurso.archivo?.id ?? 0;
  const puedeCargar = Boolean(archivoId) && visible && (isOnline || guardadoOffline);

  const blobQuery = useQuery({
    queryKey: bibliotecaArchivoBlobQueryKey(usuarioId, recurso.id, archivoId),
    enabled: puedeCargar,
    staleTime: 1000 * 60 * 10,
    gcTime: 1000 * 60 * 15,
    retry: isOnline ? 1 : false,
    queryFn: () => obtenerBlobRecursoBiblioteca(recurso.id, archivoId),
  });

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blobQuery.data) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blobQuery.data);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [blobQuery.data]);

  const sinConexionParaCargar = !previewUrl && !isOnline && !guardadoOffline;

  return (
    <article
      ref={cardRef}
      className="s-card rounded-2xl overflow-hidden flex flex-col justify-between group"
    >
      <div className="flex flex-col flex-1 min-w-0">
        {/* Vista previa interactiva */}
        <button
          type="button"
          disabled={ocupado}
          onClick={() => onVer(recurso)}
          aria-label={`Ampliar imagen ${recurso.titulo}`}
          className="relative w-full aspect-[4/3] bg-paper-2 overflow-hidden block text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand disabled:opacity-75"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={recurso.titulo}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
            />
          ) : sinConexionParaCargar ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center text-ink-muted">
              <WifiOff className="w-6 h-6 opacity-60" />
              <span className="text-[11px] font-semibold">Sin conexión</span>
            </div>
          ) : blobQuery.isError ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-3 text-center text-ink-muted">
              <ImageIcon className="w-6 h-6 opacity-60" />
              <span className="text-[11px] font-semibold">Tocá para abrir</span>
            </div>
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-paper-2 animate-pulse">
              <ImageIcon className="w-7 h-7 text-ink-muted/40" />
            </div>
          )}

          {(recurso.destacadoOffline || recurso.destinatarioTipo === 'EDUCADORES') && (
            <div className="absolute top-2 left-2 right-2 flex items-center gap-1 flex-wrap pointer-events-none">
              {recurso.destacadoOffline && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold s-badge-ok inline-flex items-center gap-1 shadow-xs">
                  <Pin className="w-2.5 h-2.5" />
                  <span>Destacado</span>
                </span>
              )}
              {recurso.destinatarioTipo === 'EDUCADORES' && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold s-badge-warn inline-flex items-center gap-1 shadow-xs">
                  <Shield className="w-2.5 h-2.5" />
                  <span>Educadores</span>
                </span>
              )}
            </div>
          )}

          {previewUrl && !ocupado && (
            <span
              aria-hidden="true"
              className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-black/60 text-white backdrop-blur-xs inline-flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity pointer-events-none"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </span>
          )}

          {ocupado && (
            <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-white" />
            </div>
          )}
        </button>

        {/* Información compacta */}
        <div className="p-2.5 sm:p-3 flex flex-col gap-1.5 min-w-0">
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold s-badge-brand self-start max-w-full truncate">
            {CATEGORIA_RECURSO_LABELS[recurso.categoria]}
          </span>

          <button
            type="button"
            disabled={ocupado}
            onClick={() => onVer(recurso)}
            className="text-left cursor-pointer group/title focus-visible:outline-none focus-visible:underline"
          >
            <h3 className="text-xs sm:text-sm font-extrabold text-ink leading-snug line-clamp-2 group-hover/title:text-brand transition-colors">
              {recurso.titulo}
            </h3>
          </button>

          <div className="text-[11px] text-ink-muted flex items-center gap-1 min-w-0">
            <Users className="w-3 h-3 shrink-0" />
            <span className="truncate">{recurso.unidad?.nombre ?? 'Todo el grupo'}</span>
            {recurso.archivo && (
              <>
                <span className="shrink-0">·</span>
                <span className="shrink-0">
                  {formatearTamanoArchivo(recurso.archivo.tamanoBytes)}
                </span>
              </>
            )}
          </div>

          {recurso.descripcion && (
            <p className="text-[11px] sm:text-xs text-ink-2 leading-relaxed line-clamp-2">
              {recurso.descripcion}
            </p>
          )}
        </div>
      </div>

      {/* Acciones compactas */}
      <div className="px-2.5 sm:px-3 py-2 border-t border-rule flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            disabled={ocupado}
            onClick={() => onDescargar(recurso)}
            title="Descargar imagen"
            aria-label={`Descargar ${recurso.titulo}`}
            className="s-btn-sec w-8 h-8 rounded-lg text-xs font-bold inline-flex items-center justify-center cursor-pointer disabled:opacity-60 shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={guardandoOffline}
            onClick={() => onToggleOffline(recurso)}
            title={
              guardadoOffline
                ? 'Disponible sin conexión (clic para quitar copia local)'
                : 'Guardar en este dispositivo para usar sin conexión'
            }
            aria-label={
              guardadoOffline
                ? `Quitar ${recurso.titulo} de sin conexión`
                : `Guardar ${recurso.titulo} sin conexión`
            }
            className={`h-8 px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 border cursor-pointer transition shrink-0 ${
              guardadoOffline ? 's-badge-ok' : 's-btn-sec'
            }`}
          >
            {guardandoOffline ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : guardadoOffline ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" />
            )}
            <span className="hidden lg:inline">{guardadoOffline ? 'Offline' : 'Guardar'}</span>
          </button>
        </div>

        {recurso.puedeEditar && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onEditar(recurso)}
              aria-label={`Editar ${recurso.titulo}`}
              className="w-8 h-8 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 inline-flex items-center justify-center cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEliminar(recurso)}
              aria-label={`Eliminar ${recurso.titulo}`}
              className="w-8 h-8 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </article>
  );
};
