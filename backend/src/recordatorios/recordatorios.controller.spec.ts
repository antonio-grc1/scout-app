import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('Endpoint del cron de recordatorios', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const cargar = async (secreto?: string) => {
    if (secreto) vi.stubEnv('CRON_SECRET', secreto);
    vi.resetModules();
    const { RecordatoriosController } = await import('./recordatorios.controller.js');
    const ejecutar = vi.fn().mockResolvedValue({ ejecutadoEn: 'x' });
    return { controller: new RecordatoriosController({ ejecutar } as any), ejecutar };
  };

  it('sin CRON_SECRET configurado queda apagado', async () => {
    const { controller, ejecutar } = await cargar();
    expect(() => controller.ejecutarDesdeCron('lo-que-sea')).toThrow(ServiceUnavailableException);
    expect(ejecutar).not.toHaveBeenCalled();
  });

  it('rechaza un secreto ausente o incorrecto y ejecuta con el correcto', async () => {
    const secreto = 'secreto-del-cron-de-al-menos-32-caracteres';
    const { controller, ejecutar } = await cargar(secreto);
    expect(() => controller.ejecutarDesdeCron(undefined)).toThrow(UnauthorizedException);
    expect(() => controller.ejecutarDesdeCron(`${secreto}x`)).toThrow(UnauthorizedException);
    await controller.ejecutarDesdeCron(secreto);
    expect(ejecutar).toHaveBeenCalledTimes(1);
  });

  it('el chequeo de salud responde sin tocar la base', async () => {
    const { controller, ejecutar } = await cargar();
    expect(controller.salud()).toEqual({ ok: true });
    expect(ejecutar).not.toHaveBeenCalled();
  });
});
