/**
 * Altas que no se pueden duplicar. Si se corta la espera o la señal, no se sabe si el servidor las
 * guardó: al volver a enviar exactamente lo mismo viaja la misma clave y el servidor devuelve lo que
 * ya había registrado. La lista tiene que coincidir con los endpoints `@Idempotente()` del backend.
 */
const RUTAS_OPERACION_UNICA =
  /^\/tesoreria\/(conceptos|cargos\/individual|planes-mensuales|saldo-a-favor\/(ajustar|aplicar)|cuentas|transferencias|gastos|ingresos|comprobantes|eventos|eventos\/pedidos|eventos\/acreditar-ganancias)$/;

export const CABECERA_IDEMPOTENCIA = 'Idempotency-Key';

/** Pasado este tiempo, repetir los mismos datos se toma como una operación nueva. */
const VIGENCIA_MS = 15 * 60_000;

const sinConfirmar = new Map<string, { clave: string; vence: number }>();

/** UUID para la clave. `randomUUID` exige https; en http (p. ej. la IP local) se arma a mano. */
export function generarClaveOperacion(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Resumen corto del contenido, para no retener en memoria los archivos adjuntos. */
function resumir(texto: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${texto.length}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
}

/** Clave para esta alta: la misma si ya se envió igual y no se supo el resultado. */
export function reservarClaveOperacion(
  metodo: string | undefined,
  url: string | undefined,
  datos: unknown,
): { huella: string; clave: string } | null {
  if (metodo?.toLowerCase() !== 'post' || !url || !RUTAS_OPERACION_UNICA.test(url)) return null;
  const ahora = Date.now();
  for (const [h, op] of sinConfirmar) if (op.vence <= ahora) sinConfirmar.delete(h);

  const huella = `${url}|${resumir(typeof datos === 'string' ? datos : (JSON.stringify(datos) ?? ''))}`;
  const clave = sinConfirmar.get(huella)?.clave ?? generarClaveOperacion();
  sinConfirmar.set(huella, { clave, vence: ahora + VIGENCIA_MS });
  return { huella, clave };
}

/** El servidor respondió: la próxima alta igual es una operación nueva. */
export function olvidarOperacion(huella: string | undefined): void {
  if (huella) sinConfirmar.delete(huella);
}

/** Con estas respuestas no se sabe si se guardó (o se sigue guardando): hay que conservar la clave. */
export function quedoSinConfirmar(error: { response?: { status?: number; data?: { code?: string } } }): boolean {
  const { response } = error;
  if (!response) return true;
  return [502, 503, 504].includes(response.status ?? 0) || response.data?.code === 'OPERACION_EN_CURSO';
}
