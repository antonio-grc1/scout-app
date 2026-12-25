import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarOff, CheckCircle2 } from 'lucide-react';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { formatearFecha, traducirErrorAmigable } from '../../lib/formatters';
import { avisarInasistencia } from '../../services/asistencia.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { Button, Drawer, Input } from '../ui';

const DIA_MS = 86_400_000;
const aMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const aIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function proximosSabados(desdeIso: string, cantidad = 3): string[] {
  const dow = new Date(aMs(desdeIso)).getUTCDay();
  const diasHastaSabado = (6 - dow + 7) % 7;
  const primero = aMs(desdeIso) + diasHastaSabado * DIA_MS;
  return Array.from({ length: cantidad }, (_, i) => aIso(primero + i * 7 * DIA_MS));
}

const MOTIVOS_RAPIDOS = ['Enfermedad', 'Viaje familiar', 'Compromiso escolar'];

interface ModalAvisarInasistenciaProps {
  abierto: boolean;
  onCerrar: () => void;
  usuarioId?: number;
  nombrePersona?: string;
  onEnviado?: () => void;
}

export const ModalAvisarInasistencia: React.FC<ModalAvisarInasistenciaProps> = ({
  abierto,
  onCerrar,
  usuarioId,
  nombrePersona,
  onEnviado,
}) => {
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const isOnline = useOfflineStore((s) => s.isOnline);

  const hoy = hoyArgentinaIso();
  const maxFecha = aIso(aMs(hoy) + 60 * DIA_MS);
  const sabados = useMemo(() => proximosSabados(hoy, 3), [hoy]);

  const [fecha, setFecha] = useState(sabados[0]);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (abierto) {
      setFecha(sabados[0]);
      setMotivo('');
    }
  }, [abierto, sabados]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      mostrarToast('Necesitás conexión para enviar el aviso de inasistencia.', 'advertencia');
      return;
    }
    if (!fecha || fecha < hoy || fecha > maxFecha) {
      mostrarToast('Elegí una fecha entre hoy y los próximos 60 días.', 'advertencia');
      return;
    }
    setEnviando(true);
    try {
      await avisarInasistencia({
        fecha,
        motivo: motivo.trim() || null,
        ...(usuarioId !== undefined ? { usuarioId } : {}),
      });
      mostrarToast(
        nombrePersona
          ? `Aviso enviado: ${nombrePersona} no asiste el ${formatearFecha(fecha)}.`
          : `Aviso enviado para el ${formatearFecha(fecha)}.`,
        'exito',
      );
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['asistencia-mia'] }),
        queryClient.invalidateQueries({ queryKey: ['asistencia-miembro'] }),
        queryClient.invalidateQueries({ queryKey: ['asistencia-grilla'] }),
        queryClient.invalidateQueries({ queryKey: ['mi-familia-resumen'] }),
      ]);
      onEnviado?.();
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo enviar el aviso.'), 'error');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      mode="sheet"
      bloqueado={enviando}
      titulo={nombrePersona ? `Avisar falta de ${nombrePersona}` : 'Avisar que no asisto'}
      subtitulo="Tus educadores verán el aviso en la lista antes de la reunión."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-2">
          <span className="text-xs font-bold text-ink-2 block">Próximos sábados</span>
          <div className="flex flex-wrap gap-2">
            {sabados.map((s) => {
              const sel = fecha === s;
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => setFecha(s)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    sel
                      ? 'bg-brand text-brand-contrast border-brand'
                      : 'bg-paper-2 text-ink-2 border-rule hover:border-brand'
                  }`}
                >
                  {s === hoy ? 'Hoy' : `Sáb ${formatearFecha(s).slice(0, 5)}`}
                </button>
              );
            })}
          </div>
        </div>

        <Input
          label="Fecha de la reunión *"
          type="date"
          min={hoy}
          max={maxFecha}
          value={fecha}
          onChange={(e) => setFecha(e.target.value)}
          required
        />

        <div className="space-y-2">
          <Input
            label="Motivo breve (opcional)"
            maxLength={200}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Ej. Enfermedad, viaje familiar…"
          />
          <div className="flex flex-wrap gap-1.5">
            {MOTIVOS_RAPIDOS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMotivo(m)}
                className="min-h-[30px] px-2.5 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-2 hover:border-brand cursor-pointer"
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-rule">
          <Button type="button" variant="ghost" onClick={onCerrar} disabled={enviando}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={enviando} disabled={enviando}>
            {enviando ? <CheckCircle2 className="w-4 h-4" /> : <CalendarOff className="w-4 h-4" />}
            <span>Enviar aviso</span>
          </Button>
        </div>
      </form>
    </Drawer>
  );
};
