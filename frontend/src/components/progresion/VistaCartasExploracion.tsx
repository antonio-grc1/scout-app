import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  HelpCircle,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AREAS_CARTAS_MAP,
  AREAS_CARTAS_SCOUT,
  CARTAS_EXPLORACION_SCOUT,
  LEYENDA_TIPOS_DESAFIO,
  PASOS_USO_CARTAS,
  TOTAL_CARTAS_OFICIALES,
  formatearNumeroCarta,
  type AreaCartaScoutId,
  type CartaExploracionScout,
} from '../../data/cartasExploracionScout';
import {
  actualizarCartaMiembro,
  actualizarDesafioCarta,
  obtenerCartasMiembro,
  type CartaMiembroEstado,
  type DesafioCartaEstado,
  type RespuestaCartasMiembro,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button } from '../ui';
import { CartaExploracionModal } from './CartaExploracionModal';
import { FormaCheckDesafio, IconoAreaCarta } from './IconosCartasScout';

export interface VistaCartasExploracionProps {
  usuarioId: number;
  esHistorico?: boolean;
}

type FiltroEstadoCarta = 'todas' | 'elegidas' | 'completas';

interface MetricasCarta {
  elegida: boolean;
  tieneNotas: boolean;
  reqTotal: number;
  reqCumplidos: number;
  reqValidados: number;
  opcCumplidos: number;
  espCumplidos: number;
  totalCumplidos: number;
  porcentajeReq: number;
  reqCompletos: boolean;
  reqTodosValidados: boolean;
}

function calcularMetricasCarta(
  carta: CartaExploracionScout,
  estadoCarta: CartaMiembroEstado | undefined,
  desafiosMap: ReadonlyMap<string, DesafioCartaEstado>,
): MetricasCarta {
  let reqTotal = 0;
  let reqCumplidos = 0;
  let reqValidados = 0;
  let opcCumplidos = 0;
  let espCumplidos = 0;

  for (const d of carta.desafios) {
    const est = desafiosMap.get(d.codigo);
    const cumplido = Boolean(est?.cumplidoPorMiembro);
    const validado = Boolean(est?.validadoPor);
    if (d.tipo === 'requerido') {
      reqTotal++;
      if (cumplido) reqCumplidos++;
      if (validado) reqValidados++;
    } else if (d.tipo === 'opcional') {
      if (cumplido) opcCumplidos++;
    } else {
      if (cumplido) espCumplidos++;
    }
  }

  const porcentajeReq = reqTotal > 0 ? Math.round((reqCumplidos / reqTotal) * 100) : 0;
  return {
    elegida: Boolean(estadoCarta?.elegida),
    tieneNotas: Boolean(estadoCarta?.notas?.trim()),
    reqTotal,
    reqCumplidos,
    reqValidados,
    opcCumplidos,
    espCumplidos,
    totalCumplidos: reqCumplidos + opcCumplidos + espCumplidos,
    porcentajeReq,
    reqCompletos: reqTotal > 0 && reqCumplidos === reqTotal,
    reqTodosValidados: reqTotal > 0 && reqValidados === reqTotal,
  };
}

