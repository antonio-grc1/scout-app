import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HelpCircle,
  Loader2,
  Plus,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  AREAS_CARTAS_MAP,
  formatearNumeroCarta,
  type AreaCartaScoutId,
  type TipoDesafioCarta,
} from '../../data/cartasExploracionScout';
import { SENDEROS_LOBATOS } from '../../data/rastrosLobatos';
import type {
  AccionPropiaCartaEstado,
  CartaMiembroEstado,
  DesafioCartaEstado,
  MazoCartas,
} from '../../services/progresion.service';
import { useModalOverlay } from '../../hooks/useModalOverlay';
import { useThemeStore } from '../../store/themeStore';
import { Button } from '../ui';
import {
  EmblemaBrujulaArea,
  EmblemaElementosArea,
  EmblemaHuellaArea,
  FormaCheckDesafio,
  IconoAreaCarta,
  SenderoPunteadoSvg,
  TramaTopograficaFondo,
} from './IconosCartasScout';

export interface DesafioMazoItem {
  readonly codigo: string;
  readonly tipo: TipoDesafioCarta | 'sugerida';
  readonly texto: string;
}

export interface ItemMazoProgresion {
  readonly numero: number;
  readonly area: AreaCartaScoutId;
  readonly competencia: string;
  readonly desafios: readonly DesafioMazoItem[];
  readonly preguntasOrientadoras?: readonly string[];
  readonly textoReflexivo?: string;
}

export interface CartaExploracionModalProps {
  mazo?: MazoCartas;
  carta: ItemMazoProgresion | null;
  estadoCarta?: CartaMiembroEstado;
  estadosDesafios: ReadonlyMap<string, DesafioCartaEstado>;
  accionesPropias?: readonly AccionPropiaCartaEstado[];
  puedeEditar: boolean;
  puedeValidar: boolean;
  guardandoCarta: boolean;
  guardandoDesafioCodigo: string | null;
  guardandoAccionPropiaId?: number | 'nueva' | null;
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
  onCrearAccionPropia?: (cartaNumero: number, texto: string) => Promise<void>;
  onActualizarAccionPropia?: (
    accionId: number,
    payload: { texto?: string; cumplido?: boolean; validado?: boolean },
  ) => Promise<void>;
  onEliminarAccionPropia?: (accionId: number) => Promise<void>;
}

