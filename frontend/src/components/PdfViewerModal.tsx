import React, { useEffect, useRef, useState } from 'react';
import '../lib/pdfPolyfills';
import * as pdfjsLib from 'pdfjs-dist';
import * as pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { obtenerCicloAnioActual } from '../lib/formatters';
import {
  ExternalLink,
  Download,
  X,
  ZoomIn,
  ZoomOut,
  Loader2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import { Button } from './ui';

// Asignar el worker de PDF.js directamente en memoria en el hilo principal
// para que funcione 100% offline sin hacer ninguna petición HTTP de red
if (typeof window !== 'undefined') {
  (window as any).pdfjsWorker = pdfjsWorker;
}

export function calcularAnchoPaginaPdf(containerWidth: number, zoom: number): number {
  const anchoBase = Math.max(180, Math.min(containerWidth - 24, 860));
  return Math.max(120, Math.round(anchoBase * zoom));
}

interface PdfViewerModalProps {
  url?: string | null;
  blob?: Blob | null;
  titulo: string;
  subtitulo?: string;
  embedded?: boolean;
  embeddedMaxHeightClass?: string;
  headerExtra?: React.ReactNode;
  onCerrar?: () => void;
  onDescargar?: () => void;
}

interface PageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  containerWidth: number;
  /** Contenedor con scroll del visor: raíz del IntersectionObserver (así aplica el margen de precarga). */
  scrollRootRef?: React.RefObject<HTMLDivElement | null>;
}

const PdfPageCanvas: React.FC<PageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  zoom,
  containerWidth,
  scrollRootRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const contenedorRef = useRef<HTMLDivElement | null>(null);
  const [renderizando, setRenderizando] = useState(true);
  // B5-17: cada hoja se dibuja solo cuando está cerca de la vista y libera su canvas al alejarse
  // (antes se renderizaban todas a la vez, con riesgo de memoria en celulares de gama baja).
  const [cerca, setCerca] = useState(pageNumber <= 2);
  const [proporcion, setProporcion] = useState(1.414); // alto/ancho; A4 hasta medir la hoja real
  const anchoObjetivo = calcularAnchoPaginaPdf(containerWidth, zoom);

  useEffect(() => {
    const el = contenedorRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setCerca(true);
      return;
    }
    const observer = new IntersectionObserver(([entrada]) => setCerca(entrada.isIntersecting), {
      root: scrollRootRef?.current ?? null,
      rootMargin: '600px 0px',
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollRootRef]);

  useEffect(() => {
    let cancelado = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    if (!cerca) {
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      setRenderizando(true);
      return;
    }

    const renderPage = async () => {
      if (!canvasRef.current || containerWidth <= 0) return;
      setRenderizando(true);

      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelado) return;

        const baseViewport = page.getViewport({ scale: 1 });
        setProporcion(baseViewport.height / baseViewport.width);
        // Ajustar el ancho de la página al contenedor disponible (con margen) multiplicado por el zoom
        const scale = anchoObjetivo / baseViewport.width;
        const viewport = page.getViewport({ scale });

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({
          canvasContext: context,
          canvas,
          viewport,
        });

        await renderTask.promise;
      } catch {
        // Ignorar cancelaciones de render al cambiar zoom rápidamente
      } finally {
        if (!cancelado) {
          setRenderizando(false);
        }
      }
    };

    void renderPage();

    return () => {
      cancelado = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignorar
        }
      }
    };
  }, [pdfDoc, pageNumber, zoom, containerWidth, cerca, anchoObjetivo]);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  return (
    <div
      ref={contenedorRef}
      className="relative bg-white shadow-md rounded-lg overflow-hidden border border-rule my-2.5 w-fit"
    >
      <div className="bg-paper-2 px-3.5 py-1.5 text-xs font-bold text-ink-muted flex items-center justify-between border-b border-rule select-none">
        <span>Hoja {pageNumber}</span>
        {renderizando && <span className="animate-pulse">Renderizando…</span>}
      </div>
      <div
        className="flex justify-center bg-white select-none"
        // Mientras la hoja no está dibujada, reserva su alto estimado para que el scroll no salte.
        style={renderizando ? { minWidth: anchoObjetivo, minHeight: anchoObjetivo * proporcion } : undefined}
      >
        <canvas
          ref={canvasRef}
          aria-label={`Página ${pageNumber} del documento PDF`}
          className="block max-w-none pointer-events-none select-none"
        />
      </div>
    </div>
  );
};

