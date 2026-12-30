import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import { parsersConLimite } from './common/http/limites-body.js';
import { crearVerificadorOrigen, esPedidoCruzadoRechazado } from './common/http/origenes.js';
import { mantenerDespierto } from './common/monitoreo/mantener-despierto.js';
import { env } from './config/env.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Origen');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  // La API devuelve datos personales: que ningún navegador ni proxy los guarde en caché HTTP
  // (la app tiene su propio caché offline) y que no se interpreten como otro tipo de contenido.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(...parsersConLimite());
  app.setGlobalPrefix('api');
  app.useGlobalFilters(new PrismaExceptionFilter());
  const produccion =
    process.env.NODE_ENV === 'production' || /^https:\/\//i.test(env.APP_URL ?? '');
  const origenPermitido = crearVerificadorOrigen({
    corsOrigin: env.CORS_ORIGIN,
    appUrl: env.APP_URL,
    produccion,
  });
  app.enableCors({
    // Sin CORS_ORIGIN ya no se acepta cualquier origen: solo APP_URL (y en desarrollo, la red local).
    origin: (origen: string | undefined, cb: (err: Error | null, permitir?: boolean) => void) =>
      cb(null, !origen || origenPermitido(origen)),
    credentials: true,
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (esPedidoCruzadoRechazado(req, origenPermitido)) {
      logger.warn(`Pedido ${req.method} ${req.path} rechazado: origen no permitido ${req.headers.origin}`);
      res.status(403).json({ statusCode: 403, message: 'Origen no permitido' });
      return;
    }
    next();
  });
  app.enableShutdownHooks();
  await app.listen(env.PORT);
  mantenerDespierto();
}
await bootstrap();
