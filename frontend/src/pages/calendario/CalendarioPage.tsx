import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Cake,
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  ExternalLink,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Tent,
  Ticket,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import { Drawer } from '../../components/ui';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import { useConfirmar } from '../../hooks/useConfirmar';
import {
  formatearFechaHora,
  formatearFechaLargaUTC,
  obtenerHoyLocalISO,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  TIPO_ACTIVIDAD_LABELS,
  eliminarActividadCalendario,
  invalidarCalendarioQueries,
  obtenerCalendario,
  type ItemCalendario,
  type OrigenCalendario,
  type TipoActividadCalendario,
} from '../../services/calendario.service';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import {
  construirUrlGoogleCalendar,
  descargarCalendarioIcs,
  type EventoIcs,
} from '../../utils/exportadorIcs';
import { ModalActividadCalendario } from './ModalActividadCalendario';
import { ModalConectarCalendario } from './ModalConectarCalendario';
import { ModalConfigCalendario } from './ModalConfigCalendario';
import {
  actualizarSearchParams,
  construirUrlLista,
  crearEstadoRetornoLista,
  parsearEnumParam,
} from '../../lib/navegacionLista';

type FiltroOrigen =
  | 'TODOS'
  | 'ACTIVIDAD'
  | 'CAMPAMENTO'
  | 'EVENTO'
  | 'CUMPLEANOS'
  | 'VENCIMIENTO_CUOTA';

const FILTROS_ORIGEN_VALIDOS: readonly FiltroOrigen[] = [
  'TODOS',
  'ACTIVIDAD',
  'CAMPAMENTO',
  'EVENTO',
  'CUMPLEANOS',
  'VENCIMIENTO_CUOTA',
];
const VISTAS_CALENDARIO_VALIDAS = ['mes', 'agenda'] as const;

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const ORIGEN_UI: Record<
  OrigenCalendario,
  { label: string; pillCls: string; badgeCls: string; icon: React.ReactNode }
> = {
  ACTIVIDAD: {
    label: 'Actividad',
    pillCls: 'bg-brand/12 text-brand border-brand/30 hover:bg-brand/20',
    badgeCls: 's-badge-brand',
    icon: <Calendar className="w-3.5 h-3.5 shrink-0" />,
  },
  CAMPAMENTO: {
    label: 'Campamento',
    pillCls:
      'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20',
    badgeCls: 's-badge-ok',
    icon: <Tent className="w-3.5 h-3.5 shrink-0" />,
  },
  CAMPAMENTO_LIMITE: {
    label: 'Límite confirmación',
    pillCls:
      'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35 hover:bg-amber-500/25',
    badgeCls: 's-badge-warn',
    icon: <Clock className="w-3.5 h-3.5 shrink-0" />,
  },
  EVENTO: {
    label: 'Evento',
    pillCls:
      'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/30 hover:bg-violet-500/20',
    badgeCls: 's-badge-info',
    icon: <Ticket className="w-3.5 h-3.5 shrink-0" />,
  },
  VENCIMIENTO_CUOTA: {
    label: 'Vencimiento',
    pillCls:
      'bg-rose-500/12 text-rose-700 dark:text-rose-300 border-rose-500/30 hover:bg-rose-500/20',
    badgeCls: 's-badge-err',
    icon: <CreditCard className="w-3.5 h-3.5 shrink-0" />,
  },
  CUMPLEANOS: {
    label: 'Cumpleaños',
    pillCls:
      'bg-pink-500/12 text-pink-700 dark:text-pink-300 border-pink-500/30 hover:bg-pink-500/20',
    badgeCls:
      'bg-pink-500/12 text-pink-700 dark:text-pink-300 border border-pink-500/30',
    icon: <Cake className="w-3.5 h-3.5 shrink-0" />,
  },
};

function rangoDelMes(anio: number, mesIdx: number): { desde: string; hasta: string } {
  const mesStr = String(mesIdx + 1).padStart(2, '0');
  const ultimoDia = new Date(Date.UTC(anio, mesIdx + 1, 0)).getUTCDate();
  return {
    desde: `${anio}-${mesStr}-01`,
    hasta: `${anio}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`,
  };
}

