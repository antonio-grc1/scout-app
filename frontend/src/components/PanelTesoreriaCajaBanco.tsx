import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { useToastStore, mostrarToastConDeshacer } from '../store/toastStore';
import {
  formatearMoneda,
  traducirErrorAmigable,
  formatearFecha,
  formatearFechaHora,
  normalizarTextoBusqueda,
  obtenerHoyLocalISO,
  desarmarConceptoIngreso,
} from '../lib/formatters';
import { Button } from './ui/Button';
import { BotonExportar } from './ui/BotonExportar';
import { exportarAExcel, exportarACSV, type ColumnaExportacion } from '../utils/exportadorPlanillas';
import { ModalCrearCuentaFinanciera } from './ModalCrearCuentaFinanciera';
import { ModalTraspasoCuentas, type CuentaFinancieraItem } from './ModalTraspasoCuentas';
import { ModalRegistrarIngreso, type IngresoAEditarItem } from './ModalRegistrarIngreso';
import { ModalRegistrarGasto, type GastoAEditarItem } from './ModalRegistrarGasto';
import { BotonComprobanteGasto } from './tesoreria/BotonComprobanteGasto';
import type { ArchivoMeta } from '../services/comprobantes.service';
import { ModalConfirmacion } from './ModalConfirmacion';
import {
  Archive,
  Landmark,
  Wallet,
  ArrowLeftRight,
  PlusCircle,
  Pencil,
  Trash2,
  Receipt,
  Tag,
  Calendar,
  RotateCcw,
  ArrowDownRight,
  ArrowUpRight,
  FileSpreadsheet,
  Clock,
  Eye,
  EyeOff,
  User,
  CheckCircle2,
  ChevronDown,
  Loader2,
  ArrowUp,
  Search,
  X,
} from 'lucide-react';

export interface MovimientoFinancieroItem {
  id: number;
  cuentaId: number;
  fecha: string;
  tipo:
    | 'INGRESO_COBRANZA'
    | 'INGRESO_OTRO'
    | 'EGRESO_GASTO'
    | 'TRANSFERENCIA_SALIDA'
    | 'TRANSFERENCIA_ENTRADA';
  montoIngreso: number;
  montoEgreso: number;
  conceptoTexto: string;
  miembroNombre?: string | null;
  pagoId: number | null;
  gastoId: number | null;
  rubroId?: number | null;
  rubro?: {
    id: number;
    nombre: string;
    tipo?: string;
  } | null;
  gasto?: {
    id: number;
    descripcion: string;
    anulado: boolean;
    comprobanteNro: string | null;
    comprobanteArchivo?: ArchivoMeta | null;
  } | null;
  creadoPorUsuarioId: number;
  creadoPor?: {
    id: number;
    nombre: string;
    apellido: string;
  };
  saldoAcumulado: number;
}

export interface LibroDiarioRespuesta {
  cuenta: {
    id: number;
    nombre: string;
    tipo: 'CAJA_EFECTIVO' | 'BANCO';
    activa: boolean;
  };
  saldoAnterior: number;
  movimientos: MovimientoFinancieroItem[];
  totalIngresosPeriodo: number;
  totalEgresosPeriodo: number;
  saldoFinalPeriodo: number;
  saldoActualConsolidado: number;
}

export interface PanelTesoreriaCajaBancoProps {
  onToast?: (texto: string, tipo?: 'exito' | 'error') => void;
}

