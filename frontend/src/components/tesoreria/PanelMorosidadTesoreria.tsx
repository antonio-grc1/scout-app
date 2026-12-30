import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Award,
  CalendarClock,
  CreditCard,
  Loader2,
  MessageSquareText,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useCapabilities } from '../../core/capabilities';
import { esCargoVencido, hoyArgentinaIso } from '../../lib/cuotas';
import {
  formatearFecha,
  formatearMoneda,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import type { RespuestaMostrador } from '../../lib/mostradorCobranzas';
import {
  ESTADO_SEGUIMIENTO_LABEL,
  desactivarBeca,
  guardarBeca,
  guardarSeguimientoMorosidad,
  listarBecas,
  listarSeguimientosMorosidad,
  type BecaMiembroItem,
  type EstadoSeguimientoMorosidad,
  type SeguimientoMorosidadItem,
} from '../../services/becasMorosidad.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import {
  BotonExportar,
  Button,
  ConfirmImpactDialog,
  Drawer,
  Input,
  KpiCard,
  SegmentedTabs,
  Select,
  Textarea,
} from '../ui';

interface CargoMorosidadItem {
  id: number;
  usuarioId: number;
  montoFinal: number | string;
  montoPagado: number | string;
  estado: 'PENDIENTE' | 'PARCIAL' | 'PAGADO' | 'ANULADO';
  usuario: {
    id: number;
    dni: string;
    nombre: string;
    apellido: string;
    asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  };
  concepto: {
    id: number;
    nombre: string;
    tipo: string;
    cicloAnio: number;
    mes?: number | null;
    fechaVencimiento?: string | null;
  };
}

interface DeudorAgrupado {
  usuarioId: number;
  dni: string;
  nombre: string;
  apellido: string;
  unidad: string;
  asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  cantidadCuotas: number;
  totalAdeudado: number;
  conceptos: string[];
  tieneVencidas: boolean;
  seguimiento: SeguimientoMorosidadItem | null;
  beca: BecaMiembroItem | null;
}

interface PanelMorosidadTesoreriaProps {
  cicloAnio: number;
  unidadIdFiltro?: number;
  puedeCobrar: boolean;
  esHistorico?: boolean;
  puedeCobrarFila?: (miembro: {
    id: number;
    asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  }) => boolean;
  onCobrarMiembro: (miembro: { id: number; nombre: string; apellido: string; dni: string }) => void;
}

type FiltroEstadoMorosidad = 'VENCIDAS' | 'TODAS' | 'PARCIALES';
type FiltroSeguimiento = 'ALL' | EstadoSeguimientoMorosidad;
type SubVistaMorosidad = 'morosidad' | 'becas';

const ATAJOS_PORCENTAJE_BECA = [25, 50, 75, 100] as const;

const CLASE_BADGE_SEGUIMIENTO: Record<EstadoSeguimientoMorosidad, string> = {
  SIN_GESTION: 'bg-paper-2 border border-rule text-ink-muted',
  CONTACTADO: 's-badge-info',
  ACUERDO_PAGO: 's-badge-warn',
  EN_BECA: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30',
  RESUELTO: 's-badge-ok',
};

function formatearPorcentajeBeca(valor: number | string): string {
  const num = Number(valor);
  if (!Number.isFinite(num)) return '0%';
  return Number.isInteger(num) ? `${num}%` : `${num.toFixed(2).replace(/\.?0+$/, '')}%`;
}

