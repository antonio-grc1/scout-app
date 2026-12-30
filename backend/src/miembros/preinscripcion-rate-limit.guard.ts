import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

const VENTANA_MS = 15 * 60 * 1000;
const MAX_SOLICITUDES_POR_IP = 5;
const MAX_CLAVES = 5_000;

@Injectable()
export class PreinscripcionRateLimitGuard implements CanActivate {
  private readonly intentosPorIp = new Map<string, number[]>();

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const ahora = Date.now();
    const xff = req.headers['x-forwarded-for'];
    const rawIp = Array.isArray(xff)
      ? xff[0]
      : typeof xff === 'string'
        ? xff.split(',')[0]
        : (req.ip ?? req.socket?.remoteAddress ?? 'unknown');
    const ip = String(rawIp ?? 'unknown').trim().slice(0, 64) || 'unknown';

    if (this.intentosPorIp.size > MAX_CLAVES) {
      for (const [k, ts] of this.intentosPorIp) {
        const vigentes = ts.filter((t) => ahora - t < VENTANA_MS);
        if (vigentes.length === 0) this.intentosPorIp.delete(k);
        else this.intentosPorIp.set(k, vigentes);
      }
      if (this.intentosPorIp.size > MAX_CLAVES) {
        const sobrantes = this.intentosPorIp.size - MAX_CLAVES + 1;
        let borradas = 0;
        for (const k of this.intentosPorIp.keys()) {
          this.intentosPorIp.delete(k);
          borradas++;
          if (borradas >= sobrantes) break;
        }
      }
    }

    const previos = (this.intentosPorIp.get(ip) ?? []).filter((ts) => ahora - ts < VENTANA_MS);
    if (previos.length >= MAX_SOLICITUDES_POR_IP) {
      throw new HttpException(
        'Recibimos varias solicitudes seguidas desde esta dirección. Esperá unos minutos e intentá de nuevo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    previos.push(ahora);
    this.intentosPorIp.set(ip, previos);
    return true;
  }
}