function obtenerHoyISO(): string {
  const d = new Date();
  const anio = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function obtenerRangoSemana(): { desde: string; hasta: string } {
  const hoy = new Date();
  const diaSemana = hoy.getDay(); // 0 domingo .. 6 sábado
  const diasHastaLunes = (diaSemana + 6) % 7;
  const lunes = new Date(hoy);
  lunes.setDate(hoy.getDate() - diasHastaLunes);
  const domingo = new Date(lunes);
  domingo.setDate(lunes.getDate() + 6);

  const format = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  return { desde: format(lunes), hasta: format(domingo) };
}

function obtenerRangoMes(): { desde: string; hasta: string } {
  const hoy = new Date();
  const y = hoy.getFullYear();
  const m = hoy.getMonth();
  const primerDia = new Date(y, m, 1);
  const ultimoDia = new Date(y, m + 1, 0);

  const format = (d: Date) => {
    const anio = d.getFullYear();
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const dia = String(d.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
  };

  return { desde: format(primerDia), hasta: format(ultimoDia) };
}

function obtenerEtiquetaTipoMovimiento(tipo: MovimientoFinancieroItem['tipo']): {
  texto: string;
  badgeClass: string;
} {
  switch (tipo) {
    case 'INGRESO_COBRANZA':
      return {
        texto: 'Cobro de cuota / evento',
        badgeClass:
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'INGRESO_OTRO':
      return {
        texto: 'Ingreso extra',
        badgeClass:
          'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      };
    case 'EGRESO_GASTO':
      return {
        texto: 'Egreso / gasto',
        badgeClass:
          'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border-rose-200 dark:border-rose-800',
      };
    case 'TRANSFERENCIA_SALIDA':
      return {
        texto: 'Traspaso emitido',
        badgeClass:
          'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border-amber-200 dark:border-amber-800',
      };
    case 'TRANSFERENCIA_ENTRADA':
      return {
        texto: 'Traspaso recibido',
        badgeClass:
          'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 border-blue-200 dark:border-blue-800',
      };
    default:
      return {
        texto: tipo,
        badgeClass:
          'bg-paper-3 text-ink-2 border-rule',
      };
  }
}

export function debeMostrarErrorOfflineLibro(
  libroActual: { cuenta?: { id?: number } } | null,
  cuentaSeleccionadaId: number | null,
): boolean {
  return !libroActual || libroActual.cuenta?.id !== cuentaSeleccionadaId;
}

export const PanelTesoreriaCajaBanco: React.FC<PanelTesoreriaCajaBancoProps> = ({ onToast }) => {
  const queryClient = useQueryClient();
  const { tienePermisoUnidadOGlobal } = useAuthStore();
  const puedeGestionarTesoreria = tienePermisoUnidadOGlobal('caja.editar');

  const onToastRef = useRef(onToast);
  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

  const [cuentas, setCuentas] = useState<CuentaFinancieraItem[]>([]);
  const [cuentaSeleccionadaId, setCuentaSeleccionadaId] = useState<number | null>(null);
  const [cargandoCuentas, setCargandoCuentas] = useState(true);
  // Las cuentas archivadas (inactivas) no se listaban y quedaban inaccesibles: se pueden ver y reactivar.
  const [verArchivadas, setVerArchivadas] = useState(false);
  const [reactivandoCuenta, setReactivandoCuenta] = useState(false);

  // Filtros de fecha / arqueo
  const [fechaDesde, setFechaDesde] = useState<string>('');
  const [fechaHasta, setFechaHasta] = useState<string>('');
  const [filtroRapido, setFiltroRapido] = useState<'hoy' | 'semana' | 'mes' | 'todo'>('todo');

  // Datos del libro diario
  const [libroDiario, setLibroDiario] = useState<LibroDiarioRespuesta | null>(null);
  const libroDiarioRef = useRef<LibroDiarioRespuesta | null>(null);
  const [cargandoLibro, setCargandoLibro] = useState(false);
  const [errorLibro, setErrorLibro] = useState<string | null>(null);

  // Modales
  const [modalCrearAbierto, setModalCrearAbierto] = useState(false);
  const [cuentaAEditar, setCuentaAEditar] = useState<CuentaFinancieraItem | null>(null);
  const [modalTraspasoAbierto, setModalTraspasoAbierto] = useState(false);
  const [modalIngresoAbierto, setModalIngresoAbierto] = useState(false);
  const [ingresoAEditar, setIngresoAEditar] = useState<IngresoAEditarItem | null>(null);
  const [modalGastoAbierto, setModalGastoAbierto] = useState(false);
  const [gastoAEditar, setGastoAEditar] = useState<GastoAEditarItem | null>(null);
  const [movimientoAEliminar, setMovimientoAEliminar] = useState<MovimientoFinancieroItem | null>(null);
  const [modalConfirmarEliminar, setModalConfirmarEliminar] = useState(false);
  const [eliminandoId, setEliminandoId] = useState<number | null>(null);

  // Cargar cuentas financieras
  const cargarCuentas = useCallback(
    async (idASeleccionar?: number) => {
      try {
        const res = await api.get(
          verArchivadas ? '/tesoreria/cuentas?incluirInactivas=true&ambito=caja' : '/tesoreria/cuentas?ambito=caja',
        );
        const listaCuentas: CuentaFinancieraItem[] = res.data || [];
        setCuentas(listaCuentas);

        if (listaCuentas.length > 0) {
          setCuentaSeleccionadaId((prevId) => {
            if (idASeleccionar && listaCuentas.some((c) => c.id === idASeleccionar)) {
              return idASeleccionar;
            }
            if (prevId === null || !listaCuentas.some((c) => c.id === prevId)) {
              return listaCuentas[0].id;
            }
            return prevId;
          });
        } else {
          setCuentaSeleccionadaId(null);
        }
      } catch (err: any) {
        const msg = traducirErrorAmigable(err, 'No se pudieron cargar las cuentas financieras.');
        const esOffline =
          (typeof navigator !== 'undefined' && !navigator.onLine) ||
          msg.toLowerCase().includes('offline') ||
          msg.toLowerCase().includes('sin conexión') ||
          msg.toLowerCase().includes('sin conexion');

        if (!esOffline && onToastRef.current) {
          onToastRef.current(msg, 'error');
        }
      } finally {
        setCargandoCuentas(false);
      }
    },
    [verArchivadas],
  );

  useEffect(() => {
    cargarCuentas();
  }, [cargarCuentas]);

  // Cargar libro diario de la cuenta seleccionada
  const ultimaSolicitudLibroRef = useRef(0);
  const cargarLibroDiario = useCallback(async () => {
    const solicitudId = ++ultimaSolicitudLibroRef.current;
    const vigente = () => solicitudId === ultimaSolicitudLibroRef.current;
    if (!cuentaSeleccionadaId) {
      libroDiarioRef.current = null;
      setLibroDiario(null);
      return;
    }

    if (fechaDesde && fechaHasta && fechaDesde > fechaHasta) {
      setErrorLibro('La fecha "Desde" no puede ser posterior a "Hasta".');
      return;
    }

    setCargandoLibro(true);
    setErrorLibro(null);

    try {
      const params: Record<string, string> = {};
      if (fechaDesde) params.desde = fechaDesde;
      if (fechaHasta) params.hasta = fechaHasta;

      const res = await api.get(`/tesoreria/cuentas/${cuentaSeleccionadaId}/libro-diario`, {
        params,
      });
      if (!vigente()) return; // respuesta vieja de otra cuenta o rango
      libroDiarioRef.current = res.data;
      setLibroDiario(res.data);
    } catch (err: any) {
      if (!vigente()) return;
      const msg = traducirErrorAmigable(err, 'No se pudo cargar el libro diario.');
      const esOffline =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        msg.toLowerCase().includes('offline') ||
        msg.toLowerCase().includes('sin conexión') ||
        msg.toLowerCase().includes('sin conexion');

      if (esOffline) {
        if (debeMostrarErrorOfflineLibro(libroDiarioRef.current, cuentaSeleccionadaId)) {
          libroDiarioRef.current = null;
          setLibroDiario(null);
          setErrorLibro('Sin conexión. Conectate para ver esta información.');
        } else {
          setErrorLibro(null);
        }
      } else {
        setErrorLibro(msg);
        if (onToastRef.current) onToastRef.current(msg, 'error');
      }
    } finally {
      if (vigente()) setCargandoLibro(false);
    }
  }, [cuentaSeleccionadaId, fechaDesde, fechaHasta]);

  useEffect(() => {
    cargarLibroDiario();
  }, [cargarLibroDiario]);

  const ejecutarEliminacionIngreso = async () => {
    if (!movimientoAEliminar) return;
    const mov = movimientoAEliminar;
    try {
      setEliminandoId(mov.id);
      await api.delete(`/tesoreria/ingresos/${mov.id}`);
      setModalConfirmarEliminar(false);
      setMovimientoAEliminar(null);
      await Promise.all([cargarCuentas(), cargarLibroDiario()]);

      mostrarToastConDeshacer(
        `Ingreso "${mov.conceptoTexto}" eliminado.`,
        async () => {
          try {
            // Se recrea con la descripción original y el comprobante (antes se perdía el
            // comprobante y el rubro quedaba repetido dentro de la descripción).
            const { descripcion, comprobanteNro } = desarmarConceptoIngreso(mov.conceptoTexto, {
              rubroNombre: mov.rubro?.nombre,
            });
            await api.post('/tesoreria/ingresos', {
              fecha: mov.fecha,
              monto: Number(mov.montoIngreso),
              descripcion,
              cuentaId: mov.cuentaId,
              rubroId: mov.rubroId || mov.rubro?.id,
              comprobanteNro: comprobanteNro || undefined,
            });
            await Promise.all([cargarCuentas(), cargarLibroDiario()]);
            useToastStore.getState().mostrarToast('Ingreso restaurado correctamente.');
          } catch (err: any) {
            const msg = traducirErrorAmigable(err, 'No se pudo restaurar el ingreso.');
            useToastStore.getState().mostrarToast(msg, 'error');
          }
        },
      );
    } catch (err: any) {
      const msg = traducirErrorAmigable(err, 'No se pudo eliminar el ingreso.');
      if (onToastRef.current) onToastRef.current(msg, 'error');
    } finally {
      setEliminandoId(null);
    }
  };

  // Manejo de filtros rápidos
  const aplicarFiltroRapido = (tipo: 'hoy' | 'semana' | 'mes' | 'todo') => {
    setFiltroRapido(tipo);
    if (tipo === 'hoy') {
      const hoy = obtenerHoyISO();
      setFechaDesde(hoy);
      setFechaHasta(hoy);
    } else if (tipo === 'semana') {
      const { desde, hasta } = obtenerRangoSemana();
      setFechaDesde(desde);
      setFechaHasta(hasta);
    } else if (tipo === 'mes') {
      const { desde, hasta } = obtenerRangoMes();
      setFechaDesde(desde);
      setFechaHasta(hasta);
    } else {
      setFechaDesde('');
      setFechaHasta('');
    }
  };

  const cuentaActiva = cuentas.find((c) => c.id === cuentaSeleccionadaId);
  const cuentaArchivada = cuentaActiva?.activa === false;
  const cuentasOperables = useMemo(() => cuentas.filter((c) => c.activa !== false), [cuentas]);

  const reactivarCuenta = async () => {
    if (!cuentaActiva) return;
    setReactivandoCuenta(true);
    try {
      await api.post(`/tesoreria/cuentas/${cuentaActiva.id}/restaurar`);
      void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });
      await cargarCuentas(cuentaActiva.id);
      onToastRef.current?.(`Cuenta "${cuentaActiva.nombre}" reactivada.`);
    } catch (err: any) {
      onToastRef.current?.(traducirErrorAmigable(err, 'No se pudo reactivar la cuenta.'), 'error');
    } finally {
      setReactivandoCuenta(false);
    }
  };
  const hayFiltroFecha = Boolean(fechaDesde || fechaHasta);
  const datosLibroListos = Boolean(
    libroDiario && cuentaSeleccionadaId !== null && libroDiario.cuenta?.id === cuentaSeleccionadaId,
  );
  const estaCargando =
    cargandoCuentas ||
    cargandoLibro ||
    (cuentaSeleccionadaId !== null && !datosLibroListos && !errorLibro);

  const saldoAnterior = datosLibroListos ? (libroDiario?.saldoAnterior ?? 0) : 0;
  const movimientos = useMemo(
    () => (datosLibroListos ? (libroDiario?.movimientos ?? []) : []),
    [datosLibroListos, libroDiario],
  );
  const saldoHero =
    datosLibroListos && libroDiario?.saldoActualConsolidado !== undefined
      ? libroDiario.saldoActualConsolidado
      : cuentaActiva?.saldoActual ?? 0;

  // Buscador y parámetros de paginación progresiva por bloques
  const [busqueda, setBusqueda] = useState('');
  // Angosto: las fechas desde/hasta se despliegan con el chip "Fechas" (en ancho siempre visibles).
  const [mostrarFechas, setMostrarFechas] = useState(false);
  const TAMANIO_BLOQUE = 20;
  const [expandido, setExpandido] = useState(false);
  const [cantidadVisible, setCantidadVisible] = useState(TAMANIO_BLOQUE);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  // Reiniciar paginación al cambiar de cuenta, filtro de fechas o búsqueda
  useEffect(() => {
    setExpandido(false);
    setCantidadVisible(TAMANIO_BLOQUE);
  }, [cuentaSeleccionadaId, fechaDesde, fechaHasta, busqueda]);

  // Invertir el orden: los movimientos más recientes se muestran más arriba
  const movimientosInvertidos = useMemo(() => {
    return [...movimientos].reverse();
  }, [movimientos]);

  // Un único criterio de búsqueda para la lista y la exportación (antes estaba duplicado).
  const coincideBusqueda = useCallback((m: MovimientoFinancieroItem, q: string) => {
    const usuario = m.creadoPor ? `${m.creadoPor.nombre} ${m.creadoPor.apellido}` : '';
    return [
      normalizarTextoBusqueda(m.conceptoTexto),
      normalizarTextoBusqueda(m.miembroNombre),
      normalizarTextoBusqueda(m.rubro?.nombre),
      normalizarTextoBusqueda(usuario),
      normalizarTextoBusqueda(obtenerEtiquetaTipoMovimiento(m.tipo).texto),
      String(m.montoIngreso || ''),
      String(m.montoEgreso || ''),
      String(m.saldoAcumulado || ''),
    ].some((campo) => campo.includes(q));
  }, []);

  // Filtrado en vivo por término de búsqueda
  const movimientosFiltrados = useMemo(() => {
    if (!busqueda.trim()) return movimientosInvertidos;
    const q = normalizarTextoBusqueda(busqueda);
    return movimientosInvertidos.filter((m) => coincideBusqueda(m, q));
  }, [movimientosInvertidos, busqueda, coincideBusqueda]);

  const totalMovimientos = movimientosFiltrados.length;
  const hayMasMovimientos = cantidadVisible < totalMovimientos;

  // Movimientos en orden cronológico respetando la búsqueda para exportación contable
  const movimientosAExportar = useMemo(() => {
    if (!busqueda.trim()) return movimientos;
    const q = normalizarTextoBusqueda(busqueda);
    return movimientos.filter((m) => coincideBusqueda(m, q));
  }, [movimientos, busqueda, coincideBusqueda]);

  const prepararColumnasLibroDiario = (): ColumnaExportacion<MovimientoFinancieroItem>[] => [
    {
      header: 'Fecha',
      formatear: (m) => (m.fecha ? formatearFecha(m.fecha) : ''),
    },
    { header: 'Concepto / detalle', formatear: (m) => m.conceptoTexto || '' },
    {
      header: 'Tipo',
      formatear: (m) => obtenerEtiquetaTipoMovimiento(m.tipo).texto,
    },
    { header: 'Miembro', formatear: (m) => m.miembroNombre || '' },
    { header: 'Rubro contable', formatear: (m) => m.rubro?.nombre || '' },
    {
      header: 'N° comprobante',
      // Los ingresos manuales guardan el comprobante dentro del concepto.
      formatear: (m) =>
        m.gasto?.comprobanteNro ||
        (m.tipo === 'INGRESO_OTRO' ? desarmarConceptoIngreso(m.conceptoTexto).comprobanteNro : ''),
    },
    { header: 'Ingreso (+)', formatear: (m) => Number(m.montoIngreso || 0) },
    { header: 'Egreso (-)', formatear: (m) => Number(m.montoEgreso || 0) },
    { header: 'Saldo acumulado', formatear: (m) => Number(m.saldoAcumulado || 0) },
    {
      header: 'Registrado Por',
      formatear: (m) =>
        m.creadoPor ? `${m.creadoPor.nombre} ${m.creadoPor.apellido}`.trim() : '',
    },
  ];

  /**
   * Encabezado y pie de la exportación. Con búsqueda activa los totales salen de las filas
   * exportadas (antes eran los del período completo y no cuadraban con lo exportado).
   */
  const construirResumenesExportacion = () => {
    const periodoTexto = `${fechaDesde ? formatearFecha(fechaDesde) : 'Histórico'} al ${fechaHasta ? formatearFecha(fechaHasta) : 'Hoy'}`;
    const termino = busqueda.trim();
    const resumenSuperior = [
      { etiqueta: 'Grupo', valor: 'Grupo Scout Juan XXIII' },
      { etiqueta: 'Cuenta', valor: cuentaActiva?.nombre || '' },
      {
        etiqueta: 'Tipo de cuenta',
        valor: cuentaActiva?.tipo === 'CAJA_EFECTIVO' ? 'Caja chica / efectivo' : 'Cuenta bancaria',
      },
      { etiqueta: 'Período', valor: periodoTexto },
      ...(termino ? [{ etiqueta: 'Filtro de búsqueda', valor: `"${termino}" (${movimientosAExportar.length} movimientos)` }] : []),
      { etiqueta: 'Saldo Anterior ($)', valor: libroDiario?.saldoAnterior ?? 0 },
      { etiqueta: 'Fecha de emisión', valor: formatearFecha(obtenerHoyLocalISO()) },
    ];
    if (termino) {
      const centavos = (valor: unknown) => Math.round(Number(valor || 0) * 100);
      const ingresos = movimientosAExportar.reduce((acc, m) => acc + centavos(m.montoIngreso), 0) / 100;
      const egresos = movimientosAExportar.reduce((acc, m) => acc + centavos(m.montoEgreso), 0) / 100;
      return {
        resumenSuperior,
        resumenInferior: [
          { etiqueta: 'Total Ingresos de los movimientos filtrados ($)', valor: ingresos },
          { etiqueta: 'Total Egresos de los movimientos filtrados ($)', valor: egresos },
          { etiqueta: 'Neto de los movimientos filtrados ($)', valor: (centavos(ingresos) - centavos(egresos)) / 100 },
          { etiqueta: 'Saldo Final del Período completo ($)', valor: libroDiario?.saldoFinalPeriodo ?? 0 },
        ],
      };
    }
    return {
      resumenSuperior,
      resumenInferior: [
        { etiqueta: 'Total Ingresos del Período ($)', valor: libroDiario?.totalIngresosPeriodo ?? 0 },
        { etiqueta: 'Total Egresos del Período ($)', valor: libroDiario?.totalEgresosPeriodo ?? 0 },
        { etiqueta: 'Saldo Final del Período ($)', valor: libroDiario?.saldoFinalPeriodo ?? 0 },
        { etiqueta: 'Saldo Actual Consolidado ($)', valor: libroDiario?.saldoActualConsolidado ?? 0 },
      ],
    };
  };

  const nombreArchivoLibro = () => {
    const nombreSanitizado = (cuentaActiva?.nombre || 'Cuenta').replace(/[^a-zA-Z0-9_-]/g, '_');
    return `Libro_Diario_${nombreSanitizado}_${obtenerHoyLocalISO()}`;
  };

  const handleExportarExcel = async () => {
    if (movimientosAExportar.length === 0) {
      if (onToastRef.current) onToastRef.current('No hay movimientos para exportar.', 'error');
      return;
    }
    await exportarAExcel({
      nombreArchivo: nombreArchivoLibro(),
      nombreHoja: 'Libro diario',
      columnas: prepararColumnasLibroDiario(),
      filas: movimientosAExportar,
      ...construirResumenesExportacion(),
    });
    if (onToastRef.current) onToastRef.current('Libro diario exportado exitosamente a Excel.');
  };

  const handleExportarCSV = () => {
    if (movimientosAExportar.length === 0) {
      if (onToastRef.current) onToastRef.current('No hay movimientos para exportar.', 'error');
      return;
    }
    exportarACSV({
      nombreArchivo: nombreArchivoLibro(),
      columnas: prepararColumnasLibroDiario(),
      filas: movimientosAExportar,
      ...construirResumenesExportacion(),
    });
    if (onToastRef.current) onToastRef.current('Libro diario exportado exitosamente a CSV.');
  };

  // Lista recortada a mostrar según la paginación progresiva
  const movimientosVisibles = useMemo(() => {
    if (!expandido) {
      return movimientosFiltrados.slice(0, Math.min(TAMANIO_BLOQUE, totalMovimientos));
    }
    return movimientosFiltrados.slice(0, cantidadVisible);
  }, [movimientosFiltrados, expandido, cantidadVisible, totalMovimientos]);

  const cargarMasBloque = useCallback(() => {
    setCantidadVisible((prev) => Math.min(prev + TAMANIO_BLOQUE, totalMovimientos));
  }, [totalMovimientos]);

  // IntersectionObserver para carga progresiva automática por bloques a medida que se baja
  useEffect(() => {
    if (!expandido || !hayMasMovimientos) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          cargarMasBloque();
        }
      },
      { rootMargin: '250px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [expandido, hayMasMovimientos, cargarMasBloque]);

  return (
    <div className="@container/caja space-y-3 @xl/caja:space-y-5">
      {/* 1. Dynamic Account Tabs Strip */}
      <div className="flex items-center @xl/caja:items-start justify-between gap-2 @xl/caja:gap-3 @xl/caja:flex-wrap">
        {/* En celular se desliza con el dedo; en pantallas anchas las cuentas bajan de fila, porque
            con el mouse no hay forma cómoda de mover una franja horizontal sin barra y las últimas quedaban ocultas. */}
        <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar s-fade-edge pb-1 max-w-full min-w-0 @xl/caja:flex-1 @xl/caja:flex-wrap @xl/caja:overflow-visible">
          {cargandoCuentas && cuentas.length === 0 ? (
            <div className="flex items-center gap-2">
              <div className="h-10 w-32 bg-paper-2 animate-pulse rounded-xl" />
              <div className="h-10 w-36 bg-paper-2 animate-pulse rounded-xl" />
            </div>
          ) : (
            cuentas.map((c) => {
              const estaSeleccionada = c.id === cuentaSeleccionadaId;
              return (
                <button
                  aria-pressed={estaSeleccionada}
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setCuentaSeleccionadaId(c.id);
                  }}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-[13px] font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-2 border ${
                    estaSeleccionada
                      ? 'bg-brand text-brand-contrast border-brand shadow-2xs font-extrabold'
                      : 'bg-surface text-ink hover:bg-paper-2 border-rule'
                  }`}
                >
                  {c.tipo === 'BANCO' ? (
                    <Landmark className="w-4 h-4 shrink-0" />
                  ) : (
                    <Wallet className="w-4 h-4 shrink-0" />
                  )}
                  <span>{c.nombre}</span>
                  {c.activa === false && (
                    <span className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                      (archivada)
                    </span>
                  )}
                  <span
                    className={`text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                      estaSeleccionada
                        ? 'bg-black/10 text-brand-contrast'
                        : 'bg-paper-2 text-ink-2'
                    }`}
                  >
                    {formatearMoneda(c.saldoActual)}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center gap-1.5 @xl/caja:gap-2 shrink-0 pb-1 @xl/caja:pb-0">
          {/* Angosto: solo íconos, para que las cuentas y estas acciones entren en una fila */}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-pressed={verArchivadas}
            aria-label={verArchivadas ? 'Ocultar cuentas archivadas' : 'Ver cuentas archivadas'}
            title={verArchivadas ? 'Ocultar cuentas archivadas' : 'Ver cuentas archivadas'}
            onClick={() => setVerArchivadas((v) => !v)}
            className="min-w-11 min-h-11 @xl/caja:min-w-0 @xl/caja:min-h-10"
          >
            <Archive className="w-4 h-4 shrink-0" />
            <span className="hidden @xl/caja:inline">
              {verArchivadas ? 'Ocultar archivadas' : 'Ver archivadas'}
            </span>
          </Button>
          {puedeGestionarTesoreria && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setCuentaAEditar(null);
                setModalCrearAbierto(true);
              }}
              aria-label="Nueva cuenta"
              title="Nueva cuenta"
              className="min-w-11 min-h-11 @xl/caja:min-w-0 @xl/caja:min-h-10"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span className="hidden @xl/caja:inline">Nueva cuenta</span>
            </Button>
          )}
        </div>
      </div>

      {/* 2. Top Summary Hero Strip */}
      {cuentaActiva ? (
        <div className="p-3 @xl/caja:p-5 rounded-2xl border border-rule bg-paper-2 shadow-2xs transition-colors space-y-3 @xl/caja:space-y-4">
          {/* Cuenta y saldo en una fila también en celular (antes el saldo iba en su propia caja debajo) */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden @md/caja:flex w-11 h-11 rounded-xl bg-brand/15 text-brand items-center justify-center shrink-0">
                {cuentaActiva.tipo === 'BANCO' ? (
                  <Landmark className="w-5 h-5" />
                ) : (
                  <Wallet className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-extrabold text-ink text-lg @xl/caja:text-xl leading-tight truncate">
                  {cuentaActiva.nombre}
                </h3>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="text-xs px-2.5 py-0.5 rounded-md font-semibold bg-paper-3 text-ink-2">
                    {cuentaActiva.tipo === 'CAJA_EFECTIVO'
                      ? 'Caja chica / efectivo'
                      : 'Cuenta bancaria'}
                  </span>
                  {cuentaArchivada ? (
                    <span className="text-xs px-2.5 py-0.5 rounded-md font-bold s-badge-warn">
                      Archivada
                    </span>
                  ) : (
                    <span className="text-xs px-2.5 py-0.5 rounded-md font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Activa</span>
                    </span>
                  )}
                  {cuentaActiva.tipo === 'BANCO' &&
                    !cuentaArchivada &&
                    (cuentaActiva.alias || cuentaActiva.cbu) &&
                    (cuentaActiva.mostrarEnMisCuotas !== false ? (
                      <span className="text-xs px-2.5 py-0.5 rounded-md font-semibold bg-brand/10 text-brand flex items-center gap-1">
                        <Eye className="w-3.5 h-3.5" />
                        <span>Visible en Mis cuotas</span>
                      </span>
                    ) : (
                      <span className="text-xs px-2.5 py-0.5 rounded-md font-semibold bg-paper-3 text-ink-muted flex items-center gap-1">
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Oculta en Mis cuotas</span>
                      </span>
                    ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end text-right shrink-0">
              <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                Saldo<span className="hidden @2xl/caja:inline"> disponible en tiempo real</span>
              </span>
              {estaCargando && cuentaActiva.saldoActual === undefined ? (
                <div
                  className="h-8 @xl/caja:h-9 w-36 rounded-lg bg-paper-3 animate-pulse mt-1"
                  aria-label="Cargando saldo disponible"
                />
              ) : (
                <span className="text-xl @xl/caja:text-3xl font-black text-ink tracking-tight mt-0.5 s-tabular">
                  {formatearMoneda(saldoHero)}
                </span>
              )}
            </div>
          </div>

          {cuentaArchivada && (
            <div className="pt-3 border-t border-rule flex flex-col @xl/caja:flex-row @xl/caja:items-center justify-between gap-2">
              <p className="text-sm text-ink-muted">
                Cuenta archivada: conserva su historial pero no admite ingresos, gastos ni traspasos.
              </p>
              {puedeGestionarTesoreria && (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  loading={reactivandoCuenta}
                  onClick={() => void reactivarCuenta()}
                  leftIcon={<RotateCcw className="w-4 h-4 shrink-0" />}
                  className="shrink-0"
                >
                  Reactivar cuenta
                </Button>
              )}
            </div>
          )}

          {puedeGestionarTesoreria && !cuentaArchivada && (
            <div className="pt-3 border-t border-rule grid grid-cols-4 @xl/caja:flex @xl/caja:flex-wrap @xl/caja:items-center @xl/caja:justify-end gap-1.5 @xl/caja:gap-2">
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => {
                  setIngresoAEditar(null);
                  setModalIngresoAbierto(true);
                }}
                leftIcon={<PlusCircle className="w-4 h-4 shrink-0" />}
                className="bg-emerald-700 hover:bg-emerald-800 text-white justify-center flex-col @xl/caja:flex-row gap-0.5 @xl/caja:gap-2 px-1 @xl/caja:px-4 min-h-14 @xl/caja:min-h-10 text-xs @xl/caja:text-sm"
                title="Registrar ingreso de dinero a esta cuenta"
              >
                Ingreso
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setGastoAEditar(null);
                  setModalGastoAbierto(true);
                }}
                leftIcon={<Receipt className="w-4 h-4 shrink-0" />}
                className="text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 justify-center flex-col @xl/caja:flex-row gap-0.5 @xl/caja:gap-2 px-1 @xl/caja:px-4 min-h-14 @xl/caja:min-h-10 text-xs @xl/caja:text-sm"
                title="Registrar gasto o egreso desde esta cuenta"
              >
                Gasto
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setModalTraspasoAbierto(true)}
                leftIcon={<ArrowLeftRight className="w-4 h-4 shrink-0" />}
                className="justify-center flex-col @xl/caja:flex-row gap-0.5 @xl/caja:gap-2 px-1 @xl/caja:px-4 min-h-14 @xl/caja:min-h-10 text-xs @xl/caja:text-sm"
              >
                Traspaso
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => {
                  setCuentaAEditar(cuentaActiva);
                  setModalCrearAbierto(true);
                }}
                leftIcon={<Pencil className="w-4 h-4 shrink-0" />}
                className="justify-center flex-col @xl/caja:flex-row gap-0.5 @xl/caja:gap-2 px-1 @xl/caja:px-4 min-h-14 @xl/caja:min-h-10 text-xs @xl/caja:text-sm"
              >
                Editar
              </Button>
            </div>
          )}
        </div>
      ) : cargandoCuentas ? (
        <div className="p-4 @xl/caja:p-5 rounded-2xl border border-rule bg-paper-2/60 animate-pulse flex flex-col @2xl/caja:flex-row @2xl/caja:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-paper-3 shrink-0" />
            <div className="space-y-2">
              <div className="h-5 w-40 rounded-lg bg-paper-3" />
              <div className="h-3.5 w-28 rounded bg-paper-3" />
            </div>
          </div>
          <div className="space-y-1.5 @2xl/caja:items-end flex flex-col">
            <div className="h-3 w-36 rounded bg-paper-3" />
            <div className="h-8 w-32 rounded-lg bg-paper-3" />
          </div>
        </div>
      ) : null}

      {/* 3. Date Filter / Arqueo Bar & Search */}
      <div className="p-3 @xl/caja:p-5 rounded-2xl border border-rule bg-surface shadow-2xs space-y-3 @xl/caja:space-y-3.5">
        {/* Buscador en vivo del Libro Diario */}
        <div className="relative w-full">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            aria-label="Buscar por concepto, miembro, rubro, tipo o monto" placeholder="Buscar movimiento..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl border border-rule text-base @xl/caja:text-[15px] focus:border-brand outline-none bg-paper-2 text-ink placeholder:text-ink-muted transition-colors [&::-webkit-search-cancel-button]:hidden"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Limpiar búsqueda"
              className="min-w-[38px] min-h-[38px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="flex flex-col @3xl/caja:flex-row @3xl/caja:items-center justify-between gap-3 pt-1.5 border-t border-rule/50">
          {/* Quick 1-tap arqueo buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar s-fade-edge pb-1">
            <span className="text-[13px] font-bold text-ink-muted mr-1 hidden @xl/caja:inline flex items-center gap-1">
              <Calendar className="w-4 h-4" />
              <span>Período:</span>
            </span>

            <button
              aria-pressed={filtroRapido === 'hoy'}
              type="button"
              onClick={() => aplicarFiltroRapido('hoy')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition cursor-pointer shrink-0 border ${
                filtroRapido === 'hoy'
                  ? 'bg-brand/15 text-brand border-brand/40 shadow-2xs'
                  : 'bg-paper-2 text-ink-2 hover:text-ink border-rule'
              }`}
            >
              Hoy (Arqueo)
            </button>

            <button
              aria-pressed={filtroRapido === 'semana'}
              type="button"
              onClick={() => aplicarFiltroRapido('semana')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition cursor-pointer shrink-0 border ${
                filtroRapido === 'semana'
                  ? 'bg-brand/15 text-brand border-brand/40 shadow-2xs'
                  : 'bg-paper-2 text-ink-2 hover:text-ink border-rule'
              }`}
            >
              Esta semana
            </button>

            <button
              aria-pressed={filtroRapido === 'mes'}
              type="button"
              onClick={() => aplicarFiltroRapido('mes')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition cursor-pointer shrink-0 border ${
                filtroRapido === 'mes'
                  ? 'bg-brand/15 text-brand border-brand/40 shadow-2xs'
                  : 'bg-paper-2 text-ink-2 hover:text-ink border-rule'
              }`}
            >
              Este mes
            </button>

            <button
              aria-pressed={filtroRapido === 'todo'}
              type="button"
              onClick={() => aplicarFiltroRapido('todo')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition cursor-pointer shrink-0 border ${
                filtroRapido === 'todo'
                  ? 'bg-brand/15 text-brand border-brand/40 shadow-2xs'
                  : 'bg-paper-2 text-ink-2 hover:text-ink border-rule'
              }`}
            >
              Todo el histórico
            </button>

            {/* Angosto: las fechas exactas quedan plegadas detrás de este chip */}
            <button
              type="button"
              aria-expanded={mostrarFechas}
              onClick={() => setMostrarFechas((v) => !v)}
              className={`@xl/caja:hidden min-h-[38px] px-3.5 py-1.5 rounded-xl text-[13px] font-bold transition cursor-pointer shrink-0 border inline-flex items-center gap-1.5 ${
                mostrarFechas
                  ? 'bg-brand/15 text-brand border-brand/40'
                  : 'bg-paper-2 text-ink-2 hover:text-ink border-rule'
              }`}
            >
              <Calendar className="w-4 h-4" />
              Fechas
            </button>
          </div>

          {/* Date Range Inputs */}
          <div
            className={`${mostrarFechas ? 'grid' : 'hidden'} grid-cols-2 @xl/caja:flex @xl/caja:items-center gap-2 w-full @3xl/caja:w-auto`}
          >
            <div className="flex flex-col @xl/caja:flex-row @xl/caja:items-center gap-1 @xl/caja:gap-1.5 text-[13px] text-ink-2">
              <label htmlFor="fecha-desde-input" className="font-semibold text-ink-muted">
                Desde:
              </label>
              <input
                id="fecha-desde-input"
                type="date"
                value={fechaDesde}
                onChange={(e) => {
                  setFechaDesde(e.target.value);
                  setFiltroRapido('todo');
                }}
                className="w-full @xl/caja:w-auto min-h-[42px] rounded-xl border border-rule bg-paper-2 px-3 py-1.5 text-[13px] text-ink focus:border-brand outline-none"
              />
            </div>

            <div className="flex flex-col @xl/caja:flex-row @xl/caja:items-center gap-1 @xl/caja:gap-1.5 text-[13px] text-ink-2">
              <label htmlFor="fecha-hasta-input" className="font-semibold text-ink-muted">
                Hasta:
              </label>
              <div className="flex items-center gap-1 w-full @xl/caja:w-auto">
                <input
                  id="fecha-hasta-input"
                  type="date"
                  value={fechaHasta}
                  onChange={(e) => {
                    setFechaHasta(e.target.value);
                    setFiltroRapido('todo');
                  }}
                  className="flex-1 @xl/caja:w-auto min-h-[42px] rounded-xl border border-rule bg-paper-2 px-3 py-1.5 text-[13px] text-ink focus:border-brand outline-none"
                />

                {hayFiltroFecha && (
                  <button
                    type="button"
                    onClick={() => aplicarFiltroRapido('todo')}
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center p-2 text-ink-muted hover:text-ink rounded-xl border border-rule hover:bg-paper-2 transition cursor-pointer shrink-0"
                    title="Limpiar fechas"
                    aria-label="Limpiar fechas"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Chronological Ledger Table (Libro Diario) */}
      <div className="bg-surface rounded-2xl border border-rule shadow-xs overflow-hidden transition-colors">
        <div className="p-4 @xl/caja:p-5 border-b border-rule flex flex-col @xl/caja:flex-row @xl/caja:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-brand" />
            <h4 className="font-extrabold text-ink text-lg">
              Libro diario de movimientos
            </h4>
          </div>
          <div className="flex items-center gap-3">
            {estaCargando ? (
              <div
                className="h-4 w-24 rounded-md bg-paper-2 animate-pulse"
                aria-label="Cargando cantidad de operaciones"
              />
            ) : (
              <span className="text-[13px] font-semibold text-ink-muted">
                {expandido && totalMovimientos > TAMANIO_BLOQUE
                  ? `Mostrando ${movimientosVisibles.length} de ${totalMovimientos} operaciones`
                  : `${totalMovimientos} ${totalMovimientos === 1 ? 'operación' : 'operaciones'}`}
              </span>
            )}
            <BotonExportar
              size="sm"
              disabled={totalMovimientos === 0}
              onExportarExcel={handleExportarExcel}
              onExportarCSV={handleExportarCSV}
              tituloTooltip="Exportar libro diario filtrado como hoja de cálculo"
            />
          </div>
        </div>

        {/* Loading state */}
        {estaCargando && (
          <div className="p-8 space-y-3">
            <div className="h-8 bg-paper-2 animate-pulse rounded-xl w-full" />
            <div className="h-8 bg-paper-2 animate-pulse rounded-xl w-full" />
            <div className="h-8 bg-paper-2 animate-pulse rounded-xl w-full" />
          </div>
        )}

        {/* Error state */}
        {!estaCargando && errorLibro && (
          <div className="p-8 text-center space-y-3">
            <p className="text-[15px] font-semibold text-rose-600 dark:text-rose-400">
              {errorLibro}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={cargarLibroDiario}
              leftIcon={<RotateCcw className="w-4 h-4" />}
            >
              Reintentar
            </Button>
          </div>
        )}

        {/* Empty state: sin resultados de búsqueda */}
        {!estaCargando &&
          !errorLibro &&
          cuentaSeleccionadaId &&
          movimientosInvertidos.length > 0 &&
          totalMovimientos === 0 && (
            <div className="p-10 text-center space-y-3">
              <Search className="w-8 h-8 text-ink-muted opacity-40 mx-auto" />
              <p className="text-[15px] font-bold text-ink">
                No se encontraron movimientos que coincidan con &ldquo;{busqueda}&rdquo;
              </p>
              <p className="text-[13px] text-ink-muted">
                Intentá con otro término o limpiá la búsqueda.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setBusqueda('')}
                leftIcon={<X className="w-4 h-4" />}
                className="mx-auto"
              >
                Limpiar búsqueda
              </Button>
            </div>
          )}

        {/* Empty state: cuenta seleccionada sin movimientos en el período */}
        {!estaCargando &&
          !errorLibro &&
          cuentaSeleccionadaId &&
          movimientosInvertidos.length === 0 && (
            <div className="p-10 text-center space-y-2">
              <p className="text-[15px] font-bold text-ink">
                No hay movimientos registrados en este período
              </p>
              <p className="text-[13px] text-ink-muted max-w-md mx-auto">
                Los cobros de cuotas, campamentos o traspasos asignados a esta cuenta se
                reflejarán cronológicamente aquí.
              </p>
            </div>
          )}

        {/* Empty state: sin cuentas creadas */}
        {!estaCargando && !errorLibro && cuentas.length === 0 && (
          <div className="p-10 text-center space-y-2">
            <p className="text-[15px] font-bold text-ink">
              No hay cuentas financieras creadas
            </p>
            <p className="text-[13px] text-ink-muted max-w-md mx-auto">
              Creá una caja chica o cuenta bancaria para comenzar a registrar movimientos.
            </p>
          </div>
        )}

        {/* Desktop Ledger Table */}
        {!estaCargando && !errorLibro && cuentaSeleccionadaId && (totalMovimientos > 0 || hayFiltroFecha) && (
          <div className="hidden @2xl/caja:block overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-paper-2 border-b border-rule text-xs uppercase tracking-wider text-ink-muted font-bold">
                <tr>
                  <th scope="col" className="py-3.5 px-4">Fecha / hora</th>
                  <th scope="col" className="py-3.5 px-4">Concepto y tipo</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Ingreso (+)</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Salida (-)</th>
                  <th scope="col" className="py-3.5 px-4 text-right">Saldo acumulado</th>
                  <th scope="col" className="py-3.5 px-4">Registrado Por</th>
                  {puedeGestionarTesoreria && (
                    <th scope="col" className="py-3.5 px-4 text-center">Acciones</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {/* Movimientos cronológicos invertidos (más recientes primero) */}
                {movimientosVisibles.map((m) => {
                  const tipoConfig = obtenerEtiquetaTipoMovimiento(m.tipo);
                  const usuarioNombre = m.creadoPor
                    ? `${m.creadoPor.nombre} ${m.creadoPor.apellido}`.trim()
                    : `Usuario #${m.creadoPorUsuarioId}`;

                  return (
                    <tr
                      key={m.id}
                      className="hover:bg-paper-2/50 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap text-ink-2">
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-ink-muted" />
                          <span>{formatearFechaHora(m.fecha)}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5">
                          <div className="font-bold text-ink text-[15px] leading-snug">
                            {m.conceptoTexto}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-block text-xs font-semibold px-2.5 py-0.5 rounded-full border ${tipoConfig.badgeClass}`}
                            >
                              {tipoConfig.texto}
                            </span>
                            {m.rubro?.nombre && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                                <Tag className="w-3 h-3" />
                                <span>{m.rubro.nombre}</span>
                              </span>
                            )}
                            {m.miembroNombre &&
                              !m.conceptoTexto
                                .toLowerCase()
                                .includes(m.miembroNombre.toLowerCase()) && (
                                <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-paper-2 border border-rule text-ink-2">
                                  <User className="w-3.5 h-3.5 text-ink-muted" />
                                  <span>{m.miembroNombre}</span>
                                </span>
                              )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap font-bold text-emerald-600 dark:text-emerald-400">
                        {m.montoIngreso > 0 ? (
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowDownRight className="w-4 h-4" />
                            <span>+{formatearMoneda(m.montoIngreso)}</span>
                          </span>
                        ) : (
                          <span className="text-ink-muted font-normal">-</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap font-bold text-rose-600 dark:text-rose-400">
                        {m.montoEgreso > 0 ? (
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowUpRight className="w-4 h-4" />
                            <span>-{formatearMoneda(m.montoEgreso)}</span>
                          </span>
                        ) : (
                          <span className="text-ink-muted font-normal">-</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap font-black text-ink text-[15px]">
                        {formatearMoneda(m.saldoAcumulado)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-ink-muted text-[13px]">
                        <div className="flex items-center gap-1.5">
                          <User className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                          <span className="truncate max-w-[130px]">{usuarioNombre}</span>
                        </div>
                      </td>

                      {puedeGestionarTesoreria && (
                        <td className="py-3 px-4 whitespace-nowrap text-center">
                          {m.tipo === 'INGRESO_OTRO' && (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setIngresoAEditar({
                                    id: m.id,
                                    fecha: m.fecha,
                                    montoIngreso: Number(m.montoIngreso),
                                    conceptoTexto: m.conceptoTexto,
                                    rubroId: m.rubroId || m.rubro?.id,
                                    cuentaId: m.cuentaId,
                                  });
                                  setModalIngresoAbierto(true);
                                }}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
                                title="Modificar este ingreso"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMovimientoAEliminar(m);
                                  setModalConfirmarEliminar(true);
                                }}
                                disabled={eliminandoId === m.id}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer"
                                title="Eliminar este ingreso (deshacer disponible)"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                          {m.tipo === 'EGRESO_GASTO' && m.gastoId && (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setGastoAEditar({
                                    id: m.gastoId!,
                                    fecha: m.fecha,
                                    monto: Number(m.montoEgreso),
                                    descripcion: m.gasto?.descripcion || m.conceptoTexto,
                                    rubroId: m.rubroId || m.rubro?.id || 0,
                                    cuentaId: m.cuentaId,
                                    comprobanteNro: m.gasto?.comprobanteNro ?? null,
                                    comprobanteArchivo: m.gasto?.comprobanteArchivo ?? null,
                                  });
                                  setModalGastoAbierto(true);
                                }}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
                                title="Modificar este gasto"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {m.gasto?.comprobanteArchivo && (
                                <BotonComprobanteGasto
                                  gastoId={m.gastoId}
                                  archivo={m.gasto.comprobanteArchivo}
                                  className="p-1.5"
                                />
                              )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}

                {/* Fila final de Saldo Anterior cuando hay filtro de fecha (al final del historial invertido) */}
                {hayFiltroFecha && (!hayMasMovimientos || !expandido) && (
                  <tr className="bg-paper-2/60 font-semibold text-ink-2">
                    <td className="py-3 px-4 text-ink-muted italic">
                      Al inicio del período
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-ink">
                        Saldo anterior / arrastre
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-ink-muted">-</td>
                    <td className="py-3 px-4 text-right text-ink-muted">-</td>
                    <td className="py-3 px-4 text-right font-extrabold text-ink">
                      {formatearMoneda(saldoAnterior)}
                    </td>
                    <td className="py-3 px-4 text-ink-muted text-xs">
                      Sistema
                    </td>
                    {puedeGestionarTesoreria && (
                      <td className="py-3 px-4 text-center text-ink-muted">-</td>
                    )}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Mobile Responsive Cards Fallback */}
        {!estaCargando && !errorLibro && cuentaSeleccionadaId && totalMovimientos > 0 && (
          <div className="@2xl/caja:hidden divide-y divide-rule">
            {movimientosVisibles.map((m) => {
              const tipoConfig = obtenerEtiquetaTipoMovimiento(m.tipo);
              const usuarioNombre = m.creadoPor
                ? `${m.creadoPor.nombre} ${m.creadoPor.apellido}`.trim()
                : `Usuario #${m.creadoPorUsuarioId}`;

              return (
                <div key={m.id} className="p-4 space-y-2.5 hover:bg-paper-2/40 transition">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h5 className="font-bold text-ink text-sm leading-snug">
                        {m.conceptoTexto}
                      </h5>
                      <span className="text-xs text-ink-muted flex items-center gap-1 mt-0.5">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{formatearFechaHora(m.fecha)}</span>
                      </span>
                      {m.miembroNombre &&
                        !m.conceptoTexto
                          .toLowerCase()
                          .includes(m.miembroNombre.toLowerCase()) && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-0.5 rounded-full bg-paper-2 border border-rule text-ink-2 mt-1.5">
                            <User className="w-3.5 h-3.5 text-ink-muted" />
                            <span>{m.miembroNombre}</span>
                          </span>
                        )}
                    </div>

                    <div className="text-right shrink-0">
                      {m.montoIngreso > 0 && (
                        <span className="font-extrabold text-sm text-emerald-600 dark:text-emerald-400 block">
                          +{formatearMoneda(m.montoIngreso)}
                        </span>
                      )}
                      {m.montoEgreso > 0 && (
                        <span className="font-extrabold text-sm text-rose-600 dark:text-rose-400 block">
                          -{formatearMoneda(m.montoEgreso)}
                        </span>
                      )}
                      <span className="text-xs font-bold text-ink-muted block mt-0.5">
                        Saldo: {formatearMoneda(m.saldoAcumulado)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-rule/50 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`font-semibold px-2.5 py-0.5 rounded-full border ${tipoConfig.badgeClass}`}
                      >
                        {tipoConfig.texto}
                      </span>
                      {m.rubro?.nombre && (
                        <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                          <Tag className="w-3 h-3" />
                          <span>{m.rubro.nombre}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-ink-muted truncate">{usuarioNombre}</span>
                      {puedeGestionarTesoreria && m.tipo === 'INGRESO_OTRO' && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setIngresoAEditar({
                                id: m.id,
                                fecha: m.fecha,
                                montoIngreso: Number(m.montoIngreso),
                                conceptoTexto: m.conceptoTexto,
                                rubroId: m.rubroId || m.rubro?.id,
                                cuentaId: m.cuentaId,
                              });
                              setModalIngresoAbierto(true);
                            }}
                            className="flex items-center justify-center min-w-10 min-h-10 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
                            title="Modificar ingreso"
                            aria-label="Modificar ingreso"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMovimientoAEliminar(m);
                              setModalConfirmarEliminar(true);
                            }}
                            className="flex items-center justify-center p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition cursor-pointer s-touch-icon"
                            title="Eliminar ingreso"
                            aria-label="Eliminar ingreso"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      {puedeGestionarTesoreria && m.tipo === 'EGRESO_GASTO' && m.gastoId && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setGastoAEditar({
                                id: m.gastoId!,
                                fecha: m.fecha,
                                monto: Number(m.montoEgreso),
                                descripcion: m.gasto?.descripcion || m.conceptoTexto,
                                rubroId: m.rubroId || m.rubro?.id || 0,
                                cuentaId: m.cuentaId,
                                comprobanteNro: m.gasto?.comprobanteNro ?? null,
                                comprobanteArchivo: m.gasto?.comprobanteArchivo ?? null,
                              });
                              setModalGastoAbierto(true);
                            }}
                            className="flex items-center justify-center min-w-10 min-h-10 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 transition cursor-pointer"
                            title="Modificar gasto"
                            aria-label="Modificar gasto"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      {m.tipo === 'EGRESO_GASTO' && m.gastoId && m.gasto?.comprobanteArchivo && (
                        <BotonComprobanteGasto
                          gastoId={m.gastoId}
                          archivo={m.gasto.comprobanteArchivo}
                          className="p-1.5 s-touch-icon"
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}

            {hayFiltroFecha && (!hayMasMovimientos || !expandido) && (
              <div className="p-4 bg-paper-2/60 space-y-1 text-[13px]">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-ink">Saldo anterior</span>
                  <span className="font-black text-ink">
                    {formatearMoneda(saldoAnterior)}
                  </span>
                </div>
                <span className="text-xs text-ink-muted block">
                  Arrastre acumulado antes del período
                </span>
              </div>
            )}
          </div>
        )}

        {/* Sentinel para carga progresiva automática por bloques */}
        <div ref={sentinelRef} className="h-1 w-full" />

        {/* 1. Botón inicial: Ver movimientos anteriores */}
        {!expandido && totalMovimientos > TAMANIO_BLOQUE && (
          <div className="p-4 @xl/caja:p-5 text-center bg-paper-2/40 border-t border-rule flex flex-col items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setExpandido(true);
                setCantidadVisible(Math.min(TAMANIO_BLOQUE * 2, totalMovimientos));
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand text-brand-contrast font-extrabold text-[13px] hover:opacity-90 active:scale-98 transition flex items-center gap-2 cursor-pointer shadow-2xs"
            >
              <ChevronDown className="w-4 h-4" />
              <span>Ver movimientos anteriores ({totalMovimientos - TAMANIO_BLOQUE} más)</span>
            </button>
            <span className="text-xs text-ink-muted">
              Mostrando los {TAMANIO_BLOQUE} movimientos más recientes de {totalMovimientos}
            </span>
          </div>
        )}

        {/* 2. Estado expandido con más bloques pendientes */}
        {expandido && hayMasMovimientos && (
          <div className="p-4 text-center border-t border-rule flex flex-col @xl/caja:flex-row items-center justify-center gap-3 bg-paper-2/30">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-muted">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>
                Cargando movimientos anteriores ({movimientosVisibles.length} de {totalMovimientos})...
              </span>
            </div>
            <button
              type="button"
              onClick={cargarMasBloque}
              className="text-xs font-bold text-brand hover:underline cursor-pointer"
            >
              Cargar siguientes {Math.min(TAMANIO_BLOQUE, totalMovimientos - cantidadVisible)} ahora
            </button>
          </div>
        )}

        {/* 3. Estado expandido: todos los movimientos cargados */}
        {expandido && !hayMasMovimientos && totalMovimientos > TAMANIO_BLOQUE && (
          <div className="p-3.5 bg-paper-2/40 border-t border-rule text-center text-xs text-ink-muted flex items-center justify-center gap-3 flex-wrap">
            <span>✓ Se mostraron todos los movimientos ({totalMovimientos})</span>
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="font-bold text-brand hover:underline cursor-pointer flex items-center gap-1"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              Volver arriba
            </button>
          </div>
        )}

        {/* 5. Bottom summary bar */}
        {!estaCargando && datosLibroListos && libroDiario && (
          <div className="p-4 @xl/caja:p-5 bg-paper-2 border-t border-rule">
            <div className="grid grid-cols-1 @xl/caja:grid-cols-3 gap-3 text-center @xl/caja:text-left">
              <div className="p-3.5 rounded-xl bg-surface border border-rule">
                <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Total ingresos período
                </span>
                <span className="text-lg @xl/caja:text-xl font-black text-emerald-600 dark:text-emerald-400">
                  +{formatearMoneda(libroDiario.totalIngresosPeriodo)}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-rule">
                <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Total salidas período
                </span>
                <span className="text-lg @xl/caja:text-xl font-black text-rose-600 dark:text-rose-400">
                  -{formatearMoneda(libroDiario.totalEgresosPeriodo)}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-surface border border-rule">
                <span className="block text-xs font-bold uppercase tracking-wider text-ink-muted">
                  Saldo final del período
                </span>
                <span className="text-base @xl/caja:text-lg font-black text-ink">
                  {formatearMoneda(libroDiario.saldoFinalPeriodo)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Modales */}
      {modalCrearAbierto && (
        <ModalCrearCuentaFinanciera
          abierto={modalCrearAbierto}
          cuentaAEditar={cuentaAEditar}
          onCerrar={() => {
            setModalCrearAbierto(false);
            setCuentaAEditar(null);
          }}
          onCuentaCreada={(cuentaGuardada) => {
            const nuevoId = cuentaGuardada?.id ?? cuentaAEditar?.id;
            cargarCuentas(nuevoId);
          }}
          onCuentaEliminada={(cuenta, eliminadoPermanente) => {
            cargarCuentas();
            mostrarToastConDeshacer(
              eliminadoPermanente
                ? `Cuenta "${cuenta.nombre}" eliminada.`
                : `Cuenta "${cuenta.nombre}" archivada como inactiva.`,
              async () => {
                try {
                  if (eliminadoPermanente) {
                    await api.post('/tesoreria/cuentas', {
                      nombre: cuenta.nombre,
                      tipo: cuenta.tipo,
                      unidadId: cuenta.unidadId ?? null,
                      alias: cuenta.alias ?? null,
                      cbu: cuenta.cbu ?? null,
                      titular: cuenta.titular ?? null,
                      mostrarEnMisCuotas: cuenta.mostrarEnMisCuotas ?? true,
                    });
                  } else {
                    await api.post(`/tesoreria/cuentas/${cuenta.id}/restaurar`);
                  }
                  void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });
                  await cargarCuentas(cuenta.id);
                  useToastStore.getState().mostrarToast(`Cuenta "${cuenta.nombre}" restaurada.`);
                } catch (err: any) {
                  const msg = traducirErrorAmigable(err, 'No se pudo restaurar la cuenta.');
                  useToastStore.getState().mostrarToast(msg, 'error');
                }
              },
            );
          }}
          onToast={onToast}
        />
      )}

      {modalTraspasoAbierto && (
        <ModalTraspasoCuentas
          abierto={modalTraspasoAbierto}
          cuentas={cuentasOperables}
          cuentaOrigenInicialId={cuentaSeleccionadaId ?? undefined}
          onCerrar={() => setModalTraspasoAbierto(false)}
          onTransferenciaExitosa={() => {
            cargarCuentas(cuentaSeleccionadaId ?? undefined);
            cargarLibroDiario();
          }}
          onToast={onToast}
        />
      )}

      {modalIngresoAbierto && (
        <ModalRegistrarIngreso
          abierto={modalIngresoAbierto}
          ingresoAEditar={ingresoAEditar}
          cuentaIdInicial={cuentaSeleccionadaId}
          onCerrar={() => {
            setModalIngresoAbierto(false);
            setIngresoAEditar(null);
          }}
          onIngresoRegistrado={(msg) => {
            if (onToast) onToast(msg, 'exito');
            cargarCuentas(cuentaSeleccionadaId ?? undefined);
            cargarLibroDiario();
          }}
        />
      )}

      {modalGastoAbierto && (
        <ModalRegistrarGasto
          abierto={modalGastoAbierto}
          gastoAEditar={gastoAEditar}
          cuentaIdInicial={cuentaSeleccionadaId}
          onCerrar={() => {
            setModalGastoAbierto(false);
            setGastoAEditar(null);
          }}
          onGastoRegistrado={(msg) => {
            if (onToast) onToast(msg, 'exito');
            cargarCuentas(cuentaSeleccionadaId ?? undefined);
            cargarLibroDiario();
          }}
        />
      )}

      {modalConfirmarEliminar && movimientoAEliminar && (
        <ModalConfirmacion
          abierto={modalConfirmarEliminar}
          onCerrar={() => !eliminandoId && setModalConfirmarEliminar(false)}
          onConfirmar={ejecutarEliminacionIngreso}
          titulo="Eliminar ingreso"
          tipo="peligro"
          textoConfirmar={eliminandoId ? 'Eliminando...' : 'Sí, eliminar ingreso'}
          textoCancelar="Cancelar"
          cargando={Boolean(eliminandoId)}
          mensaje={
            <div className="space-y-3">
              <p className="text-sm text-ink leading-relaxed">
                ¿Estás seguro de que deseas eliminar el ingreso{' '}
                <strong className="text-ink font-bold">"{movimientoAEliminar.conceptoTexto}"</strong> por{' '}
                <strong className="text-ink font-bold">{formatearMoneda(Number(movimientoAEliminar.montoIngreso))}</strong>?
              </p>
              <p className="text-xs text-ink-muted leading-relaxed">
                El saldo de la cuenta se recalculará automáticamente. Podrás deshacer esta acción durante unos segundos.
              </p>
            </div>
          }
        />
      )}
    </div>
  );
};
