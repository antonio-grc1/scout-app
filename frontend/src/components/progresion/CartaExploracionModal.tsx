import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  RotateCw,
  Save,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AREAS_CARTAS_MAP,
  formatearNumeroCarta,
  type CartaExploracionScout,
  type DesafioCartaScout,
} from '../../data/cartasExploracionScout';
import type { CartaMiembroEstado, DesafioCartaEstado } from '../../services/progresion.service';
import { useModalOverlay } from '../../hooks/useModalOverlay';
import { useThemeStore } from '../../store/themeStore';
import { Button } from '../ui';
import {
  EmblemaBrujulaArea,
  FormaCheckDesafio,
  IconoAreaCarta,
  SenderoPunteadoSvg,
  TramaTopograficaFondo,
} from './IconosCartasScout';

export interface CartaExploracionModalProps {
  carta: CartaExploracionScout | null;
  estadoCarta?: CartaMiembroEstado;
  estadosDesafios: ReadonlyMap<string, DesafioCartaEstado>;
  puedeEditar: boolean;
  puedeValidar: boolean;
  guardandoCarta: boolean;
  guardandoDesafioCodigo: string | null;
  hayAnterior: boolean;
  haySiguiente: boolean;
  onAnterior: () => void;
  onSiguiente: () => void;
  onCerrar: () => void;
  onToggleElegida: (cartaNumero: number, elegida: boolean) => Promise<void>;
  onGuardarNotas: (cartaNumero: number, notas: string | null) => Promise<void>;
  onToggleDesafio: (
    cartaNumero: number,
    desafioCodigo: string,
    payload: { cumplido?: boolean; validado?: boolean },
  ) => Promise<void>;
}

