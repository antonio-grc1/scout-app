import { BadRequestException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MailerService } from './mailer.service.js';

describe('MailerService - Brevo HTTP API', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function crearServicioConConfigDb(config: {
    habilitado?: boolean;
    host?: string | null;
    port?: number;
    user?: string | null;
    pass?: string;
    from?: string | null;
    appUrl?: string | null;
  }) {
    let guardado: any = null;
    const prismaMock: any = {
      configuracionCorreo: {
        findUnique: vi.fn(async () => guardado),
        upsert: vi.fn(async ({ create }: any) => {
          guardado = { ...create };
          return guardado;
        }),
      },
    };
    const service = new MailerService(prismaMock);
    return {
      service,
      guardar: () =>
        service.guardarConfiguracion({
          habilitado: config.habilitado ?? true,
          host: config.host ?? 'api.brevo.com',
          port: config.port ?? 443,
          user: config.user ?? null,
          pass: config.pass ?? 'xkeysib-test-1234567890',
          from:
            'from' in config
              ? config.from
              : '"Grupo Scout Juan XXIII" <notificaciones@ejemplo.com>',
          appUrl: config.appUrl ?? 'https://scout-app.vercel.app',
        }),
    };
  }

  it('envía correo de prueba vía Brevo API HTTPS sin requerir usuario SMTP', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ messageId: '<ok@brevo>' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const { service, guardar } = crearServicioConConfigDb({});
    await guardar();

    expect(await service.estaDisponibleParaEnvio()).toBe(true);

    const res = await service.enviarCorreoPrueba('destino@ejemplo.com');
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-1234567890');

    const body = JSON.parse(String(init?.body));
    expect(body.sender).toEqual({
      name: 'Grupo Scout Juan XXIII',
      email: 'notificaciones@ejemplo.com',
    });
    expect(body.to).toEqual([{ email: 'destino@ejemplo.com' }]);
    expect(body.htmlContent).toContain('https://scout-app.vercel.app');
  });

  it('adjunta PDF en base64 al enviar recibo vía Brevo API', async () => {
    fetchMock.mockResolvedValue(new Response('{}', { status: 201 }));

    const { service, guardar } = crearServicioConConfigDb({});
    await guardar();

    const pdf = Buffer.from('%PDF-1.4 contenido');
    const ok = await service.enviarReciboPago({
      destinatario: 'familia@ejemplo.com',
      nombre: 'Ana',
      numero: '0001-000001',
      monto: '$15.000',
      conceptos: 'Cuota Marzo',
      nombreArchivo: 'recibo-0001.pdf',
      pdf,
    });

    expect(ok).toBe(true);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.attachment).toEqual([
      { name: 'recibo-0001.pdf', content: pdf.toString('base64') },
    ]);
  });

  it('informa el detalle del error si Brevo API rechaza el envío', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ code: 'unauthorized', message: 'Key not found' }), {
        status: 401,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const { service, guardar } = crearServicioConConfigDb({});
    await guardar();

    await expect(service.enviarCorreoPrueba('destino@ejemplo.com')).rejects.toThrow(
      /unauthorized: Key not found/,
    );
  });

  it('exige remitente con email válido en modo Brevo API', async () => {
    const { service, guardar } = crearServicioConConfigDb({
      from: 'remitente-sin-email',
      user: null,
    });
    await guardar();

    await expect(service.enviarCorreoPrueba('destino@ejemplo.com')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
