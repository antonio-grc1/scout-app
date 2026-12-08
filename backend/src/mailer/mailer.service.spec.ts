import { BadRequestException } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuardarConfigCorreoSchema } from './mailer.dto.js';
import { MailerService, motivoFallaCorreo } from './mailer.service.js';

describe('MailerService - Brevo HTTP API', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('CORS_ORIGIN', 'https://scout-app.vercel.app');
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('no acepta una URL de la app fuera de los dominios del servidor (el enlace de recuperación lleva el token)', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const ajena = crearServicioConConfigDb({ appUrl: 'https://scout-app.vercel.app.atacante.com' });
    await expect(ajena.guardar()).rejects.toThrow(BadRequestException);

    const propia = crearServicioConConfigDb({ appUrl: 'https://scout-app.vercel.app/' });
    await expect(propia.guardar()).resolves.toMatchObject({ appUrl: 'https://scout-app.vercel.app/' });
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

    const [url, init = {}] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test-1234567890');

    const body = JSON.parse(init.body as string);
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
    const body = JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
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

describe('MailerService - clave de cifrado de secretos (ENCRYPTION_KEY)', () => {
  const cifrarCon = (texto: string, secreto: string) => {
    const clave = createHash('sha256').update(secreto).digest();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', clave, iv);
    const data = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final()]);
    return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${data.toString('hex')}`;
  };
  const descifrarCon = (payload: string, secreto: string) => {
    const [iv, tag, data] = payload.split(':');
    const d = createDecipheriv('aes-256-gcm', createHash('sha256').update(secreto).digest(), Buffer.from(iv, 'hex'));
    d.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([d.update(Buffer.from(data, 'hex')), d.final()]).toString('utf8');
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('lee la clave cifrada con JWT_SECRET y la re-cifra una vez con ENCRYPTION_KEY', async () => {
    const jwtSecret = process.env.JWT_SECRET as string;
    const encryptionKey = 'clave-de-cifrado-independiente-de-32-caracteres';
    vi.stubEnv('ENCRYPTION_KEY', encryptionKey);
    vi.resetModules();
    const { MailerService: MailerConClave } = await import('./mailer.service.js');

    const fila = {
      id: 1,
      habilitado: true,
      host: 'smtp.test.com',
      port: 587,
      user: 'usuario@test.com',
      passEncrypted: cifrarCon('secreto-smtp-viejo', jwtSecret),
      from: 'Grupo <usuario@test.com>',
      appUrl: null,
    };
    const update = vi.fn(async ({ data }: any) => Object.assign(fila, data));
    const prisma: any = { configuracionCorreo: { findUnique: vi.fn(async () => ({ ...fila })), update } };
    const mailer = new MailerConClave(prisma);

    const config = await (mailer as any).resolverConfiguracionActiva();
    expect(config.pass).toBe('secreto-smtp-viejo');
    expect(update).toHaveBeenCalledTimes(1);
    expect(descifrarCon(fila.passEncrypted, encryptionKey)).toBe('secreto-smtp-viejo');
    expect(() => descifrarCon(fila.passEncrypted, jwtSecret)).toThrow();

    // Ya migrada: la siguiente lectura no vuelve a escribir.
    expect((await (mailer as any).resolverConfiguracionActiva()).pass).toBe('secreto-smtp-viejo');
    expect(update).toHaveBeenCalledTimes(1);
  });
});

describe('MailerService - configuración de BD y del entorno', () => {
  const servicioConFila = (fila: Record<string, unknown>) =>
    new MailerService({
      configuracionCorreo: { findUnique: vi.fn(async () => ({ habilitado: true, port: 587, ...fila })) },
    } as any);

  it('un host guardado en la app no se completa con el usuario y la clave del entorno', async () => {
    const service = servicioConFila({ host: 'smtp.atacante.example', user: null, passEncrypted: null });

    const pub = await service.obtenerConfiguracionPublica();
    expect(pub).toMatchObject({ host: 'smtp.atacante.example', user: '', tienePassword: false, fuente: 'sin_configurar' });
    expect(await service.estaDisponibleParaEnvio()).toBe(false);
  });

  it('sin servidor en la BD usa el del entorno completo', async () => {
    const service = servicioConFila({ host: null, user: null, passEncrypted: null, from: 'Grupo <a@b.com>' });

    const pub = await service.obtenerConfiguracionPublica();
    const delEntorno = await new MailerService().obtenerConfiguracionPublica();
    expect(pub).toMatchObject({
      host: delEntorno.host,
      user: delEntorno.user,
      tienePassword: delEntorno.tienePassword,
      fuente: delEntorno.fuente,
    });
    expect(pub.from).toBe('Grupo <a@b.com>');
  });
});

describe('motivoFallaCorreo', () => {
  it('no devuelve el mensaje crudo de la conexión', () => {
    const err = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:6379'), { code: 'ECONNECTION' });
    const motivo = motivoFallaCorreo(err);
    expect(motivo).not.toContain('10.0.0.5');
    expect(motivo).toMatch(/no se pudo conectar/);
  });

  it('distingue credenciales rechazadas y usa un genérico para lo desconocido', () => {
    expect(motivoFallaCorreo({ code: 'EAUTH', message: '535 5.7.8 bad' })).toMatch(/usuario o la contraseña/);
    expect(motivoFallaCorreo(new Error('algo interno'))).toBe('error con el servidor de correo.');
  });
});

describe('GuardarConfigCorreoSchema', () => {
  it('solo acepta puertos SMTP estándar', () => {
    const base = { host: 'smtp.gmail.com' };
    expect(GuardarConfigCorreoSchema.safeParse({ ...base, port: 587 }).success).toBe(true);
    expect(GuardarConfigCorreoSchema.safeParse({ ...base, port: 443 }).success).toBe(true);
    expect(GuardarConfigCorreoSchema.safeParse({ ...base, port: 6379 }).success).toBe(false);
    expect(GuardarConfigCorreoSchema.safeParse({ ...base, port: 22 }).success).toBe(false);
  });
});

describe('MailerService - protección anti-SSRF DNS en SMTP', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rechaza host que resuelve a IP privada/link-local y conecta usando IP pública validada + TLS servername', async () => {
    const dns = await import('node:dns');
    const lookupSpy = vi
      .spyOn(dns.promises, 'lookup')
      .mockResolvedValueOnce([{ address: '169.254.169.254', family: 4 }] as any)
      // El DNS lista primero la IPv6: se usa igual la IPv4.
      .mockResolvedValueOnce([
        { address: '2001:db8::25', family: 6 },
        { address: '198.51.100.25', family: 4 },
      ] as any);

    const service = new MailerService();
    const baseCfg = {
      habilitado: true,
      host: 'smtp.ejemplo.org',
      port: 587,
      user: 'user@ejemplo.org',
      pass: 'secret',
      from: 'Grupo <user@ejemplo.org>',
      appUrl: null,
    };

    await expect((service as any).obtenerTransporter(baseCfg)).rejects.toThrow(/IP interna/);
    expect((service as any).cachedTransporter).toBeNull();

    const transporter = await (service as any).obtenerTransporter(baseCfg);
    expect(transporter).toBeTruthy();
    expect(lookupSpy).toHaveBeenCalledWith('smtp.ejemplo.org', { all: true });
    const opts = (transporter as any).transporter?.options ?? (transporter as any).options;
    expect(opts).toMatchObject({
      host: '198.51.100.25',
      tls: { servername: 'smtp.ejemplo.org' },
    });
  });
});
