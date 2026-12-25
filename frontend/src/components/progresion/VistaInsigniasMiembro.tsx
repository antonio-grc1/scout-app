import React, { useEffect, useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Globe,
  Info,
  Loader2,
  Medal,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  ESPECIALIDADES_OFICIALES_POR_AREA,
  FASES_ESPECIALIDAD_CATALOGO,
  INSIGNIAS_MUNDO_MEJOR_CATALOGO,
  INSIGNIAS_OFICIALES_POR_RAMA,
  RAMAS_INSIGNIA_ORDEN,
  TIPOS_INSIGNIA_CATALOGO,
  buscarInfoInsigniaOficial,
  coincideNombreInsignia,
  detectarRamaInsignia,
  type InsigniaCatalogoItem,
  type RamaInsigniaClave,
} from '../../data/insigniasCatalogo';
import {
  actualizarInsigniaMiembro,
  crearInsigniaMiembro,
  eliminarInsigniaMiembro,
  listarInsigniasMiembro,
  type EstadoEntregaInsignia,
  type InsigniaMiembroEstado,
  type RespuestaInsigniasMiembro,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button, Drawer } from '../ui';

export interface VistaInsigniasMiembroProps {
  usuarioId: number;
  ramaActivaId?: number | null;
  ramaActivaNombre?: string | null;
  modoSoloLectura?: boolean;
  esHistorico?: boolean;
}

function fmtFechaCorta(fechaIso: string | null): string | null {
  if (!fechaIso) return null;
  const p = fechaIso.slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : fechaIso;
}

function etiquetaTipoInsignia(tipo: string): string {
  return TIPOS_INSIGNIA_CATALOGO.find((t) => t.id === tipo)?.label ?? tipo;
}

