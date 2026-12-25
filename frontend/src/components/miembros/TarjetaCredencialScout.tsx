import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Maximize2,
  QrCode,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { obtenerConfigRama } from '../../lib/ramaColors';
import { obtenerMiCredencial } from '../../services/credencial.service';
import { useOfflineStore } from '../../store/offlineStore';
import { AvatarMiembro, Button } from '../ui';

export const TarjetaCredencialScout: React.FC = () => {
  const isOnline = useOfflineStore((s) => s.isOnline);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [ampliado, setAmpliado] = useState(false);

  const { data: cred, isLoading, isError } = useQuery({
    queryKey: ['mi-credencial'],
    queryFn: obtenerMiCredencial,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  useEffect(() => {
    let cancelado = false;
    if (!cred?.tokenQr) {
      setQrDataUrl(null);
      return;
    }
    QRCode.toDataURL(cred.tokenQr, {
      width: 300,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelado) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelado) setQrDataUrl(null);
      });
    return () => {
      cancelado = true;
    };
  }, [cred?.tokenQr]);

  const handleDescargarQr = () => {
    if (!qrDataUrl || !cred) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `Credencial_Scout_${cred.dni}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-6 flex items-center justify-center gap-2 text-ink-muted">
        <Loader2 className="w-5 h-5 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando credencial digital…</span>
      </div>
    );
  }

  if (isError || !cred) {
    return (
      <div className="s-card rounded-2xl p-5 flex items-center gap-3 text-sm text-ink-muted">
        <QrCode className="w-5 h-5 shrink-0 opacity-60" />
        <span>
          No pudimos cargar tu credencial digital en este momento.
          {!isOnline ? ' Conectate una vez para guardarla sin señal.' : ''}
        </span>
      </div>
    );
  }

  const cfgRama = obtenerConfigRama(cred.ramaNombre || cred.unidadNombre);

  return (
    <>
      <section className="s-card rounded-2xl overflow-hidden border border-rule">
        {/* Encabezado institucional coloreado según rama */}
        <div
          className={`px-5 py-3.5 flex items-center justify-between gap-2 ${cfgRama?.avatarClases || 'bg-brand text-brand-contrast'}`}
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider opacity-90">
              Grupo Scout Juan XXIII
            </div>
            <div className="text-sm sm:text-base font-black leading-tight">
              Credencial Digital · Ciclo {cred.cicloAnio}
            </div>
          </div>
          {!isOnline && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-black/20 text-white shrink-0">
              <WifiOff className="w-3 h-3" />
              Offline
            </span>
          )}
        </div>

        <div className="p-5 flex flex-col sm:flex-row items-center sm:items-stretch justify-between gap-5">
          {/* Datos del miembro */}
          <div className="flex-1 min-w-0 w-full space-y-3">
            <div className="flex items-center gap-3.5">
              <AvatarMiembro
                miembro={{
                  id: cred.usuarioId,
                  nombre: cred.nombre,
                  apellido: cred.apellido,
                  fotoArchivoId: cred.fotoArchivoId,
                }}
                className="w-14 h-14 rounded-2xl font-black text-lg shrink-0"
                colorClases={cfgRama?.avatarClases || 'bg-brand text-brand-contrast'}
              />
              <div className="min-w-0">
                <h3 className="text-lg font-black text-ink leading-tight truncate">
                  {cred.apellido}, {cred.nombre}
                </h3>
                <p className="text-xs font-bold text-ink-muted truncate">
                  DNI {cred.dni}
                  {cred.rolNombre ? ` · ${cred.rolNombre}` : ''}
                </p>
                {cred.unidadNombre && (
                  <p className="text-xs font-semibold text-ink-2 truncate">{cred.unidadNombre}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                  cred.activo ? 's-badge-ok' : 's-badge-err'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {cred.activo ? 'Miembro activo' : 'Inactivo'}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                  cred.fichaValidada ? 's-badge-ok' : 's-badge-warn'
                }`}
              >
                {cred.fichaValidada ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                {cred.fichaValidada ? 'Ficha médica al día' : 'Ficha pendiente'}
              </span>
              {cred.grupoSanguineo && (
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-paper-2 border border-rule text-ink-2">
                  Grupo {cred.grupoSanguineo}
                </span>
              )}
              {cred.obraSocial && (
                <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-paper-2 border border-rule text-ink-2">
                  {cred.obraSocial}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!qrDataUrl}
                onClick={() => setAmpliado(true)}
              >
                <Maximize2 className="w-4 h-4 text-brand" />
                <span>Ampliar QR</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!qrDataUrl}
                onClick={handleDescargarQr}
              >
                <Download className="w-4 h-4" />
                <span>Descargar QR</span>
              </Button>
            </div>
          </div>

          {/* QR firmado */}
          <button
            type="button"
            onClick={() => qrDataUrl && setAmpliado(true)}
            title="Tocá para ampliar el QR"
            className="shrink-0 p-2.5 rounded-2xl bg-white border border-rule shadow-xs cursor-pointer hover:ring-2 hover:ring-brand/40 transition"
          >
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR de credencial Scout de ${cred.nombre} ${cred.apellido}`}
                className="w-32 h-32 block"
              />
            ) : (
              <div className="w-32 h-32 flex items-center justify-center text-ink-muted">
                <Loader2 className="w-5 h-5 animate-spin" />
              </div>
            )}
          </button>
        </div>
      </section>

      {/* Modal de alto contraste para escaneo rápido */}
      {ampliado && qrDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onClick={() => setAmpliado(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Credencial QR ampliada"
        >
          <div
            className="bg-white text-slate-900 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-left">
                <div className="text-xs font-bold uppercase text-slate-500">
                  Credencial Scout · {cred.cicloAnio}
                </div>
                <div className="text-lg font-black text-slate-900">
                  {cred.apellido}, {cred.nombre}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAmpliado(false)}
                aria-label="Cerrar QR ampliado"
                className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <img
              src={qrDataUrl}
              alt={`QR ampliado de ${cred.nombre} ${cred.apellido}`}
              className="w-64 h-64 mx-auto block"
            />

            <p className="text-xs font-semibold text-slate-600">
              DNI {cred.dni}
              {cred.unidadNombre ? ` · ${cred.unidadNombre}` : ''}
            </p>
          </div>
        </div>
      )}
    </>
  );
};
