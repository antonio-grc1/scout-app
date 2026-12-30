import React, { useEffect, useMemo, useState } from 'react';
import { useOfflineStore } from '../store/offlineStore';
import { useAuthStore } from '../store/authStore';
import { useAsistenciaPendienteStore } from '../core/offline/asistenciaPendiente';
import {
  descartarOperacionOffline,
  useColaOperacionesOfflineStore,
} from '../core/offline/colaOperacionesOffline';
import { listarBorradoresLegajoLocales } from '../core/offline/campamentoSync';
import { formatearFechaHora } from '../lib/formatters';
import { obtenerUltimoTimestampCache } from '../lib/offlineCache';
import { AlertTriangle, WifiOff, CheckCircle2, RefreshCw, X } from 'lucide-react';

export const BannerOffline: React.FC = () => {
  const {
    isOnline,
    isUsingCache,
    lastCachedAt,
    conexionRestablecida,
  } = useOfflineStore();
  const usuarioId = useAuthStore((s) => s.usuario?.id ?? null);
  const asistenciasItems = useAsistenciaPendienteStore((s) => s.items);
  const opsOfflineItems = useColaOperacionesOfflineStore((s) => s.items);
  const asistenciasPendientes = useMemo(
    () =>
      usuarioId === null
        ? 0
        : asistenciasItems.filter((p) => p.ownerUserId === usuarioId && !p.problema).length,
    [asistenciasItems, usuarioId],
  );
  const opsOfflinePendientes = useMemo(
    () =>
      usuarioId === null
        ? 0
        : opsOfflineItems.filter((p) => p.ownerUserId === usuarioId && !p.errorRechazo).length,
    [opsOfflineItems, usuarioId],
  );
  const opsOfflineConError = useMemo(
    () =>
      usuarioId === null
        ? []
        : opsOfflineItems.filter((p) => p.ownerUserId === usuarioId && Boolean(p.errorRechazo)),
    [opsOfflineItems, usuarioId],
  );
  const [borradoresPendientes, setBorradoresPendientes] = useState(0);

  useEffect(() => {
    if (!conexionRestablecida || usuarioId === null) {
      setBorradoresPendientes(0);
      return;
    }
    let activo = true;
    void listarBorradoresLegajoLocales(usuarioId)
      .then((lista) => {
        if (activo) setBorradoresPendientes(lista.length);
      })
      .catch(() => {
        if (activo) setBorradoresPendientes(0);
      });
    return () => {
      activo = false;
    };
  }, [conexionRestablecida, usuarioId]);

  if (conexionRestablecida) {
    const totalPendientes = asistenciasPendientes + borradoresPendientes + opsOfflinePendientes;
    if (totalPendientes > 0) {
      return (
        <div
          role="status"
          aria-live="polite"
          className="s-badge-warn min-h-[36px] text-[13px] font-semibold px-4 py-1.5 flex items-center justify-center gap-2 border-x-0 border-t-0"
        >
          <RefreshCw className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
          <span className="truncate">
            ¡Conexión restablecida! Sincronizando cambios pendientes ({totalPendientes})…
          </span>
        </div>
      );
    }

    return (
      <div
        role="status"
        aria-live="polite"
        className="s-badge-ok min-h-[36px] text-[13px] font-semibold px-4 py-1.5 flex items-center justify-center gap-2 border-x-0 border-t-0"
      >
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="truncate">¡Conexión restablecida! El sistema está sincronizado.</span>
      </div>
    );
  }

  if (!isOnline || isUsingCache) {
    const timestampEfectivo = lastCachedAt || obtenerUltimoTimestampCache();
    const textoFecha = timestampEfectivo
      ? formatearFechaHora(new Date(timestampEfectivo).toISOString())
      : null;

    return (
      <div
        role="status"
        aria-live="polite"
        className="s-badge-warn min-h-[36px] text-[13px] font-medium px-4 py-1.5 flex items-center justify-center gap-2 border-x-0 border-t-0"
      >
        <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="truncate">
          <strong>Sin conexión:</strong> mostrando los últimos datos guardados{textoFecha ? ` (${textoFecha})` : ''}
          {opsOfflinePendientes > 0
            ? ` · ${opsOfflinePendientes} ${opsOfflinePendientes === 1 ? 'cambio guardado' : 'cambios guardados'} para enviar al volver la señal`
            : ''}.
        </span>
      </div>
    );
  }

  if (opsOfflineConError.length > 0) {
    const primera = opsOfflineConError[0];
    return (
      <div
        role="alert"
        className="s-badge-err min-h-[36px] text-[13px] font-medium px-4 py-1.5 flex items-center justify-center gap-2 border-x-0 border-t-0"
      >
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {opsOfflineConError.length === 1
            ? `No se pudo enviar "${primera.etiqueta}": ${primera.errorRechazo}`
            : `${opsOfflineConError.length} cambios guardados sin señal fueron rechazados: ${primera.errorRechazo}`}
        </span>
        <button
          type="button"
          onClick={() => {
            for (const op of opsOfflineConError) {
              void descartarOperacionOffline(op.id);
            }
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-current/30 text-xs font-bold shrink-0 cursor-pointer"
          aria-label="Descartar cambios rechazados"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
          Descartar
        </button>
      </div>
    );
  }

  return null;
};
