import React, { useState, useEffect } from 'react';
import {
  X,
  PlusCircle,
  Trash2,
  Calendar,
  MapPin,
  Tag,
  Landmark,
  Sparkles,
  Edit2,
} from 'lucide-react';
import { api } from '../api/client';
import { useCapabilities } from '../core/capabilities';
import { useToastStore, mostrarToastConDeshacer } from '../store/toastStore';
import { obtenerHoyLocalISO, sumarDiasLocalISO, traducirErrorAmigable } from '../lib/formatters';
import { Button } from './ui/Button';
import { ModalConfirmacion } from './ModalConfirmacion';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { Input, Select } from './ui';

export interface EventoAEditar {
  id: number;
  titulo: string;
  descripcion?: string | null;
  tipo: 'RECAUDACION_PEDIDOS' | 'FESTIVAL_ENTRADAS';
  estado: 'BORRADOR' | 'PUBLICADO' | 'FINALIZADO' | 'CANCELADO';
  fechaEvento: string;
  fechaFin?: string | null;
  lugarEntrega?: string | null;
  rubroId?: number | null;
  cuentaId?: number | null;
  unidadId?: number | null;
  rubro?: { id: number; nombre: string } | null;
  cuenta?: { id: number; nombre: string } | null;
  unidad?: { id: number; nombre: string } | null;
  _count?: { pedidos?: number };
  metricas?: { cantidadPedidos?: number };
  pedidos?: unknown[];
  items?: Array<{
    id?: number;
    nombre: string;
    descripcion?: string | null;
    precioVenta: string | number;
    costoUnitario?: string | number;
    gananciaUnitaria?: string | number;
    stockTotal?: number | null;
  }>;
}

export interface ModalCrearEventoEconomicoProps {
  abierto: boolean;
  onCerrar: () => void;
  onGuardado: () => void;
  /** Tras eliminar el evento (si no se pasa, se llama a onGuardado). */
  onEliminado?: () => void;
  eventoAEditar?: EventoAEditar | null;
  onToast?: (texto: string, tipo?: 'exito' | 'error') => void;
}

interface ItemForm {
  nombre: string;
  descripcion: string;
  precioVenta: string;
  costoUnitario: string;
  gananciaUnitaria?: string;
  stockTotal: string;
}

