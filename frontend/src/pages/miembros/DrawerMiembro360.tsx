import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, ExternalLink } from 'lucide-react';
import { Drawer } from '../../components/ui';
import {
  pedirConfirmacionDescarte,
  useCambiosSinGuardarStore,
} from '../../store/cambiosSinGuardarStore';
import { ExpedienteMiembro360, type TabExpediente360 } from './ExpedienteMiembro360';

export interface DrawerMiembro360Props {
  usuarioId: number | null;
  tabInicial?: TabExpediente360;
  /** Posición 1-indexada dentro de la lista filtrada actual (para navegación Anterior/Siguiente). */
  posicionActual?: number;
  totalLista?: number;
  onAnterior?: () => void;
  onSiguiente?: () => void;
  onTabChange?: (tab: TabExpediente360) => void;
  onAbrirCompleto?: (usuarioId: number, tab: TabExpediente360) => void;
  /** false cuando la selección del drawer vive en la URL (React Router maneja el botón Atrás). */
  manejarHistorial?: boolean;
  onCerrar: () => void;
  onActualizado?: () => void;
  onEliminado?: (mensaje: string) => void;
  onClaveReseteada?: (mensaje: string) => void;
}

export const DrawerMiembro360: React.FC<DrawerMiembro360Props> = ({
  usuarioId,
  tabInicial = 'datos',
  posicionActual,
  totalLista,
  onAnterior,
  onSiguiente,
  onTabChange,
  onAbrirCompleto,
  manejarHistorial = true,
  onCerrar,
  onActualizado,
  onEliminado,
  onClaveReseteada,
}) => {
  const navigate = useNavigate();
  const [tabActual, setTabActual] = useState<TabExpediente360>(tabInicial);
  const estabaAbiertoRef = useRef(false);
  const cambiosPendientesRef = useRef(false);

  // Al abrir el drawer desde cero o cambiar explícitamente la pestaña inicial, sincronizarla.
  // Al pasar con Anterior/Siguiente entre miembros, conservar la pestaña en la que se estaba trabajando.
  useEffect(() => {
    const abierto = usuarioId !== null;
    if (abierto && !estabaAbiertoRef.current) {
      setTabActual(tabInicial);
    }
    estabaAbiertoRef.current = abierto;
  }, [usuarioId, tabInicial]);

  useEffect(() => {
    setTabActual(tabInicial);
  }, [tabInicial]);

  const handleTabChange = useCallback(
    (nextTab: TabExpediente360) => {
      setTabActual(nextTab);
      onTabChange?.(nextTab);
    },
    [onTabChange],
  );

  const handleCambiosPendientes = useCallback((pendiente: boolean) => {
    cambiosPendientesRef.current = pendiente;
  }, []);

  const ejecutarConGuard = useCallback((accion?: () => void) => {
    if (!accion) return;
    if (!cambiosPendientesRef.current) {
      accion();
      return;
    }
    void (async () => {
      const ok = await pedirConfirmacionDescarte(
        'Tenés cambios sin guardar en los datos del miembro. ¿Querés salir y descartarlos?',
      );
      if (!ok) return;
      cambiosPendientesRef.current = false;
      useCambiosSinGuardarStore.getState().setPendiente(false);
      accion();
    })();
  }, []);

  // Atajos Alt+← / Alt+→ para recorrer miembros filtrados desde el teclado.
  useEffect(() => {
    if (usuarioId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (useCambiosSinGuardarStore.getState().mensajeDialogo) return;
      if (e.key === 'ArrowLeft' && onAnterior) {
        e.preventDefault();
        ejecutarConGuard(onAnterior);
      } else if (e.key === 'ArrowRight' && onSiguiente) {
        e.preventDefault();
        ejecutarConGuard(onSiguiente);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [usuarioId, onAnterior, onSiguiente, ejecutarConGuard]);

  if (usuarioId === null) return null;

  const mostrarNavegacionLista =
    typeof posicionActual === 'number' &&
    typeof totalLista === 'number' &&
    totalLista > 1 &&
    posicionActual >= 1;

  return (
    <Drawer
      abierto={true}
      onCerrar={() => ejecutarConGuard(onCerrar)}
      titulo="Expediente"
      mode="drawer"
      allowFullscreen={true}
      manejarHistorial={manejarHistorial}
      maxWidthClass="sm:max-w-2xl md:max-w-4xl lg:max-w-[min(92vw,1120px)] xl:max-w-[min(90vw,1280px)] 2xl:max-w-[min(86vw,1400px)]"
      headerExtra={
        <div className="flex items-center gap-1.5 shrink-0">
          {mostrarNavegacionLista && (
            <div className="inline-flex items-center rounded-xl border border-rule bg-paper-2 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => ejecutarConGuard(onAnterior)}
                disabled={!onAnterior}
                aria-label="Miembro anterior"
                title="Miembro anterior (Alt + ←)"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-2 hover:text-ink hover:bg-surface transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-extrabold text-ink-2 s-tabular whitespace-nowrap select-none">
                {posicionActual} / {totalLista}
              </span>
              <button
                type="button"
                onClick={() => ejecutarConGuard(onSiguiente)}
                disabled={!onSiguiente}
                aria-label="Miembro siguiente"
                title="Miembro siguiente (Alt + →)"
                className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-ink-2 hover:text-ink hover:bg-surface transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() =>
              ejecutarConGuard(() => {
                if (onAbrirCompleto) {
                  onAbrirCompleto(usuarioId, tabActual);
                } else {
                  onCerrar();
                  navigate(`/miembros/${usuarioId}?tab=${tabActual}`);
                }
              })
            }
            title="Abrir ficha completa en página dedicada"
            className="s-btn-sec min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 text-brand" />
            <span className="hidden sm:inline">Abrir completo</span>
          </button>
        </div>
      }
    >
      <ExpedienteMiembro360
        usuarioId={usuarioId}
        tabInicial={tabActual}
        enDrawer={true}
        onTabChange={handleTabChange}
        onCambiosPendientesChange={handleCambiosPendientes}
        onCerrar={() => ejecutarConGuard(onCerrar)}
        onActualizado={onActualizado}
        onEliminado={onEliminado}
        onClaveReseteada={onClaveReseteada}
      />
    </Drawer>
  );
};
