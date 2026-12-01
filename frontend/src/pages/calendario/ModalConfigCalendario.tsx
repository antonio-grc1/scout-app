import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cake, Loader2, Save } from 'lucide-react';
import { Drawer, Select } from '../../components/ui';
import { traducirErrorAmigable } from '../../lib/formatters';
import {
  actualizarConfiguracionCalendario,
  invalidarCalendarioQueries,
  obtenerConfiguracionCalendario,
  type AlcanceCumpleanosCalendario,
  type ConfiguracionCalendario,
} from '../../services/calendario.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';

export interface ModalConfigCalendarioProps {
  abierto: boolean;
  onCerrar: () => void;
}

const OPCIONES_ALCANCE: readonly { value: AlcanceCumpleanosCalendario; label: string }[] = [
  { value: 'NADIE', label: 'No mostrar cumpleaños' },
  { value: 'PROPIO', label: 'Solo su propio cumpleaños' },
  { value: 'UNIDAD', label: 'Cumpleaños de su sección / rama' },
  { value: 'GLOBAL', label: 'Cumpleaños de todo el grupo' },
];

export const ModalConfigCalendario: React.FC<ModalConfigCalendarioProps> = ({
  abierto,
  onCerrar,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [form, setForm] = useState<ConfiguracionCalendario>({
    alcanceCumpleanosProtagonistas: 'UNIDAD',
    alcanceCumpleanosEducadores: 'UNIDAD',
    alcanceCumpleanosGlobales: 'GLOBAL',
    mostrarEdadAProtagonistas: false,
  });
  const [guardando, setGuardando] = useState(false);

  const configQuery = useQuery({
    queryKey: ['calendario-configuracion'],
    enabled: abierto,
    staleTime: 60_000,
    queryFn: obtenerConfiguracionCalendario,
  });

  useEffect(() => {
    if (configQuery.data) {
      setForm(configQuery.data);
    }
  }, [configQuery.data]);

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para guardar la configuración.', 'advertencia');
      return;
    }
    setGuardando(true);
    try {
      const guardada = await actualizarConfiguracionCalendario(form);
      queryClient.setQueryData(['calendario-configuracion'], guardada);
      invalidarCalendarioQueries(queryClient);
      mostrarToast('Configuración de cumpleaños actualizada.');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar la configuración.'), 'error');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Cumpleaños en el calendario"
      subtitulo="Definí qué cumpleaños puede ver cada nivel de acceso"
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={guardando}
            onClick={onCerrar}
            className="s-btn-sec min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="form-config-calendario"
            disabled={guardando || configQuery.isPending}
            className="s-btn-brand min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {guardando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>Guardar</span>
          </button>
        </div>
      }
    >
      {configQuery.isPending ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2 text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          <span className="text-sm font-semibold">Cargando configuración…</span>
        </div>
      ) : configQuery.isError ? (
        <div className="s-panel rounded-xl p-4 text-center space-y-2.5">
          <p className="text-sm font-semibold text-ink-2">
            {traducirErrorAmigable(configQuery.error, 'No se pudo cargar la configuración.')}
          </p>
          <button
            type="button"
            onClick={() => void configQuery.refetch()}
            className="s-btn-sec min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <form id="form-config-calendario" onSubmit={(e) => void handleGuardar(e)} className="space-y-4">
          <div className="s-panel rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-ink-muted">
            <Cake className="w-4 h-4 text-pink-600 dark:text-pink-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Esta regla aplica a la pantalla de <strong>Calendario</strong>, al resumen de{' '}
              <strong>Inicio</strong> y a quienes elijan incluir cumpleaños en su suscripción de{' '}
              <strong>Google Calendar</strong>.
            </p>
          </div>

          <Select
            label="Protagonistas y familias (alcance propio)"
            value={form.alcanceCumpleanosProtagonistas}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                alcanceCumpleanosProtagonistas: e.target.value as AlcanceCumpleanosCalendario,
              }))
            }
          >
            {OPCIONES_ALCANCE.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </Select>

          <Select
            label="Educadores de sección (alcance de unidad)"
            value={form.alcanceCumpleanosEducadores}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                alcanceCumpleanosEducadores: e.target.value as AlcanceCumpleanosCalendario,
              }))
            }
          >
            {OPCIONES_ALCANCE.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </Select>

          <Select
            label="Jefatura y gestión global (alcance todo el grupo)"
            value={form.alcanceCumpleanosGlobales}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                alcanceCumpleanosGlobales: e.target.value as AlcanceCumpleanosCalendario,
              }))
            }
          >
            {OPCIONES_ALCANCE.map((op) => (
              <option key={op.value} value={op.value}>
                {op.label}
              </option>
            ))}
          </Select>

          <label className="s-panel rounded-xl p-3.5 flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.mostrarEdadAProtagonistas}
              onChange={(e) =>
                setForm((prev) => ({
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
                Si está desactivado, las familias ven solo el nombre y día del cumpleaños (los
                educadores y jefatura siempre ven la edad).
              </span>
            </span>
          </label>
        </form>
      )}
    </Drawer>
  );
};
