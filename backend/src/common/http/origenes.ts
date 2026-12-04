/**
 * Orígenes web en los que confía la API: los de `CORS_ORIGIN` (separados por coma) y el de `APP_URL`.
 * Fuera de producción también los de desarrollo (localhost y la red local, para probar desde el
 * celular). Lo usan CORS, el freno a pedidos cruzados (CSRF) y los enlaces de los correos.
 *
 * Funciones puras: reciben la configuración en vez de leer `env`, así se prueban sin `.env`.
 */
export interface ConfigOrigenes {
  corsOrigin?: string;
  appUrl?: string;
  produccion: boolean;
}

export function normalizarOrigen(valor: string): string | null {
  try {
    const url = new URL(valor.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** Orígenes configurados explícitamente (`CORS_ORIGIN` y `APP_URL`), sin duplicados. */
export function origenesConfigurados(cfg: ConfigOrigenes): string[] {
  const lista = (cfg.corsOrigin ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o && o !== '*');
  if (cfg.appUrl) lista.push(cfg.appUrl);
  const origenes = lista.map(normalizarOrigen).filter((o): o is string => o !== null);
  // En producción, un APP_URL que quedó en localhost (valor por defecto) no habilita nada.
  return [...new Set(cfg.produccion ? origenes.filter((o) => !esOrigenDesarrollo(o)) : origenes)];
}

/** localhost, 127.0.0.1, [::1] o una IP de red privada (192.168.x, 10.x, 172.16-31.x). */
export function esOrigenDesarrollo(origen: string): boolean {
  let host: string;
  try {
    host = new URL(origen).hostname;
  } catch {
    return false;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]') return true;
  const ip = host.split('.').map(Number);
  if (ip.length !== 4 || ip.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = ip;
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** Devuelve el verificador de orígenes. Nunca acepta cualquier origen (antes, sin CORS_ORIGIN, sí). */
export function crearVerificadorOrigen(cfg: ConfigOrigenes): (origen: string) => boolean {
  const permitidos = new Set(origenesConfigurados(cfg));
  return (origen: string) => {
    const normalizado = normalizarOrigen(origen);
    if (!normalizado) return false;
    if (permitidos.has(normalizado)) return true;
    return !cfg.produccion && esOrigenDesarrollo(normalizado);
  };
}

/**
 * Las cookies de sesión van con `Secure` en producción o cuando la app se sirve por https, aunque
 * `NODE_ENV` no se haya configurado en el servidor.
 */
export function cookiesSeguras(
  nodeEnv: string | undefined = process.env.NODE_ENV,
  appUrl: string | undefined = process.env.APP_URL,
): boolean {
  return nodeEnv === 'production' || /^https:\/\//i.test(appUrl?.trim() ?? '');
}

const METODOS_SIN_EFECTOS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Freno a pedidos cruzados: un pedido que modifica datos y trae un `Origin` que no es de la app se
 * rechaza. Sin `Origin` (cron, curl, navegadores viejos) se deja pasar: la cookie SameSite=Lax ya
 * impide que otro sitio la mande. Se acepta también el origen igual al host del pedido (el proxy de
 * la app reenvía `X-Forwarded-Host`), para no cortar el acceso desde un dominio no listado.
 */
export function esPedidoCruzadoRechazado(
  pedido: { method: string; headers: Record<string, string | string[] | undefined> },
  origenPermitido: (origen: string) => boolean,
): boolean {
  if (METODOS_SIN_EFECTOS.has(pedido.method.toUpperCase())) return false;
  const origen = primerValor(pedido.headers.origin);
  if (!origen) return false;
  if (origenPermitido(origen)) return false;
  let hostOrigen: string;
  try {
    hostOrigen = new URL(origen).host.toLowerCase();
  } catch {
    return true;
  }
  const hosts = [primerValor(pedido.headers['x-forwarded-host']), primerValor(pedido.headers.host)]
    .flatMap((h) => (h ? h.split(',') : []))
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return !hosts.includes(hostOrigen);
}

function primerValor(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
