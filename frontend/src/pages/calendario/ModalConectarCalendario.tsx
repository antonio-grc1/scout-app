import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Cake,
  Calendar,
  Check,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Info,
  Link2,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Tent,
  Ticket,
  Trash2,
} from 'lucide-react';
import { Drawer } from '../../components/ui';
import { useConfirmar } from '../../hooks/useConfirmar';
import { traducirErrorAmigable } from '../../lib/formatters';
import {
  activarSuscripcionCalendario,
  actualizarSuscripcionCalendario,
  obtenerSuscripcionCalendario,
  revocarSuscripcionCalendario,
  type CategoriaFeedCalendario,
} from '../../services/calendario.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';

export interface ModalConectarCalendarioProps {
  abierto: boolean;
  onCerrar: () => void;
  onDescargarMesIcs: () => void;
  tieneItemsMes: boolean;
}

const OPCIONES_CATEGORIAS: readonly {
  id: CategoriaFeedCalendario;
  label: string;
  detalle: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'ACTIVIDAD',
    label: 'Actividades del grupo y rama',
    detalle: 'Reuniones especiales, salidas, ceremonias y reuniones de familias',
    icon: <Calendar className="w-4 h-4 text-brand shrink-0" />,
  },
  {
    id: 'CAMPAMENTO',
    label: 'Campamentos y fechas límite',
    detalle: 'Fechas de campamentos publicados y plazo de confirmación',
    icon: <Tent className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />,
  },
  {
    id: 'EVENTO',
    label: 'Eventos económicos',
    detalle: 'Jornadas de recaudación, ferias y entregas',
    icon: <Ticket className="w-4 h-4 text-violet-600 dark:text-violet-400 shrink-0" />,
  },
  {
    id: 'CUMPLEANOS',
    label: 'Cumpleaños',
    detalle: 'Cumpleaños visibles según tu configuración personal de cumpleaños',
    icon: <Cake className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0" />,
  },
  {
    id: 'VENCIMIENTO_CUOTA',
    label: 'Vencimientos de cuotas',
    detalle: 'Fechas de vencimiento de cuotas (opcional)',
    icon: <CreditCard className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />,
  },
];

