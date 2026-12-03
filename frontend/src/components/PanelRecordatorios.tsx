import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, AlertTriangle, BellRing, Mail, Play } from 'lucide-react';
import { api } from '../api/client';
import { formatearFechaHora, traducirErrorAmigable } from '../lib/formatters';
import { useToastStore } from '../store/toastStore';
import { Button, ConfirmImpactDialog, Input } from './ui';

interface ConfigRecordatorios {
  cuotasActivo: boolean;
  cuotasDiasAntes: number;
  cuotasVencidasActivo: boolean;
  cuotasVencidasDiasDespues: number;
  legajosActivo: boolean;
  legajosCadaDias: number;
  campamentosActivo: boolean;
  campamentosDiasAntes: number;
  comprobantesActivo: boolean;
  actividadesActivo: boolean;
  cumpleanosActivo: boolean;
  asistenciaActivo: boolean;
  asistenciaFaltasSeguidas: number;
  enviarPush: boolean;
  enviarEmail: boolean;
  ultimaEjecucion: string | null;
  ultimoResultadoJson: {
    omitido?: string;
    cuotas?: { avisos: number; destinatarios: number };
    cuotasVencidas?: { avisos: number; destinatarios: number };
    legajos?: { destinatarios: number };
    campamentos?: { avisos: number; destinatarios: number };
    comprobantes?: { destinatarios: number };
    actividades?: { avisos: number; destinatarios: number };
    cumpleanos?: { cumpleaneros: number; educadores: number };
    asistencia?: { miembros: number; educadores: number };
    errores?: string[];
    advertencias?: string[];
  } | null;
}

const CAMPOS_EDITABLES = [
  'cuotasActivo',
  'cuotasDiasAntes',
  'cuotasVencidasActivo',
  'cuotasVencidasDiasDespues',
  'legajosActivo',
  'legajosCadaDias',
  'campamentosActivo',
  'campamentosDiasAntes',
  'comprobantesActivo',
  'actividadesActivo',
  'cumpleanosActivo',
  'asistenciaActivo',
  'asistenciaFaltasSeguidas',
  'enviarPush',
  'enviarEmail',
] as const;
type Editable = Pick<ConfigRecordatorios, (typeof CAMPOS_EDITABLES)[number]>;

/** El cron corre una vez por día: si pasó más de esto sin ejecución, algo lo está frenando. */
const HORAS_SIN_EJECUTAR = 36;

function describirResultado(r: ConfigRecordatorios['ultimoResultadoJson']): string {
  if (!r || Object.keys(r).length === 0) return 'Todavía no se ejecutaron.';
  if (r.omitido) return r.omitido;
  const partes: string[] = [];
  if (r.cuotas?.destinatarios) partes.push(`cuotas: ${r.cuotas.destinatarios} persona(s) en ${r.cuotas.avisos} aviso(s)`);
  if (r.cuotasVencidas?.destinatarios)
    partes.push(`cuotas vencidas: ${r.cuotasVencidas.destinatarios} persona(s) en ${r.cuotasVencidas.avisos} aviso(s)`);
  if (r.legajos?.destinatarios) partes.push(`legajos: ${r.legajos.destinatarios} persona(s)`);
  if (r.campamentos?.destinatarios)
    partes.push(`campamentos: ${r.campamentos.destinatarios} persona(s) en ${r.campamentos.avisos} aviso(s)`);
  if (r.comprobantes?.destinatarios) partes.push(`comprobantes: ${r.comprobantes.destinatarios} revisor(es)`);
  if (r.actividades?.destinatarios)
    partes.push(`actividades: ${r.actividades.destinatarios} persona(s) en ${r.actividades.avisos} aviso(s)`);
  if (r.cumpleanos?.cumpleaneros)
    partes.push(`cumpleaños: ${r.cumpleanos.cumpleaneros} saludo(s), ${r.cumpleanos.educadores} educador(es) avisado(s)`);
  if (r.asistencia?.miembros)
    partes.push(`faltas seguidas: ${r.asistencia.miembros} caso(s), ${r.asistencia.educadores} educador(es) avisado(s)`);
  if (r.errores?.length) partes.push(`errores: ${r.errores.join('; ')}`);
  if (r.advertencias?.length) partes.push(`atención: ${r.advertencias.join(' ')}`);
  return partes.length > 0 ? `Enviados — ${partes.join(' · ')}.` : 'Sin novedades para avisar.';
}

const Interruptor: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
  titulo: string;
  descripcion: string;
  icono?: React.ReactNode;
}> = ({ checked, onChange, titulo, descripcion, icono }) => (
  <label className="flex items-start gap-2.5 text-sm select-none cursor-pointer">
    <input
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-1 rounded border-rule accent-brand w-4 h-4 shrink-0"
    />
    <span className="min-w-0">
      <span className="font-semibold text-ink inline-flex items-center gap-1.5">
        {icono}
        {titulo}
      </span>
      <span className="block text-xs text-ink-muted mt-0.5">{descripcion}</span>
    </span>
  </label>
);

