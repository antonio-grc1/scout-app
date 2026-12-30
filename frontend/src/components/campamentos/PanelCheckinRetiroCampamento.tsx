import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  LogIn,
  LogOut,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import {
  encolarOperacionOffline,
  useColaOperacionesOfflineStore,
} from '../../core/offline/colaOperacionesOffline';
import { invalidarCampamentosQueries } from '../../hooks/useCampamentos';
import { useHtml5QrScanner } from '../../hooks/useHtml5QrScanner';
import {
  extraerAutorizadosRetiro,
  extraerAvisosRetiro,
} from '../../lib/autorizadosRetiro';
import {
  esErrorOffline,
  formatearFechaHora,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  registrarCheckinCampamento,
  registrarRetiroCampamento,
  type CampamentoInscripcionDetalle,
} from '../../services/campamentos.service';
import { useCicloActivo } from '../../store/cicloStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { Button, Input } from '../ui';

export interface PanelCheckinRetiroCampamentoProps {
  campamentoId: number;
  inscripciones: CampamentoInscripcionDetalle[];
}

type FiltroCampo = 'TODOS' | 'SIN_CHECKIN' | 'PENDIENTE_RETIRO' | 'RETIRADOS';

const QR_CONTAINER_ID = 'qr-campamento-checkin-reader';