export const ModalConectarCalendario: React.FC<ModalConectarCalendarioProps> = ({
  abierto,
  onCerrar,
  onDescargarMesIcs,
  tieneItemsMes,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const [procesando, setProcesando] = useState<'activar' | 'regenerar' | 'revocar' | 'filtros' | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [categoriasLocales, setCategoriasLocales] = useState<CategoriaFeedCalendario[]>([
    'ACTIVIDAD',
    'CAMPAMENTO',
    'EVENTO',
  ]);

  const suscripcionQuery = useQuery({
    queryKey: ['calendario-suscripcion'],
    enabled: abierto,
    staleTime: 60_000,
    queryFn: obtenerSuscripcionCalendario,
  });

  const data = suscripcionQuery.data;

  useEffect(() => {
    if (data?.categorias) {
      setCategoriasLocales(data.categorias);
    }
  }, [data?.categorias]);

  const opcionesVisibles = OPCIONES_CATEGORIAS.filter((op) => {
    if (op.id === 'CUMPLEANOS' && data && !data.puedeVerCumpleanos) return false;
    if (op.id === 'EVENTO' && data && !data.puedeVerEventos) return false;
    if (op.id === 'VENCIMIENTO_CUOTA' && data && !data.puedeVerVencimientos) return false;
    return true;
  });

  const handleToggleCategoria = async (cat: CategoriaFeedCalendario) => {
    const yaEsta = categoriasLocales.includes(cat);
    const siguientes = yaEsta
      ? categoriasLocales.filter((c) => c !== cat)
      : [...categoriasLocales, cat];

    if (siguientes.length === 0) {
      mostrarToast('Dejá al menos un tipo de evento seleccionado.', 'advertencia');
      return;
    }

    setCategoriasLocales(siguientes);

    if (!data?.activo) return;
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para actualizar las preferencias.', 'advertencia');
      setCategoriasLocales(data.categorias);
      return;
    }

    setProcesando('filtros');
    try {
      const actualizada = await actualizarSuscripcionCalendario(siguientes);
      queryClient.setQueryData(['calendario-suscripcion'], actualizada);
      mostrarToast('Preferencias actualizadas (tu enlace sigue siendo el mismo).');
    } catch (err) {
      setCategoriasLocales(data.categorias);
      mostrarToast(traducirErrorAmigable(err, 'No se pudieron guardar las preferencias.'), 'error');
    } finally {
      setProcesando(null);
    }
  };

  const handleActivar = async (regenerar: boolean) => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para gestionar tu suscripción.', 'advertencia');
      return;
    }
    setProcesando(regenerar ? 'regenerar' : 'activar');
    try {
      const nueva = await activarSuscripcionCalendario({
        regenerar,
        categorias: categoriasLocales,
      });
      queryClient.setQueryData(['calendario-suscripcion'], nueva);
      mostrarToast(
        regenerar
          ? 'Enlace regenerado. El enlace anterior dejó de funcionar.'
          : 'Enlace personal de calendario activado.',
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo generar el enlace.'), 'error');
    } finally {
      setProcesando(null);
    }
  };

  const handleConfirmarRegenerar = () => {
    pedirConfirmacion(
      {
        titulo: 'Regenerar enlace de calendario',
        mensaje:
          'El enlace anterior dejará de actualizarse en Google Calendar u otras apps y tendrás que suscribir el nuevo.',
        textoConfirmar: 'Regenerar enlace',
        tipoImpacto: 'warn',
      },
      () => handleActivar(true),
    );
  };

  const handleConfirmarRevocar = () => {
    pedirConfirmacion(
      {
        titulo: 'Desactivar suscripción de calendario',
        mensaje:
          'Tu enlace dejará de responder y tu calendario externo no recibirá nuevas actualizaciones hasta que lo vuelvas a activar.',
        textoConfirmar: 'Desactivar enlace',
        tipoImpacto: 'danger',
      },
      async () => {
        if (!isOnline) {
          mostrarToast('Sin conexión. Conectate para desactivar el enlace.', 'advertencia');
          return;
        }
        setProcesando('revocar');
        try {
          const revocada = await revocarSuscripcionCalendario();
          queryClient.setQueryData(['calendario-suscripcion'], revocada);
          mostrarToast('Suscripción desactivada.');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err, 'No se pudo desactivar el enlace.'), 'error');
        } finally {
          setProcesando(null);
        }
      },
    );
  };

  const handleCopiarUrl = async () => {
    if (!data?.url) return;
    try {
      await navigator.clipboard.writeText(data.url);
      setCopiado(true);
      mostrarToast('Enlace copiado al portapapeles.');
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      mostrarToast('No se pudo copiar automáticamente; seleccioná el enlace manualmente.', 'advertencia');
    }
  };

  const bloqueSelectorCategorias = (
    <div className="s-panel rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-ink">
          ¿Qué eventos querés sincronizar?
        </span>
        {procesando === 'filtros' && <Loader2 className="w-3.5 h-3.5 animate-spin text-brand" />}
      </div>
      <div className="space-y-2">
        {opcionesVisibles.map((op) => {
          const marcado = categoriasLocales.includes(op.id);
          return (
            <label
              key={op.id}
              className={`flex items-start gap-2.5 p-2 rounded-xl border transition cursor-pointer ${
                marcado
                  ? 'bg-surface border-brand/35'
                  : 'bg-paper/60 border-rule hover:bg-surface/80'
              }`}
            >
              <input
                type="checkbox"
                checked={marcado}
                disabled={procesando !== null}
                onChange={() => void handleToggleCategoria(op.id)}
                className="mt-0.5 w-4 h-4 rounded accent-brand shrink-0 cursor-pointer"
              />
              <span className="mt-0.5 shrink-0">{op.icon}</span>
              <span className="min-w-0">
                <span className="block text-xs font-bold text-ink">{op.label}</span>
                <span className="block text-[11px] text-ink-muted leading-snug">{op.detalle}</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      {dialogoConfirmacion}
      <Drawer
        abierto={abierto}
        onCerrar={onCerrar}
        titulo="Conectar con Google Calendar"
        subtitulo="Elegí qué eventos sincronizar con tu calendario personal"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!tieneItemsMes}
              onClick={onDescargarMesIcs}
              className="text-xs font-bold text-ink-muted hover:text-brand inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar solo este mes (.ics)</span>
            </button>
            <button
              type="button"
              onClick={onCerrar}
              className="s-btn-ghost min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[10px] text-xs sm:text-sm cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {suscripcionQuery.isPending ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
              <Loader2 className="w-5 h-5 animate-spin text-brand" />
              <span className="text-sm font-semibold">Consultando tu enlace de suscripción…</span>
            </div>
          ) : suscripcionQuery.isError ? (
            <div className="s-panel rounded-xl p-4 text-center space-y-2.5">
              <p className="text-sm font-semibold text-ink-2">
                {traducirErrorAmigable(
                  suscripcionQuery.error,
                  'No se pudo consultar el estado de la suscripción.',
                )}
              </p>
              <button
                type="button"
                onClick={() => void suscripcionQuery.refetch()}
                className="s-btn-sec min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                Reintentar
              </button>
            </div>
          ) : !data?.activo ? (
            <div className="space-y-4">
              <div className="s-panel rounded-2xl p-4 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-brand/12 text-brand flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-extrabold text-ink">
                    Recibí el calendario scout en tu celular
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Elegí abajo qué categorías querés sincronizar y activá tu enlace personal para{' '}
                    <strong>Google Calendar</strong>, <strong>Apple Calendar</strong> u{' '}
                    <strong>Outlook</strong>.
                  </p>
                </div>
              </div>

              {bloqueSelectorCategorias}

              <button
                type="button"
                disabled={procesando !== null}
                onClick={() => void handleActivar(false)}
                className="s-btn-brand w-full min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {procesando === 'activar' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
                <span>Activar enlace para Google Calendar</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Selector vivo de categorías (no cambia la URL) */}
              {bloqueSelectorCategorias}

              {/* Botones directos de suscripción */}
              <div className="space-y-2.5">
                {data.urlGoogleCalendar && (
                  <a
                    href={data.urlGoogleCalendar}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="s-btn-brand w-full min-h-[46px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Calendar className="w-4 h-4 shrink-0" />
                    <span>Suscribir en Google Calendar</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-85" />
                  </a>
                )}

                {data.urlWebcal && (
                  <a
                    href={data.urlWebcal}
                    className="s-btn-sec w-full min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Link2 className="w-4 h-4 text-brand shrink-0" />
                    <span>Abrir en Apple Calendar / Outlook</span>
                  </a>
                )}
              </div>

              {/* URL copiable para carga manual */}
              {data.url && (
                <div className="s-panel rounded-xl p-3.5 space-y-2">
                  <label
                    htmlFor="url-suscripcion-calendario"
                    className="block text-xs font-extrabold text-ink"
                  >
                    Enlace iCal personal (para agregar desde URL)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="url-suscripcion-calendario"
                      type="text"
                      readOnly
                      value={data.url}
                      onFocus={(e) => e.currentTarget.select()}
                      className="s-input flex-1 min-w-0 px-3 py-2 rounded-xl text-xs font-mono text-ink-2"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopiarUrl()}
                      className="s-btn-sec min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      {copiado ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-brand" />
                      )}
                      <span>{copiado ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Si el botón directo no se abre desde tu celular, copiá el enlace y en{' '}
                    <strong>calendar.google.com</strong> (desde el navegador) andá a{' '}
                    <em>Otros calendarios → + → Desde URL</em>.
                  </p>
                </div>
              )}

              {/* Aclaración clara sobre frecuencia y privacidad */}
              <div className="s-panel rounded-xl p-3.5 space-y-2 text-xs text-ink-muted">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Google Calendar actualiza los calendarios suscriptos automáticamente cada{' '}
                    <strong>12 a 24 horas</strong>. Si cambiás las categorías arriba, se actualiza
                    solo sin volver a suscribir. Para agendar un evento <strong>al instante</strong>,
                    usá el botón <strong>Google Calendar</strong> dentro de cada evento.
                  </p>
                </div>
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    Este enlace es personal. Si lo compartiste por error, podés regenerarlo o
                    desactivarlo en cualquier momento.
                  </p>
                </div>
              </div>

              {/* Acciones de seguridad */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={procesando !== null}
                  onClick={handleConfirmarRegenerar}
                  className="s-btn-sec min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {procesando === 'regenerar' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>Regenerar enlace</span>
                </button>
                <button
                  type="button"
                  disabled={procesando !== null}
                  onClick={handleConfirmarRevocar}
                  className="min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 border border-rose-200 dark:border-rose-900 cursor-pointer disabled:opacity-50"
                >
                  {procesando === 'revocar' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Desactivar</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </Drawer>
    </>
  );
};
