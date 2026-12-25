import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { formatearFecha, traducirErrorAmigable } from '../../lib/formatters';
import {
  cambiarEstadoEncuesta,
  crearEncuesta,
  eliminarEncuesta,
  listarEncuestas,
  votarEncuesta,
  type DestinatarioEncuestaTipo,
  type EncuestaItem,
} from '../../services/encuestas.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import {
  BotonExportar,
  Button,
  ConfirmImpactDialog,
  Drawer,
  Input,
  Select,
  Textarea,
} from '../../components/ui';

interface PanelEncuestasAvisosProps {
  unidadesActivas: Array<{ id: number; nombre: string }>;
  unidadIdFiltro?: number;
}

const DESTINATARIO_LABEL: Record<DestinatarioEncuestaTipo, string> = {
  TODOS: 'Todos',
  PROTAGONISTAS: 'Protagonistas y familias',
  EDUCADORES: 'Solo educadores',
};

export const PanelEncuestasAvisos: React.FC<PanelEncuestasAvisosProps> = ({
  unidadesActivas,
  unidadIdFiltro,
}) => {
  const usuarioId = useAuthStore((s) => s.usuario?.id ?? null);
  const caps = useCapabilities();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();

  const [filtroEstado, setFiltroEstado] = useState<'ABIERTA' | 'TODAS'>('ABIERTA');
  const [seleccionMultiple, setSeleccionMultiple] = useState<Record<number, number[]>>({});
  const [votantesExpandidoId, setVotantesExpandidoId] = useState<number | null>(null);
  const [encuestaAEliminar, setEncuestaAEliminar] = useState<EncuestaItem | null>(null);

  // Drawer nueva encuesta
  const [drawerAbierto, setDrawerAbierto] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [scopeUnidadId, setScopeUnidadId] = useState<string>('GLOBAL');
  const [destinatarioTipo, setDestinatarioTipo] = useState<DestinatarioEncuestaTipo>('TODOS');
  const [fechaCierre, setFechaCierre] = useState('');
  const [permiteMultiples, setPermiteMultiples] = useState(false);
  const [anonima, setAnonima] = useState(false);
  const [notificarAviso, setNotificarAviso] = useState(true);
  const [opciones, setOpciones] = useState<string[]>(['', '']);

  const unidadesParaCrear = useMemo(() => {
    if (caps.canSendAvisosGlobales) {
      return unidadesActivas.length > 0 ? unidadesActivas : caps.unidadesAsignadas;
    }
    if (unidadesActivas.length > 0) {
      return unidadesActivas.filter((u) => caps.unidadesAsignadasIds.includes(u.id));
    }
    return caps.unidadesAsignadas;
  }, [caps.canSendAvisosGlobales, caps.unidadesAsignadas, caps.unidadesAsignadasIds, unidadesActivas]);

  const encuestasQuery = useQuery({
    queryKey: ['avisos-encuestas', usuarioId, filtroEstado, unidadIdFiltro ?? 'ALL'],
    enabled: Boolean(usuarioId),
    staleTime: 15_000,
    queryFn: () =>
      listarEncuestas({
        estado: filtroEstado,
        ...(unidadIdFiltro ? { unidadId: unidadIdFiltro } : {}),
      }),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['avisos-encuestas'] });
    void queryClient.invalidateQueries({ queryKey: ['avisos-bandeja'] });
    void queryClient.invalidateQueries({ queryKey: ['avisos-no-leidos-count'] });
  };

  const crearMutation = useMutation({
    mutationFn: () => {
      const opcionesLimpias = opciones.map((o) => o.trim()).filter(Boolean);
      if (opcionesLimpias.length < 2) {
        throw new Error('Agregá al menos 2 opciones con texto.');
      }
      const unidadId = scopeUnidadId === 'GLOBAL' ? null : Number(scopeUnidadId);
      return crearEncuesta({
        titulo: titulo.trim(),
        descripcion: descripcion.trim() || null,
        unidadId,
        destinatarioTipo,
        permiteMultiples,
        anonima,
        fechaCierre: fechaCierre || null,
        opciones: opcionesLimpias,
        notificarAviso,
      });
    },
    onSuccess: () => {
      mostrarToast('Encuesta publicada.');
      setDrawerAbierto(false);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos crear la encuesta.'), 'error');
    },
  });

  const votarMutation = useMutation({
    mutationFn: ({ encuestaId, opcionesIds }: { encuestaId: number; opcionesIds: number[] }) =>
      votarEncuesta(encuestaId, opcionesIds),
    onSuccess: (_data, vars) => {
      mostrarToast('¡Voto registrado!');
      setSeleccionMultiple((prev) => {
        const next = { ...prev };
        delete next[vars.encuestaId];
        return next;
      });
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos registrar tu voto.'), 'error');
    },
  });

  const estadoMutation = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: 'ABIERTA' | 'CERRADA' }) =>
      cambiarEstadoEncuesta(id, estado),
    onSuccess: (_data, vars) => {
      mostrarToast(vars.estado === 'CERRADA' ? 'Encuesta cerrada.' : 'Encuesta reabierta.');
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos cambiar el estado.'), 'error');
    },
  });

  const eliminarMutation = useMutation({
    mutationFn: (id: number) => eliminarEncuesta(id),
    onSuccess: () => {
      mostrarToast('Encuesta eliminada.');
      setEncuestaAEliminar(null);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos eliminar la encuesta.'), 'error');
    },
  });

  const abrirNuevaEncuesta = () => {
    setTitulo('');
    setDescripcion('');
    setScopeUnidadId(
      caps.canSendAvisosGlobales
        ? 'GLOBAL'
        : unidadesParaCrear[0]
          ? String(unidadesParaCrear[0].id)
          : '',
    );
    setDestinatarioTipo('TODOS');
    setFechaCierre('');
    setPermiteMultiples(false);
    setAnonima(false);
    setNotificarAviso(true);
    setOpciones(['', '']);
    setDrawerAbierto(true);
  };

  const toggleSeleccionMultiple = (encuesta: EncuestaItem, opcionId: number) => {
    const actual = seleccionMultiple[encuesta.id] ?? encuesta.misOpcionesIds;
    const existe = actual.includes(opcionId);
    const next = existe ? actual.filter((id) => id !== opcionId) : [...actual, opcionId];
    setSeleccionMultiple((prev) => ({ ...prev, [encuesta.id]: next }));
  };

  const construirExportResultados = (e: EncuestaItem) => {
    interface FilaExport {
      opcion: string;
      votos: number;
      porcentaje: string;
      votantes: string;
    }
    const filas: FilaExport[] = e.opciones.map((op) => {
      const pct = e.totalVotantes > 0 ? Math.round((op.votosCount / e.totalVotantes) * 100) : 0;
      return {
        opcion: op.texto,
        votos: op.votosCount,
        porcentaje: `${pct}%`,
        votantes: e.anonima
          ? 'Anónima'
          : (op.votantes ?? []).map((v) => `${v.nombre} ${v.apellido}`).join(', '),
      };
    });
    const columnas: ColumnaExportacion<FilaExport>[] = [
      { header: 'Opción', clave: 'opcion', ancho: 32 },
      { header: 'Votos', clave: 'votos', ancho: 10 },
      { header: '% votantes', clave: 'porcentaje', ancho: 12 },
      ...(!e.anonima ? [{ header: 'Votantes', clave: 'votantes' as const, ancho: 42 }] : []),
    ];
    return {
      nombreArchivo: `Encuesta_${e.id}_${hoyArgentinaIso()}`,
      nombreHoja: 'Resultados',
      columnas,
      filas,
      resumenSuperior: [
        { etiqueta: 'Encuesta', valor: e.titulo },
        { etiqueta: 'Total votantes', valor: e.totalVotantes },
        { etiqueta: 'Estado', valor: e.estaCerrada ? 'Cerrada' : 'Abierta' },
      ],
    };
  };

  const encuestas = encuestasQuery.data ?? [];

  return (
    <section className="space-y-4 s-anim-tab">
      <div className="s-panel rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltroEstado('ABIERTA')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              filtroEstado === 'ABIERTA'
                ? 'bg-brand text-brand-contrast border-brand'
                : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
            }`}
          >
            Abiertas
          </button>
          <button
            type="button"
            onClick={() => setFiltroEstado('TODAS')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              filtroEstado === 'TODAS'
                ? 'bg-brand text-brand-contrast border-brand'
                : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
            }`}
          >
            Todas
          </button>
        </div>

        {caps.canSendAvisos && (
          <Button type="button" variant="primary" size="sm" onClick={abrirNuevaEncuesta}>
            <Plus className="w-4 h-4" />
            <span>Nueva encuesta</span>
          </Button>
        )}
      </div>

      {encuestasQuery.isLoading ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Cargando encuestas…</span>
        </div>
      ) : encuestasQuery.isError ? (
        <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
          <span>No pudimos cargar las encuestas.</span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => void encuestasQuery.refetch()}
          >
            Reintentar
          </Button>
        </div>
      ) : encuestas.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
          <BarChart3 className="w-7 h-7 mx-auto opacity-50" />
          <p className="font-bold text-ink">
            {filtroEstado === 'ABIERTA'
              ? 'No hay encuestas abiertas en este momento'
              : 'Todavía no hay encuestas'}
          </p>
          <p>
            {caps.canSendAvisos
              ? 'Creá una encuesta rápida para coordinar horarios, menú o decisiones del grupo.'
              : 'Cuando tu sección o el grupo publiquen una encuesta vas a poder votar acá.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {encuestas.map((e) => {
            const yaVote = e.misOpcionesIds.length > 0;
            const mostrarResultados = yaVote || e.estaCerrada || e.puedeGestionar;
            const seleccionActual = seleccionMultiple[e.id] ?? e.misOpcionesIds;
            const cambioMultiple =
              seleccionMultiple[e.id] !== undefined &&
              (seleccionActual.length !== e.misOpcionesIds.length ||
                seleccionActual.some((id) => !e.misOpcionesIds.includes(id)));
            const votandoEsta =
              votarMutation.isPending && votarMutation.variables?.encuestaId === e.id;

            return (
              <article key={e.id} className="s-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          e.estaCerrada ? 'bg-paper-2 border border-rule text-ink-muted' : 's-badge-ok'
                        }`}
                      >
                        {e.estaCerrada ? 'Cerrada' : 'Abierta'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-[11px] font-semibold text-ink-2">
                        {e.unidad ? e.unidad.nombre : 'Todo el grupo'}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-[11px] font-semibold text-ink-2">
                        {DESTINATARIO_LABEL[e.destinatarioTipo]}
                      </span>
                      {e.permiteMultiples && (
                        <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-[11px] font-semibold text-ink-muted">
                          Múltiple elección
                        </span>
                      )}
                      {e.anonima && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-[11px] font-semibold text-ink-muted">
                          <EyeOff className="w-3 h-3" />
                          Anónima
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-extrabold text-ink">{e.titulo}</h3>
                    {e.descripcion && (
                      <p className="text-sm text-ink-2 whitespace-pre-line">{e.descripcion}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs font-semibold text-ink-muted shrink-0">
                    <Users className="w-4 h-4" />
                    <span>
                      {e.totalVotantes} {e.totalVotantes === 1 ? 'voto' : 'votantes'}
                    </span>
                  </div>
                </div>

                {/* Opciones */}
                <div className="space-y-2">
                  {e.opciones.map((op) => {
                    const seleccionada = e.permiteMultiples
                      ? seleccionActual.includes(op.id)
                      : e.misOpcionesIds.includes(op.id);
                    const pct =
                      e.totalVotantes > 0 ? Math.round((op.votosCount / e.totalVotantes) * 100) : 0;

                    return (
                      <button
                        key={op.id}
                        type="button"
                        disabled={!e.puedeVotar || votandoEsta}
                        onClick={() => {
                          if (!e.puedeVotar) return;
                          if (e.permiteMultiples) {
                            toggleSeleccionMultiple(e, op.id);
                          } else {
                            votarMutation.mutate({ encuestaId: e.id, opcionesIds: [op.id] });
                          }
                        }}
                        className={`relative w-full text-left rounded-xl border px-3.5 py-2.5 overflow-hidden transition ${
                          seleccionada
                            ? 'border-brand bg-brand/5'
                            : 'border-rule bg-paper-2 hover:border-brand/40'
                        } ${e.puedeVotar ? 'cursor-pointer' : 'cursor-default'}`}
                      >
                        {mostrarResultados && (
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                              seleccionada ? 'bg-brand/15' : 'bg-rule/40'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        )}
                        <div className="relative flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-5 h-5 rounded-${e.permiteMultiples ? 'md' : 'full'} border flex items-center justify-center shrink-0 ${
                                seleccionada
                                  ? 'bg-brand border-brand text-brand-contrast'
                                  : 'border-rule bg-surface'
                              }`}
                            >
                              {seleccionada && <Check className="w-3.5 h-3.5" />}
                            </span>
                            <span className="text-sm font-semibold text-ink truncate">
                              {op.texto}
                            </span>
                          </div>
                          {mostrarResultados && (
                            <span className="text-xs font-bold text-ink-2 s-tabular shrink-0">
                              {op.votosCount} ({pct}%)
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {e.puedeVotar && e.permiteMultiples && cambioMultiple && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={seleccionActual.length === 0 || votandoEsta}
                      onClick={() =>
                        votarMutation.mutate({ encuestaId: e.id, opcionesIds: seleccionActual })
                      }
                    >
                      {votandoEsta ? 'Guardando…' : 'Guardar voto'}
                    </Button>
                  </div>
                )}

                {/* Pie y gestión */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-rule text-xs text-ink-muted">
                  <div className="flex flex-wrap items-center gap-3">
                    {e.creadoPor && (
                      <span>
                        Por{' '}
                        <strong className="text-ink-2">
                          {e.creadoPor.nombre} {e.creadoPor.apellido}
                        </strong>
                      </span>
                    )}
                    {e.fechaCierre && <span>Cierra: {formatearFecha(e.fechaCierre)}</span>}
                    {yaVote && !e.estaCerrada && (
                      <span className="font-semibold text-brand">Podés cambiar tu voto</span>
                    )}
                  </div>

                  {e.puedeGestionar && (
                    <div className="flex flex-wrap items-center gap-2">
                      {!e.anonima && e.totalVotantes > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setVotantesExpandidoId(votantesExpandidoId === e.id ? null : e.id)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rule bg-paper-2 text-ink-2 font-semibold hover:border-brand/40 cursor-pointer"
                        >
                          {votantesExpandidoId === e.id ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>Ver quién votó</span>
                        </button>
                      )}

                      <BotonExportar
                        size="sm"
                        tituloSeccionPrincipal="Resultados"
                        onExportarExcel={() => exportarAExcel(construirExportResultados(e))}
                        onExportarCSV={() => exportarACSV(construirExportResultados(e))}
                        tituloTooltip="Exportar resultados"
                      />

                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={estadoMutation.isPending}
                        onClick={() =>
                          estadoMutation.mutate({
                            id: e.id,
                            estado: e.estado === 'ABIERTA' ? 'CERRADA' : 'ABIERTA',
                          })
                        }
                      >
                        {e.estado === 'ABIERTA' ? (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>Cerrar</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Reabrir</span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEncuestaAEliminar(e)}
                        aria-label="Eliminar encuesta"
                      >
                        <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      </Button>
                    </div>
                  )}
                </div>

                {/* Detalle nominal para gestores cuando no es anónima */}
                {e.puedeGestionar && !e.anonima && votantesExpandidoId === e.id && (
                  <div className="rounded-xl bg-paper-2 border border-rule p-3 space-y-2">
                    {e.opciones.map((op) => (
                      <div key={op.id} className="text-xs">
                        <p className="font-bold text-ink">
                          {op.texto} ({op.votosCount}):
                        </p>
                        <p className="text-ink-muted">
                          {op.votantes && op.votantes.length > 0
                            ? op.votantes.map((v) => `${v.nombre} ${v.apellido}`).join(', ')
                            : 'Sin votos'}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Drawer nueva encuesta */}
      <Drawer
        abierto={drawerAbierto}
        onCerrar={() => {
          if (!crearMutation.isPending) setDrawerAbierto(false);
        }}
        titulo="Nueva encuesta rápida"
        subtitulo="Consultá horarios, menú o confirmaciones sin mezclar el chat"
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDrawerAbierto(false)}
              disabled={crearMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => crearMutation.mutate()}
              disabled={
                crearMutation.isPending ||
                titulo.trim().length < 3 ||
                opciones.filter((o) => o.trim().length > 0).length < 2 ||
                !scopeUnidadId
              }
            >
              {crearMutation.isPending ? 'Publicando…' : 'Publicar encuesta'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="Pregunta o título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ej: ¿Qué día preferís para la reunión de padres?"
          />

          <Textarea
            label="Descripción (opcional)"
            rows={2}
            maxLength={800}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Agregá contexto breve si hace falta."
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Alcance"
              value={scopeUnidadId}
              onChange={(e) => setScopeUnidadId(e.target.value)}
            >
              {caps.canSendAvisosGlobales && <option value="GLOBAL">Todo el grupo</option>}
              {unidadesParaCrear.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombre}
                </option>
              ))}
            </Select>

            <Select
              label="Destinatarios"
              value={destinatarioTipo}
              onChange={(e) => setDestinatarioTipo(e.target.value as DestinatarioEncuestaTipo)}
            >
              <option value="TODOS">Todos</option>
              <option value="PROTAGONISTAS">Protagonistas y familias</option>
              <option value="EDUCADORES">Solo educadores</option>
            </Select>
          </div>

          <Input
            label="Fecha de cierre (opcional)"
            type="date"
            min={hoyArgentinaIso()}
            value={fechaCierre}
            onChange={(e) => setFechaCierre(e.target.value)}
          />

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-ink-2">Opciones de respuesta</span>
              {opciones.length < 12 && (
                <button
                  type="button"
                  onClick={() => setOpciones((prev) => [...prev, ''])}
                  className="text-xs font-bold text-brand hover:underline cursor-pointer"
                >
                  + Agregar opción
                </button>
              )}
            </div>
            {opciones.map((op, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={op}
                  maxLength={160}
                  onChange={(e) =>
                    setOpciones((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                  }
                  placeholder={`Opción ${idx + 1}`}
                  className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
                />
                {opciones.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setOpciones((prev) => prev.filter((_, i) => i !== idx))}
                    aria-label="Quitar opción"
                    className="p-2 text-ink-muted hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2 rounded-xl border border-rule bg-paper-2 p-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={permiteMultiples}
                onChange={(e) => setPermiteMultiples(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Permitir elegir varias opciones</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={anonima}
                onChange={(e) => setAnonima(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Encuesta anónima (oculta quién votó qué)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={notificarAviso}
                onChange={(e) => setNotificarAviso(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Notificar con un aviso a los destinatarios</span>
            </label>
          </div>
        </div>
      </Drawer>

      <ConfirmImpactDialog
        abierto={encuestaAEliminar !== null}
        onCerrar={() => setEncuestaAEliminar(null)}
        onConfirmar={() => {
          if (encuestaAEliminar) eliminarMutation.mutate(encuestaAEliminar.id);
        }}
        titulo="Eliminar encuesta"
        mensaje={
          encuestaAEliminar
            ? `Se eliminará "${encuestaAEliminar.titulo}" junto con todos sus votos.`
            : ''
        }
        textoConfirmar="Eliminar"
        tipoImpacto="danger"
        peligroso
        cargando={eliminarMutation.isPending}
      />
    </section>
  );
};
