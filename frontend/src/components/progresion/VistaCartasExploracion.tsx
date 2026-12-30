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
  formatearNumeroCarta,
  type AreaCartaScoutId,
} from '../../data/cartasExploracionScout';
import {
  FICHAS_CAMINANTES,
  PASOS_USO_FICHAS_CAMINANTES,
  PREGUNTAS_REVISION_CAMINANTES,
} from '../../data/fichasCaminantes';
import {
  PASOS_USO_RASTROS,
  PREGUNTAS_REFLEXION_LOBATOS,
  RASTROS_LOBATOS,
  SENDEROS_LOBATOS,
} from '../../data/rastrosLobatos';
import {
  actualizarAccionPropiaCarta,
  actualizarCartaMiembro,
  actualizarDesafioCarta,
  crearAccionPropiaCarta,
  eliminarAccionPropiaCarta,
  obtenerCartasMiembro,
  type AccionPropiaCartaEstado,
  type CartaMiembroEstado,
  type DesafioCartaEstado,
  type MazoCartas,
  type RespuestaCartasMiembro,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button } from '../ui';
import { CartaExploracionModal, type ItemMazoProgresion } from './CartaExploracionModal';
import { FormaCheckDesafio, IconoAreaCarta } from './IconosCartasScout';

export interface VistaCartasExploracionProps {
  usuarioId: number;
  mazo?: MazoCartas;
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
  sugTotal: number;
  sugCumplidos: number;
  sugValidados: number;
  propiasTotal: number;
  propiasCumplidas: number;
  propiasValidadas: number;
  porcentajePrincipal: number;
  completa: boolean;
  validada: boolean;
}

function obtenerConfigMazo(mazo: MazoCartas) {
  if (mazo === 'LOBATOS') {
    return {
      items: RASTROS_LOBATOS as readonly ItemMazoProgresion[],
      titulo: 'Rastros · Rama Lobatos y Lobeznas',
      singular: 'Rastro',
      plural: 'Rastros',
      sugerenciaElegidas: '8–10 sug.',
      pasos: PASOS_USO_RASTROS,
      preguntasReflexion: PREGUNTAS_REFLEXION_LOBATOS,
      mostrarLeyendaFormas: true,
      colorIcono: 'text-amber-500 dark:text-amber-400',
      bordeGuia: 'border-amber-500/25',
      bgPaso: 'bg-amber-600',
    };
  }
  if (mazo === 'CAMINANTES') {
    return {
      items: FICHAS_CAMINANTES as readonly ItemMazoProgresion[],
      titulo: 'Fichas · Diario de Marcha · Rama Caminantes',
      singular: 'Ficha',
      plural: 'Fichas',
      sugerenciaElegidas: '12–14 sug.',
      pasos: PASOS_USO_FICHAS_CAMINANTES,
      preguntasReflexion: PREGUNTAS_REVISION_CAMINANTES,
      mostrarLeyendaFormas: false,
      colorIcono: 'text-sky-600 dark:text-sky-400',
      bordeGuia: 'border-sky-500/25',
      bgPaso: 'bg-sky-600',
    };
  }
  return {
    items: CARTAS_EXPLORACION_SCOUT as readonly ItemMazoProgresion[],
    titulo: 'Cartas de Exploración · Rama Scout',
    singular: 'Carta',
    plural: 'Cartas',
    sugerenciaElegidas: '12–14 sug.',
    pasos: PASOS_USO_CARTAS,
    preguntasReflexion: PREGUNTAS_REVISION_CAMINANTES,
    mostrarLeyendaFormas: true,
    colorIcono: 'text-emerald-600 dark:text-emerald-400',
    bordeGuia: 'border-emerald-500/25',
    bgPaso: 'bg-emerald-600',
  };
}

