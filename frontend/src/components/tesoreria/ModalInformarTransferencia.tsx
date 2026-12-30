import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { cargosSugeridosParaPagar, hoyArgentinaIso } from '../../lib/cuotas';
import { Drawer } from '../ui/Drawer';
import { Input, Textarea } from '../ui/Input';
import {
  formatearFecha,
  formatearMoneda,
  obtenerHoyLocalISO,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  informarComprobante,
  invalidarComprobantesQueries,
  obtenerDatosParaPagar,
  type CargoParaPagar,
} from '../../services/comprobantes.service';
import { useToastStore } from '../../store/toastStore';
import {
  formatearTamanoArchivo,
  prepararArchivoAdjunto,
  type ArchivoAdjuntoPreparado,
} from '../../utils/prepararArchivoAdjunto';

export interface DatosInicialesTransferencia {
  montoInformado?: number;
  fechaTransferencia?: string;
  referencia?: string | null;
  observaciones?: string | null;
  cargosIds?: number[];
  pedidoEventoId?: number;
  pedidoEventoTitulo?: string;
  pedidoEventoCuentaPago?: {
    id: number;
    nombre: string;
    alias: string | null;
    cbu: string | null;
    titular: string | null;
  } | null;
}

interface ModalInformarTransferenciaProps {
  abierto: boolean;
  onCerrar: () => void;
  onEnviado?: () => void;
  datosIniciales?: DatosInicialesTransferencia | null;
}

