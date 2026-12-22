import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cake, Check, RotateCcw, Save, Settings } from 'lucide-react';
import { Button, Drawer, SegmentedTabs, Select, Skeleton } from '../../components/ui';
import { traducirErrorAmigable } from '../../lib/formatters';
import {
  actualizarConfiguracionCalendario,
  actualizarPreferenciaCumpleanos,
  invalidarCalendarioQueries,
  obtenerConfiguracionCalendario,
  obtenerPreferenciaCumpleanos,
  type AlcanceCumpleanosCalendario,
  type ConfiguracionCalendario,
  type ModoCumpleanosUsuario,
  type UnidadCumpleanosOpcion,
} from '../../services/calendario.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';

export interface ModalConfigCalendarioProps {
  abierto: boolean;
  onCerrar: () => void;
  /** True para Jefatura (alcance GLOBAL en calendario.editar): habilita la pestaña de reglas del grupo. */
  puedeConfigurarGrupo?: boolean;
}

const OPCIONES_PERSONALES: readonly {
  value: ModoCumpleanosUsuario;
  label: string;
  descripcion: string;
}[] = [
  {
    value: 'GLOBAL',
    label: 'Todo el grupo (todos)',
    descripcion: 'Ver los cumpleaños de todas las secciones, ramas y educadores.',
  },
  {
    value: 'UNIDAD',
    label: 'Mi sección / rama',
    descripcion: 'Ver solo los cumpleaños de los integrantes de tu unidad.',
  },
  {
    value: 'SECCIONES',
    label: 'Elegir secciones específicas',
    descripcion: 'Marcá exactamente qué secciones o unidades querés ver.',
  },
  {
    value: 'PROPIO',
    label: 'Solo mi cumpleaños',
    descripcion: 'Mostrar únicamente tu propio cumpleaños.',
  },
  {
    value: 'NADIE',
    label: 'No mostrar cumpleaños',
    descripcion: 'Ocultar todos los cumpleaños en Calendario, Inicio y Google Calendar.',
  },
];

const OPCIONES_ALCANCE_GRUPO: readonly { value: AlcanceCumpleanosCalendario; label: string }[] = [
  { value: 'NADIE', label: 'No mostrar cumpleaños' },
  { value: 'PROPIO', label: 'Solo su propio cumpleaños' },
  { value: 'UNIDAD', label: 'Cumpleaños de su sección / rama' },
  { value: 'GLOBAL', label: 'Cumpleaños de todo el grupo' },
];

function etiquetaTipoUnidad(u: UnidadCumpleanosOpcion): string | null {
  if (u.ramaNombre && u.ramaNombre.toLowerCase() !== u.nombre.toLowerCase()) {
    return u.ramaNombre;
  }
  if (u.tipo === 'JEFATURA') return 'Jefatura';
  if (u.tipo === 'SIN_RAMA_APOYO') return 'Apoyo / sin rama';
  return null;
}