function formatearFechaCorta(fechaIso: string | null | undefined): string | null {
  if (!fechaIso) return null;
  const partes = fechaIso.slice(0, 10).split('-');
  if (partes.length !== 3) return fechaIso;
  return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

export const CartaExploracionModal: React.FC<CartaExploracionModalProps> = ({
  mazo = 'SCOUT',
  carta,
  estadoCarta,
  estadosDesafios,
  accionesPropias = [],
  puedeEditar,
  puedeValidar,
  guardandoCarta,
  guardandoDesafioCodigo,
  guardandoAccionPropiaId = null,
  hayAnterior,
  haySiguiente,
  onAnterior,
  onSiguiente,
  onCerrar,
  onToggleElegida,
  onGuardarNotas,
  onToggleDesafio,
  onCrearAccionPropia,
  onActualizarAccionPropia,
  onEliminarAccionPropia,
}) => {
  const isDark = useThemeStore((s) => s.resolvedTheme === 'dark');
  const [cara, setCara] = useState<'frente' | 'dorso'>('frente');
  const [notasDraft, setNotasDraft] = useState('');
  const [nuevaAccionTexto, setNuevaAccionTexto] = useState('');

  useEffect(() => {
    setCara('frente');
    setNotasDraft(estadoCarta?.notas ?? '');
    setNuevaAccionTexto('');
  }, [carta?.numero, estadoCarta?.notas]);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto: Boolean(carta),
    onCerrar,
  });

  if (!carta) return null;

  const esLobatos = mazo === 'LOBATOS';
  const esCaminantes = mazo === 'CAMINANTES';
  const nombreItem = esLobatos ? 'Rastro' : esCaminantes ? 'Ficha' : 'Carta';
  const nombreMazoHeader = esLobatos
    ? 'Rastros · Rama Lobatos y Lobeznas'
    : esCaminantes
      ? 'Ficha · Diario de Marcha · Rama Caminantes'
      : 'Carta de Exploración · Rama Scout';

  const area = AREAS_CARTAS_MAP[carta.area];
  const senderoLobatos = esLobatos ? SENDEROS_LOBATOS[carta.area] : null;
  const numeroFmt = formatearNumeroCarta(carta.numero);
  const elegida = Boolean(estadoCarta?.elegida);
  const notasGuardadas = estadoCarta?.notas ?? '';
  const notasConCambios = notasDraft !== notasGuardadas;

  const sugeridas = carta.desafios.filter((d) => d.tipo === 'sugerida');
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

  const sugeridasCumplidas = sugeridas.filter(
    (d) => estadosDesafios.get(d.codigo)?.cumplidoPorMiembro,
  ).length;
  const propiasCumplidas = accionesPropias.filter((a) => a.cumplidoPorMiembro).length;

  const soportaAccionesPropias = (esCaminantes || esLobatos) && Boolean(onCrearAccionPropia);
  const tieneContenidoDorso =
    notasGuardadas.trim().length > 0 ||
    notasConCambios ||
    accionesPropias.length > 0 ||
    Boolean(carta.preguntasOrientadoras?.length);

  const handleGuardarNotasClick = async () => {
    if (!puedeEditar || guardandoCarta) return;
    await onGuardarNotas(carta.numero, notasDraft.trim() ? notasDraft : null);
  };

  const handleAgregarAccionPropia = async (e: React.FormEvent) => {
    e.preventDefault();
    const limpio = nuevaAccionTexto.trim();
    if (!limpio || !onCrearAccionPropia || !puedeEditar) return;
    await onCrearAccionPropia(carta.numero, limpio);
    setNuevaAccionTexto('');
  };

  const renderFilaDesafio = (
    desafio: DesafioMazoItem,
    opts: { textoClaro?: boolean; colorCheck?: string },
  ) => {
    const estado = estadosDesafios.get(desafio.codigo);
    const cumplido = Boolean(estado?.cumplidoPorMiembro);
    const validado = Boolean(estado?.validadoPor);
    const cargando = guardandoDesafioCodigo === desafio.codigo;
    const bloqueadoParaProtagonista = !puedeValidar && validado;
    const puedeTocarFila = puedeEditar && !bloqueadoParaProtagonista && !cargando;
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
          <button
            type="button"
            disabled={!puedeTocarFila}
            onClick={() =>
              void onToggleDesafio(carta.numero, desafio.codigo, { cumplido: !cumplido })
            }
            aria-pressed={cumplido}
            aria-label={`${cumplido ? 'Desmarcar' : 'Marcar'} acción: ${desafio.texto}`}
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
                <span className="flex items-center gap-1.5 flex-wrap text-xs font-semibold">
                  {validado ? (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full ${
                        invertido
                          ? 'bg-emerald-400/25 text-white border border-emerald-200/50'
                          : 'bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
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
                      <Clock className="w-3.5 h-3.5 shrink-0" />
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

          {puedeValidar && (
            <button
              type="button"
              disabled={cargando}
              onClick={() =>
                void onToggleDesafio(carta.numero, desafio.codigo, { validado: !validado })
              }
              title={validado ? 'Quitar validación de educador' : 'Validar como educador'}
              className={`shrink-0 mt-0.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                validado
                  ? invertido
                    ? 'bg-emerald-500 text-white border-emerald-300 hover:bg-emerald-600'
                    : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                  : invertido
                    ? 'bg-white/15 text-white border-white/40 hover:bg-white/25'
                    : 'bg-surface text-ink-2 border-rule-strong hover:bg-paper-2'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{validado ? 'Validado' : 'Validar'}</span>
            </button>
          )}
        </div>
      </li>
    );
  };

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

  const renderEmblema = () => {
    if (esLobatos) {
      return <EmblemaHuellaArea area={carta.area} className="w-16 h-16 sm:w-20 sm:h-20" />;
    }
    if (esCaminantes) {
      return <EmblemaElementosArea area={carta.area} className="w-16 h-16 sm:w-20 sm:h-20" />;
    }
    return <EmblemaBrujulaArea area={carta.area} className="w-16 h-16 sm:w-20 sm:h-20" />;
  };

  return (
    <div
      {...backdropProps}
      className="fixed inset-0 z-[400] bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-5"
    >
      <div
        {...contentProps}
        aria-label={`${nombreItem} ${numeroFmt}: ${carta.competencia}`}
        className="w-full max-w-2xl flex flex-col gap-2.5 max-h-[94dvh]"
      >
        {/* Barra superior de controles */}
        <div className="s-card rounded-2xl px-3 py-2 flex items-center justify-between gap-2 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5">
            {puedeEditar && (
              <button
                type="button"
                disabled={guardandoCarta}
                onClick={() => void onToggleElegida(carta.numero, !elegida)}
                className={`px-3 py-1.5 rounded-xl text-[13px] font-extrabold border transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  elegida
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${elegida ? 'fill-current' : ''}`} />
                <span>
                  {elegida
                    ? esLobatos
                      ? 'Elegido'
                      : 'Elegida'
                    : `Elegir ${nombreItem.toLowerCase()}`}
                </span>
              </button>
            )}

            <div
              className="inline-flex rounded-xl border border-rule bg-paper-2 p-0.5"
              role="tablist"
              aria-label={`Cara del ${nombreItem.toLowerCase()}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={cara === 'frente'}
                onClick={() => setCara('frente')}
                className={`px-2.5 py-1 rounded-lg text-[13px] font-bold transition-colors cursor-pointer ${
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
                className={`px-2.5 py-1 rounded-lg text-[13px] font-bold transition-colors inline-flex items-center gap-1 cursor-pointer ${
                  cara === 'dorso'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>{esCaminantes ? 'Dorso y Propuestas' : 'Dorso y Notas'}</span>
                {tieneContenidoDorso && (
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
                  aria-label={`${nombreItem} anterior`}
                  className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!haySiguiente}
                  onClick={onSiguiente}
                  aria-label={`${nombreItem} siguiente`}
                  className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onCerrar}
              aria-label={`Cerrar ${nombreItem.toLowerCase()}`}
              className="s-btn-sec w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cuerpo scrolleable */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain rounded-[24px] shadow-2xl border border-black/15 dark:border-white/15">
          {cara === 'frente' ? (
            <article className="bg-white dark:bg-[#151922] overflow-hidden">
              <header
                className="relative px-4 pt-4 pb-5 sm:px-6 sm:pt-5 sm:pb-6 text-white overflow-hidden"
                style={{
                  background: `linear-gradient(135deg, ${area.primario} 0%, ${area.primarioOscuro} 100%)`,
                }}
              >
                <div className="flex items-center gap-3.5 sm:gap-4 relative z-10">
                  {renderEmblema()}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs uppercase tracking-wider font-extrabold text-white/80">
                        {nombreMazoHeader}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-black/20 text-white border border-white/25 s-tabular">
                        {esCaminantes
                          ? `${sugeridasCumplidas + propiasCumplidas} acciones logradas`
                          : `${requeridosCumplidos}/${requeridos.length} requeridas`}
                      </span>
                    </div>
                    <h2 className="text-xl sm:text-2xl font-black tracking-tight leading-tight mt-0.5">
                      {senderoLobatos ? senderoLobatos.sendero : area.nombre}
                    </h2>
                    {senderoLobatos && (
                      <div className="text-[13px] font-bold text-white/85 mt-0.5">
                        Acompaña: {senderoLobatos.viejoLobo}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 relative z-10 rounded-2xl bg-black/18 border border-white/20 px-3.5 py-3 sm:px-4 sm:py-3.5 flex items-start gap-3 sm:gap-3.5">
                  <span className="text-2xl sm:text-3xl font-black leading-none s-tabular tracking-tight shrink-0 pt-0.5">
                    {numeroFmt}
                  </span>
                  <p className="text-sm sm:text-[15.5px] font-extrabold leading-snug text-white">
                    {carta.competencia}
                  </p>
                </div>
              </header>

              {esCaminantes ? (
                /* CAMINANTES: Bloque único de Acciones Sugeridas */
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
                          Acciones sugeridas
                        </h3>
                        <span className="text-[13px] font-bold text-ink-muted">
                          ({sugeridasCumplidas}/{sugeridas.length} tildadas)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCara('dorso')}
                        className="text-[13px] font-extrabold px-2.5 py-1 rounded-lg bg-paper-2 border border-rule text-ink hover:bg-paper-3 cursor-pointer"
                      >
                        + Propongo mis acciones ({accionesPropias.length})
                      </button>
                    </div>
                    <p className="text-[13px] text-ink-muted mb-2.5">
                      Son propuestas orientadoras: elegí las que tengan sentido para tu camino o
                      proponé tus propias acciones en el dorso.
                    </p>
                    <ul className="space-y-1">
                      {sugeridas.map((d) => renderFilaDesafio(d, { textoClaro: false }))}
                    </ul>
                  </div>
                </div>
              ) : (
                /* LOBATOS Y SCOUT: 3 bandas (Requeridas, Opcionales, Especialidades) */
                <>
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
                            {esLobatos ? 'Acciones Requeridas' : 'Desafíos'}
                          </h3>
                          <span className="text-[13px] font-bold text-ink-muted">
                            {esLobatos ? '' : 'Requeridos '}({requeridosCumplidos}/
                            {requeridos.length})
                          </span>
                        </div>
                        {todosRequeridosCumplidos && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold s-badge-ok">
                            <CheckCircle2 className="w-4 h-4" />
                            {requeridosValidados === requeridos.length
                              ? 'Competencia validada'
                              : 'Requeridas completas'}
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1">
                        {requeridos.map((d) => renderFilaDesafio(d, { textoClaro: false }))}
                      </ul>
                    </div>
                  </div>

                  {opcionales.length > 0 && (
                    <section
                      className="relative px-4 py-4 sm:px-6 sm:py-5"
                      style={opcionalBandStyle}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={`text-[13px] font-extrabold uppercase tracking-wider ${
                            area.opcionalTextoBlanco ? 'text-white/90' : ''
                          }`}
                          style={
                            !area.opcionalTextoBlanco
                              ? { color: isDark ? '#e4e4e7' : area.tintaOscura }
                              : undefined
                          }
                        >
                          {esLobatos ? 'Acciones Opcionales' : 'Opcionales'}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            area.opcionalTextoBlanco ? 'text-white/75' : 'text-ink-muted'
                          }`}
                        >
                          · Si te animás a más o para adaptar una requerida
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

                  {especialidades.length > 0 && (
                    <section
                      className="relative px-4 py-4 sm:px-6 sm:py-5"
                      style={especialidadBandStyle}
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className="text-[13px] font-extrabold uppercase tracking-wider"
                          style={{ color: isDark ? '#e4e4e7' : area.tintaOscura }}
                        >
                          {esLobatos ? 'Especialidades e Insignias' : 'Especialidades y roles'}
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
                </>
              )}

              <footer className="px-4 py-3 sm:px-6 bg-paper-2/90 dark:bg-[#11151d] border-t border-rule flex items-center justify-between gap-2 flex-wrap text-[13px] text-ink-muted">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: area.primario }}
                  />
                  <span className="font-semibold">
                    {puedeValidar
                      ? 'Tocá una acción para marcarla o usá "Validar" para reconocerla.'
                      : puedeEditar
                        ? 'Tocá cada acción cuando la cumplas. Tu educador podrá acompañarla y validarla.'
                        : 'Vista de solo lectura.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setCara('dorso')}
                  className="font-extrabold inline-flex items-center gap-1 hover:underline cursor-pointer"
                  style={{ color: isDark ? '#fbbf24' : area.primarioOscuro }}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{esCaminantes ? 'Ir al dorso (Preguntas y Propuestas)' : 'Ir al dorso'}</span>
                </button>
              </footer>
            </article>
          ) : (
            /* DORSO (Preguntas orientadoras en Caminantes + Propongo estas acciones + Notas rayadas) */
            <article
              className="p-3.5 sm:p-5"
              style={{
                background: `linear-gradient(155deg, ${area.primario} 0%, ${area.primarioOscuro} 100%)`,
              }}
            >
              <div className="flex items-center justify-between gap-3 pb-3 text-white">
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-white/80">
                    Dorso · {nombreItem} {numeroFmt}
                  </span>
                  <h2 className="text-lg sm:text-xl font-black leading-tight">
                    {senderoLobatos ? `${senderoLobatos.sendero} · ${senderoLobatos.viejoLobo}` : area.nombre}
                  </h2>
                </div>
                <div className="w-12 h-12 rounded-2xl rounded-tr-sm bg-white/20 border border-white/30 flex items-center justify-center shrink-0">
                  <IconoAreaCarta area={carta.area} className="w-7 h-7 text-white" />
                </div>
              </div>

              <div className="relative rounded-2xl bg-white dark:bg-[#151922] p-4 sm:p-5 overflow-hidden shadow-inner">
                <TramaTopograficaFondo color={area.primario} />

                <div className="relative z-10 space-y-4">
                  <div className="pb-2 border-b border-rule">
                    <p className="text-[13px] font-bold text-ink-2 leading-snug">
                      {numeroFmt} · {carta.competencia}
                    </p>
                  </div>

                  {/* Texto reflexivo opcional (ej. Ficha 32 Caminantes) */}
                  {carta.textoReflexivo && (
                    <blockquote
                      className="rounded-xl p-3 text-[13px] text-ink-2 leading-relaxed border-l-4 bg-paper-2"
                      style={{ borderLeftColor: area.primario }}
                    >
                      {carta.textoReflexivo}
                    </blockquote>
                  )}

                  {/* Preguntas Orientadoras oficiales (Caminantes) */}
                  {carta.preguntasOrientadoras && carta.preguntasOrientadoras.length > 0 && (
                    <div className="rounded-xl bg-paper-2/90 border border-rule p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-[13px] font-extrabold uppercase tracking-wider text-ink">
                        <HelpCircle
                          className="w-4 h-4 shrink-0"
                          style={{ color: isDark ? area.acentoOscuro : area.primario }}
                        />
                        <span>Preguntas orientadoras</span>
                      </div>
                      <ul className="space-y-1.5 text-[13px] sm:text-sm text-ink-2 list-disc pl-4">
                        {carta.preguntasOrientadoras.map((preg, idx) => (
                          <li key={idx} className="leading-snug">
                            {preg}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Bloque interactivo: Propongo estas acciones... (Caminantes / Lobatos) */}
                  {soportaAccionesPropias && (
                    <div className="rounded-xl border border-rule bg-surface/90 p-3.5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[13px] font-extrabold uppercase tracking-wider text-ink">
                          {esCaminantes
                            ? 'Propongo estas acciones…'
                            : 'Otras acciones que quiero realizar'}
                        </h3>
                        <span className="text-xs font-bold text-ink-muted s-tabular">
                          {propiasCumplidas}/{accionesPropias.length}
                        </span>
                      </div>

                      {accionesPropias.length === 0 ? (
                        <p className="text-[13px] text-ink-muted italic">
                          Todavía no agregaste acciones propias en{' '}
                          {esLobatos ? 'este rastro.' : 'esta ficha.'}
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {accionesPropias.map((acc) => {
                            const validada = Boolean(acc.validadoPor);
                            const bloqueada = !puedeValidar && validada;
                            const cargando = guardandoAccionPropiaId === acc.id;
                            return (
                              <li
                                key={acc.id}
                                className="flex items-start gap-2 rounded-xl px-2 py-1.5 bg-paper-2/70 border border-rule"
                              >
                                <button
                                  type="button"
                                  disabled={!puedeEditar || bloqueada || cargando}
                                  onClick={() =>
                                    void onActualizarAccionPropia?.(acc.id, {
                                      cumplido: !acc.cumplidoPorMiembro,
                                    })
                                  }
                                  className="flex-1 flex items-start gap-2.5 text-left cursor-pointer disabled:cursor-default"
                                >
                                  <span className="mt-0.5 shrink-0">
                                    {cargando ? (
                                      <Loader2 className="w-5 h-5 animate-spin text-brand" />
                                    ) : (
                                      <FormaCheckDesafio
                                        tipo="sugerida"
                                        marcado={acc.cumplidoPorMiembro}
                                        validado={validada}
                                        color={isDark ? area.acentoOscuro : area.primario}
                                        size={24}
                                      />
                                    )}
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block text-[13px] sm:text-sm font-semibold text-ink leading-snug">
                                      {acc.texto}
                                    </span>
                                    {validada && acc.validadoPor && (
                                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Validada por {acc.validadoPor.nombre} {acc.validadoPor.apellido}
                                      </span>
                                    )}
                                  </span>
                                </button>

                                <div className="flex items-center gap-1 shrink-0">
                                  {puedeValidar && onActualizarAccionPropia && (
                                    <button
                                      type="button"
                                      disabled={cargando}
                                      onClick={() =>
                                        void onActualizarAccionPropia(acc.id, {
                                          validado: !validada,
                                        })
                                      }
                                      title={validada ? 'Quitar validación' : 'Validar acción'}
                                      className={`px-2 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                                        validada
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-surface text-ink-2 border-rule hover:bg-paper-3'
                                      }`}
                                    >
                                      <ShieldCheck className="w-4 h-4" />
                                    </button>
                                  )}
                                  {puedeEditar && !bloqueada && onEliminarAccionPropia && (
                                    <button
                                      type="button"
                                      disabled={cargando}
                                      onClick={() => void onEliminarAccionPropia(acc.id)}
                                      title="Eliminar acción"
                                      aria-label="Eliminar acción propuesta"
                                      className="p-1 rounded-lg text-ink-muted hover:text-rose-600 hover:bg-paper-3 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}

                      {puedeEditar && (
                        <form onSubmit={(e) => void handleAgregarAccionPropia(e)} className="flex gap-2">
                          <input
                            type="text"
                            maxLength={400}
                            value={nuevaAccionTexto}
                            onChange={(e) => setNuevaAccionTexto(e.target.value)}
                            placeholder="Escribí una acción propia para esta competencia…"
                            className="s-input flex-1 px-3 py-2.5 rounded-xl text-sm"
                          />
                          <Button
                            type="submit"
                            variant="tonal"
                            size="sm"
                            disabled={!nuevaAccionTexto.trim()}
                            loading={guardandoAccionPropiaId === 'nueva'}
                          >
                            <Plus className="w-4 h-4" />
                            Sumar
                          </Button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* Hoja rayada de notas / reflexiones */}
                  <label className="block space-y-1.5">
                    <span className="text-[13px] font-bold text-ink-muted">
                      {esCaminantes
                        ? 'Notas y reflexiones del Diario de Marcha:'
                        : esLobatos
                          ? 'Anotá tus experiencias de Manada, seisena o Cuaderno de Caza:'
                          : 'Anotá tus experiencias, fechas de campamento, ideas de Patrulla o adaptaciones:'}
                    </span>
                    <textarea
                      rows={esCaminantes ? 6 : 9}
                      maxLength={4000}
                      readOnly={!puedeEditar}
                      value={notasDraft}
                      onChange={(e) => setNotasDraft(e.target.value)}
                      placeholder={
                        puedeEditar
                          ? esCaminantes
                            ? 'Anotá tus respuestas a las preguntas orientadoras, aprendizajes o acuerdos con tu equipo...'
                            : esLobatos
                              ? 'Ej.: En la cacería del sábado ayudé a mi seisena y aprendí...'
                              : 'Ej.: En el campamento de mayo armamos el lavabo con la Patrulla...'
                          : 'Sin notas registradas todavía.'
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
                    <span className="text-xs font-semibold text-ink-muted s-tabular">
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
                        <RotateCw className="w-4 h-4" />
                        Ver frente
                      </Button>
                      {puedeEditar && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          disabled={!notasConCambios}
                          loading={guardandoCarta}
                          onClick={() => void handleGuardarNotasClick()}
                        >
                          <Save className="w-4 h-4" />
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
