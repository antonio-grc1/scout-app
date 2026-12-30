import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Package,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { formatearFecha } from '../../lib/formatters';
import {
  formatearDuracion,
  resumirCargaEducadores,
  resumirMaterialesCiclo,
} from '../../lib/programaHorarios';
import { ESTADO_ELEMENTO_LABEL } from '../../services/inventario.service';
import type { BloqueProgramaItem, PlanReunionItem } from '../../services/programa.service';
import { Badge, Button, EmptyState } from '../../components/ui';

export const TabMaterialesCiclo: React.FC<{
  reuniones: PlanReunionItem[];
  puedeEditar: boolean;
  onMandarInventario: (bloque: BloqueProgramaItem) => void;
}> = ({ reuniones, puedeEditar, onMandarInventario }) => {
  const resumen = resumirMaterialesCiclo(reuniones);
  const bloquePorId = new Map<number, BloqueProgramaItem>();
  for (const r of reuniones) {
    for (const b of r.bloques) bloquePorId.set(b.id, b);
  }

  if (resumen.length === 0) {
    return (
      <EmptyState
        icon={<Package className="w-7 h-7" />}
        title="Sin materiales cargados en este ciclo"
        description="Cuando agregues materiales o vínculos de Inventario a tus actividades, los vas a ver consolidados acá."
      />
    );
  }

  return (
    <div className="space-y-3">
      {resumen.map((mr) => (
        <div key={mr.reunionId} className="s-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h4 className="font-extrabold text-sm text-ink">
                {formatearFecha(mr.fecha)}{mr.titulo ? ` · ${mr.titulo}` : ''}
              </h4>
              {mr.materialesTraerFamilias && (
                <p className="text-xs text-ink-2 mt-0.5">
                  <strong className="text-ink">Traen las familias:</strong>{' '}
                  {mr.materialesTraerFamilias}
                </p>
              )}
            </div>
            {mr.tieneAlertaStock && (
              <Badge size="sm" variant="warning" icon={<AlertTriangle className="w-3 h-3" />}>
                Revisar stock
              </Badge>
            )}
          </div>

          {mr.items.length > 0 && (
            <div className="divide-y divide-rule border-t border-rule">
              {mr.items.map((it) => {
                const alerta =
                  it.elementoInventario && it.elementoInventario.estado !== 'DISPONIBLE';
                const bloque = bloquePorId.get(it.bloqueId);
                return (
                  <div
                    key={it.bloqueId}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-bold text-ink">{it.bloqueTitulo}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {it.elementoInventario && (
                          <Link
                            to="/inventario"
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              alerta
                                ? 's-badge-warn'
                                : 'bg-paper-2 border border-rule text-ink-2 hover:text-ink'
                            }`}
                          >
                            {alerta ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <Package className="w-3 h-3" />
                            )}
                            <span>
                              {it.elementoInventario.nombre} (
                              {ESTADO_ELEMENTO_LABEL[it.elementoInventario.estado as keyof typeof ESTADO_ELEMENTO_LABEL] ??
                                it.elementoInventario.estado}
                              )
                            </span>
                          </Link>
                        )}
                        {it.materialesTexto && (
                          <span className="text-xs text-ink-muted">{it.materialesTexto}</span>
                        )}
                      </div>
                    </div>

                    {puedeEditar && bloque && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onMandarInventario(bloque)}
                        className="shrink-0"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        <span>A compras / arreglos</span>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export const TabEncargadosCiclo: React.FC<{
  reuniones: PlanReunionItem[];
}> = ({ reuniones }) => {
  const { porEducador, sinAsignarCount, totalBloques } = resumirCargaEducadores(reuniones);
  const maxMinutos = Math.max(1, ...porEducador.map((e) => e.minutosTotales));

  if (totalBloques === 0) {
    return (
      <EmptyState
        icon={<Users className="w-7 h-7" />}
        title="Todavía no hay actividades planificadas"
        description="Agregá actividades a los sábados del ciclo para ver el reparto entre educadores."
      />
    );
  }

  return (
    <div className="space-y-3">
      {sinAsignarCount > 0 && (
        <div className="s-badge-warn rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Hay {sinAsignarCount} actividad{sinAsignarCount === 1 ? '' : 'es'} sin educador
            organizador asignado todavía.
          </span>
        </div>
      )}

      {porEducador.length === 0 ? (
        <EmptyState
          icon={<Users className="w-7 h-7" />}
          title="Ningún educador asignado todavía"
          description="Editá cada actividad para elegir uno o varios educadores organizadores."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {porEducador.map((ed) => {
            const pct = Math.min(100, Math.round((ed.minutosTotales / maxMinutos) * 100));
            return (
              <div key={ed.usuarioId} className="s-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="font-extrabold text-sm text-ink truncate">{ed.nombre}</h4>
                    <p className="text-xs text-ink-muted">
                      {ed.actividades} actividad{ed.actividades === 1 ? '' : 'es'} ·{' '}
                      {ed.reunionesCount} sábado{ed.reunionesCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <Badge size="sm" variant="brand">
                    {formatearDuracion(ed.minutosTotales)}
                  </Badge>
                </div>
                <div className="h-2 rounded-full bg-paper-3 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
