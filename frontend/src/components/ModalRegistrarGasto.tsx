import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useOfflineStore } from '../store/offlineStore';
import { encolarOperacionOffline } from '../core/offline/colaOperacionesOffline';
import { puedeModificarPorAlcanceUnidad } from '../lib/permisos';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import {
  X,
  Receipt,
  PlusCircle,
  AlertCircle,
  Pencil,
  Paperclip,
  FileText,
  Image as ImageIcon,
  Loader2,
  Trash2,
  Eye,
} from 'lucide-react';
import {
  esErrorOffline,
  formatearMoneda,
  obtenerCicloAnioActual,
  traducirErrorAmigable,
  ahoraLocalDatetime,
  fechaAFormatoDatetimeLocal,
} from '../lib/formatters';
import { ModalCrearRubro, type RubroAEditarItem } from './ModalCrearRubro';
import { useModalOverlay } from '../hooks/useModalOverlay';
import {
  formatearTamanoArchivo,
  prepararArchivoAdjunto,
  type ArchivoAdjuntoPreparado,
} from '../utils/prepararArchivoAdjunto';
import type { ArchivoMeta } from '../services/comprobantes.service';
import { abrirComprobanteGasto } from '../services/gastos.service';

export interface GastoAEditarItem {
  id: number;
  fecha: string;
  monto: number;
  descripcion: string;
  rubroId: number;
  cuentaId: number;
  campamentoId?: number | null;
  comprobanteNro: string | null;
  /** Foto o PDF del ticket ya adjunto, si tiene. */
  comprobanteArchivo?: ArchivoMeta | null;
}

export interface ModalRegistrarGastoProps {
  abierto: boolean;
  onCerrar: () => void;
  onGastoRegistrado: (mensaje: string) => void;
  gastoAEditar?: GastoAEditarItem | null;
  /** Cuenta preseleccionada (p. ej. la del libro diario abierto). */
  cuentaIdInicial?: number | null;
  /** Campamento preseleccionado (p. ej. al cargar desde Balance del campamento). */
  campamentoIdInicial?: number | null;
}

export interface RubroItem {
  id: number;
  nombre: string;
  tipo: 'INGRESO' | 'EGRESO';
  unidadId?: number | null;
  permiteDescuentoDefault: boolean;
}

export interface CuentaItem {
  id: number;
  nombre: string;
  tipo: 'CAJA_EFECTIVO' | 'BANCO';
  activa: boolean;
  saldoActual?: number;
  saldoActualConsolidado?: number;
}

