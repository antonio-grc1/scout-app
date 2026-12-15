import {
  BadRequestException,
  CallHandler,
  ConflictException,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  UseInterceptors,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { defer, firstValueFrom, from, type Observable } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthenticatedRequest } from '../types/auth.types.js';

export const CABECERA_IDEMPOTENCIA = 'idempotency-key';
/** Lo lee el navegador para saber que tiene que reintentar con la misma clave. */
export const CODIGO_OPERACION_EN_CURSO = 'OPERACION_EN_CURSO';

const FORMATO_CLAVE = /^[A-Za-z0-9-]{16,64}$/;
/** Pasado este tiempo, una operación sin terminar se da por cortada (p. ej. se reinició el servidor). */
const MS_OPERACION_CORTADA = 2 * 60_000;
const MS_GUARDADO = 24 * 60 * 60_000;

/**
 * Evita altas duplicadas cuando el navegador reintenta porque no le llegó la respuesta. El pedido
 * trae una clave: la primera vez se ejecuta y se guarda la respuesta; las siguientes, con la misma
 * clave, devuelven esa respuesta sin volver a ejecutar. Sin clave, el pedido sigue como siempre.
 */
@Injectable()
export class IdempotenciaInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotenciaInterceptor.name);

  constructor(private readonly prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const clave = req.headers[CABECERA_IDEMPOTENCIA];
    const usuarioId = req.user?.sub;
    if (clave === undefined || !usuarioId) return next.handle();
    if (typeof clave !== 'string' || !FORMATO_CLAVE.test(clave)) {
      throw new BadRequestException('Clave de operación inválida');
    }
    const ruta = `${req.method} ${(req.originalUrl ?? req.url).split('?')[0]}`.slice(0, 200);
    return defer(() => from(this.ejecutar(req, next, usuarioId, clave, ruta)));
  }

  private async ejecutar(
    req: AuthenticatedRequest,
    next: CallHandler,
    usuarioId: number,
    clave: string,
    ruta: string,
  ): Promise<unknown> {
    await this.prisma.operacionIdempotente.deleteMany({
      where: { createdAt: { lt: new Date(Date.now() - MS_GUARDADO) } },
    });
    // El índice único decide quién ejecuta: dos pedidos simultáneos con la misma clave no pasan los dos.
    const reserva = await this.prisma.operacionIdempotente.createMany({
      data: [{ usuarioId, clave, ruta }],
      skipDuplicates: true,
    });
    if (reserva.count === 0) {
      const previa = await this.prisma.operacionIdempotente.findUnique({
        where: { usuarioId_clave: { usuarioId, clave } },
      });
      if (previa && previa.ruta !== ruta) {
        throw new ConflictException('La clave de operación ya se usó para otra cosa');
      }
      if (previa?.completada) {
        req.operacionRepetida = true;
        return previa.respuestaJson;
      }
      if (!previa || !(await this.retomarCortada(previa.id, previa.createdAt))) {
        throw new ConflictException({
          statusCode: 409,
          code: CODIGO_OPERACION_EN_CURSO,
          message: 'Todavía estamos guardando lo que enviaste. Esperá unos segundos y volvé a confirmar.',
        });
      }
    }

    let resultado: unknown;
    try {
      resultado = await firstValueFrom(next.handle(), { defaultValue: undefined });
    } catch (error) {
      // No se guardó nada: se libera la clave para que el reintento se ejecute de verdad.
      await this.prisma.operacionIdempotente
        .deleteMany({ where: { usuarioId, clave } })
        .catch((e: unknown) => this.logger.error(`No se pudo liberar la clave de ${ruta}`, e as Error));
      throw error;
    }

    // La operación ya está hecha: si falla este registro no se le puede informar un error al usuario.
    await this.prisma.operacionIdempotente
      .update({
        where: { usuarioId_clave: { usuarioId, clave } },
        data: {
          completada: true,
          respuestaJson:
            resultado == null ? Prisma.JsonNull : (JSON.parse(JSON.stringify(resultado)) as Prisma.InputJsonValue),
        },
      })
      .catch((e: unknown) => this.logger.error(`No se pudo guardar la respuesta de ${ruta}`, e as Error));
    return resultado;
  }

  private async retomarCortada(id: number, createdAt: Date): Promise<boolean> {
    if (Date.now() - createdAt.getTime() < MS_OPERACION_CORTADA) return false;
    const tomada = await this.prisma.operacionIdempotente.updateMany({
      where: { id, completada: false, createdAt },
      data: { createdAt: new Date() },
    });
    return tomada.count === 1;
  }
}

/** Marca un alta que no se puede duplicar. La lista del navegador está en `frontend/src/api/operacionUnica.ts`. */
export const Idempotente = () => UseInterceptors(IdempotenciaInterceptor);
