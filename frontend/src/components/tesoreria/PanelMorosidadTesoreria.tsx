import React, { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CreditCard, Loader2, Search, X } from 'lucide-react';
import { api } from '../../api/client';
import { esCargoVencido, hoyArgentinaIso } from '../../lib/cuotas';
import {
  formatearMoneda,
  normalizarTextoBusqueda,
} from '../../lib/formatters';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import { BotonExportar, Button, KpiCard, Select } from '../ui';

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
}

interface PanelMorosidadTesoreriaProps {
  cicloAnio: number;
  unidadIdFiltro?: number;
  puedeCobrar: boolean;
  puedeCobrarFila?: (miembro: {
    id: number;
    asignaciones?: Array<{ unidad?: { id: number; nombre: string } | null }>;
  }) => boolean;
  onCobrarMiembro: (miembro: { id: number; nombre: string; apellido: string; dni: string }) => void;
}

type FiltroEstadoMorosidad = 'VENCIDAS' | 'TODAS' | 'PARCIALES';

export const PanelMorosidadTesoreria: React.FC<PanelMorosidadTesoreriaProps> = ({
  cicloAnio,
  unidadIdFiltro,
  puedeCobrar,
  puedeCobrarFila,
  onCobrarMiembro,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoMorosidad>('VENCIDAS');
  const [conceptoIdFiltro, setConceptoIdFiltro] = useState<string>('ALL');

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
        });
      }
    }
    return [...mapa.values()].sort((a, b) => b.totalAdeudado - a.totalAdeudado);
  }, [cargosFiltrados]);

  const totalAdeudado = useMemo(
    () => deudores.reduce((acc, d) => acc + d.totalAdeudado, 0),
    [deudores],
  );

  const construirExport = () => {
    const columnas: ColumnaExportacion<DeudorAgrupado>[] = [
      { header: 'Apellido', clave: 'apellido', ancho: 20 },
      { header: 'Nombre', clave: 'nombre', ancho: 20 },
      { header: 'DNI', clave: 'dni', ancho: 14 },
      { header: 'Unidad', clave: 'unidad', ancho: 22 },
      { header: 'Conceptos adeudados', formatear: (d) => d.conceptos.join(', '), ancho: 36 },
      { header: 'Cantidad cuotas', clave: 'cantidadCuotas', ancho: 14 },
      { header: 'Total adeudado', clave: 'totalAdeudado', ancho: 16 },
    ];
    return {
      nombreArchivo: `Morosidad_${cicloAnio}_${hoyIso}`,
      nombreHoja: `Morosidad ${cicloAnio}`,
      columnas,
      filas: deudores,
      resumenSuperior: [
        { etiqueta: 'Ciclo', valor: String(cicloAnio) },
        { etiqueta: 'Filtro', valor: filtroEstado },
        { etiqueta: 'Miembros con deuda', valor: deudores.length },
        { etiqueta: 'Total adeudado', valor: formatearMoneda(totalAdeudado) },
      ],
    };
  };

  return (
    <div className="space-y-4 s-anim-tab">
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
          <Button type="button" variant="secondary" size="sm" onClick={() => void cargosQuery.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : deudores.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-1">
          <AlertCircle className="w-7 h-7 mx-auto opacity-50" />
          <p className="font-bold text-ink">Sin deudas para el filtro seleccionado</p>
          <p>Probá cambiar a &ldquo;Todas impagas&rdquo; o quitar el filtro de concepto.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {deudores.map((d) => (
            <article
              key={d.usuarioId}
              className="s-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                <div className="text-left sm:text-right">
                  <span className="block text-lg font-black text-rose-600 dark:text-rose-400 s-tabular">
                    {formatearMoneda(d.totalAdeudado)}
                  </span>
                  <span className="block text-xs text-ink-muted font-semibold">
                    {d.cantidadCuotas} {d.cantidadCuotas === 1 ? 'cuota' : 'cuotas'}
                  </span>
                </div>
                {puedeCobrar &&
                  (!puedeCobrarFila ||
                    puedeCobrarFila({ id: d.usuarioId, asignaciones: d.asignaciones })) && (
                  <Button
                    type="button"
                    variant="primary"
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
          ))}
        </div>
      )}
    </div>
  );
};