function construirGrillaMes(anio: number, mesIdx: number): Array<{
  iso: string;
  dia: number;
  enMesActual: boolean;
}> {
  const primerDia = new Date(Date.UTC(anio, mesIdx, 1));
  const ultimoDia = new Date(Date.UTC(anio, mesIdx + 1, 0)).getUTCDate();
  // Lunes = 0 .. Domingo = 6
  const offsetInicio = (primerDia.getUTCDay() + 6) % 7;
  const celdas: Array<{ iso: string; dia: number; enMesActual: boolean }> = [];

  for (let i = offsetInicio - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(anio, mesIdx, -i));
    celdas.push({
      iso: d.toISOString().slice(0, 10),
      dia: d.getUTCDate(),
      enMesActual: false,
    });
  }
  for (let d = 1; d <= ultimoDia; d++) {
    const iso = `${anio}-${String(mesIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    celdas.push({ iso, dia: d, enMesActual: true });
  }
  while (celdas.length % 7 !== 0) {
    const extra = celdas.length - offsetInicio - ultimoDia + 1;
    const d = new Date(Date.UTC(anio, mesIdx + 1, extra));
    celdas.push({
      iso: d.toISOString().slice(0, 10),
      dia: d.getUTCDate(),
      enMesActual: false,
    });
  }
  return celdas;
}

function aEventoIcs(item: ItemCalendario): EventoIcs {
  return {
    uid: item.id,
    titulo: item.titulo,
    descripcion: item.descripcion,
    lugar: item.lugar,
    fechaInicio: item.todoElDia ? item.fechaInicioLocal : item.fechaInicio,
    fechaFin: item.todoElDia ? item.fechaFinLocal : item.fechaFin,
    todoElDia: item.todoElDia,
  };
}

function formatearHorarioItem(item: ItemCalendario): string {
  if (item.todoElDia) {
    if (item.fechaFinLocal && item.fechaFinLocal !== item.fechaInicioLocal) {
      return `${formatearFechaLargaUTC(item.fechaInicioLocal)} al ${formatearFechaLargaUTC(item.fechaFinLocal)} · Todo el día`;
    }
    return `${formatearFechaLargaUTC(item.fechaInicioLocal)} · Todo el día`;
  }
  const inicioTxt = formatearFechaHora(item.fechaInicio);
  if (!item.fechaFin) return inicioTxt;
  if (item.fechaFinLocal === item.fechaInicioLocal) {
    const horaFin = new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(item.fechaFin));
    return `${inicioTxt} a ${horaFin} hs`;
  }
  return `${inicioTxt} al ${formatearFechaHora(item.fechaFin)}`;
}

function etiquetaDestinoRuta(item: ItemCalendario): string {
  if (item.origen === 'CAMPAMENTO' || item.origen === 'CAMPAMENTO_LIMITE') {
    return 'Ir a Campamentos';
  }
  if (item.origen === 'EVENTO') return 'Ver evento';
  if (item.origen === 'CUMPLEANOS') return 'Ver expediente';
  if (item.rutaInterna === '/mi-espacio?tab=cuotas') return 'Ver mis cuotas';
  if (item.rutaInterna?.startsWith('/tesoreria')) return 'Ir a Tesorería';
  return 'Ver detalle';
}

export const CalendarioPage: React.FC = () => {
  const usuario = useAuthStore((s) => s.usuario);
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { cicloAnio, esHistorico } = useCicloActivo();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const [searchParams, setSearchParams] = useSearchParams();

  const hoyIso = obtenerHoyLocalISO();
  const anioHoy = Number(hoyIso.slice(0, 4));
  const mesIdxHoy = Number(hoyIso.slice(5, 7)) - 1;
  const vistaDefault: 'mes' | 'agenda' =
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'mes';
  const puedeEditarEnCiclo = caps.canEditCalendario && !esHistorico;

  const { anio, mesIdx } = useMemo(() => {
    const rawMes = searchParams.get('mes');
    const match = rawMes ? /^(\d{4})-(\d{2})$/.exec(rawMes) : null;
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12) {
        return { anio: y, mesIdx: m - 1 };
      }
    }
    return { anio: esHistorico ? cicloAnio : anioHoy, mesIdx: mesIdxHoy };
  }, [searchParams, anioHoy, mesIdxHoy, esHistorico, cicloAnio]);

  // Al cambiar el ciclo operativo global, limpiar ?mes= para mostrar el año del ciclo elegido.
  const prevCicloRef = useRef(cicloAnio);
  useEffect(() => {
    if (prevCicloRef.current !== cicloAnio) {
      prevCicloRef.current = cicloAnio;
      actualizarSearchParams(setSearchParams, { mes: null }, { replace: true });
    }
  }, [cicloAnio, setSearchParams]);

  const filtroOrigen = useMemo<FiltroOrigen>(
    () => parsearEnumParam(searchParams.get('origen'), FILTROS_ORIGEN_VALIDOS, 'TODOS'),
    [searchParams],
  );
  const vista = useMemo<'mes' | 'agenda'>(
    () => parsearEnumParam(searchParams.get('vista'), VISTAS_CALENDARIO_VALIDAS, vistaDefault),
    [searchParams, vistaDefault],
  );

  const setFiltroOrigen = useCallback(
    (nuevo: FiltroOrigen) => {
      actualizarSearchParams(
        setSearchParams,
        { origen: nuevo === 'TODOS' ? null : nuevo },
        { replace: true },
      );
    },
    [setSearchParams],
  );
  const setVista = useCallback(
    (nueva: 'mes' | 'agenda') => {
      actualizarSearchParams(
        setSearchParams,
        { vista: nueva === vistaDefault ? null : nueva },
        { replace: true },
      );
    },
    [setSearchParams, vistaDefault],
  );

  const [itemSeleccionado, setItemSeleccionado] = useState<ItemCalendario | null>(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [modalConectarAbierto, setModalConectarAbierto] = useState(false);
  const [modalConfigAbierto, setModalConfigAbierto] = useState(false);
  const [actividadAEditar, setActividadAEditar] = useState<ItemCalendario | null>(null);
  const [fechaPreseleccionada, setFechaPreseleccionada] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<number | null>(null);

  // Abrir modal de nueva actividad si viene desde Ctrl+K (?nuevo=1)
  useEffect(() => {
    if (searchParams.get('nuevo') === '1' && puedeEditarEnCiclo) {
      setActividadAEditar(null);
      setFechaPreseleccionada(hoyIso);
      setModalAbierto(true);
      actualizarSearchParams(setSearchParams, { nuevo: null }, { replace: true });
    }
  }, [searchParams, setSearchParams, puedeEditarEnCiclo, hoyIso]);

  const rango = useMemo(() => rangoDelMes(anio, mesIdx), [anio, mesIdx]);
  const grillaMes = useMemo(() => construirGrillaMes(anio, mesIdx), [anio, mesIdx]);

  const calendarioQuery = useQuery({
    queryKey: ['calendario', usuario?.id, rango.desde, rango.hasta, activeUnitId],
    enabled: Boolean(usuario?.id),
    staleTime: 30_000,
    queryFn: () =>
      obtenerCalendario({
        desde: rango.desde,
        hasta: rango.hasta,
        unidadId: activeUnitId !== 'ALL' ? activeUnitId : undefined,
      }),
  });

  const unidadesQuery = useQuery({
    queryKey: ['unidades-org', usuario?.id],
    enabled:
      Boolean(usuario?.id) &&
      caps.canEditCalendario &&
      caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar'),
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const res = await api.get('/organizacion/unidades');
      return Array.isArray(res.data)
        ? (res.data as Array<{ id: number; nombre: string; activa?: boolean }>)
        : [];
    },
  });

  const unidadesActivas = useMemo(
    () => (unidadesQuery.data ?? []).filter((u) => u.activa !== false),
    [unidadesQuery.data],
  );

  const itemsFiltrados = useMemo(() => {
    const todos = calendarioQuery.data?.items ?? [];
    if (filtroOrigen === 'TODOS') return todos;
    if (filtroOrigen === 'CAMPAMENTO') {
      return todos.filter(
        (i) => i.origen === 'CAMPAMENTO' || i.origen === 'CAMPAMENTO_LIMITE',
      );
    }
    return todos.filter((i) => i.origen === filtroOrigen);
  }, [calendarioQuery.data?.items, filtroOrigen]);

  // Mapa fecha YYYY-MM-DD → items que ocurren ese día (soporta campamentos multi-día)
  const itemsPorDia = useMemo(() => {
    const mapa = new Map<string, ItemCalendario[]>();
    for (const celda of grillaMes) {
      if (!celda.enMesActual) continue;
      const delDia = itemsFiltrados.filter(
        (it) => it.fechaInicioLocal <= celda.iso && it.fechaFinLocal >= celda.iso,
      );
      if (delDia.length > 0) mapa.set(celda.iso, delDia);
    }
    return mapa;
  }, [grillaMes, itemsFiltrados]);

  // Agrupación por fecha inicio para vista Agenda
  const agendaAgrupada = useMemo(() => {
    const grupos = new Map<string, ItemCalendario[]>();
    for (const it of itemsFiltrados) {
      const clave = it.fechaInicioLocal;
      const lista = grupos.get(clave) ?? [];
      lista.push(it);
      grupos.set(clave, lista);
    }
    return Array.from(grupos.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [itemsFiltrados]);

  const cambiarMes = (delta: number) => {
    const d = new Date(Date.UTC(anio, mesIdx + delta, 1));
    const nextAnio = d.getUTCFullYear();
    const nextMesIdx = d.getUTCMonth();
    const esMesHoy = nextAnio === anioHoy && nextMesIdx === mesIdxHoy;
    actualizarSearchParams(
      setSearchParams,
      {
        mes: esMesHoy ? null : `${nextAnio}-${String(nextMesIdx + 1).padStart(2, '0')}`,
      },
      { replace: true },
    );
  };

  const irAHoy = () => {
    actualizarSearchParams(setSearchParams, { mes: null }, { replace: true });
  };

  const abrirNuevaActividad = (fecha?: string) => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para agregar una actividad.', 'advertencia');
      return;
    }
    setActividadAEditar(null);
    setFechaPreseleccionada(fecha ?? hoyIso);
    setModalAbierto(true);
  };

  const handleExportarMesIcs = () => {
    if (itemsFiltrados.length === 0) {
      mostrarToast('No hay actividades en este mes para exportar.', 'advertencia');
      return;
    }
    descargarCalendarioIcs(
      itemsFiltrados.map(aEventoIcs),
      `Calendario_Scout_${MESES_ES[mesIdx]}_${anio}`,
    );
    mostrarToast('Calendario del mes descargado en formato .ics.');
  };

  const handleEliminarActividad = (item: ItemCalendario) => {
    pedirConfirmacion(
      {
        titulo: `Eliminar "${item.titulo}"`,
        mensaje: 'Esta actividad desaparecerá del calendario para todos los destinatarios.',
        textoConfirmar: 'Eliminar actividad',
        peligroso: true,
        tipoImpacto: 'danger',
      },
      async () => {
        setEliminandoId(item.entidadId);
        try {
          await eliminarActividadCalendario(item.entidadId);
          setItemSeleccionado(null);
          invalidarCalendarioQueries(queryClient);
          mostrarToast('Actividad eliminada del calendario.');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err), 'error');
        } finally {
          setEliminandoId(null);
        }
      },
    );
  };

  const chipsFiltro: Array<{ id: FiltroOrigen; label: string }> = [
    { id: 'TODOS', label: 'Todo' },
    { id: 'ACTIVIDAD', label: 'Actividades' },
    { id: 'CAMPAMENTO', label: 'Campamentos' },
    { id: 'EVENTO', label: 'Eventos' },
    { id: 'CUMPLEANOS', label: 'Cumpleaños' },
    { id: 'VENCIMIENTO_CUOTA', label: 'Vencimientos' },
  ];

  return (
    <div className="s-anim-view max-w-7xl mx-auto space-y-5">
      {dialogoConfirmacion}

      {/* Cabecera */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-ink tracking-tight">
            Calendario
          </h1>
          <p className="text-sm text-ink-muted mt-0.5">
            Actividades, campamentos, eventos, cumpleaños y vencimientos en un solo lugar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setModalConfigAbierto(true)}
            className="s-btn-sec min-h-[44px] px-3 rounded-xl text-[13px] sm:text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            title="Elegir qué cumpleaños ver en tu calendario"
          >
            <Cake className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0" />
            <span>Cumpleaños</span>
          </button>

          <button
            type="button"
            onClick={() => setModalConectarAbierto(true)}
            className="s-btn-sec min-h-[44px] px-3.5 rounded-xl text-[13px] sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            title="Suscribir este calendario en Google Calendar, Apple Calendar u Outlook"
          >
            <Link2 className="w-4 h-4 text-brand shrink-0" />
            <span>Conectar calendario</span>
          </button>

          {puedeEditarEnCiclo && (
            <button
              type="button"
              onClick={() => abrirNuevaActividad()}
              className="s-btn-brand min-h-[44px] px-4 rounded-xl text-[13px] sm:text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Nueva actividad</span>
            </button>
          )}
        </div>
      </div>

      {/* Barra de controles: mes + vista + filtros */}
      <div className="s-card rounded-2xl p-3.5 sm:p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => cambiarMes(-1)}
              aria-label="Mes anterior"
              className="s-btn-ghost w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-[10px] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <h2 className="text-base sm:text-lg font-extrabold text-ink min-w-[165px] text-center">
              {MESES_ES[mesIdx]} {anio}
            </h2>
            <button
              type="button"
              onClick={() => cambiarMes(1)}
              aria-label="Mes siguiente"
              className="s-btn-ghost w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-[10px] inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={irAHoy}
              className="s-btn-ghost min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs cursor-pointer ml-1"
            >
              Hoy
            </button>
          </div>

          <div className="inline-flex items-center rounded-xl bg-paper-2 p-1 border border-rule">
            <button
              type="button"
              onClick={() => setVista('mes')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                vista === 'mes'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Mes</span>
            </button>
            <button
              type="button"
              onClick={() => setVista('agenda')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                vista === 'agenda'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {chipsFiltro.map((chip) => {
            const activo = filtroOrigen === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFiltroOrigen(chip.id)}
                className={`min-h-[34px] px-3 rounded-full text-xs font-bold border whitespace-nowrap transition cursor-pointer ${
                  activo
                    ? 'bg-brand text-white border-brand'
                    : 'bg-paper text-ink-2 border-rule hover:bg-paper-2'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido principal */}
      {calendarioQuery.isPending ? (
        <div className="s-card rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-ink-muted">
          <Loader2 className="w-6 h-6 animate-spin text-brand" />
          <span className="text-sm font-semibold">Cargando calendario…</span>
        </div>
      ) : calendarioQuery.isError ? (
        <div className="s-card rounded-2xl p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-ink-2">
            {traducirErrorAmigable(calendarioQuery.error)}
          </p>
          <button
            type="button"
            onClick={() => void calendarioQuery.refetch()}
            className="s-btn-sec min-h-[40px] px-4 rounded-xl text-sm font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : vista === 'mes' ? (
        <div className="s-card rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-rule bg-paper-2/70">
            {DIAS_SEMANA.map((dia) => (
              <div
                key={dia}
                className="py-2.5 px-2 text-center text-xs font-extrabold uppercase tracking-wider text-ink-muted"
              >
                {dia}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-rule/70">
            {grillaMes.map((celda) => {
              const delDia = celda.enMesActual ? (itemsPorDia.get(celda.iso) ?? []) : [];
              const esHoy = celda.iso === hoyIso;
              return (
                <div
                  key={celda.iso}
                  className={`min-h-[96px] sm:min-h-[118px] p-1.5 sm:p-2 flex flex-col gap-1 transition-colors ${
                    celda.enMesActual ? 'bg-surface' : 'bg-paper/60 opacity-45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`w-7 h-7 rounded-full inline-flex items-center justify-center text-xs font-extrabold s-tabular ${
                        esHoy ? 'bg-brand text-white' : 'text-ink-2'
                      }`}
                    >
                      {celda.dia}
                    </span>
                    {celda.enMesActual && puedeEditarEnCiclo && (
                      <button
                        type="button"
                        onClick={() => abrirNuevaActividad(celda.iso)}
                        title={`Agregar actividad el ${formatearFechaLargaUTC(celda.iso)}`}
                        aria-label={`Agregar actividad el ${celda.iso}`}
                        className="w-6 h-6 rounded-lg text-ink-muted hover:text-brand hover:bg-brand/10 inline-flex items-center justify-center cursor-pointer opacity-70 hover:opacity-100 transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1 flex-1 min-w-0">
                    {delDia.slice(0, 3).map((item) => {
                      const ui = ORIGEN_UI[item.origen];
                      return (
                        <button
                          key={`${celda.iso}-${item.id}`}
                          type="button"
                          onClick={() => setItemSeleccionado(item)}
                          className={`w-full px-1.5 py-1 rounded-lg border text-[11px] font-bold text-left truncate flex items-center gap-1 cursor-pointer transition ${ui.pillCls}`}
                          title={item.titulo}
                        >
                          {ui.icon}
                          <span className="truncate">{item.titulo}</span>
                        </button>
                      );
                    })}
                    {delDia.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setVista('agenda')}
                        className="w-full text-[11px] font-extrabold text-brand hover:underline text-left px-1 cursor-pointer"
                      >
                        +{delDia.length - 3} más
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : agendaAgrupada.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center space-y-2.5">
          <Calendar className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
          <p className="text-base font-extrabold text-ink">
            No hay actividades cargadas en {MESES_ES[mesIdx]} {anio}
          </p>
          <p className="text-sm text-ink-muted">
            Cambiá de mes o quitá los filtros para ver el resto de la agenda.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {agendaAgrupada.map(([fechaIso, itemsDia]) => (
            <section key={fechaIso} className="space-y-2">
              <div className="flex items-center gap-2 px-1">
                <span
                  className={`text-xs font-extrabold uppercase tracking-wider ${
                    fechaIso === hoyIso ? 'text-brand' : 'text-ink-muted'
                  }`}
                >
                  {fechaIso === hoyIso ? 'Hoy · ' : ''}
                  {formatearFechaLargaUTC(fechaIso)}
                </span>
              </div>

              <div className="space-y-2.5">
                {itemsDia.map((item) => {
                  const ui = ORIGEN_UI[item.origen];
                  return (
                    <div
                      key={item.id}
                      onClick={() => setItemSeleccionado(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setItemSeleccionado(item);
                        }
                      }}
                      className="s-card s-card-hover rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${ui.badgeCls}`}
                          >
                            {ui.icon}
                            <span>
                              {item.origen === 'ACTIVIDAD'
                                ? (TIPO_ACTIVIDAD_LABELS[
                                    item.subtipo as TipoActividadCalendario
                                  ] ?? ui.label)
                                : ui.label}
                            </span>
                          </span>
                          <span className="text-xs font-semibold text-ink-muted">
                            {item.unidadNombre ?? 'Todo el grupo'}
                          </span>
                        </div>

                        <h3 className="text-base font-extrabold text-ink leading-snug">
                          {item.titulo}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-brand shrink-0" />
                            <span>{formatearHorarioItem(item)}</span>
                          </span>
                          {item.lugar && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-brand shrink-0" />
                              <span>{item.lugar}</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={construirUrlGoogleCalendar(aEventoIcs(item))}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="s-btn-sec min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                          title="Agendar al instante en Google Calendar"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 text-brand" />
                          <span>Google Calendar</span>
                          <ExternalLink className="w-3 h-3 opacity-70" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Drawer de detalle de un ítem del calendario */}
      <Drawer
        abierto={itemSeleccionado !== null}
        onCerrar={() => setItemSeleccionado(null)}
        titulo={itemSeleccionado?.titulo ?? ''}
        subtitulo={
          itemSeleccionado
            ? itemSeleccionado.origen === 'ACTIVIDAD'
              ? (TIPO_ACTIVIDAD_LABELS[itemSeleccionado.subtipo as TipoActividadCalendario] ??
                'Actividad')
              : ORIGEN_UI[itemSeleccionado.origen].label
            : undefined
        }
        footer={
          itemSeleccionado ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {!esHistorico && itemSeleccionado.puedeEditar && itemSeleccionado.origen === 'ACTIVIDAD' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const actual = itemSeleccionado;
                        setItemSeleccionado(null);
                        setActividadAEditar(actual);
                        setModalAbierto(true);
                      }}
                      className="s-btn-sec min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      disabled={eliminandoId === itemSeleccionado.entidadId}
                      onClick={() => handleEliminarActividad(itemSeleccionado)}
                      className="min-h-[42px] px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-900 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <a
                  href={construirUrlGoogleCalendar(aEventoIcs(itemSeleccionado))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="s-btn-sec min-h-[42px] px-3.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <CalendarPlus className="w-4 h-4 text-brand" />
                  <span>Google Calendar</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                </a>
                {itemSeleccionado.rutaInterna && (
                  <Link
                    to={itemSeleccionado.rutaInterna}
                    state={crearEstadoRetornoLista(
                      construirUrlLista('/calendario', searchParams),
                      'Calendario',
                    )}
                    onClick={() => setItemSeleccionado(null)}
                    className="s-btn-brand min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                  >
                    <span>{etiquetaDestinoRuta(itemSeleccionado)}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                )}
              </div>
            </div>
          ) : undefined
        }
      >
        {itemSeleccionado && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${ORIGEN_UI[itemSeleccionado.origen].badgeCls}`}
              >
                {ORIGEN_UI[itemSeleccionado.origen].icon}
                <span>{ORIGEN_UI[itemSeleccionado.origen].label}</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-paper-2 text-ink-2 border border-rule">
                <Users className="w-3.5 h-3.5 text-brand" />
                <span>{itemSeleccionado.unidadNombre ?? 'Todo el grupo'}</span>
              </span>
            </div>

            <div className="s-panel rounded-xl p-3.5 space-y-2.5 text-sm text-ink-2">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                <span>{formatearHorarioItem(itemSeleccionado)}</span>
              </div>
              {itemSeleccionado.lugar && (
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                  <span>{itemSeleccionado.lugar}</span>
                </div>
              )}
            </div>

            {itemSeleccionado.descripcion && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
                  Detalles
                </h4>
                <p className="text-sm text-ink-2 whitespace-pre-line leading-relaxed">
                  {itemSeleccionado.descripcion}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Modal crear / editar actividad */}
      <ModalActividadCalendario
        abierto={modalAbierto}
        actividadAEditar={actividadAEditar}
        fechaPreseleccionada={fechaPreseleccionada}
        unidades={unidadesActivas}
        onCerrar={() => {
          setModalAbierto(false);
          setActividadAEditar(null);
          setFechaPreseleccionada(null);
        }}
      />

      {/* Drawer de suscripción automática a Google Calendar / Apple Calendar / Outlook */}
      <ModalConectarCalendario
        abierto={modalConectarAbierto}
        onCerrar={() => setModalConectarAbierto(false)}
        onDescargarMesIcs={handleExportarMesIcs}
        tieneItemsMes={itemsFiltrados.length > 0}
      />

      {/* Drawer de preferencia personal de cumpleaños (y reglas globales para Jefatura) */}
      <ModalConfigCalendario
        abierto={modalConfigAbierto}
        onCerrar={() => setModalConfigAbierto(false)}
        puedeConfigurarGrupo={caps.canCreateGlobalCalendario}
      />
    </div>
  );
};
