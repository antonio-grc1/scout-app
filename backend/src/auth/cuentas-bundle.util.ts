import { cookiesSeguras } from '../common/http/origenes.js';
import { MAX_DURACION_SESION_S } from '../common/types/auth.types.js';

export const CUENTAS_BUNDLE_COOKIE_NAME = 'scout_cuentas_bundle';
export const MAX_CUENTAS_NAVEGADOR = 5;
export const CUENTAS_BUNDLE_MAX_AGE_MS = MAX_DURACION_SESION_S * 1000;

export interface CuentaEnBundle {
  sub: number;
  dni: string;
  tokenVersion: number;
  sesionDesde: number;
  sid?: string;
}

export interface CuentasBundlePayload {
  tipo: 'cuentas_bundle';
  cuentas: CuentaEnBundle[];
}

export function extraerCookiePorNombre(
  cookieHeader: string | undefined,
  nombre: string,
): string | null {
  if (!cookieHeader) return null;
  for (const parte of cookieHeader.split(';')) {
    const idx = parte.indexOf('=');
    if (idx === -1) continue;
    const key = parte.slice(0, idx).trim();
    if (key === nombre) {
      const valor = parte.slice(idx + 1).trim();
      if (!valor) return null;
      try {
        return decodeURIComponent(valor);
      } catch {
        return valor;
      }
    }
  }
  return null;
}

export function extraerBundleDeRequest(req?: {
  headers?: { cookie?: string };
}): string | null {
  return extraerCookiePorNombre(req?.headers?.cookie, CUENTAS_BUNDLE_COOKIE_NAME);
}

export function normalizarCuentasBundle(raw: unknown): CuentaEnBundle[] {
  if (!Array.isArray(raw)) return [];
  const ahoraS = Math.floor(Date.now() / 1000);
  const vistas = new Set<number>();
  const resultado: CuentaEnBundle[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Partial<CuentaEnBundle>;
    if (
      typeof c.sub !== 'number' ||
      !Number.isInteger(c.sub) ||
      c.sub <= 0 ||
      typeof c.dni !== 'string' ||
      c.dni.trim().length === 0 ||
      typeof c.tokenVersion !== 'number' ||
      !Number.isFinite(c.tokenVersion) ||
      typeof c.sesionDesde !== 'number' ||
      !Number.isFinite(c.sesionDesde)
    ) {
      continue;
    }
    if (ahoraS - c.sesionDesde > MAX_DURACION_SESION_S) continue;
    if (vistas.has(c.sub)) continue;
    vistas.add(c.sub);
    const sid =
      typeof c.sid === 'string' && c.sid.trim().length > 0 && c.sid.trim().length <= 64
        ? c.sid.trim()
        : undefined;
    resultado.push({
      sub: c.sub,
      dni: c.dni.trim(),
      tokenVersion: c.tokenVersion,
      sesionDesde: c.sesionDesde,
      ...(sid ? { sid } : {}),
    });
    if (resultado.length >= MAX_CUENTAS_NAVEGADOR) break;
  }

  return resultado;
}

export function upsertCuentaEnBundle(
  actuales: CuentaEnBundle[],
  nueva: CuentaEnBundle,
  permitirDesplazarMasVieja = false,
): { cuentas: CuentaEnBundle[]; excedeLimite: boolean } {
  const sinEsta = actuales.filter((c) => c.sub !== nueva.sub);
  if (sinEsta.length >= MAX_CUENTAS_NAVEGADOR) {
    if (!permitirDesplazarMasVieja) {
      return { cuentas: actuales, excedeLimite: true };
    }
    return {
      cuentas: [nueva, ...sinEsta.slice(0, MAX_CUENTAS_NAVEGADOR - 1)],
      excedeLimite: false,
    };
  }
  return {
    cuentas: [nueva, ...sinEsta],
    excedeLimite: false,
  };
}

export function quitarCuentaDeBundle(
  actuales: CuentaEnBundle[],
  sub: number,
): CuentaEnBundle[] {
  return actuales.filter((c) => c.sub !== sub);
}

export function opcionesCookieBundle() {
  return {
    httpOnly: true,
    secure: cookiesSeguras(),
    sameSite: 'lax' as const,
    path: '/api/auth',
    maxAge: CUENTAS_BUNDLE_MAX_AGE_MS,
  };
}
