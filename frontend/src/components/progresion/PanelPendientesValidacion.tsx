import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCheck, Clock, ExternalLink, Loader2, RefreshCw } from 'lucide-react';
import {
  actualizarAccionPropiaCarta,
  actualizarDesafioCarta,
  actualizarExperienciaRama,
  actualizarMetaRover,
  invalidarProgresionQueries,
  obtenerPendientesDetalleProgresion,
  type PendienteValidacionProgresionItem,
} from '../../services/progresion.service';
import { useConfirmar } from '../../hooks/useConfirmar';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { formatearFecha, traducirErrorAmigable } from '../../lib/formatters';
import { Button } from '../ui';

interface PanelPendientesValidacionProps {
  unidadId?: number;
  onAbrirMiembro: (usuarioId: number) => void;
}

const ETIQUETA_TIPO: Record<PendienteValidacionProgresionItem['tipo'], string> = {
  DESAFIO_CARTA: 'Desafío',
  ACCION_PROPIA: 'Acción propia',
  EXPERIENCIA: 'Experiencia',
  META_ROVER: 'Meta Rover',
};

async function validarItem(item: PendienteValidacionProgresionItem): Promise<void> {
  if (item.tipo === 'DESAFIO_CARTA' && item.cartaNumero && item.desafioCodigo) {
    await actualizarDesafioCarta(
      item.usuarioId,
      item.cartaNumero,
      item.desafioCodigo,
      { validado: true },
      item.mazo ?? 'SCOUT',
    );
    return;
  }
  if (item.tipo === 'ACCION_PROPIA') {
    await actualizarAccionPropiaCarta(item.usuarioId, item.id, { validado: true });
    return;
  }
  if (item.tipo === 'EXPERIENCIA') {
    await actualizarExperienciaRama(item.usuarioId, item.id, { validado: true });
    return;
  }
  if (item.tipo === 'META_ROVER') {
    await actualizarMetaRover(item.usuarioId, item.id, { validado: true });
  }
}

export const PanelPendientesValidacion: React.FC<PanelPendientesValidacionProps> = ({
  unidadId,
  onAbrirMiembro,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const [validandoKey, setValidandoKey] = useState<string | null>(null);
  const [validandoLote, setValidandoLote] = useState(false);

  const query = useQuery({
    queryKey: ['progresion-pendientes-detalle', unidadId ?? 'ALL'],
    queryFn: () => obtenerPendientesDetalleProgresion(unidadId),
    staleTime: 20_000,
  });

  const items = query.data ?? [];

  const handleValidarUno = async (item: PendienteValidacionProgresionItem) => {
    if (!isOnline) {
      mostrarToast('Necesitás conexión para validar progresión.', 'advertencia');
      return;
    }
    const key = `${item.tipo}-${item.id}`;
    setValidandoKey(key);
    try {
      await validarItem(item);
      invalidarProgresionQueries(queryClient);
      await query.refetch();
      mostrarToast(`Validado: ${item.nombre} ${item.apellido}.`, 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo validar este avance.'), 'error');
    } finally {
      setValidandoKey(null);
    }
  };

  const handleValidarTodos = () => {
    if (!isOnline) {
      mostrarToast('Necesitás conexión para validar progresión.', 'advertencia');
      return;
    }
    if (items.length === 0) return;
    pedirConfirmacion(
      {
        titulo: `Validar ${items.length} avances pendientes`,
        mensaje:
          'Se marcarán como validados todos los desafíos, acciones propias y experiencias listadas en esta bandeja.',
        textoConfirmar: 'Validar todos',
        peligroso: false,
        tipoImpacto: 'info',
      },
      async () => {
        setValidandoLote(true);
        let ok = 0;
        let errCount = 0;
        for (const item of items) {
          try {
            await validarItem(item);
            ok += 1;
          } catch {
            errCount += 1;
          }
        }
        invalidarProgresionQueries(queryClient);
        await query.refetch();
        setValidandoLote(false);
        if (errCount > 0) {
          mostrarToast(`Se validaron ${ok} avances. ${errCount} no pudieron procesarse.`, 'advertencia');
        } else {
          mostrarToast(`Se validaron ${ok} avances.`, 'exito');
        }
      },
    );
  };

  if (query.isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex items-center justify-center gap-2 text-ink-muted text-sm font-bold">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        <span>Cargando avances pendientes de validar…</span>
      </div>
    );
  }

  if (query.isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(query.error, 'No se pudo cargar la bandeja de validaciones.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void query.refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {dialogoConfirmacion}

      <div className="s-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
            <Clock className="w-4 h-4 text-brand" />
            <span>Bandeja de validación ({items.length})</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Validá desafíos, acciones propias y experiencias de toda tu sección en un solo toque.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => void query.refetch()}>
            <RefreshCw className="w-4 h-4" />
            <span>Actualizar</span>
          </Button>
          {items.length > 1 && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={validandoLote}
              disabled={validandoKey !== null}
              onClick={handleValidarTodos}
            >
              <CheckCheck className="w-4 h-4" />
              <span>Validar todos ({items.length})</span>
            </Button>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center space-y-1.5">
          <CheckCheck className="w-8 h-8 text-emerald-600 dark:text-emerald-400 mx-auto opacity-80" />
          <p className="text-base font-extrabold text-ink">¡Todo al día!</p>
          <p className="text-sm text-ink-muted">
            No hay desafíos, acciones propias ni experiencias esperando validación.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const key = `${item.tipo}-${item.id}`;
            const cargando = validandoKey === key || validandoLote;
            return (
              <article
                key={key}
                className="s-card rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-info">
                      {ETIQUETA_TIPO[item.tipo]}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAbrirMiembro(item.usuarioId)}
                      className="text-sm font-extrabold text-ink hover:text-brand inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>
                        {item.apellido}, {item.nombre}
                      </span>
                      <ExternalLink className="w-3 h-3 opacity-60" />
                    </button>
                    {item.unidadNombre && (
                      <span className="text-xs text-ink-muted font-semibold">{item.unidadNombre}</span>
                    )}
                    <span className="text-xs text-ink-muted">· {formatearFecha(item.fecha)}</span>
                  </div>
                  <p className="text-sm font-semibold text-ink-2">{item.titulo}</p>
                  <p className="text-xs text-ink-muted">{item.subtitulo}</p>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={cargando}
                  disabled={validandoKey !== null && validandoKey !== key}
                  onClick={() => void handleValidarUno(item)}
                  className="shrink-0"
                >
                  <Check className="w-4 h-4" />
                  <span>Validar</span>
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
