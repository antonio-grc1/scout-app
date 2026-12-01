import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CalendarCheck, Check, ClipboardCheck, Trash2, X } from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { formatearFecha, traducirErrorAmigable } from '../../lib/formatters';
import { useToastStore } from '../../store/toastStore';
import {
  eliminarReunionAsistencia,
  guardarAsistencia,
  obtenerPlanillaAsistencia,
  obtenerResumenAsistencia,
  obtenerUnidadesAsistencia,
} from '../../services/asistencia.service';
import { Badge, Button, ConfirmImpactDialog, Input, Select } from '../../components/ui';

/** Fecha de hoy (AAAA-MM-DD) en la hora local del dispositivo. */
function hoyLocalIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const varianteporcentaje = (p: number | null) =>
  p === null ? 'neutral' : p >= 75 ? 'success' : p >= 50 ? 'warning' : 'danger';

export const AsistenciaPage: React.FC = () => {
  const caps = useCapabilities();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const hoy = hoyLocalIso();

  const unidadesQ = useQuery({ queryKey: ['asistencia-unidades'], queryFn: obtenerUnidadesAsistencia });
  const [unidadId, setUnidadId] = useState<number | null>(null);
  const [fecha, setFecha] = useState(hoy);
  const [presentes, setPresentes] = useState<Record<number, boolean>>({});
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);

  useEffect(() => {
    if (unidadId === null && unidadesQ.data?.length) setUnidadId(unidadesQ.data[0].id);
  }, [unidadesQ.data, unidadId]);

  const planillaQ = useQuery({
    queryKey: ['asistencia-planilla', unidadId, fecha],
    enabled: caps.canTomarAsistencia && unidadId !== null && Boolean(fecha),
    queryFn: () => obtenerPlanillaAsistencia(unidadId!, fecha),
  });
  const resumenQ = useQuery({
    queryKey: ['asistencia-resumen', unidadId],
    enabled: unidadId !== null,
    queryFn: () => obtenerResumenAsistencia(unidadId!),
  });

  // Al cargar la lista de una fecha se parte de lo guardado (sin dato = ausente).
  useEffect(() => {
    if (!planillaQ.data) return;
    setPresentes(Object.fromEntries(planillaQ.data.miembros.map((m) => [m.id, m.presente === true])));
  }, [planillaQ.data]);

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['asistencia-planilla', unidadId] });
    void queryClient.invalidateQueries({ queryKey: ['asistencia-resumen', unidadId] });
  };

  const guardarM = useMutation({
    mutationFn: () =>
      guardarAsistencia(
        unidadId!,
        fecha,
        (planillaQ.data?.miembros ?? []).map((m) => ({ usuarioId: m.id, presente: Boolean(presentes[m.id]) })),
      ),
    onSuccess: (r: { presentes: number; total: number }) => {
      mostrarToast(`Asistencia guardada: ${r.presentes} de ${r.total} presentes.`, 'exito');
      invalidar();
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudo guardar la asistencia.'), 'error'),
  });

  const eliminarM = useMutation({
    mutationFn: () => eliminarReunionAsistencia(planillaQ.data!.reunionId!),
    onSuccess: () => {
      mostrarToast('Se eliminó la asistencia de esa fecha.', 'exito');
      setConfirmarEliminar(false);
      invalidar();
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudo eliminar.'), 'error'),
  });

  const miembros = planillaQ.data?.miembros ?? [];
  const cantPresentes = useMemo(() => miembros.filter((m) => presentes[m.id]).length, [miembros, presentes]);
  const unidades = unidadesQ.data ?? [];

  if (unidadesQ.isPending) {
    return <div className="s-card rounded-2xl p-8 text-center text-sm text-ink-muted">Cargando…</div>;
  }
  if (unidadesQ.isError) {
    return (
      <div role="alert" className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        {traducirErrorAmigable(unidadesQ.error, 'No se pudieron cargar las unidades.')}
      </div>
    );
  }
  if (unidades.length === 0) {
    return (
      <div className="s-card rounded-2xl p-8 text-center text-base text-ink-muted">
        No tenés secciones de rama asignadas para tomar o consultar asistencia.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 s-anim-view">
      <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight flex items-center gap-2">
            <ClipboardCheck className="w-6 h-6 text-brand shrink-0" />
            Asistencia
          </h1>
          <p className="text-sm text-ink-muted">Tomá lista en cada reunión y seguí el porcentaje de asistencia de tu sección.</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Sección"
            value={unidadId ?? ''}
            onChange={(e) => setUnidadId(Number(e.target.value))}
            disabled={unidades.length === 1}
          >
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nombre}
              </option>
            ))}
          </Select>
          {caps.canTomarAsistencia && (
            <Input
              label="Fecha de la reunión"
              type="date"
              value={fecha}
              max={hoy}
              onChange={(e) => e.target.value && setFecha(e.target.value)}
            />
          )}
        </div>
      </section>

      {caps.canTomarAsistencia && (
        <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-brand shrink-0" />
              Lista del {formatearFecha(fecha)}
            </h2>
            {miembros.length > 0 && (
              <span className="text-sm font-semibold text-ink-muted s-tabular">
                {cantPresentes} de {miembros.length} presentes
              </span>
            )}
          </div>

          {planillaQ.data?.reunionId && (
            <p className="s-badge-ok rounded-xl p-3 text-sm font-medium">
              Ya se tomó lista esta fecha
              {planillaQ.data.tomadaPor ? ` (${planillaQ.data.tomadaPor.nombre} ${planillaQ.data.tomadaPor.apellido})` : ''}.
              Podés corregirla y volver a guardar.
            </p>
          )}

          {planillaQ.isPending ? (
            <p className="text-sm text-ink-muted py-4 text-center">Cargando la lista…</p>
          ) : planillaQ.isError ? (
            <p role="alert" className="s-badge-warn rounded-xl p-3 text-sm font-semibold">
              {traducirErrorAmigable(planillaQ.error, 'No se pudo cargar la lista.')}
            </p>
          ) : miembros.length === 0 ? (
            <p className="text-sm text-ink-muted py-4 text-center">Esta sección no tiene protagonistas activos.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPresentes(Object.fromEntries(miembros.map((m) => [m.id, true])))}
                >
                  Todos presentes
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPresentes(Object.fromEntries(miembros.map((m) => [m.id, false])))}
                >
                  Todos ausentes
                </Button>
              </div>
              <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
                {miembros.map((m) => {
                  const presente = Boolean(presentes[m.id]);
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        aria-pressed={presente}
                        onClick={() => setPresentes((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                        className="w-full min-h-[52px] px-3.5 py-2 flex items-center justify-between gap-3 bg-surface hover:bg-paper-2 cursor-pointer text-left"
                      >
                        <span className="font-semibold text-ink">
                          {m.apellido}, {m.nombre}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
                            presente ? 's-badge-ok' : 'bg-paper-2 text-ink-muted border border-rule'
                          }`}
                        >
                          {presente ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />}
                          {presente ? 'Presente' : 'Ausente'}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
                {planillaQ.data?.reunionId ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setConfirmarEliminar(true)}
                    leftIcon={<Trash2 className="w-4 h-4" />}
                  >
                    Eliminar esta fecha
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  loading={guardarM.isPending}
                  disabled={guardarM.isPending}
                  onClick={() => guardarM.mutate()}
                >
                  Guardar asistencia
                </Button>
              </div>
            </>
          )}
        </section>
      )}

      <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-ink">Asistencia del año</h2>
        {resumenQ.isPending ? (
          <p className="text-sm text-ink-muted py-4 text-center">Cargando…</p>
        ) : resumenQ.isError ? (
          <p role="alert" className="s-badge-warn rounded-xl p-3 text-sm font-semibold">
            {traducirErrorAmigable(resumenQ.error, 'No se pudo cargar el resumen.')}
          </p>
        ) : resumenQ.data.reuniones.length === 0 ? (
          <p className="text-sm text-ink-muted py-4 text-center">Todavía no se tomó asistencia este año.</p>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink-muted">Por protagonista</h3>
              <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
                {resumenQ.data.miembros.map((m) => (
                  <li key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-surface text-sm">
                    <span className="font-semibold text-ink">
                      {m.apellido}, {m.nombre}
                    </span>
                    <span className="flex items-center gap-2 s-tabular text-ink-muted">
                      {m.presentes}/{m.total}
                      <Badge variant={varianteporcentaje(m.porcentaje)} size="sm">
                        {m.porcentaje ?? 0}%
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-ink-muted">Reuniones ({resumenQ.data.reuniones.length})</h3>
              <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
                {resumenQ.data.reuniones.map((r) => (
                  <li key={r.id} className="px-3.5 py-1.5 flex items-center justify-between gap-3 bg-surface text-sm">
                    <span className="font-semibold text-ink">{formatearFecha(r.fecha)}</span>
                    <span className="flex items-center gap-2">
                      <span className="s-tabular text-ink-muted">
                        {r.presentes}/{r.total} presentes
                      </span>
                      {caps.canTomarAsistencia && (
                        <button
                          type="button"
                          onClick={() => {
                            setFecha(r.fecha);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="min-h-[44px] px-1 font-semibold text-brand hover:underline cursor-pointer"
                        >
                          Ver lista
                        </button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      <ConfirmImpactDialog
        abierto={confirmarEliminar}
        onCerrar={() => setConfirmarEliminar(false)}
        onConfirmar={() => eliminarM.mutate()}
        titulo="Eliminar la asistencia de esta fecha"
        mensaje={`Se borrará la lista del ${formatearFecha(fecha)} y dejará de contar en los porcentajes.`}
        textoConfirmar="Eliminar"
        peligroso
        cargando={eliminarM.isPending}
      />
    </div>
  );
};
