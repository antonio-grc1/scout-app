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

  it('avisarCumpleanos calcula edad exacta para 29/02 en años no bisiestos y resumirComprobantes excluye propios', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-28T15:00:00.000Z'));
    try {
      const { RecordatoriosService } = await import('./recordatorios.service.js');
      const { AlcanceRol } = await import('@prisma/client');
      const avisosMock = { crearDelSistema: vi.fn().mockResolvedValue({}) };
      const prisma: any = {
        configuracionCalendario: {
          findUnique: vi.fn().mockResolvedValue({ alcanceCumpleanosEducadores: 'UNIDAD' }),
        },
        usuario: {
          findMany: vi
            .fn()
            .mockResolvedValueOnce([
              {
                id: 50,
                nombre: 'Bisiesto',
                apellido: 'Scout',
                fechaNacimiento: new Date('2000-02-29T00:00:00.000Z'),
                asignaciones: [{ unidadId: 3, unidad: { nombre: 'Tropa' } }],
              },
            ])
            .mockResolvedValueOnce([]),
        },
        asignacionMiembro: {
          findMany: vi.fn().mockResolvedValue([
            {
              usuarioId: 20,
              unidadId: 3,
              rol: {
                alcancePorDefecto: AlcanceRol.UNIDAD,
                permisos: [
                  { alcance: AlcanceRol.UNIDAD, permiso: { clave: 'padron.ver' } },
                  { alcance: AlcanceRol.UNIDAD, permiso: { clave: 'cobranzas.editar' } },
                ],
              },
            },
          ]),
        },
        $transaction: vi.fn(async (arg: any) => (Array.isArray(arg) ? Promise.all(arg) : arg(prisma))),
        recordatorioEnviado: {
          findMany: vi.fn().mockResolvedValue([]),
          upsert: vi.fn().mockResolvedValue({}),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
          createManyAndReturn: vi.fn().mockResolvedValue([{ id: 1 }]),
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        comprobanteTransferencia: {
          count: vi.fn().mockResolvedValue(0),
        },
      };
      const service = new RecordatoriosService(prisma, avisosMock as any);

      const res = await (service as any).avisarCumpleanos({ enviarPush: true, enviarEmail: false });
      expect(res.cumpleaneros).toBe(1);
      const resumenCall = avisosMock.crearDelSistema.mock.calls.find(
        (c) => Array.isArray(c[0]?.usuariosIds) && c[0].usuariosIds.includes(20),
      );
      expect(resumenCall?.[0]?.mensaje).toContain('cumple 26');

      await (service as any).resumirComprobantesPendientes({ enviarPush: true, enviarEmail: false });
      expect(prisma.comprobanteTransferencia.count).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            usuarioId: { not: 20 },
            enviadoPorUsuarioId: { not: 20 },
          }),
        }),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
