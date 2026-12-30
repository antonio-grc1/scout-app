import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
  Gift,
  Layers,
  Loader2,
  Medal,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import { useCicloActivo } from '../../store/cicloStore';
import { RAMA_COLORS, type RamaColorConfig } from '../../lib/ramaColors';
import { normalizarTextoBusqueda, traducirErrorAmigable } from '../../lib/formatters';
import {
  listarCeremoniasPendientes,
  obtenerPanelProgresion,
  type MiembroPanelProgresion,
} from '../../services/progresion.service';
import { PASOS_PROGRESION_ROVER } from '../../data/competenciasRovers';
import { ModalAccionesMasivasProgresion } from '../../components/progresion/ModalAccionesMasivasProgresion';
import { PanelCatalogoProgresion } from '../../components/progresion/PanelCatalogoProgresion';
import { PanelCeremoniasProgresion } from '../../components/progresion/PanelCeremoniasProgresion';
import { PanelPendientesValidacion } from '../../components/progresion/PanelPendientesValidacion';
import { VistaProgresionMiembro } from '../../components/progresion/VistaProgresionMiembro';
import { Button, SegmentedTabs, type SegmentedTabItem } from '../../components/ui';
import { useTextoFiltroUrl } from '../../hooks/useTextoFiltroUrl';
import {
  actualizarSearchParams,
  construirUrlLista,
  crearEstadoRetornoLista,
  parsearEnteroPositivoParam,
  parsearEnumParam,
} from '../../lib/navegacionLista';

type TabPaginaProgresion = 'seguimiento' | 'pendientes' | 'ceremonias' | 'catalogo';
type FiltroLista = 'todos' | 'pendientes' | 'sin_avance';
const FILTROS_PROGRESION_VALIDOS: readonly FiltroLista[] = ['todos', 'pendientes', 'sin_avance'];

function etiquetaEtapaRover(etapaId: string | null): string {
  if (!etapaId) return 'Ambientación';
  return PASOS_PROGRESION_ROVER.find((p) => p.id === etapaId)?.nombre ?? etapaId;
}

function esRamaTipo(ramaNombre: string, clave: 'lobat' | 'scout' | 'caminant' | 'rover'): boolean {
  const n = ramaNombre.toLowerCase();
  if (clave === 'lobat') return n.includes('lobat') || n.includes('manada');
  return n.includes(clave);
}

function colorDeRama(ramaNombre: string): RamaColorConfig {
  if (esRamaTipo(ramaNombre, 'lobat')) return RAMA_COLORS.lobatos;
  if (esRamaTipo(ramaNombre, 'scout')) return RAMA_COLORS.scout;
  if (esRamaTipo(ramaNombre, 'caminant')) return RAMA_COLORS.caminantes;
  if (esRamaTipo(ramaNombre, 'rover')) return RAMA_COLORS.rover;
  return RAMA_COLORS.otro;
}

