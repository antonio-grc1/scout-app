import React from 'react';
import { useAuthStore } from '../store/authStore';
import { useCicloActivo } from '../store/cicloStore';
import { separarDeuda } from '../lib/cuotas';
import { obtenerConfigRama } from '../lib/ramaColors';
import { puedeVerDatosDeMiembro } from '../lib/permisos';
import {
  ESTADO_FICHA_CONFIG,
  calcularCamada,
  calcularEdad,
  esRolDeEducador,
  extraerTelefonosMiembro,
  formatearMoneda,
  obtenerRolPrincipal,
  obtenerRolesSecundarios,
} from '../lib/formatters';
import { BotonLlamarMiembro } from './BotonLlamarMiembro';
import {
  Award,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRightLeft,
  CreditCard,
  Sparkles,
  FileCheck2,
  FileText,
  Loader2,
} from 'lucide-react';
import { AvatarMiembro, Button } from './ui';

export interface MiembroCardProps {
  miembro: any;
  unidades: any[];
  entrega?: any;
  tienePaseSugerido: boolean;
  validandoDirecto?: boolean;
  onAbrirDetalle: (tab: 'datos' | 'pase' | 'seguridad' | 'ficha' | 'cuotas' | 'progresion') => void;
  onValidarFichaDirecto?: (entrega: any) => void;
}