function formatearFechaCorta(fechaIso: string | null | undefined): string | null {
  if (!fechaIso) return null;
  const partes = fechaIso.slice(0, 10).split('-');
  if (partes.length !== 3) return fechaIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

export const CartaExploracionModal: React.FC<CartaExploracionModalProps> = ({
  carta,
  estadoCarta,
  estadosDesafios,
  puedeEditar,
  puedeValidar,
  guardandoCarta,
  guardandoDesafioCodigo,
  hayAnterior,
  haySiguiente,
  onAnterior,
  onSiguiente,
  onCerrar,
  onToggleElegida,
  onGuardarNotas,
  onToggleDesafio,
}) => {
  const isDark = useThemeStore((s) => s.resolvedTheme === 'dark');
  const [cara, setCara] = useState<'frente' | 'dorso'>('frente');
  const [notasDraft, setNotasDraft] = useState('');

  useEffect(() => {
    setCara('frente');
    setNotasDraft(estadoCarta?.notas ?? '');
  }, [carta?.numero, estadoCarta?.notas]);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto: Boolean(carta),
    onCerrar,
  });

  if (!carta) return null;

  const area = AREAS_CARTAS_MAP[carta.area];
  const numeroFmt = formatearNumeroCarta(carta.numero);
  const elegida = Boolean(estadoCarta?.elegida);
  const notasGuardadas = estadoCarta?.notas ?? '';
  const notasConCambios = notasDraft !== notasGuardadas;

  const requeridos = carta.desafios.filter((d) => d.tipo === 'requerido');
  const opcionales = carta.desafios.filter((d) => d.tipo === 'opcional');
  const especialidades = carta.desafios.filter((d) => d.tipo === 'especialidad_rol');

  const requeridosCumplidos = requeridos.filter(
    (d) => estadosDesafios.get(d.codigo)?.cumplidoPorMiembro,
  ).length;
  const requeridosValidados = requeridos.filter(
    (d) => Boolean(estadosDesafios.get(d.codigo)?.validadoPor),
  ).length;
  const todosRequeridosCumplidos =
    requeridos.length > 0 && requeridosCumplidos === requeridos.length;

  const handleGuardarNotasClick = async () => {
    if (!puedeEditar || guardandoCarta) return;
    await onGuardarNotas(carta.numero, notasDraft.trim() ? notasDraft : null);
  };

  const renderFilaDesafio = (
    desafio: DesafioCartaScout,
    opts: { textoClaro?: boolean; colorCheck?: string },
  ) => {
    const estado = estadosDesafios.get(desafio.codigo);
    const cumplido = Boolean(estado?.cumplidoPorMiembro);
    const validado = Boolean(estado?.validadoPor);
    const cargando = guardandoDesafioCodigo === desafio.codigo;
    const bloqueadoParaScout = !puedeValidar && validado;
    const puedeTocarFila = puedeEditar && !bloqueadoParaScout && !cargando;
    const fechaCumplidoFmt = formatearFechaCorta(estado?.fechaCumplido);
    const fechaValidacionFmt = formatearFechaCorta(estado?.fechaValidacion);
    const invertido = Boolean(opts.textoClaro);
    const colorCheck = opts.colorCheck ?? (isDark ? area.acentoOscuro : area.primario);

    return (
      <li
        key={desafio.codigo}
        className={`group rounded-xl transition-colors ${
          invertido
            ? 'hover:bg-white/10'
            : isDark
              ? 'hover:bg-white/[0.04]'
              : 'hover:bg-black/[0.03]'
        }`}
      >
        <div className="flex items-start gap-2.5 px-2 py-2 sm:px-2.5 sm:py-2.5">
          {/* Botón principal táctil: tildar / destildar objetivo */}
          <button
            type="button"
            disabled={!puedeTocarFila}
            onClick={() =>
              void onToggleDesafio(carta.numero, desafio.codigo, { cumplido: !cumplido })
            }
            aria-pressed={cumplido}
            aria-label={`${cumplido ? 'Desmarcar' : 'Marcar'} desafío: ${desafio.texto}`}
            className={`flex-1 flex items-start gap-3 text-left min-h-[36px] ${
              puedeTocarFila ? 'cursor-pointer' : 'cursor-default'
            } disabled:opacity-90`}
          >
            <span className="mt-0.5 relative flex items-center justify-center shrink-0">
              {cargando ? (
                <span className="w-[30px] h-[30px] inline-flex items-center justify-center">
                  <Loader2
                    className={`w-5 h-5 animate-spin ${invertido ? 'text-white' : ''}`}
                    style={!invertido ? { color: colorCheck } : undefined}
                  />
                </span>
              ) : (
                <FormaCheckDesafio
                  tipo={desafio.tipo}
                  marcado={cumplido}
                  validado={validado}
                  color={colorCheck}
                  invertido={invertido}
                  size={30}
                />
              )}
            </span>

            <span className="flex-1 min-w-0 space-y-1">
              <span
                className={`block text-[13.5px] sm:text-sm leading-snug font-medium ${
                  invertido
                    ? cumplido
                      ? 'text-white/90'
                      : 'text-white'
                    : isDark
                      ? 'text-zinc-100'
                      : 'text-zinc-800'
                }`}
              >
                {desafio.texto}
              </span>

              {(cumplido || validado) && (
                <span className="flex items-center gap-1.5 flex-wrap text-[11px] font-semibold">
                  {validado ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${
                        invertido
                          ? 'bg-emerald-400/25 text-white border border-emerald-200/50'
                          : 'bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      <span>
                        Validado
                        {estado?.validadoPor
                          ? ` por ${estado.validadoPor.nombre} ${estado.validadoPor.apellido}`
                          : ''}
                        {fechaValidacionFmt ? ` · ${fechaValidacionFmt}` : ''}
                      </span>
                    </span>
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${
                        invertido
                          ? 'bg-white/20 text-white border border-white/35'
                          : 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700'
                      }`}
                    >
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>
                        Cumplido{fechaCumplidoFmt ? ` el ${fechaCumplidoFmt}` : ''} · Pendiente de
                        revisión
                      </span>
                    </span>
                  )}
                </span>
              )}
            </span>
          </button>

          {/* Acción rápida exclusiva de educadores para validar / quitar validación */}
          {puedeValidar && (
            <button
              type="button"
              disabled={cargando}
              onClick={() =>
                void onToggleDesafio(carta.numero, desafio.codigo, { validado: !validado })
              }
              title={validado ? 'Quitar validación de educador' : 'Validar desafío como educador'}
              className={`shrink-0 mt-0.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                validado
                  ? invertido
                    ? 'bg-emerald-500 text-white border-emerald-300 hover:bg-emerald-600'
                    : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                  : invertido
                    ? 'bg-white/15 text-white border-white/40 hover:bg-white/25'
                    : 'bg-surface text-ink-2 border-rule-strong hover:bg-paper-2'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">{validado ? 'Validado' : 'Validar'}</span>
            </button>
          )}
        </div>
      </li>
    );
  };

  // Colores de bandas adaptados para modo claro (fiel al PDF) y modo oscuro (alto contraste)
  const opcionalBandStyle: React.CSSProperties = isDark
    ? area.opcionalTextoBlanco
      ? { backgroundColor: area.primarioOscuro }
      : {
          backgroundColor: `color-mix(in srgb, ${area.primario} 16%, #141821)`,
          borderTop: `3px solid ${area.primario}`,
        }
    : area.opcionalTextoBlanco
      ? { backgroundColor: area.opcionalBgClaro }
      : {
          backgroundColor: area.opcionalBgClaro,
          borderTop: `4px solid ${area.primario}`,
        };

  const especialidadBandStyle: React.CSSProperties = isDark
    ? {
        backgroundColor: `color-mix(in srgb, ${area.primario} 22%, #11151d)`,
        borderTop: `3px solid ${area.primario}`,
      }
    : {
        backgroundColor: area.especialidadBgClaro,
        borderTop: `4px solid ${area.primario}`,
      };

  return (
    <div
      {...backdropProps}
      className="fixed inset-0 z-[400] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
    >
      <div
        {...contentProps}
        aria-label={`Carta de Exploración ${numeroFmt}: ${carta.competencia}`}
        className="w-full max-w-2xl my-auto flex flex-col gap-2.5 max-h-[94vh]"
      >
        {/* Barra superior de controles fuera de la carta */}
        <div className="s-card rounded-2xl px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {puedeEditar && (
              <button
                type="button"
                disabled={guardandoCarta}
                onClick={() => void onToggleElegida(carta.numero, !elegida)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  elegida
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                <Bookmark className={`w-3.5 h-3.5 ${elegida ? 'fill-current' : ''}`} />
                <span>{elegida ? 'Elegida' : 'Elegir carta'}</span>
              </button>
            )}

            {/* Alternador Frente / Dorso (Notas) */}
            <div
              className="inline-flex rounded-xl border border-rule bg-paper-2 p-0.5"
              role="tablist"
              aria-label="Cara de la carta"
            >
              <button
                type="button"
                role="tab"
                aria-selected={cara === 'frente'}
                onClick={() => setCara('frente')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  cara === 'frente'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                Frente
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={cara === 'dorso'}
                onClick={() => setCara('dorso')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1 cursor-pointer ${
                  cara === 'dorso'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <RotateCw className="w-3 h-3" />
                <span>Notas</span>
                {(notasGuardadas.trim().length > 0 || notasConCambios) && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      notasConCambios ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                  />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {(hayAnterior || haySiguiente) && (
              <div className="inline-flex items-center gap-0.5 mr-1">
                <button
                  type="button"
                  disabled={!hayAnterior}
                  onClick={onAnterior}
                  aria-label="Carta anterior"
                  className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!haySiguiente}
                  onClick={onSiguiente}
                  aria-label="Carta siguiente"
                  className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onCerrar}
              aria-label="Cerrar carta"
              className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cuerpo scrolleable de la Carta (Frente o Dorso) */}
        <div className="overflow-y-auto rounded-[24px] shadow-2xl border border-black/15 dark:border-white/15">
          {cara === 'frente' ? (
            <article className="bg-white dark:bg-[#151922] overflow-hidden">
              {/* CABECERA OFICIAL DEL ÁREA */}
              <header
                className="relative px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${area.primario} 0%, ${area.primarioOscuro} 100%)`,
                }}
              >
                <div className="flex items-center gap-3.5 sm:gap-4 relative z-10">
                  <EmblemaBrujulaArea area={carta.area} className="w-16 h-16 sm:w-20 sm:h-20" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] uppercase tracking-wider font-extrabold text-white/80">
                        Carta de Exploración · Rama Scout
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-black/20 text-white border border-white/25 s-tabular">
                        {requeridosCumplidos}/{requeridos.length} requeridos
                      </span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black tracking-tight leading-tight mt-0.5">
                      {area.nombre}
                    </h2>
                  </div>
                </div>

                {/* Píldora numerada con el enunciado de la competencia */}
                <div className="mt-4 relative z-10 rounded-2xl bg-black/18 border border-white/20 px-3.5 py-3 sm:px-4 sm:py-3.5 flex items-start gap-3 sm:gap-3.5">
                  <span className="text-2xl sm:text-3xl font-black leading-none s-tabular tracking-tight shrink-0 pt-0.5">
                    {numeroFmt}
                  </span>
                  <p className="text-sm sm:text-[15.5px] font-extrabold leading-snug text-white">
                    {carta.competencia}
                  </p>
                </div>
              </header>

              {/* SECCIÓN 1: DESAFÍOS REQUERIDOS */}
              <div className="relative px-4 pt-3 pb-4 sm:px-6 sm:pb-5">
                <TramaTopograficaFondo color={area.primario} />

                <div className="relative z-10">
                  <SenderoPunteadoSvg color={area.primario} className="w-full h-5 mb-1.5" />

                  <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                    <div className="flex items-baseline gap-2">
                      <h3
                        className="text-lg font-black tracking-tight"
                        style={{ color: isDark ? '#f4f4f5' : area.primario }}
                      >
                        Desafíos
                      </h3>
                      <span className="text-xs font-bold text-ink-muted">
                        Requeridos ({requeridosCumplidos}/{requeridos.length})
                      </span>
                    </div>

                    {todosRequeridosCumplidos && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold s-badge-ok">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {requeridosValidados === requeridos.length
                          ? 'Competencia validada'
                          : 'Requeridos completos'}
                      </span>
                    )}
                  </div>

                  <ul className="space-y-1">
                    {requeridos.map((d) => renderFilaDesafio(d, { textoClaro: false }))}
                  </ul>
                </div>
              </div>

              {/* SECCIÓN 2: DESAFÍOS OPCIONALES */}
              {opcionales.length > 0 && (
                <section
                  className="relative px-4 py-4 sm:px-6 sm:py-5"
                  style={opcionalBandStyle}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className={`text-xs font-extrabold uppercase tracking-wider ${
                        area.opcionalTextoBlanco ? 'text-white/90' : ''
                      }`}
                      style={
                        !area.opcionalTextoBlanco
                          ? { color: isDark ? '#e4e4e7' : area.tintaOscura }
                          : undefined
                      }
                    >
                      Opcionales
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        area.opcionalTextoBlanco ? 'text-white/75' : 'text-ink-muted'
                      }`}
                    >
                      · Si te animás a más o para adaptar un requerido
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {opcionales.map((d) =>
                      renderFilaDesafio(d, {
                        textoClaro: area.opcionalTextoBlanco,
                        colorCheck: isDark ? area.acentoOscuro : area.primario,
                      }),
                    )}
                  </ul>
                </section>
              )}

              {/* SECCIÓN 3: ESPECIALIDADES Y ROLES */}
              {especialidades.length > 0 && (
                <section
                  className="relative px-4 py-4 sm:px-6 sm:py-5"
                  style={especialidadBandStyle}
                >
                  <div className="flex items-center gap-2 mb-2">
                    <span
                      className="text-xs font-extrabold uppercase tracking-wider"
                      style={{ color: isDark ? '#e4e4e7' : area.tintaOscura }}
                    >
                      Especialidades y roles
                    </span>
                  </div>
                  <ul className="space-y-1">
                    {especialidades.map((d) =>
                      renderFilaDesafio(d, {
                        textoClaro: false,
                        colorCheck: isDark ? area.acentoOscuro : area.primario,
                      }),
                    )}
                  </ul>
                </section>
              )}

              {/* PIE DE CARTA */}
              <footer className="px-4 py-3 sm:px-6 bg-paper-2/90 dark:bg-[#11151d] border-t border-rule flex items-center justify-between gap-2 flex-wrap text-xs text-ink-muted">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: area.primario }}
                  />
                  <span className="font-semibold">
                    {puedeValidar
                      ? 'Tocá un desafío para marcarlo o usá "Validar" para reconocerlo.'
                      : puedeEditar
                        ? 'Tocá cada desafío cuando lo cumplas. Tu educador podrá validarlo.'
                        : 'Vista de solo lectura.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCara('dorso')}
                  className="font-extrabold inline-flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: isDark ? '#fbbf24' : area.primarioOscuro }}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Ir al dorso (Notas)</span>
                </button>
              </footer>
            </article>
          ) : (
            /* DORSO RAYADO DE LA CARTA (BITÁCORA DE AVENTURA) */
            <article
              className="p-3.5 sm:p-5"
              style={{
                background: `linear-gradient(155deg, ${area.primario} 0%, ${area.primarioOscuro} 100%)`,
              }}
            >
              {/* Encabezado del dorso */}
              <div className="flex items-center justify-between gap-3 pb-3 text-white">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-white/80">
                    Dorso · Bitácora de la Carta {numeroFmt}
                  </span>
                  <h2 className="text-lg sm:text-xl font-black leading-tight">{area.nombre}</h2>
                </div>
                <div className="w-12 h-12 rounded-2xl rounded-tr-sm bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                  <IconoAreaCarta area={carta.area} className="w-7 h-7 text-white" />
                </div>
              </div>

              {/* Hoja rayada interior */}
              <div className="relative rounded-2xl bg-white dark:bg-[#151922] p-4 sm:p-5 overflow-hidden shadow-inner">
                <TramaTopograficaFondo color={area.primario} />

                <div className="relative z-10 space-y-3">
                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-rule">
                    <p className="text-xs font-bold text-ink-2 leading-snug">
                      {numeroFmt} · {carta.competencia}
                    </p>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-bold text-ink-muted">
                      Anotá tus experiencias, fechas de campamento, ideas de Patrulla o
                      adaptaciones:
                    </span>
                    <textarea
                      rows={10}
                      maxLength={4000}
                      readOnly={!puedeEditar}
                      value={notasDraft}
                      onChange={(e) => setNotasDraft(e.target.value)}
                      placeholder={
                        puedeEditar
                          ? 'Ej.: En el campamento de mayo armamos el lavabo con la Patrulla y aprendí a organizar la mochila...'
                          : 'Sin notas registradas todavía en esta carta.'
                      }
                      className="w-full rounded-xl px-3 py-1.5 text-sm text-ink bg-transparent border border-rule focus:outline-none focus:ring-2 resize-y"
                      style={{
                        lineHeight: '2rem',
                        backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent 31px, ${
                          isDark ? 'rgba(255,255,255,0.12)' : `${area.primario}38`
                        } 31px, ${isDark ? 'rgba(255,255,255,0.12)' : `${area.primario}38`} 32px)`,
                        backgroundAttachment: 'local',
                      }}
                    />
                  </label>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
                    <span className="text-[11px] font-semibold text-ink-muted s-tabular">
                      {notasDraft.length} / 4000 caracteres
                      {notasConCambios ? ' · Cambios sin guardar' : ''}
                    </span>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setCara('frente')}
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        Ver desafíos
                      </Button>
                      {puedeEditar && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!notasConCambios}
                          loading={guardandoCarta}
                          onClick={() => void handleGuardarNotasClick()}
                        >
                          <Save className="w-3.5 h-3.5" />
                          Guardar notas
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </article>
          )}
        </div>
      </div>
    </div>
  );
};
