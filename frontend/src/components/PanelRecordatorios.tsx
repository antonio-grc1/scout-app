import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlarmClock, AlertTriangle, Bell, BellRing, Mail, Play } from 'lucide-react';
import { api } from '../api/client';
import { useCanalesAvisosEstado } from '../hooks/useAvisos';
import { formatearFechaHora, traducirErrorAmigable } from '../lib/formatters';
import { useToastStore } from '../store/toastStore';
import { Button, ConfirmImpactDialog, Input } from './ui';

const TIPOS_RECORDATORIO = [
  'cuotas',
  'cuotasVencidas',
  'legajos',
  'campamentos',
  'comprobantes',
  'actividades',
  'cumpleanos',
  'asistencia',
  'docsEducadores',
] as const;

type TipoRecordatorioClave = (typeof TIPOS_RECORDATORIO)[number];

interface CanalesRecordatorio {
  enviarPush: boolean;
  enviarEmail: boolean;
}

type CanalesPorTipo = Record<TipoRecordatorioClave, CanalesRecordatorio>;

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
  docsEducadoresActivo: boolean;
  docsEducadoresDiasAntes: number;
  enviarPush: boolean;
  enviarEmail: boolean;
  canalesPorTipo?: CanalesPorTipo;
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
    docsEducadores?: { documentos: number; educadores: number; jefatura: number };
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
  'docsEducadoresActivo',
  'docsEducadoresDiasAntes',
] as const;

type Editable = Pick<ConfigRecordatorios, (typeof CAMPOS_EDITABLES)[number]> & {
  canalesPorTipo: CanalesPorTipo;
};

function normalizarCanales(config: ConfigRecordatorios): CanalesPorTipo {
  const resultado = {} as CanalesPorTipo;
  for (const tipo of TIPOS_RECORDATORIO) {
    const item = config.canalesPorTipo?.[tipo];
    resultado[tipo] = {
      enviarPush:
        typeof item?.enviarPush === 'boolean' ? item.enviarPush : Boolean(config.enviarPush),
      enviarEmail:
        typeof item?.enviarEmail === 'boolean' ? item.enviarEmail : Boolean(config.enviarEmail),
    };
  }
  return resultado;
}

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
  if (r.docsEducadores?.documentos)
    partes.push(`docs. educadores: ${r.docsEducadores.documentos} doc(s), ${r.docsEducadores.educadores} educador(es), ${r.docsEducadores.jefatura} jefatura`);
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

const SelectorCanalesRecordatorio: React.FC<{
  activo: boolean;
  canales: CanalesRecordatorio;
  onChange: (canal: keyof CanalesRecordatorio, valor: boolean) => void;
}> = ({ activo, canales, onChange }) => (
  <div
    className={`pt-2.5 mt-auto border-t border-rule/70 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs ${
      activo ? 'text-ink-2' : 'text-ink-muted opacity-60'
    }`}
  >
    <span className="inline-flex items-center gap-1 font-semibold text-ink-muted">
      <Bell className="w-3.5 h-3.5 shrink-0" />
      <span>Campana (siempre)</span>
    </span>
    <label
      className={`inline-flex items-center gap-1.5 select-none ${
        activo ? 'cursor-pointer' : 'cursor-not-allowed'
      }`}
    >
      <input
        type="checkbox"
        disabled={!activo}
        checked={canales.enviarPush}
        onChange={(e) => onChange('enviarPush', e.target.checked)}
        className="rounded border-rule accent-brand w-3.5 h-3.5 shrink-0"
      />
      <BellRing className="w-3.5 h-3.5 text-brand shrink-0" />
      <span className="font-semibold">Celular</span>
    </label>
    <label
      className={`inline-flex items-center gap-1.5 select-none ${
        activo ? 'cursor-pointer' : 'cursor-not-allowed'
      }`}
    >
      <input
        type="checkbox"
        disabled={!activo}
        checked={canales.enviarEmail}
        onChange={(e) => onChange('enviarEmail', e.target.checked)}
        className="rounded border-rule accent-brand w-3.5 h-3.5 shrink-0"
      />
      <Mail className="w-3.5 h-3.5 text-brand shrink-0" />
      <span className="font-semibold">Correo</span>
    </label>
  </div>
);

