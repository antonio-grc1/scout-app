import { NestFactory } from '@nestjs/core';
import { json, urlencoded, type NextFunction, type Request, type Response } from 'express';
import { AppModule } from './app.module.js';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter.js';
import { mantenerDespierto } from './common/monitoreo/mantener-despierto.js';
import { iniciarSentry, SentryExceptionFilter } from './common/monitoreo/sentry.js';
import { env } from './config/env.js';

async function bootstrap() {
  iniciarSentry();
  const app = await NestFactory.create(AppModule);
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
  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));
  app.setGlobalPrefix('api');
  // Nest prueba los filtros globales del último al primero: el que atrapa todo va primero.
  app.useGlobalFilters(
    new SentryExceptionFilter(app.getHttpAdapter()),
    new PrismaExceptionFilter(),
  );
  const normalizarOrigen = (o: string) => o.trim().replace(/\/+$/, '');
  const origenesEnv =
    env.CORS_ORIGIN && env.CORS_ORIGIN !== '*'
      ? env.CORS_ORIGIN.split(',').map(normalizarOrigen).filter(Boolean)
      : [];
  const origenAppUrl = (() => {
    try {
      return new URL(env.APP_URL).origin;
    } catch {
      return null;
    }
  })();
  const corsOrigins =
    origenesEnv.length > 0
      ? origenesEnv
      : process.env.NODE_ENV === 'production'
        ? origenAppUrl && !origenAppUrl.includes('localhost')
          ? [origenAppUrl]
          : false
        : true;
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });
  app.enableShutdownHooks();
  await app.listen(env.PORT);
  mantenerDespierto();
}
await bootstrap();
