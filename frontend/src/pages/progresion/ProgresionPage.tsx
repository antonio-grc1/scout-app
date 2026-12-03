import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  ExternalLink,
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
  obtenerPanelProgresion,
  type MiembroPanelProgresion,
} from '../../services/progresion.service';
import { PASOS_PROGRESION_ROVER } from '../../data/competenciasRovers';
import { PanelCatalogoProgresion } from '../../components/progresion/PanelCatalogoProgresion';
import { VistaProgresionMiembro } from '../../components/progresion/VistaProgresionMiembro';
import { Button } from '../../components/ui';
import { useTextoFiltroUrl } from '../../hooks/useTextoFiltroUrl';
import {
  actualizarSearchParams,
  construirUrlLista,
  crearEstadoRetornoLista,
  parsearEnteroPositivoParam,
  parsearEnumParam,
} from '../../lib/navegacionLista';

type TabPaginaProgresion = 'seguimiento' | 'catalogo';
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

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['progresion-panel', unidadQueryId ?? 'ALL'],
    queryFn: () => obtenerPanelProgresion(unidadQueryId),
    staleTime: 45 * 1000,
  });

  const unidades = data?.unidades ?? [];
  const miembros = data?.miembros ?? [];
  const puedeEditarCatalogo = Boolean(caps.canEditProgresion || data?.puedeEditarCatalogo);
  const tabActiva: TabPaginaProgresion =
    tabParam === 'catalogo' && puedeEditarCatalogo ? 'catalogo' : 'seguimiento';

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
    if (nueva === 'catalogo') {
      next.set('tab', 'catalogo');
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

  return (
    <div className="space-y-4">
      {/* Cabecera de la página dedicada de Progresión */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Award className="w-5 h-5 text-brand shrink-0" />
              <h1 className="text-lg sm:text-xl font-extrabold text-ink tracking-tight">
                Progresión Personal
              </h1>
              {resumen.totalPendientes > 0 && tabActiva === 'seguimiento' && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold s-badge-warn s-tabular">
                  {resumen.totalPendientes} pendiente{resumen.totalPendientes === 1 ? '' : 's'} de
                  validar
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-ink-muted">
              Acompañá el recorrido de los protagonistas de tu rama, validá desafíos y administrá
              etapas, proyectos e insignias desde un solo lugar.
            </p>
          </div>

          {puedeEditarCatalogo && (
            <div
              className="inline-flex rounded-xl border border-rule bg-paper-2 p-1 gap-1 self-start shrink-0"
              role="tablist"
              aria-label="Secciones de progresión"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tabActiva === 'seguimiento'}
                onClick={() => cambiarTab('seguimiento')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  tabActiva === 'seguimiento'
                    ? 'bg-brand text-brand-contrast shadow-xs'
                    : 'text-ink-2 hover:text-ink hover:bg-paper-3'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Seguimiento</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tabActiva === 'catalogo'}
                onClick={() => cambiarTab('catalogo')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  tabActiva === 'catalogo'
                    ? 'bg-brand text-brand-contrast shadow-xs'
                    : 'text-ink-2 hover:text-ink hover:bg-paper-3'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Catálogo de etapas</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {tabActiva === 'catalogo' && puedeEditarCatalogo ? (
        <PanelCatalogoProgresion />
      ) : miembroSeleccionadoId ? (
        /* Vista completa de progresión del protagonista elegido (sin salir de /progresion) */
        <div className="space-y-3.5">
          <div className="s-card rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => seleccionarMiembro(null)}
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Volver al listado
              </Button>

              {miembroSeleccionado && (
                <div className="min-w-0">
                  <div className="text-sm sm:text-base font-extrabold text-ink leading-tight truncate">
                    {miembroSeleccionado.apellido}, {miembroSeleccionado.nombre}
                  </div>
                  <div className="text-xs text-ink-muted truncate">
                    {miembroSeleccionado.unidadNombre} · DNI {miembroSeleccionado.dni}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              {indiceSeleccionado >= 0 && miembrosFiltrados.length > 1 && (
                <div className="inline-flex items-center gap-1 mr-1">
                  <button
                    type="button"
                    disabled={indiceSeleccionado <= 0}
                    onClick={() =>
                      seleccionarMiembro(miembrosFiltrados[indiceSeleccionado - 1].usuarioId)
                    }
                    aria-label="Protagonista anterior"
                    title="Protagonista anterior"
                    className="s-btn-sec px-2 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Anterior</span>
                  </button>
                  <span className="text-[11px] font-bold text-ink-muted s-tabular px-1">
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
                    className="s-btn-sec px-2 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 disabled:opacity-35 cursor-pointer"
                  >
                    <span className="hidden sm:inline">Siguiente</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <Link
                to={`/miembros/${miembroSeleccionadoId}?tab=progresion`}
                state={crearEstadoRetornoLista(
                  construirUrlLista('/progresion', searchParams, { q: busqueda.trim() || null }),
                  'Progresión',
                )}
                className="s-btn-sec px-2.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Expediente</span>
              </Link>
            </div>
          </div>

          <VistaProgresionMiembro usuarioId={miembroSeleccionadoId} esHistorico={esHistorico} />
        </div>
      ) : isLoading ? (
        <div className="s-card rounded-2xl p-10 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
          <Loader2 className="w-6 h-6 animate-spin text-brand" />
          <span className="text-sm font-bold">Cargando progreso de la rama…</span>
        </div>
      ) : isError ? (
        <div className="s-card rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-ink-2">
            {traducirErrorAmigable(error, 'No se pudo cargar el panel de progresión.')}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </Button>
        </div>
      ) : (
        /* Panel de seguimiento de protagonistas de la rama */
        <div className="space-y-4">
          {/* Métricas rápidas */}
          <div className="grid grid-cols-2 @2xl/main:grid-cols-4 gap-2.5">
            <div className="s-card rounded-2xl px-4 py-3">
              <div className="text-[11px] font-bold text-ink-muted">Protagonistas</div>
              <div className="text-xl font-extrabold text-ink s-tabular mt-0.5">
                {resumen.total}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setFiltroLista((f) => (f === 'pendientes' ? 'todos' : 'pendientes'))
              }
              className={`s-card rounded-2xl px-4 py-3 text-left transition-colors cursor-pointer ${
                filtroLista === 'pendientes' ? 'ring-2 ring-amber-500' : 'hover:bg-paper-2'
              }`}
            >
              <div className="text-[11px] font-bold text-ink-muted">Pendientes de validar</div>
              <div className="text-xl font-extrabold text-amber-600 dark:text-amber-400 s-tabular mt-0.5">
                {resumen.totalPendientes}
                {resumen.conPendientes > 0 && (
                  <span className="text-xs font-semibold text-ink-muted ml-1">
                    ({resumen.conPendientes} pers.)
                  </span>
                )}
              </div>
            </button>
            <div className="s-card rounded-2xl px-4 py-3">
              <div className="text-[11px] font-bold text-ink-muted">Avance promedio etapas</div>
              <div className="text-xl font-extrabold text-ink s-tabular mt-0.5">
                {resumen.promedioHitos}%
              </div>
            </div>
            <div className="s-card rounded-2xl px-4 py-3">
              <div className="text-[11px] font-bold text-ink-muted">Insignias registradas</div>
              <div className="text-xl font-extrabold text-emerald-700 dark:text-emerald-400 s-tabular mt-0.5">
                {resumen.totalInsignias}
              </div>
            </div>
          </div>

          {/* Filtros de sección, estado y buscador */}
          <section className="s-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div
                className="inline-flex rounded-xl border border-rule bg-paper-2 p-0.5 self-start flex-wrap"
                role="group"
                aria-label="Filtrar protagonistas"
              >
                {(
                  [
                    { id: 'todos', label: `Todos (${resumen.total})` },
                    { id: 'pendientes', label: `Por validar (${resumen.conPendientes})` },
                    { id: 'sin_avance', label: `Sin inicio (${resumen.sinAvance})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFiltroLista(opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      filtroLista === opt.id
                        ? 'bg-surface text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  onBlur={onBlurBusqueda}
                  placeholder="Buscar protagonista o DNI…"
                  aria-label="Buscar protagonista"
                  className="s-input w-full pl-8 pr-7 py-1.5 rounded-xl text-xs"
                />
                {busqueda && (
                  <button
                    type="button"
                    onClick={() => setBusqueda('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Selector rápido de sección cuando el usuario ve más de una rama/sección y no fijó una arriba */}
            {activeUnitId === 'ALL' && unidades.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-rule">
                <span className="text-xs font-bold text-ink-muted mr-1">Sección:</span>
                <button
                  type="button"
                  onClick={() => setUnidadFiltroLocal('ALL')}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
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
                      onClick={() => setUnidadFiltroLocal(activa ? 'ALL' : u.id)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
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

          {/* Grilla de tarjetas de protagonistas */}
          {miembrosFiltrados.length === 0 ? (
            <div className="s-panel rounded-2xl p-8 text-center space-y-2">
              <Compass className="w-8 h-8 text-ink-muted mx-auto opacity-60" />
              <p className="text-sm font-bold text-ink">
                {filtroLista === 'pendientes'
                  ? 'No hay desafíos ni acciones pendientes de validar.'
                  : 'No se encontraron protagonistas con ese filtro.'}
              </p>
              {(filtroLista !== 'todos' || busqueda) && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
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
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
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
                    className={`s-card s-card-hover rounded-2xl border-l-4 ${cfgRama.borderClases} p-4 text-left flex flex-col justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-focus`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-[15px] font-extrabold text-ink leading-tight truncate">
                            {m.apellido}, {m.nombre}
                          </h3>
                          <div className="text-[11px] text-ink-muted mt-0.5 truncate">
                            {m.unidadNombre}
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border shrink-0 ${cfgRama.badgeClases}`}
                        >
                          {m.ramaNombre}
                        </span>
                      </div>

                      {/* Barra de progreso de etapas/hitos */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11.5px]">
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
                        <div className="h-1.5 w-full rounded-full bg-paper-3 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-brand transition-all duration-300"
                            style={{ width: `${Math.min(100, m.porcentajeHitos)}%` }}
                          />
                        </div>
                      </div>

                      {/* Chips específicos por rama */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                        {(esLobatos || esScout || esCaminantes) && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 border border-rule text-ink-2 s-tabular">
                            {m.cartasElegidas}{' '}
                            {esLobatos ? 'rastros' : esCaminantes ? 'fichas' : 'cartas'} ·{' '}
                            {m.desafiosCumplidos} acciones
                          </span>
                        )}

                        {esRovers && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 border border-rule text-ink-2">
                            {etiquetaEtapaRover(m.etapaRoverActual)} · {m.metasRoverLogradas}/
                            {m.metasRoverTotal} metas
                          </span>
                        )}

                        {(esCaminantes || esRovers) && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold s-tabular ${
                              m.camposCubiertos >= 4
                                ? 's-badge-ok'
                                : 'bg-paper-2 border border-rule text-ink-2'
                            }`}
                          >
                            {m.camposCubiertos}/5 campos
                          </span>
                        )}

                        {m.insigniasTotal > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 border border-rule text-ink-2 s-tabular">
                            <Medal className="w-3 h-3 text-brand" />
                            {m.insigniasTotal}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-rule">
                      {m.pendientesValidar > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold s-badge-warn s-tabular">
                          <Clock className="w-3 h-3" />
                          {m.pendientesValidar} por validar
                        </span>
                      ) : m.desafiosValidados > 0 || m.hitosLogrados > 0 ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Al día
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-ink-muted">Sin avances aún</span>
                      )}

                      <span className="text-xs font-extrabold text-brand">Abrir progresión →</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