export const PanelRecordatorios: React.FC = () => {
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Editable | null>(null);
  const [confirmarEjecucion, setConfirmarEjecucion] = useState(false);
  const canalesEstadoQ = useCanalesAvisosEstado(true);

  const configQ = useQuery({
    queryKey: ['config-recordatorios'],
    queryFn: async () => (await api.get<ConfigRecordatorios>('/configuracion/recordatorios')).data,
  });

  useEffect(() => {
    if (!configQ.data) return;
    const datos = configQ.data;
    const base = Object.fromEntries(CAMPOS_EDITABLES.map((k) => [k, datos[k]])) as Pick<
      ConfigRecordatorios,
      (typeof CAMPOS_EDITABLES)[number]
    >;
    setForm({
      ...base,
      canalesPorTipo: normalizarCanales(datos),
    });
  }, [configQ.data]);

  const guardarM = useMutation({
    mutationFn: async (datos: Editable) => {
      const enviarPush = TIPOS_RECORDATORIO.some((t) => datos.canalesPorTipo[t].enviarPush);
      const enviarEmail = TIPOS_RECORDATORIO.some((t) => datos.canalesPorTipo[t].enviarEmail);
      return (
        await api.put('/configuracion/recordatorios', {
          ...datos,
          enviarPush,
          enviarEmail,
        })
      ).data;
    },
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

  const cambiar = <K extends keyof Omit<Editable, 'canalesPorTipo'>>(k: K, v: Editable[K]) =>
    setForm((f) => (f ? { ...f, [k]: v } : f));
  const cambiarCanal = (
    tipo: TipoRecordatorioClave,
    canal: keyof CanalesRecordatorio,
    valor: boolean,
  ) =>
    setForm((f) =>
      f
        ? {
            ...f,
            canalesPorTipo: {
              ...f.canalesPorTipo,
              [tipo]: { ...f.canalesPorTipo[tipo], [canal]: valor },
            },
          }
        : f,
    );

  const config = configQ.data;
  const canalesOriginales = normalizarCanales(config);
  const hayCambios =
    CAMPOS_EDITABLES.some((k) => form[k] !== config[k]) ||
    TIPOS_RECORDATORIO.some(
      (t) =>
        form.canalesPorTipo[t].enviarPush !== canalesOriginales[t].enviarPush ||
        form.canalesPorTipo[t].enviarEmail !== canalesOriginales[t].enviarEmail,
    );

  const activosForm: Array<[TipoRecordatorioClave, boolean]> = [
    ['cuotas', form.cuotasActivo],
    ['cuotasVencidas', form.cuotasVencidasActivo],
    ['legajos', form.legajosActivo],
    ['campamentos', form.campamentosActivo],
    ['comprobantes', form.comprobantesActivo],
    ['actividades', form.actividadesActivo],
    ['cumpleanos', form.cumpleanosActivo],
    ['asistencia', form.asistenciaActivo],
    ['docsEducadores', form.docsEducadoresActivo],
  ];
  const algunoActivo =
    config.cuotasActivo ||
    config.cuotasVencidasActivo ||
    config.legajosActivo ||
    config.campamentosActivo ||
    config.comprobantesActivo ||
    config.actividadesActivo ||
    config.cumpleanosActivo ||
    config.asistenciaActivo ||
    config.docsEducadoresActivo;
  const algunoUsaPushForm = activosForm.some(([k, on]) => on && form.canalesPorTipo[k].enviarPush);
  const algunoUsaEmailForm = activosForm.some(
    ([k, on]) => on && form.canalesPorTipo[k].enviarEmail,
  );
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
          Se revisan todos los días a las 9:00. Siempre aparecen en la campana de avisos de la app y
          podés elegir uno por uno si además se envían por notificación en el celular o por correo
          electrónico. Nadie recibe el mismo recordatorio dos veces (los que se repiten respetan el
          intervalo configurado).
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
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
          <SelectorCanalesRecordatorio
            activo={form.cuotasActivo}
            canales={form.canalesPorTipo.cuotas}
            onChange={(c, v) => cambiarCanal('cuotas', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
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
          <SelectorCanalesRecordatorio
            activo={form.legajosActivo}
            canales={form.canalesPorTipo.legajos}
            onChange={(c, v) => cambiarCanal('legajos', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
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
          <SelectorCanalesRecordatorio
            activo={form.cuotasVencidasActivo}
            canales={form.canalesPorTipo.cuotasVencidas}
            onChange={(c, v) => cambiarCanal('cuotasVencidas', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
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
          <SelectorCanalesRecordatorio
            activo={form.campamentosActivo}
            canales={form.canalesPorTipo.campamentos}
            onChange={(c, v) => cambiarCanal('campamentos', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3 md:col-span-2">
          <Interruptor
            checked={form.comprobantesActivo}
            onChange={(v) => cambiar('comprobantesActivo', v)}
            titulo="Resumen de comprobantes para revisar"
            descripcion="Una vez por día, a quienes aprueban transferencias: cuántos comprobantes esperan revisión. Solo si hay pendientes."
          />
          <SelectorCanalesRecordatorio
            activo={form.comprobantesActivo}
            canales={form.canalesPorTipo.comprobantes}
            onChange={(c, v) => cambiarCanal('comprobantes', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
          <Interruptor
            checked={form.actividadesActivo}
            onChange={(v) => cambiar('actividadesActivo', v)}
            titulo="Recordar actividades del calendario"
            descripcion="El día anterior, a quienes reciben cada actividad (su unidad o todo el grupo). Una sola vez por actividad."
          />
          <SelectorCanalesRecordatorio
            activo={form.actividadesActivo}
            canales={form.canalesPorTipo.actividades}
            onChange={(c, v) => cambiarCanal('actividades', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3">
          <Interruptor
            checked={form.cumpleanosActivo}
            onChange={(v) => cambiar('cumpleanosActivo', v)}
            titulo="Cumpleaños"
            descripcion="Saludo al cumpleañero y resumen «Hoy cumple…» a los educadores de su unidad (salvo a quien eligió no ver cumpleaños)."
          />
          <SelectorCanalesRecordatorio
            activo={form.cumpleanosActivo}
            canales={form.canalesPorTipo.cumpleanos}
            onChange={(c, v) => cambiarCanal('cumpleanos', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3 md:col-span-2">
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
          <SelectorCanalesRecordatorio
            activo={form.asistenciaActivo}
            canales={form.canalesPorTipo.asistencia}
            onChange={(c, v) => cambiarCanal('asistencia', c, v)}
          />
        </div>
        <div className="s-panel rounded-xl p-4 flex flex-col gap-3 md:col-span-2">
          <Interruptor
            checked={form.docsEducadoresActivo}
            onChange={(v) => cambiar('docsEducadoresActivo', v)}
            titulo="Documentación de educadores por vencer"
            descripcion="Avisa al educador y a jefatura cuando un documento (antecedentes, apto físico, RCP, formación) está vencido o próximo a vencer. Los que están «En trámite» no disparan alertas."
          />
          <Input
            label="Días de anticipación"
            type="number"
            min={1}
            max={90}
            value={form.docsEducadoresDiasAntes}
            disabled={!form.docsEducadoresActivo}
            onChange={(e) =>
              cambiar('docsEducadoresDiasAntes', Math.min(90, Math.max(1, Number(e.target.value) || 30)))
            }
          />
          <SelectorCanalesRecordatorio
            activo={form.docsEducadoresActivo}
            canales={form.canalesPorTipo.docsEducadores}
            onChange={(c, v) => cambiarCanal('docsEducadores', c, v)}
          />
        </div>
      </div>

      {canalesEstadoQ.data &&
        ((algunoUsaPushForm && !canalesEstadoQ.data.pushHabilitado) ||
          (algunoUsaEmailForm && !canalesEstadoQ.data.emailHabilitado)) && (
          <div role="status" className="s-badge-warn rounded-xl p-3.5 text-[13px] font-semibold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {algunoUsaEmailForm && !canalesEstadoQ.data.emailHabilitado
                ? 'El correo institucional no está configurado: los recordatorios con «Correo» saldrán solo por los otros canales activos. '
                : ''}
              {algunoUsaPushForm && !canalesEstadoQ.data.pushHabilitado
                ? 'Las notificaciones en el celular no están disponibles.'
                : ''}
            </span>
          </div>
        )}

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