export const PanelCheckinRetiroCampamento: React.FC<PanelCheckinRetiroCampamentoProps> = ({
  campamentoId,
  inscripciones,
}) => {
  const caps = useCapabilities();
  const { esHistorico } = useCicloActivo();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const colaOfflineItems = useColaOperacionesOfflineStore((s) => s.items);
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const puedeEditar = caps.canEditCampamentos && !esHistorico;

  const [filtro, setFiltro] = useState<FiltroCampo>('TODOS');
  const [busqueda, setBusqueda] = useState('');
  const [escanerAbierto, setEscanerAbierto] = useState(false);
  const [procesandoId, setProcesandoId] = useState<number | null>(null);
  const [retiroAbiertoId, setRetiroAbiertoId] = useState<number | null>(null);
  const [manualNombre, setManualNombre] = useState('');
  const [manualDni, setManualDni] = useState('');
  const [manualVinculo, setManualVinculo] = useState('');

  const confirmados = useMemo(
    () => inscripciones.filter((i) => i.estado === 'CONFIRMADO'),
    [inscripciones],
  );

  const resumen = useMemo(() => {
    const total = confirmados.length;
    const conCheckin = confirmados.filter((i) => Boolean(i.checkinSalidaAt)).length;
    const retirados = confirmados.filter((i) => Boolean(i.retiroAt)).length;
    const enCampamento = confirmados.filter((i) => Boolean(i.checkinSalidaAt) && !i.retiroAt).length;
    return { total, conCheckin, enCampamento, retirados };
  }, [confirmados]);

  const filtrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return confirmados.filter((ins) => {
      if (filtro === 'SIN_CHECKIN' && ins.checkinSalidaAt) return false;
      if (filtro === 'PENDIENTE_RETIRO' && (!ins.checkinSalidaAt || ins.retiroAt)) return false;
      if (filtro === 'RETIRADOS' && !ins.retiroAt) return false;
      if (!q) return true;
      return normalizarTextoBusqueda(
        `${ins.usuario.apellido} ${ins.usuario.nombre} ${ins.usuario.dni ?? ''} ${ins.usuario.unidadNombre ?? ''}`,
      ).includes(q);
    });
  }, [confirmados, filtro, busqueda]);

  const handleScanDecode = (texto: string) => {
    const limpio = texto.trim();
    if (!limpio) return;
    // Soporta patrón futuro de credencial SCOUT_ID:<usuarioId>:<firma> o DNI numérico
    const matchCredencial = limpio.match(/^SCOUT_ID:(\d+):/i);
    let encontrado: CampamentoInscripcionDetalle | undefined;
    if (matchCredencial) {
      const uid = Number(matchCredencial[1]);
      encontrado = confirmados.find((i) => i.usuarioId === uid);
    } else {
      const soloDigitos = limpio.replace(/\D/g, '');
      if (soloDigitos.length >= 6) {
        encontrado = confirmados.find(
          (i) => (i.usuario.dni ?? '').replace(/\D/g, '') === soloDigitos,
        );
      }
    }

    if (encontrado) {
      setBusqueda(encontrado.usuario.dni ?? encontrado.usuario.apellido);
      setEscanerAbierto(false);
      mostrarToast(
        `Encontrado: ${encontrado.usuario.apellido}, ${encontrado.usuario.nombre}`,
        'exito',
      );
    } else {
      mostrarToast('El código escaneado no corresponde a un confirmado de este campamento.', 'advertencia');
    }
  };

  const { iniciandoCamara, errorCamara } = useHtml5QrScanner({
    containerId: QR_CONTAINER_ID,
    activo: escanerAbierto,
    onDecode: handleScanDecode,
    mensajeErrorCamara: 'No se pudo acceder a la cámara para leer el QR.',
  });

  const pendientesOfflinePorUsuario = useMemo(() => {
    const mapa = new Map<number, { checkin: boolean; retiro: boolean }>();
    for (const item of colaOfflineItems) {
      if (item.errorRechazo) continue;
      if (Number(item.payload.campamentoId) !== campamentoId) continue;
      const uid = Number(item.payload.usuarioId);
      const actual = mapa.get(uid) ?? { checkin: false, retiro: false };
      if (item.tipo === 'CAMPAMENTO_CHECKIN') actual.checkin = true;
      if (item.tipo === 'CAMPAMENTO_RETIRO') actual.retiro = true;
      mapa.set(uid, actual);
    }
    return mapa;
  }, [colaOfflineItems, campamentoId]);

  const handleToggleCheckin = async (ins: CampamentoInscripcionDetalle, presente: boolean) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      await encolarOperacionOffline({
        tipo: 'CAMPAMENTO_CHECKIN',
        claveUnica: `checkin:${campamentoId}:${ins.usuarioId}`,
        etiqueta: `Check-in ${ins.usuario.nombre} ${ins.usuario.apellido}`,
        payload: { campamentoId, usuarioId: ins.usuarioId, presente },
      });
      mostrarToast('Guardado sin señal: se enviará al volver la conexión.', 'advertencia');
      return;
    }
    setProcesandoId(ins.usuarioId);
    try {
      await registrarCheckinCampamento(campamentoId, ins.usuarioId, presente);
      await invalidarCampamentosQueries(queryClient);
      mostrarToast(
        presente
          ? `Check-in registrado para ${ins.usuario.nombre} ${ins.usuario.apellido}.`
          : `Check-in quitado para ${ins.usuario.nombre} ${ins.usuario.apellido}.`,
        'exito',
      );
    } catch (err) {
      if (esErrorOffline(err)) {
        await encolarOperacionOffline({
          tipo: 'CAMPAMENTO_CHECKIN',
          claveUnica: `checkin:${campamentoId}:${ins.usuarioId}`,
          etiqueta: `Check-in ${ins.usuario.nombre} ${ins.usuario.apellido}`,
          payload: { campamentoId, usuarioId: ins.usuarioId, presente },
        });
        mostrarToast('Guardado sin señal: se enviará al volver la conexión.', 'advertencia');
      } else {
        mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el check-in.'), 'error');
      }
    } finally {
      setProcesandoId(null);
    }
  };

  const handleRegistrarRetiro = async (
    ins: CampamentoInscripcionDetalle,
    payload: {
      retirado: boolean;
      responsableNombre?: string | null;
      responsableDni?: string | null;
      responsableVinculo?: string | null;
      verificadoAutorizado?: boolean;
    },
  ) => {
    if (!puedeEditar) return;
    if (!isOnline) {
      await encolarOperacionOffline({
        tipo: 'CAMPAMENTO_RETIRO',
        claveUnica: `retiro:${campamentoId}:${ins.usuarioId}`,
        etiqueta: `Retiro ${ins.usuario.nombre} ${ins.usuario.apellido}`,
        payload: { campamentoId, usuarioId: ins.usuarioId, ...payload },
      });
      setRetiroAbiertoId(null);
      setManualNombre('');
      setManualDni('');
      setManualVinculo('');
      mostrarToast('Guardado sin señal: se enviará al volver la conexión.', 'advertencia');
      return;
    }
    setProcesandoId(ins.usuarioId);
    try {
      await registrarRetiroCampamento(campamentoId, ins.usuarioId, payload);
      await invalidarCampamentosQueries(queryClient);
      setRetiroAbiertoId(null);
      setManualNombre('');
      setManualDni('');
      setManualVinculo('');
      mostrarToast(
        payload.retirado
          ? `Retiro registrado para ${ins.usuario.nombre} ${ins.usuario.apellido}.`
          : `Retiro revertido para ${ins.usuario.nombre} ${ins.usuario.apellido}.`,
        'exito',
      );
    } catch (err) {
      if (esErrorOffline(err)) {
        await encolarOperacionOffline({
          tipo: 'CAMPAMENTO_RETIRO',
          claveUnica: `retiro:${campamentoId}:${ins.usuarioId}`,
          etiqueta: `Retiro ${ins.usuario.nombre} ${ins.usuario.apellido}`,
          payload: { campamentoId, usuarioId: ins.usuarioId, ...payload },
        });
        setRetiroAbiertoId(null);
        setManualNombre('');
        setManualDni('');
        setManualVinculo('');
        mostrarToast('Guardado sin señal: se enviará al volver la conexión.', 'advertencia');
      } else {
        mostrarToast(traducirErrorAmigable(err, 'No se pudo registrar el retiro.'), 'error');
      }
    } finally {
      setProcesandoId(null);
    }
  };

  if (confirmados.length === 0) {
    return (
      <div className="s-panel rounded-2xl p-8 text-center space-y-1.5">
        <p className="text-sm font-bold text-ink">Todavía no hay confirmados</p>
        <p className="text-xs text-ink-muted">
          El check-in de salida y el registro de retiro se habilitan para las personas confirmadas.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Confirmados</div>
          <div className="text-xl font-extrabold s-tabular text-ink">{resumen.total}</div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Check-in salida</div>
          <div className="text-xl font-extrabold s-tabular text-emerald-600 dark:text-emerald-400">
            {resumen.conCheckin}
          </div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">En campamento</div>
          <div className="text-xl font-extrabold s-tabular text-amber-600 dark:text-amber-400">
            {resumen.enCampamento}
          </div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Retirados</div>
          <div className="text-xl font-extrabold s-tabular text-brand">{resumen.retirados}</div>
        </div>
      </div>

      {/* Filtros, buscador y QR */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'TODOS', label: `Todos (${resumen.total})` },
              { id: 'SIN_CHECKIN', label: `Sin check-in (${resumen.total - resumen.conCheckin})` },
              { id: 'PENDIENTE_RETIRO', label: `Sin retirar (${resumen.enCampamento})` },
              { id: 'RETIRADOS', label: `Retirados (${resumen.retirados})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltro(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                filtro === f.id
                  ? 'bg-brand text-brand-contrast border-brand'
                  : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre o DNI…"
              className="s-input w-full pl-9 pr-8 py-2 rounded-xl text-sm"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <Button
            type="button"
            variant={escanerAbierto ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setEscanerAbierto((v) => !v)}
          >
            <Camera className="w-4 h-4" />
            <span>{escanerAbierto ? 'Cerrar QR' : 'Escanear QR'}</span>
          </Button>
        </div>

        {escanerAbierto && (
          <div className="s-panel rounded-2xl p-3 space-y-2">
            <div id={QR_CONTAINER_ID} className="w-full max-w-sm mx-auto rounded-xl overflow-hidden" />
            {iniciandoCamara && (
              <p className="text-xs text-center text-ink-muted">Iniciando cámara…</p>
            )}
            {errorCamara && (
              <p className="text-xs text-center text-rose-600 dark:text-rose-400 font-semibold">
                {errorCamara}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Lista de confirmados */}
      <div className="space-y-2.5">
        {filtrados.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">
            No hay confirmados para este filtro.
          </p>
        ) : (
          filtrados.map((ins) => {
            const ocupado = procesandoId === ins.usuarioId;
            const autorizados = extraerAutorizadosRetiro(
              ins.usuario.datosFijosJson,
              ins.usuario.snapshotLegajo,
            );
            const avisosRetiro = extraerAvisosRetiro(
              ins.usuario.datosFijosJson,
              ins.usuario.snapshotLegajo,
            );
            const retiroAbierto = retiroAbiertoId === ins.usuarioId;

            return (
              <div key={ins.id} className="s-panel rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-ink">
                      {ins.usuario.apellido}, {ins.usuario.nombre}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {ins.usuario.dni ? `DNI ${ins.usuario.dni}` : ''}
                      {ins.usuario.unidadNombre
                        ? `${ins.usuario.dni ? ' · ' : ''}${ins.usuario.unidadNombre}`
                        : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {(pendientesOfflinePorUsuario.get(ins.usuarioId)?.checkin ||
                      pendientesOfflinePorUsuario.get(ins.usuarioId)?.retiro) && (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-warn">
                        Pendiente de envío
                      </span>
                    )}
                    {ins.checkinSalidaAt ? (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-ok inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Subió {formatearFechaHora(ins.checkinSalidaAt)}</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-paper-2 border border-rule text-ink-muted">
                        Sin check-in
                      </span>
                    )}

                    {avisosRetiro.aclaracionesTenenciaGuarda && (
                  <div className="rounded-xl px-3 py-2 text-xs font-bold bg-rose-500/10 border border-rose-500/35 text-rose-800 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <div>
                      <span className="block uppercase tracking-wide text-[10.5px]">
                        Aclaración de tenencia / guarda
                      </span>
                      <span className="font-semibold">{avisosRetiro.aclaracionesTenenciaGuarda}</span>
                    </div>
                  </div>
                )}

                {avisosRetiro.autorizaRetirarseSolo !== null && (
                  <div className="text-xs font-semibold text-ink-2 px-0.5">
                    {avisosRetiro.autorizaRetirarseSolo
                      ? 'Autorizado/a en legajo a retirarse solo/a.'
                      : 'NO autorizado/a en legajo a retirarse solo/a.'}
                  </div>
                )}

                {ins.retiroAt && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-bold inline-flex items-center gap-1 ${
                          ins.retiroVerificadoAutorizado ? 's-badge-info' : 's-badge-warn'
                        }`}
                      >
                        {ins.retiroVerificadoAutorizado ? (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        <span>Retirado</span>
                      </span>
                    )}
                  </div>
                </div>

                {avisosRetiro.aclaracionesTenenciaGuarda && (
                  <div className="rounded-xl px-3 py-2 text-xs font-bold bg-rose-500/10 border border-rose-500/35 text-rose-800 dark:text-rose-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                    <div>
                      <span className="block uppercase tracking-wide text-[10.5px]">
                        Aclaración de tenencia / guarda
                      </span>
                      <span className="font-semibold">{avisosRetiro.aclaracionesTenenciaGuarda}</span>
                    </div>
                  </div>
                )}

                {avisosRetiro.autorizaRetirarseSolo !== null && (
                  <div className="text-xs font-semibold text-ink-2 px-0.5">
                    {avisosRetiro.autorizaRetirarseSolo
                      ? 'Autorizado/a en legajo a retirarse solo/a.'
                      : 'NO autorizado/a en legajo a retirarse solo/a.'}
                  </div>
                )}

                {ins.retiroAt && (
                  <div className="text-xs bg-paper-2 rounded-xl px-3 py-2 border border-rule text-ink-2">
                    <span className="font-bold">Retirado por:</span>{' '}
                    {ins.retiroResponsableNombre || '—'}
                    {ins.retiroResponsableVinculo ? ` (${ins.retiroResponsableVinculo})` : ''}
                    {ins.retiroResponsableDni ? ` · DNI ${ins.retiroResponsableDni}` : ''} ·{' '}
                    {formatearFechaHora(ins.retiroAt)}
                    {!ins.retiroVerificadoAutorizado && (
                      <span className="block text-amber-700 dark:text-amber-400 font-bold mt-0.5">
                        Persona no figuraba en la lista de autorizados del legajo.
                      </span>
                    )}
                  </div>
                )}

                {puedeEditar && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-rule">
                    {!ins.checkinSalidaAt ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        loading={ocupado}
                        onClick={() => void handleToggleCheckin(ins, true)}
                      >
                        <LogIn className="w-4 h-4 text-emerald-600" />
                        <span>Check-in salida</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={ocupado}
                        onClick={() => void handleToggleCheckin(ins, false)}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Quitar check-in</span>
                      </Button>
                    )}

                    {!ins.retiroAt ? (
                      <Button
                        type="button"
                        variant={retiroAbierto ? 'primary' : 'secondary'}
                        size="sm"
                        disabled={ocupado}
                        onClick={() => {
                          setRetiroAbiertoId(retiroAbierto ? null : ins.usuarioId);
                          setManualNombre('');
                          setManualDni('');
                          setManualVinculo('');
                        }}
                      >
                        <LogOut className="w-4 h-4 text-brand" />
                        <span>{retiroAbierto ? 'Cancelar retiro' : 'Registrar retiro'}</span>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={ocupado}
                        onClick={() => void handleRegistrarRetiro(ins, { retirado: false })}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Revertir retiro</span>
                      </Button>
                    )}
                  </div>
                )}

                {retiroAbierto && puedeEditar && (
                  <div className="rounded-xl bg-surface border border-rule p-3 space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-xs font-extrabold text-ink flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>Autorizados en el legajo (1 toque)</span>
                      </div>
                      {autorizados.length === 0 ? (
                        <p className="text-xs text-ink-muted">
                          No hay personas autorizadas cargadas en la ficha de este protagonista.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {autorizados.map((aut, idx) => (
                            <button
                              key={`${ins.id}-aut-${idx}`}
                              type="button"
                              disabled={ocupado}
                              onClick={() =>
                                void handleRegistrarRetiro(ins, {
                                  retirado: true,
                                  responsableNombre: aut.nombre,
                                  responsableDni: aut.dni,
                                  responsableVinculo: aut.vinculo,
                                  verificadoAutorizado: true,
                                })
                              }
                              className="p-2.5 rounded-xl bg-paper-2 border border-rule hover:border-brand text-left transition-colors cursor-pointer disabled:opacity-60"
                            >
                              <div className="text-xs font-extrabold text-ink">{aut.nombre}</div>
                              <div className="text-[11px] text-ink-muted">
                                {aut.vinculo}
                                {aut.dni ? ` · DNI ${aut.dni}` : ''}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-2 border-t border-rule space-y-2">
                      <div className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Otra persona no listada en legajo</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Input
                          label="Nombre completo"
                          value={manualNombre}
                          onChange={(e) => setManualNombre(e.target.value)}
                          placeholder="Ej: Juan Pérez"
                        />
                        <Input
                          label="DNI (opc.)"
                          value={manualDni}
                          onChange={(e) => setManualDni(e.target.value)}
                          placeholder="12345678"
                        />
                        <Input
                          label="Vínculo (opc.)"
                          value={manualVinculo}
                          onChange={(e) => setManualVinculo(e.target.value)}
                          placeholder="Tío, vecino…"
                        />
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={ocupado}
                          disabled={manualNombre.trim().length < 2}
                          onClick={() =>
                            void handleRegistrarRetiro(ins, {
                              retirado: true,
                              responsableNombre: manualNombre.trim(),
                              responsableDni: manualDni.trim() || null,
                              responsableVinculo: manualVinculo.trim() || null,
                              verificadoAutorizado: false,
                            })
                          }
                        >
                          Registrar retiro manual
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