function calcularMetricasCarta(
  mazo: MazoCartas,
  carta: ItemMazoProgresion,
  estadoCarta: CartaMiembroEstado | undefined,
  desafiosMap: ReadonlyMap<string, DesafioCartaEstado>,
  accionesPropias: readonly AccionPropiaCartaEstado[],
): MetricasCarta {
  let reqTotal = 0;
  let reqCumplidos = 0;
  let reqValidados = 0;
  let opcCumplidos = 0;
  let espCumplidos = 0;
  let sugTotal = 0;
  let sugCumplidos = 0;
  let sugValidados = 0;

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
    } else if (d.tipo === 'especialidad_rol') {
      if (cumplido) espCumplidos++;
    } else {
      sugTotal++;
      if (cumplido) sugCumplidos++;
      if (validado) sugValidados++;
    }
  }

  const propiasTotal = accionesPropias.length;
  const propiasCumplidas = accionesPropias.filter((a) => a.cumplidoPorMiembro).length;
  const propiasValidadas = accionesPropias.filter((a) => Boolean(a.validadoPor)).length;

  if (mazo === 'CAMINANTES') {
    const totalAcciones = sugTotal + propiasTotal;
    const cumplidas = sugCumplidos + propiasCumplidas;
    const validadas = sugValidados + propiasValidadas;
    const porcentajePrincipal =
      totalAcciones > 0 ? Math.round((cumplidas / totalAcciones) * 100) : 0;
    return {
      elegida: Boolean(estadoCarta?.elegida),
      tieneNotas: Boolean(estadoCarta?.notas?.trim()),
      reqTotal,
      reqCumplidos,
      reqValidados,
      opcCumplidos,
      espCumplidos,
      sugTotal,
      sugCumplidos,
      sugValidados,
      propiasTotal,
      propiasCumplidas,
      propiasValidadas,
      porcentajePrincipal,
      // En Caminantes las acciones son sugeridas: se considera trabajada/lograda si cumplió al menos 1 acción (o tiene alguna validada)
      completa: cumplidas > 0,
      validada: validadas > 0,
    };
  }

  const porcentajePrincipal = reqTotal > 0 ? Math.round((reqCumplidos / reqTotal) * 100) : 0;
  return {
    elegida: Boolean(estadoCarta?.elegida),
    tieneNotas: Boolean(estadoCarta?.notas?.trim()),
    reqTotal,
    reqCumplidos,
    reqValidados,
    opcCumplidos,
    espCumplidos,
    sugTotal,
    sugCumplidos,
    sugValidados,
    propiasTotal,
    propiasCumplidas,
    propiasValidadas,
    porcentajePrincipal,
    completa: reqTotal > 0 && reqCumplidos === reqTotal,
    validada: reqTotal > 0 && reqValidados === reqTotal,
  };
}