export const VistaCartasExploracion: React.FC<VistaCartasExploracionProps> = ({
  usuarioId,
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const isDark = useThemeStore((s) => s.resolvedTheme === 'dark');
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoCarta>('todas');
  const [filtroArea, setFiltroArea] = useState<AreaCartaScoutId | 'todas'>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [cartaAbiertaNumero, setCartaAbiertaNumero] = useState<number | null>(null);
  const [guardandoCartaNumero, setGuardandoCartaNumero] = useState<number | null>(null);
  const [guardandoDesafioCodigo, setGuardandoDesafioCodigo] = useState<string | null>(null);

  const queryKey = ['progresion-cartas', usuarioId] as const;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => obtenerCartasMiembro(usuarioId),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  const puedeEditar = Boolean(data?.puedeEditar && !esHistorico);
  const puedeValidar = Boolean(data?.puedeValidar && !esHistorico);

  const cartasMap = useMemo(() => {
    const map = new Map<number, CartaMiembroEstado>();
    for (const c of data?.cartas ?? []) {
      map.set(c.cartaNumero, c);
    }
    return map;
  }, [data?.cartas]);

  const desafiosMap = useMemo(() => {
    const map = new Map<string, DesafioCartaEstado>();
    for (const d of data?.desafios ?? []) {
      map.set(d.desafioCodigo, d);
    }
    return map;
  }, [data?.desafios]);

  const metricasPorCarta = useMemo(() => {
    const map = new Map<number, MetricasCarta>();
    for (const carta of CARTAS_EXPLORACION_SCOUT) {
      map.set(carta.numero, calcularMetricasCarta(carta, cartasMap.get(carta.numero), desafiosMap));
    }
    return map;
  }, [cartasMap, desafiosMap]);

  const resumen = useMemo(() => {
    let elegidas = 0;
    let completas = 0;
    let desafiosCumplidos = 0;
    let desafiosValidados = 0;
    let desafiosTotales = 0;

    for (const carta of CARTAS_EXPLORACION_SCOUT) {
      const m = metricasPorCarta.get(carta.numero);
      if (m?.elegida) elegidas++;
      if (m?.reqCompletos) completas++;
      for (const d of carta.desafios) {
        desafiosTotales++;
        const est = desafiosMap.get(d.codigo);
        if (est?.cumplidoPorMiembro) desafiosCumplidos++;
        if (est?.validadoPor) desafiosValidados++;
      }
    }

    return { elegidas, completas, desafiosCumplidos, desafiosValidados, desafiosTotales };
  }, [metricasPorCarta, desafiosMap]);

  const cartasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return CARTAS_EXPLORACION_SCOUT.filter((carta) => {
      if (filtroArea !== 'todas' && carta.area !== filtroArea) return false;
      const m = metricasPorCarta.get(carta.numero);
      if (filtroEstado === 'elegidas' && !m?.elegida) return false;
      if (filtroEstado === 'completas' && !m?.reqCompletos) return false;
      if (q) {
        const numFmt = formatearNumeroCarta(carta.numero);
        const areaNombre = AREAS_CARTAS_MAP[carta.area].nombre.toLowerCase();
        const matchHeader =
          numFmt.includes(q) ||
          String(carta.numero) === q ||
          carta.competencia.toLowerCase().includes(q) ||
          areaNombre.includes(q);
        const matchDesafio = carta.desafios.some((d) => d.texto.toLowerCase().includes(q));
        if (!matchHeader && !matchDesafio) return false;
      }
      return true;
    }).sort((a, b) => {
      const aElegida = metricasPorCarta.get(a.numero)?.elegida ? 0 : 1;
      const bElegida = metricasPorCarta.get(b.numero)?.elegida ? 0 : 1;
      if (aElegida !== bElegida) return aElegida - bElegida;
      return a.numero - b.numero;
    });
  }, [filtroArea, filtroEstado, busqueda, metricasPorCarta]);

  const indiceCartaAbierta = useMemo(
    () =>
      cartaAbiertaNumero === null
        ? -1
        : cartasFiltradas.findIndex((c) => c.numero === cartaAbiertaNumero),
    [cartasFiltradas, cartaAbiertaNumero],
  );

  const cartaAbierta = useMemo(
    () =>
      cartaAbiertaNumero === null
        ? null
        : (CARTAS_EXPLORACION_SCOUT.find((c) => c.numero === cartaAbiertaNumero) ?? null),
    [cartaAbiertaNumero],
  );

  const actualizarCacheCarta = (actualizada: CartaMiembroEstado) => {
    queryClient.setQueryData<RespuestaCartasMiembro>(queryKey, (prev) => {
      if (!prev) return prev;
      const otras = prev.cartas.filter((c) => c.cartaNumero !== actualizada.cartaNumero);
      if (!actualizada.elegida && !actualizada.notas) {
        return { ...prev, cartas: otras };
      }
      return {
        ...prev,
        cartas: [...otras, actualizada].sort((a, b) => a.cartaNumero - b.cartaNumero),
      };
    });
  };

  const actualizarCacheDesafio = (actualizado: DesafioCartaEstado) => {
    queryClient.setQueryData<RespuestaCartasMiembro>(queryKey, (prev) => {
      if (!prev) return prev;
      const otros = prev.desafios.filter((d) => d.desafioCodigo !== actualizado.desafioCodigo);
      if (!actualizado.cumplidoPorMiembro && !actualizado.validadoPor) {
        return { ...prev, desafios: otros };
      }
      return {
        ...prev,
        desafios: [...otros, actualizado],
      };
    });
  };

  const handleToggleElegida = async (cartaNumero: number, elegida: boolean) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para guardar tu elección.', 'advertencia');
      return;
    }

    const prevData = queryClient.getQueryData<RespuestaCartasMiembro>(queryKey);
    const actual = cartasMap.get(cartaNumero);
    actualizarCacheCarta({
      cartaNumero,
      elegida,
      notas: actual?.notas ?? null,
      updatedAt: new Date().toISOString(),
    });

    setGuardandoCartaNumero(cartaNumero);
    try {
      const resp = await actualizarCartaMiembro(usuarioId, cartaNumero, { elegida });
      actualizarCacheCarta(resp);
      mostrarToast(
        elegida
          ? `Carta ${formatearNumeroCarta(cartaNumero)} agregada a tus elegidas.`
          : `Carta ${formatearNumeroCarta(cartaNumero)} quitada de tus elegidas.`,
        'exito',
      );
    } catch (err) {
      if (prevData) queryClient.setQueryData(queryKey, prevData);
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la carta.'), 'error');
    } finally {
      setGuardandoCartaNumero(null);
    }
  };

  const handleGuardarNotas = async (cartaNumero: number, notas: string | null) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para guardar tus notas.', 'advertencia');
      return;
    }

    setGuardandoCartaNumero(cartaNumero);
    try {
      const resp = await actualizarCartaMiembro(usuarioId, cartaNumero, { notas });
      actualizarCacheCarta(resp);
      mostrarToast('Notas del dorso guardadas.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudieron guardar las notas.'), 'error');
    } finally {
      setGuardandoCartaNumero(null);
    }
  };

  const handleToggleDesafio = async (
    cartaNumero: number,
    desafioCodigo: string,
    payload: { cumplido?: boolean; validado?: boolean },
  ) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para marcar el desafío.', 'advertencia');
      return;
    }

    const prevData = queryClient.getQueryData<RespuestaCartasMiembro>(queryKey);
    const existente = desafiosMap.get(desafioCodigo);
    const hoyIso = new Date().toISOString().slice(0, 10);

    // Actualización optimista inmediata
    const optimistaCumplido =
      payload.validado === true
        ? true
        : payload.cumplido !== undefined
          ? payload.cumplido
          : Boolean(existente?.cumplidoPorMiembro);
    const optimistaValidado =
      payload.validado !== undefined
        ? payload.validado
        : payload.cumplido === false
          ? false
          : Boolean(existente?.validadoPor);

    actualizarCacheDesafio({
      cartaNumero,
      desafioCodigo,
      cumplidoPorMiembro: optimistaCumplido,
      fechaCumplido: optimistaCumplido ? (existente?.fechaCumplido ?? hoyIso) : null,
      validadoPor: optimistaValidado
        ? (existente?.validadoPor ?? { id: 0, nombre: 'Educador', apellido: '' })
        : null,
      fechaValidacion: optimistaValidado ? (existente?.fechaValidacion ?? hoyIso) : null,
    });

    setGuardandoDesafioCodigo(desafioCodigo);
    try {
      const resp = await actualizarDesafioCarta(usuarioId, cartaNumero, desafioCodigo, payload);
      actualizarCacheDesafio(resp);
    } catch (err) {
      if (prevData) queryClient.setQueryData(queryKey, prevData);
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el desafío.'), 'error');
    } finally {
      setGuardandoDesafioCodigo(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando Cartas de Exploración…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudieron cargar las Cartas de Exploración.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-3.5 h-3.5" />
          Reintentar
        </Button>
      </div>
    );
  }

  const esPiloto = CARTAS_EXPLORACION_SCOUT.length < TOTAL_CARTAS_OFICIALES;

  return (
    <div className="@container space-y-4">
      {/* Cabecera de resumen + guía desplegable */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Compass className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <h3 className="text-base sm:text-lg font-extrabold text-ink">
                Cartas de Exploración · Rama Scout
              </h3>
              {esPiloto && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold s-badge-info">
                  Piloto · {CARTAS_EXPLORACION_SCOUT.length} de {TOTAL_CARTAS_OFICIALES} cartas
                </span>
              )}
            </div>
            <p className="text-xs sm:text-[13px] text-ink-muted leading-relaxed">
              {puedeValidar
                ? 'Revisá las cartas elegidas por el protagonista, sus notas de bitácora y validá los desafíos cumplidos.'
                : puedeEditar
                  ? 'Elegí tus cartas para esta etapa, marcá los desafíos que ya cumpliste y anotá tus experiencias en el dorso.'
                  : 'Seguimiento de las Cartas de Exploración y desafíos cumplidos.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setGuiaAbierta((v) => !v)}
            aria-expanded={guiaAbierta}
            className="s-btn-sec px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 self-start shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>¿Cómo usar las cartas?</span>
            {guiaAbierta ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Métricas rápidas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-[11px] font-bold text-ink-muted">Cartas elegidas</div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.elegidas}
              <span className="text-xs font-semibold text-ink-muted ml-1">/ 12–14 sug.</span>
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-[11px] font-bold text-ink-muted">Desafíos cumplidos</div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.desafiosCumplidos}
              <span className="text-xs font-semibold text-ink-muted ml-1">
                / {resumen.desafiosTotales}
              </span>
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-[11px] font-bold text-ink-muted">Validados educador</div>
            <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 s-tabular leading-tight mt-0.5">
              {resumen.desafiosValidados}
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-[11px] font-bold text-ink-muted">Cartas completas</div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.completas}
              <span className="text-xs font-semibold text-ink-muted ml-1">
                / {CARTAS_EXPLORACION_SCOUT.length}
              </span>
            </div>
          </div>
        </div>

        {/* Guía oficial colapsable (páginas 1–4 del documento) */}
        {guiaAbierta && (
          <div className="s-panel rounded-2xl p-4 space-y-4 border border-emerald-500/25">
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-2">
                Tipos de desafíos en cada carta
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                {LEYENDA_TIPOS_DESAFIO.map((item) => (
                  <div
                    key={item.tipo}
                    className="rounded-xl bg-surface border border-rule p-3 flex items-start gap-2.5"
                  >
                    <FormaCheckDesafio
                      tipo={item.tipo}
                      marcado={false}
                      validado={false}
                      color="#5FA442"
                      size={26}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-extrabold text-ink">{item.titulo}</div>
                      <p className="text-[11.5px] text-ink-muted leading-snug">
                        {item.descripcion}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-2">
                Los 5 pasos para usar tus cartas
              </h4>
              <ol className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {PASOS_USO_CARTAS.map((paso) => (
                  <li
                    key={paso.numero}
                    className="rounded-xl bg-surface border border-rule p-2.5 space-y-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="w-5 h-5 rounded-md bg-emerald-600 text-white text-[11px] font-black inline-flex items-center justify-center shrink-0">
                        {paso.numero}
                      </span>
                      <span className="text-xs font-extrabold text-ink">{paso.titulo}</span>
                    </div>
                    <p className="text-[11px] text-ink-muted leading-snug">{paso.texto}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}

        {/* Controles de filtrado y búsqueda */}
        <div className="space-y-2.5 pt-2 border-t border-rule">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            {/* Filtro de estado */}
            <div
              className="inline-flex rounded-xl border border-rule bg-paper-2 p-0.5 self-start"
              role="group"
              aria-label="Filtrar cartas por estado"
            >
              {(
                [
                  { id: 'todas', label: `Todas (${CARTAS_EXPLORACION_SCOUT.length})` },
                  { id: 'elegidas', label: `Elegidas (${resumen.elegidas})` },
                  { id: 'completas', label: `Completas (${resumen.completas})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltroEstado(tab.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    filtroEstado === tab.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Buscador */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar por número o tema…"
                aria-label="Buscar cartas de exploración"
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

          {/* Filtro por área oficial */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setFiltroArea('todas')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                filtroArea === 'todas'
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
              }`}
            >
              Todas las áreas
            </button>
            {AREAS_CARTAS_SCOUT.map((area) => {
              const activa = filtroArea === area.id;
              const cantidadArea = CARTAS_EXPLORACION_SCOUT.filter(
                (c) => c.area === area.id,
              ).length;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setFiltroArea(activa ? 'todas' : area.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                    activa
                      ? area.chipActiva
                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                  }`}
                >
                  <IconoAreaCarta area={area.id} className="w-3.5 h-3.5 shrink-0" />
                  <span>{area.nombre}</span>
                  <span className="opacity-75 s-tabular">({cantidadArea})</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Grilla de mini-cartas tocables */}
      {cartasFiltradas.length === 0 ? (
        <div className="s-panel rounded-2xl p-8 text-center space-y-2">
          <Sparkles className="w-7 h-7 text-ink-muted mx-auto opacity-60" />
          <p className="text-sm font-bold text-ink">
            {filtroEstado === 'elegidas'
              ? 'Todavía no elegiste ninguna carta.'
              : filtroEstado === 'completas'
                ? 'Todavía no hay cartas con todos los desafíos requeridos completos.'
                : 'No se encontraron cartas con ese filtro.'}
          </p>
          <p className="text-xs text-ink-muted">
            {filtroEstado === 'elegidas'
              ? 'Tocá el ícono de marcador en cualquier carta para sumarla a tu selección.'
              : 'Probá limpiando los filtros o buscando otra palabra clave.'}
          </p>
          {(filtroEstado !== 'todas' || filtroArea !== 'todas' || busqueda) && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setFiltroEstado('todas');
                setFiltroArea('todas');
                setBusqueda('');
              }}
            >
              Ver todas las cartas
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 @[820px]:grid-cols-3 gap-3.5">
          {cartasFiltradas.map((carta) => {
            const area = AREAS_CARTAS_MAP[carta.area];
            const numeroFmt = formatearNumeroCarta(carta.numero);
            const m = metricasPorCarta.get(carta.numero)!;
            const guardandoEsta = guardandoCartaNumero === carta.numero;

            return (
              <div
                key={carta.numero}
                role="button"
                tabIndex={0}
                onClick={() => setCartaAbiertaNumero(carta.numero)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setCartaAbiertaNumero(carta.numero);
                  }
                }}
                className="s-card s-card-hover rounded-2xl overflow-hidden text-left flex flex-col focus-visible:outline-2 focus-visible:outline-focus"
              >
                {/* Franja superior con color e ícono oficial del área */}
                <div
                  className="px-4 py-3 text-white flex items-center justify-between gap-2"
                  style={{
                    background: `linear-gradient(135deg, ${area.primario} 0%, ${area.primarioOscuro} 100%)`,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-white/20 border border-white/25 inline-flex items-center justify-center shrink-0">
                      <IconoAreaCarta area={carta.area} className="w-5 h-5 text-white" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-white/80 leading-none">
                        {area.nombre}
                      </div>
                      <div className="text-lg font-black leading-tight s-tabular">
                        Carta {numeroFmt}
                      </div>
                    </div>
                  </div>

                  {/* Botón rápido Elegir / Quitar de elegidas */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {puedeEditar ? (
                      <button
                        type="button"
                        disabled={guardandoEsta}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleElegida(carta.numero, !m.elegida);
                        }}
                        aria-pressed={m.elegida}
                        aria-label={
                          m.elegida
                            ? `Quitar carta ${numeroFmt} de elegidas`
                            : `Elegir carta ${numeroFmt}`
                        }
                        title={m.elegida ? 'Quitar de elegidas' : 'Sumar a mis cartas elegidas'}
                        className={`px-2.5 py-1 rounded-xl text-[11px] font-extrabold border transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                          m.elegida
                            ? 'bg-white text-zinc-900 border-white shadow-xs'
                            : 'bg-black/20 text-white border-white/30 hover:bg-black/30'
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${m.elegida ? 'fill-current' : ''}`} />
                        <span>{m.elegida ? 'Elegida' : 'Elegir'}</span>
                      </button>
                    ) : (
                      m.elegida && (
                        <span className="px-2.5 py-1 rounded-xl text-[11px] font-extrabold bg-white/20 text-white border border-white/30 inline-flex items-center gap-1">
                          <Bookmark className="w-3 h-3 fill-current" />
                          Elegida
                        </span>
                      )
                    )}
                  </div>
                </div>

                {/* Cuerpo de la mini-carta */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                  <p className="text-sm font-extrabold text-ink leading-snug">
                    {carta.competencia}
                  </p>

                  <div className="space-y-2.5">
                    {/* Barra de progreso de requeridos */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-ink-muted">
                          Requeridos: {m.reqCumplidos}/{m.reqTotal}
                        </span>
                        <span className="font-extrabold text-ink s-tabular">
                          {m.porcentajeReq}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-paper-3 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${m.porcentajeReq}%`,
                            backgroundColor: m.reqTodosValidados ? '#10b981' : area.primario,
                          }}
                        />
                      </div>
                    </div>

                    {/* Chips de estado */}
                    <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.reqTodosValidados ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-ok">
                            <ShieldCheck className="w-3 h-3" />
                            Validada
                          </span>
                        ) : m.reqCompletos ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-warn">
                            <CheckCircle2 className="w-3 h-3" />
                            Requeridos listos
                          </span>
                        ) : null}

                        {m.opcCumplidos > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-2">
                            +{m.opcCumplidos} opc.
                          </span>
                        )}
                        {m.espCumplidos > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-2">
                            +{m.espCumplidos} esp./rol
                          </span>
                        )}
                        {m.tieneNotas && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-2">
                            <BookOpen className="w-3 h-3" />
                            Con notas
                          </span>
                        )}
                      </div>

                      <span
                        className="text-xs font-extrabold"
                        style={{ color: isDark ? area.acentoOscuro : area.primarioOscuro }}
                      >
                        Abrir carta →
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal interactivo de la carta seleccionada */}
      <CartaExploracionModal
        carta={cartaAbierta}
        estadoCarta={cartaAbierta ? cartasMap.get(cartaAbierta.numero) : undefined}
        estadosDesafios={desafiosMap}
        puedeEditar={puedeEditar}
        puedeValidar={puedeValidar}
        guardandoCarta={
          cartaAbierta !== null && guardandoCartaNumero === cartaAbierta.numero
        }
        guardandoDesafioCodigo={guardandoDesafioCodigo}
        hayAnterior={indiceCartaAbierta > 0}
        haySiguiente={
          indiceCartaAbierta >= 0 && indiceCartaAbierta < cartasFiltradas.length - 1
        }
        onAnterior={() => {
          if (indiceCartaAbierta > 0) {
            setCartaAbiertaNumero(cartasFiltradas[indiceCartaAbierta - 1].numero);
          }
        }}
        onSiguiente={() => {
          if (indiceCartaAbierta >= 0 && indiceCartaAbierta < cartasFiltradas.length - 1) {
            setCartaAbiertaNumero(cartasFiltradas[indiceCartaAbierta + 1].numero);
          }
        }}
        onCerrar={() => setCartaAbiertaNumero(null)}
        onToggleElegida={handleToggleElegida}
        onGuardarNotas={handleGuardarNotas}
        onToggleDesafio={handleToggleDesafio}
      />
    </div>
  );
};