export const ProgresionPage: React.FC = () => {
  const caps = useCapabilities();
  const { esHistorico } = useCicloActivo();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');

  const miembroIdParam = Number(searchParams.get('miembro'));
  const miembroSeleccionadoId =
    Number.isInteger(miembroIdParam) && miembroIdParam > 0 ? miembroIdParam : null;

  const prevMiembroRef = useRef<number | null>(miembroSeleccionadoId);
  useEffect(() => {
    if (prevMiembroRef.current !== null && prevMiembroRef.current !== miembroSeleccionadoId) {
      void queryClient.invalidateQueries({ queryKey: ['progresion-panel'] });
    }
    prevMiembroRef.current = miembroSeleccionadoId;
  }, [miembroSeleccionadoId, queryClient]);

  const [
    busqueda,
    setBusqueda,
    { onBlur: onBlurBusqueda, sincronizarLocal: sincronizarBusquedaLocal },
  ] = useTextoFiltroUrl('q');

  const unidadFiltroLocal = useMemo<'ALL' | number>(
    () => parsearEnteroPositivoParam(searchParams.get('unidad')) ?? 'ALL',
    [searchParams],
  );
  const filtroLista = useMemo<FiltroLista>(
    () => parsearEnumParam(searchParams.get('filtro'), FILTROS_PROGRESION_VALIDOS, 'todos'),
    [searchParams],
  );

  const setUnidadFiltroLocal = useCallback(
    (nueva: 'ALL' | number) => {
      actualizarSearchParams(
        setSearchParams,
        { unidad: nueva === 'ALL' ? null : String(nueva) },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setFiltroLista = useCallback(
    (updater: FiltroLista | ((prev: FiltroLista) => FiltroLista)) => {
      const next = typeof updater === 'function' ? updater(filtroLista) : updater;
      actualizarSearchParams(
        setSearchParams,
        { filtro: next === 'todos' ? null : next },
        { replace: true },
      );
    },
    [filtroLista, setSearchParams],
  );

  // Si el usuario eligió una sección concreta en el selector superior de la app, la respetamos
  const unidadQueryId =
    typeof activeUnitId === 'number'
      ? activeUnitId
      : typeof unidadFiltroLocal === 'number'
        ? unidadFiltroLocal
        : undefined;

  const [modalMasivo, setModalMasivo] = useState<'insignia' | 'hito' | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['progresion-panel', unidadQueryId ?? 'ALL'],
    queryFn: () => obtenerPanelProgresion(unidadQueryId),
    staleTime: 45 * 1000,
  });

  const unidades = data?.unidades ?? [];
  const miembros = data?.miembros ?? [];
  const puedeEditarCatalogo = Boolean(caps.canEditProgresion || data?.puedeEditarCatalogo);
  const puedeVerPendientes = Boolean(caps.canEditProgresion && !esHistorico);

  const { data: ceremoniasData } = useQuery({
    queryKey: ['progresion-ceremonias-pendientes', unidadQueryId ?? 'ALL'],
    queryFn: () => listarCeremoniasPendientes(unidadQueryId),
    enabled: puedeVerPendientes,
    staleTime: 60 * 1000,
  });
  const totalCeremoniasPendientes = ceremoniasData?.totalPendientes ?? 0;

  const tabActiva: TabPaginaProgresion =
    tabParam === 'catalogo' && puedeEditarCatalogo
      ? 'catalogo'
      : tabParam === 'pendientes' && puedeVerPendientes
        ? 'pendientes'
        : tabParam === 'ceremonias' && puedeVerPendientes
          ? 'ceremonias'
          : !caps.canViewProgresionUnidad && puedeEditarCatalogo
            ? 'catalogo'
            : 'seguimiento';

  const resumen = useMemo(() => {
    const total = miembros.length;
    const conPendientes = miembros.filter((m) => m.pendientesValidar > 0).length;
    const totalPendientes = miembros.reduce((acc, m) => acc + m.pendientesValidar, 0);
    const totalInsignias = miembros.reduce((acc, m) => acc + m.insigniasTotal, 0);
    const sinAvance = miembros.filter(
      (m) =>
        m.hitosLogrados === 0 &&
        m.cartasElegidas === 0 &&
        m.desafiosCumplidos === 0 &&
        m.metasRoverTotal === 0 &&
        m.insigniasTotal === 0,
    ).length;
    const promedioHitos =
      total > 0
        ? Math.round(miembros.reduce((acc, m) => acc + m.porcentajeHitos, 0) / total)
        : 0;
    return { total, conPendientes, totalPendientes, totalInsignias, sinAvance, promedioHitos };
  }, [miembros]);

  const miembrosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return miembros.filter((m) => {
      if (filtroLista === 'pendientes' && m.pendientesValidar === 0) return false;
      if (
        filtroLista === 'sin_avance' &&
        (m.hitosLogrados > 0 ||
          m.cartasElegidas > 0 ||
          m.desafiosCumplidos > 0 ||
          m.metasRoverTotal > 0 ||
          m.insigniasTotal > 0)
      ) {
        return false;
      }
      if (q) {
        const hay = normalizarTextoBusqueda(
          `${m.apellido} ${m.nombre} ${m.dni} ${m.ramaNombre} ${m.unidadNombre}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [miembros, filtroLista, busqueda]);

  const miembroSeleccionado: MiembroPanelProgresion | null = useMemo(() => {
    if (!miembroSeleccionadoId) return null;
    return miembros.find((m) => m.usuarioId === miembroSeleccionadoId) ?? null;
  }, [miembros, miembroSeleccionadoId]);

  const indiceSeleccionado = useMemo(() => {
    if (!miembroSeleccionadoId) return -1;
    return miembrosFiltrados.findIndex((m) => m.usuarioId === miembroSeleccionadoId);
  }, [miembrosFiltrados, miembroSeleccionadoId]);

  const cambiarTab = (nueva: TabPaginaProgresion) => {
    const next = new URLSearchParams(searchParams);
    if (nueva === 'catalogo' || nueva === 'pendientes' || nueva === 'ceremonias') {
      next.set('tab', nueva);
      next.delete('miembro');
    } else {
      next.delete('tab');
    }
    setSearchParams(next, { replace: true });
  };

  const seleccionarMiembro = (usuarioId: number | null) => {
    const next = new URLSearchParams(searchParams);
    next.delete('tab');
    const qNorm = busqueda.trim();
    if (qNorm) next.set('q', qNorm);
    else next.delete('q');
    if (usuarioId) {
      next.set('miembro', String(usuarioId));
    } else {
      next.delete('miembro');
    }
    setSearchParams(next, { replace: false });
  };

  const enFichaMiembro = tabActiva === 'seguimiento' && miembroSeleccionadoId !== null;

  return (
    <div className="s-zona-tactil space-y-3">
      {/* Cabecera: compacta, y oculta mientras se trabaja sobre un protagonista */}
      {!enFichaMiembro && (
        <section className="s-card rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Award className="w-6 h-6 text-brand shrink-0" />
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
                Progresión Personal
              </h1>
              {resumen.totalPendientes > 0 && tabActiva === 'seguimiento' && (
                <span className="px-3 py-1 rounded-full text-[13px] font-extrabold s-badge-warn s-tabular">
                  {resumen.totalPendientes} pendiente{resumen.totalPendientes === 1 ? '' : 's'} de
                  validar
                </span>
              )}
            </div>
            <p className="hidden sm:block text-sm text-ink-muted">
              Acompañá el recorrido de los protagonistas de tu rama, validá desafíos y administrá
              etapas, proyectos e insignias desde un solo lugar.
            </p>
          </div>

          {(puedeEditarCatalogo || puedeVerPendientes) && (
            <SegmentedTabs
              items={(
                [
                  {
                    id: 'seguimiento' as const,
                    label: 'Seguimiento',
                    icon: <Users className="w-4 h-4" />,
                  },
                  ...(puedeVerPendientes
                    ? [
                        {
                          id: 'pendientes' as const,
                          label: 'Por validar',
                          icon: <Clock className="w-4 h-4" />,
                          badge: resumen.totalPendientes > 0 ? resumen.totalPendientes : undefined,
                        },
                        {
                          id: 'ceremonias' as const,
                          label: 'Ceremonias',
                          icon: <Gift className="w-4 h-4" />,
                          badge: totalCeremoniasPendientes > 0 ? totalCeremoniasPendientes : undefined,
                        },
                      ]
                    : []),
                  ...(puedeEditarCatalogo
                    ? [
                        {
                          id: 'catalogo' as const,
                          label: 'Catálogo',
                          icon: <Layers className="w-4 h-4" />,
                        },
                      ]
                    : []),
                ] satisfies SegmentedTabItem<TabPaginaProgresion>[]
              )}
              activeId={tabActiva}
              onChange={cambiarTab}
              ariaLabel="Secciones de progresión"
              className="max-w-full @3xl/main:shrink-0"
            />
          )}
        </section>
      )}

      {tabActiva === 'catalogo' && puedeEditarCatalogo ? (
        <PanelCatalogoProgresion />
      ) : tabActiva === 'ceremonias' && puedeVerPendientes ? (
        <div className="space-y-3">
          {activeUnitId === 'ALL' && unidades.length > 1 && (
            <div className="s-card rounded-2xl px-4 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap">
              <span className="text-sm font-bold text-ink-muted shrink-0">Sección:</span>
              <button
                type="button"
                aria-pressed={unidadFiltroLocal === 'ALL'}
                onClick={() => setUnidadFiltroLocal('ALL')}
                className={`min-h-9 px-3 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unidadFiltroLocal === 'ALL'
                    ? 'bg-ink text-surface border-ink'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                Todas
              </button>
              {unidades.map((u) => {
                const activa = unidadFiltroLocal === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => setUnidadFiltroLocal(activa ? 'ALL' : u.id)}
                    className={`min-h-9 px-3 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activa
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                    }`}
                  >
                    {u.nombre}
                  </button>
                );
              })}
            </div>
          )}
          <PanelCeremoniasProgresion
            unidadId={unidadQueryId}
            onAbrirMiembro={(uid) => seleccionarMiembro(uid)}
          />
        </div>
      ) : tabActiva === 'pendientes' && puedeVerPendientes ? (
        <div className="space-y-3">
          {activeUnitId === 'ALL' && unidades.length > 1 && (
            <div className="s-card rounded-2xl px-4 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap">
              <span className="text-sm font-bold text-ink-muted shrink-0">Sección:</span>
              <button
                type="button"
                aria-pressed={unidadFiltroLocal === 'ALL'}
                onClick={() => setUnidadFiltroLocal('ALL')}
                className={`min-h-9 px-3 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unidadFiltroLocal === 'ALL'
                    ? 'bg-ink text-surface border-ink'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                Todas
              </button>
              {unidades.map((u) => {
                const activa = unidadFiltroLocal === u.id;
                return (
                  <button
                    key={u.id}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => setUnidadFiltroLocal(activa ? 'ALL' : u.id)}
                    className={`min-h-9 px-3 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      activa
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                    }`}
                  >
                    {u.nombre}
                  </button>
                );
              })}
            </div>
          )}
          <PanelPendientesValidacion
            unidadId={unidadQueryId}
            onAbrirMiembro={(uid) => seleccionarMiembro(uid)}
          />
        </div>
      ) : miembroSeleccionadoId ? (
        /* Vista completa de progresión del protagonista elegido (sin salir de /progresion) */
        <div className="space-y-3">
          {/* Barra del protagonista: queda fija arriba para cambiar de persona o volver sin scrollear */}
          <div className="sticky top-16 z-20 s-card bg-surface shadow-md rounded-2xl px-2.5 py-2 sm:px-3.5 flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => seleccionarMiembro(null)}
              aria-label="Volver al listado"
              title="Volver al listado"
              className="s-btn-sec min-h-11 min-w-11 px-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="hidden @2xl/main:inline">Listado</span>
            </button>

            <div className="min-w-0 flex-1">
              {miembroSeleccionado ? (
                <>
                  <div className="text-base sm:text-lg font-extrabold text-ink leading-tight truncate">
                    {miembroSeleccionado.apellido}, {miembroSeleccionado.nombre}
                  </div>
                  <div className="text-[13px] text-ink-muted truncate">
                    {miembroSeleccionado.unidadNombre} · DNI {miembroSeleccionado.dni}
                  </div>
                </>
              ) : (
                <div className="text-base font-extrabold text-ink">Progresión del protagonista</div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {indiceSeleccionado >= 0 && miembrosFiltrados.length > 1 && (
                <>
                  <button
                    type="button"
                    disabled={indiceSeleccionado <= 0}
                    onClick={() =>
                      seleccionarMiembro(miembrosFiltrados[indiceSeleccionado - 1].usuarioId)
                    }
                    aria-label="Protagonista anterior"
                    title="Protagonista anterior"
                    className="s-btn-ghost min-h-9 min-w-9 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 px-2.5 rounded-[10px] text-sm inline-flex items-center justify-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                    <span className="hidden @4xl/main:inline">Anterior</span>
                  </button>
                  <span className="hidden sm:inline text-[13px] font-bold text-ink-muted s-tabular px-1">
                    {indiceSeleccionado + 1}/{miembrosFiltrados.length}
                  </span>
                  <button
                    type="button"
                    disabled={indiceSeleccionado >= miembrosFiltrados.length - 1}
                    onClick={() =>
                      seleccionarMiembro(miembrosFiltrados[indiceSeleccionado + 1].usuarioId)
                    }
                    aria-label="Protagonista siguiente"
                    title="Protagonista siguiente"
                    className="s-btn-ghost min-h-9 min-w-9 [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:min-w-11 px-2.5 rounded-[10px] text-sm inline-flex items-center justify-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <span className="hidden @4xl/main:inline">Siguiente</span>
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              <Link
                to={`/miembros/${miembroSeleccionadoId}?tab=progresion`}
                state={crearEstadoRetornoLista(
                  construirUrlLista('/progresion', searchParams, { q: busqueda.trim() || null }),
                  'Progresión',
                )}
                aria-label="Abrir expediente"
                title="Abrir expediente"
                className="s-btn-sec min-h-11 min-w-11 px-3 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-4.5 h-4.5" />
                <span className="hidden @3xl/main:inline">Expediente</span>
              </Link>
            </div>
          </div>

          <VistaProgresionMiembro usuarioId={miembroSeleccionadoId} esHistorico={esHistorico} />
        </div>
      ) : isLoading ? (
        <div className="s-card rounded-2xl p-12 flex flex-col items-center justify-center gap-3 text-ink-muted">
          <Loader2 className="w-7 h-7 animate-spin text-brand" />
          <span className="text-base font-bold">Cargando progreso de la rama…</span>
        </div>
      ) : isError ? (
        <div className="s-card rounded-2xl p-8 text-center space-y-4">
          <p className="text-base font-semibold text-ink-2">
            {traducirErrorAmigable(error, 'No se pudo cargar el panel de progresión.')}
          </p>
          <Button type="button" variant="secondary" onClick={() => void refetch()}>
            <RefreshCw className="w-4 h-4" />
            Reintentar
          </Button>
        </div>
      ) : (
        /* Panel de seguimiento de protagonistas de la rama */
        <div className="space-y-3">
          {/* Métricas rápidas */}
          <div className="grid grid-cols-2 @3xl/main:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="s-card rounded-2xl px-4 py-3.5">
              <div className="text-[13px] font-bold text-ink-muted">Protagonistas</div>
              <div className="text-2xl font-extrabold text-ink s-tabular mt-0.5">
                {resumen.total}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setFiltroLista((f) => (f === 'pendientes' ? 'todos' : 'pendientes'))
              }
              aria-pressed={filtroLista === 'pendientes'}
              className={`s-card rounded-2xl px-4 py-3.5 text-left transition-colors cursor-pointer ${
                filtroLista === 'pendientes' ? 'ring-2 ring-amber-500' : 'hover:bg-paper-2'
              }`}
            >
              <div className="text-[13px] font-bold text-ink-muted">Pendientes de validar</div>
              <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 s-tabular mt-0.5">
                {resumen.totalPendientes}
                {resumen.conPendientes > 0 && (
                  <span className="text-sm font-semibold text-ink-muted ml-1.5">
                    ({resumen.conPendientes} pers.)
                  </span>
                )}
              </div>
            </button>
            <div className="s-card rounded-2xl px-4 py-3.5">
              <div className="text-[13px] font-bold text-ink-muted">Avance promedio etapas</div>
              <div className="text-2xl font-extrabold text-ink s-tabular mt-0.5">
                {resumen.promedioHitos}%
              </div>
            </div>
            <div className="s-card rounded-2xl px-4 py-3.5">
              <div className="text-[13px] font-bold text-ink-muted">Insignias registradas</div>
              <div className="text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 s-tabular mt-0.5">
                {resumen.totalInsignias}
              </div>
            </div>
          </div>

          {/* Filtros de estado, buscador y sección */}
          <section className="s-card rounded-2xl p-3 sm:p-4 space-y-3">
            <div className="flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-2.5">
              <div
                className="flex overflow-x-auto no-scrollbar max-w-full w-fit rounded-[13px] border border-rule bg-paper-2 p-1 gap-1"
                role="group"
                aria-label="Filtrar protagonistas"
              >
                {(
                  [
                    { id: 'todos', label: 'Todos', cant: resumen.total },
                    { id: 'pendientes', label: 'Por validar', cant: resumen.conPendientes },
                    { id: 'sin_avance', label: 'Sin inicio', cant: resumen.sinAvance },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={filtroLista === opt.id}
                    onClick={() => setFiltroLista(opt.id)}
                    className={`min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 py-1.5 rounded-[9px] text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      filtroLista === opt.id
                        ? 'bg-surface text-ink font-bold shadow-[var(--shadow-tab-active)]'
                        : 'text-ink-muted hover:text-ink font-semibold'
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="s-tabular min-w-5 px-1.5 rounded-full bg-paper-3 text-xs leading-5">{opt.cant}</span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full @3xl/main:w-auto @3xl/main:justify-end">
                {puedeVerPendientes && miembros.length > 0 && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setModalMasivo('insignia')}
                    >
                      <Medal className="w-4 h-4 text-brand" />
                      Insignia en masa
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setModalMasivo('hito')}
                    >
                      <CheckSquare className="w-4 h-4 text-brand" />
                      Validar hito en masa
                    </Button>
                  </>
                )}

                <div className="relative w-full @3xl/main:w-72">
                  <Search className="w-4.5 h-4.5 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    onBlur={onBlurBusqueda}
                    placeholder="Buscar protagonista o DNI…"
                    aria-label="Buscar protagonista"
                    className="s-input w-full min-h-11 pl-10 pr-11 py-2.5 rounded-xl text-base sm:text-sm"
                  />
                  {busqueda && (
                    <button
                      type="button"
                      onClick={() => setBusqueda('')}
                      aria-label="Limpiar búsqueda"
                      className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4.5 h-4.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Selector rápido de sección cuando el usuario ve más de una rama/sección y no fijó una arriba */}
            {activeUnitId === 'ALL' && unidades.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-3 border-t border-rule -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap">
                <span className="text-sm font-bold text-ink-muted shrink-0">Sección:</span>
                <button
                  type="button"
                  aria-pressed={unidadFiltroLocal === 'ALL'}
                  onClick={() => setUnidadFiltroLocal('ALL')}
                  className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    unidadFiltroLocal === 'ALL'
                      ? 'bg-ink text-surface border-ink'
                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                  }`}
                >
                  Todas
                </button>
                {unidades.map((u) => {
                  const activa = unidadFiltroLocal === u.id;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      aria-pressed={activa}
                      onClick={() => setUnidadFiltroLocal(activa ? 'ALL' : u.id)}
                      className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activa
                          ? 'bg-brand text-brand-contrast border-brand'
                          : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                      }`}
                    >
                      {u.nombre}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Grilla de tarjetas de protagonistas: ocupa todo el ancho disponible */}
          {miembrosFiltrados.length === 0 ? (
            <div className="s-panel rounded-2xl p-10 text-center space-y-3">
              <Compass className="w-10 h-10 text-ink-muted mx-auto opacity-60" />
              <p className="text-base font-bold text-ink">
                {filtroLista === 'pendientes'
                  ? 'No hay desafíos ni acciones pendientes de validar.'
                  : 'No se encontraron protagonistas con ese filtro.'}
              </p>
              {(filtroLista !== 'todos' || busqueda) && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    sincronizarBusquedaLocal('');
                    actualizarSearchParams(
                      setSearchParams,
                      { filtro: null, q: null },
                      { replace: true },
                    );
                  }}
                >
                  Ver todos
                </Button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3 @7xl/main:grid-cols-4 gap-3">
              {miembrosFiltrados.map((m) => {
                const cfgRama = colorDeRama(m.ramaNombre);
                const esLobatos = esRamaTipo(m.ramaNombre, 'lobat');
                const esScout = esRamaTipo(m.ramaNombre, 'scout');
                const esCaminantes = esRamaTipo(m.ramaNombre, 'caminant');
                const esRovers = esRamaTipo(m.ramaNombre, 'rover');

                return (
                  <button
                    key={m.usuarioId}
                    type="button"
                    onClick={() => seleccionarMiembro(m.usuarioId)}
                    className={`s-card s-card-hover rounded-2xl border-l-4 ${cfgRama.borderClases} p-4 sm:p-5 text-left flex flex-col justify-between gap-3.5 cursor-pointer focus-visible:outline-2 focus-visible:outline-focus`}
                  >
                    <div className="space-y-3 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base sm:text-lg font-extrabold text-ink leading-tight truncate">
                            {m.apellido}, {m.nombre}
                          </h3>
                          <div className="text-[13px] text-ink-muted mt-0.5 truncate">
                            {m.unidadNombre}
                          </div>
                        </div>

                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border shrink-0 ${cfgRama.badgeClases}`}
                        >
                          {m.ramaNombre}
                        </span>
                      </div>

                      {/* Barra de progreso de etapas/hitos */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[13px]">
                          <span className="font-bold text-ink-muted">
                            {esCaminantes
                              ? '4 Elementos / hitos'
                              : esRovers
                                ? 'Etapas y Momentos'
                                : 'Etapas e hitos'}
                            : {m.hitosLogrados}/{m.hitosTotal}
                          </span>
                          <span className="font-extrabold text-ink s-tabular">
                            {m.porcentajeHitos}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-paper-3 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand transition-all duration-300"
                            style={{ width: `${Math.min(100, m.porcentajeHitos)}%` }}
                          />
                        </div>
                      </div>

                      {/* Chips específicos por rama */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {(esLobatos || esScout || esCaminantes) && (
                          <span className="px-2.5 py-1 rounded-full text-[13px] font-bold bg-paper-2 border border-rule text-ink-2 s-tabular">
                            {m.cartasElegidas}{' '}
                            {esLobatos ? 'rastros' : esCaminantes ? 'fichas' : 'cartas'} ·{' '}
                            {m.desafiosCumplidos} acciones
                          </span>
                        )}

                        {esRovers && (
                          <span className="px-2.5 py-1 rounded-full text-[13px] font-bold bg-paper-2 border border-rule text-ink-2">
                            {etiquetaEtapaRover(m.etapaRoverActual)} · {m.metasRoverLogradas}/
                            {m.metasRoverTotal} metas
                          </span>
                        )}

                        {(esCaminantes || esRovers) && (
                          <span
                            className={`px-2.5 py-1 rounded-full text-[13px] font-bold s-tabular ${
                              m.camposCubiertos >= 4
                                ? 's-badge-ok'
                                : 'bg-paper-2 border border-rule text-ink-2'
                            }`}
                          >
                            {m.camposCubiertos}/5 campos
                          </span>
                        )}

                        {m.insigniasTotal > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[13px] font-bold bg-paper-2 border border-rule text-ink-2 s-tabular">
                            <Medal className="w-4 h-4 text-brand" />
                            {m.insigniasTotal}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="w-full flex items-center justify-between gap-2 pt-3 border-t border-rule">
                      {m.pendientesValidar > 0 ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[13px] font-extrabold s-badge-warn s-tabular">
                          <Clock className="w-4 h-4" />
                          {m.pendientesValidar} por validar
                        </span>
                      ) : m.desafiosValidados > 0 || m.hitosLogrados > 0 ? (
                        <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          Al día
                        </span>
                      ) : (
                        <span className="text-[13px] font-semibold text-ink-muted">Sin avances aún</span>
                      )}

                      <span className="text-sm font-extrabold text-brand">Abrir progresión →</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {modalMasivo && (
        <ModalAccionesMasivasProgresion
          abierto={Boolean(modalMasivo)}
          modo={modalMasivo}
          miembros={miembros}
          onCerrar={() => setModalMasivo(null)}
        />
      )}
    </div>
  );
};