export const ModalInformarTransferencia: React.FC<ModalInformarTransferenciaProps> = ({
  abierto,
  onCerrar,
  onEnviado,
  datosIniciales = null,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const inputFileRef = useRef<HTMLInputElement>(null);

  const [cargosSeleccionados, setCargosSeleccionados] = useState<number[]>([]);
  const [pedidoEventoId, setPedidoEventoId] = useState<number | null>(null);
  const [monto, setMonto] = useState('');
  const [montoEditadoManual, setMontoEditadoManual] = useState(false);
  const [fechaTransferencia, setFechaTransferencia] = useState(obtenerHoyLocalISO());
  const [referencia, setReferencia] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [archivo, setArchivo] = useState<ArchivoAdjuntoPreparado | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const abiertoPrevRef = useRef(false);

  const datosQuery = useQuery({
    queryKey: ['datos-para-pagar'],
    enabled: abierto,
    staleTime: 0,
    queryFn: obtenerDatosParaPagar,
  });
  const cuentas = datosQuery.data?.cuentas ?? [];
  const cargos = useMemo(() => datosQuery.data?.cargos ?? [], [datosQuery.data]);
  const pedidosEventoPendientes = useMemo(
    () => datosQuery.data?.pedidosEventoPendientes ?? [],
    [datosQuery.data],
  );
  const pedidoEventoActivo = useMemo(
    () => pedidosEventoPendientes.find((p) => p.id === pedidoEventoId) ?? null,
    [pedidosEventoPendientes, pedidoEventoId],
  );
  const cuentaEventoMostrar =
    pedidoEventoActivo?.cuentaPago ??
    (datosIniciales?.pedidoEventoId === pedidoEventoId ? datosIniciales?.pedidoEventoCuentaPago : null) ??
    null;

  // Un grupo por miembro: primero quien está usando la app, después los hermanos.
  const cargosPorMiembro = useMemo(() => {
    const grupos = new Map<number, { nombre: string; esPropio: boolean; cargos: CargoParaPagar[] }>();
    for (const c of cargos) {
      const grupo = grupos.get(c.usuarioId) ?? { nombre: c.miembroNombre, esPropio: c.esPropio, cargos: [] };
      grupo.cargos.push(c);
      grupos.set(c.usuarioId, grupo);
    }
    return [...grupos.values()].sort((a, b) => Number(b.esPropio) - Number(a.esPropio));
  }, [cargos]);

  const sumar = (ids: number[]) => {
    const suma = cargos
      .filter((c) => ids.includes(c.id))
      .reduce((acc, c) => acc + c.saldoPendiente, 0);
    return suma > 0 ? String(Number(suma.toFixed(2))) : '';
  };

  const copiar = async (texto: string, nombre: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(`${nombre} copiado.`);
    } catch {
      mostrarToast(`No se pudo copiar. Anotá el ${nombre}: ${texto}`, 'error');
    }
  };

  // Primero se resetean/precargan campos al abrir; recién después se aplican cargos sugeridos.
  const sugerenciaAplicadaRef = useRef(false);
  useEffect(() => {
    const recienAbierto = abierto && !abiertoPrevRef.current;
    abiertoPrevRef.current = abierto;
    if (!abierto) {
      sugerenciaAplicadaRef.current = false;
      return;
    }
    if (!recienAbierto) return;
    setCargosSeleccionados([]);
    setPedidoEventoId(datosIniciales?.pedidoEventoId ?? null);
    if (datosIniciales?.montoInformado && datosIniciales.montoInformado > 0) {
      setMonto(String(datosIniciales.montoInformado));
      setMontoEditadoManual(true);
    } else {
      setMonto('');
      setMontoEditadoManual(false);
    }
    setFechaTransferencia(
      datosIniciales?.fechaTransferencia
        ? String(datosIniciales.fechaTransferencia).slice(0, 10)
        : hoyArgentinaIso(),
    );
    setReferencia(datosIniciales?.referencia ?? '');
    setObservaciones(datosIniciales?.observaciones ?? '');
    setArchivo(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [abierto, datosIniciales]);

  useEffect(() => {
    if (!abierto || sugerenciaAplicadaRef.current || !datosQuery.isSuccess || datosQuery.isFetching) {
      return;
    }
    sugerenciaAplicadaRef.current = true;
    if (datosIniciales?.pedidoEventoId) {
      setCargosSeleccionados([]);
      return;
    }
    const validosSet = new Set(cargos.map((c) => c.id));
    const preCargos = (datosIniciales?.cargosIds ?? []).filter((id) => validosSet.has(id));
    const iniciales = preCargos.length > 0 ? preCargos : cargosSugeridosParaPagar(cargos);
    setCargosSeleccionados(iniciales);
    setMonto((prev) => prev || sumar(iniciales));
  }, [abierto, datosQuery.isSuccess, datosQuery.isFetching, cargos, datosIniciales]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const toggleCargo = (cargoId: number) => {
    setCargosSeleccionados((prev) => {
      const next = prev.includes(cargoId)
        ? prev.filter((id) => id !== cargoId)
        : [...prev, cargoId];
      if (!montoEditadoManual) setMonto(sumar(next));
      return next;
    });
  };

  const handleSeleccionArchivo = async (file: File | undefined | null) => {
    if (!file) return;
    setProcesandoArchivo(true);
    try {
      const preparado = await prepararArchivoAdjunto(file);
      const nuevaPreviewUrl = preparado.mimeType.startsWith('image/')
        ? URL.createObjectURL(file)
        : null;
      setArchivo(preparado);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nuevaPreviewUrl;
      });
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'No se pudo cargar el archivo seleccionado.',
        'error',
      );
    } finally {
      setProcesandoArchivo(false);
      if (inputFileRef.current) inputFileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const montoNum = Number(monto.replace(',', '.'));
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      mostrarToast('Ingresá un monto transferido mayor a cero.', 'error');
      return;
    }
    if (!fechaTransferencia) {
      mostrarToast('Indicá la fecha de la transferencia.', 'error');
      return;
    }
    if (!archivo) {
      mostrarToast('Adjuntá la captura o el PDF del comprobante.', 'error');
      return;
    }

    setEnviando(true);
    try {
      await informarComprobante({
        ...(pedidoEventoId ? { pedidoEventoId } : {}),
        montoInformado: Number(montoNum.toFixed(2)),
        fechaTransferencia,
        referencia: referencia.trim() || null,
        observaciones: observaciones.trim() || null,
        cargosIds: pedidoEventoId ? [] : cargosSeleccionados,
        archivo: {
          nombreOriginal: archivo.nombreOriginal,
          mimeType: archivo.mimeType,
          contenidoBase64: archivo.contenidoBase64,
        },
      });
      invalidarComprobantesQueries(queryClient);
      mostrarToast(
        pedidoEventoId
          ? 'Comprobante del evento enviado para revisión.'
          : 'Comprobante enviado. Tesorería lo revisará para acreditar el pago.',
      );
      onEnviado?.();
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      bloqueado={enviando || procesandoArchivo}
      titulo={
        <span className="inline-flex items-center gap-2">
          <UploadCloud className="w-5 h-5 text-brand" />
          <span>Informar transferencia</span>
        </span>
      }
      subtitulo="Subí la captura o PDF del comprobante para que Tesorería acredite tu pago y genere el recibo."
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={enviando}
            onClick={onCerrar}
            className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[11px] text-sm cursor-pointer disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="form-informar-transferencia"
            disabled={enviando || procesandoArchivo || !archivo}
            className="s-btn-brand min-h-[44px] px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Enviar comprobante</span>
          </button>
        </div>
      }
    >
      <form
        id="form-informar-transferencia"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        {datosQuery.isLoading && (
          <p className="text-sm text-ink-muted inline-flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-brand" />
            <span>Cargando tus cuotas…</span>
          </p>
        )}
        {datosQuery.isError && (
          <p role="alert" className="s-badge-warn rounded-xl p-3 text-sm">
            No se pudieron cargar tus cuotas. Podés enviar el comprobante igual: Tesorería lo asigna.
          </p>
        )}

        {pedidoEventoId && (
          <div className="s-panel rounded-2xl p-3.5 text-sm border-brand/30 bg-brand/5 flex items-center justify-between gap-2">
            <div className="space-y-1 min-w-0">
              <div className="text-xs font-extrabold uppercase tracking-wider text-brand">
                Pago de pedido de evento
              </div>
              <div className="font-bold text-ink truncate">
                {pedidoEventoActivo?.eventoTitulo ?? datosIniciales?.pedidoEventoTitulo ?? `Pedido #${pedidoEventoId}`}
                {pedidoEventoActivo?.compradorNombre ? ` · ${pedidoEventoActivo.compradorNombre}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPedidoEventoId(null)}
              className="text-xs font-bold text-brand hover:underline shrink-0 cursor-pointer"
            >
              Cambiar a cuotas
            </button>
          </div>
        )}

        {!pedidoEventoId && pedidosEventoPendientes.length > 0 && (
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
              ¿Pagás un pedido de evento? (opcional)
            </label>
            <select
              value={pedidoEventoId ?? ''}
              onChange={(e) => {
                const val = Number(e.target.value) || null;
                setPedidoEventoId(val);
                if (val) {
                  setCargosSeleccionados([]);
                  const p = pedidosEventoPendientes.find((x) => x.id === val);
                  if (p && p.total > 0) setMonto(String(p.total));
                }
              }}
              className="s-input w-full min-h-[42px] px-3 rounded-xl text-sm"
            >
              <option value="">No, pago de cuotas / saldo</option>
              {pedidosEventoPendientes
                .filter((p) => !p.enRevision)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.eventoTitulo} — {p.compradorNombre} ({formatearMoneda(p.total)})
                  </option>
                ))}
            </select>
          </div>
        )}

        {pedidoEventoId && cuentaEventoMostrar && (
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              A dónde transferir (cuenta del evento)
            </h3>
            <div className="s-panel rounded-2xl p-3.5 space-y-2 text-sm">
              <p className="font-bold text-ink">{cuentaEventoMostrar.nombre}</p>
              {[
                { etiqueta: 'Alias', valor: cuentaEventoMostrar.alias },
                { etiqueta: 'CBU/CVU', valor: cuentaEventoMostrar.cbu },
              ].map(
                ({ etiqueta, valor }) =>
                  valor && (
                    <div key={etiqueta} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block text-xs text-ink-muted">{etiqueta}</span>
                        <span className="block font-bold text-ink s-tabular break-all">{valor}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => void copiar(valor, etiqueta)}
                        className="s-btn-sec min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Copy className="w-4 h-4" />
                        <span>Copiar</span>
                      </button>
                    </div>
                  ),
              )}
              {cuentaEventoMostrar.titular && (
                <p className="text-xs text-ink-muted">A nombre de {cuentaEventoMostrar.titular}</p>
              )}
            </div>
          </div>
        )}

        {!pedidoEventoId && cuentas.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              A dónde transferir
            </h3>
            {cuentas.map((c) => (
              <div key={c.id} className="s-panel rounded-2xl p-3.5 space-y-2 text-sm">
                <p className="font-bold text-ink">
                  {c.nombre}
                  {c.unidadNombre && (
                    <span className="font-semibold text-ink-muted"> · {c.unidadNombre}</span>
                  )}
                </p>
                {[
                  { etiqueta: 'Alias', valor: c.alias },
                  { etiqueta: 'CBU/CVU', valor: c.cbu },
                ].map(
                  ({ etiqueta, valor }) =>
                    valor && (
                      <div key={etiqueta} className="flex items-center justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block text-xs text-ink-muted">{etiqueta}</span>
                          <span className="block font-bold text-ink s-tabular break-all">{valor}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void copiar(valor, etiqueta)}
                          aria-label={`Copiar ${etiqueta} de ${c.nombre}`}
                          className="s-btn-sec min-h-[44px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Copy className="w-4 h-4" />
                          <span>Copiar</span>
                        </button>
                      </div>
                    ),
                )}
                {c.titular && <p className="text-xs text-ink-muted">A nombre de {c.titular}</p>}
              </div>
            ))}
          </div>
        )}

        {!pedidoEventoId && cargos.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
              Cuotas que estás abonando (opcional)
            </h3>
            {cargosPorMiembro.length > 1 && (
              <p className="text-[13px] text-ink-muted">
                Con una sola transferencia podés pagar también las cuotas de tus hermanos: marcalas acá.
              </p>
            )}
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {cargosPorMiembro.map((grupo) => (
                <div key={grupo.cargos[0].usuarioId} className="space-y-1.5">
                  {(cargosPorMiembro.length > 1 || !grupo.esPropio) && (
                    <p className="text-[13px] font-bold text-ink-2">{grupo.nombre}</p>
                  )}
                  {grupo.cargos.map((c) => {
                    const marcado = cargosSeleccionados.includes(c.id);
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-sm cursor-pointer transition ${
                          marcado
                            ? 'border-brand bg-brand/8 text-ink'
                            : 'border-rule bg-paper text-ink-2 hover:bg-paper-2'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={marcado}
                            onChange={() => toggleCargo(c.id)}
                            className="w-4 h-4 accent-brand shrink-0"
                          />
                          <span className="min-w-0">
                            <span className="block font-semibold truncate">{c.conceptoNombre}</span>
                            <span className="block text-xs text-ink-muted">
                              {c.enRevision
                                ? 'Ya informada, esperando revisión'
                                : c.fechaVencimiento
                                  ? `${c.vencido ? 'Venció' : 'Vence'} el ${formatearFecha(c.fechaVencimiento)}`
                                  : 'Sin vencimiento'}
                            </span>
                          </span>
                        </span>
                        <span className="font-extrabold s-tabular shrink-0">
                          {formatearMoneda(c.saldoPendiente)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Monto transferido ($)"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            placeholder="Ej. 15000"
            value={monto}
            onChange={(e) => {
              setMonto(e.target.value);
              setMontoEditadoManual(true);
            }}
            required
          />
          <Input
            label="Fecha de transferencia"
            type="date"
            value={fechaTransferencia}
            max={hoyArgentinaIso()}
            onChange={(e) => setFechaTransferencia(e.target.value)}
            required
          />
        </div>

        <Input
          label="N° de operación / referencia (opcional)"
          placeholder="Ej. últimos dígitos o alias desde el que transferiste"
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          maxLength={100}
        />

        {/* Adjunto */}
        <div className="space-y-2">
          <label className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
            Comprobante (foto o PDF) *
          </label>
          <input
            ref={inputFileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => void handleSeleccionArchivo(e.target.files?.[0])}
          />

          {!archivo ? (
            <button
              type="button"
              disabled={procesandoArchivo}
              onClick={() => inputFileRef.current?.click()}
              className="w-full rounded-2xl border-2 border-dashed border-rule hover:border-brand/60 bg-paper/60 hover:bg-paper-2 p-6 flex flex-col items-center justify-center gap-2 text-center cursor-pointer transition disabled:opacity-60"
            >
              {procesandoArchivo ? (
                <>
                  <Loader2 className="w-6 h-6 animate-spin text-brand" />
                  <span className="text-sm font-bold text-ink">Optimizando archivo…</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-7 h-7 text-brand" />
                  <span className="text-sm font-bold text-ink">
                    Tocá para elegir foto o PDF
                  </span>
                  <span className="text-xs text-ink-muted">
                    JPG, PNG, WebP (se comprime automáticamente) o PDF hasta 2 MB
                  </span>
                </>
              )}
            </button>
          ) : (
            <div className="s-panel rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
                    {archivo.mimeType === 'application/pdf' ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <ImageIcon className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink truncate">{archivo.nombreOriginal}</p>
                    <p className="text-xs text-ink-muted flex items-center gap-1.5">
                      <span>{formatearTamanoArchivo(archivo.tamanoBytes)}</span>
                      {archivo.fueComprimida && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Optimizada</span>
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setArchivo(null);
                    setPreviewUrl((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                  }}
                  aria-label="Quitar archivo"
                  className="w-9 h-9 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Vista previa del comprobante"
                  className="w-full max-h-56 object-contain rounded-xl border border-rule bg-surface"
                />
              )}
            </div>
          )}
        </div>

        <Textarea
          label="Observaciones (opcional)"
          placeholder="Ej. Incluye cuota de los dos hermanos"
          value={observaciones}
          onChange={(e) => setObservaciones(e.target.value)}
          rows={2}
          maxLength={500}
        />
      </form>
    </Drawer>
  );
};
