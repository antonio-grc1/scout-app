import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CheckSquare,
  Gift,
  Loader2,
  RefreshCw,
  Search,
  ShoppingBag,
  Square,
} from 'lucide-react';
import { TIPOS_INSIGNIA_CATALOGO } from '../../data/insigniasCatalogo';
import { normalizarTextoBusqueda, traducirErrorAmigable } from '../../lib/formatters';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  entregarInsigniasLote,
  invalidarProgresionQueries,
  listarCeremoniasPendientes,
} from '../../services/progresion.service';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { exportarACSV, exportarAExcel } from '../../utils/exportadorPlanillas';
import { BotonExportar, Button } from '../ui';

export interface PanelCeremoniasProgresionProps {
  unidadId?: number;
  onAbrirMiembro: (usuarioId: number) => void;
}

function etiquetaTipo(tipo: string): string {
  return TIPOS_INSIGNIA_CATALOGO.find((t) => t.id === tipo)?.label ?? tipo;
}

export const PanelCeremoniasProgresion: React.FC<PanelCeremoniasProgresionProps> = ({
  unidadId,
  onAbrirMiembro,
}) => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [busqueda, setBusqueda] = useState('');
  const [seleccionadas, setSeleccionadas] = useState<number[]>([]);
  const [fechaEntrega, setFechaEntrega] = useState(() => hoyArgentinaIso());
  const [entregando, setEntregando] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['progresion-ceremonias-pendientes', unidadId ?? 'ALL'],
    queryFn: () => listarCeremoniasPendientes(unidadId),
    staleTime: 45 * 1000,
  });

  const resumenCompras = useMemo(() => data?.resumenCompras ?? [], [data?.resumenCompras]);
  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const itemsFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    if (!q) return items;
    return items.filter((item) =>
      normalizarTextoBusqueda(
        `${item.apellidoMiembro} ${item.nombreMiembro} ${item.nombre} ${item.ramaNombre ?? ''} ${item.unidadNombre ?? ''} ${etiquetaTipo(item.tipo)}`,
      ).includes(q),
    );
  }, [items, busqueda]);

  const seleccionSet = useMemo(() => new Set(seleccionadas), [seleccionadas]);
  const todosMarcados =
    itemsFiltrados.length > 0 && itemsFiltrados.every((i) => seleccionSet.has(i.id));

  const toggleItem = (id: number) => {
    setSeleccionadas((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleTodos = () => {
    const ids = itemsFiltrados.map((i) => i.id);
    if (todosMarcados) {
      const drop = new Set(ids);
      setSeleccionadas((prev) => prev.filter((x) => !drop.has(x)));
    } else {
      setSeleccionadas((prev) => [...new Set([...prev, ...ids])]);
    }
  };

  const handleEntregarSeleccionadas = async () => {
    if (seleccionadas.length === 0) return;
    if (!isOnline) {
      mostrarToast('Estás sin conexión. Recuperá señal para registrar la entrega.', 'advertencia');
      return;
    }

    setEntregando(true);
    try {
      const res = await entregarInsigniasLote({
        insigniasIds: seleccionadas,
        fechaEntrega: fechaEntrega || null,
      });
      setSeleccionadas([]);
      invalidarProgresionQueries(queryClient);
      mostrarToast(
        `Se marcaron ${res.entregadas} insignia${res.entregadas === 1 ? '' : 's'} como entregada${res.entregadas === 1 ? '' : 's'}.`,
        'exito',
      );
    } catch (err) {
      mostrarToast(
        traducirErrorAmigable(err, 'No se pudo registrar la entrega de insignias.'),
        'error',
      );
    } finally {
      setEntregando(false);
    }
  };

  const construirExportResumen = () => ({
    nombreArchivo: `ceremonia-insignias-${hoyArgentinaIso()}`,
    nombreHoja: 'Lista de compra',
    columnas: [
      { header: 'Rama', formatear: (r: (typeof resumenCompras)[number]) => r.ramaNombre ?? 'General' },
      { header: 'Categoría', formatear: (r: (typeof resumenCompras)[number]) => etiquetaTipo(r.tipo) },
      { header: 'Insignia', clave: 'nombre', ancho: 28 },
      { header: 'Cantidad', clave: 'cantidad', ancho: 12 },
    ],
    filas: resumenCompras,
    resumenInferior: [{ etiqueta: 'Total insignias pendientes', valor: items.length }],
    hojasExtra: [
      {
        nombreHoja: 'Detalle por protagonista',
        columnas: [
          {
            header: 'Protagonista',
            ancho: 26,
            formatear: (r: Record<string, unknown>) =>
              `${String(r.apellidoMiembro ?? '')}, ${String(r.nombreMiembro ?? '')}`,
          },
          { header: 'Sección', clave: 'unidadNombre', ancho: 20 },
          { header: 'Rama', clave: 'ramaNombre', ancho: 16 },
          {
            header: 'Categoría',
            ancho: 18,
            formatear: (r: Record<string, unknown>) => etiquetaTipo(String(r.tipo ?? '')),
          },
          { header: 'Insignia', clave: 'nombre', ancho: 26 },
          { header: 'Observaciones', clave: 'observaciones', ancho: 28 },
        ],
        filas: items as unknown as Record<string, unknown>[],
      },
    ],
  });

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-10 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando insignias pendientes de ceremonia…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudo cargar la bandeja de ceremonias.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="s-card rounded-2xl p-10 text-center space-y-2">
        <Gift className="w-10 h-10 text-ink-muted mx-auto opacity-60" />
        <p className="text-base font-bold text-ink">No hay insignias pendientes de entrega</p>
        <p className="text-sm text-ink-muted max-w-md mx-auto">
          Cuando asignes insignias como «Pendiente de entrega» (individual o en masa), van a
          aparecer acá agrupadas para armar la compra y entregarlas juntas en ceremonia.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 1. Resumen agrupado para compras / intendencia */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <ShoppingBag className="w-5 h-5 text-brand shrink-0" />
            <h2 className="text-base font-extrabold text-ink">Lista para preparar / comprar</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold s-badge-warn s-tabular">
              {items.length} unidad{items.length === 1 ? '' : 'es'}
            </span>
          </div>

          <BotonExportar
            onExportarExcel={() => exportarAExcel(construirExportResumen())}
            onExportarCSV={() => exportarACSV(construirExportResumen())}
            texto="Exportar lista"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {resumenCompras.map((r) => (
            <div
              key={`${r.ramaNombre ?? 'gen'}-${r.tipo}-${r.nombre}`}
              className="rounded-xl bg-paper-2 border border-rule px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-ink truncate">{r.nombre}</div>
                <div className="text-xs text-ink-muted truncate">
                  {etiquetaTipo(r.tipo)}
                  {r.ramaNombre ? ` · ${r.ramaNombre}` : ''}
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-surface border border-rule text-sm font-extrabold text-brand s-tabular shrink-0">
                ×{r.cantidad}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 2. Checklist de entrega en ceremonia */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar protagonista o insignia…"
              className="s-input w-full pl-9 pr-3 py-2 rounded-xl text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={toggleTodos}>
              {todosMarcados ? (
                <CheckSquare className="w-4 h-4 text-brand" />
              ) : (
                <Square className="w-4 h-4" />
              )}
              {todosMarcados ? 'Ninguna' : 'Seleccionar todas'}
            </Button>

            <input
              type="date"
              aria-label="Fecha de ceremonia"
              value={fechaEntrega}
              onChange={(e) => setFechaEntrega(e.target.value)}
              className="s-input px-3 py-1.5 rounded-xl text-sm"
            />

            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={entregando}
              disabled={seleccionadas.length === 0 || !isOnline}
              onClick={() => void handleEntregarSeleccionadas()}
            >
              <CheckCircle2 className="w-4 h-4" />
              Marcar entregadas ({seleccionadas.length})
            </Button>
          </div>
        </div>

        <div className="rounded-2xl border border-rule divide-y divide-rule overflow-hidden">
          {itemsFiltrados.map((item) => {
            const marcado = seleccionSet.has(item.id);
            return (
              <div
                key={item.id}
                className={`px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                  marcado ? 'bg-brand/10' : 'bg-surface hover:bg-paper-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                >
                  {marcado ? (
                    <CheckSquare className="w-5 h-5 text-brand shrink-0" />
                  ) : (
                    <Square className="w-5 h-5 text-ink-muted shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-ink truncate">
                      {item.apellidoMiembro}, {item.nombreMiembro}{' '}
                      <span className="font-semibold text-ink-muted">· {item.nombre}</span>
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      {etiquetaTipo(item.tipo)}
                      {item.unidadNombre ? ` · ${item.unidadNombre}` : ''}
                      {item.observaciones ? ` · ${item.observaciones}` : ''}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onAbrirMiembro(item.usuarioId)}
                  className="text-xs font-extrabold text-brand hover:underline shrink-0 cursor-pointer"
                >
                  Ver ficha →
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
