import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { COOKIE_DISPOSITIVO, esDispositivoConocido, leerCookie } from './dispositivo-conocido.js';

const MINUTO_MS = 60_000;
const QUINCE_MINUTOS_MS = 15 * MINUTO_MS;
const MAX_INTENTOS_POR_IP = 30; // por minuto
const MAX_INTENTOS_POR_IP_Y_DNI = 10; // por minuto
const MAX_INTENTOS_POR_DNI_MINUTO = 10; // por minuto, desde cualquier IP
const MAX_INTENTOS_POR_DNI_15_MIN = 30; // por 15 minutos, desde cualquier IP
const MAX_CLAVES_TRACKED = 10_000;
/** Un DNI real tiene 7 a 9 dígitos; el resto se descarta para que nadie infle la memoria. */
const LARGO_MAX_DNI = 20;
const LARGO_MAX_IP = 64;

/**
 * Protección contra fuerza bruta en los endpoints públicos de autenticación (login, recuperar
 * y restablecer contraseña). Ventana deslizante en memoria; cada endpoint cuenta por separado.
 *
 * La IP sale de `X-Forwarded-For`, que llega bien desde Vercel pero puede falsificarse llamando
 * directo al backend; por eso los límites por IP son solo un primer filtro. El freno real contra
 * adivinar la contraseña de una cuenta es el límite por DNI, que no depende de la IP. Ese límite
 * no se aplica desde un dispositivo donde la persona ya inició sesión (ver dispositivo-conocido.ts):
 * así un tercero no puede dejarla afuera mandando intentos fallidos con su DNI.
 */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  private readonly intentosPorClave = new Map<string, number[]>();
  private readonly intentosPorDni = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { body?: { dni?: unknown } }>();
    const ahora = Date.now();
    const ruta = this.claveRuta(context, req);
    const ip = this.extraerIp(req);
    const dni = typeof req.body?.dni === 'string' ? req.body.dni.trim().slice(0, LARGO_MAX_DNI) : '';

    if (this.superaLimite(this.intentosPorClave, `${ruta}|ip:${ip}`, MAX_INTENTOS_POR_IP, MINUTO_MS, ahora)) {
      throw new HttpException(
        'Demasiados intentos desde esta dirección. Intentá nuevamente en un minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!dni) return true;

    const limitePorIpYDni = this.superaLimite(
      this.intentosPorClave,
      `${ruta}|ip-dni:${ip}:${dni}`,
      MAX_INTENTOS_POR_IP_Y_DNI,
      MINUTO_MS,
      ahora,
    );
    const dispositivoConocido = esDispositivoConocido(leerCookie(req, COOKIE_DISPOSITIVO), dni);
    const limitePorDni =
      !dispositivoConocido &&
      (this.superaLimite(this.intentosPorDni, `${ruta}|dni-1m:${dni}`, MAX_INTENTOS_POR_DNI_MINUTO, MINUTO_MS, ahora) ||
        this.superaLimite(
          this.intentosPorDni,
          `${ruta}|dni-15m:${dni}`,
          MAX_INTENTOS_POR_DNI_15_MIN,
          QUINCE_MINUTOS_MS,
          ahora,
        ));

    if (limitePorIpYDni || limitePorDni) {
      throw new HttpException(
        'Demasiados intentos para este DNI. Esperá unos minutos antes de volver a intentar.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  /**
   * Identifica el endpoint por su handler y no por la URL: Express ignora mayúsculas y la barra
   * final, así que con la URL cruda `/api/auth/LOGIN` o `/api/auth/login/` contaban aparte.
   */
  private claveRuta(context: ExecutionContext, req: Request): string {
    const clase = typeof context.getClass === 'function' ? context.getClass()?.name : undefined;
    const handler = typeof context.getHandler === 'function' ? context.getHandler()?.name : undefined;
    if (clase && handler) return `${clase}.${handler}`;
    return String(req.path ?? req.url ?? '')
      .split('?')[0]
      .toLowerCase()
      .replace(/\/+$/, '');
  }

  private extraerIp(req: Request): string {
    const forwarded = req.headers?.['x-forwarded-for'];
    let ip: string | undefined;
    // La primera entrada es el cliente. No se cuenta desde el final ni se usa `trust proxy`: entre
    // Vercel y Render la cantidad de proxies no es fija, y tomar la IP de uno de ellos haría que
    // todo el grupo comparta el mismo límite.
    if (typeof forwarded === 'string' && forwarded.trim()) {
      ip = forwarded.split(',')[0].trim();
    } else if (Array.isArray(forwarded) && forwarded.length > 0) {
      ip = String(forwarded[0]).split(',')[0].trim();
    }
    return (ip || req.ip || req.socket?.remoteAddress || 'unknown').slice(0, LARGO_MAX_IP);
  }

  private superaLimite(
    mapa: Map<string, number[]>,
    clave: string,
    maxIntentos: number,
    ventanaMs: number,
    ahora: number,
  ): boolean {
    const corte = ahora - ventanaMs;
    const previos = (mapa.get(clave) ?? []).filter((ts) => ts > corte);
    if (previos.length >= maxIntentos) {
      mapa.set(clave, previos);
      return true;
    }

    previos.push(ahora);
    if (!mapa.has(clave) && mapa.size >= MAX_CLAVES_TRACKED) {
      this.liberarEspacio(mapa, ahora);
    }
    mapa.set(clave, previos);
    return false;
  }

  /**
   * Primero descarta lo vencido; si igual sigue lleno (muchas claves nuevas en 15 minutos),
   * descarta las claves con menor cantidad de intentos y más viejas para que el ruido no expulse
   * cubetas ya bloqueadas o activas.
   */
  private liberarEspacio(mapa: Map<string, number[]>, ahora: number): void {
    const corteLimpieza = ahora - QUINCE_MINUTOS_MS;
    for (const [k, timestamps] of mapa.entries()) {
      if (!timestamps.some((ts) => ts > corteLimpieza)) {
        mapa.delete(k);
      }
    }
    const objetivo = Math.floor(MAX_CLAVES_TRACKED * 0.9);
    if (mapa.size < MAX_CLAVES_TRACKED) return;
    const ordenadas = [...mapa.entries()].sort((a, b) => {
      if (a[1].length !== b[1].length) return a[1].length - b[1].length;
      const lastA = a[1][a[1].length - 1] ?? 0;
      const lastB = b[1][b[1].length - 1] ?? 0;
      return lastA - lastB;
    });
    for (const [k] of ordenadas) {
      if (mapa.size <= objetivo) break;
      mapa.delete(k);
    }
  }
}
