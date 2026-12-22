import React, { useState, useRef, useEffect } from 'react';
import { Download, ChevronDown, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { useMenuKeyboard } from '../../hooks/useMenuKeyboard';
import { useToastStore } from '../../store/toastStore';

export interface OpcionExportacionExtra {
  id: string;
  etiqueta: string;
  descripcion: string;
  formato: 'excel' | 'csv';
  onClick: () => Promise<void> | void;
}

export interface SeccionExportacionExtra {
  titulo: string;
  items: OpcionExportacionExtra[];
}

export interface BotonExportarProps {
  onExportarExcel: () => Promise<void> | void;
  onExportarCSV: () => Promise<void> | void;
  seccionesExtra?: SeccionExportacionExtra[];
  tituloSeccionPrincipal?: string;
  texto?: string;
  tituloTooltip?: string;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md';
  variant?: 'secondary' | 'ghost';
}

export const BotonExportar: React.FC<BotonExportarProps> = ({
  onExportarExcel,
  onExportarCSV,
  seccionesExtra,
  tituloSeccionPrincipal = 'Elegir formato de descarga',
  texto = 'Exportar',
  tituloTooltip = 'Exportar datos como hoja de cálculo',
  disabled = false,
  className = '',
  size = 'sm',
  variant = 'secondary',
}) => {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [procesando, setProcesando] = useState<string | null>(null);
  const contenedorRef = useRef<HTMLDivElement>(null);

  // Cierre al presionar tecla Escape o hacer clic afuera
  useEffect(() => {
    if (!menuAbierto) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuAbierto(false);
      }
    };

    const handleClickFuera = (e: MouseEvent) => {
      if (contenedorRef.current && !contenedorRef.current.contains(e.target as Node)) {
        setMenuAbierto(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickFuera);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickFuera);
    };
  }, [menuAbierto]);

  const ejecutarDescarga = async (clave: string, accion: () => Promise<void> | void) => {
    try {
      setProcesando(clave);
      setMenuAbierto(false);
      await accion();
    } catch {
      // Antes fallaba en silencio (p. ej. sin conexión no se puede bajar el módulo de Excel).
      useToastStore
        .getState()
        .mostrarToast(
          navigator.onLine
            ? 'No se pudo generar el archivo. Probá de nuevo.'
            : 'No se pudo generar el archivo sin conexión. Probá con CSV o cuando vuelvas a tener señal.',
          'error',
        );
    } finally {
      setProcesando(null);
    }
  };

  const handleDescargar = (tipo: 'excel' | 'csv') =>
    ejecutarDescarga(tipo, tipo === 'excel' ? onExportarExcel : onExportarCSV);

  const { menuRef: menuTecladoRef, onKeyDown: onKeyDownMenu } = useMenuKeyboard(menuAbierto, () =>
    setMenuAbierto(false),
  );

  const padClasses =
    size === 'sm'
      ? 'min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 text-[12.5px] gap-1.5 rounded-[10px]'
      : 'min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-3.5 py-2 text-[13.5px] gap-2 rounded-[11px]';

  const variantClasses = variant === 'ghost' ? 's-btn-ghost' : 's-btn-sec';

  return (
    <div ref={contenedorRef} className="relative inline-block text-left">
      <button
        type="button"
        disabled={disabled || procesando !== null}
        onClick={() => setMenuAbierto(!menuAbierto)}
        aria-haspopup="menu"
        aria-expanded={menuAbierto}
        title={tituloTooltip}
        className={`inline-flex items-center justify-center cursor-pointer select-none disabled:opacity-45 disabled:pointer-events-none ${variantClasses} ${padClasses} ${className}`}
      >
        {procesando ? (
          <Loader2 className="w-4 h-4 animate-spin text-ink-muted shrink-0" />
        ) : (
          <Download className="w-4 h-4 text-ink-muted shrink-0" />
        )}
        <span>{procesando ? 'Generando...' : texto}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-ink-muted transition-transform ${
            menuAbierto ? 'rotate-180' : ''
          }`}
        />
      </button>

      {menuAbierto && (
        <div
          role="menu"
          ref={menuTecladoRef}
          onKeyDown={onKeyDownMenu}
          aria-orientation="vertical"
          className={`absolute right-0 top-full mt-1.5 z-40 ${
            seccionesExtra?.length ? 'w-72 max-w-[calc(100vw-2rem)]' : 'w-64'
          } bg-surface border border-rule rounded-2xl shadow-lg p-1.5 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-reduce:animate-none`}
        >
          <div className="px-3 py-2 border-b border-rule/50 mb-1">
            <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block">
              {tituloSeccionPrincipal}
            </span>
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDescargar('excel')}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold text-ink hover:bg-paper-2 text-left cursor-pointer transition-colors"
          >
            <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-bold block text-ink">Excel (.xlsx)</span>
              <span className="text-xs text-ink-muted block truncate">
                Hoja de cálculo nativa
              </span>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleDescargar('csv')}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold text-ink hover:bg-paper-2 text-left cursor-pointer transition-colors"
          >
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <span className="font-bold block text-ink">CSV (.csv)</span>
              <span className="text-xs text-ink-muted block truncate">
                Separado por punto y coma (UTF-8)
              </span>
            </div>
          </button>

          {seccionesExtra?.map((seccion) => (
            <div key={seccion.titulo} className="mt-1.5 pt-1.5 border-t border-rule/60">
              <div className="px-3 py-1.5">
                <span className="text-xs font-bold text-ink-muted uppercase tracking-wider block">
                  {seccion.titulo}
                </span>
              </div>
              {seccion.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  onClick={() => void ejecutarDescarga(item.id, item.onClick)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center gap-3 text-sm font-semibold text-ink hover:bg-paper-2 text-left cursor-pointer transition-colors"
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                      item.formato === 'excel'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300'
                    }`}
                  >
                    {item.formato === 'excel' ? (
                      <FileSpreadsheet className="w-4 h-4" />
                    ) : (
                      <FileText className="w-4 h-4" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="font-bold block text-ink">{item.etiqueta}</span>
                    <span className="text-xs text-ink-muted block truncate">
                      {item.descripcion}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