export const VistaInsigniasMiembro: React.FC<VistaInsigniasMiembroProps> = ({
  usuarioId,
  ramaActivaId = null,
  ramaActivaNombre = null,
  modoSoloLectura = false,
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const queryKey = ['progresion-insignias', usuarioId] as const;
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => listarInsigniasMiembro(usuarioId),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  const puedeEditar = Boolean(data?.puedeEditar && !modoSoloLectura && !esHistorico);
  const insignias = data?.insignias ?? [];
  const ramaActivaClave = detectarRamaInsignia(ramaActivaNombre);

  // Selector de rama en la guía oficial (por defecto la rama del miembro)
  const [ramaGuiaClave, setRamaGuiaClave] = useState<RamaInsigniaClave>(
    ramaActivaClave ?? 'SCOUT',
  );
  const [mostrandoMundoMejor, setMostrandoMundoMejor] = useState(false);

  // Filtros y formulario de alta
  const [filtroTipo, setFiltroTipo] = useState<string>('TODAS');
  const [mostrandoForm, setMostrandoForm] = useState(false);
  const [tipo, setTipo] = useState('ETAPA');
  const [ramaSugerencias, setRamaSugerencias] = useState<RamaInsigniaClave>(
    ramaActivaClave ?? 'SCOUT',
  );
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState('Ambiente');
  const [fase, setFase] = useState('EXPLORACION');
  const [personaExperta, setPersonaExperta] = useState('');
  const [estadoEntrega, setEstadoEntrega] = useState<EstadoEntregaInsignia>('ENTREGADA');
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [guardando, setGuardando] = useState(false);
  const formAltaId = useId();
  const [procesandoId, setProcesandoId] = useState<number | null>(null);

  useEffect(() => {
    if (ramaActivaClave) {
      setRamaGuiaClave(ramaActivaClave);
      setRamaSugerencias(ramaActivaClave);
    }
  }, [ramaActivaClave]);

  const insigniasFiltradas = useMemo(
    () => (filtroTipo === 'TODAS' ? insignias : insignias.filter((i) => i.tipo === filtroTipo)),
    [insignias, filtroTipo],
  );

  // Agrupación limpia por rama en el historial registrado
  const gruposPorRama = useMemo(() => {
    const mapa = new Map<
      string,
      { key: string; titulo: string; esActual: boolean; items: InsigniaMiembroEstado[] }
    >();

    for (const ins of insigniasFiltradas) {
      const esTransversalSinRama = !ins.rama && (ins.tipo === 'MUNDO_MEJOR' || ins.tipo === 'ESPECIALIDAD');
      const key = ins.rama
        ? `rama-${ins.rama.id}`
        : esTransversalSinRama
          ? 'transversales'
          : 'sin-rama';
      const titulo = ins.rama
        ? `Rama ${ins.rama.nombre}`
        : esTransversalSinRama
          ? 'Especialidades y Marco Mundo Mejor (transversales)'
          : 'Otros reconocimientos';
      const esActual = Boolean(ins.rama && ramaActivaId && ins.rama.id === ramaActivaId);

      const grupo = mapa.get(key) ?? { key, titulo, esActual, items: [] };
      grupo.items.push(ins);
      mapa.set(key, grupo);
    }

    return [...mapa.values()].sort((a, b) => {
      if (a.esActual !== b.esActual) return a.esActual ? -1 : 1;
      if (a.key === 'transversales') return 1;
      if (b.key === 'transversales') return -1;
      return a.titulo.localeCompare(b.titulo, 'es');
    });
  }, [insigniasFiltradas, ramaActivaId]);

  const catalogoRamaGuia = INSIGNIAS_OFICIALES_POR_RAMA[ramaGuiaClave];

  const buscarRegistradaParaItem = (item: InsigniaCatalogoItem): InsigniaMiembroEstado | null =>
    insignias.find(
      (reg) => reg.tipo === item.tipo && coincideNombreInsignia(reg.nombre, item.nombre),
    ) ?? null;

  const abrirConItemCatalogo = (item: InsigniaCatalogoItem, ramaOrigen?: RamaInsigniaClave) => {
    setTipo(item.tipo);
    setNombre(item.nombre);
    if (ramaOrigen) setRamaSugerencias(ramaOrigen);
    if (item.tipo === 'ETAPA' || item.tipo === 'PROMESA' || item.tipo === 'MAXIMA') {
      setFechaEntrega(new Date().toISOString().slice(0, 10));
    }
    setMostrandoForm(true);
  };

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeEditar || !nombre.trim()) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para registrar la insignia.', 'advertencia');
      return;
    }

    setGuardando(true);
    try {
      const creada = await crearInsigniaMiembro(usuarioId, {
        ramaId: ramaActivaId ?? null,
        tipo,
        nombre: nombre.trim(),
        area: tipo === 'ESPECIALIDAD' ? area : null,
        fase: tipo === 'ESPECIALIDAD' ? fase : null,
        personaExperta: tipo === 'ESPECIALIDAD' ? personaExperta.trim() || null : null,
        estadoEntrega,
        fechaEntrega: estadoEntrega === 'PENDIENTE_ENTREGA' ? null : fechaEntrega || null,
        observaciones: observaciones.trim() || null,
      });
      queryClient.setQueryData<RespuestaInsigniasMiembro>(queryKey, (prev) =>
        prev ? { ...prev, insignias: [creada, ...prev.insignias] } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['progresion-ceremonias-pendientes'] });
      void queryClient.invalidateQueries({ queryKey: ['progresion-panel'] });
      setNombre('');
      setPersonaExperta('');
      setEstadoEntrega('ENTREGADA');
      setFechaEntrega('');
      setObservaciones('');
      setMostrandoForm(false);
      mostrarToast(
        estadoEntrega === 'PENDIENTE_ENTREGA'
          ? 'Insignia anotada como pendiente de entrega para ceremonia.'
          : 'Insignia o reconocimiento registrado.',
        'exito',
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo registrar la insignia.'), 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handleCambiarFase = async (ins: InsigniaMiembroEstado, nuevaFase: string) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoId(ins.id);
    try {
      const hoy = new Date().toISOString().slice(0, 10);
      const act = await actualizarInsigniaMiembro(usuarioId, ins.id, {
        fase: nuevaFase,
        ...(nuevaFase === 'COMPLETADA' && !ins.fechaEntrega ? { fechaEntrega: hoy } : {}),
      });
      queryClient.setQueryData<RespuestaInsigniasMiembro>(queryKey, (prev) =>
        prev
          ? { ...prev, insignias: prev.insignias.map((x) => (x.id === ins.id ? act : x)) }
          : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la fase.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleMarcarEntregada = async (ins: InsigniaMiembroEstado) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoId(ins.id);
    try {
      const hoy = new Date().toISOString().slice(0, 10);
      const act = await actualizarInsigniaMiembro(usuarioId, ins.id, {
        estadoEntrega: 'ENTREGADA',
        fechaEntrega: hoy,
      });
      queryClient.setQueryData<RespuestaInsigniasMiembro>(queryKey, (prev) =>
        prev
          ? { ...prev, insignias: prev.insignias.map((x) => (x.id === ins.id ? act : x)) }
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['progresion-ceremonias-pendientes'] });
      mostrarToast('Insignia marcada como entregada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo marcar como entregada.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleEliminar = async (ins: InsigniaMiembroEstado) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoId(ins.id);
    try {
      await eliminarInsigniaMiembro(usuarioId, ins.id);
      queryClient.setQueryData<RespuestaInsigniasMiembro>(queryKey, (prev) =>
        prev ? { ...prev, insignias: prev.insignias.filter((x) => x.id !== ins.id) } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['progresion-ceremonias-pendientes'] });
      void queryClient.invalidateQueries({ queryKey: ['progresion-panel'] });
      mostrarToast('Registro eliminado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar el registro.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando insignias y especialidades…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudieron cargar las insignias.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  const especialidadesDelArea =
    ESPECIALIDADES_OFICIALES_POR_AREA.find((a) => a.area === area)?.items ?? [];

  const esTipoPorRama = tipo === 'PROMESA' || tipo === 'ETAPA' || tipo === 'MAXIMA';
  const sugerenciasFiltradas: readonly InsigniaCatalogoItem[] =
    tipo === 'MUNDO_MEJOR'
      ? INSIGNIAS_MUNDO_MEJOR_CATALOGO
      : esTipoPorRama
        ? INSIGNIAS_OFICIALES_POR_RAMA[ramaSugerencias].items.filter((i) => i.tipo === tipo)
        : [];

  const infoSeleccionada = buscarInfoInsigniaOficial(nombre, tipo);
  const infoTipoActual = TIPOS_INSIGNIA_CATALOGO.find((t) => t.id === tipo);

  const entregadasEnRamaGuia = catalogoRamaGuia.items.filter((item) => {
    const reg = buscarRegistradaParaItem(item);
    return Boolean(reg && reg.estadoEntrega !== 'PENDIENTE_ENTREGA');
  }).length;

  return (
    <div className="space-y-4">
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Medal className="w-5 h-5 text-brand shrink-0" />
              <h3 className="text-base sm:text-lg font-extrabold text-ink">
                Insignias, Promesa, Especialidades y Marco Mundo Mejor
              </h3>
            </div>
            <p className="text-[13px] sm:text-sm text-ink-muted">
              Organizadas por rama para que cada etapa, promesa y reconocimiento tenga claro su
              significado y recorrido.
            </p>
          </div>

          {puedeEditar && (
            <Button
              type="button"
              variant="primary"
              onClick={() => setMostrandoForm(true)}
              className="self-start shrink-0 w-full sm:w-auto"
            >
              <Plus className="w-4.5 h-4.5" />
              Registrar insignia
            </Button>
          )}
        </div>

        {/* 1. Guía visual de Insignias separadas por Rama (con significado oficial de cada una) */}
        <div className="s-panel rounded-2xl p-3.5 sm:p-4 space-y-3 border border-rule">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[13px] sm:text-sm font-extrabold text-ink">
                  Insignias de la Rama {catalogoRamaGuia.nombre}
                </span>
                <span className="px-2 py-0.5 rounded-full text-xs font-extrabold s-badge-info s-tabular">
                  {entregadasEnRamaGuia}/{catalogoRamaGuia.items.length} entregadas
                </span>
              </div>
              <p className="text-xs text-ink-muted leading-snug">
                {catalogoRamaGuia.resumen}
              </p>
            </div>

            {/* Selector de rama para consultar también otras ramas sin mezclarlas */}
            <div
              className="flex overflow-x-auto no-scrollbar max-w-full w-fit rounded-[13px] border border-rule bg-paper-2 p-1 gap-1 self-start"
              role="tablist"
              aria-label="Seleccionar rama del catálogo de insignias"
            >
              {RAMAS_INSIGNIA_ORDEN.map((clave) => {
                const info = INSIGNIAS_OFICIALES_POR_RAMA[clave];
                const activa = ramaGuiaClave === clave;
                const esRamaMiembro = ramaActivaClave === clave;
                return (
                  <button
                    key={clave}
                    type="button"
                    role="tab"
                    aria-selected={activa}
                    onClick={() => setRamaGuiaClave(clave)}
                    className={`whitespace-nowrap shrink-0 min-h-[32px] [@media(pointer:coarse)]:min-h-[42px] px-3 py-1 rounded-[9px] text-xs transition-colors cursor-pointer ${
                      activa
                        ? 'bg-surface text-ink font-bold shadow-[var(--shadow-tab-active)]'
                        : 'text-ink-muted hover:text-ink font-semibold'
                    }`}
                  >
                    {clave === 'LOBATOS' ? 'Lobatos' : info.nombre}
                    {esRamaMiembro ? ' •' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {catalogoRamaGuia.items.map((item) => {
              const reg = buscarRegistradaParaItem(item);
              return (
                <div
                  key={item.nombre}
                  className={`rounded-xl p-3 border flex flex-col justify-between gap-2 transition-colors ${
                    reg ? 'bg-surface border-emerald-500/50' : 'bg-surface/65 border-rule'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color ?? catalogoRamaGuia.colorAcento }}
                        />
                        <span className="text-[13px] font-extrabold text-ink leading-tight">
                          {item.nombre}
                        </span>
                      </div>
                      {reg ? (
                        reg.estadoEntrega === 'PENDIENTE_ENTREGA' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-warn shrink-0">
                            <Clock className="w-3 h-3" />
                            Pendiente
                          </span>
                        ) : (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )
                      ) : puedeEditar && ramaGuiaClave === (ramaActivaClave ?? ramaGuiaClave) ? (
                        <button
                          type="button"
                          onClick={() => abrirConItemCatalogo(item, ramaGuiaClave)}
                          className="text-xs font-extrabold text-brand hover:underline shrink-0 cursor-pointer"
                        >
                          + Entregar
                        </button>
                      ) : null}
                    </div>

                    {item.subtitulo && (
                      <div className="text-xs font-bold uppercase tracking-wide text-ink-muted">
                        {item.subtitulo}
                      </div>
                    )}

                    <p className="text-xs text-ink-2 leading-snug">{item.descripcion}</p>
                  </div>

                  {reg?.estadoEntrega === 'PENDIENTE_ENTREGA' ? (
                    <div className="text-xs font-bold text-amber-700 dark:text-amber-400 pt-1 border-t border-rule">
                      Pendiente de entrega en ceremonia
                    </div>
                  ) : reg?.fechaEntrega ? (
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400 pt-1 border-t border-rule">
                      Entregada el {fmtFechaCorta(reg.fechaEntrega)}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Desplegable de iniciativas transversales (Marco Mundo Mejor y Especialidades) */}
          <div className="pt-2 border-t border-rule">
            <button
              type="button"
              onClick={() => setMostrandoMundoMejor((v) => !v)}
              aria-expanded={mostrandoMundoMejor}
              className="text-[13px] font-extrabold text-ink-2 hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-brand" />
              <span>Marco Mundo Mejor y Especialidades (transversales a todas las ramas)</span>
              {mostrandoMundoMejor ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </button>

            {mostrandoMundoMejor && (
              <div className="mt-3 space-y-3">
                <div className="rounded-xl bg-surface border border-rule p-3 space-y-1.5">
                  <div className="text-[13px] font-extrabold text-ink">
                    ¿Cómo funcionan las Especialidades? (65 oficiales en 4 áreas)
                  </div>
                  <p className="text-xs text-ink-2 leading-snug">
                    Son voluntarias e individuales: cada joven elige un tema que le apasiona y lo
                    transita con acompañamiento de una persona experta (educador, externo o
                    Caminante/Rover en tutoría) en 3 fases:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {FASES_ESPECIALIDAD_CATALOGO.slice(0, 3).map((f) => (
                      <div
                        key={f.id}
                        className="rounded-lg bg-paper-2 border border-rule px-2.5 py-1.5"
                      >
                        <div className="text-xs font-extrabold text-ink">{f.label}</div>
                        <p className="text-xs text-ink-muted leading-snug">{f.descripcion}</p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {INSIGNIAS_MUNDO_MEJOR_CATALOGO.map((item) => {
                    const reg = buscarRegistradaParaItem(item);
                    return (
                      <div
                        key={item.nombre}
                        className={`rounded-xl p-2.5 border space-y-1 ${
                          reg ? 'bg-surface border-emerald-500/50' : 'bg-surface/65 border-rule'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[13px] font-extrabold text-ink leading-tight">
                            {item.nombre}
                          </span>
                          {reg ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : puedeEditar ? (
                            <button
                              type="button"
                              onClick={() => abrirConItemCatalogo(item)}
                              className="text-xs font-extrabold text-brand hover:underline shrink-0 cursor-pointer"
                            >
                              + Registrar
                            </button>
                          ) : null}
                        </div>
                        {item.subtitulo && (
                          <div className="text-xs font-bold text-ink-muted">
                            {item.subtitulo}
                          </div>
                        )}
                        <p className="text-xs text-ink-2 leading-snug">{item.descripcion}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. Formulario de alta (solo educadores) */}
        <Drawer
          abierto={mostrandoForm && puedeEditar}
          onCerrar={() => setMostrandoForm(false)}
          bloqueado={guardando}
          mode="sheet"
          maxWidthClass="sm:max-w-2xl"
          titulo="Registrar entrega o seguimiento"
          footer={
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={guardando}
                onClick={() => setMostrandoForm(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="primary" form={formAltaId} loading={guardando} disabled={!nombre.trim()}>
                Guardar
              </Button>
            </div>
          }
        >
          <form id={formAltaId} onSubmit={(e) => void handleCrear(e)} className="space-y-4">

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Categoría</span>
                <select
                  value={tipo}
                  onChange={(e) => {
                    setTipo(e.target.value);
                    setNombre('');
                  }}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  {TIPOS_INSIGNIA_CATALOGO.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {infoTipoActual && (
                  <span className="block text-xs font-normal text-ink-muted">
                    {infoTipoActual.descripcion}
                  </span>
                )}
              </label>

              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Estado de entrega</span>
                <select
                  value={estadoEntrega}
                  onChange={(e) => {
                    const nuevo = e.target.value as EstadoEntregaInsignia;
                    setEstadoEntrega(nuevo);
                    if (nuevo === 'PENDIENTE_ENTREGA') setFechaEntrega('');
                  }}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="ENTREGADA">Entregada</option>
                  <option value="PENDIENTE_ENTREGA">Pendiente de entrega (ceremonia)</option>
                </select>
              </label>

              {estadoEntrega === 'ENTREGADA' && (
                <label className="space-y-1 text-[13px] font-bold text-ink-2 sm:col-span-2">
                  <span>Fecha de entrega (opcional)</span>
                  <input
                    type="date"
                    value={fechaEntrega}
                    onChange={(e) => setFechaEntrega(e.target.value)}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  />
                </label>
              )}
            </div>

            {tipo === 'ESPECIALIDAD' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Área de desarrollo</span>
                  <select
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    {ESPECIALIDADES_OFICIALES_POR_AREA.map((a) => (
                      <option key={a.area} value={a.area}>
                        {a.area}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Fase actual</span>
                  <select
                    value={fase}
                    onChange={(e) => setFase(e.target.value)}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    {FASES_ESPECIALIDAD_CATALOGO.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Persona experta / tutor (opc.)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={personaExperta}
                    onChange={(e) => setPersonaExperta(e.target.value)}
                    placeholder="Educador, experto o Rover tutor"
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  />
                </label>
              </div>
            )}

            {/* Selector de rama solo cuando el miembro no tiene rama detectada */}
            {esTipoPorRama && !ramaActivaClave && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-ink-muted">
                  Rama del catálogo:
                </span>
                {RAMAS_INSIGNIA_ORDEN.map((clave) => {
                  const activa = ramaSugerencias === clave;
                  return (
                    <button
                      key={clave}
                      type="button"
                      onClick={() => setRamaSugerencias(clave)}
                      className={`px-2 py-0.5 rounded-lg text-xs font-bold border cursor-pointer ${
                        activa
                          ? 'bg-brand text-brand-contrast border-brand'
                          : 'bg-surface text-ink-2 border-rule hover:bg-paper-3'
                      }`}
                    >
                      {clave === 'LOBATOS' ? 'Lobatos' : INSIGNIAS_OFICIALES_POR_RAMA[clave].nombre}
                    </button>
                  );
                })}
              </div>
            )}

            <label className="block space-y-1 text-[13px] font-bold text-ink-2">
              <span>Nombre de la insignia o especialidad</span>
              <input
                type="text"
                required
                maxLength={160}
                list="insignias-sugerencias-datalist"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder={
                  tipo === 'ESPECIALIDAD'
                    ? 'Elegí de la lista oficial o escribí una nueva…'
                    : 'Elegí una insignia sugerida o escribí el nombre…'
                }
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
              <datalist id="insignias-sugerencias-datalist">
                {(tipo === 'ESPECIALIDAD'
                  ? especialidadesDelArea
                  : sugerenciasFiltradas.map((s) => s.nombre)
                ).map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </label>

            {/* Chips rápidos solo de la rama seleccionada (o del área si es especialidad) */}
            {(tipo === 'ESPECIALIDAD'
              ? especialidadesDelArea.slice(0, 8)
              : sugerenciasFiltradas.map((s) => s.nombre)
            ).length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-xs font-bold text-ink-muted mr-1">
                  {esTipoPorRama
                    ? `${INSIGNIAS_OFICIALES_POR_RAMA[ramaSugerencias].nombre}:`
                    : 'Sugeridas:'}
                </span>
                {(tipo === 'ESPECIALIDAD'
                  ? especialidadesDelArea.slice(0, 8)
                  : sugerenciasFiltradas.map((s) => s.nombre)
                ).map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setNombre(sug)}
                    className={`px-2 py-0.5 rounded-lg text-xs font-bold border cursor-pointer ${
                      nombre === sug
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-surface border-rule text-ink-2 hover:bg-paper-3'
                    }`}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}

            {/* Explicación automática de la insignia elegida */}
            {infoSeleccionada && (
              <div className="rounded-xl bg-surface border border-rule px-3 py-2 flex items-start gap-2 text-[13px] text-ink-2">
                <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                <div>
                  <span className="font-extrabold text-ink">{infoSeleccionada.nombre}: </span>
                  {infoSeleccionada.descripcion}
                </div>
              </div>
            )}

            <label className="block space-y-1 text-[13px] font-bold text-ink-2">
              <span>Observaciones (opcional)</span>
              <input
                type="text"
                maxLength={500}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej.: Entregada en campamento de verano / ceremonia de fogón"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>

          </form>
        </Drawer>

        {/* 3. Filtros por categoría sobre el historial registrado */}
        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-rule">
          <button
            type="button"
            onClick={() => setFiltroTipo('TODAS')}
            className={`px-3 py-1.5 rounded-xl text-[13px] font-bold border transition-colors cursor-pointer ${
              filtroTipo === 'TODAS'
                ? 'bg-ink text-surface border-ink'
                : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
            }`}
          >
            Todas ({insignias.length})
          </button>
          {TIPOS_INSIGNIA_CATALOGO.map((t) => {
            const cant = insignias.filter((i) => i.tipo === t.id).length;
            const activa = filtroTipo === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFiltroTipo(activa ? 'TODAS' : t.id)}
                className={`px-3 py-1.5 rounded-xl text-[13px] font-bold border transition-colors cursor-pointer ${
                  activa
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                {t.label} ({cant})
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Historial registrado agrupado claramente por Rama */}
      {gruposPorRama.length === 0 ? (
        <div className="s-panel rounded-2xl p-7 text-center space-y-1.5">
          <Sparkles className="w-7 h-7 text-ink-muted mx-auto opacity-60" />
          <p className="text-sm font-bold text-ink">
            Todavía no hay insignias registradas en esta categoría
          </p>
          <p className="text-[13px] text-ink-muted">
            {puedeEditar
              ? 'Usá "+ Entregar" en la guía de la rama o "Registrar insignia" para anotar entregas y especialidades.'
              : 'Cuando el equipo de educadores registre entregas o especialidades, aparecerán aquí separadas por rama.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {gruposPorRama.map((grupo) => (
            <section key={grupo.key} className="space-y-2.5">
              <div className="flex items-center gap-2 px-1">
                <h4 className="text-[13px] sm:text-sm font-extrabold uppercase tracking-wider text-ink-2">
                  {grupo.titulo}
                </h4>
                {grupo.esActual && (
                  <span className="px-2 py-0.5 rounded-full text-xs font-bold s-badge-brand">
                    Rama actual
                  </span>
                )}
                <span className="text-[13px] font-bold text-ink-muted s-tabular">
                  ({grupo.items.length})
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {grupo.items.map((ins) => {
                  const cargando = procesandoId === ins.id;
                  const infoOficial = buscarInfoInsigniaOficial(ins.nombre, ins.tipo);
                  return (
                    <article
                      key={ins.id}
                      className="s-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-extrabold s-badge-brand">
                              {ins.tipo === 'MUNDO_MEJOR' ? (
                                <Globe className="w-3.5 h-3.5" />
                              ) : (
                                <Award className="w-3.5 h-3.5" />
                              )}
                              {etiquetaTipoInsignia(ins.tipo)}
                            </span>
                            {ins.area && (
                              <span className="px-2 py-0.5 rounded-full text-xs font-bold s-badge-info">
                                {ins.area}
                              </span>
                            )}
                            {ins.estadoEntrega === 'PENDIENTE_ENTREGA' && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-extrabold s-badge-warn">
                                <Clock className="w-3.5 h-3.5" />
                                Pendiente de entrega
                              </span>
                            )}
                          </div>

                          {puedeEditar && (
                            <button
                              type="button"
                              disabled={cargando}
                              onClick={() => void handleEliminar(ins)}
                              aria-label="Eliminar insignia"
                              className="p-1 rounded-lg text-ink-muted hover:text-rose-600 hover:bg-paper-2 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <h4 className="text-sm sm:text-[15px] font-extrabold text-ink">
                          {ins.nombre}
                        </h4>

                        {infoOficial && (
                          <p className="text-[13px] text-ink-muted leading-snug">
                            {infoOficial.descripcion}
                          </p>
                        )}

                        <div className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                          {ins.fechaEntrega && (
                            <span className="font-semibold text-ink-2">
                              Entregada el {fmtFechaCorta(ins.fechaEntrega)}
                            </span>
                          )}
                          {ins.personaExperta && <span>· Experto/a: {ins.personaExperta}</span>}
                          {ins.registradoPor && (
                            <span>
                              · Reg. por {ins.registradoPor.nombre} {ins.registradoPor.apellido}
                            </span>
                          )}
                        </div>

                        {ins.observaciones && (
                          <p className="text-[13px] text-ink-2 bg-paper-2 rounded-xl px-2.5 py-1.5 border border-rule">
                            {ins.observaciones}
                          </p>
                        )}
                      </div>

                      {ins.estadoEntrega === 'PENDIENTE_ENTREGA' && puedeEditar && (
                        <div className="pt-2 border-t border-rule">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            loading={cargando}
                            disabled={!isOnline}
                            onClick={() => void handleMarcarEntregada(ins)}
                          >
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Marcar entregada
                          </Button>
                        </div>
                      )}

                      {ins.tipo === 'ESPECIALIDAD' && (
                        <div className="pt-2 border-t border-rule flex items-center gap-1 flex-wrap">
                          {FASES_ESPECIALIDAD_CATALOGO.map((f) => {
                            const activa = ins.fase === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                disabled={!puedeEditar || cargando}
                                onClick={() => void handleCambiarFase(ins, f.id)}
                                title={f.descripcion}
                                className={`px-3 py-2 rounded-lg text-sm font-bold border transition-colors ${
                                  activa
                                    ? f.id === 'COMPLETADA'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-brand text-brand-contrast border-brand'
                                    : 'bg-paper-2 text-ink-muted border-rule hover:text-ink'
                                } ${puedeEditar ? 'cursor-pointer' : 'cursor-default'}`}
                              >
                                {f.label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
