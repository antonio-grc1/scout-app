import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

const captureException = vi.fn();
const init = vi.fn();
vi.mock('@sentry/node', () => ({ init, captureException }));

describe('Monitoreo con Sentry', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    captureException.mockReset();
    init.mockReset();
  });

  const cargar = async (dsn?: string) => {
    if (dsn) vi.stubEnv('SENTRY_DSN', dsn);
    vi.resetModules();
    return import('./sentry.js');
  };

  const host: any = {
    getArgByIndex: () => ({}),
    getArgs: () => [],
    getType: () => 'http',
    switchToHttp: () => ({ getResponse: () => ({}), getRequest: () => ({}) }),
  };

  it('sin SENTRY_DSN no inicia ni reporta nada', async () => {
    const m = await cargar();
    m.iniciarSentry();
    m.reportarError(new Error('x'));
    expect(init).not.toHaveBeenCalled();
    expect(captureException).not.toHaveBeenCalled();
  });

  it('reporta los 5xx y errores inesperados, pero no los 4xx', async () => {
    const m = await cargar('https://clave@o1.ingest.sentry.io/1');
    m.iniciarSentry();
    const filtro = new m.SentryExceptionFilter({ isHeadersSent: () => true, reply: vi.fn(), end: vi.fn() } as any);
    const catchBase = vi.spyOn(Object.getPrototypeOf(m.SentryExceptionFilter.prototype), 'catch').mockImplementation(() => undefined);

    filtro.catch(new BadRequestException('dato inválido'), host);
    expect(captureException).not.toHaveBeenCalled();

    filtro.catch(new InternalServerErrorException(), host);
    filtro.catch(new TypeError('bug'), host);
    expect(captureException).toHaveBeenCalledTimes(2);
    expect(catchBase).toHaveBeenCalledTimes(3);
    catchBase.mockRestore();
  });

  it('no envía cuerpos, cookies, headers ni usuario', async () => {
    const m = await cargar('https://clave@o1.ingest.sentry.io/1');
    m.iniciarSentry();
    const { beforeSend, dataCollection } = init.mock.calls[0][0];
    expect(dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    });
    const evento = beforeSend({
      request: { url: '/api/x', data: { alergias: 'maní' }, cookies: { a: '1' }, headers: { cookie: 'a=1' }, query_string: 'dni=1' },
      user: { id: 3 },
    });
    expect(evento).toEqual({ request: { url: '/api/x' } });
  });
});