export const PdfViewerModal: React.FC<PdfViewerModalProps> = ({
  url,
  blob,
  titulo,
  subtitulo = `Planilla Oficial ${obtenerCicloAnioActual()}`,
  embedded = false,
  embeddedMaxHeightClass = 'max-h-[75dvh]',
  headerExtra,
  onCerrar,
  onDescargar,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [containerWidth, setContainerWidth] = useState(360);
  const tieneFuente = Boolean(blob || url);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto: !embedded && tieneFuente,
    onCerrar,
  });

  useEffect(() => {
    if (!tieneFuente) return;

    const updateWidth = () => {
      if (containerRef.current && containerRef.current.clientWidth > 0) {
        setContainerWidth(containerRef.current.clientWidth);
      }
    };

    updateWidth();
    window.addEventListener('resize', updateWidth);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(updateWidth);
      observer.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', updateWidth);
      observer?.disconnect();
    };
  }, [tieneFuente]);

  useEffect(() => {
    if (!blob && !url) {
      setPdfDoc(null);
      setNumPages(0);
      return;
    }

    let cancelado = false;
    let currentTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    let loadedDoc: pdfjsLib.PDFDocumentProxy | null = null;

    const cargarDocumento = async () => {
      setCargando(true);
      setError(null);
      setZoom(1);

      try {
        let buffer: ArrayBuffer;
        if (blob) {
          buffer = await blob.arrayBuffer();
        } else {
          const response = await fetch(url!);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          buffer = await response.arrayBuffer();
        }
        if (cancelado) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(buffer),
        });
        currentTask = loadingTask;
        const doc = await loadingTask.promise;

        if (cancelado) {
          void loadingTask.destroy();
          return;
        }

        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        if (containerRef.current) {
          setContainerWidth(containerRef.current.clientWidth);
        }
      } catch (err) {
        console.error('Error renderizando PDF:', err);
        if (!cancelado) {
          setError('No se pudo renderizar el documento PDF en pantalla.');
        }
      } finally {
        if (!cancelado) {
          setCargando(false);
        }
      }
    };

    void cargarDocumento();

    return () => {
      cancelado = true;
      if (loadedDoc) {
        void loadedDoc.cleanup();
      }
      if (currentTask) {
        void currentTask.destroy();
      }
    };
  }, [blob, url]);

  if (!tieneFuente) return null;

  const visorInterno = (
    <div
      className={
        embedded
          ? `bg-surface rounded-2xl w-full flex flex-col overflow-hidden border border-rule text-ink ${embeddedMaxHeightClass}`
          : 'bg-surface rounded-2xl w-full max-w-4xl mx-auto flex flex-col flex-1 overflow-hidden border border-rule shadow-2xl text-ink'
      }
      {...(embedded ? {} : contentProps)}
    >
      {/* Cabecera y Controles */}
      <div className="p-3 sm:p-4 border-b border-rule flex flex-wrap items-center justify-between gap-2.5 bg-paper-2 shrink-0">
        <div className="min-w-0 flex items-center gap-2.5 flex-1">
          <div className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
            <FileText className="w-[18px] h-[18px]" />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm sm:text-base font-extrabold text-ink truncate">
              {titulo}
            </h4>
            <p className="text-xs text-ink-muted truncate">
              {subtitulo} {numPages > 0 ? `• ${numPages} ${numPages === 1 ? 'hoja' : 'hojas'}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          {/* Controles de Zoom para celular y desktop */}
          <div className="flex items-center bg-paper-3 border border-rule rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              disabled={zoom <= 0.75}
              title="Alejar"
              aria-label="Alejar"
              className="s-touch-icon rounded-lg text-ink-2 hover:bg-surface disabled:opacity-40 transition cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              // Antes era solo texto (~20px de alto): ahora tiene área táctil propia.
              className="s-touch-icon px-2.5 rounded-lg text-xs font-bold text-ink hover:bg-surface cursor-pointer"
              title="Restablecer zoom"
              aria-label={`Zoom ${Math.round(zoom * 100)}%. Restablecer al 100%`}
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
              disabled={zoom >= 2.5}
              title="Acercar"
              aria-label="Acercar"
              className="s-touch-icon rounded-lg text-ink-2 hover:bg-surface disabled:opacity-40 transition cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          {headerExtra}

          {url && (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:flex min-h-[40px] px-3.5 rounded-xl bg-paper-2 hover:bg-surface text-ink font-bold text-[13px] items-center gap-1.5 transition border border-rule"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Abrir pestaña</span>
            </a>
          )}

          {onDescargar && (
            <Button
              type="button"
              variant="primary"
              onClick={onDescargar}
              aria-label="Descargar PDF"
              title="Descargar PDF"
              size="sm"
            >
              <Download className="w-4 h-4" />
              <span className="hidden sm:inline">Descargar</span>
            </Button>
          )}

          {!embedded && onCerrar && (
            <button
              type="button"
              onClick={onCerrar}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-paper-2 hover:bg-surface text-ink-muted hover:text-ink flex items-center justify-center transition cursor-pointer border border-rule"
              aria-label="Cerrar vista previa"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Área de Visualización Nativa en Canvas (compatible con celulares Android/iOS sin apps externas) */}
      <div
        ref={containerRef}
        className={`flex-1 min-h-0 bg-paper-3 overflow-y-auto overflow-x-auto p-2.5 sm:p-4 touch-manipulation ${
          embedded ? '' : 'overscroll-contain'
        }`}
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {cargando ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-2.5 text-ink-muted">
            <Loader2 className="w-7 h-7 animate-spin text-brand" />
            <p className="text-sm font-bold">Preparando páginas del documento…</p>
          </div>
        ) : error ? (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertTriangle className="w-8 h-8 text-brand" />
            <p className="text-sm font-bold text-ink">{error}</p>
            {onDescargar && (
              <Button
                type="button"
                variant="primary"
                onClick={onDescargar}
                size="sm"
              >
                Descargar PDF
              </Button>
            )}
          </div>
        ) : (
          <div className="w-fit min-w-full mx-auto flex flex-col items-center">
            {pdfDoc &&
              Array.from({ length: numPages }, (_, idx) => (
                <PdfPageCanvas
                  key={idx + 1}
                  pdfDoc={pdfDoc}
                  pageNumber={idx + 1}
                  zoom={zoom}
                  containerWidth={containerWidth}
                  scrollRootRef={containerRef}
                />
              ))}
          </div>
        )}
      </div>
    </div>
  );

  if (embedded) return visorInterno;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 flex flex-col p-1.5 sm:p-5 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
      {...backdropProps}
    >
      {visorInterno}
    </div>
  );
};