export const MiembroCard: React.FC<MiembroCardProps> = ({
  miembro,
  unidades,
  entrega,
  tienePaseSugerido,
  validandoDirecto = false,
  onAbrirDetalle,
  onValidarFichaDirecto,
}) => {
  const { usuario: usuarioActual, asignaciones, tienePermisoUnidadOGlobal } = useAuthStore();
  const { esHistorico } = useCicloActivo();
  const puedeVerFicha = tienePermisoUnidadOGlobal('legajos.ver');
  const puedeValidarFisico =
    !esHistorico && tienePermisoUnidadOGlobal('legajos.editar') && miembro?.id !== usuarioActual?.id;
  const puedeEjecutarPases = !esHistorico && tienePermisoUnidadOGlobal('pases.editar');
  const puedeVerCuotas = tienePermisoUnidadOGlobal(['cobranzas.ver', 'caja.ver']);
  const puedeVerProgresion = puedeVerDatosDeMiembro(
    asignaciones,
    ['progresion.ver', 'progresion.editar'],
    miembro,
  );

  const asig = obtenerRolPrincipal(miembro);
  const rolesSecundarios = obtenerRolesSecundarios(miembro);
  const cfgRama = obtenerConfigRama(miembro, unidades);
  const edad = calcularEdad(miembro.fechaNacimiento);
  const camada = calcularCamada(miembro.fechaNacimiento);
  const esEducador = esRolDeEducador(asig?.rol) || cfgRama.key === 'adultos';
  const estadoKey = entrega?.estado || 'SIN_FICHA';
  const cfgFicha = ESTADO_FICHA_CONFIG[estadoKey] || ESTADO_FICHA_CONFIG.SIN_FICHA;

  const esPendienteFirma = entrega?.estado === 'PENDIENTE_FIRMA_FISICA';
  const esValidada = entrega?.estado === 'VALIDADO_FISICAMENTE';

  // Solo cuenta lo vencido: las cuotas futuras aún no son deuda (consistente con escritorio e Inicio).
  const deudaTotal = separarDeuda(miembro?.cargos).vencida;

  const iconoFicha = esValidada ? (
    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
  ) : esPendienteFirma ? (
    <Clock className="w-3.5 h-3.5 shrink-0" />
  ) : (
    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
  );

  // Rol, edad y camada en una sola línea de texto: antes eran chips sueltos que se partían en varios renglones.
  const detalle = [
    asig?.rol?.nombre,
    edad !== null ? `${edad} años` : null,
    !esEducador && camada !== null ? `Camada ${camada}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const claseIcono =
    'min-h-10 min-w-10 rounded-xl bg-paper-2 hover:bg-surface text-ink inline-flex items-center justify-center transition cursor-pointer border border-rule shrink-0';

  return (
    <div
      tabIndex={0}
      onClick={() => onAbrirDetalle('datos')}
      onKeyDown={(e) => {
        // Teclado: Enter/Espacio abre el detalle (solo si el foco está en la tarjeta misma)
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onAbrirDetalle('datos');
        }
      }}
      className={`s-card s-card-hover rounded-2xl border-l-4 p-3 transition cursor-pointer ${
        !miembro.activo
          ? 'border-l-rule opacity-65'
          : cfgRama.borderClases
      }`}
    >
      {/* Identidad compacta: nombre y estado de ficha arriba, sección y datos en una línea abajo */}
      <div className="flex items-start gap-3">
        <AvatarMiembro
          miembro={miembro}
          atenuada={!miembro.activo}
          className="w-11 h-11 rounded-xl text-sm font-bold"
          colorClases={!miembro.activo ? 'bg-paper-3 text-ink-muted' : cfgRama.avatarClases}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 font-bold text-ink text-[15px] leading-snug line-clamp-2">
              {miembro.apellido}, {miembro.nombre}
              {!miembro.activo && (
                <span className="ml-1.5 align-middle px-2 py-0.5 rounded-full text-xs font-bold bg-paper-2 text-ink-muted border border-rule">
                  Baja
                </span>
              )}
            </h3>

            {/* Estado de ficha (1 toque a la pestaña Ficha) */}
            {puedeVerFicha && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onAbrirDetalle('ficha');
                }}
                className={`shrink-0 min-h-8 inline-flex items-center gap-1 px-2 rounded-full text-xs font-bold border cursor-pointer ${cfgFicha.badgeClass}`}
              >
                {iconoFicha}
                <span>{cfgFicha.shortLabel}</span>
              </button>
            )}
          </div>

          <div className="mt-1 flex items-center gap-1.5 min-w-0">
            <span
              title={asig?.unidad?.nombre || cfgRama.nombre}
              className={`inline-flex items-center gap-1.5 min-w-0 max-w-full px-2 py-0.5 rounded-full font-bold text-xs border ${cfgRama.badgeClases}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfgRama.dotColor}`} />
              <span className="truncate">{asig?.unidad?.nombre || cfgRama.nombre}</span>
            </span>
            {rolesSecundarios.length > 0 && (
              <span
                title={rolesSecundarios
                  .map((sec: any) => `${sec.rol?.nombre || 'Rol'} (${sec.unidad?.nombre || 'Grupo'})`)
                  .join(', ')}
                className="shrink-0 text-xs font-bold text-brand bg-brand/10 px-1.5 py-0.5 rounded-full border border-brand/20"
              >
                +{rolesSecundarios.length}
              </span>
            )}
          </div>
          {detalle && <p className="mt-0.5 text-[13px] text-ink-muted truncate">{detalle}</p>}
        </div>
      </div>

      {/* Acciones (1 toque, 40 px): las urgentes con texto, las habituales como íconos a la derecha */}
      <div
        className="mt-2.5 pt-2.5 border-t border-rule flex items-center gap-1.5 flex-wrap"
        onClick={(e) => e.stopPropagation()}
      >
        {esPendienteFirma && puedeValidarFisico && onValidarFichaDirecto && (
          <Button
            type="button"
            size="sm"
            className="min-h-10"
            disabled={validandoDirecto}
            onClick={() => onValidarFichaDirecto(entrega)}
          >
            {validandoDirecto ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileCheck2 className="w-4 h-4" />
            )}
            <span>Recibir ficha</span>
          </Button>
        )}

        {tienePaseSugerido && puedeEjecutarPases && (
          <Button type="button" size="sm" className="min-h-10" onClick={() => onAbrirDetalle('pase')}>
            <Sparkles className="w-4 h-4" />
            <span>Pasar de rama</span>
          </Button>
        )}

        {puedeVerCuotas && (
          <button
            type="button"
            onClick={() => onAbrirDetalle('cuotas')}
            title={deudaTotal > 0 ? 'Ver la deuda' : 'Cuotas al día'}
            className={`min-h-10 px-3 rounded-xl font-bold text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
              deudaTotal > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60'
                : 'bg-paper-2 hover:bg-surface text-ink border border-rule'
            }`}
          >
            <CreditCard
              className={`w-4 h-4 ${deudaTotal > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-brand'}`}
            />
            <span>{deudaTotal > 0 ? `Debe ${formatearMoneda(deudaTotal)}` : 'Al día'}</span>
          </button>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          {puedeVerFicha && (
            <button
              type="button"
              onClick={() => onAbrirDetalle('ficha')}
              aria-label="Ver ficha"
              title="Ver ficha"
              className={claseIcono}
            >
              <FileText className="w-4 h-4 text-brand" />
            </button>
          )}

          {!esEducador && puedeVerProgresion && (
            <button
              type="button"
              onClick={() => onAbrirDetalle('progresion')}
              aria-label="Ver progresión"
              title="Ver progresión"
              className={claseIcono}
            >
              <Award className="w-4 h-4 text-brand" />
            </button>
          )}

          {extraerTelefonosMiembro(miembro, entrega).length === 0 && !tienePaseSugerido && puedeEjecutarPases && (
            <button
              type="button"
              onClick={() => onAbrirDetalle('pase')}
              aria-label="Pase y rol"
              title="Pase y rol"
              className={claseIcono}
            >
              <ArrowRightLeft className="w-4 h-4 text-ink-muted" />
            </button>
          )}

          <BotonLlamarMiembro
            miembro={miembro}
            entrega={entrega}
            className="min-h-10 min-w-10 px-2.5 rounded-xl bg-paper-2 hover:bg-brand/10 text-ink-2 hover:text-brand inline-flex items-center justify-center gap-1 transition-colors cursor-pointer border border-rule"
          />
        </div>
      </div>
    </div>
  );
};