export const VistaCartasExploracion: React.FC<VistaCartasExploracionProps> = ({
  usuarioId,
  mazo = 'SCOUT',
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const isDark = useThemeStore((s) => s.resolvedTheme === 'dark');
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const cfg = useMemo(() => obtenerConfigMazo(mazo), [mazo]);
  const esLobatos = mazo === 'LOBATOS';
  const esCaminantes = mazo === 'CAMINANTES';

  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoCarta>('elegidas');
  const [filtroArea, setFiltroArea] = useState<AreaCartaScoutId | 'todas'>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [guiaAbierta, setGuiaAbierta] = useState(false);
  const [cartaAbiertaNumero, setCartaAbiertaNumero] = useState<number | null>(null);
  const [guardandoCartaNumero, setGuardandoCartaNumero] = useState<number | null>(null);
  const [guardandoDesafioCodigo, setGuardandoDesafioCodigo] = useState<string | null>(null);
  const [guardandoAccionPropiaId, setGuardandoAccionPropiaId] = useState<number | 'nueva' | null>(
    null,
  );

  const queryKey = ['progresion-cartas', usuarioId, mazo] as const;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => obtenerCartasMiembro(usuarioId, mazo),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  const puedeEditar = Boolean(data?.puedeEditar && !esHistorico);
  const puedeValidar = Boolean(data?.puedeValidar && !esHistorico);

  const cartasMap = useMemo(() => {
    const map = new Map<number, CartaMiembroEstado>();
    for (const c of data?.cartas ?? []) map.set(c.cartaNumero, c);
    return map;
  }, [data?.cartas]);

  const desafiosMap = useMemo(() => {
    const map = new Map<string, DesafioCartaEstado>();
    for (const d of data?.desafios ?? []) map.set(d.desafioCodigo, d);
    return map;
  }, [data?.desafios]);

  const accionesPropiasPorCarta = useMemo(() => {
    const map = new Map<number, AccionPropiaCartaEstado[]>();
    for (const a of data?.accionesPropias ?? []) {
      const lista = map.get(a.cartaNumero) ?? [];
      lista.push(a);
      map.set(a.cartaNumero, lista);
    }
    return map;
  }, [data?.accionesPropias]);

  const metricasPorCarta = useMemo(() => {
    const map = new Map<number, MetricasCarta>();
    for (const carta of cfg.items) {
      map.set(
        carta.numero,
        calcularMetricasCarta(
          mazo,
          carta,
          cartasMap.get(carta.numero),
          desafiosMap,
          accionesPropiasPorCarta.get(carta.numero) ?? [],
        ),
      );
    }
    return map;
  }, [cfg.items, mazo, cartasMap, desafiosMap, accionesPropiasPorCarta]);

  const resumen = useMemo(() => {
    let elegidas = 0;
    let completas = 0;
    let desafiosCumplidos = 0;
    let desafiosValidados = 0;
    let desafiosTotales = 0;

    for (const carta of cfg.items) {
      const m = metricasPorCarta.get(carta.numero);
      if (m?.elegida) elegidas++;
      if (m?.completa) completas++;
      for (const d of carta.desafios) {
        desafiosTotales++;
        const est = desafiosMap.get(d.codigo);
        if (est?.cumplidoPorMiembro) desafiosCumplidos++;
        if (est?.validadoPor) desafiosValidados++;
      }
    }
    for (const a of data?.accionesPropias ?? []) {
      desafiosTotales++;
      if (a.cumplidoPorMiembro) desafiosCumplidos++;
      if (a.validadoPor) desafiosValidados++;
    }

    return { elegidas, completas, desafiosCumplidos, desafiosValidados, desafiosTotales };
  }, [cfg.items, metricasPorCarta, desafiosMap, data?.accionesPropias]);

  const cartasFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return cfg.items
      .filter((carta) => {
        if (filtroArea !== 'todas' && carta.area !== filtroArea) return false;
        const m = metricasPorCarta.get(carta.numero);
        if (filtroEstado === 'elegidas' && !m?.elegida) return false;
        if (filtroEstado === 'completas' && !m?.completa) return false;
        if (q) {
          const numFmt = formatearNumeroCarta(carta.numero);
          const areaNombre = AREAS_CARTAS_MAP[carta.area].nombre.toLowerCase();
          const sendero = esLobatos ? SENDEROS_LOBATOS[carta.area] : null;
          const matchHeader =
            numFmt.includes(q) ||
            String(carta.numero) === q ||
            carta.competencia.toLowerCase().includes(q) ||
            areaNombre.includes(q) ||
            Boolean(sendero && (sendero.viejoLobo.toLowerCase().includes(q) || sendero.sendero.toLowerCase().includes(q)));
          const matchDesafio = carta.desafios.some((d) => d.texto.toLowerCase().includes(q));
          if (!matchHeader && !matchDesafio) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aElegida = metricasPorCarta.get(a.numero)?.elegida ? 0 : 1;
        const bElegida = metricasPorCarta.get(b.numero)?.elegida ? 0 : 1;
        if (aElegida !== bElegida) return aElegida - bElegida;
        return a.numero - b.numero;
      });
  }, [cfg.items, filtroArea, filtroEstado, busqueda, metricasPorCarta, esLobatos]);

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
        : (cfg.items.find((c) => c.numero === cartaAbiertaNumero) ?? null),
    [cfg.items, cartaAbiertaNumero],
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
      return { ...prev, desafios: [...otros, actualizado] };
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
      const resp = await actualizarCartaMiembro(usuarioId, cartaNumero, { elegida }, mazo);
      actualizarCacheCarta(resp);
      mostrarToast(
        elegida
          ? `${cfg.singular} ${formatearNumeroCarta(cartaNumero)} sumada a tu selección.`
          : `${cfg.singular} ${formatearNumeroCarta(cartaNumero)} quitada de tu selección.`,
        'exito',
      );
    } catch (err) {
      if (prevData) queryClient.setQueryData(queryKey, prevData);
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la selección.'), 'error');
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
      const resp = await actualizarCartaMiembro(usuarioId, cartaNumero, { notas }, mazo);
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
      mostrarToast('Estás sin conexión. Recuperá señal para marcar el avance.', 'advertencia');
      return;
    }

    const prevData = queryClient.getQueryData<RespuestaCartasMiembro>(queryKey);
    const existente = desafiosMap.get(desafioCodigo);
    const hoyIso = hoyArgentinaIso();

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
      const resp = await actualizarDesafioCarta(
        usuarioId,
        cartaNumero,
        desafioCodigo,
        payload,
        mazo,
      );
      actualizarCacheDesafio(resp);
    } catch (err) {
      if (prevData) queryClient.setQueryData(queryKey, prevData);
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el desafío.'), 'error');
    } finally {
      setGuardandoDesafioCodigo(null);
    }
  };

  const handleCrearAccionPropia = async (cartaNumero: number, texto: string) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para agregar acciones.', 'advertencia');
      return;
    }
    setGuardandoAccionPropiaId('nueva');
    try {
      const creada = await crearAccionPropiaCarta(usuarioId, cartaNumero, { texto }, mazo);
      queryClient.setQueryData<RespuestaCartasMiembro>(queryKey, (prev) =>
        prev ? { ...prev, accionesPropias: [...prev.accionesPropias, creada] } : prev,
      );
      mostrarToast('Acción propuesta agregada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo agregar la acción.'), 'error');
    } finally {
      setGuardandoAccionPropiaId(null);
    }
  };

  const handleActualizarAccionPropia = async (
    accionId: number,
    payload: { texto?: string; cumplido?: boolean; validado?: boolean },
  ) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para actualizar la acción.', 'advertencia');
      return;
    }
    setGuardandoAccionPropiaId(accionId);
    try {
      const actualizada = await actualizarAccionPropiaCarta(usuarioId, accionId, payload);
      queryClient.setQueryData<RespuestaCartasMiembro>(queryKey, (prev) =>
        prev
          ? {
              ...prev,
              accionesPropias: prev.accionesPropias.map((a) =>
                a.id === accionId ? actualizada : a,
              ),
            }
          : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la acción.'), 'error');
    } finally {
      setGuardandoAccionPropiaId(null);
    }
  };

  const handleEliminarAccionPropia = async (accionId: number) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para eliminar la acción.', 'advertencia');
      return;
    }
    setGuardandoAccionPropiaId(accionId);
    try {
      await eliminarAccionPropiaCarta(usuarioId, accionId);
      queryClient.setQueryData<RespuestaCartasMiembro>(queryKey, (prev) =>
        prev
          ? { ...prev, accionesPropias: prev.accionesPropias.filter((a) => a.id !== accionId) }
          : prev,
      );
      mostrarToast('Acción propuesta eliminada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar la acción.'), 'error');
    } finally {
      setGuardandoAccionPropiaId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando {cfg.plural}…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, `No se pudieron cargar las ${cfg.plural.toLowerCase()}.`)}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="@container space-y-4">
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col @xl:flex-row @xl:items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Compass className={`w-5 h-5 shrink-0 ${cfg.colorIcono}`} />
              <h3 className="text-base sm:text-lg font-extrabold text-ink">{cfg.titulo}</h3>
            </div>
            <p className="text-[13px] sm:text-sm text-ink-muted leading-relaxed">
              {puedeValidar
                ? esCaminantes
                  ? 'Acompañá el Diario de Marcha del caminante, sus acciones propuestas y sus reflexiones.'
                  : esLobatos
                    ? 'Acompañá los Rastros elegidos en los 4 Senderos y validá las acciones logradas.'
                    : 'Revisá las cartas elegidas por el protagonista, sus notas de bitácora y validá los desafíos cumplidos.'
                : puedeEditar
                  ? esCaminantes
                    ? 'Elegí 12 a 14 fichas para tu etapa, tildá las acciones sugeridas y sumá tus propias propuestas en el dorso.'
                    : esLobatos
                      ? 'Elegí 8 a 10 Rastros equilibrados en los 4 Senderos, marcá las acciones logradas y anotá tus ideas en el dorso.'
                      : 'Elegí tus cartas para esta etapa, marcá los desafíos que ya cumpliste y anotá tus experiencias en el dorso.'
                  : `Seguimiento de ${cfg.plural} y avances registrados.`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setGuiaAbierta((v) => !v)}
            aria-expanded={guiaAbierta}
            className="s-btn-sec px-3 py-1.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 self-start shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-4 h-4" />
            <span>¿Cómo usar {esLobatos ? 'los Rastros' : esCaminantes ? 'las Fichas' : 'las cartas'}?</span>
            {guiaAbierta ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        {/* Métricas rápidas */}
        <div className="grid grid-cols-2 @xl:grid-cols-4 gap-2.5">
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-xs font-bold text-ink-muted">
              {cfg.plural} {esLobatos ? 'elegidos' : 'elegidas'}
            </div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.elegidas}
              <span className="text-[13px] font-semibold text-ink-muted ml-1">
                / {cfg.sugerenciaElegidas}
              </span>
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-xs font-bold text-ink-muted">
              {esCaminantes ? 'Acciones logradas' : 'Desafíos cumplidos'}
            </div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.desafiosCumplidos}
              <span className="text-[13px] font-semibold text-ink-muted ml-1">
                / {resumen.desafiosTotales}
              </span>
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-xs font-bold text-ink-muted">Validados educador</div>
            <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-400 s-tabular leading-tight mt-0.5">
              {resumen.desafiosValidados}
            </div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2.5">
            <div className="text-xs font-bold text-ink-muted">
              {esCaminantes ? 'Fichas con avance' : `${cfg.plural} ${esLobatos ? 'completos' : 'completas'}`}
            </div>
            <div className="text-lg font-extrabold text-ink s-tabular leading-tight mt-0.5">
              {resumen.completas}
              <span className="text-[13px] font-semibold text-ink-muted ml-1">/ {cfg.items.length}</span>
            </div>
          </div>
        </div>

        {/* Guía oficial colapsable */}
        {guiaAbierta && (
          <div className={`s-panel rounded-2xl p-4 space-y-4 border ${cfg.bordeGuia}`}>
            {cfg.mostrarLeyendaFormas && (
              <div className="space-y-2">
                <h4 className="text-[13px] font-extrabold uppercase tracking-wider text-ink-2">
                  Tipos de acciones en cada {cfg.singular.toLowerCase()}
                </h4>
                <div className="grid grid-cols-1 @2xl:grid-cols-3 gap-2.5">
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
                        <div className="text-[13px] font-extrabold text-ink">{item.titulo}</div>
                        <p className="text-xs text-ink-muted leading-snug">
                          {item.descripcion}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="text-[13px] font-extrabold uppercase tracking-wider text-ink-2">
                Los 5 pasos de la progresión
              </h4>
              <ol className="grid grid-cols-1 @2xl:grid-cols-5 gap-2">
                {cfg.pasos.map((paso) => (
                  <li
                    key={paso.numero}
                    className="rounded-xl bg-surface border border-rule p-2.5 space-y-1"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-5 h-5 rounded-md ${cfg.bgPaso} text-white text-xs font-black inline-flex items-center justify-center shrink-0`}
                      >
                        {paso.numero}
                      </span>
                      <span className="text-[13px] font-extrabold text-ink">{paso.titulo}</span>
                    </div>
                    <p className="text-xs text-ink-muted leading-snug">{paso.texto}</p>
                  </li>
                ))}
              </ol>
            </div>

            {cfg.preguntasReflexion.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-[13px] font-extrabold uppercase tracking-wider text-ink-2">
                  Preguntas para la revisión al final del ciclo
                </h4>
                <ul className="grid grid-cols-1 @lg:grid-cols-2 gap-1.5 text-[13px] text-ink-2">
                  {cfg.preguntasReflexion.map((p, idx) => (
                    <li key={idx} className="rounded-lg bg-surface border border-rule px-2.5 py-1.5">
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Controles de filtrado y búsqueda */}
        <div className="space-y-2.5 pt-2 border-t border-rule">
          <div className="flex flex-col @xl:flex-row @xl:items-center justify-between gap-2.5">
            <div
              className="flex overflow-x-auto no-scrollbar max-w-full w-fit rounded-[13px] border border-rule bg-paper-2 p-1 gap-1 self-start"
              role="group"
              aria-label={`Filtrar ${cfg.plural.toLowerCase()} por estado`}
            >
              {(
                [
                  { id: 'todas', label: `${esLobatos ? 'Todos' : 'Todas'} (${cfg.items.length})` },
                  {
                    id: 'elegidas',
                    label: `${esLobatos ? 'Elegidos' : 'Elegidas'} (${resumen.elegidas})`,
                  },
                  {
                    id: 'completas',
                    label: esCaminantes
                      ? `Con avance (${resumen.completas})`
                      : `${esLobatos ? 'Completos' : 'Completas'} (${resumen.completas})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFiltroEstado(tab.id)}
                  className={`whitespace-nowrap shrink-0 min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 py-1.5 rounded-[9px] text-[13px] transition-colors cursor-pointer ${
                    filtroEstado === tab.id
                      ? 'bg-surface text-ink font-bold shadow-[var(--shadow-tab-active)]'
                      : 'text-ink-muted hover:text-ink font-semibold'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full @xl:w-64">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={
                  esLobatos
                    ? 'Buscar por número, tema o Viejo Lobo…'
                    : 'Buscar por número o tema…'
                }
                aria-label={`Buscar ${cfg.plural.toLowerCase()}`}
                className="s-input w-full pl-9 pr-11 py-2.5 rounded-xl text-base sm:text-sm"
              />
              {busqueda && (
                <button
                  type="button"
                  onClick={() => setBusqueda('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-1 top-1/2 -translate-y-1/2 rounded-lg text-ink-muted hover:text-ink inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap">
            <button
              type="button"
              onClick={() => setFiltroArea('todas')}
              className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                filtroArea === 'todas'
                  ? 'bg-ink text-surface border-ink'
                  : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
              }`}
            >
              {esLobatos ? 'Todos los Senderos' : 'Todas las áreas'}
            </button>
            {AREAS_CARTAS_SCOUT.map((area) => {
              const activa = filtroArea === area.id;
              const cantidadArea = cfg.items.filter((c) => c.area === area.id).length;
              const sendero = esLobatos ? SENDEROS_LOBATOS[area.id] : null;
              return (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setFiltroArea(activa ? 'todas' : area.id)}
                  className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border whitespace-nowrap shrink-0 transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                    activa ? area.chipActiva : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                  }`}
                >
                  <IconoAreaCarta area={area.id} className="w-4 h-4 shrink-0" />
                  <span>{area.nombre}</span>
                  {sendero && <span className="opacity-85 text-xs">· {sendero.viejoLobo}</span>}
                  <span className="opacity-75 s-tabular">({cantidadArea})</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Grilla de tarjetas */}
      {cartasFiltradas.length === 0 ? (
        <div className="s-panel rounded-2xl p-8 text-center space-y-2">
          <Sparkles className="w-7 h-7 text-ink-muted mx-auto opacity-60" />
          <p className="text-sm font-bold text-ink">
            {filtroEstado === 'elegidas'
              ? `Todavía no elegiste ${esLobatos ? 'ningún rastro' : `ninguna ${cfg.singular.toLowerCase()}`}.`
              : filtroEstado === 'completas'
                ? esCaminantes
                  ? 'Todavía no hay fichas con acciones logradas.'
                  : `Todavía no hay ${cfg.plural.toLowerCase()} con todas las acciones requeridas completas.`
                : `No se encontraron ${cfg.plural.toLowerCase()} con ese filtro.`}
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
              Ver {esLobatos ? 'todos' : 'todas'}
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-4 gap-3.5">
          {cartasFiltradas.map((carta) => {
            const area = AREAS_CARTAS_MAP[carta.area];
            const sendero = esLobatos ? SENDEROS_LOBATOS[carta.area] : null;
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
                      <div className="text-xs font-bold uppercase tracking-wider text-white/85 leading-none truncate">
                        {sendero ? `${area.nombre} · ${sendero.viejoLobo}` : area.nombre}
                      </div>
                      <div className="text-lg font-black leading-tight s-tabular">
                        {cfg.singular} {numeroFmt}
                      </div>
                    </div>
                  </div>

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
                            ? `Quitar ${cfg.singular.toLowerCase()} ${numeroFmt}`
                            : `Elegir ${cfg.singular.toLowerCase()} ${numeroFmt}`
                        }
                        className={`px-2.5 py-1 rounded-xl text-xs font-extrabold border transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                          m.elegida
                            ? 'bg-white text-zinc-900 border-white shadow-xs'
                            : 'bg-black/20 text-white border-white/30 hover:bg-black/30'
                        }`}
                      >
                        <Bookmark className={`w-4 h-4 ${m.elegida ? 'fill-current' : ''}`} />
                        <span>{m.elegida ? (esLobatos ? 'Elegido' : 'Elegida') : 'Elegir'}</span>
                      </button>
                    ) : (
                      m.elegida && (
                        <span className="px-2.5 py-1 rounded-xl text-xs font-extrabold bg-white/20 text-white border border-white/30 inline-flex items-center gap-1">
                          <Bookmark className="w-3.5 h-3.5 fill-current" />
                          {esLobatos ? 'Elegido' : 'Elegida'}
                        </span>
                      )
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
                  <p className="text-sm font-extrabold text-ink leading-snug">{carta.competencia}</p>

                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[13px]">
                        <span className="font-bold text-ink-muted">
                          {esCaminantes
                            ? `Acciones: ${m.sugCumplidos + m.propiasCumplidas}/${m.sugTotal + m.propiasTotal}`
                            : `Requeridas: ${m.reqCumplidos}/${m.reqTotal}`}
                        </span>
                        <span className="font-extrabold text-ink s-tabular">
                          {m.porcentajePrincipal}%
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-paper-3 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width: `${m.porcentajePrincipal}%`,
                            backgroundColor: m.validada ? '#10b981' : area.primario,
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {m.validada ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold s-badge-ok">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {esCaminantes ? 'Con validación' : 'Validada'}
                          </span>
                        ) : m.completa ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold s-badge-warn">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {esCaminantes ? 'En marcha' : 'Requeridas listas'}
                          </span>
                        ) : null}

                        {m.opcCumplidos > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-paper-3 text-ink-2">
                            +{m.opcCumplidos} opc.
                          </span>
                        )}
                        {m.espCumplidos > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-paper-3 text-ink-2">
                            +{m.espCumplidos} esp.
                          </span>
                        )}
                        {m.propiasTotal > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-paper-3 text-ink-2">
                            {m.propiasCumplidas}/{m.propiasTotal} propias
                          </span>
                        )}
                        {m.tieneNotas && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-paper-3 text-ink-2">
                            <BookOpen className="w-3.5 h-3.5" />
                            Con notas
                          </span>
                        )}
                      </div>

                      <span
                        className="text-[13px] font-extrabold"
                        style={{ color: isDark ? area.acentoOscuro : area.primarioOscuro }}
                      >
                        Abrir {cfg.singular.toLowerCase()} →
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CartaExploracionModal
        mazo={mazo}
        carta={cartaAbierta}
        estadoCarta={cartaAbierta ? cartasMap.get(cartaAbierta.numero) : undefined}
        estadosDesafios={desafiosMap}
        accionesPropias={
          cartaAbierta ? (accionesPropiasPorCarta.get(cartaAbierta.numero) ?? []) : []
        }
        puedeEditar={puedeEditar}
        puedeValidar={puedeValidar}
        guardandoCarta={Boolean(cartaAbierta && guardandoCartaNumero === cartaAbierta.numero)}
        guardandoDesafioCodigo={guardandoDesafioCodigo}
        guardandoAccionPropiaId={guardandoAccionPropiaId}
        hayAnterior={indiceCartaAbierta > 0}
        haySiguiente={indiceCartaAbierta >= 0 && indiceCartaAbierta < cartasFiltradas.length - 1}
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
        onCrearAccionPropia={handleCrearAccionPropia}
        onActualizarAccionPropia={handleActualizarAccionPropia}
        onEliminarAccionPropia={handleEliminarAccionPropia}
      />
    </div>
  );
};
