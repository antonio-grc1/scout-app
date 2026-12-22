import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { invalidarPendientesPases } from '../hooks/usePendientesGestion';
import { useAuthStore } from '../store/authStore';
import { calcularCamada, traducirErrorAmigable } from '../lib/formatters';
import { tienePermisoSobreUnidades } from '../lib/permisos';
import { ArrowRightLeft, Clock, Loader2, ShieldAlert, Sparkles, Users } from 'lucide-react';
import { ModalConfirmacion } from './ModalConfirmacion';
import { useConfirmar } from '../hooks/useConfirmar';
import { PanelSolicitudesPase } from './PanelSolicitudesPase';
import { Button } from './ui';

interface Props {
  candidatos: any[];
  solicitudes: any[];
  unidades: any[];
  esHistorico?: boolean;
  onRecargar: () => Promise<void>;
  onToast: (texto: string, tipo?: 'exito' | 'error') => void;
  onAbrirMiembro?: (usuarioId: number) => void;
}

export const PanelPasesPorCamada: React.FC<Props> = ({
  candidatos,
  solicitudes,
  unidades,
  esHistorico = false,
  onRecargar,
  onToast,
  onAbrirMiembro,
}) => {
  const { tienePermisoGlobal, tienePermisoUnidadOGlobal } = useAuthStore();
  // El egreso a educador exige pases.editar GLOBAL (antes bastaba pases.ver GLOBAL).
  const esGlobal = tienePermisoGlobal('pases.editar');
  const puedeEjecutarPases = !esHistorico && tienePermisoUnidadOGlobal('pases.editar');
  const asignacionesActor = useAuthStore((s) => s.asignaciones);
  // Ejecutar un pase exige pases.editar sobre la sección de origen de la camada.
  const puedeEjecutarEn = (g: { unidadActualId: number | null }) =>
    !esHistorico && tienePermisoSobreUnidades(asignacionesActor, 'pases.editar', [g.unidadActualId]);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const queryClient = useQueryClient();
  const [destinoPorCamada, setDestinoPorCamada] = useState<Record<string, number>>({});
  const [destinoIndividual, setDestinoIndividual] = useState<Record<number, number>>({});
  const [ejecutandoCamadaKey, setEjecutandoCamadaKey] = useState<string | null>(null);
  const [ejecutandoPaseId, setEjecutandoPaseId] = useState<number | null>(null);
  const [camadaAConfirmar, setCamadaAConfirmar] = useState<(typeof gruposCamada)[number] | null>(null);

  const unidadSinRamaFallback = useMemo(
    () =>
      unidades.find(
        (u) =>
          u.tipo === 'SIN_RAMA_APOYO' ||
          u.nombre?.toLowerCase().includes('sin rama') ||
          u.nombre?.toLowerCase().includes('apoyo'),
      ),
    [unidades],
  );

  const formatearNombreUnidadDestino = (
    u: { id: number; nombre: string; tipo?: string; ramaId?: number | null },
    tipoPase: string,
  ) => {
    if (tipoPase !== 'EGRESO') return u.nombre;
    const unidadObj = unidades.find((x) => x.id === u.id);
    if (unidadObj?.rama?.nombre) {
      return `${u.nombre} (Rama ${unidadObj.rama.nombre})`;
    }
    if (unidadObj?.tipo === 'SIN_RAMA_APOYO' || u.tipo === 'SIN_RAMA_APOYO') {
      return `${u.nombre} (Sin Rama / Apoyo)`;
    }
    if (unidadObj?.tipo === 'JEFATURA' || u.tipo === 'JEFATURA') {
      return `${u.nombre} (Jefatura)`;
    }
    return u.nombre;
  };

  const gruposCamada = useMemo(() => {
    const mapa = new Map<
      string,
      {
        key: string;
        camada: number;
        edadAlCorte: number;
        unidadActualId: number | null;
        unidadActualNombre: string;
        ramaActualNombre: string;
        ramaSugeridaNombre: string;
        tipo: string;
        unidadesDestino: Array<{ id: number; nombre: string }>;
        miembros: any[];
      }
    >();

    for (const c of candidatos) {
      const camada = c.camada ?? calcularCamada(c.usuario?.fechaNacimiento) ?? 0;
      const key = `${c.unidadActual?.id || 0}-${camada}`;
      if (!mapa.has(key)) {
        const dests =
          c.unidadesDestino?.length > 0
            ? c.unidadesDestino
            : unidadSinRamaFallback
              ? [{ id: unidadSinRamaFallback.id, nombre: unidadSinRamaFallback.nombre }]
              : [];

        mapa.set(key, {
          key,
          camada,
          edadAlCorte: c.edad,
          unidadActualId: typeof c.unidadActual?.id === 'number' ? c.unidadActual.id : null,
          unidadActualNombre: c.unidadActual?.nombre || 'Sección',
          ramaActualNombre: c.ramaActual?.nombre || 'Rama',
          ramaSugeridaNombre:
            c.tipo === 'PROGRESION' ? c.ramaSugerida?.nombre || 'Siguiente Rama' : 'Pase a educador',
          tipo: c.tipo,
          unidadesDestino: dests,
          miembros: [],
        });
      }
      mapa.get(key)!.miembros.push(c);
    }

    return Array.from(mapa.values()).sort(
      (a, b) =>
        a.unidadActualNombre.localeCompare(b.unidadActualNombre) || a.camada - b.camada,
    );
  }, [candidatos, unidadSinRamaFallback]);

  const solicitarPaseCamada = (grupo: (typeof gruposCamada)[number]) => {
    const elegibles = grupo.miembros.filter((m) => !m.solicitudPendiente);
    if (elegibles.length === 0) {
      onToast('Todos los integrantes de esta camada ya tienen una solicitud pendiente.', 'error');
      return;
    }
    const destinoLoteId =
      destinoPorCamada[grupo.key] ?? grupo.unidadesDestino?.[0]?.id;

    if (!destinoLoteId) {
      onToast('No hay sección de destino disponible para este pase.', 'error');
      return;
    }
    setCamadaAConfirmar(grupo);
  };

  const ejecutarPaseCamadaConfirmado = async () => {
    const grupo = camadaAConfirmar;
    if (!grupo) return;
    const elegibles = grupo.miembros.filter((m) => !m.solicitudPendiente);
    const destinoLoteId =
      destinoPorCamada[grupo.key] ?? grupo.unidadesDestino?.[0]?.id;

    if (!destinoLoteId || elegibles.length === 0) {
      setCamadaAConfirmar(null);
      onToast('No hay sección de destino disponible o integrantes elegibles para este pase.', 'error');
      return;
    }

    setCamadaAConfirmar(null);
    setEjecutandoCamadaKey(grupo.key);
    try {
      const res = await api.post('/pases/lote', {
        pases: elegibles.map((c) => ({
          asignacionOrigenId: c.asignacionId,
          unidadDestinoId: Number(
            destinoIndividual[c.asignacionId] ?? destinoLoteId,
          ),
        })),
      });
      const destNombre =
        grupo.unidadesDestino.find((u) => u.id === Number(destinoLoteId))?.nombre ||
        grupo.ramaSugeridaNombre;
      const pendientes = res.data?.pendientesAprobacion ?? 0;
      const directos = res.data?.ejecutadosDirectos ?? elegibles.length;
      if (pendientes > 0 && directos === 0) {
        onToast(
          `Se enviaron ${pendientes} solicitud(es) de pase hacia ${destNombre} para confirmación de la sección receptora.`,
        );
      } else if (pendientes > 0) {
        onToast(
          `Camada ${grupo.camada}: ${directos} pase(s) realizados y ${pendientes} solicitud(es) enviadas a ${destNombre}.`,
        );
      } else {
        onToast(
          `Camada ${grupo.camada} (${elegibles.length} miembro${elegibles.length === 1 ? '' : 's'}) pasó a ${destNombre}.`,
        );
      }
      invalidarPendientesPases(queryClient);
      await onRecargar();
    } catch (err) {
      onToast(traducirErrorAmigable(err, 'No se pudo ejecutar el pase de la camada.'), 'error');
    } finally {
      setEjecutandoCamadaKey(null);
    }
  };

  const handlePasarIndividual = async (c: any, grupo: (typeof gruposCamada)[number]) => {
    const destinoId =
      destinoIndividual[c.asignacionId] ??
      destinoPorCamada[grupo.key] ??
      grupo.unidadesDestino?.[0]?.id;

    if (!destinoId) {
      onToast('Seleccioná una sección de destino para este pase.', 'error');
      return;
    }

    setEjecutandoPaseId(c.asignacionId);
    try {
      const res = await api.post('/pases', {
        asignacionOrigenId: c.asignacionId,
        unidadDestinoId: Number(destinoId),
      });
      const destNombre =
        grupo.unidadesDestino.find((u) => u.id === Number(destinoId))?.nombre ||
        grupo.ramaSugeridaNombre;
      onToast(
        res.data?.pendienteAprobacion
          ? `Solicitud de pase de ${c.usuario.nombre} ${c.usuario.apellido} enviada a ${destNombre}.`
          : `${c.usuario.nombre} ${c.usuario.apellido} pasó a ${destNombre}.`,
      );
      invalidarPendientesPases(queryClient);
      await onRecargar();
    } catch (err) {
      onToast(traducirErrorAmigable(err, 'No se pudo realizar el pase.'), 'error');
    } finally {
      setEjecutandoPaseId(null);
    }
  };

  return (
    <div className="@container/pases space-y-4">
      {dialogoConfirmacion}
      <PanelSolicitudesPase
        solicitudes={solicitudes}
        puedeEjecutar={puedeEjecutarPases}
        onResuelto={async () => {
          await onRecargar();
        }}
        onToast={onToast}
        onAbrirMiembro={onAbrirMiembro}
      />

      <div className="bg-surface rounded-2xl border border-rule shadow-xs p-4 sm:p-6 flex flex-col @xl/pases:flex-row @xl/pases:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-brand" />
            <span>Sugerencias de pases de rama por camada</span>
          </h2>
          <p className="text-sm text-ink-muted mt-1">
            Se agrupan en la misma camada quienes cumplen la edad reglamentaria de pase en este ciclo.
          </p>
        </div>

        <span className="text-[13px] font-extrabold bg-brand/10 text-brand px-4 py-1.5 rounded-full border border-brand/30 shrink-0 self-start @xl/pases:self-center">
          {candidatos.length} {candidatos.length === 1 ? 'pase sugerido' : 'pases sugeridos'} en {gruposCamada.length}{' '}
          {gruposCamada.length === 1 ? 'camada' : 'camadas'}
        </span>
      </div>

      {gruposCamada.length === 0 ? (
        <div className="bg-surface rounded-2xl border border-rule p-10 text-center space-y-2.5">
          <Users className="w-10 h-10 text-ink-muted/50 mx-auto" />
          <p className="text-base font-bold text-ink-2">
            Todas las camadas se encuentran en la rama correspondiente a su edad escolar.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {gruposCamada.map((g) => {
            const destinoLote =
              destinoPorCamada[g.key] ?? g.unidadesDestino?.[0]?.id ?? '';
            const ejecutandoLote = ejecutandoCamadaKey === g.key;

            return (
              <div
                key={g.key}
                className="bg-surface rounded-2xl border border-rule shadow-xs overflow-hidden"
              >
                {/* Cabecera de la Camada */}
                <div className="p-4 sm:p-5 bg-paper-2 border-b border-rule flex flex-col @3xl/pases:flex-row @3xl/pases:items-center justify-between gap-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="px-3 py-1 rounded-xl bg-brand/15 text-ink font-black text-[13px] border border-brand/40">
                        Camada {g.camada}
                      </span>
                      <span className="text-[15px] font-extrabold text-ink">
                        {g.unidadActualNombre} →{' '}
                        <span className="text-brand">
                          {g.ramaSugeridaNombre}
                        </span>
                      </span>
                    </div>
                    <p className="text-[13px] text-ink-muted mt-1.5">
                      Nacidos entre 07/{g.camada - 1} y 06/{g.camada} • Cumplen{' '}
                      <strong>{g.edadAlCorte} años</strong> •{' '}
                      <strong>
                        {g.miembros.length} {g.miembros.length === 1 ? 'integrante' : 'integrantes'}
                      </strong>
                    </p>
                  </div>

                  {puedeEjecutarEn(g) && (!esGlobal && g.tipo === 'EGRESO' ? (
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[13px] font-bold shrink-0">
                      <ShieldAlert className="w-4 h-4" />
                      Requiere jefatura (Global)
                    </span>
                  ) : (
                    <div className="flex flex-col @xl/pases:flex-row items-stretch @xl/pases:items-end gap-2.5 min-w-0">
                      {g.unidadesDestino.length > 1 && (
                        <label className="flex flex-col gap-1 text-xs font-bold text-ink-muted min-w-0 @xl/pases:max-w-[280px]">
                        <span>Sección destino</span>
                        <select
                          value={destinoLote}
                          onChange={(e) =>
                            setDestinoPorCamada((prev) => ({
                              ...prev,
                              [g.key]: Number(e.target.value),
                            }))
                          }
                          className="w-full min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl border border-rule bg-surface text-[13px] font-bold text-ink outline-none"
                        >
                          {g.unidadesDestino.map((u) => (
                            <option key={u.id} value={u.id}>
                              {formatearNombreUnidadDestino(u, g.tipo)}
                            </option>
                          ))}
                        </select>
                        </label>
                      )}

                      <Button
                        type="button"
                        variant="tonal"
                        disabled={ejecutandoLote || g.miembros.every((m) => Boolean(m.solicitudPendiente))}
                        onClick={() => solicitarPaseCamada(g)}
                        size="sm"
                      >
                        {ejecutandoLote ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ArrowRightLeft className="w-4 h-4" />
                        )}
                        <span>
                          Pasar toda la camada {g.camada} ({g.miembros.filter((m) => !m.solicitudPendiente).length})
                        </span>
                      </Button>
                    </div>
                  ))}
                </div>

                {/* Integrantes de la Camada */}
                <div className="w-full overflow-x-auto">
                  <div className="divide-y divide-rule">
                    {g.miembros.map((c) => {
                    const enProceso = ejecutandoPaseId === c.asignacionId;
                    const destIndiv =
                      destinoIndividual[c.asignacionId] ??
                      destinoPorCamada[g.key] ??
                      g.unidadesDestino?.[0]?.id ??
                      '';
                    const fechaNacStr = c.usuario.fechaNacimiento
                      ? new Date(c.usuario.fechaNacimiento).toLocaleDateString('es-AR', {
                          timeZone: 'UTC',
                        })
                      : '';

                    return (
                      <div
                        key={c.asignacionId}
                        className="p-4 sm:px-5 flex flex-col @2xl/pases:flex-row @2xl/pases:items-center justify-between gap-3 hover:bg-paper-2 transition"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {onAbrirMiembro ? (
                              <button
                                type="button"
                                onClick={() => onAbrirMiembro(c.usuario.id)}
                                className="font-bold text-[15px] text-ink hover:text-brand hover:underline transition text-left cursor-pointer"
                                title="Abrir ficha y configurar pase detallado"
                              >
                                {c.usuario.apellido}, {c.usuario.nombre}
                              </button>
                            ) : (
                              <span className="font-bold text-[15px] text-ink">
                                {c.usuario.apellido}, {c.usuario.nombre}
                              </span>
                            )}
                            <span className="text-[13px] text-ink-muted">DNI {c.usuario.dni}</span>
                          </div>
                          <div className="text-[13px] text-ink-muted mt-1 flex items-center gap-2 flex-wrap">
                            <span>Nac.: {fechaNacStr}</span>
                            <span aria-hidden="true" className="text-ink-muted/50">/</span>
                            <span>
                              Edad actual: <strong>{c.edadActual ?? c.edad} años</strong>
                            </span>
                            <span aria-hidden="true" className="text-ink-muted/50">/</span>
                            <span className="text-brand font-semibold">
                              Edad de pase: {c.edad} años
                            </span>
                          </div>
                        </div>

                        {puedeEjecutarEn(g) && (c.solicitudPendiente ? (
                          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[13px] font-bold self-end @2xl/pases:self-center shrink-0">
                            <Clock className="w-4 h-4" />
                            Pendiente ({c.solicitudPendiente.unidadDestinoNombre})
                          </span>
                        ) : !esGlobal && g.tipo === 'EGRESO' ? (
                          <span className="text-[13px] font-semibold text-amber-700 dark:text-amber-300 self-end @2xl/pases:self-center shrink-0">
                            Requiere jefatura (Global)
                          </span>
                        ) : (
                          <div className="flex items-center justify-end gap-2 w-full min-w-0 @2xl/pases:w-auto @2xl/pases:self-center">
                            {g.unidadesDestino.length > 1 && (
                              <select
                                value={destIndiv}
                                onChange={(e) =>
                                  setDestinoIndividual((prev) => ({
                                    ...prev,
                                    [c.asignacionId]: Number(e.target.value),
                                  }))
                                }
                                className="flex-1 min-w-0 @2xl/pases:flex-initial @2xl/pases:max-w-[260px] min-h-[40px] px-3 py-1.5 rounded-xl border border-rule bg-paper-2 text-[13px] font-semibold text-ink-2 outline-none"
                              >
                                {g.unidadesDestino.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {formatearNombreUnidadDestino(u, g.tipo)}
                                  </option>
                                ))}
                              </select>
                            )}

                            <button
                              type="button"
                              disabled={enProceso || ejecutandoLote}
                              onClick={() =>
                                pedirConfirmacion(
                                  {
                                    titulo: 'Confirmar pase',
                                    mensaje: (
                                      <>
                                        ¿Pasar a <strong>{c.usuario?.nombre} {c.usuario?.apellido}</strong> a la sección elegida?
                                      </>
                                    ),
                                    impacto: 'El pase queda registrado en el historial; para revertirlo hay que hacer otro pase.',
                                    peligroso: false,
                                    textoConfirmar: 'Confirmar pase',
                                  },
                                  () => handlePasarIndividual(c, g),
                                )
                              }
                              className="shrink-0 whitespace-nowrap min-h-[40px] px-4 py-1.5 rounded-xl bg-paper-3 hover:bg-brand hover:text-brand-contrast text-ink-2 font-bold text-[13px] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {enProceso ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <ArrowRightLeft className="w-4 h-4" />
                              )}
                              <span>Pasar individual</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ModalConfirmacion
        abierto={camadaAConfirmar !== null}
        titulo={`Confirmar Pase de Camada ${camadaAConfirmar?.camada ?? ''}`}
        mensaje={
          camadaAConfirmar
            ? // Solo cuentan quienes no tienen ya una solicitud pendiente (el lote los excluye).
              `¿Confirmás pasar los ${camadaAConfirmar.miembros.filter((m) => !m.solicitudPendiente).length} integrante(s) de ${camadaAConfirmar.unidadActualNombre} hacia ${
                camadaAConfirmar.unidadesDestino.find(
                  (u) =>
                    u.id ===
                    Number(
                      destinoPorCamada[camadaAConfirmar.key] ??
                        camadaAConfirmar.unidadesDestino?.[0]?.id,
                    ),
                )?.nombre || camadaAConfirmar.ramaSugeridaNombre
              }?`
            : ''
        }
        tipo="confirmacion"
        textoConfirmar="Sí, ejecutar pase"
        textoCancelar="Cancelar"
        onCerrar={() => setCamadaAConfirmar(null)}
        onConfirmar={ejecutarPaseCamadaConfirmado}
      />
    </div>
  );
};