export const PanelMorosidadTesoreria: React.FC<PanelMorosidadTesoreriaProps> = ({
  cicloAnio,
  unidadIdFiltro,
  puedeCobrar,
  esHistorico = false,
  puedeCobrarFila,
  onCobrarMiembro,
}) => {
  const caps = useCapabilities();
  const miUsuarioId = useAuthStore((s) => s.usuario?.id ?? null);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();

  const [subVista, setSubVista] = useState<SubVistaMorosidad>('morosidad');
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoMorosidad>('VENCIDAS');
  const [filtroSeguimiento, setFiltroSeguimiento] = useState<FiltroSeguimiento>('ALL');
  const [conceptoIdFiltro, setConceptoIdFiltro] = useState<string>('ALL');

  const [busquedaBecas, setBusquedaBecas] = useState('');
  const [soloBecasActivas, setSoloBecasActivas] = useState(true);

  // Drawer de seguimiento
  const [segTarget, setSegTarget] = useState<{
    usuarioId: number;
    nombre: string;
    apellido: string;
    dni: string;
  } | null>(null);
  const [segEstado, setSegEstado] = useState<EstadoSeguimientoMorosidad>('CONTACTADO');
  const [segFecha, setSegFecha] = useState('');
  const [segNota, setSegNota] = useState('');

  // Drawer de beca
  const [becaDrawerAbierto, setBecaDrawerAbierto] = useState(false);
  const [becaMiembroFijo, setBecaMiembroFijo] = useState<{
    usuarioId: number;
    nombre: string;
    apellido: string;
    dni: string;
  } | null>(null);
  const [becaUsuarioSelId, setBecaUsuarioSelId] = useState<string>('');
  const [becaBuscarMiembro, setBecaBuscarMiembro] = useState('');
  const [becaExistenteId, setBecaExistenteId] = useState<number | null>(null);
  const [becaPorcentaje, setBecaPorcentaje] = useState('50');
  const [becaAplicaCuotas, setBecaAplicaCuotas] = useState(true);
  const [becaAplicaCampamentos, setBecaAplicaCampamentos] = useState(false);
  const [becaMotivo, setBecaMotivo] = useState('');
  const [becaRecalcular, setBecaRecalcular] = useState(true);
  const [becaADesactivar, setBecaADesactivar] = useState<BecaMiembroItem | null>(null);

  const hoyIso = hoyArgentinaIso();

  const cargosQuery = useQuery({
    queryKey: ['tesoreria-morosidad', cicloAnio, unidadIdFiltro ?? 'ALL'],
    staleTime: 30_000,
    queryFn: async () => {
      const res = await api.get('/tesoreria/cargos', {
        params: {
          cicloAnio,
          soloImpagos: true,
          ...(unidadIdFiltro ? { unidadId: unidadIdFiltro } : {}),
        },
      });
      return Array.isArray(res.data) ? (res.data as CargoMorosidadItem[]) : [];
    },
  });

  const becasQuery = useQuery({
    queryKey: ['tesoreria-becas', cicloAnio, unidadIdFiltro ?? 'ALL'],
    staleTime: 30_000,
    queryFn: () =>
      listarBecas({
        cicloAnio,
        ...(unidadIdFiltro ? { unidadId: unidadIdFiltro } : {}),
      }),
  });

  const seguimientosQuery = useQuery({
    queryKey: ['tesoreria-morosidad-seguimientos', cicloAnio, unidadIdFiltro ?? 'ALL'],
    staleTime: 30_000,
    queryFn: () =>
      listarSeguimientosMorosidad({
        cicloAnio,
        ...(unidadIdFiltro ? { unidadId: unidadIdFiltro } : {}),
      }),
  });

  // Miembros para elegir en "Nueva beca" (solo se consulta cuando el drawer se abre sin miembro fijo)
  const mostradorQuery = useQuery({
    queryKey: ['tesoreria-mostrador-becas', unidadIdFiltro ?? 'ALL'],
    enabled: becaDrawerAbierto && !becaMiembroFijo,
    staleTime: 60_000,
    queryFn: async () =>
      (
        await api.get('/tesoreria/mostrador', {
          params: unidadIdFiltro ? { unidadId: unidadIdFiltro } : {},
        })
      ).data as RespuestaMostrador,
  });

  const invalidarTesoreria = () => {
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-becas'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-morosidad-seguimientos'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-morosidad'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-mostrador'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-cargos'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-planes'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-conceptos'] });
    void queryClient.invalidateQueries({ queryKey: ['tesoreria-detalle-cobro'] });
    void queryClient.invalidateQueries({ queryKey: ['comprobantes-gestion'] });
  };

  const seguimientoMutation = useMutation({
    mutationFn: () => {
      if (!segTarget) throw new Error('Sin miembro seleccionado');
      return guardarSeguimientoMorosidad(segTarget.usuarioId, {
        cicloAnio,
        estado: segEstado,
        fechaCompromiso: segFecha || null,
        nota: segNota.trim() || null,
      });
    },
    onSuccess: () => {
      mostrarToast('Seguimiento guardado correctamente.');
      setSegTarget(null);
      invalidarTesoreria();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar el seguimiento.'), 'error');
    },
  });

  const guardarBecaMutation = useMutation({
    mutationFn: () => {
      const targetId = becaMiembroFijo?.usuarioId ?? Number(becaUsuarioSelId);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new Error('Elegí un miembro para asignar la beca.');
      }
      const pct = Number(becaPorcentaje.replace(',', '.'));
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new Error('El porcentaje debe estar entre 0 y 100.');
      }
      return guardarBeca(targetId, {
        cicloAnio,
        porcentaje: pct,
        aplicaACuotas: becaAplicaCuotas,
        aplicaACampamentos: becaAplicaCampamentos,
        motivo: becaMotivo.trim() || null,
        activa: true,
        recalcularCargosPendientes: becaRecalcular,
      });
    },
    onSuccess: (res) => {
      const detalle =
        res.cargosRecalculados > 0
          ? ` Se recalcularon ${res.cargosRecalculados} ${res.cargosRecalculados === 1 ? 'cuota' : 'cuotas'}.`
          : '';
      const saldoTxt =
        res.montoLiberadoTotal > 0
          ? ` Se acreditaron ${formatearMoneda(res.montoLiberadoTotal)} a saldo a favor.`
          : '';
      mostrarToast(`Beca guardada.${detalle}${saldoTxt}`);
      setBecaDrawerAbierto(false);
      invalidarTesoreria();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar la beca.'), 'error');
    },
  });

  const desactivarBecaMutation = useMutation({
    mutationFn: (id: number) => desactivarBeca(id),
    onSuccess: (res) => {
      const detalle =
        res.cargosRecalculados > 0
          ? ` Se actualizaron ${res.cargosRecalculados} ${res.cargosRecalculados === 1 ? 'cuota' : 'cuotas'}.`
          : '';
      mostrarToast(`Beca desactivada.${detalle}`);
      setBecaADesactivar(null);
      setBecaDrawerAbierto(false);
      invalidarTesoreria();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos desactivar la beca.'), 'error');
    },
  });

  const mapaSeguimientos = useMemo(() => {
    const mapa = new Map<number, SeguimientoMorosidadItem>();
    for (const s of seguimientosQuery.data ?? []) {
      mapa.set(s.usuarioId, s);
    }
    return mapa;
  }, [seguimientosQuery.data]);

  const mapaBecasActivas = useMemo(() => {
    const mapa = new Map<number, BecaMiembroItem>();
    for (const b of becasQuery.data ?? []) {
      if (b.activa) mapa.set(b.usuarioId, b);
    }
    return mapa;
  }, [becasQuery.data]);

  const cargosImpagos = useMemo(() => {
    const lista = cargosQuery.data ?? [];
    return lista.filter((c) => {
      if (c.estado !== 'PENDIENTE' && c.estado !== 'PARCIAL') return false;
      const saldo = Number(c.montoFinal) - Number(c.montoPagado);
      return saldo > 0.009;
    });
  }, [cargosQuery.data]);

  const conceptosDisponibles = useMemo(() => {
    const mapa = new Map<number, string>();
    for (const c of cargosImpagos) {
      if (c.concepto?.id && !mapa.has(c.concepto.id)) {
        mapa.set(c.concepto.id, c.concepto.nombre);
      }
    }
    return [...mapa.entries()]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [cargosImpagos]);

  useEffect(() => {
    if (
      conceptoIdFiltro !== 'ALL' &&
      !conceptosDisponibles.some((c) => String(c.id) === conceptoIdFiltro)
    ) {
      setConceptoIdFiltro('ALL');
    }
  }, [conceptosDisponibles, conceptoIdFiltro]);

  const cargosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return cargosImpagos.filter((c) => {
      if (conceptoIdFiltro !== 'ALL' && String(c.concepto?.id) !== conceptoIdFiltro) return false;
      const estaVencida = esCargoVencido(c);
      if (filtroEstado === 'VENCIDAS' && !estaVencida) return false;
      if (filtroEstado === 'PARCIALES' && c.estado !== 'PARCIAL') return false;
      if (q) {
        const texto = `${c.usuario.apellido} ${c.usuario.nombre} ${c.usuario.dni} ${c.concepto?.nombre ?? ''}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [cargosImpagos, conceptoIdFiltro, filtroEstado, busqueda]);

  const deudores = useMemo<DeudorAgrupado[]>(() => {
    const mapa = new Map<number, DeudorAgrupado>();
    for (const c of cargosFiltrados) {
      const saldo = Math.max(0, Number(c.montoFinal) - Number(c.montoPagado));
      const vencida = esCargoVencido(c);
      const existente = mapa.get(c.usuarioId);
      if (existente) {
        existente.cantidadCuotas += 1;
        existente.totalAdeudado = Math.round((existente.totalAdeudado + saldo) * 100) / 100;
        if (c.concepto?.nombre && !existente.conceptos.includes(c.concepto.nombre)) {
          existente.conceptos.push(c.concepto.nombre);
        }
        if (vencida) existente.tieneVencidas = true;
      } else {
        mapa.set(c.usuarioId, {
          usuarioId: c.usuarioId,
          dni: c.usuario.dni,
          nombre: c.usuario.nombre,
          apellido: c.usuario.apellido,
          unidad: c.usuario.asignaciones?.[0]?.unidad?.nombre ?? 'Sin sección',
          asignaciones: c.usuario.asignaciones,
          cantidadCuotas: 1,
          totalAdeudado: Math.round(saldo * 100) / 100,
          conceptos: c.concepto?.nombre ? [c.concepto.nombre] : [],
          tieneVencidas: vencida,
          seguimiento: mapaSeguimientos.get(c.usuarioId) ?? null,
          beca: mapaBecasActivas.get(c.usuarioId) ?? null,
        });
      }
    }
    const lista = [...mapa.values()];
    const filtrados =
      filtroSeguimiento === 'ALL'
        ? lista
        : lista.filter((d) => (d.seguimiento?.estado ?? 'SIN_GESTION') === filtroSeguimiento);
    return filtrados.sort((a, b) => b.totalAdeudado - a.totalAdeudado);
  }, [cargosFiltrados, mapaSeguimientos, mapaBecasActivas, filtroSeguimiento]);

  const totalAdeudado = useMemo(
    () => deudores.reduce((acc, d) => acc + d.totalAdeudado, 0),
    [deudores],
  );

  const becasListadas = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaBecas);
    return (becasQuery.data ?? []).filter((b) => {
      if (soloBecasActivas && !b.activa) return false;
      if (q) {
        const texto = `${b.usuario.apellido} ${b.usuario.nombre} ${b.usuario.dni} ${b.motivo ?? ''}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [becasQuery.data, soloBecasActivas, busquedaBecas]);

  const statsBecas = useMemo(() => {
    const activas = (becasQuery.data ?? []).filter((b) => b.activa);
    const total = activas.length;
    const promedio =
      total > 0
        ? Math.round((activas.reduce((acc, b) => acc + Number(b.porcentaje), 0) / total) * 10) / 10
        : 0;
    const conCampamentos = activas.filter((b) => b.aplicaACampamentos).length;
    return { total, promedio, conCampamentos };
  }, [becasQuery.data]);

  const candidatosNuevaBeca = useMemo(() => {
    const q = normalizarTextoBusqueda(becaBuscarMiembro);
    const lista = mostradorQuery.data?.miembros ?? [];
    return lista
      .filter((m) => m.id !== miUsuarioId)
      .filter((m) => {
        if (!q) return true;
        return normalizarTextoBusqueda(`${m.apellido} ${m.nombre} ${m.dni} ${m.unidadNombre}`).includes(
          q,
        );
      })
      .slice(0, 60);
  }, [mostradorQuery.data, becaBuscarMiembro, miUsuarioId]);

  const abrirSeguimiento = (d: DeudorAgrupado) => {
    setSegTarget({
      usuarioId: d.usuarioId,
      nombre: d.nombre,
      apellido: d.apellido,
      dni: d.dni,
    });
    setSegEstado(d.seguimiento?.estado ?? 'CONTACTADO');
    setSegFecha(d.seguimiento?.fechaCompromiso ? d.seguimiento.fechaCompromiso.slice(0, 10) : '');
    setSegNota(d.seguimiento?.nota ?? '');
  };

  const abrirDrawerBeca = (
    miembro?: { usuarioId: number; nombre: string; apellido: string; dni: string } | null,
    beca?: BecaMiembroItem | null,
  ) => {
    if (miembro) {
      setBecaMiembroFijo(miembro);
      setBecaUsuarioSelId(String(miembro.usuarioId));
      const existente = beca ?? (becasQuery.data ?? []).find((b) => b.usuarioId === miembro.usuarioId) ?? null;
      setBecaExistenteId(existente?.activa ? existente.id : null);
      setBecaPorcentaje(existente ? String(Number(existente.porcentaje)) : '50');
      setBecaAplicaCuotas(existente ? existente.aplicaACuotas : true);
      setBecaAplicaCampamentos(existente ? existente.aplicaACampamentos : false);
      setBecaMotivo(existente?.motivo ?? '');
    } else {
      setBecaMiembroFijo(null);
      setBecaUsuarioSelId('');
      setBecaBuscarMiembro('');
      setBecaExistenteId(null);
      setBecaPorcentaje('50');
      setBecaAplicaCuotas(true);
      setBecaAplicaCampamentos(false);
      setBecaMotivo('');
    }
    setBecaRecalcular(true);
    setBecaDrawerAbierto(true);
  };

  const construirExport = () => {
    const columnas: ColumnaExportacion<DeudorAgrupado>[] = [
      { header: 'Apellido', clave: 'apellido', ancho: 20 },
      { header: 'Nombre', clave: 'nombre', ancho: 20 },
      { header: 'DNI', clave: 'dni', ancho: 14 },
      { header: 'Unidad', clave: 'unidad', ancho: 22 },
      { header: 'Conceptos adeudados', formatear: (d) => d.conceptos.join(', '), ancho: 36 },
      { header: 'Cantidad cuotas', clave: 'cantidadCuotas', ancho: 14 },
      { header: 'Total adeudado', clave: 'totalAdeudado', ancho: 16 },
      {
        header: 'Seguimiento',
        formatear: (d) => ESTADO_SEGUIMIENTO_LABEL[d.seguimiento?.estado ?? 'SIN_GESTION'],
        ancho: 18,
      },
      {
        header: 'Compromiso',
        formatear: (d) =>
          d.seguimiento?.fechaCompromiso ? formatearFecha(d.seguimiento.fechaCompromiso) : '',
        ancho: 14,
      },
      {
        header: 'Beca (%)',
        formatear: (d) => (d.beca ? formatearPorcentajeBeca(d.beca.porcentaje) : ''),
        ancho: 12,
      },
    ];
    return {
      nombreArchivo: `Morosidad_${cicloAnio}_${hoyIso}`,
      nombreHoja: `Morosidad ${cicloAnio}`,
      columnas,
      filas: deudores,
      resumenSuperior: [
        { etiqueta: 'Ciclo', valor: String(cicloAnio) },
        { etiqueta: 'Filtro', valor: filtroEstado },
        { etiqueta: 'Seguimiento', valor: filtroSeguimiento },
        { etiqueta: 'Miembros con deuda', valor: deudores.length },
        { etiqueta: 'Total adeudado', valor: formatearMoneda(totalAdeudado) },
      ],
    };
  };

  const puedeEditarFila = (usuarioId: number, asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>) =>
    !esHistorico &&
    caps.canAjustarCuotas &&
    (!puedeCobrarFila || puedeCobrarFila({ id: usuarioId, asignaciones }));

  return (
    <div className="space-y-4 s-anim-tab">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <SegmentedTabs<SubVistaMorosidad>
          variant="underline"
          activeId={subVista}
          onChange={setSubVista}
          ariaLabel="Morosidad y becas"
          items={[
            {
              id: 'morosidad',
              label: 'Morosidad y seguimiento',
              badge:
                deudores.length > 0 ? (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold s-badge-warn">
                    {deudores.length}
                  </span>
                ) : undefined,
            },
            {
              id: 'becas',
              label: 'Becas del ciclo',
              badge:
                statsBecas.total > 0 ? (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300">
                    {statsBecas.total}
                  </span>
                ) : undefined,
            },
          ]}
        />

        {subVista === 'becas' && caps.canAjustarCuotas && (
          <Button type="button" variant="primary" size="sm" onClick={() => abrirDrawerBeca(null)}>
            <Plus className="w-4 h-4" />
            <span>Nueva beca</span>
          </Button>
        )}
      </div>

      {subVista === 'morosidad' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard
              label="Miembros con deuda"
              value={cargosQuery.isLoading ? '—' : String(deudores.length)}
              hint={filtroEstado === 'VENCIDAS' ? 'Con cuotas vencidas' : 'Con cuotas impagas'}
              tone={deudores.length > 0 ? 'warn' : 'ok'}
            />
            <KpiCard
              label="Cuotas impagas"
              value={cargosQuery.isLoading ? '—' : String(cargosFiltrados.length)}
              hint={`Ciclo ${cicloAnio}`}
              tone="neutral"
            />
            <KpiCard
              label="Total adeudado"
              value={cargosQuery.isLoading ? '—' : formatearMoneda(totalAdeudado)}
              hint="Suma sobre el filtro actual"
              tone={totalAdeudado > 0 ? 'warn' : 'ok'}
            />
          </div>

          <div className="s-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por apellido, nombre, DNI o concepto..."
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
                />
                {busqueda && (
                  <button
                    type="button"
                    onClick={() => setBusqueda('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['VENCIDAS', 'Solo vencidas'],
                    ['TODAS', 'Todas impagas'],
                    ['PARCIALES', 'Parciales'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFiltroEstado(id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      filtroEstado === id
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-end justify-between">
              <div className="flex flex-col sm:flex-row gap-3 flex-1">
                <div className="w-full sm:w-56">
                  <Select
                    label="Concepto"
                    value={conceptoIdFiltro}
                    onChange={(e) => setConceptoIdFiltro(e.target.value)}
                  >
                    <option value="ALL">Todos los conceptos</option>
                    {conceptosDisponibles.map((c) => (
                      <option key={c.id} value={String(c.id)}>
                        {c.nombre}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="w-full sm:w-56">
                  <Select
                    label="Seguimiento"
                    value={filtroSeguimiento}
                    onChange={(e) => setFiltroSeguimiento(e.target.value as FiltroSeguimiento)}
                  >
                    <option value="ALL">Todos los estados</option>
                    {(Object.keys(ESTADO_SEGUIMIENTO_LABEL) as EstadoSeguimientoMorosidad[]).map(
                      (estado) => (
                        <option key={estado} value={estado}>
                          {ESTADO_SEGUIMIENTO_LABEL[estado]}
                        </option>
                      ),
                    )}
                  </Select>
                </div>
              </div>

              <BotonExportar
                size="md"
                disabled={deudores.length === 0}
                tituloSeccionPrincipal="Morosidad filtrada"
                onExportarExcel={() => exportarAExcel(construirExport())}
                onExportarCSV={() => exportarACSV(construirExport())}
                tituloTooltip="Exportar listado de deudores"
              />
            </div>
          </div>

          {cargosQuery.isLoading ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>Calculando estado de morosidad…</span>
            </div>
          ) : cargosQuery.isError ? (
            <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
              <span>No pudimos cargar el estado de morosidad.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void cargosQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : deudores.length === 0 ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-1">
              <AlertCircle className="w-7 h-7 mx-auto opacity-50" />
              <p className="font-bold text-ink">Sin deudas para el filtro seleccionado</p>
              <p>Probá cambiar a &ldquo;Todas impagas&rdquo; o quitar los filtros.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {deudores.map((d) => {
                const estadoSeg = d.seguimiento?.estado ?? 'SIN_GESTION';
                const permiteEditar = puedeEditarFila(d.usuarioId, d.asignaciones);
                const esPropio = miUsuarioId === d.usuarioId;
                return (
                  <article
                    key={d.usuarioId}
                    className="s-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-ink text-base">
                          {d.apellido}, {d.nombre}
                        </h3>
                        <span className="text-xs font-semibold text-ink-muted">
                          DNI {d.dni} • {d.unidad}
                        </span>
                        {d.tieneVencidas && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-err">
                            Vencida
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${CLASE_BADGE_SEGUIMIENTO[estadoSeg]}`}
                        >
                          {ESTADO_SEGUIMIENTO_LABEL[estadoSeg]}
                        </span>
                        {d.beca && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                            Beca {formatearPorcentajeBeca(d.beca.porcentaje)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {d.conceptos.slice(0, 4).map((nombre) => (
                          <span
                            key={nombre}
                            className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-2"
                          >
                            {nombre}
                          </span>
                        ))}
                        {d.conceptos.length > 4 && (
                          <span className="px-2 py-0.5 rounded-lg bg-paper-2 text-xs font-semibold text-ink-muted">
                            +{d.conceptos.length - 4} más
                          </span>
                        )}
                      </div>

                      {(d.seguimiento?.fechaCompromiso || d.seguimiento?.nota) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                          {d.seguimiento.fechaCompromiso && (
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <CalendarClock className="w-3.5 h-3.5" />
                              Compromiso: {formatearFecha(d.seguimiento.fechaCompromiso)}
                            </span>
                          )}
                          {d.seguimiento.nota && (
                            <span className="truncate max-w-md">{d.seguimiento.nota}</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 shrink-0">
                      <div className="text-left lg:text-right mr-2">
                        <span className="block text-lg font-black text-rose-600 dark:text-rose-400 s-tabular">
                          {formatearMoneda(d.totalAdeudado)}
                        </span>
                        <span className="block text-xs text-ink-muted font-semibold">
                          {d.cantidadCuotas} {d.cantidadCuotas === 1 ? 'cuota' : 'cuotas'}
                        </span>
                      </div>

                      {permiteEditar && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => abrirSeguimiento(d)}
                        >
                          <MessageSquareText className="w-4 h-4" />
                          <span>Seguimiento</span>
                        </Button>
                      )}

                      {permiteEditar && !esPropio && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            abrirDrawerBeca(
                              {
                                usuarioId: d.usuarioId,
                                nombre: d.nombre,
                                apellido: d.apellido,
                                dni: d.dni,
                              },
                              d.beca,
                            )
                          }
                        >
                          <Award className="w-4 h-4" />
                          <span>{d.beca ? 'Beca' : 'Becar'}</span>
                        </Button>
                      )}

                      {puedeCobrar &&
                        (!puedeCobrarFila ||
                          puedeCobrarFila({ id: d.usuarioId, asignaciones: d.asignaciones })) && (
                          <Button
                            type="button"
                            variant="tonal"
                            size="sm"
                            onClick={() =>
                              onCobrarMiembro({
                                id: d.usuarioId,
                                nombre: d.nombre,
                                apellido: d.apellido,
                                dni: d.dni,
                              })
                            }
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>Cobrar</span>
                          </Button>
                        )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard
              label="Becas activas"
              value={becasQuery.isLoading ? '—' : String(statsBecas.total)}
              hint={`Ciclo ${cicloAnio}`}
              tone="neutral"
            />
            <KpiCard
              label="Promedio de beca"
              value={becasQuery.isLoading ? '—' : `${statsBecas.promedio}%`}
              hint="Sobre becas activas"
              tone="neutral"
            />
            <KpiCard
              label="Incluyen campamentos"
              value={becasQuery.isLoading ? '—' : String(statsBecas.conCampamentos)}
              hint="Con descuento aplicado a salidas"
              tone="neutral"
            />
          </div>

          <div className="s-card rounded-2xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busquedaBecas}
                onChange={(e) => setBusquedaBecas(e.target.value)}
                placeholder="Buscar por apellido, nombre, DNI o motivo..."
                className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
              />
              {busquedaBecas && (
                <button
                  type="button"
                  onClick={() => setBusquedaBecas('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSoloBecasActivas(true)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  soloBecasActivas
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                }`}
              >
                Solo activas
              </button>
              <button
                type="button"
                onClick={() => setSoloBecasActivas(false)}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  !soloBecasActivas
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                }`}
              >
                Todas
              </button>
            </div>
          </div>

          {becasQuery.isLoading ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>Cargando becas del ciclo…</span>
            </div>
          ) : becasQuery.isError ? (
            <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
              <span>No pudimos cargar las becas del ciclo.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void becasQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : becasListadas.length === 0 ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
              <Award className="w-7 h-7 mx-auto opacity-50" />
              <p className="font-bold text-ink">No hay becas registradas en el ciclo {cicloAnio}</p>
              <p>Podés otorgar una beca desde el botón &ldquo;Nueva beca&rdquo; o desde Morosidad.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {becasListadas.map((b) => {
                const unidad = b.usuario.asignaciones?.[0]?.unidad?.nombre ?? 'Sin sección';
                const permiteEditar =
                  puedeEditarFila(b.usuarioId, b.usuario.asignaciones) &&
                  miUsuarioId !== b.usuarioId;
                return (
                  <article
                    key={b.id}
                    className="s-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-ink text-base">
                          {b.usuario.apellido}, {b.usuario.nombre}
                        </h3>
                        <span className="text-xs font-semibold text-ink-muted">
                          DNI {b.usuario.dni} • {unidad}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            b.activa
                              ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30'
                              : 'bg-paper-2 border border-rule text-ink-muted'
                          }`}
                        >
                          {b.activa ? `${formatearPorcentajeBeca(b.porcentaje)}` : 'Inactiva'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        {b.aplicaACuotas && (
                          <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule font-semibold text-ink-2">
                            Cuotas
                          </span>
                        )}
                        {b.aplicaACampamentos && (
                          <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule font-semibold text-ink-2">
                            Campamentos
                          </span>
                        )}
                        {b.otorgadaPor && (
                          <span>
                            Otorgada por {b.otorgadaPor.nombre} {b.otorgadaPor.apellido}
                          </span>
                        )}
                      </div>
                      {b.motivo && <p className="text-xs text-ink-2">{b.motivo}</p>}
                    </div>

                    {permiteEditar && (
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            abrirDrawerBeca(
                              {
                                usuarioId: b.usuarioId,
                                nombre: b.usuario.nombre,
                                apellido: b.usuario.apellido,
                                dni: b.usuario.dni,
                              },
                              b,
                            )
                          }
                        >
                          Editar
                        </Button>
                        {b.activa && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setBecaADesactivar(b)}
                            aria-label="Desactivar beca"
                          >
                            <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                          </Button>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Drawer Seguimiento de Morosidad */}
      <Drawer
        abierto={segTarget !== null}
        onCerrar={() => {
          if (!seguimientoMutation.isPending) setSegTarget(null);
        }}
        titulo="Seguimiento de morosidad"
        subtitulo={
          segTarget
            ? `${segTarget.apellido}, ${segTarget.nombre} · DNI ${segTarget.dni} · Ciclo ${cicloAnio}`
            : undefined
        }
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setSegTarget(null)}
              disabled={seguimientoMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => seguimientoMutation.mutate()}
              disabled={seguimientoMutation.isPending}
            >
              {seguimientoMutation.isPending ? 'Guardando…' : 'Guardar seguimiento'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Select
            label="Estado de gestión"
            value={segEstado}
            onChange={(e) => setSegEstado(e.target.value as EstadoSeguimientoMorosidad)}
          >
            {(Object.keys(ESTADO_SEGUIMIENTO_LABEL) as EstadoSeguimientoMorosidad[]).map((est) => (
              <option key={est} value={est}>
                {ESTADO_SEGUIMIENTO_LABEL[est]}
              </option>
            ))}
          </Select>

          <Input
            label="Fecha de compromiso de pago (opcional)"
            type="date"
            value={segFecha}
            onChange={(e) => setSegFecha(e.target.value)}
          />

          <Textarea
            label="Nota interna (opcional)"
            rows={4}
            maxLength={600}
            value={segNota}
            onChange={(e) => setSegNota(e.target.value)}
            placeholder="Ej: Se habló con la familia por WhatsApp, abonan el 10/05."
          />
        </div>
      </Drawer>

      {/* Drawer Beca */}
      <Drawer
        abierto={becaDrawerAbierto}
        onCerrar={() => {
          if (!guardarBecaMutation.isPending && !desactivarBecaMutation.isPending) {
            setBecaDrawerAbierto(false);
          }
        }}
        titulo={becaExistenteId ? 'Editar beca' : 'Otorgar beca'}
        subtitulo={
          becaMiembroFijo
            ? `${becaMiembroFijo.apellido}, ${becaMiembroFijo.nombre} · DNI ${becaMiembroFijo.dni} · Ciclo ${cicloAnio}`
            : `Ciclo ${cicloAnio}`
        }
        mode="drawer"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <div>
              {becaExistenteId !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={guardarBecaMutation.isPending || desactivarBecaMutation.isPending}
                  onClick={() => {
                    const b = (becasQuery.data ?? []).find((x) => x.id === becaExistenteId);
                    if (b) setBecaADesactivar(b);
                  }}
                >
                  <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span className="text-rose-600 dark:text-rose-400">Desactivar</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setBecaDrawerAbierto(false)}
                disabled={guardarBecaMutation.isPending || desactivarBecaMutation.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => guardarBecaMutation.mutate()}
                disabled={
                  guardarBecaMutation.isPending ||
                  (!becaMiembroFijo && !becaUsuarioSelId) ||
                  (!becaAplicaCuotas && !becaAplicaCampamentos)
                }
              >
                {guardarBecaMutation.isPending ? 'Guardando…' : 'Guardar beca'}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {!becaMiembroFijo && (
            <div className="space-y-2">
              <Input
                label="Buscar miembro"
                value={becaBuscarMiembro}
                onChange={(e) => setBecaBuscarMiembro(e.target.value)}
                placeholder="Filtrar por apellido, nombre, DNI o rama…"
              />
              <Select
                label="Miembro"
                value={becaUsuarioSelId}
                onChange={(e) => setBecaUsuarioSelId(e.target.value)}
                disabled={mostradorQuery.isLoading}
              >
                <option value="">
                  {mostradorQuery.isLoading ? 'Cargando miembros…' : 'Elegí un miembro'}
                </option>
                {candidatosNuevaBeca.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    {m.apellido}, {m.nombre} — DNI {m.dni} ({m.unidadNombre})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-xs font-bold text-ink-2">Porcentaje de beca</span>
            <div className="flex flex-wrap gap-2">
              {ATAJOS_PORCENTAJE_BECA.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setBecaPorcentaje(String(pct))}
                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    Number(becaPorcentaje) === pct
                      ? 'bg-brand text-brand-contrast border-brand'
                      : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <Input
              label="Porcentaje exacto (0 a 100)"
              type="number"
              min={0}
              max={100}
              step={0.01}
              value={becaPorcentaje}
              onChange={(e) => setBecaPorcentaje(e.target.value)}
            />
            <p className="text-xs text-ink-muted">
              No se acumula con descuento por hermanos: siempre se aplica el porcentaje mayor.
            </p>
          </div>

          <div className="space-y-2 rounded-xl border border-rule bg-paper-2 p-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={becaAplicaCuotas}
                onChange={(e) => setBecaAplicaCuotas(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Aplica a cuotas y cobros generales</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={becaAplicaCampamentos}
                onChange={(e) => setBecaAplicaCampamentos(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Aplica a campamentos</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer pt-1 border-t border-rule">
              <input
                type="checkbox"
                checked={becaRecalcular}
                onChange={(e) => setBecaRecalcular(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Recalcular cuotas pendientes del ciclo {cicloAnio}</span>
            </label>
          </div>

          <Textarea
            label="Motivo (opcional)"
            rows={3}
            maxLength={500}
            value={becaMotivo}
            onChange={(e) => setBecaMotivo(e.target.value)}
            placeholder="Ej: Situación económica familiar evaluada por jefatura."
          />
        </div>
      </Drawer>

      <ConfirmImpactDialog
        abierto={becaADesactivar !== null}
        onCerrar={() => setBecaADesactivar(null)}
        onConfirmar={() => {
          if (becaADesactivar) desactivarBecaMutation.mutate(becaADesactivar.id);
        }}
        titulo="Desactivar beca"
        mensaje={
          becaADesactivar
            ? `Se desactivará la beca del ${formatearPorcentajeBeca(becaADesactivar.porcentaje)} de ${becaADesactivar.usuario.apellido}, ${becaADesactivar.usuario.nombre} y se recalcularán sus cuotas pendientes del ciclo ${cicloAnio}.`
            : ''
        }
        textoConfirmar="Desactivar beca"
        tipoImpacto="danger"
        peligroso
        cargando={desactivarBecaMutation.isPending}
      />
    </div>
  );
};
