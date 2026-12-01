import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

const MINUTO_MS = 60_000;
const QUINCE_MINUTOS_MS = 15 * MINUTO_MS;
const MAX_INTENTOS_POR_IP = 30; // por minuto
const MAX_INTENTOS_POR_IP_Y_DNI = 10; // por minuto
const MAX_INTENTOS_POR_DNI_MINUTO = 10; // por minuto, desde cualquier IP
const MAX_INTENTOS_POR_DNI_15_MIN = 30; // por 15 minutos, desde cualquier IP
const MAX_CLAVES_TRACKED = 10_000;

/**
 * Protección contra fuerza bruta en los endpoints públicos de autenticación (login, recuperar
 * y restablecer contraseña). Ventana deslizante en memoria; cada endpoint cuenta por separado.
 *
 * La IP sale de `X-Forwarded-For`, que llega bien desde Vercel pero puede falsificarse llamando
 * directo al backend; por eso los límites por IP son solo un primer filtro. El freno real contra
 * adivinar la contraseña de una cuenta es el límite por DNI, que no depende de la IP.
 */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  private readonly intentosPorClave = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { body?: { dni?: unknown } }>();
    const ahora = Date.now();
    const ruta = req.path ?? req.url ?? '';
    const ip = this.extraerIp(req);
    const dni = typeof req.body?.dni === 'string' ? req.body.dni.trim() : '';

    if (this.superaLimite(`${ruta}|ip:${ip}`, MAX_INTENTOS_POR_IP, MINUTO_MS, ahora)) {
      throw new HttpException(
        'Demasiados intentos desde esta dirección. Intentá nuevamente en un minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (!dni) return true;

    if (
      this.superaLimite(`${ruta}|ip-dni:${ip}:${dni}`, MAX_INTENTOS_POR_IP_Y_DNI, MINUTO_MS, ahora) ||
      this.superaLimite(`${ruta}|dni-1m:${dni}`, MAX_INTENTOS_POR_DNI_MINUTO, MINUTO_MS, ahora) ||
      this.superaLimite(`${ruta}|dni-15m:${dni}`, MAX_INTENTOS_POR_DNI_15_MIN, QUINCE_MINUTOS_MS, ahora)
    ) {
      throw new HttpException(
        'Demasiados intentos para este DNI. Esperá unos minutos antes de volver a intentar.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private extraerIp(req: Request): string {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    if (Array.isArray(forwarded) && forwarded.length > 0) {
      return String(forwarded[0]).trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  private superaLimite(clave: string, maxIntentos: number, ventanaMs: number, ahora: number): boolean {
    const corte = ahora - ventanaMs;
    const previos = (this.intentosPorClave.get(clave) ?? []).filter((ts) => ts > corte);
    if (previos.length >= maxIntentos) {
      this.intentosPorClave.set(clave, previos);
      return true;
    }

    previos.push(ahora);
    if (this.intentosPorClave.size >= MAX_CLAVES_TRACKED) {
      const corteLimpieza = ahora - QUINCE_MINUTOS_MS;
      for (const [k, timestamps] of this.intentosPorClave.entries()) {
        if (!timestamps.some((ts) => ts > corteLimpieza)) {
          this.intentosPorClave.delete(k);
        }
      }
    }
    this.intentosPorClave.set(clave, previos);
    return false;
  }
}
