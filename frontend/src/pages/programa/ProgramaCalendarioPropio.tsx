import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  List,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
} from 'lucide-react';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { formatearFecha } from '../../lib/formatters';
import { formatearDuracion } from '../../lib/programaHorarios';
import {
  ESTADO_CICLO_LABEL,
  ESTADO_REUNION_LABEL,
  obtenerCalendarioPropioPrograma,
  type EstadoPlanReunion,
  type ReunionCalendarioPropioItem,
} from '../../services/programa.service';
import { useToastStore } from '../../store/toastStore';
import { descargarCalendarioIcs, type EventoIcs } from '../../utils/exportadorIcs';
import { Badge, Button, Drawer, EmptyState, Select } from '../../components/ui';

const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

const PILL_ESTADO_CLASS: Record<EstadoPlanReunion, string> = {
  PLANIFICADA: 'bg-brand/12 text-brand-ink dark:text-brand border-brand/30 hover:bg-brand/20',
  REALIZADA:
    'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20',
  BORRADOR:
    'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35 hover:bg-amber-500/25',
  SUSPENDIDA:
    'bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/30 hover:bg-rose-500/20',
};

function varianteEstadoReunion(
  estado: EstadoPlanReunion,
): 'success' | 'warning' | 'danger' | 'brand' {
  if (estado === 'REALIZADA') return 'success';
  if (estado === 'PLANIFICADA') return 'brand';
  if (estado === 'SUSPENDIDA') return 'danger';
  return 'warning';
}

interface CeldaDia {
  iso: string;
  dia: number;
  enMesActual: boolean;
}

function construirGrillaMes(anio: number, mesIdx: number): CeldaDia[] {
  const primero = new Date(Date.UTC(anio, mesIdx, 1));
  const ultimo = new Date(Date.UTC(anio, mesIdx + 1, 0));
  const dowLunesPrimero = (primero.getUTCDay() + 6) % 7;
  const totalDiasMes = ultimo.getUTCDate();

  const celdas: CeldaDia[] = [];
  for (let i = dowLunesPrimero - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(anio, mesIdx, -i));
    celdas.push({
      iso: d.toISOString().slice(0, 10),
      dia: d.getUTCDate(),
      enMesActual: false,
    });
  }
  for (let dia = 1; dia <= totalDiasMes; dia++) {
    const d = new Date(Date.UTC(anio, mesIdx, dia));
    celdas.push({
      iso: d.toISOString().slice(0, 10),
      dia,
      enMesActual: true,
    });
  }
  while (celdas.length % 7 !== 0) {
    const extra = celdas.length - (dowLunesPrimero + totalDiasMes) + 1;
    const d = new Date(Date.UTC(anio, mesIdx + 1, extra));
    celdas.push({
      iso: d.toISOString().slice(0, 10),
      dia: d.getUTCDate(),
      enMesActual: false,
    });
  }
  return celdas;
}

interface ProgramaCalendarioPropioProps {
  unidadId: number;
  unidadNombre: string;
  cicloAnio: number;
  puedeEditar: boolean;
  onAbrirReunion: (cicloId: number, reunionId: number) => void;
  onCrearReunionEnFecha: (fechaIso: string, cicloId: number) => void;
}

