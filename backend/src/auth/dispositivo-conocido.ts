import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import type { CookieOptions } from 'express';
import { cookiesSeguras } from '../common/http/origenes.js';

/**
 * "Dispositivo conocido": cookie firmada que se guarda al iniciar sesión con éxito. Lleva una huella
 * (HMAC) de cada DNI que entró desde ese navegador, nunca el DNI ni datos de la cuenta.
 *
 * Sirve para que el límite de intentos por DNI (freno contra adivinar contraseñas desde muchas IP)
 * no deje afuera a la persona en su propio dispositivo: sin esta cookie, cualquiera que supiera un
 * DNI podía bloquearle el ingreso a esa persona mandando intentos fallidos cada pocos minutos.
 */
export const COOKIE_DISPOSITIVO = 'scout_dispositivo';
const MAX_HUELLAS = 5;
const LARGO_HUELLA = 32;

export const COOKIE_DISPOSITIVO_OPCIONES: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: cookiesSeguras(),
  path: '/api/auth',
  maxAge: 180 * 24 * 60 * 60 * 1000,
};

let secretoEfimero: string | null = null;

function secreto(): string {
  const configurado = process.env.JWT_SECRET?.trim();
  if (configurado && configurado.length >= 32) return configurado;
  // Pruebas aisladas sin .env: secreto por proceso (las cookies no sobreviven al reinicio).
  secretoEfimero ??= randomBytes(32).toString('hex');
  return secretoEfimero;
}

export function huellaDni(dni: string): string {
  return createHmac('sha256', secreto())
    .update(`dispositivo-conocido:${dni.trim()}`)
    .digest('hex')
    .slice(0, LARGO_HUELLA);
}

function huellasDeCookie(valor: string | null | undefined): string[] {
  if (!valor) return [];
  return valor
    .split('.')
    .filter((h) => h.length === LARGO_HUELLA && /^[a-f0-9]+$/.test(h))
    .slice(0, MAX_HUELLAS);
}

/** Lee una cookie del header `Cookie` sin depender de cookie-parser. */
export function leerCookie(req: { headers?: { cookie?: string } } | undefined, nombre: string): string | null {
  const header = req?.headers?.cookie;
  if (!header) return null;
  for (const parte of header.split(';')) {
    const idx = parte.indexOf('=');
    if (idx === -1) continue;
    if (parte.slice(0, idx).trim() !== nombre) continue;
    const valor = parte.slice(idx + 1).trim();
    try {
      return decodeURIComponent(valor);
    } catch {
      return valor;
    }
  }
  return null;
}

/** Indica si el navegador ya inició sesión antes con este DNI. */
export function esDispositivoConocido(valorCookie: string | null | undefined, dni: string): boolean {
  if (!dni) return false;
  const esperada = Buffer.from(huellaDni(dni));
  return huellasDeCookie(valorCookie).some((h) => {
    const b = Buffer.from(h);
    return b.length === esperada.length && timingSafeEqual(b, esperada);
  });
}

/** Valor nuevo de la cookie: la huella de este DNI primero, sin repetir y con tope. */
export function valorCookieConDni(valorCookie: string | null | undefined, dni: string): string {
  const nueva = huellaDni(dni);
  const previas = huellasDeCookie(valorCookie).filter((h) => h !== nueva);
  return [nueva, ...previas].slice(0, MAX_HUELLAS).join('.');
}