export const ModalRegistrarGasto: React.FC<ModalRegistrarGastoProps> = ({
  abierto,
  onCerrar,
  onGastoRegistrado,
  gastoAEditar,
  cuentaIdInicial,
  campamentoIdInicial,
}) => {
  const esModoEdicion = Boolean(gastoAEditar);
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoGlobal = useAuthStore((s) => s.tienePermisoGlobal);
  const obtenerUnidadesConPermiso = useAuthStore((s) => s.obtenerUnidadesConPermiso);
  const esGlobalRubros = tienePermisoGlobal([
    'caja.editar',
    'planes.editar',
    'caja.editar',
  ]);
  const unidadesRubrosIds = useMemo(
    () =>
      obtenerUnidadesConPermiso([
        'caja.editar',
        'planes.editar',
        'caja.editar',
      ]),
    [asignaciones, obtenerUnidadesConPermiso],
  );

  const [fecha, setFecha] = useState(ahoraLocalDatetime());
  const [monto, setMonto] = useState<string>('');
  const [descripcion, setDescripcion] = useState('');
  const [rubroId, setRubroId] = useState<number | ''>('');
  const [cuentaId, setCuentaId] = useState<number | ''>('');
  const [campamentoId, setCampamentoId] = useState<number | ''>('');
  const [campamentos, setCampamentos] = useState<Array<{ id: number; titulo: string }>>([]);
  const [comprobanteNro, setComprobanteNro] = useState('');
  // Archivo nuevo elegido en este formulario y si se quitó el que ya tenía el gasto.
  const [archivoNuevo, setArchivoNuevo] = useState<ArchivoAdjuntoPreparado | null>(null);
  const [quitarArchivoExistente, setQuitarArchivoExistente] = useState(false);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [abriendoArchivo, setAbriendoArchivo] = useState(false);
  const inputArchivoRef = useRef<HTMLInputElement>(null);

  const [rubros, setRubros] = useState<RubroItem[]>([]);
  const [cuentas, setCuentas] = useState<CuentaItem[]>([]);
  const [modalNuevoRubroAbierto, setModalNuevoRubroAbierto] = useState(false);
  const [rubroAEditar, setRubroAEditar] = useState<RubroAEditarItem | null>(null);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto,
    onCerrar,
    bloqueado: guardando || modalNuevoRubroAbierto,
  });

  const cargarCuentasYRubros = async () => {
    try {
      const [resRubros, resCuentas, resCampamentos] = await Promise.all([
        api.get('/tesoreria/rubros?tipo=EGRESO'),
        api.get('/tesoreria/cuentas?ambito=caja'),
        api
          .get(`/campamentos?cicloAnio=${obtenerCicloAnioActual()}&incluirPosteriores=true`)
          .catch(() => ({ data: [] })),
      ]);
      const rubrosList = Array.isArray(resRubros.data) ? resRubros.data : [];
      const cuentasList = Array.isArray(resCuentas.data) ? resCuentas.data : [];
      const campList = Array.isArray(resCampamentos.data)
        ? resCampamentos.data.map((c: { id: number; titulo: string }) => ({
            id: c.id,
            titulo: c.titulo,
          }))
        : [];

      setRubros(rubrosList);
      setCuentas(cuentasList);
      setCampamentos(campList);

      if (!gastoAEditar) {
        if (rubrosList.length > 0 && !rubroId) {
          setRubroId(rubrosList[0].id);
        }
        if (cuentaIdInicial && cuentasList.some((c: CuentaItem) => c.id === cuentaIdInicial)) {
          setCuentaId(cuentaIdInicial);
        } else if (cuentasList.length > 0 && !cuentaId) {
          setCuentaId(cuentasList[0].id);
        }
      }
    } catch {
      setError('No se pudieron cargar las categorías y cuentas. Cerrá y volvé a abrir el formulario para reintentar.');
    }
  };

  useEffect(() => {
    if (abierto) {
      if (gastoAEditar) {
        setFecha(fechaAFormatoDatetimeLocal(gastoAEditar.fecha));
        setMonto(String(gastoAEditar.monto));
        setDescripcion(gastoAEditar.descripcion || '');
        setRubroId(gastoAEditar.rubroId);
        setCuentaId(gastoAEditar.cuentaId);
        setCampamentoId(gastoAEditar.campamentoId ?? '');
        setComprobanteNro(gastoAEditar.comprobanteNro || '');
      } else {
        setFecha(ahoraLocalDatetime());
        setMonto('');
        setDescripcion('');
        setComprobanteNro('');
        setCampamentoId(campamentoIdInicial ?? '');
        if (cuentaIdInicial) setCuentaId(cuentaIdInicial);
      }
      setArchivoNuevo(null);
      setQuitarArchivoExistente(false);
      setError(null);
      cargarCuentasYRubros();
    }
  }, [abierto, gastoAEditar, cuentaIdInicial, campamentoIdInicial]);

  if (!abierto) return null;

  const archivoExistente =
    esModoEdicion && !quitarArchivoExistente ? gastoAEditar?.comprobanteArchivo ?? null : null;

  const handleSeleccionArchivo = async (file: File | undefined | null) => {
    if (!file) return;
    setProcesandoArchivo(true);
    setError(null);
    try {
      setArchivoNuevo(await prepararArchivoAdjunto(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el archivo seleccionado.');
    } finally {
      setProcesandoArchivo(false);
      if (inputArchivoRef.current) inputArchivoRef.current.value = '';
    }
  };

  const handleVerArchivoExistente = async () => {
    if (!gastoAEditar?.comprobanteArchivo) return;
    setAbriendoArchivo(true);
    try {
      await abrirComprobanteGasto(gastoAEditar.id, gastoAEditar.comprobanteArchivo);
    } catch (err) {
      setError(traducirErrorAmigable(err, 'No se pudo abrir el comprobante.'));
    } finally {
      setAbriendoArchivo(false);
    }
  };

  const cuentaSeleccionada = cuentas.find((c) => c.id === cuentaId);
  const saldoBase = Number(cuentaSeleccionada?.saldoActual ?? cuentaSeleccionada?.saldoActualConsolidado ?? 0);
  const saldoDisponibleCuenta =
    saldoBase +
    (esModoEdicion && gastoAEditar && gastoAEditar.cuentaId === cuentaId
      ? Number(gastoAEditar.monto)
      : 0);
  const montoNum = Number(monto) || 0;
  const saldoInsuficiente = montoNum > saldoDisponibleCuenta && montoNum > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!monto || montoNum <= 0) {
      setError('El monto debe ser mayor a 0');
      return;
    }
    if (!descripcion.trim()) {
      setError('La descripción del gasto es obligatoria');
      return;
    }
    if (!rubroId) {
      setError('Debe seleccionar un rubro de egreso');
      return;
    }
    if (!cuentaId) {
      setError('Debe seleccionar de qué cuenta sale el dinero (Caja o Banco)');
      return;
    }
    if (saldoInsuficiente) {
      setError(
        `Saldo insuficiente en ${cuentaSeleccionada?.nombre || 'la cuenta'}. Saldo disponible: ${formatearMoneda(
          saldoDisponibleCuenta,
        )}`,
      );
      return;
    }

    try {
      setGuardando(true);
      setError(null);
      const payload = {
        fecha,
        monto: montoNum,
        descripcion: descripcion.trim(),
        rubroId: Number(rubroId),
        cuentaId: Number(cuentaId),
        campamentoId: campamentoId === '' ? null : Number(campamentoId),
        comprobanteNro: comprobanteNro.trim() || undefined,
        ...(archivoNuevo
          ? {
              comprobanteArchivo: {
                nombreOriginal: archivoNuevo.nombreOriginal,
                mimeType: archivoNuevo.mimeType,
                contenidoBase64: archivoNuevo.contenidoBase64,
              },
            }
          : esModoEdicion && quitarArchivoExistente
          ? { comprobanteArchivo: null }
          : {}),
      };

      if (esModoEdicion && gastoAEditar) {
        await api.patch(`/tesoreria/gastos/${gastoAEditar.id}`, payload);
        onGastoRegistrado(`Gasto de ${formatearMoneda(montoNum)} actualizado correctamente`);
      } else if (!useOfflineStore.getState().isOnline) {
        await encolarOperacionOffline({
          tipo: 'GASTO_EFECTIVO',
          etiqueta: `Gasto: ${descripcion.trim()}`,
          payload,
        });
        onGastoRegistrado(
          `Gasto de ${formatearMoneda(montoNum)} guardado sin señal: se enviará al volver la conexión.`,
        );
      } else {
        await api.post('/tesoreria/gastos', payload);
        onGastoRegistrado(`Gasto de ${formatearMoneda(montoNum)} registrado correctamente`);
      }

      onCerrar();
    } catch (err) {
      if (!esModoEdicion && esErrorOffline(err)) {
        await encolarOperacionOffline({
          tipo: 'GASTO_EFECTIVO',
          etiqueta: `Gasto: ${descripcion.trim()}`,
          payload: {
            fecha,
            monto: montoNum,
            descripcion: descripcion.trim(),
            rubroId: Number(rubroId),
            cuentaId: Number(cuentaId),
            campamentoId: campamentoId === '' ? null : Number(campamentoId),
            comprobanteNro: comprobanteNro.trim() || undefined,
            ...(archivoNuevo
              ? {
                  comprobanteArchivo: {
                    nombreOriginal: archivoNuevo.nombreOriginal,
                    mimeType: archivoNuevo.mimeType,
                    contenidoBase64: archivoNuevo.contenidoBase64,
                  },
                }
              : {}),
          },
        });
        onGastoRegistrado(
          `Gasto de ${formatearMoneda(montoNum)} guardado sin señal: se enviará al volver la conexión.`,
        );
        onCerrar();
        return;
      }
      setError(traducirErrorAmigable(err, esModoEdicion ? 'No se pudo actualizar el gasto.' : 'No se pudo registrar el gasto.'));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
        {...backdropProps}
      >
        <div
          className="bg-paper border border-rule w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
          {...contentProps}
        >
          <div className="px-5 py-4 border-b border-rule flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <Receipt className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-black text-ink">
                  {esModoEdicion ? 'Modificar gasto / egreso' : 'Registrar gasto / egreso'}
                </h3>
                <p className="text-[13px] text-ink-muted">
                  {esModoEdicion
                    ? 'Actualizará los datos del gasto y el movimiento en el libro diario.'
                    : 'Impactará inmediatamente en el libro diario de la cuenta seleccionada.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCerrar}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 min-h-0 overscroll-contain">
            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="text-[13px] font-bold text-ink block mb-1.5">
                  Monto ($)
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  placeholder="0.00"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="text-[13px] font-bold text-ink block mb-1.5">
                  Fecha y hora del gasto *
                </label>
                <Input
                  type="datetime-local"
                  value={fecha}
                  onChange={(e) => setFecha(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Cuenta de salida (Caja o Banco) */}
            <div>
              <label className="text-[13px] font-bold text-ink block mb-1.5">
                Cuenta de pago (¿De dónde sale la plata?)
              </label>
              <select
                value={cuentaId}
                onChange={(e) => setCuentaId(Number(e.target.value) || '')}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-paper-2 border border-rule text-base sm:text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/30"
                required
              >
                {cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre} ({c.tipo === 'CAJA_EFECTIVO' ? 'Efectivo' : 'Banco'}) — Saldo disp: {formatearMoneda(Number(c.saldoActual ?? c.saldoActualConsolidado ?? 0))}
                  </option>
                ))}
              </select>

              {saldoInsuficiente && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-bold mt-1.5">
                  ⚠️ El monto supera el saldo disponible ({formatearMoneda(saldoDisponibleCuenta)}).
                </p>
              )}
            </div>

            {/* Rubro de Gasto con botón para crear y editar */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <label className="text-[13px] font-bold text-ink">
                  Rubro / categoría de gasto
                </label>
                <div className="flex items-center gap-2.5">
                  {rubroId &&
                    puedeModificarPorAlcanceUnidad(
                      rubros.find((x) => x.id === rubroId)?.unidadId ?? null,
                      { esGlobal: esGlobalRubros, unidadesEnAlcanceIds: unidadesRubrosIds },
                    ) && (
                    <button
                      type="button"
                      onClick={() => {
                        const r = rubros.find((x) => x.id === rubroId);
                        if (r) {
                          setRubroAEditar({
                            id: r.id,
                            nombre: r.nombre,
                            tipo: r.tipo,
                            unidadId: r.unidadId ?? null,
                            permiteDescuentoDefault: r.permiteDescuentoDefault,
                          });
                          setModalNuevoRubroAbierto(true);
                        }
                      }}
                      className="text-xs font-bold text-ink-muted hover:text-ink hover:underline flex items-center gap-1 cursor-pointer"
                      title="Modificar o eliminar esta categoría"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRubroAEditar(null);
                      setModalNuevoRubroAbierto(true);
                    }}
                    className="text-xs font-bold text-brand hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>+ Nuevo rubro</span>
                  </button>
                </div>
              </div>

              <select
                value={rubroId}
                onChange={(e) => setRubroId(Number(e.target.value) || '')}
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-paper-2 border border-rule text-base sm:text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/30"
                required
              >
                {rubros.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>

            {/* Descripción */}
            <div>
              <label className="text-[13px] font-bold text-ink block mb-1.5">
                Descripción / detalle del gasto
              </label>
              <Input
                type="text"
                value={descripcion}
                onChange={(e) => setDescripcion(e.target.value)}
                placeholder="Ej: Pintura para sede, Comida para campamento, Fletes..."
                required
              />
            </div>

            {campamentos.length > 0 && (
              <div>
                <label className="text-[13px] font-bold text-ink block mb-1.5">
                  Campamento asociado (Opcional)
                </label>
                <select
                  value={campamentoId}
                  onChange={(e) => setCampamentoId(Number(e.target.value) || '')}
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-paper-2 border border-rule text-base sm:text-[15px] font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-brand/30"
                >
                  <option value="">Ninguno (gasto general)</option>
                  {campamentos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titulo}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Comprobante */}
            <div>
              <label className="text-[13px] font-bold text-ink block mb-1.5">
                N° de comprobante / ticket / factura (Opcional)
              </label>
              <Input
                type="text"
                value={comprobanteNro}
                onChange={(e) => setComprobanteNro(e.target.value)}
                placeholder="Ej: Ticket N° 0041-9872"
              />
            </div>

            {/* Foto o PDF del comprobante */}
            <div>
              <label className="text-[13px] font-bold text-ink block mb-1.5">
                Foto o PDF del comprobante (Opcional)
              </label>
              <input
                ref={inputArchivoRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                className="hidden"
                onChange={(e) => void handleSeleccionArchivo(e.target.files?.[0])}
              />

              {archivoNuevo || archivoExistente ? (
                <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-paper-2 border border-rule">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
                      {(archivoNuevo ?? archivoExistente)?.mimeType === 'application/pdf' ? (
                        <FileText className="w-4 h-4" />
                      ) : (
                        <ImageIcon className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ink truncate">
                        {(archivoNuevo ?? archivoExistente)?.nombreOriginal}
                      </p>
                      <p className="text-xs text-ink-muted">
                        {formatearTamanoArchivo((archivoNuevo ?? archivoExistente)?.tamanoBytes ?? 0)}
                        {archivoNuevo && esModoEdicion && gastoAEditar?.comprobanteArchivo
                          ? ' · reemplaza al anterior'
                          : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!archivoNuevo && archivoExistente && (
                      <button
                        type="button"
                        onClick={() => void handleVerArchivoExistente()}
                        disabled={abriendoArchivo}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-paper transition cursor-pointer disabled:opacity-60"
                        title="Ver comprobante"
                        aria-label="Ver comprobante"
                      >
                        {abriendoArchivo ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => inputArchivoRef.current?.click()}
                      disabled={procesandoArchivo}
                      className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-paper transition cursor-pointer disabled:opacity-60"
                      title="Cambiar archivo"
                      aria-label="Cambiar archivo"
                    >
                      {procesandoArchivo ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Pencil className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (archivoNuevo) setArchivoNuevo(null);
                        else setQuitarArchivoExistente(true);
                      }}
                      className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                      title="Quitar archivo"
                      aria-label="Quitar archivo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={procesandoArchivo}
                  onClick={() => inputArchivoRef.current?.click()}
                  className="w-full min-h-[46px] px-3.5 py-3 rounded-xl border-2 border-dashed border-rule hover:border-brand/60 bg-paper-2/50 hover:bg-paper-2 flex items-center justify-center gap-2 text-sm font-bold text-ink cursor-pointer transition disabled:opacity-60"
                >
                  {procesandoArchivo ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-brand" />
                      <span>Optimizando archivo…</span>
                    </>
                  ) : (
                    <>
                      <Paperclip className="w-4 h-4 text-brand" />
                      <span>Adjuntar foto o PDF</span>
                    </>
                  )}
                </button>
              )}
              <p className="text-xs text-ink-muted mt-1.5">
                JPG, PNG o WebP (se comprimen solas) o PDF hasta 2 MB.
                {esModoEdicion && quitarArchivoExistente && !archivoNuevo && (
                  <>
                    {' '}
                    Se va a quitar el archivo al guardar.{' '}
                    <button
                      type="button"
                      onClick={() => setQuitarArchivoExistente(false)}
                      className="font-bold text-brand hover:underline cursor-pointer"
                    >
                      Deshacer
                    </button>
                  </>
                )}
              </p>
            </div>

            <div className="pt-3 flex justify-end gap-2.5 border-t border-rule">
              <Button
                type="button"
                variant="ghost"
                onClick={onCerrar}
                disabled={guardando}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={guardando || procesandoArchivo || !monto || saldoInsuficiente || !descripcion.trim()}
                className="gap-1.5"
              >
                <Receipt className="w-4 h-4" />
                <span>
                  {guardando
                    ? 'Guardando...'
                    : esModoEdicion
                    ? 'Guardar modificaciones'
                    : 'Registrar gasto'}
                </span>
              </Button>
            </div>
          </form>
        </div>
      </div>

      <ModalCrearRubro
        abierto={modalNuevoRubroAbierto}
        tipoDefault="EGRESO"
        rubroAEditar={rubroAEditar}
        onCerrar={() => {
          setModalNuevoRubroAbierto(false);
          setRubroAEditar(null);
        }}
        onRubroCreado={(rubroGuardado) => {
          setRubros((prev) => {
            const index = prev.findIndex((x) => x.id === rubroGuardado.id);
            if (index >= 0) {
              const copia = [...prev];
              copia[index] = { ...copia[index], ...rubroGuardado };
              return copia;
            }
            return [...prev, rubroGuardado as RubroItem];
          });
          setRubroId(rubroGuardado.id);
        }}
        onRubroEliminado={(rubroEliminado) => {
          setRubros((prev) => {
            const filtrados = prev.filter((x) => x.id !== rubroEliminado.id);
            if (rubroId === rubroEliminado.id) {
              setRubroId(filtrados.length > 0 ? filtrados[0].id : '');
            }
            return filtrados;
          });
        }}
      />
    </>
  );
};
