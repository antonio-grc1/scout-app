import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useMenuKeyboard } from '../../hooks/useMenuKeyboard';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Edit2,
  Landmark,
  Loader2,
  MapPin,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  MoreHorizontal,
  User,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../../api/client';
import { useCapabilities } from '../../core/capabilities';
import { useQrModalStore } from '../../core/qrModalStore';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { mostrarToastConDeshacer, useToastStore } from '../../store/toastStore';
import {
  esErrorOffline,
  formatearFecha,
  formatearFechaHora,
  formatearMoneda,
  METODO_PAGO_LABELS,
  normalizarTextoBusqueda,
  obtenerHoyLocalISO,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import {
  BotonExportar,
  Button,
  ConfirmImpactDialog,
  Input,
  KpiCard,
  SegmentedTabs,
  Select,
} from '../../components/ui';
import { ModalCrearEventoEconomico } from '../../components/ModalCrearEventoEconomico';
import { ModalCargarPedidoEvento } from '../../components/ModalCargarPedidoEvento';
import { ModalTicketQR, type TicketData } from '../../components/ModalTicketQR';
import {
  ModalInformarTransferencia,
  type DatosInicialesTransferencia,
} from '../../components/tesoreria/ModalInformarTransferencia';
import { agruparValesPorQr, tieneRetiro } from '../../lib/valesQr';
import { resolverRetornoLista } from '../../lib/navegacionLista';

type TabWorkspace = 'pos' | 'pedidos' | 'liquidacion';
type FiltroPedidos = 'TODOS' | 'PENDIENTES' | 'PENDIENTE_RETIRADO' | 'PAGADOS';

const SIN_VENDEDOR = 'Venta general';

/** Rama del vendedor del pedido: la rama de su sección activa, o el nombre de la unidad si no tiene rama. */
function ramaDelPedido(p: any): { nombre: string; orden: number } {
  if (!p.vendedorUsuario) return { nombre: SIN_VENDEDOR, orden: Infinity };
  const unidades = (p.vendedorUsuario.asignaciones ?? []).map((a: any) => a.unidad).filter(Boolean);
  const conRama = unidades.find((u: any) => u.rama);
  if (conRama) return { nombre: conRama.rama.nombre, orden: Number(conRama.rama.ordenProgresion ?? 0) };
  return { nombre: unidades[0]?.nombre || 'Sin rama', orden: 1000 };
}

function contarPedidos(pedidos: any[]) {
  let pendientes = 0;
  let pendienteRetirado = 0;
  let pagados = 0;
  let montoPendiente = 0;

  for (const p of pedidos) {
    const retirado = Boolean(p.tickets?.some(tieneRetiro));
    if (p.estado === 'PAGADO') {
      pagados++;
    } else {
      pendientes++;
      montoPendiente += Number(p.total || 0);
      if (retirado) pendienteRetirado++;
    }
  }

  return {
    todos: pedidos.length,
    pendientes,
    pendienteRetirado,
    pagados,
    montoPendiente,
  };
}

interface CuentaOption {
  id: number;
  nombre: string;
  tipo: string;
}

interface MiembroBusqueda {
  id: number;
  nombre: string;
  apellido: string;
  dni?: string;
}

export const EventoWorkspacePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const eventoId = Number(id);
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const retorno = useMemo(
    () => resolverRetornoLista(location.state, '/eventos', 'Eventos'),
    [location.state],
  );
  const queryClient = useQueryClient();
  const caps = useCapabilities();
  const { cicloAnio, esHistorico } = useCicloActivo();
  const usuarioActual = useAuthStore((s) => s.usuario);
  const abrirQr = useQrModalStore((s) => s.abrirQr);
  const lastValidationAt = useQrModalStore((s) => s.lastValidationAt);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const invalidarCalendario = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['calendario'] });
    void queryClient.invalidateQueries({ queryKey: ['inicio-calendario'] });
  }, [queryClient]);

  const tabUrl = searchParams.get('tab') as TabWorkspace | null;
  const tabInicial: TabWorkspace =
    tabUrl === 'pedidos' || tabUrl === 'liquidacion' || tabUrl === 'pos'
      ? tabUrl
      : esHistorico
        ? 'pedidos'
        : 'pos';
  const [tab, setTab] = useState<TabWorkspace>(tabInicial);

  const cambiarTab = (next: TabWorkspace) => {
    setTab(next);
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('tab', next);
        return p;
      },
      { replace: true, state: location.state },
    );
  };

  const [evento, setEvento] = useState<any | null>(null);
  const puedeGestionarEvento = Boolean(
    evento?.puedeGestionar ?? caps.canCreateGlobalEventos,
  );
  const [transferenciaEvento, setTransferenciaEvento] =
    useState<DatosInicialesTransferencia | null>(null);
  const [misPedidosPropios, setMisPedidosPropios] = useState<any[]>([]);
  const [cuentas, setCuentas] = useState<CuentaOption[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Sub-modals & confirmaciones
  const [modalEditarEventoAbierto, setModalEditarEventoAbierto] = useState(false);
  const [confirmEliminarEvento, setConfirmEliminarEvento] = useState(false);
  const [menuEventoAbierto, setMenuEventoAbierto] = useState(false);
  const { menuRef: menuEventoRef, onKeyDown: onKeyDownMenuEvento } = useMenuKeyboard(
    menuEventoAbierto,
    () => setMenuEventoAbierto(false),
  );
  const [eliminandoEvento, setEliminandoEvento] = useState(false);

  const [pedidoModalState, setPedidoModalState] = useState<{
    abierto: boolean;
    pedido: any | null;
  }>({ abierto: false, pedido: null });

  const [modalTicketQR, setModalTicketQR] = useState<{
    abierto: boolean;
    pedido: any | null;
    indice: number;
  }>({ abierto: false, pedido: null, indice: 0 });

  const [confirmAcreditar, setConfirmAcreditar] = useState(false);
  const [incluirNoEscaneados, setIncluirNoEscaneados] = useState(false);
  const [entregandoPedidoId, setEntregandoPedidoId] = useState<number | null>(null);
  const [acreditando, setAcreditando] = useState(false);
  const [pedidoAEliminar, setPedidoAEliminar] = useState<any | null>(null);
  const [eliminandoPedido, setEliminandoPedido] = useState(false);

  // Pedidos filter state
  const [busquedaPedidos, setBusquedaPedidos] = useState('');
  const [filtroPedidos, setFiltroPedidos] = useState<FiltroPedidos>('TODOS');
  const [filtroRama, setFiltroRama] = useState('');

  // POS Venta Rápida state
  const [posCompradorNombre, setPosCompradorNombre] = useState('');
  const [posCompradorContacto, setPosCompradorContacto] = useState('');
  const [posObservaciones, setPosObservaciones] = useState('');
  const [posVendedorId, setPosVendedorId] = useState<string>('');
  const [posBusquedaVendedor, setPosBusquedaVendedor] = useState('');
  const [posDropdownAbierto, setPosDropdownAbierto] = useState(false);
  const [posVendedorActivo, setPosVendedorActivo] = useState(0);
  const [posMiembros, setPosMiembros] = useState<MiembroBusqueda[]>([]);
  const [posCantidades, setPosCantidades] = useState<Record<number, number>>({});
  const [posMetodoPago, setPosMetodoPago] = useState<'PENDIENTE' | 'EFECTIVO' | 'TRANSFERENCIA'>(
    'PENDIENTE',
  );
  const [posCuentaId, setPosCuentaId] = useState<string>('');
  // El backend rechaza efectivo en banco y transferencia en caja: ofrecer solo cuentas compatibles.
  const cuentasParaMetodo = useMemo(
    () =>
      cuentas.filter((c) =>
        posMetodoPago === 'EFECTIVO'
          ? c.tipo === 'CAJA_EFECTIVO'
          : posMetodoPago === 'TRANSFERENCIA'
            ? c.tipo === 'BANCO' || c.tipo === 'MERCADOPAGO'
            : true,
      ),
    [cuentas, posMetodoPago],
  );
  useEffect(() => {
    if (cuentasParaMetodo.length === 0) return;
    if (!cuentasParaMetodo.some((c) => String(c.id) === posCuentaId)) {
      setPosCuentaId(String(cuentasParaMetodo[0].id));
    }
  }, [cuentasParaMetodo, posCuentaId]);
  const [posGuardando, setPosGuardando] = useState(false);

  const cargarTodo = useCallback(async () => {
    if (!Number.isFinite(eventoId) || eventoId <= 0) {
      setError('Identificador de evento inválido.');
      setCargando(false);
      return;
    }
    setCargando(true);
    setError(null);
    try {
      const requests: Promise<any>[] = [api.get(`/tesoreria/eventos/${eventoId}`)];
      if (!caps.canSellEventos) {
        requests.push(api.get('/tesoreria/mis-pedidos').catch(() => ({ data: [] })));
      }
      if (caps.canCreateEventos) {
        requests.push(api.get('/tesoreria/cuentas').catch(() => ({ data: [] })));
      }
      if (caps.canSellEventos) {
        requests.push(api.get('/miembros?porPagina=80').catch(() => ({ data: { items: [] } })));
      }

      const results = await Promise.all(requests);
      const evData = results[0].data;
      setEvento(evData);

      let idx = 1;
      if (!caps.canSellEventos) {
        const mp = Array.isArray(results[idx]?.data) ? results[idx].data : [];
        setMisPedidosPropios(mp.filter((p: any) => Number(p.eventoId) === eventoId));
        idx++;
      }
      if (caps.canCreateEventos) {
        const cList: CuentaOption[] = Array.isArray(results[idx]?.data) ? results[idx].data : [];
        setCuentas(cList);
        if (cList.length > 0) {
          setPosCuentaId((prev) => prev || String(cList[0].id));
        }
        idx++;
      }
      if (caps.canSellEventos) {
        const rawM = results[idx]?.data;
        const mList: MiembroBusqueda[] = Array.isArray(rawM)
          ? rawM
          : Array.isArray(rawM?.items)
            ? rawM.items
            : [];
        setPosMiembros(mList);
      }
    } catch (err) {
      const msg = traducirErrorAmigable(err, 'No se pudo cargar el detalle del evento.');
      // Sin conexión también hay que decirlo: si no, se mostraba "No se encontró el evento".
      setError(
        esErrorOffline(err, msg)
          ? 'Sin conexión: no se pudo cargar el evento. Reintentá cuando vuelva la señal.'
          : msg,
      );
    } finally {
      setCargando(false);
    }
  }, [eventoId, caps.canSellEventos, caps.canCreateEventos]);

  useEffect(() => {
    void cargarTodo();
  }, [cargarTodo, lastValidationAt]);

  // Pre-set vendedor en modo propio
  useEffect(() => {
    if (!caps.canSellEventos && usuarioActual?.id) {
      setPosVendedorId(String(usuarioActual.id));
    }
  }, [caps.canSellEventos, usuarioActual?.id]);

  // Búsqueda debounced de vendedor Scout en POS
  useEffect(() => {
    const q = posBusquedaVendedor.trim();
    if (!q || !caps.canSellEventos) return;
    const t = setTimeout(async () => {
      try {
        const res = await api.get('/miembros', { params: { q, porPagina: 40 } });
        const raw = res.data;
        const list: MiembroBusqueda[] = Array.isArray(raw)
          ? raw
          : Array.isArray(raw?.items)
            ? raw.items
            : [];
        if (list.length > 0) {
          setPosMiembros((prev) => {
            const map = new Map(prev.map((m) => [m.id, m]));
            for (const m of list) map.set(m.id, m);
            return Array.from(map.values());
          });
        }
      } catch {
        // Ignorar
      }
    }, 250);
    return () => clearTimeout(t);
  }, [posBusquedaVendedor, caps.canSellEventos]);

  const vendedoresFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(posBusquedaVendedor);
    if (!q) return posMiembros.slice(0, 15);
    return posMiembros
      .filter((m) => {
        const full = normalizarTextoBusqueda(`${m.nombre} ${m.apellido}`);
        const inv = normalizarTextoBusqueda(`${m.apellido} ${m.nombre}`);
        return full.includes(q) || inv.includes(q) || String(m.dni || '').includes(q);
      })
      .slice(0, 20);
  }, [posMiembros, posBusquedaVendedor]);

  // Opciones del combobox: "Venta general" (solo GLOBAL) + miembros filtrados.
  type OpcionVendedor = { id: number | null; nombre?: string; apellido?: string; dni?: string };
  const opcionesVendedor: OpcionVendedor[] = useMemo(
    () => [
      ...(puedeGestionarEvento ? [{ id: null } as OpcionVendedor] : []),
      ...vendedoresFiltrados,
    ],
    [puedeGestionarEvento, vendedoresFiltrados],
  );
  const elegirVendedor = (op: OpcionVendedor) => {
    setPosVendedorId(op.id === null ? '' : String(op.id));
    setPosBusquedaVendedor('');
    setPosDropdownAbierto(false);
    setPosVendedorActivo(0);
  };

  const vendedorSeleccionado = useMemo(
    () => posMiembros.find((m) => String(m.id) === String(posVendedorId)) || null,
    [posMiembros, posVendedorId],
  );

  const itemsCatalogo: any[] = useMemo(
    () => (Array.isArray(evento?.items) ? evento.items : []),
    [evento?.items],
  );

  const posTotals = useMemo(() => {
    let total = 0;
    let ganancia = 0;
    let unidades = 0;
    for (const it of itemsCatalogo) {
      const c = posCantidades[it.id] || 0;
      if (c > 0) {
        unidades += c;
        total += Number(it.precioVenta || 0) * c;
        ganancia += Number(it.gananciaUnitaria || 0) * c;
      }
    }
    return { total, ganancia, unidades };
  }, [itemsCatalogo, posCantidades]);

  const pedidosSource: any[] = useMemo(() => {
    if (caps.canSellEventos) {
      return Array.isArray(evento?.pedidos) ? evento.pedidos : [];
    }
    return misPedidosPropios;
  }, [caps.canSellEventos, evento?.pedidos, misPedidosPropios]);

  const contadoresPedidos = useMemo(() => contarPedidos(pedidosSource), [pedidosSource]);

  // Ramas presentes en los pedidos, en orden de progresión (Venta general al final)
  const opcionesRama = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of pedidosSource) {
      const r = ramaDelPedido(p);
      map.set(r.nombre, r.orden);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
      .map(([nombre]) => nombre);
  }, [pedidosSource]);

  const pedidosDeRama = useMemo(
    () => (filtroRama ? pedidosSource.filter((p) => ramaDelPedido(p).nombre === filtroRama) : pedidosSource),
    [pedidosSource, filtroRama],
  );
  // Las cantidades de las pestañas de estado respetan la rama elegida
  const contadoresTabs = useMemo(() => contarPedidos(pedidosDeRama), [pedidosDeRama]);

  const pedidosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaPedidos);
    return pedidosDeRama.filter((p) => {
      const retirado = Boolean(p.tickets?.some(tieneRetiro));
      if (filtroPedidos === 'PENDIENTES' && p.estado !== 'PENDIENTE') return false;
      if (filtroPedidos === 'PENDIENTE_RETIRADO' && !(p.estado === 'PENDIENTE' && retirado)) {
        return false;
      }
      if (filtroPedidos === 'PAGADOS' && p.estado !== 'PAGADO') return false;

      if (!q) return true;
      const matchComprador = normalizarTextoBusqueda(p.compradorNombre || '').includes(q);
      const matchContacto = normalizarTextoBusqueda(p.compradorContacto || '').includes(q);
      const matchVendedor = p.vendedorUsuario
        ? normalizarTextoBusqueda(
            `${p.vendedorUsuario.nombre} ${p.vendedorUsuario.apellido}`,
          ).includes(q)
        : false;
      const matchTotal = String(p.total || '').includes(q);
      const matchItems = p.detalles?.some((d: any) =>
        normalizarTextoBusqueda(d.item?.nombre || '').includes(q),
      );
      return matchComprador || matchContacto || matchVendedor || matchTotal || matchItems;
    });
  }, [pedidosDeRama, filtroPedidos, busquedaPedidos]);

  // Unidades vendidas y entregadas por producto, según el filtro aplicado (sin pedidos cancelados).
  const totalesPorProducto = useMemo(() => {
    const map = new Map<
      number,
      { itemId: number; nombre: string; unidades: number; entregadas: number; monto: number }
    >();
    const fila = (itemId: number, nombre?: string) => {
      if (!map.has(itemId)) {
        map.set(itemId, { itemId, nombre: nombre || 'Producto', unidades: 0, entregadas: 0, monto: 0 });
      }
      return map.get(itemId)!;
    };
    for (const p of pedidosFiltrados) {
      if (p.estado === 'CANCELADO') continue;
      for (const d of p.detalles ?? []) {
        const f = fila(Number(d.itemId ?? d.item?.id), d.item?.nombre);
        f.unidades += Number(d.cantidad || 0);
        f.monto += Number(d.subtotal || 0);
      }
      for (const t of p.tickets ?? []) {
        if (t.estado === 'CANCELADO') continue;
        const f = fila(Number(t.itemId ?? t.item?.id), t.item?.nombre);
        f.entregadas +=
          t.estado === 'UTILIZADO' ? Number(t.cantidad || 0) : Number(t.cantidadRetirada || 0);
      }
    }
    const orden = new Map(itemsCatalogo.map((it, i) => [Number(it.id), i]));
    return Array.from(map.values()).sort(
      (a, b) =>
        (orden.get(a.itemId) ?? Infinity) - (orden.get(b.itemId) ?? Infinity) ||
        a.nombre.localeCompare(b.nombre),
    );
  }, [pedidosFiltrados, itemsCatalogo]);

  const etiquetaEstadoPedido = (p: any) =>
    p.estado === 'PENDIENTE' && p.tickets?.some(tieneRetiro) ? 'PENDIENTE (RETIRADO)' : p.estado;

  const columnasExportVentas: ColumnaExportacion<any>[] = [
    { header: 'N° pedido', clave: 'id', ancho: 10 },
    { header: 'Fecha', formatear: (p) => formatearFechaHora(p.createdAt), ancho: 18 },
    { header: 'Comprador', clave: 'compradorNombre', ancho: 26 },
    { header: 'Contacto', formatear: (p) => p.compradorContacto || '', ancho: 18 },
    {
      header: 'Vendedor scout',
      formatear: (p) =>
        p.vendedorUsuario
          ? `${p.vendedorUsuario.nombre} ${p.vendedorUsuario.apellido}`
          : SIN_VENDEDOR,
      ancho: 26,
    },
    { header: 'Rama', formatear: (p) => ramaDelPedido(p).nombre, ancho: 16 },
    {
      header: 'Productos',
      formatear: (p) =>
        (p.detalles ?? []).map((d: any) => `${d.cantidad}x ${d.item?.nombre || 'Producto'}`).join(', '),
      ancho: 40,
    },
    { header: 'Total', formatear: (p) => Number(p.total || 0), ancho: 12 },
    { header: 'Ganancia familia', formatear: (p) => Number(p.totalGanancia || 0), ancho: 16 },
    { header: 'Estado pago', formatear: etiquetaEstadoPedido, ancho: 22 },
    {
      header: 'Método de pago',
      formatear: (p) => (p.metodoPago ? METODO_PAGO_LABELS[p.metodoPago] || p.metodoPago : ''),
      ancho: 16,
    },
    {
      header: 'Retiro',
      formatear: (p) => {
        const tickets = (p.tickets ?? []).filter((t: any) => t.estado !== 'CANCELADO');
        if (tickets.length === 0) return '';
        if (tickets.every((t: any) => t.estado === 'UTILIZADO')) return 'Completo';
        return tickets.some(tieneRetiro) ? 'Parcial' : 'Sin retirar';
      },
      ancho: 12,
    },
    { header: 'Observaciones', formatear: (p) => p.observaciones || '', ancho: 30 },
  ];

  const opcionesExportVentas = () => {
    const vigentes = pedidosFiltrados.filter((p) => p.estado !== 'CANCELADO');
    const sumar = (lista: any[]) => lista.reduce((acc, p) => acc + Number(p.total || 0), 0);
    const filtroTexto =
      filtroPedidos === 'TODOS'
        ? 'Todos'
        : filtroPedidos === 'PENDIENTES'
          ? 'Pendientes'
          : filtroPedidos === 'PENDIENTE_RETIRADO'
            ? 'Pendiente (retirado)'
            : 'Pagados';
    const nombreSanitizado = String(evento?.titulo || 'Evento').replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      nombreArchivo: `Ventas_${nombreSanitizado}_${obtenerHoyLocalISO()}`,
      nombreHoja: 'Ventas',
      columnas: columnasExportVentas,
      filas: pedidosFiltrados,
      resumenSuperior: [
        { etiqueta: 'Evento', valor: evento?.titulo || '' },
        {
          etiqueta: 'Filtro',
          valor: [
            filtroTexto,
            filtroRama && `rama ${filtroRama}`,
            busquedaPedidos.trim() && `búsqueda "${busquedaPedidos.trim()}"`,
          ]
            .filter(Boolean)
            .join(' · '),
        },
        { etiqueta: 'Generado', valor: formatearFechaHora(new Date().toISOString()) },
      ],
      resumenInferior: [
        { etiqueta: 'Pedidos', valor: vigentes.length },
        { etiqueta: 'Total vendido', valor: sumar(vigentes) },
        { etiqueta: 'Cobrado', valor: sumar(vigentes.filter((p) => p.estado === 'PAGADO')) },
        { etiqueta: 'Pendiente de cobro', valor: sumar(vigentes.filter((p) => p.estado === 'PENDIENTE')) },
        { etiqueta: '', valor: '' },
        { etiqueta: 'Unidades por producto', valor: '' },
        ...totalesPorProducto.map((t) => ({
          etiqueta: t.nombre,
          valor: `${t.unidades} vendidas · ${t.entregadas} entregadas`,
        })),
      ],
    };
  };

  const handleExportarVentasExcel = async () => {
    await exportarAExcel(opcionesExportVentas());
    mostrarToast('Ventas exportadas a Excel.');
  };

  const handleExportarVentasCSV = () => {
    exportarACSV(opcionesExportVentas());
    mostrarToast('Ventas exportadas a CSV.');
  };

  // Pre-flight de Liquidación a Familias agrupada por Scout Vendedor
  const liquidacionPorScout = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        vendedorNombre: string;
        vendedorDni?: string;
        totalPedidos: number;
        pedidosListosAcreditar: number;
        pedidosPendientesRetiro: number;
        gananciaAcreditada: number;
        gananciaListaParaAcreditar: number;
      }
    >();

    for (const p of pedidosSource) {
      if (!p.vendedorUsuario) continue;
      const key = String(p.vendedorUsuario.id);
      if (!map.has(key)) {
        map.set(key, {
          key,
          vendedorNombre: `${p.vendedorUsuario.nombre} ${p.vendedorUsuario.apellido}`,
          vendedorDni: p.vendedorUsuario.dni,
          totalPedidos: 0,
          pedidosListosAcreditar: 0,
          pedidosPendientesRetiro: 0,
          gananciaAcreditada: 0,
          gananciaListaParaAcreditar: 0,
        });
      }
      const row = map.get(key)!;
      row.totalPedidos += 1;
      const g = Number(p.totalGanancia || 0);
      const todosRetirados =
        Array.isArray(p.tickets) &&
        p.tickets.length > 0 &&
        p.tickets.every((t: any) => t.estado === 'UTILIZADO');

      if (p.gananciaAcreditada) {
        row.gananciaAcreditada += g;
      } else if (
        (incluirNoEscaneados || todosRetirados) &&
        g >= 0 &&
        p.estado === 'PAGADO'
      ) {
        // Por defecto solo se acreditan pedidos PAGADOS con todos sus vales retirados;
        // con incluirNoEscaneados se incluyen todos los pedidos pagados del evento.
        row.pedidosListosAcreditar += 1;
        row.gananciaListaParaAcreditar += g;
      } else {
        row.pedidosPendientesRetiro += 1;
      }
    }

    return Array.from(map.values()).sort(
      (a, b) =>
        b.gananciaListaParaAcreditar - a.gananciaListaParaAcreditar ||
        a.vendedorNombre.localeCompare(b.vendedorNombre),
    );
  }, [pedidosSource, incluirNoEscaneados]);

  const resumenLiquidacion = useMemo(() => {
    return liquidacionPorScout.reduce(
      (acc, r) => {
        acc.pedidosListos += r.pedidosListosAcreditar;
        acc.montoListo += r.gananciaListaParaAcreditar;
        acc.montoYaAcreditado += r.gananciaAcreditada;
        return acc;
      },
      { pedidosListos: 0, montoListo: 0, montoYaAcreditado: 0 },
    );
  }, [liquidacionPorScout]);

  const handlePosCantidad = (it: any, delta: number) => {
    setPosCantidades((prev) => {
      const actual = prev[it.id] || 0;
      const maxStock =
        it.stockDisponible !== null && it.stockDisponible !== undefined
          ? Number(it.stockDisponible)
          : Infinity;
      const next = Math.max(0, Math.min(maxStock, actual + delta));
      return { ...prev, [it.id]: next };
    });
  };

  const handleRegistrarPos = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evento || esHistorico || evento.estado !== 'PUBLICADO') return;

    if (!posCompradorNombre.trim() || posCompradorNombre.trim().length < 2) {
      mostrarToast('Indicá el nombre del comprador (mínimo 2 caracteres).', 'error');
      return;
    }

    const itemsPayload = Object.entries(posCantidades)
      .filter(([, cant]) => cant > 0)
      .map(([itemId, cant]) => ({ itemId: Number(itemId), cantidad: cant }));

    if (itemsPayload.length === 0) {
      mostrarToast('Agregá al menos un producto al pedido.', 'error');
      return;
    }

    if (!puedeGestionarEvento && !posVendedorId) {
      mostrarToast('Seleccioná un scout de tu rama como vendedor del pedido.', 'error');
      return;
    }

    const puedeImputarPago = puedeGestionarEvento;
    if (puedeImputarPago && posMetodoPago !== 'PENDIENTE' && !posCuentaId) {
      mostrarToast('Seleccioná la cuenta donde ingresa el pago.', 'error');
      return;
    }

    setPosGuardando(true);
    try {
      const payload: Record<string, unknown> = {
        eventoId: evento.id,
        compradorNombre: posCompradorNombre.trim(),
        compradorContacto: posCompradorContacto.trim() || undefined,
        vendedorUsuarioId: posVendedorId ? Number(posVendedorId) : null,
        observaciones: posObservaciones.trim() || undefined,
        items: itemsPayload,
      };
      if (puedeImputarPago && posMetodoPago !== 'PENDIENTE') {
        payload.metodoPago = posMetodoPago;
        if (posCuentaId) payload.cuentaId = Number(posCuentaId);
      }

      const res = await api.post('/tesoreria/eventos/pedidos', payload);
      mostrarToast('Pedido registrado y vales QR generados correctamente.');

      // Reset POS for rapid next order
      setPosCompradorNombre('');
      setPosCompradorContacto('');
      setPosObservaciones('');
      setPosCantidades({});
      setPosMetodoPago('PENDIENTE');

      await cargarTodo();

      // Abrir el primer ticket QR generado si viene en respuesta
      const nuevoPedido = res.data;
      if (nuevoPedido?.tickets?.[0]) {
        handleVerTicket(nuevoPedido.tickets[0], nuevoPedido);
      }
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo registrar el pedido.'), 'error');
    } finally {
      setPosGuardando(false);
    }
  };

  const armarTicketData = (ticket: any, pedido: any): TicketData => ({
    id: ticket.id,
    tokenQr: ticket.tokenQr,
    estado: ticket.estado,
    fechaUso: ticket.fechaUso,
    items: ticket.items,
    pedido: {
      id: pedido.id,
      compradorNombre: pedido.compradorNombre,
      compradorContacto: pedido.compradorContacto,
      evento: {
        id: evento.id,
        titulo: evento.titulo,
        fechaEvento: evento.fechaEvento,
        lugarEntrega: evento.lugarEntrega,
      },
      vendedorUsuario: pedido.vendedorUsuario,
    },
  });

  const handleVerTicket = (ticket: any, pedido: any) => {
    const tickets = agruparValesPorQr(Array.isArray(pedido?.tickets) ? pedido.tickets : [ticket]);
    const indice = Math.max(0, tickets.findIndex((t) => t.id === ticket.id));
    setModalTicketQR({ abierto: true, pedido: { ...pedido, tickets }, indice });
  };

  const ticketsModal: any[] = Array.isArray(modalTicketQR.pedido?.tickets)
    ? modalTicketQR.pedido.tickets
    : [];
  const ticketModalActual = ticketsModal[modalTicketQR.indice] ?? null;

  const ejecutarEliminarPedido = async () => {
    if (!pedidoAEliminar || !evento) return;
    const copia = { ...pedidoAEliminar };
    setEliminandoPedido(true);
    try {
      await api.delete(`/tesoreria/eventos/pedidos/${copia.id}`);
      setPedidoAEliminar(null);
      await cargarTodo();

      mostrarToastConDeshacer(
        `Pedido #${copia.id} (${copia.compradorNombre}) eliminado.`,
        async () => {
          try {
            const payloadUndo: Record<string, unknown> = {
              eventoId: evento.id,
              compradorNombre: copia.compradorNombre,
              compradorContacto: copia.compradorContacto || undefined,
              vendedorUsuarioId: copia.vendedorUsuarioId ?? null,
              observaciones: copia.observaciones || undefined,
              items: (copia.detalles || []).map((d: any) => ({
                itemId: d.itemId,
                cantidad: d.cantidad,
              })),
            };
            if (copia.metodoPago && copia.metodoPago !== 'PENDIENTE') {
              payloadUndo.metodoPago = copia.metodoPago;
              if (copia.cuentaId) payloadUndo.cuentaId = copia.cuentaId;
            }
            await api.post('/tesoreria/eventos/pedidos', payloadUndo);
            await cargarTodo();
            mostrarToast(`Pedido #${copia.id} restaurado.`);
          } catch (err) {
            mostrarToast(traducirErrorAmigable(err, 'No se pudo restaurar el pedido.'), 'error');
          }
        },
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar el pedido.'), 'error');
    } finally {
      setEliminandoPedido(false);
    }
  };

  const ejecutarAcreditarGanancias = async () => {
    if (!evento) return;
    setAcreditando(true);
    try {
      const res = await api.post('/tesoreria/eventos/acreditar-ganancias', {
        eventoId: evento.id,
        soloRetirados: !incluirNoEscaneados,
      });
      const { pedidosAcreditados, totalGananciaAcreditada } = res.data;
      mostrarToast(
        `Se acreditaron ${formatearMoneda(totalGananciaAcreditada)} a las familias (${pedidosAcreditados} pedidos liquidados).`,
      );
      setConfirmAcreditar(false);
      await cargarTodo();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudieron acreditar las ganancias.'), 'error');
    } finally {
      setAcreditando(false);
    }
  };

  const puedeEntregarPedidoManual = (p: any) =>
    caps.canSellEventos &&
    p.estado !== 'CANCELADO' &&
    (evento?.estado === 'PUBLICADO' || evento?.estado === 'FINALIZADO') &&
    (p.tickets ?? []).some(
      (t: any) => t.estado === 'ACTIVO' && t.cantidad - (t.cantidadRetirada ?? 0) > 0,
    );

  const ejecutarEntregaManual = async (p: any) => {
    const valesPend = (Array.isArray(p.tickets) ? p.tickets : []).filter(
      (t: any) => t.estado === 'ACTIVO' && (t.cantidad - (t.cantidadRetirada ?? 0)) > 0,
    );
    if (valesPend.length === 0) return;

    const gruposPorToken = new Map<string, any[]>();
    for (const t of valesPend) {
      if (!t.tokenQr) continue;
      const actual = gruposPorToken.get(t.tokenQr) ?? [];
      actual.push(t);
      gruposPorToken.set(t.tokenQr, actual);
    }
    if (gruposPorToken.size === 0) return;

    setEntregandoPedidoId(p.id);
    try {
      let fallos = 0;
      let ultimoMsg: string | undefined;
      for (const [tokenQr, ticketsGrupo] of gruposPorToken) {
        const entregas = ticketsGrupo.map((t: any) => ({
          ticketId: t.id,
          cantidad: Math.max(0, t.cantidad - (t.cantidadRetirada ?? 0)),
        }));
        const res = await api.post('/tesoreria/eventos/validar-qr', {
          tokenQr,
          entregas,
          ...(p.estado === 'PENDIENTE' ? { confirmarEntregaSinPago: true } : {}),
        });
        if (!res.data?.ok) {
          fallos += 1;
          ultimoMsg = res.data?.mensaje;
        }
      }
      if (fallos === 0) {
        mostrarToast(`Pedido #${p.id} marcado como entregado.`, 'exito');
      } else {
        mostrarToast(
          ultimoMsg || 'No se pudieron entregar todos los vales del pedido.',
          'advertencia',
        );
      }
      await cargarTodo();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo entregar el pedido.'), 'error');
    } finally {
      setEntregandoPedidoId(null);
    }
  };

  const handleEntregarManual = (p: any) => {
    if (p.estado === 'PENDIENTE') {
      const ok = window.confirm(
        `El pedido #${p.id} figura como PENDIENTE DE PAGO. ¿Confirmás marcarlo como entregado sin registrar cobro?`,
      );
      if (!ok) return;
    }
    void ejecutarEntregaManual(p);
  };

  const ejecutarEliminarEvento = async () => {
    if (!evento) return;
    const copia = { ...evento };
    setEliminandoEvento(true);
    try {
      await api.delete(`/tesoreria/eventos/${copia.id}`);
      invalidarCalendario();
      setConfirmEliminarEvento(false);
      navigate(retorno.to, { replace: true });

      const sinPedidos = (copia.metricas?.cantidadPedidos || copia.pedidos?.length || 0) === 0;
      if (sinPedidos) {
        mostrarToastConDeshacer(`Evento "${copia.titulo}" eliminado.`, async () => {
          try {
            await api.post('/tesoreria/eventos', {
              titulo: copia.titulo,
              descripcion: copia.descripcion || undefined,
              tipo: copia.tipo,
              estado: copia.estado,
              fechaEvento: copia.fechaEvento,
              fechaFin: copia.fechaFin || undefined,
              lugarEntrega: copia.lugarEntrega || undefined,
              rubroId: copia.rubroId || undefined,
              cuentaId: copia.cuentaId || undefined,
              items: (copia.items || []).map((it: any) => ({
                nombre: it.nombre,
                descripcion: it.descripcion || undefined,
                precioVenta: Number(it.precioVenta),
                costoUnitario: Number(it.costoUnitario || 0),
                gananciaUnitaria: Number(it.gananciaUnitaria || 0),
                stockTotal: it.stockTotal ?? it.stockDisponible ?? null,
              })),
            });
            invalidarCalendario();
            mostrarToast(`Evento "${copia.titulo}" restaurado.`);
          } catch (err) {
            mostrarToast(traducirErrorAmigable(err, 'No se pudo restaurar el evento.'), 'error');
          }
        });
      } else {
        mostrarToast(`Evento "${copia.titulo}" eliminado.`);
      }
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar el evento.'), 'error');
    } finally {
      setEliminandoEvento(false);
    }
  };

  if (cargando && !evento) {
    return (
      <div className="space-y-4 s-anim-view">
        <div className="s-card rounded-2xl p-6 animate-pulse space-y-3">
          <div className="h-4 w-32 rounded bg-paper-2" />
          <div className="h-7 w-72 rounded bg-paper-3" />
          <div className="h-4 w-48 rounded bg-paper-2" />
        </div>
        <div className="grid grid-cols-2 @3xl/main:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="s-card rounded-2xl p-4 h-24 animate-pulse bg-paper-2" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !evento) {
    return (
      <div className="s-card rounded-2xl p-8 text-center space-y-4">
        <AlertTriangle className="w-10 h-10 text-amber-500 mx-auto" />
        <h2 className="text-lg font-black text-ink">
          {error || 'No se encontró el evento solicitado'}
        </h2>
        <Button type="button" variant="secondary" onClick={() => navigate(retorno.to)}>
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          {retorno.esPersonalizado ? `Volver a ${retorno.label.toLowerCase()}` : 'Volver al catálogo de eventos'}
        </Button>
      </div>
    );
  }

  const tabsWorkspace = caps.canSellEventos
    ? [
        { id: 'pos' as const, label: 'POS venta rápida', icon: <ShoppingCart className="w-4 h-4" /> },
        {
          id: 'pedidos' as const,
          label: 'Pedidos y vales',
          icon: <ShoppingBag className="w-4 h-4" />,
          badge: contadoresPedidos.todos,
        },
        {
          id: 'liquidacion' as const,
          label: 'Liquidación a familias',
          icon: <Award className="w-4 h-4" />,
          badge: resumenLiquidacion.pedidosListos > 0 ? resumenLiquidacion.pedidosListos : undefined,
        },
      ]
    : [
        { id: 'pos' as const, label: 'Cargar mi pedido', icon: <ShoppingCart className="w-4 h-4" /> },
        {
          id: 'pedidos' as const,
          label: 'Mis pedidos y vales',
          icon: <QrCode className="w-4 h-4" />,
          badge: contadoresPedidos.todos,
        },
      ];

  const posBloqueado = esHistorico || evento.estado !== 'PUBLICADO';

  const estadoClass =
    evento.estado === 'PUBLICADO'
      ? 's-badge-ok'
      : evento.estado === 'FINALIZADO'
        ? 's-badge-info'
        : evento.estado === 'BORRADOR'
          ? 's-badge-warn'
          : 's-badge-err';

  return (
    <div className="s-zona-tactil space-y-3 sm:space-y-4 s-anim-view">
      {/* Cabecera Contextual Nivel 2 */}
      <div className="s-card rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Link
            to={retorno.to}
            aria-label={`Volver a ${retorno.label.toLowerCase()}`}
            className="s-btn-sec min-h-[40px] min-w-[40px] px-2.5 sm:px-3.5 py-2 rounded-xl text-[13px] font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Volver a {retorno.label.toLowerCase()}</span>
          </Link>

          <div className="flex items-center justify-end gap-2 min-w-0">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              aria-label="Refrescar"
              title="Refrescar"
              className="px-2.5 @3xl/main:px-3.5"
              onClick={() => void cargarTodo()}
              leftIcon={<RefreshCw className={`w-4 h-4 ${cargando ? 'animate-spin' : ''}`} />}
            >
              <span className="hidden @3xl/main:inline">Refrescar</span>
            </Button>
            {caps.canSellEventos && !esHistorico && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => abrirQr('evento')}
                leftIcon={<Camera className="w-4 h-4 text-brand" />}
              >
                <span className="@3xl/main:hidden">QR</span>
                <span className="hidden @3xl/main:inline">Escáner QR</span>
              </Button>
            )}
            {puedeGestionarEvento && !esHistorico && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label="Configurar evento"
                  title="Configurar evento"
                  className="px-2.5 @3xl/main:px-3.5"
                  onClick={() => setModalEditarEventoAbierto(true)}
                  leftIcon={<Settings className="w-4 h-4" />}
                >
                  <span className="hidden @3xl/main:inline">Configurar evento</span>
                </Button>
                <div className="relative">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="Más acciones del evento"
                    aria-haspopup="menu"
                    aria-expanded={menuEventoAbierto}
                    onClick={() => setMenuEventoAbierto((v) => !v)}
                  >
                    <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  {menuEventoAbierto && (
                    <>
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-hidden="true"
                        className="fixed inset-0 z-10 cursor-default"
                        onClick={() => setMenuEventoAbierto(false)}
                      />
                      <div
                        role="menu"
                        ref={menuEventoRef}
                        onKeyDown={onKeyDownMenuEvento}
                        className="absolute right-0 mt-1.5 z-20 min-w-[180px] s-card rounded-xl p-1 shadow-lg"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setMenuEventoAbierto(false);
                            setConfirmEliminarEvento(true);
                          }}
                          className="w-full min-h-[44px] px-3 rounded-lg flex items-center gap-2 text-sm font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          <span>Eliminar evento</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-col @2xl/main:flex-row @2xl/main:items-end justify-between gap-3 pt-2.5 sm:pt-3 border-t border-rule">
          <div className="space-y-1.5 sm:space-y-2 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`${estadoClass} px-2.5 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1.5`}>
                {evento.estado === 'PUBLICADO' && <CheckCircle2 className="w-3.5 h-3.5" />}
                {evento.estado === 'FINALIZADO' && <Clock className="w-3.5 h-3.5" />}
                {evento.estado === 'BORRADOR' && <AlertTriangle className="w-3.5 h-3.5" />}
                {evento.estado === 'CANCELADO' && <XCircle className="w-3.5 h-3.5" />}
                <span>
                  {evento.estado === 'PUBLICADO'
                    ? 'Publicado'
                    : evento.estado === 'FINALIZADO'
                      ? 'Finalizado'
                      : evento.estado === 'BORRADOR'
                        ? 'Borrador'
                        : 'Cancelado'}
                </span>
              </span>
              <span className="px-2.5 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-bold text-ink-2">
                {evento.tipo === 'FESTIVAL_ENTRADAS' ? 'Festival / entradas' : 'Recaudación por pedidos'}
              </span>
            </div>

            <h1 className="text-xl sm:text-[1.75rem] leading-tight font-black text-ink tracking-tight">
              {evento.titulo}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-brand" />
                {formatearFecha(evento.fechaEvento)}
              </span>
              {evento.lugarEntrega && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-ink-muted" />
                  {evento.lugarEntrega}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Banners de estado especial */}
      {evento.estado === 'FINALIZADO' && (
        <div className="s-badge-info rounded-2xl p-3 sm:p-4 text-[13px] flex items-center gap-2.5">
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            <strong>Evento finalizado:</strong> no admite nuevos pedidos, pero podés cobrar saldos pendientes, validar vales QR en puerta y acreditar ganancias.
          </span>
        </div>
      )}
      {evento.estado === 'BORRADOR' && (
        <div className="s-badge-warn rounded-2xl p-3 sm:p-4 text-[13px] flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Borrador oculto:</strong> este evento todavía no es visible para las familias. Publicalo desde "Configurar Evento".
          </span>
        </div>
      )}

      {/* 4 KPIs */}
      {caps.canSellEventos && evento.metricas && (
        <div className="grid grid-cols-2 @3xl/main:grid-cols-4 gap-2 sm:gap-3">
          <KpiCard
            label="Total recaudado"
            value={formatearMoneda(evento.metricas.totalVenta)}
            hint={`${evento.metricas.cantidadPedidos} pedidos cargados`}
            tone="ok"
            icon={<ShoppingBag className="w-4 h-4" />}
          />
          <KpiCard
            label="Ganancia familias"
            value={`+${formatearMoneda(evento.metricas.totalGanancia)}`}
            hint="Acreditable a saldo a favor"
            tone="brand"
            icon={<Award className="w-4 h-4" />}
          />
          <KpiCard
            label="Entrega de vales"
            value={`${evento.metricas.ticketsRetirados} / ${evento.metricas.totalTickets}`}
            hint={`${evento.metricas.porcentajeRetirado}% retirado`}
            tone="info"
            icon={<QrCode className="w-4 h-4" />}
          />
          <KpiCard
            label="Pendientes de cobro"
            value={contadoresPedidos.pendientes}
            hint={
              contadoresPedidos.pendienteRetirado > 0
                ? `${contadoresPedidos.pendienteRetirado} ya retirados sin pago`
                : formatearMoneda(contadoresPedidos.montoPendiente)
            }
            tone={contadoresPedidos.pendienteRetirado > 0 ? 'err' : 'warn'}
            icon={<Wallet className="w-4 h-4" />}
            onClick={() => {
              cambiarTab('pedidos');
              setFiltroPedidos(
                contadoresPedidos.pendienteRetirado > 0 ? 'PENDIENTE_RETIRADO' : 'PENDIENTES',
              );
            }}
          />
        </div>
      )}

      {/* Sub-tabs */}
      <SegmentedTabs
        items={tabsWorkspace}
        activeId={tab}
        onChange={cambiarTab}
        ariaLabel="Herramientas del evento"
      />

      {/* SUB-TAB 1: POS VENTA RÁPIDA */}
      {tab === 'pos' && (
        <form onSubmit={handleRegistrarPos} className="grid grid-cols-1 @4xl/main:grid-cols-12 gap-3 sm:gap-4 items-start s-anim-tab">
          {esHistorico ? (
            <div className="@4xl/main:col-span-12 s-badge-info rounded-2xl p-3 sm:p-4 text-[13px] font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <span>
                Estás viendo el ciclo {cicloAnio}.
              </span>
            </div>
          ) : evento.estado !== 'PUBLICADO' && (
            <div className="@4xl/main:col-span-12 s-badge-warn rounded-2xl p-3 sm:p-4 text-[13px] font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                El evento está en estado <strong>{evento.estado}</strong>. Para cargar nuevos pedidos debe estar publicado.
              </span>
            </div>
          )}

          {/* Catálogo de Productos con Stock en vivo */}
          <div className="@container/catalogo @4xl/main:col-span-7 @[100rem]/main:col-span-8 s-card rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-black text-ink">
                1. Productos<span className="hidden sm:inline"> y stock en vivo</span>
              </h2>
              <span className="text-[13px] font-bold text-ink-muted s-tabular whitespace-nowrap">
                {posTotals.unidades} unid. seleccionadas
              </span>
            </div>

            {itemsCatalogo.length === 0 ? (
              <div className="s-panel rounded-xl p-6 text-center text-sm text-ink-muted">
                No hay productos configurados en este evento.
              </div>
            ) : (
              <div className="grid grid-cols-1 @2xl/catalogo:grid-cols-2 @6xl/catalogo:grid-cols-3 gap-2 sm:gap-2.5">
                {itemsCatalogo.map((it) => {
                  const cant = posCantidades[it.id] || 0;
                  const sinStock =
                    it.stockDisponible !== null &&
                    it.stockDisponible !== undefined &&
                    Number(it.stockDisponible) <= 0;
                  const stockMax =
                    it.stockDisponible !== null && it.stockDisponible !== undefined
                      ? Number(it.stockDisponible)
                      : null;

                  return (
                    <div
                      key={it.id}
                      className={`p-3 sm:p-4 rounded-2xl border transition flex items-center justify-between gap-3 ${
                        cant > 0
                          ? 'bg-brand-soft/30 border-brand'
                          : 'bg-paper-2 border-rule'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[15px] font-black text-ink">{it.nombre}</span>
                          {stockMax !== null && (
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold s-tabular ${
                                sinStock
                                  ? 's-badge-err'
                                  : stockMax <= 5
                                    ? 's-badge-warn'
                                    : 'bg-surface border border-rule text-ink-2'
                              }`}
                            >
                              {sinStock ? 'Sin stock' : `Disp: ${stockMax}`}
                            </span>
                          )}
                        </div>
                        {it.descripcion && (
                          <p className="text-xs text-ink-muted line-clamp-1">{it.descripcion}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] s-tabular">
                          <span className="font-black text-ink">
                            {formatearMoneda(Number(it.precioVenta))}
                          </span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            Ganancia +{formatearMoneda(Number(it.gananciaUnitaria || 0))}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handlePosCantidad(it, -1)}
                          disabled={posBloqueado || cant <= 0}
                          aria-label={`Quitar ${it.nombre}`}
                          className="s-btn-sec w-12 h-12 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Minus className="w-5 h-5 sm:w-4 sm:h-4" />
                        </button>
                        <span className="w-8 text-center text-[15px] font-black text-ink s-tabular">
                          {cant}
                        </span>
                        <button
                          type="button"
                          onClick={() => handlePosCantidad(it, 1)}
                          disabled={
                            posBloqueado ||
                            sinStock ||
                            (stockMax !== null && cant >= stockMax)
                          }
                          aria-label={`Agregar ${it.nombre}`}
                          className="s-btn-brand w-12 h-12 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center disabled:opacity-35 cursor-pointer"
                        >
                          <Plus className="w-5 h-5 sm:w-4 sm:h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Celular: el total queda a mano mientras se eligen productos y lleva al cobro. */}
          {!posBloqueado && posTotals.unidades > 0 && (
            <div className="@4xl/main:hidden sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-3 z-20 s-card bg-surface shadow-lg rounded-2xl p-2.5 pl-4 flex items-center justify-between gap-3">
              <div className="min-w-0 s-tabular leading-tight">
                <span className="block text-xs font-bold text-ink-muted">
                  {posTotals.unidades} unid. · +{formatearMoneda(posTotals.ganancia)}
                </span>
                <span className="text-lg font-black text-ink">{formatearMoneda(posTotals.total)}</span>
              </div>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="shrink-0"
                onClick={() =>
                  document
                    .getElementById('pos-datos-cobro')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
                rightIcon={<ArrowDown className="w-4 h-4" />}
              >
                Comprador y cobro
              </Button>
            </div>
          )}

          {/* Datos del Comprador, Vendedor y Cobro */}
          <div
            id="pos-datos-cobro"
            className="@4xl/main:col-span-5 @[100rem]/main:col-span-4 s-card rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4 scroll-mt-20"
          >
            <h2 className="text-base font-black text-ink">2. Comprador y cobro</h2>

            <Input
              label="Nombre del comprador / cliente"
              value={posCompradorNombre}
              onChange={(e) => setPosCompradorNombre(e.target.value)}
              placeholder="Ej: Familia Gómez"
              disabled={posBloqueado}
              required
            />

            <Input
              label="Teléfono / WhatsApp (opcional)"
              value={posCompradorContacto}
              onChange={(e) => setPosCompradorContacto(e.target.value)}
              placeholder="Ej: 351-155555555"
              disabled={posBloqueado}
            />

            {caps.canSellEventos ? (
              <div className="space-y-1.5 relative">
                <label className="block text-sm font-bold text-ink-2">
                  Vendedor scout (acreditación a Saldo a Favor)
                </label>
                {vendedorSeleccionado ? (
                  <div className="p-3 rounded-xl bg-brand-soft/30 border border-brand flex items-center justify-between gap-2 text-[13px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <User className="w-4 h-4 text-brand shrink-0" />
                      <span className="font-bold text-ink truncate">
                        {vendedorSeleccionado.nombre} {vendedorSeleccionado.apellido}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPosVendedorId('')}
                      className="text-ink-muted hover:text-ink p-1 cursor-pointer s-touch-icon"
                      aria-label="Quitar vendedor"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                    <input
                      type="text"
                      role="combobox"
                      aria-expanded={posDropdownAbierto}
                      aria-controls="pos-vendedores-lista"
                      aria-autocomplete="list"
                      aria-label="Vendedor scout"
                      aria-activedescendant={
                        posDropdownAbierto ? `pos-vendedor-opcion-${posVendedorActivo}` : undefined
                      }
                      value={posBusquedaVendedor}
                      disabled={posBloqueado}
                      onFocus={() => setPosDropdownAbierto(true)}
                      onBlur={() => setTimeout(() => setPosDropdownAbierto(false), 180)}
                      onChange={(e) => {
                        setPosBusquedaVendedor(e.target.value);
                        setPosDropdownAbierto(true);
                        setPosVendedorActivo(0);
                      }}
                      onKeyDown={(e) => {
                        const total = opcionesVendedor.length;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setPosDropdownAbierto(true);
                          setPosVendedorActivo((i) => (total === 0 ? 0 : (i + 1) % total));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setPosDropdownAbierto(true);
                          setPosVendedorActivo((i) => (total === 0 ? 0 : (i - 1 + total) % total));
                        } else if (e.key === 'Enter' && posDropdownAbierto && total > 0) {
                          e.preventDefault();
                          elegirVendedor(opcionesVendedor[Math.min(posVendedorActivo, total - 1)]);
                        } else if (e.key === 'Escape' && posDropdownAbierto) {
                          e.stopPropagation();
                          setPosDropdownAbierto(false);
                        }
                      }}
                      placeholder={
                        puedeGestionarEvento
                          ? 'Buscar scout por nombre o DNI (o dejar Venta General)...'
                          : 'Buscar scout de tu rama por nombre o DNI...'
                      }
                      className="s-input w-full min-h-[46px] pl-10 pr-3 rounded-xl text-base sm:text-[15px]"
                    />
                    {posDropdownAbierto && (
                      <div
                        id="pos-vendedores-lista"
                        role="listbox"
                        aria-label="Vendedores disponibles"
                        className="absolute left-0 right-0 top-full mt-1 max-h-48 overflow-y-auto rounded-xl bg-surface border border-rule z-20 py-1 divide-y divide-rule/40"
                      >
                        {opcionesVendedor.length === 0 && (
                          <div className="px-3.5 py-2.5 text-[13px] text-ink-muted">Sin resultados</div>
                        )}
                        {opcionesVendedor.map((op, idx) => (
                          <button
                            key={op.id === null ? 'general' : op.id}
                            id={`pos-vendedor-opcion-${idx}`}
                            type="button"
                            role="option"
                            aria-selected={idx === posVendedorActivo}
                            tabIndex={-1}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              elegirVendedor(op);
                            }}
                            className={`w-full px-3.5 py-2.5 text-left text-[13px] hover:bg-paper-2 flex items-center justify-between gap-2 cursor-pointer ${
                              idx === posVendedorActivo ? 'bg-paper-2' : ''
                            } ${op.id === null ? 'text-ink-muted' : 'text-ink'}`}
                          >
                            {op.id === null ? (
                              <span>Venta general del grupo (sin vendedor)</span>
                            ) : (
                              <>
                                <span className="font-bold truncate">
                                  {op.nombre} {op.apellido}
                                </span>
                                {op.dni && (
                                  <span className="text-xs text-ink-muted s-tabular shrink-0">
                                    DNI {op.dni}
                                  </span>
                                )}
                              </>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="s-panel rounded-xl p-3 text-[13px] flex items-center gap-2 text-ink-2">
                <User className="w-4 h-4 text-brand shrink-0" />
                <span>
                  Vendedor asignado: <strong>{usuarioActual?.nombre} {usuarioActual?.apellido}</strong>
                </span>
              </div>
            )}

            <Input
              label="Observaciones (opcional)"
              value={posObservaciones}
              onChange={(e) => setPosObservaciones(e.target.value)}
              placeholder="Ej: Retira al mediodía"
              disabled={posBloqueado}
            />

            {puedeGestionarEvento && (
              <div className="space-y-2 pt-2 border-t border-rule">
                <label className="block text-sm font-bold text-ink-2">Estado de cobro</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'PENDIENTE', label: 'Pendiente' },
                      { id: 'EFECTIVO', label: 'Efectivo' },
                      { id: 'TRANSFERENCIA', label: 'Transfer.' },
                    ] as const
                  ).map((op) => {
                    const active = posMetodoPago === op.id;
                    return (
                      <button
                        aria-pressed={active}
                        key={op.id}
                        type="button"
                        disabled={posBloqueado}
                        onClick={() => setPosMetodoPago(op.id)}
                        className={`min-h-[44px] px-1.5 rounded-xl text-[13px] font-bold leading-tight cursor-pointer border transition ${
                          active ? 's-btn-tonal' : 's-btn-sec text-ink-2'
                        }`}
                      >
                        {op.label}
                      </button>
                    );
                  })}
                </div>

                {posMetodoPago !== 'PENDIENTE' && (
                  <Select
                    label="Cuenta de ingreso *"
                    value={posCuentaId}
                    onChange={(e) => setPosCuentaId(e.target.value)}
                    disabled={posBloqueado}
                  >
                    {cuentasParaMetodo.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </Select>
                )}
                {posMetodoPago !== 'PENDIENTE' && cuentasParaMetodo.length === 0 && (
                  <p role="note" className="s-badge-warn rounded-xl p-3 text-[13px] font-semibold">
                    No hay {posMetodoPago === 'EFECTIVO' ? 'caja de efectivo' : 'cuenta bancaria'} activa
                    para este método de pago.
                  </p>
                )}
              </div>
            )}

            <div className="s-panel rounded-2xl p-3 sm:p-4 flex items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                  Total pedido
                </span>
                <span className="text-2xl font-black text-ink s-tabular">
                  {formatearMoneda(posTotals.total)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                  Ganancia scout
                </span>
                <span className="text-[15px] font-black text-emerald-600 dark:text-emerald-400 s-tabular">
                  +{formatearMoneda(posTotals.ganancia)}
                </span>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="w-full"
              loading={posGuardando}
              disabled={posBloqueado || posTotals.unidades <= 0 || posGuardando}
              leftIcon={<QrCode className="w-4 h-4" />}
            >
              Registrar pedido y generar QR
            </Button>
          </div>
        </form>
      )}

      {/* SUB-TAB 2: PEDIDOS Y VALES */}
      {tab === 'pedidos' && (
        <div className="s-card rounded-2xl overflow-hidden s-anim-tab">
          <div className="p-3 sm:p-4 bg-paper-2 border-b border-rule flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible">
              {(
                [
                  { id: 'TODOS', label: `Todos (${contadoresTabs.todos})` },
                  { id: 'PENDIENTES', label: `Pendientes (${contadoresTabs.pendientes})` },
                  ...(contadoresTabs.pendienteRetirado > 0
                    ? [
                        {
                          id: 'PENDIENTE_RETIRADO' as const,
                          label: `PENDIENTE (RETIRADO) (${contadoresTabs.pendienteRetirado})`,
                          danger: true,
                        },
                      ]
                    : []),
                  { id: 'PAGADOS', label: `Pagados (${contadoresTabs.pagados})` },
                ] as Array<{ id: FiltroPedidos; label: string; danger?: boolean }>
              ).map((f) => {
                const active = filtroPedidos === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFiltroPedidos(f.id)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold cursor-pointer transition border shrink-0 whitespace-nowrap ${
                      f.danger
                        ? active
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 's-badge-err'
                        : active
                          ? 's-btn-tonal'
                          : 's-btn-sec text-ink-2'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full @3xl/main:w-auto">
              {(opcionesRama.length > 1 || filtroRama) && (
                <select
                  value={filtroRama}
                  onChange={(e) => setFiltroRama(e.target.value)}
                  aria-label="Filtrar pedidos por rama"
                  className="s-input min-h-[44px] px-3 rounded-xl text-base sm:text-[15px] font-semibold w-full sm:w-auto cursor-pointer"
                >
                  <option value="">Todas las ramas</option>
                  {opcionesRama.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              )}
              <div className="relative w-full sm:w-auto sm:flex-1 @3xl/main:w-72 @3xl/main:flex-none">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                <input
                  type="text"
                  value={busquedaPedidos}
                  onChange={(e) => setBusquedaPedidos(e.target.value)}
                  placeholder="Buscar comprador, scout, producto..."
                  className="s-input w-full min-h-[44px] pl-10 pr-9 rounded-xl text-base sm:text-[15px]"
                />
                {busquedaPedidos && (
                  <button
                    type="button"
                    onClick={() => setBusquedaPedidos('')}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <BotonExportar
                size="md"
                disabled={pedidosFiltrados.length === 0}
                onExportarExcel={handleExportarVentasExcel}
                onExportarCSV={handleExportarVentasCSV}
                tituloTooltip="Descargar las ventas que se ven con el filtro actual"
              />
            </div>
          </div>

          {totalesPorProducto.length > 0 && (
            <div className="p-3 sm:p-4 border-b border-rule space-y-2.5">
              <h3 className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                Totales por producto
                {(filtroPedidos !== 'TODOS' || filtroRama || busquedaPedidos.trim()) &&
                  ' (según filtro)'}
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="text-xs uppercase sm:tracking-wider text-ink-muted border-b border-rule">
                      <th className="py-2 pr-2 sm:pr-4 font-bold">Producto</th>
                      <th className="py-2 px-2 sm:px-4 font-bold text-right">
                        <span className="sm:hidden">Vend.</span>
                        <span className="hidden sm:inline">Vendidas</span>
                      </th>
                      <th className="py-2 px-2 sm:px-4 font-bold text-right">
                        <span className="sm:hidden">Entreg.</span>
                        <span className="hidden sm:inline">Entregadas</span>
                      </th>
                      <th className="py-2 pl-2 sm:pl-4 font-bold text-right">Monto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule s-tabular">
                    {totalesPorProducto.map((t) => (
                      <tr key={t.itemId}>
                        <td className="py-2 pr-2 sm:pr-4 font-semibold text-ink">{t.nombre}</td>
                        <td className="py-2 px-2 sm:px-4 text-right font-black text-ink">{t.unidades}</td>
                        <td className="py-2 px-2 sm:px-4 text-right text-ink-2">{t.entregadas}</td>
                        <td className="py-2 pl-2 sm:pl-4 text-right text-ink-2 whitespace-nowrap">
                          {formatearMoneda(t.monto)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {pedidosFiltrados.length === 0 ? (
            <div className="p-10 text-center text-sm text-ink-muted space-y-2">
              <ShoppingBag className="w-8 h-8 mx-auto opacity-40" />
              <p className="font-semibold">
                {pedidosSource.length === 0
                  ? 'Todavía no hay pedidos registrados para este evento.'
                  : 'No hay pedidos que coincidan con el filtro aplicado.'}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden @4xl/main:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-rule bg-paper-2/70 text-xs uppercase tracking-wider text-ink-muted">
                      <th className="py-3.5 px-4 font-bold">Comprador</th>
                      <th className="py-3.5 px-4 font-bold">Vendedor scout</th>
                      <th className="py-3.5 px-4 font-bold">Productos</th>
                      <th className="py-3.5 px-4 font-bold text-right">Total</th>
                      <th className="py-3.5 px-4 font-bold text-center">Estado pago</th>
                      <th className="py-3.5 px-4 font-bold text-center">Vales QR</th>
                      <th className="py-3.5 px-4 font-bold text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule">
                    {pedidosFiltrados.map((p: any) => {
                      const algunoRetirado = Boolean(
                        p.tickets?.some(tieneRetiro),
                      );
                      const esPendienteRetirado = p.estado === 'PENDIENTE' && algunoRetirado;

                      return (
                        <tr key={p.id} className="s-table-row hover:bg-paper-2/40">
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-ink text-[15px]">{p.compradorNombre}</div>
                            {p.compradorContacto && (
                              <div className="text-xs text-ink-muted">{p.compradorContacto}</div>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            {p.vendedorUsuario ? (
                              <span className="font-semibold text-ink">
                                {p.vendedorUsuario.nombre} {p.vendedorUsuario.apellido}
                              </span>
                            ) : (
                              <span className="text-ink-muted italic">Venta general</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="space-y-0.5 text-[13px]">
                              {p.detalles?.map((d: any) => (
                                <div key={d.id}>
                                  <strong className="text-brand">{d.cantidad}x</strong>{' '}
                                  {d.item?.nombre}
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right s-tabular">
                            <div className="font-black text-ink">
                              {formatearMoneda(Number(p.total))}
                            </div>
                            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                              +{formatearMoneda(Number(p.totalGanancia || 0))}
                              {p.gananciaAcreditada && ' · Acred.'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-black ${
                                p.estado === 'PAGADO'
                                  ? 's-badge-ok'
                                  : esPendienteRetirado
                                    ? 's-badge-err'
                                    : 's-badge-warn'
                              }`}
                            >
                              {esPendienteRetirado ? 'PENDIENTE (RETIRADO)' : p.estado}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              {agruparValesPorQr(p.tickets).map((t: any, idx: number) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => handleVerTicket(t, p)}
                                  className={`px-2.5 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1 border cursor-pointer whitespace-nowrap ${
                                    t.estado === 'UTILIZADO'
                                      ? 'bg-paper-2 text-ink-muted border-rule line-through'
                                      : 's-badge-brand hover:opacity-85'
                                  }`}
                                >
                                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                                  <span>Vale #{idx + 1}</span>
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            {!esHistorico ? (
                            <div className="inline-flex items-center gap-1.5">
                              {puedeEntregarPedidoManual(p) && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  loading={entregandoPedidoId === p.id}
                                  onClick={() => handleEntregarManual(p)}
                                >
                                  Entregar
                                </Button>
                              )}
                              {p.estado === 'PENDIENTE' && !puedeGestionarEvento && !esHistorico && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() =>
                                    setTransferenciaEvento({
                                      pedidoEventoId: p.id,
                                      pedidoEventoTitulo: `${evento?.titulo ?? 'Evento'} — ${p.compradorNombre}`,
                                      pedidoEventoCuentaPago: evento?.cuentaPago ?? null,
                                      montoInformado: Number(p.total),
                                    })
                                  }
                                >
                                  Informar transf.
                                </Button>
                              )}
                              {puedeGestionarEvento && p.estado === 'PENDIENTE' && (
                                <Button
                                  type="button"
                                  variant="primary"
                                  size="sm"
                                  disabled={p.gananciaAcreditada}
                                  onClick={() =>
                                    setPedidoModalState({
                                      abierto: true,
                                      pedido: { ...p, algunoRetirado, preferirCobro: true },
                                    })
                                  }
                                  leftIcon={<Landmark className="w-3.5 h-3.5" />}
                                >
                                  Cobrar
                                </Button>
                              )}
                              {evento?.estado !== 'FINALIZADO' &&
                                (puedeGestionarEvento ||
                                  (caps.canSellEventos && p.estado !== 'PAGADO')) && (
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={
                                      p.gananciaAcreditada || (!caps.canSellEventos && algunoRetirado)
                                    }
                                    onClick={() =>
                                      setPedidoModalState({
                                        abierto: true,
                                        pedido: { ...p, algunoRetirado, preferirCobro: false },
                                      })
                                    }
                                    leftIcon={<Edit2 className="w-3.5 h-3.5" />}
                                  >
                                    Editar
                                  </Button>
                                )}
                              {(puedeGestionarEvento ||
                                (evento?.estado !== 'FINALIZADO' &&
                                  caps.canSellEventos &&
                                  p.estado !== 'PAGADO')) &&
                                !algunoRetirado &&
                                !p.gananciaAcreditada && (
                                  <Button
                                    type="button"
                                    variant="danger-ghost"
                                    size="sm"
                                    aria-label={`Eliminar pedido #${p.id}`}
                                    onClick={() => setPedidoAEliminar(p)}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                )}
                            </div>
                            ) : (
                              <span className="text-xs text-ink-muted">Solo lectura</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="@4xl/main:hidden divide-y divide-rule">
                {pedidosFiltrados.map((p: any) => {
                  const algunoRetirado = Boolean(
                    p.tickets?.some(tieneRetiro),
                  );
                  const esPendienteRetirado = p.estado === 'PENDIENTE' && algunoRetirado;

                  return (
                    <div key={p.id} className="p-3 sm:p-4 space-y-2.5 sm:space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-[15px] font-black text-ink truncate">
                            {p.compradorNombre}
                          </h3>
                          <p className="text-xs text-ink-muted mt-0.5">
                            {p.vendedorUsuario
                              ? `Scout: ${p.vendedorUsuario.nombre} ${p.vendedorUsuario.apellido}`
                              : 'Venta general'}
                          </p>
                        </div>
                        <div className="text-right shrink-0 s-tabular">
                          <span className="text-[15px] font-black text-ink block">
                            {formatearMoneda(Number(p.total))}
                          </span>
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-black mt-0.5 ${
                              p.estado === 'PAGADO'
                                ? 's-badge-ok'
                                : esPendienteRetirado
                                  ? 's-badge-err'
                                  : 's-badge-warn'
                            }`}
                          >
                            {esPendienteRetirado ? 'PENDIENTE (RETIRADO)' : p.estado}
                          </span>
                        </div>
                      </div>

                      <div className="s-panel rounded-xl p-3 text-[13px] space-y-1">
                        {p.detalles?.map((d: any) => (
                          <div key={d.id} className="flex justify-between gap-2">
                            <span>
                              <strong className="text-brand">{d.cantidad}x</strong> {d.item?.nombre}
                            </span>
                            <span className="text-ink-muted s-tabular">
                              {formatearMoneda(Number(d.subtotal))}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {agruparValesPorQr(p.tickets).map((t: any, idx: number) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => handleVerTicket(t, p)}
                              className={`min-h-10 px-3 py-1.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                                t.estado === 'UTILIZADO'
                                  ? 'bg-paper-2 text-ink-muted border-rule line-through'
                                  : 's-badge-brand'
                              }`}
                            >
                              <QrCode className="w-4 h-4" />
                              <span>Vale #{idx + 1}</span>
                            </button>
                          ))}
                        </div>

                        {!esHistorico && (
                        <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                          {puedeEntregarPedidoManual(p) && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={entregandoPedidoId === p.id}
                              onClick={() => handleEntregarManual(p)}
                            >
                              Entregar
                            </Button>
                          )}
                          {p.estado === 'PENDIENTE' && !puedeGestionarEvento && !esHistorico && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setTransferenciaEvento({
                                  pedidoEventoId: p.id,
                                  pedidoEventoTitulo: `${evento?.titulo ?? 'Evento'} — ${p.compradorNombre}`,
                                  pedidoEventoCuentaPago: evento?.cuentaPago ?? null,
                                  montoInformado: Number(p.total),
                                })
                              }
                            >
                              Informar transf.
                            </Button>
                          )}
                          {puedeGestionarEvento && p.estado === 'PENDIENTE' && (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={p.gananciaAcreditada}
                              onClick={() =>
                                setPedidoModalState({
                                  abierto: true,
                                  pedido: { ...p, algunoRetirado, preferirCobro: true },
                                })
                              }
                            >
                              Cobrar
                            </Button>
                          )}
                          {evento?.estado !== 'FINALIZADO' &&
                            (puedeGestionarEvento ||
                              (caps.canSellEventos && p.estado !== 'PAGADO')) && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={
                                  p.gananciaAcreditada || (!caps.canSellEventos && algunoRetirado)
                                }
                                onClick={() =>
                                  setPedidoModalState({
                                    abierto: true,
                                    pedido: { ...p, algunoRetirado, preferirCobro: false },
                                  })
                                }
                              >
                                Editar
                              </Button>
                            )}
                          {(puedeGestionarEvento ||
                            (evento?.estado !== 'FINALIZADO' &&
                              caps.canSellEventos &&
                              p.estado !== 'PAGADO')) &&
                            !algunoRetirado &&
                            !p.gananciaAcreditada && (
                              <Button
                                type="button"
                                variant="danger-ghost"
                                size="sm"
                                aria-label="Eliminar pedido"
                                onClick={() => setPedidoAEliminar(p)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 3: LIQUIDACIÓN A FAMILIAS */}
      {tab === 'liquidacion' && caps.canSellEventos && (
        <div className="space-y-4 s-anim-tab">
          <div className="s-card rounded-2xl p-3 sm:p-5 flex flex-col @2xl/main:flex-row @2xl/main:items-center justify-between gap-3 sm:gap-4">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-black text-ink flex items-center gap-2">
                <Award className="w-5 h-5 text-brand shrink-0" />
                <span>Revisión previa de la liquidación a saldo a favor</span>
              </h2>
              <p className="hidden sm:block text-[13px] text-ink-muted leading-relaxed">
                Revisá el detalle por vendedor scout antes de acreditar ganancias.
                {incluirNoEscaneados
                  ? ' Incluye todos los pedidos pagados, incluso los que no fueron escaneados por QR.'
                  : ' Solo se liquidan pedidos pagados cuyos vales QR ya fueron retirados.'}
              </p>
              {puedeGestionarEvento && !esHistorico && (
                <label className="inline-flex items-center gap-2 text-xs font-bold text-ink-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={incluirNoEscaneados}
                    onChange={(e) => setIncluirNoEscaneados(e.target.checked)}
                    className="w-4 h-4 rounded accent-brand"
                  />
                  <span>Incluir pedidos pagados sin escaneo QR</span>
                </label>
              )}
            </div>

            {puedeGestionarEvento && !esHistorico && (
              <Button
                type="button"
                variant="primary"
                size="md"
                disabled={resumenLiquidacion.pedidosListos === 0 || acreditando}
                onClick={() => setConfirmAcreditar(true)}
                leftIcon={
                  acreditando ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Award className="w-4 h-4" />
                  )
                }
              >
                Acreditar {formatearMoneda(resumenLiquidacion.montoListo)}
              </Button>
            )}
          </div>

          {liquidacionPorScout.length === 0 ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted">
              No hay ventas asignadas a vendedores scouts en este evento para liquidar a familias.
            </div>
          ) : (
            <div className="s-card rounded-2xl overflow-hidden">
              {/* Celular y tablet: una tarjeta por vendedor, sin scroll horizontal. */}
              <ul className="@3xl/main:hidden divide-y divide-rule">
                {liquidacionPorScout.map((row) => (
                  <li key={row.key} className="p-3 sm:p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] font-black text-ink truncate">{row.vendedorNombre}</p>
                        {row.vendedorDni && (
                          <p className="text-xs text-ink-muted s-tabular">DNI {row.vendedorDni}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0 s-tabular">
                        <span className="block text-[15px] font-black text-emerald-600 dark:text-emerald-400">
                          +{formatearMoneda(row.gananciaListaParaAcreditar)}
                        </span>
                        <span className="text-xs text-ink-muted">a acreditar hoy</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center s-tabular">
                      <div className="s-panel rounded-xl px-2 py-1.5">
                        <span className="block text-[15px] font-black text-ink">{row.totalPedidos}</span>
                        <span className="text-[11px] font-bold text-ink-muted">Pedidos</span>
                      </div>
                      <div className="s-panel rounded-xl px-2 py-1.5">
                        <span className="block text-[15px] font-black text-ink">{row.pedidosPendientesRetiro}</span>
                        <span className="text-[11px] font-bold text-ink-muted">Pendientes</span>
                      </div>
                      <div
                        className={`rounded-xl px-2 py-1.5 ${
                          row.pedidosListosAcreditar > 0 ? 's-badge-ok' : 's-panel'
                        }`}
                      >
                        <span className="block text-[15px] font-black">{row.pedidosListosAcreditar}</span>
                        <span className="text-[11px] font-bold">Listos</span>
                      </div>
                    </div>
                    {row.gananciaAcreditada > 0 && (
                      <p className="text-xs text-ink-muted s-tabular">
                        Ya acreditado: {formatearMoneda(row.gananciaAcreditada)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>

              <div className="hidden @3xl/main:block overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-rule bg-paper-2 text-xs uppercase tracking-wider text-ink-muted">
                      <th className="py-3.5 px-4 font-bold">Scout vendedor</th>
                      <th className="py-3.5 px-4 font-bold text-center">Pedidos totales</th>
                      <th className="py-3.5 px-4 font-bold text-center">Pend. pago o retiro</th>
                      <th className="py-3.5 px-4 font-bold text-center">Listos p/ liquidar</th>
                      <th className="py-3.5 px-4 font-bold text-right">Ya acreditado</th>
                      <th className="py-3.5 px-4 font-bold text-right">A acreditar hoy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rule s-tabular">
                    {liquidacionPorScout.map((row) => (
                      <tr key={row.key} className="s-table-row hover:bg-paper-2/40">
                        <td className="py-3.5 px-4 font-bold text-ink">
                          {row.vendedorNombre}
                          {row.vendedorDni && (
                            <span className="block text-xs font-normal text-ink-muted">
                              DNI {row.vendedorDni}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center font-semibold">{row.totalPedidos}</td>
                        <td className="py-3.5 px-4 text-center text-ink-muted">
                          {row.pedidosPendientesRetiro}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                              row.pedidosListosAcreditar > 0 ? 's-badge-ok' : 'bg-paper-2 text-ink-muted'
                            }`}
                          >
                            {row.pedidosListosAcreditar}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right text-ink-muted">
                          {formatearMoneda(row.gananciaAcreditada)}
                        </td>
                        <td className="py-3.5 px-4 text-right font-black text-emerald-600 dark:text-emerald-400">
                          +{formatearMoneda(row.gananciaListaParaAcreditar)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modales y Diálogos de Confirmación */}
      <ModalCrearEventoEconomico
        abierto={modalEditarEventoAbierto}
        onCerrar={() => setModalEditarEventoAbierto(false)}
        onGuardado={() => {
          invalidarCalendario();
          void cargarTodo();
        }}
        // Recargar un evento eliminado dejaba una pantalla de error: se vuelve al catálogo.
        onEliminado={() => {
          invalidarCalendario();
          navigate(retorno.to, { replace: true });
        }}
        eventoAEditar={evento}
        onToast={(texto, tipo) => mostrarToast(texto, tipo === 'error' ? 'error' : 'exito')}
      />

      <ModalCargarPedidoEvento
        abierto={pedidoModalState.abierto}
        onCerrar={() => setPedidoModalState({ abierto: false, pedido: null })}
        onGuardado={() => {
          void cargarTodo();
        }}
        eventoId={evento.id}
        eventoTitulo={evento.titulo}
        itemsEvento={itemsCatalogo}
        pedidoAEditar={pedidoModalState.pedido}
        soloCobro={evento.estado === 'FINALIZADO' && Boolean(pedidoModalState.pedido)}
        bloquearVendedor={!caps.canSellEventos && !evento.puedeGestionar}
        puedeGestionarEvento={Boolean(evento.puedeGestionar)}
        vendedorFijoId={!caps.canSellEventos && !evento.puedeGestionar ? usuarioActual?.id : undefined}
        vendedorFijoNombre={
          !caps.canSellEventos && !evento.puedeGestionar && usuarioActual
            ? `${usuarioActual.nombre} ${usuarioActual.apellido}`
            : undefined
        }
        onToast={(texto, tipo) => mostrarToast(texto, tipo === 'error' ? 'error' : 'exito')}
      />

      <ModalTicketQR
        abierto={modalTicketQR.abierto}
        onCerrar={() => setModalTicketQR({ abierto: false, pedido: null, indice: 0 })}
        ticket={ticketModalActual ? armarTicketData(ticketModalActual, modalTicketQR.pedido) : null}
        navegacion={
          ticketsModal.length > 1
            ? {
                actual: modalTicketQR.indice + 1,
                total: ticketsModal.length,
                onAnterior: () =>
                  setModalTicketQR((m) => ({ ...m, indice: Math.max(0, m.indice - 1) })),
                onSiguiente: () =>
                  setModalTicketQR((m) => ({
                    ...m,
                    indice: Math.min(ticketsModal.length - 1, m.indice + 1),
                  })),
              }
            : undefined
        }
      />

      <ConfirmImpactDialog
        abierto={confirmAcreditar}
        onCerrar={() => setConfirmAcreditar(false)}
        onConfirmar={ejecutarAcreditarGanancias}
        titulo="Confirmar liquidación a familias"
        peligroso={false}
        tipoImpacto="info"
        cargando={acreditando}
        textoConfirmar="Acreditar ganancias"
        mensaje={
          <span>
            Se acreditarán las ganancias de <strong>{resumenLiquidacion.pedidosListos} pedido(s)</strong>{' '}
            {incluirNoEscaneados ? 'pagados' : 'con vales QR ya retirados'} de{' '}
            <strong>"{evento.titulo}"</strong>.
          </span>
        }
        impacto={
          <span>
            Impacto total: <strong>+{formatearMoneda(resumenLiquidacion.montoListo)}</strong> en el{' '}
            <strong>Saldo a favor</strong> de los scouts vendedores. Esta operación no se puede revertir automáticamente.
          </span>
        }
      />

      <ConfirmImpactDialog
        abierto={Boolean(pedidoAEliminar)}
        onCerrar={() => setPedidoAEliminar(null)}
        onConfirmar={ejecutarEliminarPedido}
        titulo="Eliminar pedido"
        peligroso={true}
        tipoImpacto="warn"
        cargando={eliminandoPedido}
        textoConfirmar="Sí, eliminar"
        mensaje={
          pedidoAEliminar ? (
            <span>
              ¿Eliminar el pedido <strong>#{pedidoAEliminar.id}</strong> de{' '}
              <strong>{pedidoAEliminar.compradorNombre}</strong> por{' '}
              <strong>{formatearMoneda(Number(pedidoAEliminar.total))}</strong>?
            </span>
          ) : null
        }
        impacto="Se reintegrará el stock de los productos y tendrás 7,5 segundos para deshacer si te arrepentís."
      />

      <ConfirmImpactDialog
        abierto={confirmEliminarEvento}
        onCerrar={() => setConfirmEliminarEvento(false)}
        onConfirmar={ejecutarEliminarEvento}
        titulo="Eliminar evento económico"
        peligroso={true}
        tipoImpacto="danger"
        cargando={eliminandoEvento}
        textoConfirmar="Sí, eliminar evento"
        mensaje={
          <span>
            ¿Seguro que querés eliminar el evento <strong>"{evento.titulo}"</strong>?
          </span>
        }
        impacto={
          (evento.metricas?.cantidadPedidos || 0) > 0
            ? `Atención: este evento tiene ${evento.metricas.cantidadPedidos} pedido(s) asociados.`
            : 'Si no tiene pedidos, podrás deshacer la eliminación durante 7,5 segundos.'
        }
      />
      <ModalInformarTransferencia
        abierto={Boolean(transferenciaEvento)}
        datosIniciales={transferenciaEvento}
        onCerrar={() => setTransferenciaEvento(null)}
        onEnviado={() => {
          void cargarTodo();
        }}
      />
    </div>
  );
};
