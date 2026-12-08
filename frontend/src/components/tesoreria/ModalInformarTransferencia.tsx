import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Drawer } from '../ui/Drawer';
import { Input, Textarea } from '../ui/Input';
import {
  formatearMoneda,
  obtenerHoyLocalISO,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  informarComprobante,
  invalidarComprobantesQueries,
} from '../../services/comprobantes.service';
import { useToastStore } from '../../store/toastStore';
import {
  formatearTamanoArchivo,
  prepararArchivoAdjunto,
  type ArchivoAdjuntoPreparado,
} from '../../utils/prepararArchivoAdjunto';

export interface CargoPendienteParaComprobante {
  id: number;
  conceptoNombre: string;
  saldoPendiente: number;
}

interface ModalInformarTransferenciaProps {
  abierto: boolean;
  cargosPendientes: CargoPendienteParaComprobante[];
  onCerrar: () => void;
  onEnviado?: () => void;
}

export const ModalInformarTransferencia: React.FC<ModalInformarTransferenciaProps> = ({
  abierto,
  cargosPendientes,
  onCerrar,
  onEnviado,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const inputFileRef = useRef<HTMLInputElement>(null);

  const [cargosSeleccionados, setCargosSeleccionados] = useState<number[]>([]);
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

  const cargosValidos = useMemo(
    () => cargosPendientes.filter((c) => c.saldoPendiente > 0),
    [cargosPendientes],
  );

  useEffect(() => {
    const recienAbierto = abierto && !abiertoPrevRef.current;
    abiertoPrevRef.current = abierto;
    if (!recienAbierto) return;
    const iniciales = cargosValidos.map((c) => c.id);
    const totalInicial = cargosValidos.reduce((acc, c) => acc + c.saldoPendiente, 0);
    setCargosSeleccionados(iniciales);
    setMonto(totalInicial > 0 ? String(Number(totalInicial.toFixed(2))) : '');
    setMontoEditadoManual(false);
    setFechaTransferencia(obtenerHoyLocalISO());
    setReferencia('');
    setObservaciones('');
    setArchivo(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [abierto, cargosValidos]);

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
      if (!montoEditadoManual) {
        const suma = cargosValidos
          .filter((c) => next.includes(c.id))
          .reduce((acc, c) => acc + c.saldoPendiente, 0);
        setMonto(suma > 0 ? String(Number(suma.toFixed(2))) : '');
      }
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
        montoInformado: Number(montoNum.toFixed(2)),
        fechaTransferencia,
        referencia: referencia.trim() || null,
        observaciones: observaciones.trim() || null,
        cargosIds: cargosSeleccionados,
        archivo: {
          nombreOriginal: archivo.nombreOriginal,
          mimeType: archivo.mimeType,
          contenidoBase64: archivo.contenidoBase64,
        },
      });
      invalidarComprobantesQueries(queryClient);
      mostrarToast('Comprobante enviado. Tesorería lo revisará para acreditar el pago.');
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
            className="s-btn-sec min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer disabled:opacity-50"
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
        {cargosValidos.length > 0 && (
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
              Cuotas que estás abonando (opcional)
            </label>
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
              {cargosValidos.map((c) => {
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
                      <span className="font-semibold truncate">{c.conceptoNombre}</span>
                    </span>
                    <span className="font-extrabold s-tabular shrink-0">
                      {formatearMoneda(c.saldoPendiente)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Monto transferido ($) *"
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
            label="Fecha de transferencia *"
            type="date"
            value={fechaTransferencia}
            max={obtenerHoyLocalISO()}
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