export const ProgramaCalendarioPropio: React.FC<ProgramaCalendarioPropioProps> = ({
  unidadId,
  unidadNombre,
  cicloAnio,
  puedeEditar,
  onAbrirReunion,
  onCrearReunionEnFecha,
}) => {
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const hoyIso = hoyArgentinaIso();
  const anioHoy = Number(hoyIso.slice(0, 4));
  const mesIdxHoy = Number(hoyIso.slice(5, 7)) - 1;

  const [anio, setAnio] = useState(cicloAnio === anioHoy ? anioHoy : cicloAnio);
  const [mesIdx, setMesIdx] = useState(cicloAnio === anioHoy ? mesIdxHoy : 2);
  const [vista, setVista] = useState<'mes' | 'agenda'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'agenda' : 'mes',
  );
  const [filtroCicloId, setFiltroCicloId] = useState<string>('TODOS');
  const [filtroEstado, setFiltroEstado] = useState<'TODAS' | EstadoPlanReunion>('TODAS');
  const [reunionDetalle, setReunionDetalle] = useState<ReunionCalendarioPropioItem | null>(null);

  const calQ = useQuery({
    queryKey: ['programa-calendario', unidadId, cicloAnio],
    queryFn: () => obtenerCalendarioPropioPrograma(unidadId, cicloAnio),
  });

  const inicioMesIso = `${anio}-${String(mesIdx + 1).padStart(2, '0')}-01`;
  const finMesIso = new Date(Date.UTC(anio, mesIdx + 1, 0)).toISOString().slice(0, 10);

  const grillaMes = useMemo(() => construirGrillaMes(anio, mesIdx), [anio, mesIdx]);

  const ciclos = useMemo(() => calQ.data?.ciclos ?? [], [calQ.data?.ciclos]);
  const ciclosVisiblesMes = useMemo(
    () =>
      ciclos.filter((c) => {
        if (filtroCicloId !== 'TODOS' && String(c.id) !== filtroCicloId) return false;
        return c.fechaInicio <= finMesIso && c.fechaFin >= inicioMesIso;
      }),
    [ciclos, filtroCicloId, inicioMesIso, finMesIso],
  );

  const reunionesFiltradas = useMemo(() => {
    const lista = calQ.data?.reuniones ?? [];
    return lista.filter((r) => {
      if (filtroCicloId !== 'TODOS' && String(r.cicloProgramaId) !== filtroCicloId) return false;
      if (filtroEstado !== 'TODAS' && r.estado !== filtroEstado) return false;
      return r.fecha >= inicioMesIso && r.fecha <= finMesIso;
    });
  }, [calQ.data?.reuniones, filtroCicloId, filtroEstado, inicioMesIso, finMesIso]);

  const reunionesPorDia = useMemo(() => {
    const mapa = new Map<string, ReunionCalendarioPropioItem[]>();
    for (const r of reunionesFiltradas) {
      const lista = mapa.get(r.fecha) ?? [];
      lista.push(r);
      mapa.set(r.fecha, lista);
    }
    return mapa;
  }, [reunionesFiltradas]);

  const agendaAgrupada = useMemo(() => {
    const entradas = Array.from(reunionesPorDia.entries()).sort(([a], [b]) => a.localeCompare(b));
    return entradas;
  }, [reunionesPorDia]);

  const cambiarMes = (delta: number) => {
    const d = new Date(Date.UTC(anio, mesIdx + delta, 1));
    setAnio(d.getUTCFullYear());
    setMesIdx(d.getUTCMonth());
  };

  const irAHoy = () => {
    setAnio(anioHoy);
    setMesIdx(mesIdxHoy);
  };

  const cicloParaNuevaReunion = (fechaIso: string): number | null => {
    if (filtroCicloId !== 'TODOS') return Number(filtroCicloId);
    const contenedor = ciclos.find((c) => c.fechaInicio <= fechaIso && c.fechaFin >= fechaIso);
    if (contenedor) return contenedor.id;
    const activo = ciclos.find((c) => c.estado === 'ACTIVO');
    return activo?.id ?? ciclos[0]?.id ?? null;
  };

  const handleDescargarIcs = () => {
    const lista = calQ.data?.reuniones ?? [];
    const seleccion = lista.filter((r) => {
      if (filtroCicloId !== 'TODOS' && String(r.cicloProgramaId) !== filtroCicloId) return false;
      if (filtroEstado !== 'TODAS' && r.estado !== filtroEstado) return false;
      return true;
    });
    if (seleccion.length === 0) {
      mostrarToast('No hay reuniones para exportar.', 'advertencia');
      return;
    }
    const eventos: EventoIcs[] = seleccion.map((r) => {
      const desc = [
        `Ciclo: ${r.cicloTitulo}`,
        `Estado: ${ESTADO_REUNION_LABEL[r.estado]}`,
        r.objetivoReunion ? `Objetivo: ${r.objetivoReunion}` : '',
        r.materialesTraerFamilias ? `Traer: ${r.materialesTraerFamilias}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return {
        uid: `programa-reunion-${r.id}@scout`,
        titulo: `${r.titulo} (${unidadNombre})`,
        descripcion: desc,
        lugar: r.lugar,
        fechaInicio: `${r.fecha}T${r.horaInicio}:00-03:00`,
        fechaFin: `${r.fecha}T${r.horaFin}:00-03:00`,
        todoElDia: false,
      };
    });
    descargarCalendarioIcs(eventos, `Programa_${unidadNombre}_${cicloAnio}`);
    mostrarToast('Archivo .ics del programa descargado.', 'exito');
  };

  const diaPerteneceACiclo = (iso: string) =>
    ciclosVisiblesMes.some((c) => c.fechaInicio <= iso && c.fechaFin >= iso);

  if (calQ.isLoading) {
    return (
      <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-brand" />
        <span>Cargando calendario del programa…</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 s-anim-tab">
      {/* Nota de independencia */}
      <div className="s-panel rounded-2xl px-4 py-3 text-xs text-ink-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          <strong className="text-ink">Calendario exclusivo de Programa:</strong> solo lo ven los
          educadores de esta sección (y Jefatura en solo lectura). No se mezcla con el Calendario
          general de la app.
        </span>
        <Button size="sm" variant="secondary" onClick={handleDescargarIcs} className="shrink-0">
          <Download className="w-3.5 h-3.5" />
          <span>Exportar .ics</span>
        </Button>
      </div>

      {/* Controles de mes, vista y filtros */}
      <div className="s-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              aria-label="Mes anterior"
              onClick={() => cambiarMes(-1)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <h2 className="text-base sm:text-lg font-extrabold text-ink min-w-[155px] text-center">
              {MESES_ES[mesIdx]} {anio}
            </h2>
            <Button
              size="sm"
              variant="secondary"
              aria-label="Mes siguiente"
              onClick={() => cambiarMes(1)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="ghost" onClick={irAHoy}>
              Hoy
            </Button>
          </div>

          <div className="inline-flex rounded-xl bg-paper-2 border border-rule p-1 gap-1 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setVista('mes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                vista === 'mes' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Mes</span>
            </button>
            <button
              type="button"
              onClick={() => setVista('agenda')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                vista === 'agenda'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end justify-between border-t border-rule pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'TODAS', label: 'Todas' },
                { id: 'PLANIFICADA', label: 'Planificadas' },
                { id: 'BORRADOR', label: 'Borrador' },
                { id: 'REALIZADA', label: 'Realizadas' },
                { id: 'SUSPENDIDA', label: 'Suspendidas' },
              ] as const
            ).map((op) => (
              <button
                key={op.id}
                type="button"
                onClick={() => setFiltroEstado(op.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
                  filtroEstado === op.id
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                }`}
              >
                {op.label}
              </button>
            ))}
          </div>

          {ciclos.length > 0 && (
            <div className="w-full sm:w-64">
              <Select
                aria-label="Filtrar por ciclo"
                className="min-h-[38px] py-1.5 text-xs font-bold"
                value={filtroCicloId}
                onChange={(e) => setFiltroCicloId(e.target.value)}
              >
                <option value="TODOS">Todos los ciclos ({ciclos.length})</option>
                {ciclos.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.titulo} ({ESTADO_CICLO_LABEL[c.estado]})
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>

        {ciclosVisiblesMes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {ciclosVisiblesMes.map((c) => (
              <span
                key={c.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-soft border border-brand/25 text-xs font-bold text-brand-soft-ink"
              >
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>
                  {c.titulo} ({formatearFecha(c.fechaInicio)}–{formatearFecha(c.fechaFin)})
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Vista Mensual o Agenda */}
      {ciclos.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-8 h-8" />}
          title="Todavía no hay ciclos en esta sección"
          description="Creá un ciclo de programa para ver sus sábados y planificar en este calendario propio."
        />
      ) : vista === 'mes' ? (
        <div className="s-card rounded-2xl overflow-hidden">
          <div className="grid grid-cols-7 border-b border-rule bg-paper-2">
            {DIAS_SEMANA.map((d) => (
              <div
                key={d}
                className="px-2 py-2.5 text-center text-[11px] font-extrabold uppercase tracking-wider text-ink-muted"
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-rule">
            {grillaMes.map((celda) => {
              const delDia = celda.enMesActual ? (reunionesPorDia.get(celda.iso) ?? []) : [];
              const esHoy = celda.iso === hoyIso;
              const enCiclo = celda.enMesActual && diaPerteneceACiclo(celda.iso);
              const cicloSugerido = cicloParaNuevaReunion(celda.iso);

              return (
                <div
                  key={celda.iso}
                  className={`min-h-[104px] p-1.5 flex flex-col gap-1 transition-colors group ${
                    !celda.enMesActual
                      ? 'bg-paper-2/40 text-ink-muted/50'
                      : enCiclo
                        ? 'bg-brand-soft/15'
                        : 'bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`w-6 h-6 rounded-full text-xs font-extrabold flex items-center justify-center tabular-nums ${
                        esHoy
                          ? 'bg-brand text-brand-contrast'
                          : celda.enMesActual
                            ? 'text-ink'
                            : 'text-ink-muted/60'
                      }`}
                    >
                      {celda.dia}
                    </span>
                    {celda.enMesActual && puedeEditar && cicloSugerido !== null && (
                      <button
                        type="button"
                        aria-label={`Agregar reunión el ${celda.iso}`}
                        title="Agendar reunión este día"
                        onClick={() => onCrearReunionEnFecha(celda.iso, cicloSugerido)}
                        className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-5 h-5 rounded-md bg-paper-2 hover:bg-brand hover:text-brand-contrast border border-rule flex items-center justify-center text-ink-muted transition cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1">
                    {delDia.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setReunionDetalle(r)}
                        className={`w-full text-left px-1.5 py-1 rounded-lg border text-[11px] font-bold leading-tight cursor-pointer transition ${PILL_ESTADO_CLASS[r.estado]}`}
                      >
                        <span className="tabular-nums opacity-80">{r.horaInicio}</span>{' '}
                        <span className="line-clamp-2">{r.titulo}</span>
                        {r.bloquesCount > 0 && (
                          <span className="block text-[10px] font-semibold opacity-75">
                            {r.bloquesCount} act.
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : agendaAgrupada.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-7 h-7" />}
          title={`Sin reuniones en ${MESES_ES[mesIdx]} ${anio}`}
          description="Cambiá de mes o quitá los filtros para ver otras fechas del programa."
        />
      ) : (
        <div className="space-y-3">
          {agendaAgrupada.map(([fecha, lista]) => (
            <div key={fecha} className="s-card rounded-2xl p-4 space-y-2.5">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-2">
                <span>{formatearFecha(fecha)}</span>
                {fecha === hoyIso && (
                  <Badge size="sm" variant="brand">
                    Hoy
                  </Badge>
                )}
              </h3>
              <div className="space-y-2">
                {lista.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReunionDetalle(r)}
                    className="s-panel s-card-hover w-full rounded-xl p-3.5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-extrabold text-sm text-ink">{r.titulo}</span>
                        <Badge size="sm" variant={varianteEstadoReunion(r.estado)}>
                          {ESTADO_REUNION_LABEL[r.estado]}
                        </Badge>
                      </div>
                      <div className="flex items-center gap-3 text-xs font-medium text-ink-muted flex-wrap">
                        <span className="flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {r.horaInicio}–{r.horaFin} hs
                        </span>
                        {r.lugar && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {r.lugar}
                          </span>
                        )}
                        <span>{r.cicloTitulo}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs font-bold text-ink-2 shrink-0">
                      <span>
                        {r.bloquesCount} act.
                        {r.duracionTotalMinutos > 0
                          ? ` (${formatearDuracion(r.duracionTotalMinutos)})`
                          : ''}
                      </span>
                      <ArrowRight className="w-4 h-4 text-brand" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drawer resumen al tocar una reunión */}
      <Drawer
        abierto={Boolean(reunionDetalle)}
        onCerrar={() => setReunionDetalle(null)}
        titulo={reunionDetalle?.titulo ?? ''}
        subtitulo={
          reunionDetalle
            ? `${formatearFecha(reunionDetalle.fecha)} · ${reunionDetalle.cicloTitulo}`
            : undefined
        }
        footer={
          reunionDetalle && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setReunionDetalle(null)}>
                Cerrar
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  const { cicloProgramaId, id } = reunionDetalle;
                  setReunionDetalle(null);
                  onAbrirReunion(cicloProgramaId, id);
                }}
              >
                <span>Abrir planificación</span>
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          )
        }
      >
        {reunionDetalle && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={varianteEstadoReunion(reunionDetalle.estado)}>
                {ESTADO_REUNION_LABEL[reunionDetalle.estado]}
              </Badge>
              <Badge variant="neutral">
                {reunionDetalle.bloquesCount} actividad
                {reunionDetalle.bloquesCount === 1 ? '' : 'es'}
                {reunionDetalle.duracionTotalMinutos > 0
                  ? ` (${formatearDuracion(reunionDetalle.duracionTotalMinutos)})`
                  : ''}
              </Badge>
            </div>

            <div className="s-panel rounded-xl p-3.5 space-y-2 text-sm text-ink-2">
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-brand shrink-0" />
                <span>
                  <strong className="text-ink">Horario:</strong> {reunionDetalle.horaInicio}–
                  {reunionDetalle.horaFin} hs
                </span>
              </p>
              {reunionDetalle.lugar && (
                <p className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-brand shrink-0" />
                  <span>
                    <strong className="text-ink">Lugar:</strong> {reunionDetalle.lugar}
                  </span>
                </p>
              )}
            </div>

            {reunionDetalle.objetivoReunion && (
              <div className="s-card rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Objetivo de la reunión
                </p>
                <p className="text-sm text-ink whitespace-pre-line">
                  {reunionDetalle.objetivoReunion}
                </p>
              </div>
            )}

            {reunionDetalle.materialesTraerFamilias && (
              <div className="s-card rounded-xl p-3.5 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                  Traen los chicos / familias
                </p>
                <p className="text-sm text-ink whitespace-pre-line">
                  {reunionDetalle.materialesTraerFamilias}
                </p>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </div>
  );
};
