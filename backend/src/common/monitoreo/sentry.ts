import {
  ArgumentsHost,
  Catch,
  HttpException,
  type HttpServer,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import * as Sentry from '@sentry/node';
import { env } from '../../config/env.js';

let activo = false;

/**
 * Activa el reporte de errores a Sentry solo si hay SENTRY_DSN. No se envían datos personales:
 * ni cuerpos de pedidos (pueden traer fichas médicas), ni cookies, ni headers, ni IP.
 */
export function iniciarSentry(): void {
  if (!env.SENTRY_DSN || activo) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: process.env.NODE_ENV ?? 'development',
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    tracesSampleRate: 0,
    beforeSend(event) {
      if (event.request) {
        delete event.request.data;
        delete event.request.cookies;
        delete event.request.headers;
        delete event.request.query_string;
      }
      delete event.user;
      return event;
    },
  });
  activo = true;
}

/** Reporta un error inesperado (no hace nada si Sentry no está configurado). */
export function reportarError(error: unknown): void {
  if (activo) Sentry.captureException(error);
}

/** Filtro global: reporta a Sentry los errores 5xx y deja que Nest arme la respuesta como siempre. */
@Catch()
export class SentryExceptionFilter extends BaseExceptionFilter {
  constructor(httpAdapter: HttpServer) {
    super(httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const esperado = exception instanceof HttpException && exception.getStatus() < 500;
    if (!esperado) reportarError(exception);
    super.catch(exception, host);
  }
}