export const PanelRecordatorios: React.FC = () => {
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Editable | null>(null);
  const [confirmarEjecucion, setConfirmarEjecucion] = useState(false);

  const configQ = useQuery({
    queryKey: ['config-recordatorios'],
    queryFn: async () => (await api.get<ConfigRecordatorios>('/configuracion/recordatorios')).data,
  });

  useEffect(() => {
    if (!configQ.data) return;
    const datos = configQ.data;
    setForm(Object.fromEntries(CAMPOS_EDITABLES.map((k) => [k, datos[k]])) as Editable);
  }, [configQ.data]);

  const guardarM = useMutation({
    mutationFn: async (datos: Editable) => (await api.put('/configuracion/recordatorios', datos)).data,
    onSuccess: (data) => {
      queryClient.setQueryData(['config-recordatorios'], data);
      mostrarToast('Configuración de recordatorios guardada.', 'exito');
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudo guardar la configuración.'), 'error'),
  });

  const ejecutarM = useMutation({
    mutationFn: async () => (await api.post('/configuracion/recordatorios/ejecutar', undefined, { timeout: 60000 })).data,
    onSuccess: (r) => {
      setConfirmarEjecucion(false);
      mostrarToast(
        describirResultado(r),
        r?.errores?.length || r?.advertencias?.length ? 'advertencia' : 'exito',
        8000,
      );
      void queryClient.invalidateQueries({ queryKey: ['config-recordatorios'] });
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudieron ejecutar los recordatorios.'), 'error'),
  });

  if (configQ.isError) {
    return (
      <div role="alert" className="s-badge-warn rounded-2xl p-4 text-sm font-semibold">
        {traducirErrorAmigable(configQ.error, 'No se pudo cargar la configuración de recordatorios.')}
      </div>
    );
  }
  if (!form || !configQ.data) {
    return <div className="s-card rounded-2xl p-8 text-center text-sm text-ink-muted">Cargando…</div>;
  }

  const cambiar = <K extends keyof Editable>(k: K, v: Editable[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const config = configQ.data;
  const hayCambios = (Object.keys(form) as (keyof Editable)[]).some((k) => form[k] !== config[k]);
  const algunoActivo =
    config.cuotasActivo ||
    config.cuotasVencidasActivo ||
    config.legajosActivo ||
    config.campamentosActivo ||
    config.comprobantesActivo ||
    config.actividadesActivo ||
    config.cumpleanosActivo ||
    config.asistenciaActivo;
  const sinEjecutarHace =
    algunoActivo && config.ultimaEjecucion
      ? (Date.now() - new Date(config.ultimaEjecucion).getTime()) / 3_600_000
      : 0;

  return (
    <section className="s-card rounded-2xl p-4 sm:p-6 space-y-5">
      <div className="space-y-1">
        <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
          <AlarmClock className="w-5 h-5 text-brand shrink-0" />
          Recordatorios automáticos
        </h2>
        <p className="text-sm text-ink-muted">
          Se revisan todos los días a las 9:00 y se envían como aviso a cada persona. Nadie recibe el mismo
          recordatorio dos veces (los que se repiten respetan el intervalo configurado).
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.cuotasActivo}
            onChange={(v) => cambiar('cuotasActivo', v)}
            titulo="Avisar antes de que venza una cuota"
            descripcion="A quienes todavía la deben, una sola vez por cuota."
          />
          <Input
            label="Días de anticipación"
            type="number"
            min={0}
            max={30}
            value={form.cuotasDiasAntes}
            disabled={!form.cuotasActivo}
            onChange={(e) => cambiar('cuotasDiasAntes', Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
            helperText="0 = el mismo día del vencimiento."
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.legajosActivo}
            onChange={(v) => cambiar('legajosActivo', v)}
            titulo="Recordar legajos pendientes"
            descripcion="A quienes no completaron ningún legajo del ciclo actual."
          />
          <Input
            label="Repetir cada (días)"
            type="number"
            min={1}
            max={90}
            value={form.legajosCadaDias}
            disabled={!form.legajosActivo}
            onChange={(e) => cambiar('legajosCadaDias', Math.min(90, Math.max(1, Number(e.target.value) || 1)))}
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.cuotasVencidasActivo}
            onChange={(v) => cambiar('cuotasVencidasActivo', v)}
            titulo="Avisar cuotas vencidas e impagas"
            descripcion="A quienes la siguen debiendo después del vencimiento, una sola vez por cuota."
          />
          <Input
            label="Días después del vencimiento"
            type="number"
            min={1}
            max={60}
            value={form.cuotasVencidasDiasDespues}
            disabled={!form.cuotasVencidasActivo}
            onChange={(e) =>
              cambiar('cuotasVencidasDiasDespues', Math.min(60, Math.max(1, Number(e.target.value) || 1)))
            }
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.campamentosActivo}
            onChange={(v) => cambiar('campamentosActivo', v)}
            titulo="Recordar confirmar campamentos"
            descripcion="A invitados que no confirmaron, antes de la fecha límite. Una sola vez por campamento."
          />
          <Input
            label="Días antes de la fecha límite"
            type="number"
            min={0}
            max={30}
            value={form.campamentosDiasAntes}
            disabled={!form.campamentosActivo}
            onChange={(e) => cambiar('campamentosDiasAntes', Math.min(30, Math.max(0, Number(e.target.value) || 0)))}
            helperText="0 = el mismo día de la fecha límite."
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3 md:col-span-2">
          <Interruptor
            checked={form.comprobantesActivo}
            onChange={(v) => cambiar('comprobantesActivo', v)}
            titulo="Resumen de comprobantes para revisar"
            descripcion="Una vez por día, a quienes aprueban transferencias: cuántos comprobantes esperan revisión en su alcance. Solo si hay pendientes."
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.actividadesActivo}
            onChange={(v) => cambiar('actividadesActivo', v)}
            titulo="Recordar actividades del calendario"
            descripcion="El día anterior, a quienes reciben cada actividad (su unidad o todo el grupo). Una sola vez por actividad."
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3">
          <Interruptor
            checked={form.cumpleanosActivo}
            onChange={(v) => cambiar('cumpleanosActivo', v)}
            titulo="Cumpleaños"
            descripcion="Saludo al cumpleañero y resumen «Hoy cumple…» a los educadores de su unidad (salvo a quien eligió no ver cumpleaños)."
          />
        </div>
        <div className="s-panel rounded-xl p-4 space-y-3 md:col-span-2">
          <Interruptor
            checked={form.asistenciaActivo}
            onChange={(v) => cambiar('asistenciaActivo', v)}
            titulo="Avisar faltas seguidas"
            descripcion="A los educadores de la unidad, cuando un miembro falta varias reuniones seguidas (los días sin marcar no cuentan). Una sola vez por racha."
          />
          <Input
            label="Faltas seguidas"
            type="number"
            min={2}
            max={10}
            value={form.asistenciaFaltasSeguidas}
            disabled={!form.asistenciaActivo}
            onChange={(e) =>
              cambiar('asistenciaFaltasSeguidas', Math.min(10, Math.max(2, Number(e.target.value) || 2)))
            }
          />
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="text-sm font-bold text-ink">Canales</div>
        <p className="text-xs text-ink-muted">Siempre aparecen en la campana de avisos de la app.</p>
        <Interruptor
          checked={form.enviarPush}
          onChange={(v) => cambiar('enviarPush', v)}
          titulo="Notificación en el celular"
          descripcion="A quienes activaron las alertas push en su dispositivo."
          icono={<BellRing className="w-3.5 h-3.5 text-brand" />}
        />
        <Interruptor
          checked={form.enviarEmail}
          onChange={(v) => cambiar('enviarEmail', v)}
          titulo="Correo electrónico"
          descripcion="Al mail de contacto del miembro (requiere el correo institucional configurado)."
          icono={<Mail className="w-3.5 h-3.5 text-brand" />}
        />
      </div>

      {sinEjecutarHace > HORAS_SIN_EJECUTAR && (
        <div role="alert" className="s-badge-warn rounded-xl p-3.5 text-[13px] font-semibold flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Los recordatorios no se ejecutan desde hace {Math.floor(sinEjecutarHace / 24)} día(s). Revisá la tarea
            programada que los dispara todos los días (GitHub Actions).
          </span>
        </div>
      )}

      <div className="s-panel rounded-xl p-3.5 text-[13px] text-ink-muted space-y-1">
        <div>
          <strong className="text-ink">Última ejecución:</strong>{' '}
          {config.ultimaEjecucion ? formatearFechaHora(config.ultimaEjecucion) : 'nunca'}
        </div>
        <div>{describirResultado(config.ultimoResultadoJson)}</div>
        <div>Los avisos salen a nombre de «Sistema».</div>
      </div>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2.5">
        <Button
          type="button"
          variant="secondary"
          disabled={!algunoActivo || hayCambios || ejecutarM.isPending}
          onClick={() => setConfirmarEjecucion(true)}
          leftIcon={<Play className="w-4 h-4" />}
          title={hayCambios ? 'Guardá los cambios antes de ejecutar' : undefined}
        >
          Ejecutar ahora
        </Button>
        <Button
          type="button"
          variant="primary"
          loading={guardarM.isPending}
          disabled={!hayCambios || guardarM.isPending}
          onClick={() => guardarM.mutate(form)}
        >
          Guardar configuración
        </Button>
      </div>

      <ConfirmImpactDialog
        abierto={confirmarEjecucion}
        onCerrar={() => setConfirmarEjecucion(false)}
        onConfirmar={() => ejecutarM.mutate()}
        titulo="Ejecutar los recordatorios ahora"
        mensaje="Se enviarán ahora los recordatorios que correspondan hoy. Quien ya recibió uno no lo vuelve a recibir."
        textoConfirmar="Ejecutar"
        cargando={ejecutarM.isPending}
      />
    </section>
  );
};
