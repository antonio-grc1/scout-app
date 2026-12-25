import React, { useEffect, useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, Loader2, Search, Square, Users } from 'lucide-react';
import {
  ESPECIALIDADES_OFICIALES_POR_AREA,
  FASES_ESPECIALIDAD_CATALOGO,
  INSIGNIAS_MUNDO_MEJOR_CATALOGO,
  INSIGNIAS_OFICIALES_POR_RAMA,
  TIPOS_INSIGNIA_CATALOGO,
  detectarRamaInsignia,
  type InsigniaCatalogoItem,
} from '../../data/insigniasCatalogo';
import { normalizarTextoBusqueda, traducirErrorAmigable } from '../../lib/formatters';
import {
  actualizarHitoLote,
  crearInsigniasLote,
  invalidarProgresionQueries,
  listarCatalogoProgresion,
  type EstadoEntregaInsignia,
  type EstadoHitoProgreso,
  type MiembroPanelProgresion,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { Button, Drawer } from '../ui';

export interface ModalAccionesMasivasProgresionProps {
  abierto: boolean;
  modo: 'insignia' | 'hito';
  miembros: MiembroPanelProgresion[];
  onCerrar: () => void;
}

export const ModalAccionesMasivasProgresion: React.FC<ModalAccionesMasivasProgresionProps> = ({
  abierto,
  modo,
  miembros,
  onCerrar,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const formId = useId();

  const [busqueda, setBusqueda] = useState('');
  const [seleccionados, setSeleccionados] = useState<number[]>([]);
  const [guardando, setGuardando] = useState(false);

  // Filtro por unidad si hay varias
  const unidadesDisponibles = useMemo(() => {
    const map = new Map<number, { id: number; nombre: string; ramaId: number; ramaNombre: string }>();
    for (const m of miembros) {
      if (!map.has(m.unidadId)) {
        map.set(m.unidadId, {
          id: m.unidadId,
          nombre: m.unidadNombre,
          ramaId: m.ramaId,
          ramaNombre: m.ramaNombre,
        });
      }
    }
    return [...map.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [miembros]);

  const [unidadFiltro, setUnidadFiltro] = useState<'ALL' | number>('ALL');

  // Campos modo insignia
  const [tipo, setTipo] = useState('ETAPA');
  const [nombre, setNombre] = useState('');
  const [area, setArea] = useState('Ambiente');
  const [fase, setFase] = useState('EXPLORACION');
  const [personaExperta, setPersonaExperta] = useState('');
  const [estadoEntrega, setEstadoEntrega] = useState<EstadoEntregaInsignia>('PENDIENTE_ENTREGA');
  const [fechaEntrega, setFechaEntrega] = useState(() => new Date().toISOString().slice(0, 10));
  const [observaciones, setObservaciones] = useState('');

  // Campos modo hito
  const [ramaIdSeleccionada, setRamaIdSeleccionada] = useState<number | null>(null);
  const [etapaIdSeleccionada, setEtapaIdSeleccionada] = useState<number | null>(null);
  const [hitoIdSeleccionado, setHitoIdSeleccionado] = useState<number | null>(null);
  const [estadoHito, setEstadoHito] = useState<EstadoHitoProgreso>('LOGRADO');
  const [fechaLogro, setFechaLogro] = useState(() => new Date().toISOString().slice(0, 10));

  const { data: catalogoRamas = [], isLoading: cargandoCatalogo } = useQuery({
    queryKey: ['progresion-catalogo', 'masivo'],
    queryFn: () => listarCatalogoProgresion(),
    enabled: abierto && modo === 'hito',
    staleTime: 2 * 60 * 1000,
  });

  const ramasEditables = useMemo(
    () => catalogoRamas.filter((r) => r.activa && r.puedeEditar),
    [catalogoRamas],
  );

  // Reiniciar al abrir
  useEffect(() => {
    if (!abierto) return;
    setBusqueda('');
    setSeleccionados([]);
    setUnidadFiltro(unidadesDisponibles.length === 1 ? unidadesDisponibles[0].id : 'ALL');
    setObservaciones('');
    setNombre('');
    setTipo('ETAPA');
    setEstadoEntrega('PENDIENTE_ENTREGA');
    setFechaEntrega(new Date().toISOString().slice(0, 10));
    setFechaLogro(new Date().toISOString().slice(0, 10));
    setEstadoHito('LOGRADO');
    setEtapaIdSeleccionada(null);
    setHitoIdSeleccionado(null);
    if (unidadesDisponibles.length === 1) {
      setRamaIdSeleccionada(unidadesDisponibles[0].ramaId);
    } else {
      setRamaIdSeleccionada(null);
    }
  }, [abierto, modo, unidadesDisponibles]);

  useEffect(() => {
    if (modo !== 'hito' || !abierto || ramasEditables.length === 0) return;
    if (ramaIdSeleccionada && ramasEditables.some((r) => r.id === ramaIdSeleccionada)) return;
    setRamaIdSeleccionada(ramasEditables[0].id);
  }, [modo, abierto, ramasEditables, ramaIdSeleccionada]);

  const ramaCatalogoActiva = useMemo(
    () => ramasEditables.find((r) => r.id === ramaIdSeleccionada) ?? null,
    [ramasEditables, ramaIdSeleccionada],
  );

  const etapasActivas = useMemo(
    () => (ramaCatalogoActiva?.etapasProgresion ?? []).filter((e) => e.activa),
    [ramaCatalogoActiva],
  );

  useEffect(() => {
    if (!etapasActivas.length) {
      setEtapaIdSeleccionada(null);
      return;
    }
    if (etapaIdSeleccionada && etapasActivas.some((e) => e.id === etapaIdSeleccionada)) return;
    setEtapaIdSeleccionada(etapasActivas[0].id);
  }, [etapasActivas, etapaIdSeleccionada]);

  const hitosActivos = useMemo(() => {
    const etapa = etapasActivas.find((e) => e.id === etapaIdSeleccionada);
    return (etapa?.hitos ?? []).filter((h) => h.activo);
  }, [etapasActivas, etapaIdSeleccionada]);

  useEffect(() => {
    if (!hitosActivos.length) {
      setHitoIdSeleccionado(null);
      return;
    }
    if (hitoIdSeleccionado && hitosActivos.some((h) => h.id === hitoIdSeleccionado)) return;
    setHitoIdSeleccionado(hitosActivos[0].id);
  }, [hitosActivos, hitoIdSeleccionado]);

  const miembrosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return miembros.filter((m) => {
      if (modo === 'hito' && ramaIdSeleccionada && m.ramaId !== ramaIdSeleccionada) return false;
      if (unidadFiltro !== 'ALL' && m.unidadId !== unidadFiltro) return false;
      if (!q) return true;
      return normalizarTextoBusqueda(`${m.apellido} ${m.nombre} ${m.dni} ${m.unidadNombre}`).includes(q);
    });
  }, [miembros, modo, ramaIdSeleccionada, unidadFiltro, busqueda]);

  const seleccionadosSet = useMemo(() => new Set(seleccionados), [seleccionados]);
  const todosFiltradosMarcados =
    miembrosFiltrados.length > 0 && miembrosFiltrados.every((m) => seleccionadosSet.has(m.usuarioId));

  const toggleMiembro = (usuarioId: number) => {
    setSeleccionados((prev) =>
      prev.includes(usuarioId) ? prev.filter((id) => id !== usuarioId) : [...prev, usuarioId],
    );
  };

  const toggleTodosFiltrados = () => {
    const idsFiltrados = miembrosFiltrados.map((m) => m.usuarioId);
    if (todosFiltradosMarcados) {
      const drop = new Set(idsFiltrados);
      setSeleccionados((prev) => prev.filter((id) => !drop.has(id)));
    } else {
      setSeleccionados((prev) => [...new Set([...prev, ...idsFiltrados])]);
    }
  };

  const ramaInsigniaDetectada = useMemo(() => {
    const referencia =
      miembrosFiltrados.find((m) => seleccionadosSet.has(m.usuarioId)) ?? miembrosFiltrados[0];
    return detectarRamaInsignia(referencia?.ramaNombre);
  }, [miembrosFiltrados, seleccionadosSet]);

  const sugerenciasInsignias: readonly InsigniaCatalogoItem[] = useMemo(() => {
    if (tipo === 'MUNDO_MEJOR') return INSIGNIAS_MUNDO_MEJOR_CATALOGO;
    if (tipo === 'PROMESA' || tipo === 'ETAPA' || tipo === 'MAXIMA') {
      const clave = ramaInsigniaDetectada ?? 'SCOUT';
      return INSIGNIAS_OFICIALES_POR_RAMA[clave].items.filter((i) => i.tipo === tipo);
    }
    return [];
  }, [tipo, ramaInsigniaDetectada]);

  const especialidadesDelArea =
    ESPECIALIDADES_OFICIALES_POR_AREA.find((a) => a.area === area)?.items ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (seleccionados.length === 0) {
      mostrarToast('Seleccioná al menos un protagonista.', 'advertencia');
      return;
    }
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para guardar los cambios.', 'advertencia');
      return;
    }

    setGuardando(true);
    try {
      if (modo === 'insignia') {
        if (!nombre.trim()) {
          mostrarToast('Ingresá el nombre de la insignia.', 'advertencia');
          return;
        }
        const res = await crearInsigniasLote({
          usuariosIds: seleccionados,
          ramaId:
            typeof unidadFiltro === 'number'
              ? (unidadesDisponibles.find((u) => u.id === unidadFiltro)?.ramaId ?? null)
              : null,
          tipo,
          nombre: nombre.trim(),
          area: tipo === 'ESPECIALIDAD' ? area : null,
          fase: tipo === 'ESPECIALIDAD' ? fase : null,
          personaExperta: tipo === 'ESPECIALIDAD' ? personaExperta.trim() || null : null,
          estadoEntrega,
          fechaEntrega: estadoEntrega === 'PENDIENTE_ENTREGA' ? null : fechaEntrega || null,
          observaciones: observaciones.trim() || null,
        });
        invalidarProgresionQueries(queryClient);
        const detalleOmitidas =
          res.omitidasDuplicadas > 0
            ? ` (${res.omitidasDuplicadas} ya la tenían pendiente)`
            : '';
        mostrarToast(
          `Se registraron ${res.creadas} insignia${res.creadas === 1 ? '' : 's'}${detalleOmitidas}.`,
          'exito',
        );
      } else {
        if (!hitoIdSeleccionado) {
          mostrarToast('Elegí un hito del catálogo.', 'advertencia');
          return;
        }
        const res = await actualizarHitoLote({
          usuariosIds: seleccionados,
          hitoId: hitoIdSeleccionado,
          estado: estadoHito,
          fechaLogro: estadoHito === 'LOGRADO' ? fechaLogro || null : null,
          observaciones: observaciones.trim() || null,
        });
        invalidarProgresionQueries(queryClient);
        mostrarToast(
          `Hito actualizado en ${res.actualizados} protagonista${res.actualizados === 1 ? '' : 's'}.`,
          'exito',
        );
      }
      onCerrar();
    } catch (err) {
      mostrarToast(
        traducirErrorAmigable(
          err,
          modo === 'insignia'
            ? 'No se pudieron asignar las insignias.'
            : 'No se pudo actualizar el hito en masa.',
        ),
        'error',
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      bloqueado={guardando}
      mode="sheet"
      maxWidthClass="sm:max-w-3xl"
      titulo={
        modo === 'insignia' ? 'Asignar insignia en masa' : 'Validar hito en masa'
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-ink-muted inline-flex items-center gap-1.5">
            <Users className="w-4 h-4" />
            {seleccionados.length} protagonista{seleccionados.length === 1 ? '' : 's'} seleccionado
            {seleccionados.length === 1 ? '' : 's'}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" disabled={guardando} onClick={onCerrar}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              form={formId}
              loading={guardando}
              disabled={
                seleccionados.length === 0 ||
                (modo === 'insignia' ? !nombre.trim() : !hitoIdSeleccionado)
              }
            >
              {modo === 'insignia' ? 'Asignar insignias' : 'Guardar avances'}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {modo === 'insignia' ? (
          <div className="space-y-3 rounded-2xl bg-paper-2 border border-rule p-3.5">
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
              </label>

              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Estado de entrega</span>
                <select
                  value={estadoEntrega}
                  onChange={(e) => setEstadoEntrega(e.target.value as EstadoEntregaInsignia)}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="PENDIENTE_ENTREGA">Pendiente de entrega (para ceremonia)</option>
                  <option value="ENTREGADA">Ya entregada</option>
                </select>
              </label>
            </div>

            {estadoEntrega === 'ENTREGADA' && (
              <label className="block space-y-1 text-[13px] font-bold text-ink-2 sm:w-1/2">
                <span>Fecha de entrega</span>
                <input
                  type="date"
                  value={fechaEntrega}
                  onChange={(e) => setFechaEntrega(e.target.value)}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </label>
            )}

            {tipo === 'ESPECIALIDAD' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Área</span>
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
                  <span>Fase</span>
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
                  <span>Experto/a (opc.)</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={personaExperta}
                    onChange={(e) => setPersonaExperta(e.target.value)}
                    placeholder="Nombre"
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  />
                </label>
              </div>
            )}

            <label className="block space-y-1 text-[13px] font-bold text-ink-2">
              <span>Nombre de la insignia</span>
              <input
                type="text"
                required
                maxLength={160}
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Ej.: Promesa Scout, Etapa Aventura…"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>

            {(tipo === 'ESPECIALIDAD'
              ? especialidadesDelArea.slice(0, 8)
              : sugerenciasInsignias.map((s) => s.nombre)
            ).length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-xs font-bold text-ink-muted mr-1">Sugeridas:</span>
                {(tipo === 'ESPECIALIDAD'
                  ? especialidadesDelArea.slice(0, 8)
                  : sugerenciasInsignias.map((s) => s.nombre)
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

            <label className="block space-y-1 text-[13px] font-bold text-ink-2">
              <span>Observaciones (opcional)</span>
              <input
                type="text"
                maxLength={500}
                value={observaciones}
                onChange={(e) => setObservaciones(e.target.value)}
                placeholder="Ej.: Ceremonia de inicio de año"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
              />
            </label>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl bg-paper-2 border border-rule p-3.5">
            {cargandoCatalogo ? (
              <div className="flex items-center gap-2 text-sm text-ink-muted py-4 justify-center">
                <Loader2 className="w-4 h-4 animate-spin text-brand" />
                Cargando catálogo de hitos…
              </div>
            ) : ramasEditables.length === 0 ? (
              <p className="text-sm text-ink-muted py-2">
                No hay ramas con etapas e hitos activos disponibles para editar.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-[13px] font-bold text-ink-2">
                    <span>Rama</span>
                    <select
                      value={ramaIdSeleccionada ?? ''}
                      onChange={(e) => {
                        setRamaIdSeleccionada(Number(e.target.value));
                        setSeleccionados([]);
                      }}
                      className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                    >
                      {ramasEditables.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nombre}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 text-[13px] font-bold text-ink-2">
                    <span>Etapa</span>
                    <select
                      value={etapaIdSeleccionada ?? ''}
                      onChange={(e) => setEtapaIdSeleccionada(Number(e.target.value))}
                      className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                    >
                      {etapasActivas.length === 0 && <option value="">Sin etapas activas</option>}
                      {etapasActivas.map((et) => (
                        <option key={et.id} value={et.id}>
                          {et.nombre}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="block space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Hito a actualizar</span>
                  <select
                    value={hitoIdSeleccionado ?? ''}
                    onChange={(e) => setHitoIdSeleccionado(Number(e.target.value))}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    {hitosActivos.length === 0 && <option value="">Sin hitos activos</option>}
                    {hitosActivos.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.titulo}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-[13px] font-bold text-ink-2">
                    <span>Nuevo estado</span>
                    <select
                      value={estadoHito}
                      onChange={(e) => setEstadoHito(e.target.value as EstadoHitoProgreso)}
                      className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                    >
                      <option value="LOGRADO">Logrado</option>
                      <option value="EN_PROGRESO">En progreso</option>
                      <option value="PENDIENTE">Pendiente (quitar registro)</option>
                    </select>
                  </label>

                  {estadoHito === 'LOGRADO' && (
                    <label className="space-y-1 text-[13px] font-bold text-ink-2">
                      <span>Fecha de logro</span>
                      <input
                        type="date"
                        value={fechaLogro}
                        onChange={(e) => setFechaLogro(e.target.value)}
                        className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                      />
                    </label>
                  )}
                </div>

                {estadoHito !== 'PENDIENTE' && (
                  <label className="block space-y-1 text-[13px] font-bold text-ink-2">
                    <span>Observaciones (opcional)</span>
                    <input
                      type="text"
                      maxLength={500}
                      value={observaciones}
                      onChange={(e) => setObservaciones(e.target.value)}
                      placeholder="Ej.: Trabajado en la reunión de sábado"
                      className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                    />
                  </label>
                )}
              </>
            )}
          </div>
        )}

        {/* Selector de protagonistas */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Filtrar protagonistas…"
                className="s-input w-full pl-9 pr-3 py-2 rounded-xl text-sm"
              />
            </div>

            <div className="flex items-center gap-2">
              {unidadesDisponibles.length > 1 && modo === 'insignia' && (
                <select
                  value={unidadFiltro}
                  onChange={(e) =>
                    setUnidadFiltro(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                  }
                  className="s-input px-3 py-2 rounded-xl text-sm"
                >
                  <option value="ALL">Todas las secciones</option>
                  {unidadesDisponibles.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.nombre}
                    </option>
                  ))}
                </select>
              )}

              <Button type="button" variant="secondary" size="sm" onClick={toggleTodosFiltrados}>
                {todosFiltradosMarcados ? (
                  <CheckSquare className="w-4 h-4 text-brand" />
                ) : (
                  <Square className="w-4 h-4" />
                )}
                {todosFiltradosMarcados ? 'Ninguno' : 'Todos'}
              </Button>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-2xl border border-rule divide-y divide-rule bg-surface">
            {miembrosFiltrados.length === 0 ? (
              <p className="text-sm text-ink-muted text-center py-6">
                No hay protagonistas para mostrar con este filtro.
              </p>
            ) : (
              miembrosFiltrados.map((m) => {
                const marcado = seleccionadosSet.has(m.usuarioId);
                return (
                  <button
                    key={m.usuarioId}
                    type="button"
                    onClick={() => toggleMiembro(m.usuarioId)}
                    className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      marcado ? 'bg-brand/10' : 'hover:bg-paper-2'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {marcado ? (
                        <CheckSquare className="w-4.5 h-4.5 text-brand shrink-0" />
                      ) : (
                        <Square className="w-4.5 h-4.5 text-ink-muted shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-ink truncate">
                          {m.apellido}, {m.nombre}
                        </div>
                        <div className="text-xs text-ink-muted truncate">
                          {m.unidadNombre} · DNI {m.dni}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-ink-2 shrink-0">{m.ramaNombre}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </form>
    </Drawer>
  );
};
