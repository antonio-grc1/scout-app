import React, { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router-dom';
import { AlertCircle, Compass, Home, RefreshCw, RotateCcw, WifiOff } from 'lucide-react';

export type TipoErrorPantalla =
  | 'inesperado'
  | 'actualizacion'
  | 'sin_conexion'
  | 'no_encontrado'
  | 'servidor';

const COPIA_POR_TIPO: Record<
  TipoErrorPantalla,
  { titulo: string; descripcion: string; Icono: React.ComponentType<{ className?: string }> }
> = {
  actualizacion: {
    titulo: 'Hay una versión nueva disponible',
    descripcion:
      'Actualizamos la aplicación o se interrumpió la descarga de esta pantalla. Recargá la página para continuar con normalidad.',
    Icono: RefreshCw,
  },
  sin_conexion: {
    titulo: 'Parece que te quedaste sin conexión',
    descripcion:
      'No pudimos cargar esta pantalla porque no hay internet en este momento. Cuando vuelva la conexión, tocá en recargar.',
    Icono: WifiOff,
  },
  no_encontrado: {
    titulo: 'No encontramos esta página',
    descripcion:
      'El enlace que abriste puede haber cambiado o ya no estar disponible. Podés volver al inicio para seguir navegando.',
    Icono: Compass,
  },
  servidor: {
    titulo: 'Algo salió mal al mostrar esta pantalla',
    descripcion:
      'Tuvimos un inconveniente momentáneo, pero tus datos están a salvo. Podés recargar la página o volver al inicio para continuar.',
    Icono: AlertCircle,
  },
  inesperado: {
    titulo: 'Algo salió mal al mostrar esta pantalla',
    descripcion:
      'Tuvimos un inconveniente momentáneo, pero tus datos están a salvo. Podés recargar la página o volver al inicio para continuar.',
    Icono: AlertCircle,
  },
};

export function clasificarErrorPantalla(error: unknown): TipoErrorPantalla {
  if (isRouteErrorResponse(error)) {
    if (error.status === 404) return 'no_encontrado';
    if (error.status >= 500) return 'servidor';
    return 'inesperado';
  }

  const mensaje =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  if (
    /dynamically imported module|loading chunk|importing a module script failed|chunkloaderror/i.test(
      mensaje,
    )
  ) {
    return 'actualizacion';
  }

  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    /failed to fetch|networkerror|load failed/i.test(mensaje)
  ) {
    return 'sin_conexion';
  }

  return 'inesperado';
}

export interface PantallaErrorAmigableProps {
  tipo?: TipoErrorPantalla;
  compacto?: boolean;
  onReintentar?: () => void;
  onRecargar?: () => void;
  onIrAlInicio?: () => void;
}

export function PantallaErrorAmigable({
  tipo = 'inesperado',
  compacto = false,
  onReintentar,
  onRecargar,
  onIrAlInicio,
}: PantallaErrorAmigableProps) {
  const { titulo, descripcion, Icono } = COPIA_POR_TIPO[tipo];
  const manejarRecargar = onRecargar ?? (() => window.location.reload());
  const manejarIrAlInicio = onIrAlInicio ?? (() => window.location.assign('/'));

  return (
    <div
      className={`${compacto ? 'py-16' : 'min-h-screen'} bg-paper text-ink flex items-center justify-center p-6`}
    >
      <div
        role="alert"
        className="max-w-md w-full bg-surface border border-rule rounded-2xl p-6 shadow-sm space-y-4 text-center"
      >
        <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center bg-paper-2 border border-rule text-brand">
          <Icono className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-ink">{titulo}</h1>
          <p className="text-sm text-ink-muted leading-relaxed">{descripcion}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          {onReintentar && tipo !== 'actualizacion' && (
            <button
              type="button"
              onClick={onReintentar}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-rule text-sm font-bold text-ink-2 hover:bg-paper-2 cursor-pointer inline-flex items-center gap-2"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reintentar
            </button>
          )}
          {!compacto && (
            <button
              type="button"
              onClick={manejarIrAlInicio}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-rule text-sm font-bold text-ink-2 hover:bg-paper-2 cursor-pointer inline-flex items-center gap-2"
            >
              <Home className="w-4 h-4" aria-hidden="true" />
              Ir al inicio
            </button>
          )}
          <button
            type="button"
            onClick={manejarRecargar}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-brand text-brand-contrast text-sm font-bold hover:opacity-90 cursor-pointer inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Recargar página
          </button>
        </div>
        <p className="text-xs text-ink-muted pt-3 border-t border-rule">
          Si el problema continúa después de recargar, avisale a un educador o administrador del grupo.
        </p>
      </div>
    </div>
  );
}

export function RutaErrorElement() {
  const error = useRouteError();

  useEffect(() => {
    console.error('Error de ruta capturado:', error);
  }, [error]);

  return <PantallaErrorAmigable tipo={clasificarErrorPantalla(error)} />;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; compacto?: boolean },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; compacto?: boolean }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      error: error ?? null,
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary capturó un error de renderizado:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <PantallaErrorAmigable
          tipo={clasificarErrorPantalla(this.state.error)}
          compacto={this.props.compacto}
          onReintentar={() => this.setState({ hasError: false, error: null })}
        />
      );
    }

    return this.props.children;
  }
}
