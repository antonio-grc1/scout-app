import React, { useId, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Compass,
  Flag,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { CAMPOS_ACCION_CAMINANTES } from '../../data/fichasCaminantes';
import { CAMPOS_ACCION_ROVERS, ETAPAS_PROYECTO_CATALOGO } from '../../data/competenciasRovers';
import {
  actualizarExperienciaRama,
  crearExperienciaRama,
  eliminarExperienciaRama,
  listarExperienciasRama,
  type ExperienciaRamaEstado,
  type RamaExperienciaCodigo,
  type RespuestaExperienciasRama,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button, Drawer } from '../ui';

export interface VistaExperienciasRamaProps {
  usuarioId: number;
  ramaCodigo: RamaExperienciaCodigo;
  esHistorico?: boolean;
}

const TIPOS_POR_RAMA: Record<RamaExperienciaCodigo, ReadonlyArray<{ id: string; label: string }>> = {
  CAMINANTES: [
    { id: 'PROYECTO', label: 'Proyecto Caminante' },
    { id: 'RALLY_AVENTURA', label: 'Rally de Aventura' },
    { id: 'RALLY_DESCUBIERTA', label: 'Rally de Descubierta' },
    { id: 'RAID_DESCUBRIMIENTO', label: 'Raid de Descubrimiento' },
    { id: 'RAID_DESAFIO', label: 'Raid de Desafío' },
    { id: 'RAID_COMPROMISO', label: 'Raid de Compromiso' },
    { id: 'TUTORIA', label: 'Tutoría' },
  ],
  ROVERS: [
    { id: 'PROYECTO', label: 'Proyecto Rover' },
    { id: 'DESCUBIERTA', label: 'Descubierta' },
    { id: 'TUTORIA', label: 'Tutoría' },
  ],
};

function etiquetaTipo(tipo: string): string {
  for (const lista of Object.values(TIPOS_POR_RAMA)) {
    const found = lista.find((t) => t.id === tipo);
    if (found) return found.label;
  }
  return tipo;
}

function fmtFechaCorta(fechaIso: string | null): string | null {
  if (!fechaIso) return null;
  const p = fechaIso.slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : fechaIso;
}

export const VistaExperienciasRama: React.FC<VistaExperienciasRamaProps> = ({
  usuarioId,
  ramaCodigo,
  esHistorico = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const campos = ramaCodigo === 'CAMINANTES' ? CAMPOS_ACCION_CAMINANTES : CAMPOS_ACCION_ROVERS;
  const tipos = TIPOS_POR_RAMA[ramaCodigo];
  const queryKey = ['progresion-experiencias', usuarioId, ramaCodigo] as const;

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey,
    queryFn: () => listarExperienciasRama(usuarioId, ramaCodigo),
    staleTime: 60 * 1000,
    enabled: Number.isFinite(usuarioId) && usuarioId > 0,
  });

  const puedeEditar = Boolean(data?.puedeEditar && !esHistorico);
  const puedeValidar = Boolean(data?.puedeValidar && !esHistorico);
  const experiencias = data?.experiencias ?? [];

  const [mostrandoForm, setMostrandoForm] = useState(false);
  const [tipo, setTipo] = useState('PROYECTO');
  const [campoAccion, setCampoAccion] = useState<string>(campos[0].id);
  const [titulo, setTitulo] = useState('');
  const [rol, setRol] = useState<'PARTICIPANTE' | 'LIDER'>('PARTICIPANTE');
  const [etapaProyecto, setEtapaProyecto] = useState('REALIZAR');
  const [fechaInicio, setFechaInicio] = useState('');
  const [fechaFin, setFechaFin] = useState('');
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const formAltaId = useId();
  const [procesandoId, setProcesandoId] = useState<number | null>(null);

  const camposCubiertos = useMemo(() => {
    const set = new Set<string>();
    for (const e of experiencias) {
      if (e.tipo === 'PROYECTO' && e.campoAccion) set.add(e.campoAccion);
    }
    return set;
  }, [experiencias]);

  const resumen = useMemo(() => {
    const proyectos = experiencias.filter((e) => e.tipo === 'PROYECTO').length;
    const liderazgos = experiencias.filter((e) => e.rol === 'LIDER').length;
    const tutorias = experiencias.filter((e) => e.tipo === 'TUTORIA').length;
    const raidsORallys = experiencias.filter(
      (e) =>
        e.tipo === 'DESCUBIERTA' ||
        e.tipo.startsWith('RALLY_') ||
        e.tipo.startsWith('RAID_'),
    ).length;
    return { proyectos, liderazgos, tutorias, raidsORallys };
  }, [experiencias]);

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!puedeEditar || !titulo.trim()) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para registrar la experiencia.', 'advertencia');
      return;
    }

    setGuardando(true);
    try {
      const creada = await crearExperienciaRama(usuarioId, {
        ramaCodigo,
        tipo,
        campoAccion: tipo === 'PROYECTO' ? campoAccion : null,
        titulo: titulo.trim(),
        rol,
        etapaProyecto: tipo === 'PROYECTO' ? etapaProyecto : null,
        fechaInicio: fechaInicio || null,
        fechaFin: fechaFin || null,
        notas: notas.trim() || null,
      });
      queryClient.setQueryData<RespuestaExperienciasRama>(queryKey, (prev) =>
        prev ? { ...prev, experiencias: [creada, ...prev.experiencias] } : prev,
      );
      setTitulo('');
      setFechaInicio('');
      setFechaFin('');
      setNotas('');
      setMostrandoForm(false);
      mostrarToast('Experiencia registrada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo registrar la experiencia.'), 'error');
    } finally {
      setGuardando(false);
    }
  };

  const handleCambiarEtapaProyecto = async (exp: ExperienciaRamaEstado, nuevaEtapa: string) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoId(exp.id);
    try {
      const act = await actualizarExperienciaRama(usuarioId, exp.id, {
        etapaProyecto: nuevaEtapa,
      });
      queryClient.setQueryData<RespuestaExperienciasRama>(queryKey, (prev) =>
        prev
          ? { ...prev, experiencias: prev.experiencias.map((x) => (x.id === exp.id ? act : x)) }
          : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la fase.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleToggleValidacion = async (exp: ExperienciaRamaEstado) => {
    if (!puedeValidar || !isOnline) return;
    setProcesandoId(exp.id);
    try {
      const act = await actualizarExperienciaRama(usuarioId, exp.id, {
        validado: !exp.validadoPor,
      });
      queryClient.setQueryData<RespuestaExperienciasRama>(queryKey, (prev) =>
        prev
          ? { ...prev, experiencias: prev.experiencias.map((x) => (x.id === exp.id ? act : x)) }
          : prev,
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo validar.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  const handleEliminar = async (exp: ExperienciaRamaEstado) => {
    if (!puedeEditar || !isOnline) return;
    setProcesandoId(exp.id);
    try {
      await eliminarExperienciaRama(usuarioId, exp.id);
      queryClient.setQueryData<RespuestaExperienciasRama>(queryKey, (prev) =>
        prev
          ? { ...prev, experiencias: prev.experiencias.filter((x) => x.id !== exp.id) }
          : prev,
      );
      mostrarToast('Experiencia eliminada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar.'), 'error');
    } finally {
      setProcesandoId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando proyectos y experiencias…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudieron cargar las experiencias.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  const metaCamposAlcanzada = camposCubiertos.size >= 4;

  return (
    <div className="space-y-4">
      {/* Tablero de los 5 Campos de Acción Prioritarios */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Flag className="w-5 h-5 text-brand shrink-0" />
              <h3 className="text-base sm:text-lg font-extrabold text-ink">
                {ramaCodigo === 'CAMINANTES'
                  ? 'Proyectos Caminantes, Rallys, Raids y Tutorías'
                  : 'Proyectos Rovers, Descubiertas y Tutorías'}
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[13px] font-extrabold s-tabular ${
                  metaCamposAlcanzada ? 's-badge-ok' : 's-badge-info'
                }`}
              >
                {camposCubiertos.size}/5 campos · meta ≥ 4
              </span>
            </div>
            <p className="text-[13px] sm:text-sm text-ink-muted">
              {ramaCodigo === 'CAMINANTES'
                ? 'Para el pase a Rovers se espera haber transitado Proyectos Caminantes en al menos 4 de los 5 campos prioritarios.'
                : 'Para el Momento de Partida e Insignia de Ciudadanía se espera haber participado en Proyectos Rovers en al menos 4 de los 5 campos prioritarios.'}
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
              Registrar
            </Button>
          )}
        </div>

        {/* 5 Campos Prioritarios */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {campos.map((campo) => {
            const cubierto = camposCubiertos.has(campo.id);
            return (
              <div
                key={campo.id}
                className={`rounded-xl p-2.5 border transition-colors ${
                  cubierto ? 'bg-surface border-emerald-500/50' : 'bg-paper-2 border-rule opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: campo.color }}
                  />
                  {cubierto ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <span className="text-xs font-bold text-ink-muted">Pend.</span>
                  )}
                </div>
                <div className="text-[13px] font-extrabold text-ink mt-1.5 leading-tight">
                  {campo.nombre}
                </div>
                <p className="text-xs text-ink-muted leading-snug mt-0.5 line-clamp-2">
                  {campo.descripcion}
                </p>
              </div>
            );
          })}
        </div>

        {/* Métricas rápidas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="s-panel rounded-xl px-3 py-2">
            <div className="text-xs font-bold text-ink-muted">Proyectos</div>
            <div className="text-lg font-extrabold text-ink s-tabular">{resumen.proyectos}</div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2">
            <div className="text-xs font-bold text-ink-muted">Como líder</div>
            <div className="text-lg font-extrabold text-ink s-tabular">{resumen.liderazgos}</div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2">
            <div className="text-xs font-bold text-ink-muted">
              {ramaCodigo === 'CAMINANTES' ? 'Rallys y Raids' : 'Descubiertas'}
            </div>
            <div className="text-lg font-extrabold text-ink s-tabular">{resumen.raidsORallys}</div>
          </div>
          <div className="s-panel rounded-xl px-3 py-2">
            <div className="text-xs font-bold text-ink-muted">Tutorías</div>
            <div className="text-lg font-extrabold text-ink s-tabular">{resumen.tutorias}</div>
          </div>
        </div>

        {/* Formulario de alta */}
        <Drawer
          abierto={mostrandoForm && puedeEditar}
          onCerrar={() => setMostrandoForm(false)}
          bloqueado={guardando}
          mode="sheet"
          maxWidthClass="sm:max-w-2xl"
          titulo="Nueva experiencia"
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
              <Button type="submit" variant="primary" form={formAltaId} loading={guardando} disabled={!titulo.trim()}>
                Guardar experiencia
              </Button>
            </div>
          }
        >
          <form id={formAltaId} onSubmit={(e) => void handleCrear(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Tipo</span>
                <select
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value)}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  {tipos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>

              {tipo === 'PROYECTO' && (
                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Campo de acción prioritario</span>
                  <select
                    value={campoAccion}
                    onChange={(e) => setCampoAccion(e.target.value)}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    {campos.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Rol</span>
                <select
                  value={rol}
                  onChange={(e) => setRol(e.target.value as 'PARTICIPANTE' | 'LIDER')}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                >
                  <option value="PARTICIPANTE">Participante</option>
                  <option value="LIDER">Líder / Coordinador</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <label className="space-y-1 text-[13px] font-bold text-ink-2 sm:col-span-2">
                <span>Título o nombre de la experiencia</span>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={titulo}
                  onChange={(e) => setTitulo(e.target.value)}
                  placeholder="Ej.: Campaña de donación escolar en el barrio"
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </label>

              {tipo === 'PROYECTO' && (
                <label className="space-y-1 text-[13px] font-bold text-ink-2">
                  <span>Fase del proyecto</span>
                  <select
                    value={etapaProyecto}
                    onChange={(e) => setEtapaProyecto(e.target.value)}
                    className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                  >
                    {ETAPAS_PROYECTO_CATALOGO.map((et) => (
                      <option key={et.id} value={et.id}>
                        {et.nombre}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Fecha inicio (opcional)</span>
                <input
                  type="date"
                  value={fechaInicio}
                  onChange={(e) => setFechaInicio(e.target.value)}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </label>
              <label className="space-y-1 text-[13px] font-bold text-ink-2">
                <span>Fecha cierre (opcional)</span>
                <input
                  type="date"
                  value={fechaFin}
                  onChange={(e) => setFechaFin(e.target.value)}
                  className="s-input w-full px-3 py-2.5 rounded-xl text-sm"
                />
              </label>
            </div>

            <label className="block space-y-1 text-[13px] font-bold text-ink-2">
              <span>Resumen / aprendizajes (opcional)</span>
              <textarea
                rows={2}
                maxLength={2000}
                value={notas}
                onChange={(e) => setNotas(e.target.value)}
                placeholder="Breve descripción de lo realizado y lo aprendido…"
                className="s-input w-full px-3 py-2.5 rounded-xl text-sm resize-y"
              />
            </label>

          </form>
        </Drawer>
      </section>

      {/* Listado */}
      {experiencias.length === 0 ? (
        <div className="s-panel rounded-2xl p-7 text-center space-y-1.5">
          <Compass className="w-7 h-7 text-ink-muted mx-auto opacity-60" />
          <p className="text-sm font-bold text-ink">Sin proyectos ni experiencias registradas</p>
          <p className="text-[13px] text-ink-muted">
            Sumá proyectos en los 5 campos prioritarios, {ramaCodigo === 'CAMINANTES' ? 'rallys, raids' : 'descubiertas'} y tutorías para acompañar la progresión.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {experiencias.map((exp) => {
            const campoInfo = campos.find((c) => c.id === exp.campoAccion);
            const cargando = procesandoId === exp.id;
            const bloqueado = !puedeValidar && Boolean(exp.validadoPor);
            return (
              <article
                key={exp.id}
                className="s-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-paper-3 text-ink">
                      {etiquetaTipo(exp.tipo)}
                    </span>
                    {campoInfo && (
                      <span
                        className="px-2 py-0.5 rounded-full text-xs font-extrabold text-white"
                        style={{ backgroundColor: campoInfo.color }}
                      >
                        {campoInfo.nombre}
                      </span>
                    )}
                    {exp.rol === 'LIDER' && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold s-badge-brand">
                        <UserCheck className="w-3.5 h-3.5" />
                        Líder
                      </span>
                    )}
                    {exp.validadoPor && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold s-badge-ok">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Validado por {exp.validadoPor.nombre} {exp.validadoPor.apellido}
                      </span>
                    )}
                  </div>

                  <h4 className="text-sm sm:text-[15px] font-extrabold text-ink leading-snug">
                    {exp.titulo}
                  </h4>

                  {(exp.fechaInicio || exp.fechaFin) && (
                    <div className="text-xs font-semibold text-ink-muted">
                      {exp.fechaInicio ? `Inicio: ${fmtFechaCorta(exp.fechaInicio)}` : ''}
                      {exp.fechaInicio && exp.fechaFin ? ' · ' : ''}
                      {exp.fechaFin ? `Cierre: ${fmtFechaCorta(exp.fechaFin)}` : ''}
                    </div>
                  )}

                  {exp.notas && (
                    <p className="text-[13px] text-ink-2 leading-relaxed bg-paper-2 rounded-xl px-3 py-2 border border-rule">
                      {exp.notas}
                    </p>
                  )}

                  {exp.tipo === 'PROYECTO' && (
                    <div className="flex items-center gap-1 flex-wrap pt-1">
                      {ETAPAS_PROYECTO_CATALOGO.map((et) => {
                        const activa = exp.etapaProyecto === et.id;
                        return (
                          <button
                            key={et.id}
                            type="button"
                            disabled={!puedeEditar || cargando}
                            onClick={() => void handleCambiarEtapaProyecto(exp, et.id)}
                            className={`px-2 py-0.5 rounded-lg text-xs font-bold border transition-colors ${
                              activa
                                ? 'bg-brand text-brand-contrast border-brand'
                                : 'bg-paper-2 text-ink-muted border-rule hover:text-ink'
                            } ${puedeEditar ? 'cursor-pointer' : 'cursor-default'}`}
                          >
                            {et.nombre}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {puedeValidar && (
                    <button
                      type="button"
                      disabled={cargando}
                      onClick={() => void handleToggleValidacion(exp)}
                      className={`px-2.5 py-1.5 rounded-xl text-[13px] font-bold border inline-flex items-center gap-1 cursor-pointer ${
                        exp.validadoPor
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>{exp.validadoPor ? 'Validado' : 'Validar'}</span>
                    </button>
                  )}
                  {puedeEditar && !bloqueado && (
                    <button
                      type="button"
                      disabled={cargando}
                      onClick={() => void handleEliminar(exp)}
                      aria-label="Eliminar experiencia"
                      className="s-btn-sec p-2 rounded-xl text-ink-muted hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
