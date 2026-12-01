import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileDown,
  FileText,
  Landmark,
  Loader2,
  Receipt,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { Drawer } from '../ui/Drawer';
import { Input, Select, Textarea } from '../ui/Input';
import {
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { avisarCobroConRecibo, descargarReciboPago } from '../../lib/reciboPago';
import {
  aprobarComprobante,
  invalidarComprobantesQueries,
  listarComprobantesGestion,
  obtenerBlobArchivoComprobante,
  rechazarComprobante,
  type ComprobanteGestionItem,
  type EstadoComprobante,
} from '../../services/comprobantes.service';
import { useToastStore } from '../../store/toastStore';
import { formatearTamanoArchivo } from '../../utils/prepararArchivoAdjunto';

interface CuentaFinancieraOpcion {
  id: number;
  nombre: string;
  tipo: 'CAJA_EFECTIVO' | 'BANCO';
  activa?: boolean;
}

interface PanelComprobantesTesoreriaProps {
  unidadIdFiltro?: number;
  puedeCobrar: boolean;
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
  onPagoAprobado,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [filtroEstado, setFiltroEstado] = useState<EstadoComprobante | 'TODOS'>('PENDIENTE');
  const [seleccionado, setSeleccionado] = useState<ComprobanteGestionItem | null>(null);

  // Estado del visor de archivo adjunto
  const [archivoUrl, setArchivoUrl] = useState<string | null>(null);
  const [cargandoArchivo, setCargandoArchivo] = useState(false);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);

  // Estado del formulario de aprobación / rechazo
  const [cuentaId, setCuentaId] = useState<string>('');
  const [montoAprobado, setMontoAprobado] = useState<string>('');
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
      const res = await api.get('/tesoreria/cuentas');
      const lista = Array.isArray(res.data) ? (res.data as CuentaFinancieraOpcion[]) : [];
      return lista.filter((c) => c.activa !== false);
    },
  });

  const cuentasOrdenadas = useMemo(() => {
    const lista = cuentasQuery.data ?? [];
    return [...lista].sort((a, b) => {
      if (a.tipo === b.tipo) return a.nombre.localeCompare(b.nombre, 'es');
      return a.tipo === 'BANCO' ? -1 : 1;
    });
  }, [cuentasQuery.data]);

  // Inicializar formulario al abrir un comprobante
  useEffect(() => {
    if (!seleccionado) {
      setArchivoUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setErrorArchivo(null);
      setModoRechazo(false);
      setMotivoRechazo('');
      return;
    }

    setMontoAprobado(String(seleccionado.montoInformado));
    setReferencia(seleccionado.referencia ?? '');
    setObservaciones(seleccionado.observaciones ?? '');
    setModoRechazo(false);
    setMotivoRechazo('');

    // Preseleccionar cargos sugeridos (si existen) o los más antiguos pendientes
    const sugeridos = seleccionado.cargosDisponibles
      .filter((c) => c.sugerido)
      .map((c) => c.id);
    setCargosMarcados(sugeridos);

    let activo = true;
    setCargandoArchivo(true);
    setErrorArchivo(null);
    void obtenerBlobArchivoComprobante(seleccionado.id)
      .then((blob) => {
        if (!activo) return;
        const url = URL.createObjectURL(blob);
        setArchivoUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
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
    };
  }, [seleccionado]);

  // Preseleccionar primera cuenta bancaria disponible
  useEffect(() => {
    if (seleccionado?.estado !== 'PENDIENTE') return;
    if (cuentasOrdenadas.length > 0 && !cuentasOrdenadas.some((c) => String(c.id) === cuentaId)) {
      setCuentaId(String(cuentasOrdenadas[0].id));
    }
  }, [seleccionado, cuentasOrdenadas, cuentaId]);

  // Limpiar ObjectURL al desmontar
  useEffect(() => {
    return () => {
      if (archivoUrl) URL.revokeObjectURL(archivoUrl);
    };
  }, [archivoUrl]);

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
        referenciaComprobante: referencia.trim() || undefined,
        observaciones: observaciones.trim() || undefined,
        imputaciones: distribucionImputaciones.imputaciones,
      });
      invalidarComprobantesQueries(queryClient);
      onPagoAprobado?.();
      setSeleccionado(null);
      avisarCobroConRecibo(
        `Comprobante aprobado y pago de ${formatearMoneda(montoAprobadoNum)} acreditado.`,
        res?.pago?.id,
      );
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

  const items = comprobantesQuery.data?.items ?? [];
  const pendientesCount = comprobantesQuery.data?.pendientesCount ?? 0;

  const filtros: Array<{ id: EstadoComprobante | 'TODOS'; label: string }> = [
    { id: 'PENDIENTE', label: `Pendientes (${pendientesCount})` },
    { id: 'APROBADO', label: 'Aprobados' },
    { id: 'RECHAZADO', label: 'Rechazados' },
    { id: 'TODOS', label: 'Todos' },
  ];

  return (
    <div className="space-y-4">
      {/* Filtros de estado */}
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
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}
                      >
                        {badge.icon}
                        <span>{badge.label}</span>
                      </span>
                      <h3 className="text-base font-extrabold text-ink mt-1.5 truncate">
                        {comp.titular.apellido}, {comp.titular.nombre}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        DNI {comp.titular.dni}
                        {comp.titular.unidadNombre ? ` · ${comp.titular.unidadNombre}` : ''}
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
                        className="s-btn-sec min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-brand" />
                        <span>Recibo</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSeleccionado(comp)}
                      className={`${
                        comp.estado === 'PENDIENTE' && puedeCobrar ? 's-btn-brand' : 's-btn-sec'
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
        onCerrar={() => setSeleccionado(null)}
        bloqueado={procesando}
        maxWidthClass="sm:max-w-2xl"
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
          seleccionado?.estado === 'PENDIENTE' && puedeCobrar ? (
            modoRechazo ? (
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={procesando}
                  onClick={() => setModoRechazo(false)}
                  className="s-btn-sec min-h-[42px] px-4 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Volver
                </button>
                <button
                  type="button"
                  disabled={procesando || motivoRechazo.trim().length < 3}
                  onClick={() => void handleRechazar()}
                  className="min-h-[42px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2 bg-rose-600 text-white hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                >
                  {procesando && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Confirmar rechazo</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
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
                  disabled={procesando || montoAprobadoNum <= 0}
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
          <div className="space-y-5">
            {/* Visor de comprobante */}
            <div className="s-panel rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted inline-flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-brand" />
                  <span className="truncate">{seleccionado.archivo.nombreOriginal}</span>
                </span>
                {archivoUrl && (
                  <a
                    href={archivoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    download={seleccionado.archivo.nombreOriginal}
                    className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Abrir / Descargar</span>
                  </a>
                )}
              </div>

              {cargandoArchivo ? (
                <div className="h-48 flex items-center justify-center gap-2 text-sm text-ink-muted">
                  <Loader2 className="w-5 h-5 animate-spin text-brand" />
                  <span>Cargando comprobante…</span>
                </div>
              ) : errorArchivo ? (
                <div className="p-4 rounded-xl s-badge-err text-xs font-semibold">
                  {errorArchivo}
                </div>
              ) : archivoUrl ? (
                seleccionado.archivo.mimeType === 'application/pdf' ? (
                  <iframe
                    src={archivoUrl}
                    title="Vista previa PDF del comprobante"
                    className="w-full h-80 rounded-xl border border-rule bg-surface"
                  />
                ) : (
                  <img
                    src={archivoUrl}
                    alt="Comprobante de transferencia"
                    className="w-full max-h-96 object-contain rounded-xl border border-rule bg-surface"
                  />
                )
              ) : null}
            </div>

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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Select
                      label="Cuenta bancaria destino"
                      value={cuentaId}
                      onChange={(e) => setCuentaId(e.target.value)}
                    >
                      {cuentasOrdenadas.length === 0 && (
                        <option value="">Cuenta bancaria por defecto</option>
                      )}
                      {cuentasOrdenadas.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nombre} ({c.tipo === 'BANCO' ? 'Banco' : 'Efectivo'})
                        </option>
                      ))}
                    </Select>

                    <Input
                      label="Monto acreditado ($)"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={montoAprobado}
                      onChange={(e) => setMontoAprobado(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      label="Referencia / N° operación"
                      value={referencia}
                      onChange={(e) => setReferencia(e.target.value)}
                      maxLength={100}
                    />
                    <Input
                      label="Observaciones del recibo"
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      maxLength={500}
                    />
                  </div>

                  {/* Selección de cuotas a imputar */}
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
          </div>
        )}
      </Drawer>
    </div>
  );
};
