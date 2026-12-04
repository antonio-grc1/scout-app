import { afterEach, describe, expect, it, vi } from 'vitest';
import * as webpush from 'web-push';
import { esEndpointPushPermitido, SuscripcionPushSchema } from './avisos.dto.js';
import { MAX_SUSCRIPCIONES_PUSH_POR_USUARIO, WebPushService } from './web-push.service.js';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}));

describe('WebPushService', () => {
  const prevPub = process.env.VAPID_PUBLIC_KEY;
  const prevPriv = process.env.VAPID_PRIVATE_KEY;
  const prevSubj = process.env.VAPID_SUBJECT;

  afterEach(() => {
    process.env.VAPID_PUBLIC_KEY = prevPub;
    process.env.VAPID_PRIVATE_KEY = prevPriv;
    process.env.VAPID_SUBJECT = prevSubj;
    vi.clearAllMocks();
  });

  it('informa deshabilitado si faltan claves VAPID y no intenta enviar', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;

    const prisma = {
      suscripcionPush: { findMany: vi.fn(), count: vi.fn() },
    };
    const service = new WebPushService(prisma as any);

    expect(service.obtenerEstadoPublico()).toEqual({ habilitado: false, publicKey: null });
    const res = await service.enviarAUsuarios([1, 2], {
      avisoId: 10,
      titulo: 'Prueba',
      mensaje: 'Hola',
      prioridad: 'NORMAL',
    });
    expect(res).toEqual({ enviados: 0, fallidos: 0, eliminadas: 0 });
    expect(prisma.suscripcionPush.findMany).not.toHaveBeenCalled();
  });

  it('envía notificaciones push con VAPID y limpia suscripciones vencidas (410/404)', async () => {
    process.env.VAPID_PUBLIC_KEY = 'BTestPublicKey';
    process.env.VAPID_PRIVATE_KEY = 'TestPrivateKey';
    process.env.VAPID_SUBJECT = 'mailto:test@scout.org';

    const prisma = {
      suscripcionPush: {
        findMany: vi.fn().mockResolvedValueOnce([
          { id: 101, endpoint: 'https://fcm.googleapis.com/fcm/send/ok', p256dh: 'p1', auth: 'a1' },
          { id: 102, endpoint: 'https://fcm.googleapis.com/fcm/send/gone', p256dh: 'p2', auth: 'a2' },
          { id: 103, endpoint: 'https://fcm.googleapis.com/fcm/send/notfound', p256dh: 'p3', auth: 'a3' },
        ]),
        deleteMany: vi.fn().mockResolvedValueOnce({ count: 2 }),
      },
    };

    const sendMock = vi.mocked(webpush.sendNotification);
    sendMock
      .mockResolvedValueOnce({} as any)
      .mockRejectedValueOnce({ statusCode: 410 })
      .mockRejectedValueOnce({ statusCode: 404 });

    const service = new WebPushService(prisma as any);
    expect(service.obtenerEstadoPublico()).toEqual({
      habilitado: true,
      publicKey: 'BTestPublicKey',
    });

    const res = await service.enviarAUsuarios([5, 6], {
      avisoId: 77,
      titulo: 'Campamento urgente',
      mensaje: 'Se suspende la salida por tormenta.',
      prioridad: 'URGENTE',
    });

    expect(webpush.setVapidDetails).toHaveBeenCalledWith(
      'mailto:test@scout.org',
      'BTestPublicKey',
      'TestPrivateKey',
    );
    expect(sendMock).toHaveBeenCalledTimes(3);
    expect(sendMock.mock.calls[0][2]).toEqual({ timeout: 10_000 });
    expect(prisma.suscripcionPush.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [102, 103] } },
    });
    expect(res).toEqual({ enviados: 1, fallidos: 2, eliminadas: 2 });
  });

  it('no envía a suscripciones guardadas con un host que no es de un servicio push, y las borra', async () => {
    process.env.VAPID_PUBLIC_KEY = 'BTestPublicKey';
    process.env.VAPID_PRIVATE_KEY = 'TestPrivateKey';

    const prisma = {
      suscripcionPush: {
        findMany: vi.fn().mockResolvedValueOnce([
          { id: 1, endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/x', p256dh: 'p', auth: 'a' },
          { id: 2, endpoint: 'http://169.254.169.254/latest/meta-data', p256dh: 'p', auth: 'a' },
        ]),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    vi.mocked(webpush.sendNotification).mockResolvedValueOnce({} as any);

    const service = new WebPushService(prisma as any);
    const res = await service.enviarAUsuarios([5], { avisoId: 1, titulo: 't', mensaje: 'm', prioridad: 'NORMAL' });

    expect(prisma.suscripcionPush.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [2] } } });
    expect(webpush.sendNotification).toHaveBeenCalledTimes(1);
    expect(vi.mocked(webpush.sendNotification).mock.calls[0][0].endpoint).toContain('mozilla.com');
    expect(res.enviados).toBe(1);
  });

  it('al pasar el tope de suscripciones por persona descarta las más viejas', async () => {
    const existentes = Array.from({ length: MAX_SUSCRIPCIONES_PUSH_POR_USUARIO }, (_, i) => ({
      id: 100 - i,
      endpoint: `https://fcm.googleapis.com/fcm/send/${i}`,
    }));
    const prisma = {
      suscripcionPush: {
        findMany: vi.fn().mockResolvedValueOnce(existentes),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        upsert: vi.fn().mockResolvedValue({ id: 200 }),
      },
    };
    const service = new WebPushService(prisma as any);

    await service.suscribir(7, {
      endpoint: 'https://fcm.googleapis.com/fcm/send/nuevo',
      keys: { p256dh: 'BNcRdreALRFX', auth: 'tBHItJI5' },
    });

    expect(prisma.suscripcionPush.deleteMany).toHaveBeenCalledWith({ where: { id: { in: [91] } } });
    expect(prisma.suscripcionPush.upsert).toHaveBeenCalled();
  });

  it('volver a suscribir un endpoint propio no descarta nada', async () => {
    const prisma = {
      suscripcionPush: {
        findMany: vi.fn().mockResolvedValueOnce([{ id: 1, endpoint: 'https://web.push.apple.com/abc' }]),
        deleteMany: vi.fn(),
        upsert: vi.fn().mockResolvedValue({ id: 1 }),
      },
    };
    const service = new WebPushService(prisma as any);
    await service.suscribir(7, { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'BNcRdreALRFX', auth: 'tBHItJI5' } });
    expect(prisma.suscripcionPush.deleteMany).not.toHaveBeenCalled();
  });
});

describe('esEndpointPushPermitido', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-by3p.notify.windows.com/w/?token=abc',
  ])('acepta %s', (url) => expect(esEndpointPushPermitido(url)).toBe(true));

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://fcm.googleapis.com:8443/fcm/send/abc',
    'https://127.0.0.1/abc',
    'https://evil-googleapis.com/abc',
    'https://googleapis.com.evil.example/abc',
    'https://user:pass@fcm.googleapis.com/abc',
    'no es una url',
  ])('rechaza %s', (url) => expect(esEndpointPushPermitido(url)).toBe(false));

  it('el esquema de suscripción rechaza hosts desconocidos', () => {
    const r = SuscripcionPushSchema.safeParse({
      endpoint: 'https://push.example/abc',
      keys: { p256dh: 'BNcRdreALRFX', auth: 'tBHItJI5' },
    });
    expect(r.success).toBe(false);
  });
});
