/**
 * Reporte de errores a Sentry. Solo se activa si hay VITE_SENTRY_DSN, y el SDK se descarga recién
 * entonces (import dinámico) para no sumar peso a la app cuando no se usa.
 * No se envían datos personales: ni usuario, ni cookies, ni headers, ni cuerpos de pedidos.
 */
type ModuloSentry = typeof import('@sentry/react');

let sentry: ModuloSentry | null = null;

export async function iniciarMonitoreo(): Promise<void> {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn || sentry) return;
  try {
    const modulo = await import('@sentry/react');
    modulo.init({
      dsn,
      environment: import.meta.env.MODE,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
      },
      tracesSampleRate: 0,
      beforeSend(event) {
        delete event.user;
        if (event.request) {
          delete event.request.data;
          delete event.request.cookies;
          delete event.request.headers;
          delete event.request.query_string;
        }
        return event;
      },
    });
    sentry = modulo;
  } catch {
    // Sin monitoreo si el SDK no carga (offline, bloqueador): la app sigue igual.
  }
}

/** Reporta un error capturado a mano (p. ej. en el ErrorBoundary). */
export function reportarError(error: unknown, contexto?: { componentStack?: string | null }): void {
  sentry?.captureException(error, contexto?.componentStack ? { extra: { componentStack: contexto.componentStack } } : undefined);
}
