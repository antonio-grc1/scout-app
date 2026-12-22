import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { NOMBRES_MESES_CORTOS, formatearMoneda, traducirErrorAmigable } from '../lib/formatters';
import { Button, Drawer, Input } from './ui';

interface PlanPreparable {
  planId: number;
  nombre: string;
  nombreNuevo: string;
  montoMensual: number;
  destinatarioTipo: string;
  unidad: { id: number; nombre: string } | null;
  mesesHabilitados: number[];
  becados: number;
  yaPreparado: boolean;
}

interface Preparacion {
  cicloOrigen: number;
  cicloDestino: number;
  items: PlanPreparable[];
}

interface Props {
  abierto: boolean;
  /** Ciclo al que se copian los cobros mensuales del año anterior. */
  ciclo: number;
  onCerrar: () => void;
  onPreparado: (mensaje: string) => void;
}

/** Copia los cobros mensuales del año anterior al ciclo indicado, con montos nuevos. */
export const ModalPrepararPlanesCiclo: React.FC<Props> = ({ abierto, ciclo, onCerrar, onPreparado }) => {
  const [montos, setMontos] = useState<Record<number, number | ''>>({});
  const [excluidos, setExcluidos] = useState<number[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['tesoreria-preparacion', ciclo],
    enabled: abierto,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () =>
      (await api.get<Preparacion>(`/tesoreria/planes-mensuales/preparacion?cicloAnio=${ciclo}`)).data,
  });

  const items = query.data?.items ?? [];
  const elegidos = items.filter((p) => !p.yaPreparado && !excluidos.includes(p.planId));
  const montoDe = (p: PlanPreparable) => montos[p.planId] ?? p.montoMensual;

  const cerrar = () => {
    setMontos({});
    setExcluidos([]);
    setError(null);
    onCerrar();
  };

  const guardar = async () => {
    if (elegidos.some((p) => !(Number(montoDe(p)) > 0))) {
      setError('Cada cobro elegido necesita un monto mayor a cero.');
      return;
    }
    setError(null);
    setGuardando(true);
    try {
      const { data } = await api.post<{ creados: number }>(
        '/tesoreria/planes-mensuales/preparar-ciclo',
        {
          cicloAnio: ciclo,
          planes: elegidos.map((p) => ({ planId: p.planId, montoMensual: Number(montoDe(p)) })),
        },
        // Genera las cuotas de todos los miembros para cada mes: puede tardar.
        { timeout: 60000 },
      );
      onPreparado(
        data.creados === 1
          ? `Se creó 1 cobro mensual para ${ciclo}.`
          : `Se crearon ${data.creados} cobros mensuales para ${ciclo}.`,
      );
      cerrar();
    } catch (err) {
      setError(traducirErrorAmigable(err, `No se pudo preparar el ciclo ${ciclo}.`));
      void query.refetch();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={cerrar}
      mode="sheet"
      bloqueado={guardando}
      titulo={`Preparar cobros ${ciclo}`}
      subtitulo={`Copia los cobros mensuales de ${ciclo - 1} con los montos nuevos.`}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={guardando}
            disabled={elegidos.length === 0}
            onClick={() => void guardar()}
          >
            Crear cobros {ciclo}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {query.isLoading && (
          <div className="p-8 flex items-center justify-center gap-2 text-sm text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin text-brand" />
            <span>Cargando cobros de {ciclo - 1}…</span>
          </div>
        )}
        {query.isError && (
          <div role="alert" className="s-badge-warn rounded-xl p-3 text-sm">
            {traducirErrorAmigable(query.error, `No se pudieron cargar los cobros de ${ciclo - 1}.`)}
          </div>
        )}
        {query.isSuccess && items.length === 0 && (
          <p className="text-sm text-ink-muted">
            No hay cobros mensuales de {ciclo - 1} para copiar. Usá “Nuevo cobro mensual”.
          </p>
        )}

        {items.map((p) => {
          const elegido = !p.yaPreparado && !excluidos.includes(p.planId);
          return (
            <div key={p.planId} className="p-4 rounded-2xl border border-rule bg-paper-2 space-y-3">
              <label className={`flex items-start gap-3 ${p.yaPreparado ? '' : 'cursor-pointer'}`}>
                <input
                  type="checkbox"
                  className="w-5 h-5 mt-0.5 accent-brand shrink-0"
                  checked={elegido}
                  disabled={p.yaPreparado || guardando}
                  onChange={(e) =>
                    setExcluidos((prev) =>
                      e.target.checked ? prev.filter((id) => id !== p.planId) : [...prev, p.planId],
                    )
                  }
                />
                <span className="min-w-0">
                  <span className="block font-extrabold text-ink">{p.nombreNuevo}</span>
                  <span className="block text-[13px] text-ink-muted">
                    {p.unidad?.nombre ?? 'Todo el grupo scout'} •{' '}
                    {p.destinatarioTipo === 'EDUCADORES'
                      ? 'Educadores'
                      : p.destinatarioTipo === 'PROTAGONISTAS'
                        ? 'Protagonistas'
                        : 'Todos'}
                    {' • '}
                    {p.mesesHabilitados.map((m) => NOMBRES_MESES_CORTOS[m]).join(', ') || 'Sin meses'}
                    {p.becados > 0 && ` • ${p.becados} becados`}
                  </span>
                </span>
              </label>
              {p.yaPreparado ? (
                <p className="text-[13px] font-semibold text-ink-muted">Ya está creado en {ciclo}.</p>
              ) : (
                elegido && (
                  <Input
                    label={`Monto mensual ${ciclo} (en ${ciclo - 1}: ${formatearMoneda(p.montoMensual)})`}
                    type="number"
                    min={1}
                    step="0.01"
                    inputMode="decimal"
                    value={montoDe(p)}
                    disabled={guardando}
                    onChange={(e) =>
                      setMontos((prev) => ({
                        ...prev,
                        [p.planId]: e.target.value === '' ? '' : Number(e.target.value),
                      }))
                    }
                  />
                )
              )}
            </div>
          );
        })}

        {elegidos.length > 0 && (
          <p className="s-panel rounded-xl p-3.5 text-[13px] text-ink-2">
            Las cuotas de {ciclo} se crean en el momento: las familias las van a ver como próximas a
            vencer. Si después cambiás el monto, solo se actualizan las que no estén pagadas.
          </p>
        )}
        {error && (
          <div role="alert" className="s-badge-warn rounded-xl p-3 text-sm font-semibold">
            {error}
          </div>
        )}
      </div>
    </Drawer>
  );
};
