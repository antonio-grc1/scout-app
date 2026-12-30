import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileDown,
  Image as ImageIcon,
  Landmark,
  Loader2,
  Maximize2,
  Minimize2,
  Receipt,
  Search,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../../api/client';
import { Drawer } from '../ui/Drawer';
import { Input, Select, Textarea } from '../ui/Input';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { avisarCobroConRecibo, descargarReciboPago } from '../../lib/reciboPago';
import {
  aprobarComprobante,
  asegurarMimeBlob,
  esComprobantePdf,
  invalidarComprobantesQueries,
  listarComprobantesGestion,
  obtenerBlobArchivoComprobante,
  rechazarComprobante,
  type ComprobanteGestionItem,
  type EstadoComprobante,
} from '../../services/comprobantes.service';
import { useToastStore } from '../../store/toastStore';
import { formatearTamanoArchivo } from '../../utils/prepararArchivoAdjunto';

const PdfViewerModal = lazy(() =>
  import('../PdfViewerModal').then((m) => ({ default: m.PdfViewerModal })),
);

function descargarComprobante(url: string, nombreOriginal: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreOriginal || 'comprobante';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

interface CuentaFinancieraOpcion {
  id: number;
  nombre: string;
  tipo: 'CAJA_EFECTIVO' | 'BANCO';
  activa?: boolean;
}

interface PanelComprobantesTesoreriaProps {
  unidadIdFiltro?: number;
  puedeCobrar: boolean;
  busquedaInicial?: string;
  onPagoAprobado?: () => void;
}

const ESTADO_BADGE: Record<
  EstadoComprobante,
  { label: string; cls: string; icon: React.ReactNode }
> = {
  PENDIENTE: {
    label: 'Pendiente',
    cls: 's-badge-warn',
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  APROBADO: {
    label: 'Aprobado',
    cls: 's-badge-ok',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  RECHAZADO: {
    label: 'Rechazado',
    cls: 's-badge-err',
    icon: <XCircle className="w-3.5 h-3.5" />,
  },
};

export const PanelComprobantesTesoreria: React.FC<PanelComprobantesTesoreriaProps> = ({
  unidadIdFiltro,
  puedeCobrar,
  busquedaInicial,
  onPagoAprobado,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [filtroEstado, setFiltroEstado] = useState<EstadoComprobante | 'TODOS'>('PENDIENTE');
  const [busqueda, setBusqueda] = useState(() => busquedaInicial ?? '');
  const [seleccionado, setSeleccionado] = useState<ComprobanteGestionItem | null>(null);

  useEffect(() => {
    if (busquedaInicial) {
      setFiltroEstado('PENDIENTE');
      setBusqueda(busquedaInicial);
    }
  }, [busquedaInicial]);

  // Estado del visor de archivo adjunto
  const [archivoBlob, setArchivoBlob] = useState<Blob | null>(null);
  const [archivoUrl, setArchivoUrl] = useState<string | null>(null);
  const [cargandoArchivo, setCargandoArchivo] = useState(false);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  const [errorImagen, setErrorImagen] = useState(false);
  const [reintentoArchivo, setReintentoArchivo] = useState(0);
  const [vistaAmpliada, setVistaAmpliada] = useState(false);
  const [zoomImagen, setZoomImagen] = useState(1);

  // Estado del formulario de aprobación / rechazo
  const [cuentaId, setCuentaId] = useState<string>('');
  const [montoAprobado, setMontoAprobado] = useState<string>('');
  const [fechaPagoAprobacion, setFechaPagoAprobacion] = useState<string>('');
  const [referencia, setReferencia] = useState<string>('');
  const [observaciones, setObservaciones] = useState<string>('');
  const [cargosMarcados, setCargosMarcados] = useState<number[]>([]);
  const [modoRechazo, setModoRechazo] = useState(false);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [procesando, setProcesando] = useState(false);

  const comprobantesQuery = useQuery({
    queryKey: ['comprobantes-gestion', filtroEstado, unidadIdFiltro ?? 'ALL'],
    staleTime: 15_000,
    queryFn: () =>
      listarComprobantesGestion({
        estado: filtroEstado,
        unidadId: unidadIdFiltro,
      }),
  });

  const cuentasQuery = useQuery({
    queryKey: ['tesoreria-cuentas-para-comprobantes'],
    enabled: puedeCobrar && seleccionado?.estado === 'PENDIENTE',
    staleTime: 60_000,
    queryFn: async () => {
      const res = await api.get('/tesoreria/cuentas?ambito=cobranzas');
      const lista = Array.isArray(res.data) ? (res.data as CuentaFinancieraOpcion[]) : [];
      return lista.filter((c) => c.activa !== false);
    },
  });

  const cuentasOrdenadas = useMemo(() => {
    const lista = cuentasQuery.data ?? [];
    return lista
      .filter((c) => c.tipo === 'BANCO')
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [cuentasQuery.data]);

  // Inicializar formulario al abrir un comprobante
  useEffect(() => {
    setVistaAmpliada(false);
    setZoomImagen(1);

    if (!seleccionado) {
      setModoRechazo(false);
      setMotivoRechazo('');
      return;
    }

    setMontoAprobado(String(seleccionado.montoInformado));
    setFechaPagoAprobacion(
      seleccionado.fechaTransferencia ? String(seleccionado.fechaTransferencia).slice(0, 10) : hoyArgentinaIso(),
    );
    setReferencia(seleccionado.referencia ?? '');
    setObservaciones(seleccionado.observaciones ?? '');
    setModoRechazo(false);
    setMotivoRechazo('');

    // Preseleccionar cargos sugeridos (si existen) o los más antiguos pendientes
    const sugeridos = seleccionado.cargosDisponibles
      .filter((c) => c.sugerido)
      .map((c) => c.id);
    setCargosMarcados(sugeridos);
  }, [seleccionado]);

  const seleccionadoId = seleccionado?.id ?? null;
  const seleccionadoMime = seleccionado?.archivo.mimeType ?? '';

  // Cargar el archivo adjunto con ciclo de vida único para el ObjectURL
  useEffect(() => {
    if (seleccionadoId === null) {
      setArchivoBlob(null);
      setArchivoUrl(null);
      setErrorArchivo(null);
      setErrorImagen(false);
      setCargandoArchivo(false);
      return;
    }

    let activo = true;
    let urlCreada: string | null = null;
    setCargandoArchivo(true);
    setErrorArchivo(null);
    setErrorImagen(false);
    setArchivoBlob(null);
    setArchivoUrl(null);

    void obtenerBlobArchivoComprobante(seleccionadoId)
      .then((blob) => {
        if (!activo) return;
        const blobTipado = asegurarMimeBlob(blob, seleccionadoMime);
        urlCreada = URL.createObjectURL(blobTipado);
        setArchivoBlob(blobTipado);
        setArchivoUrl(urlCreada);
      })
      .catch((err) => {
        if (!activo) return;
        setErrorArchivo(traducirErrorAmigable(err));
      })
      .finally(() => {
        if (activo) setCargandoArchivo(false);
      });

    return () => {
      activo = false;
      if (urlCreada) URL.revokeObjectURL(urlCreada);
    };
  }, [seleccionadoId, seleccionadoMime, reintentoArchivo]);

  // Preseleccionar cuenta del evento (si existe) o primera cuenta bancaria disponible
  useEffect(() => {
    if (seleccionado?.estado !== 'PENDIENTE') return;
    if (cuentasOrdenadas.length === 0) {
      if (cuentaId) setCuentaId('');
      return;
    }
    const cuentaEventoId = seleccionado.pedidoEvento?.evento?.cuentaId;
    if (cuentaEventoId && cuentasOrdenadas.some((c) => c.id === cuentaEventoId)) {
      if (String(cuentaEventoId) !== cuentaId) setCuentaId(String(cuentaEventoId));
      return;
    }
    if (!cuentasOrdenadas.some((c) => String(c.id) === cuentaId)) {
      setCuentaId(String(cuentasOrdenadas[0].id));
    }
  }, [seleccionado, cuentasOrdenadas, cuentaId]);

  const montoAprobadoNum = useMemo(() => {
    const n = Number(montoAprobado.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }, [montoAprobado]);

  // Distribución greedy de montoAprobado entre los cargos marcados
  const distribucionImputaciones = useMemo(() => {
    if (!seleccionado || montoAprobadoNum <= 0) {
      return { imputaciones: [] as Array<{ cargoId: number; monto: number }>, excedente: 0 };
    }
    let restanteCts = Math.round(montoAprobadoNum * 100);
    const imputaciones: Array<{ cargoId: number; monto: number }> = [];
    for (const c of seleccionado.cargosDisponibles) {
      if (!cargosMarcados.includes(c.id) || restanteCts <= 0) continue;
      const saldoCts = Math.round(c.saldoPendiente * 100);
      if (saldoCts <= 0) continue;
      const aplicarCts = Math.min(restanteCts, saldoCts);
      imputaciones.push({ cargoId: c.id, monto: aplicarCts / 100 });
      restanteCts -= aplicarCts;
    }
    return { imputaciones, excedente: Math.max(0, restanteCts / 100) };
  }, [seleccionado, cargosMarcados, montoAprobadoNum]);

  const handleAprobar = async () => {
    if (!seleccionado) return;
    if (montoAprobadoNum <= 0) {
      mostrarToast('Ingresá un monto aprobado válido.', 'error');
      return;
    }

    setProcesando(true);
    try {
      const res = await aprobarComprobante(seleccionado.id, {
        cuentaId: cuentaId ? Number(cuentaId) : undefined,
        montoAprobado: montoAprobadoNum,
        fechaPago: fechaPagoAprobacion || undefined,
        referenciaComprobante: referencia.trim() || undefined,
        observaciones: observaciones.trim() || undefined,
        imputaciones: distribucionImputaciones.imputaciones,
      });
      invalidarComprobantesQueries(queryClient);
      onPagoAprobado?.();
      const fueEvento = Boolean(seleccionado.pedidoEventoId);
      setSeleccionado(null);
      if (fueEvento) {
        mostrarToast(
          `Transferencia de evento por ${formatearMoneda(seleccionado.pedidoEvento?.total ?? montoAprobadoNum)} aprobada y acreditada.`,
        );
      } else {
        avisarCobroConRecibo(
          `Comprobante aprobado y pago de ${formatearMoneda(montoAprobadoNum)} acreditado.`,
          res?.pago?.id,
        );
      }
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setProcesando(false);
    }
  };

  const handleRechazar = async () => {
    if (!seleccionado) return;
    const motivo = motivoRechazo.trim();
    if (motivo.length < 3) {
      mostrarToast('Indicá brevemente el motivo del rechazo (mín. 3 caracteres).', 'error');
      return;
    }

    setProcesando(true);
    try {
      await rechazarComprobante(seleccionado.id, motivo);
      invalidarComprobantesQueries(queryClient);
      setSeleccionado(null);
      mostrarToast('Comprobante rechazado y notificado a la familia.');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setProcesando(false);
    }
  };

  const itemsTodos = comprobantesQuery.data?.items ?? [];
  const items = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    if (!q) return itemsTodos;
    return itemsTodos.filter((c) => {
      const texto = `${c.titular.apellido} ${c.titular.nombre} ${c.titular.dni} ${c.referencia ?? ''} ${c.montoInformado}`;
      return normalizarTextoBusqueda(texto).includes(q);
    });
  }, [itemsTodos, busqueda]);
  const pendientesCount = comprobantesQuery.data?.pendientesCount ?? 0;

  const filtros: Array<{ id: EstadoComprobante | 'TODOS'; label: string }> = [
    { id: 'PENDIENTE', label: `Pendientes (${pendientesCount})` },
    { id: 'APROBADO', label: 'Aprobados' },
    { id: 'RECHAZADO', label: 'Rechazados' },
    { id: 'TODOS', label: 'Todos' },
  ];

  return (
    <div className="space-y-4">
      {/* Filtros de estado y búsqueda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {filtros.map((f) => {
            const activo = filtroEstado === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroEstado(f.id)}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                  activo
                    ? 'bg-brand text-white border-brand'
                    : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar apellido, DNI, ref. o monto..."
            className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl border border-rule bg-surface text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {comprobantesQuery.isPending ? (
        <div className="s-card rounded-2xl p-10 flex items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          <span>Cargando comprobantes…</span>
        </div>
      ) : comprobantesQuery.isError ? (
        <div className="s-card rounded-2xl p-6 text-center space-y-2.5">
          <p className="text-sm text-ink-2 font-semibold">
            {traducirErrorAmigable(comprobantesQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => void comprobantesQuery.refetch()}
            className="s-btn-sec min-h-[38px] px-4 rounded-xl text-xs font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center space-y-2">
          <Receipt className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
          <p className="text-base font-extrabold text-ink">
            {filtroEstado === 'PENDIENTE'
              ? 'No hay comprobantes pendientes de revisar'
              : 'No hay comprobantes con este filtro'}
          </p>
          <p className="text-sm text-ink-muted">
            Cuando una familia suba una transferencia desde Mi espacio, aparecerá acá lista para acreditar.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {items.map((comp) => {
            const badge = ESTADO_BADGE[comp.estado];
            return (
              <div
                key={comp.id}
                className="s-card rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}
                        >
                          {badge.icon}
                          <span>{badge.label}</span>
                        </span>
                        {comp.pedidoEvento && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand/10 text-brand">
                            Evento: {comp.pedidoEvento.evento.titulo}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-extrabold text-ink mt-1.5 truncate">
                        {comp.titular.apellido}, {comp.titular.nombre}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        DNI {comp.titular.dni}
                        {comp.titular.unidadNombre ? ` · ${comp.titular.unidadNombre}` : ''}
                        {comp.pedidoEvento ? ` · Pedido #${comp.pedidoEvento.id} (${comp.pedidoEvento.compradorNombre})` : ''}
                      </p>
                    </div>
                    <span className="text-lg font-extrabold text-brand s-tabular shrink-0">
                      {formatearMoneda(comp.montoInformado)}
                    </span>
                  </div>

                  <div className="s-panel rounded-xl p-2.5 text-xs text-ink-2 space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="text-ink-muted">Fecha transferencia:</span>
                      <strong className="text-ink">{formatearFecha(comp.fechaTransferencia)}</strong>
                    </div>
                    {comp.referencia && (
                      <div className="flex justify-between gap-2">
                        <span className="text-ink-muted">Referencia:</span>
                        <strong className="text-ink truncate">{comp.referencia}</strong>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <span className="text-ink-muted">Adjunto:</span>
                      <span className="truncate font-semibold">
                        {comp.archivo.nombreOriginal} ({formatearTamanoArchivo(comp.archivo.tamanoBytes)})
                      </span>
                    </div>
                  </div>

                  {comp.estado === 'RECHAZADO' && comp.motivoRechazo && (
                    <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                      Motivo: {comp.motivoRechazo}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-rule">
                  <span className="text-[11px] text-ink-muted">
                    Enviado {formatearFechaHora(comp.createdAt)}
                  </span>
                  <div className="flex items-center gap-2">
                    {comp.pagoId && (
                      <button
                        type="button"
                        onClick={() => void descargarReciboPago(comp.pagoId!)}
                        className="s-btn-sec min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-ink-muted" />
                        <span>Recibo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSeleccionado(comp)}
                      className={`${
                        comp.estado === 'PENDIENTE' && puedeCobrar ? 's-btn-tonal' : 's-btn-sec'
                      } min-h-[36px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>
                        {comp.estado === 'PENDIENTE' && puedeCobrar ? 'Revisar y aprobar' : 'Ver detalle'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drawer de revisión y acreditación */}
      <Drawer
        abierto={seleccionado !== null}
        onCerrar={() => {
          setVistaAmpliada(false);
          setSeleccionado(null);
        }}
        onEscape={vistaAmpliada ? () => setVistaAmpliada(false) : undefined}
        bloqueado={procesando}
        allowFullscreen={true}
        maxWidthClass="sm:max-w-2xl"
        bodyClassName={
          vistaAmpliada
            ? 'p-2.5 sm:p-4 space-y-0'
            : 'p-3.5 sm:p-6 space-y-4 sm:space-y-5'
        }
        titulo={
          seleccionado
            ? `${seleccionado.titular.apellido}, ${seleccionado.titular.nombre}`
            : ''
        }
        subtitulo={
          seleccionado
            ? `Transferencia informada por ${formatearMoneda(seleccionado.montoInformado)} · ${formatearFecha(seleccionado.fechaTransferencia)}`
            : undefined
        }
        footer={
          vistaAmpliada ? (
            <div className="w-full flex items-center justify-between gap-2">
              <span className="text-xs text-ink-muted truncate">
                {seleccionado?.archivo.nombreOriginal}
              </span>
              <button
                type="button"
                onClick={() => setVistaAmpliada(false)}
                className="s-btn-brand min-h-[42px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer shrink-0"
              >
                <Minimize2 className="w-4 h-4" />
                <span>Volver a la revisión</span>
              </button>
            </div>
          ) : seleccionado?.estado === 'PENDIENTE' && puedeCobrar ? (
            modoRechazo ? (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => setModoRechazo(false)}
                  className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[11px] text-sm cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={procesando || motivoRechazo.trim().length < 3}
                  onClick={() => void handleRechazar()}
                  className="s-btn-danger min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[11px] text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  {procesando && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirmar rechazo</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => setModoRechazo(true)}
                  className="min-h-[42px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-900 cursor-pointer disabled:opacity-50"
                >
                  <XCircle className="w-4 h-4" />
                  <span>Rechazar</span>
                </button>
                <button
                  type="button"
                  disabled={
                    procesando ||
                    montoAprobadoNum <= 0 ||
                    cuentasQuery.isPending ||
                    cuentasOrdenadas.length === 0 ||
                    !cuentaId
                  }
                  onClick={() => void handleAprobar()}
                  className="s-btn-brand min-h-[42px] px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {procesando ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>Aprobar y registrar pago</span>
                </button>
              </div>
            )
          ) : undefined
        }
      >
        {seleccionado && (
          <div className={vistaAmpliada ? '' : 'space-y-4 sm:space-y-5'}>
            {/* Visor de comprobante compatible con mobile (canvas PDF.js para PDF y zoom/scroll para imágenes) */}
            {cargandoArchivo ? (
              <div className="s-panel rounded-2xl h-48 flex items-center justify-center gap-2 text-sm text-ink-muted">
                <Loader2 className="w-5 h-5 animate-spin text-brand" />
                <span>Cargando comprobante…</span>
              </div>
            ) : errorArchivo ? (
              <div className="s-panel rounded-2xl p-4 space-y-2.5">
                <div className="p-3 rounded-xl s-badge-err text-xs font-semibold">
                  {errorArchivo}
                </div>
                <button
                  type="button"
                  onClick={() => setReintentoArchivo((n) => n + 1)}
                  className="s-btn-sec min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Reintentar carga
                </button>
              </div>
            ) : archivoUrl ? (
              esComprobantePdf(seleccionado.archivo) ? (
                <Suspense
                  fallback={
                    <div className="s-panel rounded-2xl h-52 flex items-center justify-center gap-2 text-sm text-ink-muted">
                      <Loader2 className="w-5 h-5 animate-spin text-brand" />
                      <span>Preparando visor PDF…</span>
                    </div>
                  }
                >
                  <PdfViewerModal
                    url={archivoUrl}
                    blob={archivoBlob}
                    titulo={seleccionado.archivo.nombreOriginal}
                    subtitulo={formatearTamanoArchivo(seleccionado.archivo.tamanoBytes)}
                    embedded={true}
                    embeddedMaxHeightClass={
                      vistaAmpliada ? 'max-h-[74dvh] sm:max-h-[78dvh]' : 'max-h-[50dvh] sm:max-h-[58dvh]'
                    }
                    headerExtra={
                      <button
                        type="button"
                        onClick={() => setVistaAmpliada((v) => !v)}
                        title={vistaAmpliada ? 'Volver a vista con formulario' : 'Ampliar comprobante'}
                        aria-label={vistaAmpliada ? 'Reducir comprobante' : 'Ampliar comprobante'}
                        className="s-touch-icon px-2.5 rounded-xl bg-paper-2 hover:bg-surface text-ink font-bold text-xs inline-flex items-center gap-1.5 transition border border-rule cursor-pointer"
                      >
                        {vistaAmpliada ? (
                          <Minimize2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <Maximize2 className="w-4 h-4 shrink-0" />
                        )}
                        <span className="hidden sm:inline">
                          {vistaAmpliada ? 'Reducir' : 'Ampliar'}
                        </span>
                      </button>
                    }
                    onDescargar={() =>
                      descargarComprobante(archivoUrl, seleccionado.archivo.nombreOriginal)
                    }
                  />
                </Suspense>
              ) : (
                <div
                  className={`bg-surface rounded-2xl w-full flex flex-col overflow-hidden border border-rule text-ink ${
                    vistaAmpliada ? 'max-h-[74dvh] sm:max-h-[78dvh]' : 'max-h-[52dvh] sm:max-h-[58dvh]'
                  }`}
                >
                  <div className="p-2.5 sm:p-3 border-b border-rule flex flex-wrap items-center justify-between gap-2 bg-paper-2 shrink-0">
                    <div className="min-w-0 flex items-center gap-2 flex-1">
                      <div className="w-8 h-8 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold text-ink truncate">
                          {seleccionado.archivo.nombreOriginal}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          {formatearTamanoArchivo(seleccionado.archivo.tamanoBytes)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                      <div className="flex items-center bg-paper-3 border border-rule rounded-xl p-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setZoomImagen((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))
                          }
                          disabled={zoomImagen <= 0.75}
                          title="Alejar"
                          aria-label="Alejar imagen"
                          className="s-touch-icon rounded-lg text-ink-2 hover:bg-surface disabled:opacity-40 transition cursor-pointer"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomImagen(1)}
                          title="Restablecer zoom"
                          aria-label={`Zoom ${Math.round(zoomImagen * 100)}%. Restablecer al 100%`}
                          className="s-touch-icon px-2 rounded-lg text-xs font-bold text-ink hover:bg-surface cursor-pointer"
                        >
                          {Math.round(zoomImagen * 100)}%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setZoomImagen((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))
                          }
                          disabled={zoomImagen >= 2.5}
                          title="Acercar"
                          aria-label="Acercar imagen"
                          className="s-touch-icon rounded-lg text-ink-2 hover:bg-surface disabled:opacity-40 transition cursor-pointer"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setVistaAmpliada((v) => !v)}
                        title={vistaAmpliada ? 'Volver a vista con formulario' : 'Ampliar comprobante'}
                        aria-label={vistaAmpliada ? 'Reducir comprobante' : 'Ampliar comprobante'}
                        className="s-touch-icon px-2.5 rounded-xl bg-paper-2 hover:bg-surface text-ink font-bold text-xs inline-flex items-center gap-1.5 transition border border-rule cursor-pointer"
                      >
                        {vistaAmpliada ? (
                          <Minimize2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <Maximize2 className="w-4 h-4 shrink-0" />
                        )}
                        <span className="hidden sm:inline">
                          {vistaAmpliada ? 'Reducir' : 'Ampliar'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          descargarComprobante(archivoUrl, seleccionado.archivo.nombreOriginal)
                        }
                        title="Descargar comprobante"
                        aria-label="Descargar comprobante"
                        className="s-btn-brand s-touch-icon sm:px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-4 h-4 shrink-0" />
                        <span className="hidden sm:inline">Descargar</span>
                      </button>
                    </div>
                  </div>

                  <div
                    className="flex-1 min-h-0 overflow-auto bg-paper-3 p-2.5 sm:p-3.5 touch-manipulation"
                    style={{ WebkitOverflowScrolling: 'touch' }}
                  >
                    {errorImagen ? (
                      <div className="min-h-[200px] flex flex-col items-center justify-center gap-2.5 p-4 text-center">
                        <AlertTriangle className="w-7 h-7 text-brand" />
                        <p className="text-xs font-bold text-ink">
                          No se pudo mostrar la imagen del comprobante en pantalla.
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            descargarComprobante(archivoUrl, seleccionado.archivo.nombreOriginal)
                          }
                          className="s-btn-brand min-h-[38px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Descargar archivo</span>
                        </button>
                      </div>
                    ) : (
                      <div
                        className="mx-auto"
                        style={{
                          width: `${Math.round(zoomImagen * 100)}%`,
                          maxWidth: zoomImagen > 1 ? 'none' : '100%',
                        }}
                      >
                        <img
                          src={archivoUrl}
                          alt="Comprobante de transferencia"
                          onError={() => setErrorImagen(true)}
                          className="block w-full h-auto rounded-xl border border-rule bg-white shadow-sm"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )
            ) : null}

            {!vistaAmpliada && (
              <>
                {seleccionado.observaciones && (
                  <div className="s-panel rounded-xl p-3 text-xs text-ink-2">
                    <span className="font-bold text-ink-muted block mb-0.5">
                      Observaciones de la familia:
                    </span>
                    {seleccionado.observaciones}
                  </div>
                )}

                {/* Formulario de aprobación o rechazo */}
                {seleccionado.estado === 'PENDIENTE' && puedeCobrar ? (
                  modoRechazo ? (
                    <div className="space-y-3 p-4 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20">
                      <p className="text-sm font-extrabold text-rose-700 dark:text-rose-300">
                        Rechazar comprobante
                      </p>
                      <Textarea
                        label="Motivo del rechazo *"
                        placeholder="Ej. La captura está borrosa, no se ve el importe o todavía no impactó en la cuenta bancaria."
                        value={motivoRechazo}
                        onChange={(e) => setMotivoRechazo(e.target.value)}
                        rows={3}
                        maxLength={300}
                      />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {cuentasQuery.isSuccess && cuentasOrdenadas.length === 0 && (
                        <p
                          role="alert"
                          className="s-badge-warn rounded-xl px-3.5 py-2.5 text-xs font-semibold"
                        >
                          Agregá una cuenta bancaria activa para aprobar transferencias.
                        </p>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Select
                          label="Cuenta bancaria destino"
                          value={cuentaId}
                          onChange={(e) => setCuentaId(e.target.value)}
                          disabled={cuentasQuery.isSuccess && cuentasOrdenadas.length === 0}
                        >
                          {cuentasOrdenadas.length === 0 && (
                            <option value="">Sin cuentas bancarias activas</option>
                          )}
                          {cuentasOrdenadas.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre} (Banco)
                            </option>
                          ))}
                        </Select>

                        <Input
                          label="Monto acreditado ($)"
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={
                            seleccionado.pedidoEvento
                              ? String(seleccionado.pedidoEvento.total)
                              : montoAprobado
                          }
                          readOnly={Boolean(seleccionado.pedidoEvento)}
                          disabled={Boolean(seleccionado.pedidoEvento)}
                          onChange={(e) => setMontoAprobado(e.target.value)}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <Input
                          label="Fecha de acreditación"
                          type="date"
                          max={hoyArgentinaIso()}
                          value={fechaPagoAprobacion}
                          onChange={(e) => setFechaPagoAprobacion(e.target.value)}
                        />
                        <Input
                          label="Referencia / N° operación"
                          value={referencia}
                          onChange={(e) => setReferencia(e.target.value)}
                          maxLength={100}
                        />
                      </div>

                      <Input
                        label="Observaciones del recibo"
                        value={observaciones}
                        onChange={(e) => setObservaciones(e.target.value)}
                        maxLength={500}
                      />

                      {/* Selección de cuotas a imputar (solo comprobantes de cuotas) */}
                      {seleccionado.pedidoEvento ? (
                        <div className="s-panel rounded-xl p-3 text-xs text-ink-2 space-y-1">
                          <span className="font-extrabold text-brand block">
                            Transferencia de pedido de evento #{seleccionado.pedidoEvento.id}
                          </span>
                          <p>
                            Evento: <strong>{seleccionado.pedidoEvento.evento.titulo}</strong> ·
                            Comprador: <strong>{seleccionado.pedidoEvento.compradorNombre}</strong> ·
                            Total: <strong>{formatearMoneda(seleccionado.pedidoEvento.total)}</strong>
                          </p>
                          <p className="text-ink-muted">
                            Al aprobar, el pedido pasa a PAGADO y se acredita el ingreso en la cuenta bancaria seleccionada.
                          </p>
                        </div>
                      ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted inline-flex items-center gap-1.5">
                            <Landmark className="w-3.5 h-3.5 text-brand" />
                            <span>Cuotas a cancelar con esta transferencia</span>
                          </span>
                          {distribucionImputaciones.excedente > 0 && (
                            <span className="text-xs font-bold text-brand">
                              +{formatearMoneda(distribucionImputaciones.excedente)} a saldo a favor
                            </span>
                          )}
                        </div>

                        {seleccionado.cargosDisponibles.length === 0 ? (
                          <p className="text-xs text-ink-muted s-panel rounded-xl p-3">
                            No hay cuotas pendientes: el monto completo se acreditará como{' '}
                            <strong>Saldo a favor</strong> del miembro.
                          </p>
                        ) : (
                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {seleccionado.cargosDisponibles.map((cargo) => {
                              const marcado = cargosMarcados.includes(cargo.id);
                              const imputado = distribucionImputaciones.imputaciones.find(
                                (i) => i.cargoId === cargo.id,
                              );
                              return (
                                <label
                                  key={cargo.id}
                                  className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition ${
                                    marcado
                                      ? 'border-brand bg-brand/8 text-ink'
                                      : 'border-rule bg-paper text-ink-2 hover:bg-paper-2'
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={marcado}
                                      onChange={() =>
                                        setCargosMarcados((prev) =>
                                          prev.includes(cargo.id)
                                            ? prev.filter((id) => id !== cargo.id)
                                            : [...prev, cargo.id],
                                        )
                                      }
                                      className="w-4 h-4 accent-brand shrink-0"
                                    />
                                    <span className="min-w-0">
                                      <span className="font-bold block truncate">
                                        {cargo.conceptoNombre}
                                        {cargo.sugerido ? ' (sugerida)' : ''}
                                      </span>
                                      {cargo.usuarioId !== seleccionado.usuarioId && (
                                        <span className="text-[11px] text-ink-muted block truncate">
                                          Hermano/a: {cargo.miembroNombre}
                                        </span>
                                      )}
                                    </span>
                                  </span>
                                  <span className="text-right shrink-0 s-tabular">
                                    <strong className="block">
                                      {formatearMoneda(cargo.saldoPendiente)}
                                    </strong>
                                    {imputado && (
                                      <span className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold">
                                        Imputa {formatearMoneda(imputado.monto)}
                                      </span>
                                    )}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      )}
                    </div>
                  )
                ) : (
                  <div className="s-panel rounded-xl p-3.5 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-ink-muted">Estado:</span>
                      <strong className="text-ink">{ESTADO_BADGE[seleccionado.estado].label}</strong>
                    </div>
                    {seleccionado.revisadoPor && (
                      <div className="flex items-center justify-between">
                        <span className="text-ink-muted">Revisado por:</span>
                        <strong className="text-ink">
                          {seleccionado.revisadoPor.nombre} {seleccionado.revisadoPor.apellido}
                        </strong>
                      </div>
                    )}
                    {seleccionado.motivoRechazo && (
                      <p className="text-rose-700 dark:text-rose-300 font-semibold pt-1">
                        Motivo: {seleccionado.motivoRechazo}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
