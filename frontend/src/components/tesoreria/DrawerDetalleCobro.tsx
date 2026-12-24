import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Loader2, Search, Users, X } from 'lucide-react';
import { api } from '../../api/client';
import {
  NOMBRES_MESES_CORTOS,
  formatearMoneda,
  normalizarTextoBusqueda,
} from '../../lib/formatters';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import { BotonExportar, Button, Drawer, Select } from '../ui';

export interface CobroDetalleTarget {
  tipo: 'CONCEPTO' | 'PLAN';
  id: number;
  nombre: string;
  cicloAnio: number;
  montoReferencia?: number;
  subtitulo?: string;
  conceptosMes?: Array<{ id: number; mes: number | null; nombre: string }>;
}

interface CargoDetalleItem {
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

interface MiembroCobroAgrupado {
  usuarioId: number;
  dni: string;
  nombre: string;
  apellido: string;
  unidad: string;
  asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  totalFacturado: number;
  totalPagado: number;
  totalPendiente: number;
  cantidadCargos: number;
  cantidadPendientes: number;
  mesesPendientes: number[];
  estadoAgregado: 'PENDIENTE' | 'PARCIAL' | 'PAGADO';
}

type FiltroEstadoDetalle = 'PENDIENTES' | 'PAGADOS' | 'TODOS';

interface DrawerDetalleCobroProps {
  target: CobroDetalleTarget | null;
  unidadIdFiltro?: number;
  puedeCobrar: boolean;
  puedeCobrarFila?: (miembro: {
    id: number;
    asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  }) => boolean;
  onCerrar: () => void;
  onCobrarMiembro: (miembro: { id: number; nombre: string; apellido: string; dni: string }) => void;
}

export const DrawerDetalleCobro: React.FC<DrawerDetalleCobroProps> = ({
  target,
  unidadIdFiltro,
  puedeCobrar,
  puedeCobrarFila,
  onCerrar,
  onCobrarMiembro,
}) => {
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoDetalle>('PENDIENTES');
  const [busqueda, setBusqueda] = useState('');
  const [mesFiltro, setMesFiltro] = useState<string>('ALL');

  useEffect(() => {
    if (target) {
      setFiltroEstado('PENDIENTES');
      setBusqueda('');
      setMesFiltro('ALL');
    }
  }, [target?.tipo, target?.id]);

  const cargosQuery = useQuery({
    queryKey: ['tesoreria-detalle-cobro', target?.tipo, target?.id, unidadIdFiltro ?? 'ALL'],
    enabled: Boolean(target),
    staleTime: 15_000,
    queryFn: async () => {
      if (!target) return [];
      const res = await api.get('/tesoreria/cargos', {
        params: {
          ...(target.tipo === 'CONCEPTO'
            ? { conceptoId: target.id }
            : { planCuotaMensualId: target.id }),
          ...(unidadIdFiltro ? { unidadId: unidadIdFiltro } : {}),
        },
      });
      return Array.isArray(res.data) ? (res.data as CargoDetalleItem[]) : [];
    },
  });

  const cargosActivos = useMemo(
    () => (cargosQuery.data ?? []).filter((c) => c.estado !== 'ANULADO'),
    [cargosQuery.data],
  );

  const mesesDisponibles = useMemo(() => {
    if (target?.tipo !== 'PLAN') return [];
    const set = new Set<number>();
    for (const c of cargosActivos) {
      if (typeof c.concepto?.mes === 'number') set.add(c.concepto.mes);
    }
    return [...set].sort((a, b) => a - b);
  }, [target?.tipo, cargosActivos]);

  const cargosPorMes = useMemo(() => {
    if (mesFiltro === 'ALL') return cargosActivos;
    const mesNum = Number(mesFiltro);
    return cargosActivos.filter((c) => c.concepto?.mes === mesNum);
  }, [cargosActivos, mesFiltro]);

  const miembros = useMemo<MiembroCobroAgrupado[]>(() => {
    const mapa = new Map<number, MiembroCobroAgrupado & { mesesSet: Set<number> }>();
    for (const c of cargosPorMes) {
      const finalCts = Math.round(Number(c.montoFinal) * 100);
      const pagadoCts = Math.round(Number(c.montoPagado) * 100);
      const pendCts = Math.max(0, finalCts - pagadoCts);
      const existente = mapa.get(c.usuarioId);
      if (existente) {
        existente.totalFacturado = (Math.round(existente.totalFacturado * 100) + finalCts) / 100;
        existente.totalPagado = (Math.round(existente.totalPagado * 100) + pagadoCts) / 100;
        existente.totalPendiente = (Math.round(existente.totalPendiente * 100) + pendCts) / 100;
        existente.cantidadCargos += 1;
        if (pendCts > 0) {
          existente.cantidadPendientes += 1;
          if (typeof c.concepto?.mes === 'number') existente.mesesSet.add(c.concepto.mes);
        }
      } else {
        const mesesSet = new Set<number>();
        if (pendCts > 0 && typeof c.concepto?.mes === 'number') mesesSet.add(c.concepto.mes);
        mapa.set(c.usuarioId, {
          usuarioId: c.usuarioId,
          dni: c.usuario.dni,
          nombre: c.usuario.nombre,
          apellido: c.usuario.apellido,
          unidad:
            c.usuario.asignaciones
              ?.map((a) => a.unidad?.nombre)
              .filter(Boolean)
              .join(', ') || 'Sin sección',
          asignaciones: c.usuario.asignaciones,
          totalFacturado: finalCts / 100,
          totalPagado: pagadoCts / 100,
          totalPendiente: pendCts / 100,
          cantidadCargos: 1,
          cantidadPendientes: pendCts > 0 ? 1 : 0,
          mesesPendientes: [],
          mesesSet,
          estadoAgregado: 'PAGADO',
        });
      }
    }

    const resultado: MiembroCobroAgrupado[] = [];
    for (const item of mapa.values()) {
      const { mesesSet, ...resto } = item;
      const estadoAgregado: MiembroCobroAgrupado['estadoAgregado'] =
        resto.totalPendiente <= 0.009
          ? 'PAGADO'
          : resto.totalPagado > 0.009
            ? 'PARCIAL'
            : 'PENDIENTE';
      resultado.push({
        ...resto,
        mesesPendientes: [...mesesSet].sort((a, b) => a - b),
        estadoAgregado,
      });
    }

    return resultado.sort((a, b) => {
      if (b.totalPendiente !== a.totalPendiente) return b.totalPendiente - a.totalPendiente;
      const cmpApe = a.apellido.localeCompare(b.apellido, 'es');
      if (cmpApe !== 0) return cmpApe;
      return a.nombre.localeCompare(b.nombre, 'es');
    });
  }, [cargosPorMes]);

  const resumen = useMemo(() => {
    const pendientes = miembros.filter((m) => m.totalPendiente > 0.009);
    const pagados = miembros.filter((m) => m.totalPendiente <= 0.009);
    const facturadoCts = miembros.reduce((acc, m) => acc + Math.round(m.totalFacturado * 100), 0);
    const cobradoCts = miembros.reduce((acc, m) => acc + Math.round(m.totalPagado * 100), 0);
    const pendienteCts = Math.max(0, facturadoCts - cobradoCts);
    const porcentaje = facturadoCts > 0 ? Math.round((cobradoCts / facturadoCts) * 100) : 0;
    return {
      cantPendientes: pendientes.length,
      cantPagados: pagados.length,
      cantTodos: miembros.length,
      totalCobrado: cobradoCts / 100,
      totalPendiente: pendienteCts / 100,
      porcentaje,
    };
  }, [miembros]);

  const miembrosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return miembros.filter((m) => {
      if (filtroEstado === 'PENDIENTES' && m.totalPendiente <= 0.009) return false;
      if (filtroEstado === 'PAGADOS' && m.totalPendiente > 0.009) return false;
      if (q) {
        const texto = `${m.apellido} ${m.nombre} ${m.dni} ${m.unidad}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [miembros, filtroEstado, busqueda]);

  const construirExport = () => {
    const columnas: ColumnaExportacion<MiembroCobroAgrupado>[] = [
      { header: 'Apellido', clave: 'apellido', ancho: 20 },
      { header: 'Nombre', clave: 'nombre', ancho: 20 },
      { header: 'DNI', clave: 'dni', ancho: 14 },
      { header: 'Rama / Sección', clave: 'unidad', ancho: 24 },
      {
        header: 'Estado',
        formatear: (m) =>
          m.estadoAgregado === 'PAGADO'
            ? 'Pagado'
            : m.estadoAgregado === 'PARCIAL'
              ? 'Parcial'
              : 'Pendiente',
        ancho: 12,
      },
      ...(target?.tipo === 'PLAN'
        ? [
            {
              header: 'Meses pendientes',
              formatear: (m: MiembroCobroAgrupado) =>
                m.mesesPendientes.map((n) => NOMBRES_MESES_CORTOS[n] ?? `M${n}`).join(', '),
              ancho: 24,
            },
          ]
        : []),
      { header: 'Total a pagar', clave: 'totalFacturado', ancho: 14 },
      { header: 'Pagado', clave: 'totalPagado', ancho: 14 },
      { header: 'Pendiente', clave: 'totalPendiente', ancho: 14 },
    ];
    const baseNombre = (target?.nombre || 'Cobro')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 40);
    return {
      nombreArchivo: `Cobro_${baseNombre}_${filtroEstado.toLowerCase()}_${hoyArgentinaIso()}`,
      nombreHoja: filtroEstado === 'PENDIENTES' ? 'Pendientes' : filtroEstado === 'PAGADOS' ? 'Pagados' : 'Detalle',
      columnas,
      filas: miembrosFiltrados,
      resumenSuperior: [
        { etiqueta: 'Cobro', valor: target?.nombre ?? '' },
        { etiqueta: 'Ciclo', valor: String(target?.cicloAnio ?? '') },
        { etiqueta: 'Filtro', valor: filtroEstado },
        ...(mesFiltro !== 'ALL'
          ? [{ etiqueta: 'Mes', valor: NOMBRES_MESES_CORTOS[Number(mesFiltro)] ?? mesFiltro }]
          : []),
        { etiqueta: 'Personas pendientes', valor: resumen.cantPendientes },
        { etiqueta: 'Total pendiente', valor: formatearMoneda(resumen.totalPendiente) },
      ],
    };
  };

  return (
    <Drawer
      abierto={Boolean(target)}
      onCerrar={onCerrar}
      titulo={target?.nombre ?? 'Detalle de cobro'}
      subtitulo={
        target
          ? [target.subtitulo, `Ciclo ${target.cicloAnio}`].filter(Boolean).join(' • ')
          : undefined
      }
      mode="drawer"
      maxWidthClass="sm:max-w-2xl"
    >
      {/* Resumen compacto */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/60">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">
            Pendientes
          </span>
          <span className="block text-xl font-black text-rose-700 dark:text-rose-300 s-tabular mt-0.5">
            {cargosQuery.isLoading ? '—' : resumen.cantPendientes}
          </span>
          <span className="block text-[11px] font-semibold text-rose-600/90 dark:text-rose-400 s-tabular truncate">
            {cargosQuery.isLoading ? '' : formatearMoneda(resumen.totalPendiente)}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">
            Pagados
          </span>
          <span className="block text-xl font-black text-emerald-700 dark:text-emerald-300 s-tabular mt-0.5">
            {cargosQuery.isLoading ? '—' : resumen.cantPagados}
          </span>
          <span className="block text-[11px] font-semibold text-emerald-600/90 dark:text-emerald-400 s-tabular truncate">
            {cargosQuery.isLoading ? '' : formatearMoneda(resumen.totalCobrado)}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-paper-2 border border-rule">
          <span className="block text-[11px] font-bold uppercase tracking-wide text-ink-muted">
            Avance
          </span>
          <span className="block text-xl font-black text-ink s-tabular mt-0.5">
            {cargosQuery.isLoading ? '—' : `${resumen.porcentaje}%`}
          </span>
          <span className="block text-[11px] font-semibold text-ink-muted truncate">
            {cargosQuery.isLoading ? '' : `${resumen.cantTodos} asignados`}
          </span>
        </div>
      </div>

      {/* Filtros y búsqueda */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['PENDIENTES', `Pendientes (${resumen.cantPendientes})`],
                ['PAGADOS', `Pagados (${resumen.cantPagados})`],
                ['TODOS', `Todos (${resumen.cantTodos})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFiltroEstado(id)}
                className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  filtroEstado === id
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <BotonExportar
            size="sm"
            disabled={miembrosFiltrados.length === 0}
            tituloSeccionPrincipal={target?.nombre ?? 'Detalle de cobro'}
            onExportarExcel={() => exportarAExcel(construirExport())}
            onExportarCSV={() => exportarACSV(construirExport())}
            tituloTooltip="Exportar listado visible"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por nombre, apellido, DNI o rama..."
              className="w-full min-h-[42px] pl-10 pr-9 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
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

          {mesesDisponibles.length > 1 && (
            <div className="w-full sm:w-44">
              <Select
                aria-label="Filtrar por mes"
                value={mesFiltro}
                onChange={(e) => setMesFiltro(e.target.value)}
              >
                <option value="ALL">Todos los meses</option>
                {mesesDisponibles.map((m) => (
                  <option key={m} value={String(m)}>
                    {NOMBRES_MESES_CORTOS[m] ?? `Mes ${m}`}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </div>

      {/* Lista de personas */}
      {cargosQuery.isLoading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-sm text-ink-muted">
          <Loader2 className="w-5 h-5 animate-spin text-brand" />
          <span>Cargando detalle de integrantes…</span>
        </div>
      ) : cargosQuery.isError ? (
        <div className="s-badge-warn rounded-xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
          <span>No pudimos cargar el listado de integrantes.</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void cargosQuery.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : miembrosFiltrados.length === 0 ? (
        <div className="p-8 rounded-2xl border border-rule bg-paper-2 text-center text-sm text-ink-muted space-y-1.5">
          {filtroEstado === 'PENDIENTES' && !busqueda && resumen.cantTodos > 0 ? (
            <>
              <CheckCircle2 className="w-7 h-7 mx-auto text-emerald-500" />
              <p className="font-bold text-ink">¡Todos al día!</p>
              <p>No quedan personas con saldo pendiente para este cobro.</p>
            </>
          ) : (
            <>
              <Users className="w-7 h-7 mx-auto opacity-50" />
              <p className="font-bold text-ink">Sin resultados</p>
              <p>Probá cambiar el filtro o limpiar la búsqueda.</p>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {miembrosFiltrados.map((m) => {
            const tienePendiente = m.totalPendiente > 0.009;
            const habilitadoCobrar =
              puedeCobrar &&
              tienePendiente &&
              (!puedeCobrarFila ||
                puedeCobrarFila({ id: m.usuarioId, asignaciones: m.asignaciones }));

            return (
              <article
                key={m.usuarioId}
                className="p-3.5 rounded-xl border border-rule bg-paper-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-bold text-ink text-sm">
                      {m.apellido}, {m.nombre}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        m.estadoAgregado === 'PAGADO'
                          ? 's-badge-ok'
                          : m.estadoAgregado === 'PARCIAL'
                            ? 's-badge-warn'
                            : 's-badge-err'
                      }`}
                    >
                      {m.estadoAgregado === 'PAGADO'
                        ? 'Pagado'
                        : m.estadoAgregado === 'PARCIAL'
                          ? 'Parcial'
                          : 'Pendiente'}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted truncate">
                    DNI {m.dni} • {m.unidad}
                  </p>
                  {m.estadoAgregado === 'PARCIAL' && (
                    <p className="text-xs text-ink-2">
                      Abonó <strong>{formatearMoneda(m.totalPagado)}</strong> de{' '}
                      <strong>{formatearMoneda(m.totalFacturado)}</strong>
                    </p>
                  )}
                  {target?.tipo === 'PLAN' && m.mesesPendientes.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {m.mesesPendientes.map((mes) => (
                        <span
                          key={mes}
                          className="px-1.5 py-0.5 rounded bg-surface border border-rule text-[11px] font-semibold text-ink-2"
                        >
                          {NOMBRES_MESES_CORTOS[mes] ?? `M${mes}`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <span
                      className={`block text-base font-extrabold s-tabular ${
                        tienePendiente
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {tienePendiente
                        ? formatearMoneda(m.totalPendiente)
                        : formatearMoneda(m.totalPagado)}
                    </span>
                    <span className="block text-[11px] text-ink-muted font-semibold">
                      {tienePendiente ? 'Pendiente' : 'Saldado'}
                    </span>
                  </div>

                  {habilitadoCobrar && (
                    <Button
                      type="button"
                      variant="tonal"
                      size="sm"
                      onClick={() =>
                        onCobrarMiembro({
                          id: m.usuarioId,
                          nombre: m.nombre,
                          apellido: m.apellido,
                          dni: m.dni,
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
    </Drawer>
  );
};
