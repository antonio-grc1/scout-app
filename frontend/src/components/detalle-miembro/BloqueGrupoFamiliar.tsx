import React from 'react';
import { Users } from 'lucide-react';
import {
  contarProtagonistasActivosFamilia,
  esAdultoResponsableEnFamilia,
} from '../../lib/formatters';
import { Button } from '../ui';

interface BloqueGrupoFamiliarProps {
  familiar: { nombreFamilia?: string } | null | undefined;
  pctDesc: number;
  integrantesFamilia: any[];
  habilitarVincularHermano: boolean;
  habilitarEditarDescuento: boolean;
  esFamiliaMultiRamaSoloLectura?: boolean;
  onEditarFamilia: () => void;
  onVincularHermano: () => void;
  puedeDesvincularIntegrante: (integrante: any) => boolean;
  desvinculandoMiembroId: number | null | undefined;
  onDesvincularRapido: (id: number, nombre: string) => void;
}

/**
 * Grupo familiar y descuento por hermanos del expediente. Antes estaba copiado en las
 * pestañas Datos y Cuotas con textos distintos; ahora ambas usan este bloque.
 */
export const BloqueGrupoFamiliar: React.FC<BloqueGrupoFamiliarProps> = ({
  familiar,
  pctDesc,
  integrantesFamilia,
  habilitarVincularHermano,
  habilitarEditarDescuento,
  esFamiliaMultiRamaSoloLectura = false,
  onEditarFamilia,
  onVincularHermano,
  puedeDesvincularIntegrante,
  desvinculandoMiembroId,
  onDesvincularRapido,
}) => {
  const protagonistasActivos = contarProtagonistasActivosFamilia(integrantesFamilia);
  const descuentoActivo = pctDesc > 0 && protagonistasActivos >= 2;

  return (
    <div className="p-4 rounded-2xl bg-brand/10 border border-brand/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <Users className="w-[18px] h-[18px] text-brand shrink-0" />
          <span className="font-bold text-[15px] text-ink">
            {familiar ? familiar.nombreFamilia : 'Sin grupo familiar'}
          </span>
          {familiar && descuentoActivo && (
            <span className="px-2.5 py-0.5 rounded-full bg-brand/20 text-brand font-bold text-xs">
              -{pctDesc}% desc. hermanos
            </span>
          )}
          {familiar && pctDesc > 0 && !descuentoActivo && (
            <span className="px-2.5 py-0.5 rounded-full bg-paper-3 text-ink-muted font-semibold text-xs">
              {pctDesc}% configurado · requiere 2+ protagonistas
            </span>
          )}
        </div>

        {(habilitarVincularHermano || habilitarEditarDescuento) && (
          <div className="flex flex-wrap items-center gap-2">
            {familiar && habilitarEditarDescuento && (
              <button
                type="button"
                onClick={onEditarFamilia}
                className="s-btn-ghost min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-[13px] cursor-pointer"
              >
                Editar familia ({pctDesc}%)
              </button>
            )}
            {habilitarVincularHermano && (
              <Button
                type="button"
                variant="tonal"
                onClick={onVincularHermano}
                size="sm"
              >
                + Familiar
              </Button>
            )}
          </div>
        )}
      </div>

      {esFamiliaMultiRamaSoloLectura && (
        <p className="text-xs text-ink-muted leading-snug">
          Familia con integrantes en otra rama: el descuento global lo gestiona Tesorería; podés vincular familiares de tu sección o adultos de apoyo.
        </p>
      )}

      {integrantesFamilia.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-rule">
          <span className="text-xs font-bold text-ink-muted mr-1">Integrantes:</span>
          {integrantesFamilia.map((h: any) => {
            const esAdulto = esAdultoResponsableEnFamilia(h);
            return (
              <span
                key={h.id}
                className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-xl bg-surface border border-brand/30 text-[13px] font-bold text-ink"
              >
                <span>
                  {h.nombre} {h.apellido}
                </span>
                {esAdulto && (
                  <span className="px-1.5 py-0.5 rounded bg-paper-3 text-[11px] font-bold text-ink-2">
                    Adulto
                  </span>
                )}
                {puedeDesvincularIntegrante(h) && (
                  <button
                    type="button"
                    disabled={desvinculandoMiembroId === h.id}
                    onClick={() => onDesvincularRapido(h.id, `${h.nombre} ${h.apellido}`)}
                    aria-label={`Quitar a ${h.nombre} ${h.apellido} del grupo familiar`}
                    className="min-h-[32px] px-2 py-0.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 text-rose-600 dark:text-rose-400 text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
                  >
                    {desvinculandoMiembroId === h.id ? '...' : 'Quitar'}
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};