export const ModalConfigCalendario: React.FC<ModalConfigCalendarioProps> = ({
  abierto,
  onCerrar,
  puedeConfigurarGrupo = false,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [tab, setTab] = useState<'personal' | 'grupo'>('personal');
  const [modoPersonal, setModoPersonal] = useState<ModoCumpleanosUsuario>('UNIDAD');
  const [unidadIdsPersonal, setUnidadIdsPersonal] = useState<number[]>([]);
  const [guardandoPersonal, setGuardandoPersonal] = useState(false);

  const [formGrupo, setFormGrupo] = useState<ConfiguracionCalendario>({
    alcanceCumpleanosProtagonistas: 'UNIDAD',
    alcanceCumpleanosEducadores: 'UNIDAD',
    alcanceCumpleanosGlobales: 'GLOBAL',
    mostrarEdadAProtagonistas: false,
  });
  const [guardandoGrupo, setGuardandoGrupo] = useState(false);

  useEffect(() => {
    if (abierto) setTab('personal');
  }, [abierto]);

  const prefQuery = useQuery({
    queryKey: ['calendario-preferencias-cumpleanos'],
    enabled: abierto,
    staleTime: 60_000,
    queryFn: obtenerPreferenciaCumpleanos,
  });

  const configGrupoQuery = useQuery({
    queryKey: ['calendario-configuracion'],
    enabled: abierto && puedeConfigurarGrupo && tab === 'grupo',
    staleTime: 60_000,
    queryFn: obtenerConfiguracionCalendario,
  });

  useEffect(() => {
    if (prefQuery.data) {
      setModoPersonal(prefQuery.data.modoEfectivo);
      setUnidadIdsPersonal(prefQuery.data.unidadIds);
    }
  }, [prefQuery.data]);

  useEffect(() => {
    if (configGrupoQuery.data) {
      setFormGrupo(configGrupoQuery.data);
    }
  }, [configGrupoQuery.data]);

  const toggleUnidad = (id: number) => {
    setUnidadIdsPersonal((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleGuardarPersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para guardar tu preferencia.', 'advertencia');
      return;
    }
    if (modoPersonal === 'SECCIONES' && unidadIdsPersonal.length === 0) {
      mostrarToast('Elegí al menos una sección para ver sus cumpleaños.', 'advertencia');
      return;
    }
    setGuardandoPersonal(true);
    try {
      const guardada = await actualizarPreferenciaCumpleanos({
        modo: modoPersonal,
        unidadIds: modoPersonal === 'SECCIONES' ? unidadIdsPersonal : undefined,
      });
      queryClient.setQueryData(['calendario-preferencias-cumpleanos'], guardada);
      invalidarCalendarioQueries(queryClient);
      mostrarToast('Preferencia de cumpleaños actualizada.');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar tu preferencia.'), 'error');
    } finally {
      setGuardandoPersonal(false);
    }
  };

  const handleRestablecerDefault = async () => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para restablecer tu preferencia.', 'advertencia');
      return;
    }
    setGuardandoPersonal(true);
    try {
      const guardada = await actualizarPreferenciaCumpleanos({ modo: null });
      queryClient.setQueryData(['calendario-preferencias-cumpleanos'], guardada);
      invalidarCalendarioQueries(queryClient);
      mostrarToast('Se restableció la regla por defecto del grupo.');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo restablecer la preferencia.'), 'error');
    } finally {
      setGuardandoPersonal(false);
    }
  };

  const handleGuardarGrupo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para guardar la configuración.', 'advertencia');
      return;
    }
    setGuardandoGrupo(true);
    try {
      const guardada = await actualizarConfiguracionCalendario(formGrupo);
      queryClient.setQueryData(['calendario-configuracion'], guardada);
      invalidarCalendarioQueries(queryClient);
      mostrarToast('Reglas del grupo actualizadas.');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar la configuración.'), 'error');
    } finally {
      setGuardandoGrupo(false);
    }
  };

  const unidadesDisponibles = prefQuery.data?.unidadesDisponibles ?? [];
  const personalInvalido = modoPersonal === 'SECCIONES' && unidadIdsPersonal.length === 0;
  const esPersonal = tab === 'personal';
  const guardando = esPersonal ? guardandoPersonal : guardandoGrupo;

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Cumpleaños en el calendario"
      subtitulo={
        esPersonal
          ? 'Elegí qué cumpleaños querés ver en tus vistas'
          : 'Valores por defecto y privacidad de edad del grupo'
      }
      footer={
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          {esPersonal && prefQuery.data?.modo !== null && prefQuery.data ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={guardando}
              onClick={() => void handleRestablecerDefault()}
              leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
            >
              Usar valor por defecto
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={guardando}
              onClick={onCerrar}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              form={esPersonal ? 'form-preferencia-cumpleanos' : 'form-config-calendario'}
              size="sm"
              loading={guardando}
              disabled={
                guardando ||
                (esPersonal ? prefQuery.isPending || personalInvalido : configGrupoQuery.isPending)
              }
              leftIcon={<Save className="w-4 h-4" />}
            >
              Guardar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {puedeConfigurarGrupo && (
          <SegmentedTabs
            items={[
              { id: 'personal', label: 'Mi preferencia', icon: <Cake className="w-4 h-4" /> },
              { id: 'grupo', label: 'Reglas del grupo', icon: <Settings className="w-4 h-4" /> },
            ]}
            activeId={tab}
            onChange={setTab}
            ariaLabel="Opciones de configuración de cumpleaños"
          />
        )}

        {esPersonal ? (
          prefQuery.isPending ? (
            <div role="status" aria-label="Cargando preferencias…" className="space-y-2.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          ) : prefQuery.isError ? (
            <div className="s-panel rounded-xl p-4 text-center space-y-2.5">
              <p className="text-sm font-semibold text-ink-2">
                {traducirErrorAmigable(prefQuery.error, 'No se pudo cargar tu preferencia.')}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void prefQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : (
            <form
              id="form-preferencia-cumpleanos"
              onSubmit={(e) => void handleGuardarPersonal(e)}
              className="space-y-4"
            >
              <div className="s-panel rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-ink-muted">
                <Cake className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  Tu elección es personal y se aplica en <strong>Calendario</strong>, en el resumen
                  de <strong>Inicio</strong> y en tu suscripción de <strong>Google Calendar</strong>.
                </p>
              </div>

              <div role="radiogroup" aria-label="Qué cumpleaños ver" className="space-y-2">
                {OPCIONES_PERSONALES.map((op) => {
                  const activa = modoPersonal === op.value;
                  const esDefaultGrupo = prefQuery.data?.modoPorDefecto === op.value;
                  return (
                    <div
                      key={op.value}
                      className={`rounded-2xl border transition-colors ${
                        activa
                          ? 'border-brand bg-brand-soft/35'
                          : 'border-rule bg-surface hover:bg-paper-2/60'
                      }`}
                    >
                      <button
                        type="button"
                        role="radio"
                        aria-checked={activa}
                        onClick={() => setModoPersonal(op.value)}
                        className="w-full p-3.5 text-left flex items-start gap-3 cursor-pointer"
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                            activa
                              ? 'border-brand bg-brand text-brand-contrast'
                              : 'border-rule-strong bg-surface'
                          }`}
                        >
                          {activa && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-ink">{op.label}</span>
                            {esDefaultGrupo && (
                              <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-paper-2 text-ink-muted border border-rule">
                                Por defecto del grupo
                              </span>
                            )}
                          </span>
                          <span className="block text-xs text-ink-muted leading-snug">
                            {op.descripcion}
                          </span>
                        </span>
                      </button>

                      {/* Selector de secciones específicas cuando modo === SECCIONES */}
                      {op.value === 'SECCIONES' && activa && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-rule/80 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-bold text-ink-2">
                              Secciones elegidas ({unidadIdsPersonal.length})
                            </span>
                            {unidadesDisponibles.length > 0 && (
                              <div className="flex items-center gap-2 text-xs font-bold">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setUnidadIdsPersonal(unidadesDisponibles.map((u) => u.id))
                                  }
                                  className="text-brand hover:underline cursor-pointer"
                                >
                                  Marcar todas
                                </button>
                                <span className="text-rule-strong">·</span>
                                <button
                                  type="button"
                                  onClick={() => setUnidadIdsPersonal([])}
                                  className="text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  Limpiar
                                </button>
                              </div>
                            )}
                          </div>

                          {unidadesDisponibles.length === 0 ? (
                            <p className="text-xs text-ink-muted">
                              No hay secciones activas disponibles para seleccionar.
                            </p>
                          ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {unidadesDisponibles.map((u) => {
                                const marcada = unidadIdsPersonal.includes(u.id);
                                const subtitulo = etiquetaTipoUnidad(u);
                                return (
                                  <label
                                    key={u.id}
                                    className={`p-2.5 rounded-xl border flex items-center gap-2.5 cursor-pointer transition-colors ${
                                      marcada
                                        ? 'border-brand bg-surface text-ink'
                                        : 'border-rule bg-surface/60 text-ink-2 hover:bg-surface'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={marcada}
                                      onChange={() => toggleUnidad(u.id)}
                                      className="w-4 h-4 rounded accent-brand shrink-0 cursor-pointer"
                                    />
                                    <span className="min-w-0">
                                      <span className="block text-xs font-bold text-ink truncate">
                                        {u.nombre}
                                      </span>
                                      {subtitulo && (
                                        <span className="block text-[11px] text-ink-muted truncate">
                                          {subtitulo}
                                        </span>
                                      )}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {unidadIdsPersonal.length === 0 && (
                            <p className="text-xs font-semibold text-[var(--color-text-warn)]">
                              Marcá al menos una sección para guardar.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </form>
          )
        ) : configGrupoQuery.isPending ? (
          <div role="status" aria-label="Cargando configuración del grupo…" className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : configGrupoQuery.isError ? (
          <div className="s-panel rounded-xl p-4 text-center space-y-2.5">
            <p className="text-sm font-semibold text-ink-2">
              {traducirErrorAmigable(configGrupoQuery.error, 'No se pudo cargar la configuración.')}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void configGrupoQuery.refetch()}
            >
              Reintentar
            </Button>
          </div>
        ) : (
          <form
            id="form-config-calendario"
            onSubmit={(e) => void handleGuardarGrupo(e)}
            className="space-y-4"
          >
            <div className="s-panel rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-ink-muted">
              <Settings className="w-4 h-4 text-brand shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Define el <strong>valor inicial por defecto</strong> para quienes todavía no
                personalizaron qué cumpleaños quieren ver, y si las familias ven la edad cumplida.
              </p>
            </div>

            <Select
              label="Por defecto · Protagonistas y familias"
              value={formGrupo.alcanceCumpleanosProtagonistas}
              onChange={(e) =>
                setFormGrupo((prev) => ({
                  ...prev,
                  alcanceCumpleanosProtagonistas: e.target.value as AlcanceCumpleanosCalendario,
                }))
              }
            >
              {OPCIONES_ALCANCE_GRUPO.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </Select>

            <Select
              label="Por defecto · Educadores de sección"
              value={formGrupo.alcanceCumpleanosEducadores}
              onChange={(e) =>
                setFormGrupo((prev) => ({
                  ...prev,
                  alcanceCumpleanosEducadores: e.target.value as AlcanceCumpleanosCalendario,
                }))
              }
            >
              {OPCIONES_ALCANCE_GRUPO.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </Select>

            <Select
              label="Por defecto · Jefatura y gestión global"
              value={formGrupo.alcanceCumpleanosGlobales}
              onChange={(e) =>
                setFormGrupo((prev) => ({
                  ...prev,
                  alcanceCumpleanosGlobales: e.target.value as AlcanceCumpleanosCalendario,
                }))
              }
            >
              {OPCIONES_ALCANCE_GRUPO.map((op) => (
                <option key={op.value} value={op.value}>
                  {op.label}
                </option>
              ))}
            </Select>

            <label className="s-panel rounded-xl p-3.5 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={formGrupo.mostrarEdadAProtagonistas}
                onChange={(e) =>
                  setFormGrupo((prev) => ({
                    ...prev,
                    mostrarEdadAProtagonistas: e.target.checked,
                  }))
                }
                className="mt-0.5 w-4 h-4 rounded accent-brand shrink-0 cursor-pointer"
              />
              <span className="space-y-0.5">
                <span className="block text-xs font-extrabold text-ink">
                  Mostrar edad que cumple a protagonistas y familias
                </span>
                <span className="block text-[11px] text-ink-muted leading-snug">
                  Si está desactivado, las familias ven solo el nombre y día del cumpleaños aunque
                  elijan ver todos (los educadores y jefatura siempre ven la edad).
                </span>
              </span>
            </label>
          </form>
        )}
      </div>
    </Drawer>
  );
};
