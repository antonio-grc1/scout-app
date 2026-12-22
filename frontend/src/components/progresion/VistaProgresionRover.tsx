import React, { useEffect, useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  IDEA_FUERZA_ROVERS,
  PASOS_PROGRESION_ROVER,
  RUTAS_ROVER,
  RUTAS_ROVER_MAP,
  type EtapaRoverId,
  type RutaRoverId,
} from '../../data/competenciasRovers';
import {
  actualizarMetaRover,
  actualizarPlanRover,
  crearMetaRover,
  eliminarMetaRover,
  obtenerPlanRover,
  type EstadoMetaRover,
  type MetaPlanPersonalEstado,
  type RespuestaPlanRover,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button, Drawer } from '../ui';

export interface VistaProgresionRoverProps {
  usuarioId: number;
  esHistorico?: boolean;
}

const ESTADOS_META: ReadonlyArray<{ id: EstadoMetaRover; label: string; badge: string }> = [
  { id: 'EN_CURSO', label: 'En curso', badge: 's-badge-warn' },
  { id: 'LOGRADA', label: 'Lograda', badge: 's-badge-ok' },
  { id: 'PAUSADA', label: 'Pausada', badge: 'bg-paper-3 text-ink-2 border border-rule' },
];

export const VistaProgresionRover: React.FC<VistaProgresionRoverProps> = ({
  usuarioId,
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const queryKey = ['progresion-rover', usuarioId] as const;
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => obtenerPlanRover(usuarioId),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  const puedeEditar = Boolean(data?.puedeEditar && !esHistorico);
  const puedeValidar = Boolean(data?.puedeValidar && !esHistorico);
  const plan = data?.plan;
  const metas = data?.metas ?? [];

  // Estado local del Plan Personal
  const [etapaActual, setEtapaActual] = useState<EtapaRoverId>('AMBIENTACION');
  const [visionFuturo, setVisionFuturo] = useState('');
  const [notasReflexion, setNotasReflexion] = useState('');
  const [fechaCompromiso, setFechaCompromiso] = useState('');
  const [fechaReflexion, setFechaReflexion] = useState('');
  const [fechaPartida, setFechaPartida] = useState('');
  const [guardandoPlan, setGuardandoPlan] = useState(false);
  const [pasoExpandido, setPasoExpandido] = useState<EtapaRoverId | null>(null);

  // Filtro y formulario de metas
  const [filtroRuta, setFiltroRuta] = useState<RutaRoverId | 'todas'>('todas');
  const [mostrandoNuevaMeta, setMostrandoNuevaMeta] = useState(false);
  const [mostrandoCatalogo, setMostrandoCatalogo] = useState(false);
  const [metaRuta, setMetaRuta] = useState<RutaRoverId>('corporalidad');
  const [metaCompetenciaCodigo, setMetaCompetenciaCodigo] = useState<string | null>(null);
  const [metaTitulo, setMetaTitulo] = useState('');
  const [metaAcciones, setMetaAcciones] = useState('');
  const [metaPlazo, setMetaPlazo] = useState('');
  const [metaRecursos, setMetaRecursos] = useState('');
  const [creandoMeta, setCreandoMeta] = useState(false);
  const formNuevaMetaId = useId();

  // Edición de autoevaluación / devolución por meta
  const [metaEditandoId, setMetaEditandoId] = useState<number | null>(null);
  const [autoDraft, setAutoDraft] = useState('');
  const [devDraft, setDevDraft] = useState('');
  const [procesandoMetaId, setProcesandoMetaId] = useState<number | null>(null);

  useEffect(() => {
    if (!plan) return;
    setEtapaActual((plan.etapaActual as EtapaRoverId) || 'AMBIENTACION');
    setVisionFuturo(plan.visionFuturo ?? '');
    setNotasReflexion(plan.notasReflexion ?? '');
    setFechaCompromiso(plan.fechaCompromisoRover ?? '');
    setFechaReflexion(plan.fechaReflexionRuta ?? '');
    setFechaPartida(plan.fechaPartida ?? '');
  }, [plan]);

  const codigosEnPlan = useMemo(
    () => new Set(metas.map((m) => m.competenciaCodigo).filter((c): c is string => Boolean(c))),
    [metas],
  );

  const metasFiltradas = useMemo(
    () => (filtroRuta === 'todas' ? metas : metas.filter((m) => m.ruta === filtroRuta)),
    [metas, filtroRuta],
  );

  const planConCambios =
    Boolean(plan) &&
    (etapaActual !== (plan?.etapaActual ?? 'AMBIENTACION') ||
      visionFuturo !== (plan?.visionFuturo ?? '') ||
      notasReflexion !== (plan?.notasReflexion ?? '') ||
      fechaCompromiso !== (plan?.fechaCompromisoRover ?? '') ||
      fechaReflexion !== (plan?.fechaReflexionRuta ?? '') ||
      fechaPartida !== (plan?.fechaPartida ?? ''));

  const handleGuardarPlan = async () => {
    if (!puedeEditar || !isOnline) {
      if (!isOnline) mostrarToast('Sin conexión para guardar el Plan Personal.', 'advertencia');
      return;
    }
    setGuardandoPlan(true);
    try {
      const actualizado = await actualizarPlanRover(usuarioId, {
        etapaActual,
        visionFuturo: visionFuturo.trim() || null,
        notasReflexion: notasReflexion.trim() || null,
        fechaCompromisoRover: fechaCompromiso || null,
        fechaReflexionRuta: fechaReflexion || null,
        fechaPartida: fechaPartida || null,
      });
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, plan: actualizado } : prev,
      );
      mostrarToast('Plan Personal guardado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar el Plan Personal.'), 'error');
    } finally {
      setGuardandoPlan(false);
    }
  };

  const abrirNuevaMeta = () => {
    setMetaCompetenciaCodigo(null);
    setMostrandoCatalogo(false);
    setMostrandoNuevaMeta(true);
  };

  const handleElegirCompetenciaCatalogo = (rutaId: RutaRoverId, codigo: string, texto: string) => {
    setMetaRuta(rutaId);
    setMetaCompetenciaCodigo(codigo);
    setMetaTitulo(texto);
    setMostrandoCatalogo(false);
    setMostrandoNuevaMeta(true);
  };

  const handleCrearMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeEditar || !metaTitulo.trim()) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para agregar metas.', 'advertencia');
      return;
    }
    setCreandoMeta(true);
    try {
      const creada = await crearMetaRover(usuarioId, {
        ruta: metaRuta,
        competenciaCodigo: metaCompetenciaCodigo,
        titulo: metaTitulo.trim(),
        acciones: metaAcciones.trim() || null,
        plazo: metaPlazo.trim() || null,
        recursos: metaRecursos.trim() || null,
      });
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, metas: [creada, ...prev.metas] } : prev,
      );
      setMetaCompetenciaCodigo(null);
      setMetaTitulo('');
      setMetaAcciones('');
      setMetaPlazo('');
      setMetaRecursos('');
      setMostrandoNuevaMeta(false);
      mostrarToast('Meta agregada a tu Plan Personal.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo agregar la meta.'), 'error');
    } finally {
      setCreandoMeta(false);
    }
  };

  const handleCambiarEstadoMeta = async (meta: MetaPlanPersonalEstado, estado: EstadoMetaRover) => {
    if (!puedeEditar || meta.estado === estado || !isOnline) return;
    setProcesandoMetaId(meta.id);
    try {
      const act = await actualizarMetaRover(usuarioId, meta.id, { estado });
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, metas: prev.metas.map((m) => (m.id === meta.id ? act : m)) } : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el estado.'), 'error');
    } finally {
      setProcesandoMetaId(null);
    }
  };

  const abrirEvaluacion = (meta: MetaPlanPersonalEstado) => {
    setMetaEditandoId(meta.id);
    setAutoDraft(meta.autoevaluacion ?? '');
    setDevDraft(meta.devolucionEducador ?? '');
  };

  const handleGuardarEvaluacion = async (meta: MetaPlanPersonalEstado) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoMetaId(meta.id);
    try {
      const act = await actualizarMetaRover(usuarioId, meta.id, {
        autoevaluacion: autoDraft.trim() || null,
        ...(puedeValidar ? { devolucionEducador: devDraft.trim() || null } : {}),
      });
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, metas: prev.metas.map((m) => (m.id === meta.id ? act : m)) } : prev,
      );
      setMetaEditandoId(null);
      mostrarToast('Evaluación guardada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar la evaluación.'), 'error');
    } finally {
      setProcesandoMetaId(null);
    }
  };

  const handleToggleValidacionMeta = async (meta: MetaPlanPersonalEstado) => {
    if (!puedeValidar || !isOnline) return;
    setProcesandoMetaId(meta.id);
    try {
      const act = await actualizarMetaRover(usuarioId, meta.id, { validado: !meta.validadoPor });
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, metas: prev.metas.map((m) => (m.id === meta.id ? act : m)) } : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la validación.'), 'error');
    } finally {
      setProcesandoMetaId(null);
    }
  };

  const handleEliminarMeta = async (meta: MetaPlanPersonalEstado) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoMetaId(meta.id);
    try {
      await eliminarMetaRover(usuarioId, meta.id);
      queryClient.setQueryData<RespuestaPlanRover>(queryKey, (prev) =>
        prev ? { ...prev, metas: prev.metas.filter((m) => m.id !== meta.id) } : prev,
      );
      mostrarToast('Meta eliminada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar la meta.'), 'error');
    } finally {
      setProcesandoMetaId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando Plan Personal Rover…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudo cargar el Plan Personal Rover.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  const metasLogradas = metas.filter((m) => m.estado === 'LOGRADA').length;
  const indicePasoActual = PASOS_PROGRESION_ROVER.findIndex((p) => p.id === etapaActual);

  return (
    <div className="space-y-4">
      {/* 1. Recorrido oficial de 6 pasos (3 Momentos + 3 Etapas) */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Compass className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" />
            <h3 className="text-base sm:text-lg font-extrabold text-ink">
              Recorrido Rover · 3 Momentos y 3 Etapas
            </h3>
          </div>
          <p className="text-[13px] italic text-ink-muted">“{IDEA_FUERZA_ROVERS}”</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PASOS_PROGRESION_ROVER.map((paso, idx) => {
            const esActual = paso.id === etapaActual;
            const completado = indicePasoActual > idx;
            const abierto = pasoExpandido === paso.id;
            return (
              <div
                key={paso.id}
                className={`rounded-2xl border p-3 space-y-2 transition-colors ${
                  esActual
                    ? 'bg-red-500/8 border-red-500/60'
                    : completado
                      ? 'bg-emerald-500/6 border-emerald-500/35'
                      : 'bg-paper-2 border-rule'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-xs font-black uppercase ${
                          paso.tipo === 'ETAPA'
                            ? 'bg-red-600 text-white'
                            : 'bg-paper-3 text-ink-2 border border-rule'
                        }`}
                      >
                        {paso.orden}. {paso.tipo === 'ETAPA' ? 'Etapa' : 'Momento'}
                      </span>
                      {esActual && (
                        <span className="px-1.5 py-0.5 rounded-md text-xs font-extrabold bg-brand text-brand-contrast">
                          Actual
                        </span>
                      )}
                      {completado && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      )}
                    </div>
                    <h4 className="text-[13px] sm:text-sm font-extrabold text-ink mt-1 leading-snug">
                      {paso.nombre}
                    </h4>
                    <div className="text-xs text-ink-muted">{paso.duracion}</div>
                  </div>

                  {puedeValidar && !esActual && (
                    <button
                      type="button"
                      onClick={() => setEtapaActual(paso.id)}
                      className="text-xs font-bold text-brand hover:underline shrink-0 cursor-pointer"
                    >
                      Marcar actual
                    </button>
                  )}
                </div>

                <p className="text-xs text-ink-2 leading-snug">{paso.simbolo}</p>

                <button
                  type="button"
                  onClick={() => setPasoExpandido(abierto ? null : paso.id)}
                  className="text-xs font-bold text-ink-muted hover:text-ink inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Indicadores ({paso.indicadores.length})</span>
                  {abierto ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>

                {abierto && (
                  <ul className="space-y-1 pt-1 border-t border-rule text-xs text-ink-2 list-disc pl-4">
                    {paso.indicadores.map((ind, i) => (
                      <li key={i} className="leading-snug">
                        {ind}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        {/* 2. Visión a futuro y fechas de momentos clave */}
        <div className="pt-3 border-t border-rule space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label className="space-y-1 text-[13px] font-bold text-ink-2">
              <span>Fecha de Compromiso Rover</span>
              <input
                type="date"
                disabled={!puedeValidar}
                value={fechaCompromiso}
                onChange={(e) => setFechaCompromiso(e.target.value)}
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>
            <label className="space-y-1 text-[13px] font-bold text-ink-2">
              <span>Reflexión de la Ruta</span>
              <input
                type="date"
                disabled={!puedeValidar}
                value={fechaReflexion}
                onChange={(e) => setFechaReflexion(e.target.value)}
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>
            <label className="space-y-1 text-[13px] font-bold text-ink-2">
              <span>Partida / Insignia de Ciudadanía</span>
              <input
                type="date"
                disabled={!puedeValidar}
                value={fechaPartida}
                onChange={(e) => setFechaPartida(e.target.value)}
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1 text-[13px] font-bold text-ink-2">
              <span>Mi Visión a futuro (3 a 4 años)</span>
              <textarea
                rows={4}
                maxLength={4000}
                readOnly={!puedeEditar}
                value={visionFuturo}
                onChange={(e) => setVisionFuturo(e.target.value)}
                placeholder="¿Cómo me imagino en 3 o 4 años? ¿Qué quiero construir en mis estudios, trabajo, vínculos y servicio?"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm resize-y"
              />
            </label>
            <label className="space-y-1 text-[13px] font-bold text-ink-2">
              <span>Notas de la Reflexión de la Ruta / balances</span>
              <textarea
                rows={4}
                maxLength={4000}
                readOnly={!puedeEditar}
                value={notasReflexion}
                onChange={(e) => setNotasReflexion(e.target.value)}
                placeholder="Balance del trayecto recorrido, aprendizajes y ajustes para el próximo tramo…"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm resize-y"
              />
            </label>
          </div>

          {puedeEditar && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-semibold text-ink-muted">
                {planConCambios ? 'Tenés cambios sin guardar en el Plan Personal.' : 'Plan Personal al día.'}
              </span>
              <Button
                type="button"
                variant="tonal"
                size="sm"
                disabled={!planConCambios}
                loading={guardandoPlan}
                onClick={() => void handleGuardarPlan()}
              >
                <Save className="w-4 h-4" />
                Guardar Plan Personal
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* 3. Metas del Plan Personal organizadas en las 6 Rutas */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <BookOpen className="w-5 h-5 text-brand shrink-0" />
              <h3 className="text-base sm:text-lg font-extrabold text-ink">
                Metas del Plan Personal · 6 Rutas
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[13px] font-extrabold s-badge-ok s-tabular">
                {metasLogradas}/{metas.length} logradas
              </span>
            </div>
            <p className="text-[13px] text-ink-muted">
              Elegí competencias terminales de las 6 Rutas, adaptalas o proponé metas propias. Ante
              discrepancias en el balance, siempre prima la autoevaluación del joven (Guía Rovers p. 241).
            </p>
          </div>

          {puedeEditar && (
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setMostrandoNuevaMeta(false);
                  setMostrandoCatalogo(true);
                }}
              >
                <Sparkles className="w-4.5 h-4.5" />
                <span className="sm:hidden">Competencias</span>
                <span className="hidden sm:inline">Explorar 36 competencias</span>
              </Button>
              <Button type="button" variant="primary" onClick={abrirNuevaMeta}>
                <Plus className="w-4.5 h-4.5" />
                Nueva meta
              </Button>
            </div>
          )}
        </div>

        {/* Filtro por las 6 Rutas: en pantallas chicas se desliza en una fila */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 sm:flex-wrap">
          <button
            type="button"
            onClick={() => setFiltroRuta('todas')}
            className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filtroRuta === 'todas'
                ? 'bg-ink text-surface border-ink'
                : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
            }`}
          >
            Todas las Rutas ({metas.length})
          </button>
          {RUTAS_ROVER.map((ruta) => {
            const activa = filtroRuta === ruta.id;
            const cant = metas.filter((m) => m.ruta === ruta.id).length;
            return (
              <button
                key={ruta.id}
                type="button"
                onClick={() => setFiltroRuta(activa ? 'todas' : ruta.id)}
                className={`min-h-10 px-3.5 rounded-xl text-sm font-bold border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activa ? ruta.chipActiva : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                {ruta.area} ({cant})
              </button>
            );
          })}
        </div>

        {/* Explorador de las 36 Competencias Educativas Terminales: panel propio, siempre a la vista */}
        <Drawer
          abierto={mostrandoCatalogo && puedeEditar}
          onCerrar={() => setMostrandoCatalogo(false)}
          mode="sheet"
          maxWidthClass="sm:max-w-3xl"
          titulo="36 Competencias Educativas Terminales"
          subtitulo="Tocá una para sumarla o adaptarla como meta del Plan Personal."
          bodyClassName="p-3 sm:p-5 space-y-3"
        >
          {RUTAS_ROVER.map((ruta) => (
            <section key={ruta.id} className="rounded-2xl bg-paper-2/60 border border-rule p-3 sm:p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: ruta.primario }}
                />
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-ink">
                  {ruta.nombre}
                </h3>
                <span className="text-[13px] text-ink-muted">({ruta.competencias.length})</span>
              </div>
              <p className="text-[13px] text-ink-muted leading-snug">{ruta.descripcion}</p>
              <ul className="space-y-2">
                {ruta.competencias.map((comp) => {
                  const yaEsta = codigosEnPlan.has(comp.codigo);
                  return (
                    <li key={comp.codigo}>
                      <button
                        type="button"
                        onClick={() =>
                          handleElegirCompetenciaCatalogo(ruta.id, comp.codigo, comp.texto)
                        }
                        className="w-full min-h-12 flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 bg-surface border border-rule hover:border-brand text-left transition-colors cursor-pointer"
                      >
                        <span className="text-sm text-ink leading-snug">{comp.texto}</span>
                        <span
                          className={`px-3 py-1.5 rounded-lg text-[13px] font-bold shrink-0 ${
                            yaEsta
                              ? 'bg-paper-3 text-ink-2 border border-rule'
                              : 'bg-brand text-brand-contrast'
                          }`}
                        >
                          {yaEsta ? 'Sumar otra' : 'Elegir'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </Drawer>

        {/* Formulario de nueva meta: panel propio (en celular sube desde abajo, siempre visible) */}
        <Drawer
          abierto={mostrandoNuevaMeta && puedeEditar}
          onCerrar={() => setMostrandoNuevaMeta(false)}
          bloqueado={creandoMeta}
          mode="sheet"
          maxWidthClass="sm:max-w-2xl"
          titulo="Nueva meta del Plan Personal"
          subtitulo={
            metaCompetenciaCodigo
              ? `Desde la competencia ${metaCompetenciaCodigo}: adaptá la redacción a tu realidad.`
              : 'Una meta propia en alguna de las 6 Rutas.'
          }
          footer={
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={creandoMeta}
                onClick={() => setMostrandoNuevaMeta(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="primary"
                form={formNuevaMetaId}
                loading={creandoMeta}
                disabled={!metaTitulo.trim()}
              >
                <Plus className="w-4.5 h-4.5" />
                Sumar al Plan Personal
              </Button>
            </div>
          }
        >
          <form
            id={formNuevaMetaId}
            onSubmit={(e) => void handleCrearMeta(e)}
            className="space-y-4"
          >
            <label className="block space-y-1.5 text-sm font-bold text-ink-2">
              <span>Meta personal</span>
              <textarea
                required
                rows={3}
                maxLength={400}
                value={metaTitulo}
                onChange={(e) => setMetaTitulo(e.target.value)}
                placeholder="Ej.: Organizar mi presupuesto mensual y ahorrar para mi viaje de proyecto"
                className="s-input w-full px-3.5 py-3 rounded-xl text-base resize-y"
              />
            </label>

            <label className="block space-y-1.5 text-sm font-bold text-ink-2">
              <span>Ruta</span>
              <select
                value={metaRuta}
                onChange={(e) => setMetaRuta(e.target.value as RutaRoverId)}
                className="s-input w-full min-h-12 px-3.5 py-2.5 rounded-xl text-base"
              >
                {RUTAS_ROVER.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5 text-sm font-bold text-ink-2">
                <span>Plazo estimado (opcional)</span>
                <input
                  type="text"
                  maxLength={120}
                  value={metaPlazo}
                  onChange={(e) => setMetaPlazo(e.target.value)}
                  placeholder="Ej.: 1er semestre / diciembre"
                  className="s-input w-full min-h-12 px-3.5 py-2.5 rounded-xl text-base"
                />
              </label>
              <label className="block space-y-1.5 text-sm font-bold text-ink-2">
                <span>Recursos / apoyos (opcional)</span>
                <input
                  type="text"
                  maxLength={300}
                  value={metaRecursos}
                  onChange={(e) => setMetaRecursos(e.target.value)}
                  placeholder="Ej.: Comunidad Rover, taller, tutor"
                  className="s-input w-full min-h-12 px-3.5 py-2.5 rounded-xl text-base"
                />
              </label>
            </div>

            <label className="block space-y-1.5 text-sm font-bold text-ink-2">
              <span>Acciones concretas que voy a realizar (opcional)</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={metaAcciones}
                onChange={(e) => setMetaAcciones(e.target.value)}
                placeholder="Pasos concretos para alcanzar esta meta…"
                className="s-input w-full px-3.5 py-3 rounded-xl text-base resize-y"
              />
            </label>
          </form>
        </Drawer>

        {/* Listado de metas */}
        {metasFiltradas.length === 0 ? (
          <div className="s-panel rounded-2xl p-6 text-center space-y-1.5">
            <p className="text-sm font-bold text-ink">Todavía no hay metas en esta vista</p>
            <p className="text-[13px] text-ink-muted">
              Usá “Explorar 36 competencias” para tomar ideas de las 6 Rutas o creá una meta propia.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {metasFiltradas.map((meta) => {
              const rutaInfo = RUTAS_ROVER_MAP[meta.ruta as RutaRoverId];
              const cargando = procesandoMetaId === meta.id;
              const editandoEval = metaEditandoId === meta.id;
              const bloqueada = !puedeValidar && Boolean(meta.validadoPor);
              return (
                <article key={meta.id} className="s-panel rounded-2xl p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-2.5">
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {rutaInfo && (
                          <span
                            className="px-2 py-0.5 rounded-full text-xs font-extrabold text-white"
                            style={{ backgroundColor: rutaInfo.primario }}
                          >
                            {rutaInfo.area}
                          </span>
                        )}
                        {meta.plazo && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-surface border border-rule text-ink-2">
                            Plazo: {meta.plazo}
                          </span>
                        )}
                        {meta.validadoPor && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold s-badge-ok">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Acompañado por {meta.validadoPor.nombre} {meta.validadoPor.apellido}
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm font-extrabold text-ink leading-snug">{meta.titulo}</h4>

                      {meta.acciones && (
                        <p className="text-[13px] text-ink-2 leading-relaxed">
                          <span className="font-bold text-ink">Acciones:</span> {meta.acciones}
                        </p>
                      )}
                      {meta.recursos && (
                        <p className="text-[13px] text-ink-muted">
                          <span className="font-bold text-ink-2">Recursos:</span> {meta.recursos}
                        </p>
                      )}

                      {meta.autoevaluacion && !editandoEval && (
                        <div className="text-[13px] text-ink-2 bg-surface rounded-xl px-3 py-2 border border-rule">
                          <span className="font-extrabold text-ink">Autoevaluación: </span>
                          {meta.autoevaluacion}
                        </div>
                      )}
                      {meta.devolucionEducador && !editandoEval && (
                        <div className="text-[13px] text-ink-2 bg-emerald-500/8 rounded-xl px-3 py-2 border border-emerald-500/25">
                          <span className="font-extrabold text-emerald-800 dark:text-emerald-300">
                            Devolución educador:{' '}
                          </span>
                          {meta.devolucionEducador}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {puedeEditar && !bloqueada ? (
                        <div className="inline-flex rounded-xl border border-rule bg-surface p-1 gap-1">
                          {ESTADOS_META.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={cargando}
                              onClick={() => void handleCambiarEstadoMeta(meta, opt.id)}
                              className={`px-3 py-2 rounded-lg text-sm font-bold cursor-pointer transition-colors ${
                                meta.estado === opt.id
                                  ? opt.badge
                                  : 'text-ink-muted hover:text-ink hover:bg-paper-2'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[13px] font-bold ${
                            ESTADOS_META.find((e) => e.id === meta.estado)?.badge ?? ''
                          }`}
                        >
                          {ESTADOS_META.find((e) => e.id === meta.estado)?.label ?? meta.estado}
                        </span>
                      )}

                      {puedeEditar && !bloqueada && (
                        <button
                          type="button"
                          onClick={() =>
                            editandoEval ? setMetaEditandoId(null) : abrirEvaluacion(meta)
                          }
                          className="s-btn-sec px-3 py-2 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span className="hidden sm:inline">Evaluar</span>
                        </button>
                      )}

                      {puedeValidar && (
                        <button
                          type="button"
                          disabled={cargando}
                          onClick={() => void handleToggleValidacionMeta(meta)}
                          title={meta.validadoPor ? 'Quitar reconocimiento' : 'Reconocer avance'}
                          aria-label={meta.validadoPor ? 'Quitar reconocimiento' : 'Reconocer avance'}
                          className={`px-3 py-2 rounded-xl text-sm font-bold border inline-flex items-center justify-center cursor-pointer ${
                            meta.validadoPor
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                          }`}
                        >
                          <ShieldCheck className="w-4 h-4" />
                        </button>
                      )}

                      {puedeEditar && !bloqueada && (
                        <button
                          type="button"
                          disabled={cargando}
                          onClick={() => void handleEliminarMeta(meta)}
                          aria-label="Eliminar meta"
                          className="s-btn-sec p-2 rounded-xl text-ink-muted hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {editandoEval && puedeEditar && !bloqueada && (
                    <div className="pt-2.5 border-t border-rule space-y-2.5">
                      <label className="block space-y-1 text-[13px] font-bold text-ink-2">
                        <span>Autoevaluación del/de la Rover</span>
                        <textarea
                          rows={2}
                          maxLength={2000}
                          value={autoDraft}
                          onChange={(e) => setAutoDraft(e.target.value)}
                          placeholder="¿Qué aprendí? ¿Qué obstáculos superé? ¿Cómo me sentí?"
                          className="s-input w-full px-3 py-2.5 rounded-xl text-sm resize-y"
                        />
                      </label>
                      {puedeValidar && (
                        <label className="block space-y-1 text-[13px] font-bold text-ink-2">
                          <span>Devolución del equipo de educadores</span>
                          <textarea
                            rows={2}
                            maxLength={2000}
                            value={devDraft}
                            onChange={(e) => setDevDraft(e.target.value)}
                            placeholder="Acompañamiento, sugerencias u observaciones del diálogo…"
                            className="s-input w-full px-3 py-2.5 rounded-xl text-sm resize-y"
                          />
                        </label>
                      )}
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setMetaEditandoId(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          loading={cargando}
                          onClick={() => void handleGuardarEvaluacion(meta)}
                        >
                          <Save className="w-4 h-4" />
                          Guardar evaluación
                        </Button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