export const ModalCrearEventoEconomico: React.FC<ModalCrearEventoEconomicoProps> = ({
  abierto,
  onCerrar,
  onGuardado,
  onEliminado,
  eventoAEditar = null,
  onToast,
}) => {
  const caps = useCapabilities();
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState<'RECAUDACION_PEDIDOS' | 'FESTIVAL_ENTRADAS'>('RECAUDACION_PEDIDOS');
  const [estado, setEstado] = useState<'BORRADOR' | 'PUBLICADO' | 'FINALIZADO' | 'CANCELADO'>('PUBLICADO');
  const [fechaEvento, setFechaEvento] = useState('');
  const [lugarEntrega, setLugarEntrega] = useState('');
  const [rubroId, setRubroId] = useState<string>('');
  const [cuentaId, setCuentaId] = useState<string>('');
  const [unidadId, setUnidadId] = useState<string>('');
  const [unidades, setUnidades] = useState<Array<{ id: number; nombre: string }>>([]);
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [modalConfirmarEliminar, setModalConfirmarEliminar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto,
    onCerrar,
    bloqueado: guardando || eliminando,
  });

  // Listas
  const [rubros, setRubros] = useState<Array<{ id: number; nombre: string }>>([]);
  const [cuentas, setCuentas] = useState<Array<{ id: number; nombre: string }>>([]);

  // Items del evento
  const [items, setItems] = useState<ItemForm[]>([
    {
      nombre: '',
      descripcion: '',
      precioVenta: '',
      costoUnitario: '',
      gananciaUnitaria: '',
      stockTotal: '',
    },
  ]);

  const esModoEdicion = Boolean(eventoAEditar);

  // El backend rechaza reemplazar productos si el evento ya tiene pedidos o está cerrado.
  const cantidadPedidosEvento = Number(
    eventoAEditar?.metricas?.cantidadPedidos ||
      eventoAEditar?._count?.pedidos ||
      eventoAEditar?.pedidos?.length ||
      0,
  );
  const productosBloqueados =
    esModoEdicion &&
    (cantidadPedidosEvento > 0 ||
      eventoAEditar?.estado === 'FINALIZADO' ||
      eventoAEditar?.estado === 'CANCELADO');
  // Snapshot de los productos al abrir, para enviar `items` solo si cambiaron.
  const [itemsIniciales, setItemsIniciales] = useState<string>('');

  useEffect(() => {
    if (abierto) {
      if (eventoAEditar) {
        setTitulo(eventoAEditar.titulo || '');
        setDescripcion(eventoAEditar.descripcion || '');
        setTipo(eventoAEditar.tipo || 'RECAUDACION_PEDIDOS');
        setEstado(eventoAEditar.estado || 'PUBLICADO');
        setFechaEvento(
          eventoAEditar.fechaEvento
            ? String(eventoAEditar.fechaEvento).slice(0, 10)
            : obtenerHoyLocalISO(),
        );
        setLugarEntrega(eventoAEditar.lugarEntrega || '');
        const rId = eventoAEditar.rubroId ?? eventoAEditar.rubro?.id;
        const cId = eventoAEditar.cuentaId ?? eventoAEditar.cuenta?.id;
        const uId = eventoAEditar.unidadId ?? eventoAEditar.unidad?.id;
        setRubroId(rId ? String(rId) : '');
        setCuentaId(cId ? String(cId) : '');
        setUnidadId(uId ? String(uId) : '');

        if (Array.isArray(eventoAEditar.items) && eventoAEditar.items.length > 0) {
          const listaInicial: ItemForm[] = eventoAEditar.items.map((it) => ({
              nombre: it.nombre || '',
              descripcion: it.descripcion || '',
              precioVenta: String(it.precioVenta ?? ''),
              costoUnitario: String(it.costoUnitario ?? ''),
              gananciaUnitaria:
                it.gananciaUnitaria !== undefined && it.gananciaUnitaria !== null
                  ? String(it.gananciaUnitaria)
                  : '',
              stockTotal: it.stockTotal != null ? String(it.stockTotal) : '',
            }));
          setItems(listaInicial);
          setItemsIniciales(JSON.stringify(listaInicial));
        } else {
          setItemsIniciales('');
          setItems([
            {
              nombre: '',
              descripcion: '',
              precioVenta: '',
              costoUnitario: '',
              gananciaUnitaria: '',
              stockTotal: '',
            },
          ]);
        }
        void cargarSelectores(Boolean(rId), Boolean(cId));
      } else {
        setTitulo('');
        setDescripcion('');
        setTipo('RECAUDACION_PEDIDOS');
        setEstado('PUBLICADO');
        setFechaEvento(sumarDiasLocalISO(14));
        setLugarEntrega('');
        setRubroId('');
        setCuentaId('');
        setUnidadId(
          !caps.canCreateGlobalEventos && caps.unidadesAsignadas.length === 1
            ? String(caps.unidadesAsignadas[0].id)
            : '',
        );
        setItems([
          {
            nombre: '',
            descripcion: '',
            precioVenta: '',
            costoUnitario: '',
            gananciaUnitaria: '',
            stockTotal: '',
          },
        ]);
        void cargarSelectores(false, false);
      }
      setError(null);
    }
  }, [abierto, eventoAEditar]);

  const cargarSelectores = async (tieneRubroPrevio: boolean, tieneCuentaPrevia: boolean) => {
    try {
      const [resRubros, resCuentas, resUnidades] = await Promise.all([
        api.get('/tesoreria/rubros?tipo=INGRESO'),
        api.get('/tesoreria/cuentas'),
        caps.canCreateGlobalEventos
          ? api.get('/organizacion/unidades').catch(() => ({ data: [] }))
          : Promise.resolve({ data: caps.unidadesAsignadas }),
      ]);
      const rawUnidades = Array.isArray(resUnidades.data) ? resUnidades.data : [];
      setUnidades(
        rawUnidades.map((u: { id: number; nombre: string }) => ({ id: u.id, nombre: u.nombre })),
      );
      const rubrosList = resRubros.data || [];
      setRubros(rubrosList);
      if (!tieneRubroPrevio) {
        const rubroEv = rubrosList.find((r: any) =>
          r.nombre.toLowerCase().includes('evento') || r.nombre.toLowerCase().includes('campa'),
        );
        if (rubroEv) setRubroId(String(rubroEv.id));
      }

      const cuentasList = resCuentas.data || [];
      setCuentas(cuentasList);
      if (cuentasList.length > 0 && !tieneCuentaPrevia) setCuentaId(String(cuentasList[0].id));
    } catch (err) {
      setError(traducirErrorAmigable(err, 'No se pudieron cargar los rubros o cuentas financieras.'));
    }
  };

  if (!abierto) return null;

  const agregarItem = () => {
    setItems([
      ...items,
      {
        nombre: '',
        descripcion: '',
        precioVenta: '',
        costoUnitario: '',
        gananciaUnitaria: '',
        stockTotal: '',
      },
    ]);
  };

  const actualizarItem = (index: number, campo: keyof ItemForm, valor: string) => {
    setItems(items.map((it, i) => (i === index ? { ...it, [campo]: valor } : it)));
  };

  const eliminarItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!titulo.trim()) {
      setError('El título del evento es obligatorio');
      return;
    }

    if (!productosBloqueados && items.some((it) => !it.nombre.trim() || Number(it.precioVenta) <= 0)) {
      setError('Todos los productos deben tener un nombre y un precio de venta mayor a $0');
      return;
    }

    // La ganancia que se acredita al scout no puede superar lo que se cobra por unidad.
    const productoConGananciaExcesiva = productosBloqueados
      ? undefined
      : items.find(
          (it) =>
            it.gananciaUnitaria !== undefined &&
            it.gananciaUnitaria !== '' &&
            Number(it.gananciaUnitaria) > Number(it.precioVenta),
        );
    if (productoConGananciaExcesiva) {
      setError(
        `La ganancia de "${productoConGananciaExcesiva.nombre.trim()}" no puede ser mayor que su precio de venta.`,
      );
      return;
    }

    setGuardando(true);
    try {
      const itemsPayload = items.map((it) => {
        const pVenta = Number(it.precioVenta);
        const pCosto = Number(it.costoUnitario) || 0;
        const gManual =
          it.gananciaUnitaria !== undefined && it.gananciaUnitaria !== ''
            ? Number(it.gananciaUnitaria)
            : pVenta - pCosto;
        const gananciaFinal = Math.max(0, isNaN(gManual) ? 0 : gManual);
        return {
          nombre: it.nombre.trim(),
          descripcion: it.descripcion.trim() || undefined,
          precioVenta: pVenta,
          costoUnitario: pCosto,
          gananciaUnitaria: gananciaFinal,
          stockTotal: it.stockTotal.trim() !== '' ? Number(it.stockTotal) : null,
        };
      });

      const payload = {
        titulo: titulo.trim(),
        descripcion: esModoEdicion ? descripcion.trim() || null : descripcion.trim() || undefined,
        tipo,
        estado,
        fechaEvento,
        lugarEntrega: esModoEdicion ? lugarEntrega.trim() || null : lugarEntrega.trim() || undefined,
        rubroId: esModoEdicion ? (rubroId ? Number(rubroId) : null) : rubroId ? Number(rubroId) : undefined,
        cuentaId: esModoEdicion ? (cuentaId ? Number(cuentaId) : null) : cuentaId ? Number(cuentaId) : undefined,
        unidadId: unidadId === '' ? null : Number(unidadId),
      };
      const itemsCambiaron = !esModoEdicion || JSON.stringify(items) !== itemsIniciales;
      if (!productosBloqueados && itemsCambiaron) {
        Object.assign(payload, { items: itemsPayload });
      }

      if (esModoEdicion && eventoAEditar) {
        await api.patch(`/tesoreria/eventos/${eventoAEditar.id}`, payload);
        if (onToast) onToast('Evento actualizado exitosamente', 'exito');
      } else {
        await api.post('/tesoreria/eventos', payload);
        if (onToast) onToast('Evento creado exitosamente con sus productos y vales QR', 'exito');
      }

      onGuardado();
      onCerrar();
    } catch (err) {
      const msg = traducirErrorAmigable(
        err,
        esModoEdicion ? 'No se pudo actualizar el evento.' : 'No se pudo crear el evento.',
      );
      setError(msg);
      if (onToast) onToast(msg, 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handleEliminarEvento = async () => {
    if (!eventoAEditar) return;
    const eventoAEliminar = { ...eventoAEditar };
    setEliminando(true);
    try {
      await api.delete(`/tesoreria/eventos/${eventoAEliminar.id}`);
      setModalConfirmarEliminar(false);
      onCerrar();
      if (onEliminado) onEliminado();
      else onGuardado();

      const sinPedidos =
        (eventoAEliminar.metricas?.cantidadPedidos ||
          eventoAEliminar._count?.pedidos ||
          eventoAEliminar.pedidos?.length ||
          0) === 0;
      if (sinPedidos) {
        mostrarToastConDeshacer(
          `Evento "${eventoAEliminar.titulo}" eliminado.`,
          async () => {
            try {
              await api.post('/tesoreria/eventos', {
                titulo: eventoAEliminar.titulo,
                descripcion: eventoAEliminar.descripcion || undefined,
                tipo: eventoAEliminar.tipo,
                estado: eventoAEliminar.estado,
                fechaEvento: eventoAEliminar.fechaEvento,
                fechaFin: eventoAEliminar.fechaFin || undefined,
                lugarEntrega: eventoAEliminar.lugarEntrega || undefined,
                rubroId: eventoAEliminar.rubroId ?? eventoAEliminar.rubro?.id ?? undefined,
                cuentaId: eventoAEliminar.cuentaId ?? eventoAEliminar.cuenta?.id ?? undefined,
                unidadId: eventoAEliminar.unidadId ?? eventoAEliminar.unidad?.id ?? null,
                items: (eventoAEliminar.items || []).map((it: any) => ({
                  nombre: it.nombre,
                  descripcion: it.descripcion || undefined,
                  precioVenta: Number(it.precioVenta),
                  costoUnitario: Number(it.costoUnitario || 0),
                  gananciaUnitaria: Number(it.gananciaUnitaria || 0),
                  stockTotal: it.stockTotal ? Number(it.stockTotal) : null,
                })),
              });
              onGuardado();
              useToastStore.getState().mostrarToast(`Evento "${eventoAEliminar.titulo}" restaurado.`);
            } catch (err: any) {
              const msg = traducirErrorAmigable(err, 'No se pudo restaurar el evento.');
              useToastStore.getState().mostrarToast(msg, 'error');
            }
          },
        );
      } else {
        useToastStore.getState().mostrarToast(`Evento "${eventoAEliminar.titulo}" eliminado.`);
      }
    } catch (err) {
      const msg = traducirErrorAmigable(err, 'No se pudo eliminar el evento.');
      if (onToast) onToast(msg, 'error');
    } finally {
      setEliminando(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
      {...backdropProps}
    >
      <div
        className="relative w-full max-w-2xl rounded-3xl bg-surface border border-rule shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]"
        {...contentProps}
      >
        {/* Header */}
        <div className="p-5 bg-paper-2 border-b border-rule flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            {esModoEdicion ? (
              <Edit2 className="w-5 h-5 text-brand" />
            ) : (
              <Sparkles className="w-5 h-5 text-brand" />
            )}
            <div>
              <h3 className="text-lg font-black text-ink">
                {esModoEdicion ? `Editar Evento: ${eventoAEditar?.titulo}` : 'Crear evento económico / entradas QR'}
              </h3>
              <span className="text-[13px] text-ink-muted">Gestión de recaudación y vales digitales</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-paper-3 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 min-h-0 overscroll-contain">
          {error && (
            <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-sm">
              {error}
            </div>
          )}

          {/* Tipo y Estado de Evento */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Select
              label="Tipo de evento:"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as any)}
            >
              <option value="RECAUDACION_PEDIDOS">Venta / pedidos (pizzas, empanadas, rosas, etc.)</option>
              <option value="FESTIVAL_ENTRADAS">Festival / cumpleaños / entradas para evento</option>
            </Select>

            <Select
              label="Estado de publicación:"
              value={estado}
              onChange={(e) => setEstado(e.target.value as any)}
            >
              <option value="PUBLICADO">Publicado (habilitado para vender)</option>
              <option value="BORRADOR">Borrador (oculto para familias)</option>
              <option value="FINALIZADO">Finalizado (cerrado)</option>
              <option value="CANCELADO">Cancelado</option>
            </Select>
          </div>

          {/* Título y Descripción */}
          <div>
            <label className="block text-[13px] font-bold text-ink mb-1.5">Título del evento *</label>
            <input
              type="text"
              value={titulo}
              onChange={(e) => setTitulo(e.target.value)}
              placeholder="Ej: Venta de pizzas"
              className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
              required
            />
          </div>

          <div>
            <label className="block text-[13px] font-bold text-ink mb-1.5">Descripción / instrucciones</label>
            <textarea
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              placeholder="Detalles o instrucciones de retiro"
              rows={2}
              className="w-full py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand resize-none"
            />
          </div>

          {/* Fecha y Lugar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-[13px] font-bold text-ink mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-brand" />
                Fecha del evento o retiro *
              </label>
              <input
                type="date"
                value={fechaEvento}
                onChange={(e) => setFechaEvento(e.target.value)}
                className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
                required
              />
            </div>

            <div>
              <label className="block text-[13px] font-bold text-ink mb-1.5 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-brand" />
                Lugar de entrega / retiro
              </label>
              <input
                type="text"
                value={lugarEntrega}
                onChange={(e) => setLugarEntrega(e.target.value)}
                placeholder="Ej: Sede del grupo"
                className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
              />
            </div>
          </div>

          {/* Imputación Contable y Ámbito */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2.5 border-t border-rule">
            <div>
              <label className="block text-[13px] font-bold text-ink mb-1.5">
                Ámbito / rama
              </label>
              <select
                value={unidadId}
                onChange={(e) => setUnidadId(e.target.value)}
                required={!caps.canCreateGlobalEventos}
                className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
              >
                {caps.canCreateGlobalEventos ? (
                  <option value="">Grupo completo</option>
                ) : (
                  <option value="">Elegir rama…</option>
                )}
                {unidades.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-bold text-ink mb-1.5 flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-brand" />
                Rubro contable
              </label>
              <select
                value={rubroId}
                onChange={(e) => setRubroId(e.target.value)}
                className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
              >
                <option value="">(Sin rubro asignado)</option>
                {rubros.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-bold text-ink mb-1.5 flex items-center gap-1.5">
                <Landmark className="w-4 h-4 text-brand" />
                Cuenta destino
              </label>
              <select
                value={cuentaId}
                onChange={(e) => setCuentaId(e.target.value)}
                className="w-full min-h-[46px] py-2.5 px-3.5 rounded-xl bg-surface border border-rule text-base sm:text-[15px] text-ink focus:outline-brand"
              >
                <option value="">(Sin cuenta asignada)</option>
                {cuentas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* LISTA DE PRODUCTOS O TIPOS DE ENTRADAS */}
          <div className="pt-2.5 border-t border-rule space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-ink">Productos o entradas a la venta</h4>
                <span className="text-xs text-ink-muted">
                  Por cada unidad vendida se calcula la ganancia automática para el scout
                </span>
              </div>
              {!productosBloqueados && (
                <Button type="button" variant="secondary" size="sm" onClick={agregarItem} className="gap-1.5">
                  <PlusCircle className="w-4 h-4" />
                  <span>Agregar producto</span>
                </Button>
              )}
            </div>

            {productosBloqueados && (
              <p role="note" className="s-badge-info rounded-xl px-3.5 py-2.5 text-[13px] font-semibold">
                {cantidadPedidosEvento > 0
                  ? `Este evento ya tiene ${cantidadPedidosEvento} pedido${cantidadPedidosEvento === 1 ? '' : 's'}: los productos y precios no se pueden modificar. Podés cambiar el resto de los datos y el estado.`
                  : 'El evento está cerrado: los productos y precios no se pueden modificar.'}
              </p>
            )}

            <fieldset disabled={productosBloqueados} className="space-y-3 min-w-0 disabled:opacity-70">
              {items.map((it, idx) => {
                const pVenta = Number(it.precioVenta) || 0;
                const pCosto = Number(it.costoUnitario) || 0;
                const gananciaCalc = Math.max(0, pVenta - pCosto);
                // Antes el valor calculado se mostraba como si estuviera cargado: al borrarlo para
                // escribir otro, volvía a aparecer. Ahora es el placeholder y el campo queda libre.
                const gananciaVal = it.gananciaUnitaria ?? '';

                return (
                  <div
                    key={idx}
                    className="p-4 rounded-2xl bg-paper-2 border border-rule space-y-2.5 relative"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <input
                        type="text"
                        value={it.nombre}
                        onChange={(e) => actualizarItem(idx, 'nombre', e.target.value)}
                        placeholder="Ej: Pizza especial"
                        className="flex-1 min-h-[42px] py-1.5 px-3 rounded-xl bg-surface border border-rule text-base sm:text-[15px] font-bold text-ink focus:outline-brand"
                        required
                      />

                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => eliminarItem(idx)}
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                          title="Eliminar este producto"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-ink-muted mb-1">
                          Precio venta ($) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={it.precioVenta}
                          onChange={(e) => actualizarItem(idx, 'precioVenta', e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[40px] py-1.5 px-2.5 rounded-xl bg-surface border border-rule text-sm font-black text-ink"
                          required
                        />
                      </div>

                      <Input
                        label="Costo Unitario ($)"
                        className="min-h-[40px] py-1.5 px-2.5 text-sm sm:text-sm"
                        type="number"
                        step="0.01"
                        min="0"
                        value={it.costoUnitario}
                        onChange={(e) => actualizarItem(idx, 'costoUnitario', e.target.value)}
                        placeholder="0"
                      />

                      <Input
                        label="Ganancia Scout ($)"
                        className="min-h-[40px] py-1.5 px-2.5 text-sm sm:text-sm"
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={gananciaVal}
                        onChange={(e) => actualizarItem(idx, 'gananciaUnitaria', e.target.value)}
                        placeholder={pVenta > 0 ? String(gananciaCalc) : '0'}
                        helperText="Vacío = precio − costo"
                      />

                      <Input
                        label="Stock total"
                        className="min-h-[40px] py-1.5 px-2.5 text-sm sm:text-sm"
                        type="number"
                        step="1"
                        min="1"
                        inputMode="numeric"
                        value={it.stockTotal}
                        onChange={(e) => actualizarItem(idx, 'stockTotal', e.target.value)}
                        placeholder="Sin límite"
                        helperText="Vacío = ilimitado"
                      />
                    </div>
                  </div>
                );
              })}
            </fieldset>
          </div>

          <div className="pt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-rule shrink-0">
            {esModoEdicion ? (
              <Button
                type="button"
                variant="danger-ghost"
                size="sm"
                onClick={() => setModalConfirmarEliminar(true)}
                disabled={guardando || eliminando}
                className="gap-1.5"
              >
                <Trash2 className="w-4 h-4" />
                <span>Eliminar evento</span>
              </Button>
            ) : <div />}

            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onCerrar} disabled={guardando || eliminando}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary" disabled={guardando || eliminando} className="gap-1.5">
                <span>
                  {guardando
                    ? 'Guardando...'
                    : esModoEdicion
                    ? 'Guardar modificaciones'
                    : 'Crear evento y habilitar ventas'}
                </span>
              </Button>
            </div>
          </div>
        </form>
      </div>

      {modalConfirmarEliminar && eventoAEditar && (
        <ModalConfirmacion
          abierto={modalConfirmarEliminar}
          onCerrar={() => !eliminando && setModalConfirmarEliminar(false)}
          onConfirmar={handleEliminarEvento}
          titulo="Eliminar evento económico"
          tipo="peligro"
          textoConfirmar={eliminando ? 'Eliminando...' : 'Sí, eliminar evento'}
          textoCancelar="Cancelar"
          cargando={eliminando}
          mensaje={
            <div className="space-y-3">
              <p className="text-sm text-ink leading-relaxed">
                ¿Estás seguro de que deseas eliminar permanentemente el evento{' '}
                <strong className="text-ink font-bold">"{eventoAEditar.titulo}"</strong>?
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                Esta acción no se puede deshacer. Los eventos con vales ya canjeados o ganancias liquidadas a familias no pueden ser eliminados.
              </p>
            </div>
          }
        />
      )}
    </div>
  );
};
