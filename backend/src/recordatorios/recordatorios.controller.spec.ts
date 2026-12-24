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

  it('canalesPorTipo: obtenerConfig completa claves faltantes y ejecutar envía por canal individual y solo advierte por activos', async () => {
    const { RecordatoriosService } = await import('./recordatorios.service.js');
    const crearDelSistema = vi.fn().mockResolvedValue({});
    const canalesDisponibles = vi.fn().mockResolvedValue({ push: true, email: false });
    const avisosMock = { crearDelSistema, canalesDisponibles };

    const configBase = {
      id: 1,
      cuotasActivo: true,
      cuotasDiasAntes: 3,
      cuotasVencidasActivo: false,
      cuotasVencidasDiasDespues: 3,
      legajosActivo: false,
      legajosCadaDias: 7,
      campamentosActivo: false,
      campamentosDiasAntes: 2,
      comprobantesActivo: false,
      actividadesActivo: true,
      cumpleanosActivo: false,
      asistenciaActivo: false,
      asistenciaFaltasSeguidas: 3,
      enviarPush: true,
      enviarEmail: false,
      canalesPorTipoJson: {
        cuotas: { enviarPush: true, enviarEmail: false },
        actividades: { enviarPush: false, enviarEmail: false },
        cumpleanos: { enviarPush: false, enviarEmail: true }, // inactivo: no debe disparar advertencia de mail
      },
      ultimaEjecucion: null,
      ultimoResultadoJson: {},
    };

    const prisma: any = {
      configuracionRecordatorios: {
        upsert: vi.fn().mockResolvedValue(configBase),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
      recordatorioEnviado: {
        findMany: vi.fn().mockResolvedValue([]),
        createManyAndReturn: vi.fn().mockResolvedValue([{ id: 1 }]),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          {
            usuarioId: 10,
            montoFinal: 1000,
            montoPagado: 0,
            concepto: { id: 99, nombre: 'Cuota Abril', fechaVencimiento: new Date('2026-12-25T00:00:00.000Z') },
          },
        ]),
      },
      actividadCalendario: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 7,
            titulo: 'Fogón',
            descripcion: null,
            fechaInicio: new Date('2026-12-25T18:00:00.000Z'),
            todoElDia: false,
            lugar: 'Sede',
            unidadId: null,
            destinatarioTipo: 'TODOS',
          },
        ]),
      },
      usuario: {
        findMany: vi.fn().mockResolvedValue([{ id: 10 }]),
      },
    };

    const service = new RecordatoriosService(prisma, avisosMock as any);

    const cfg = await service.obtenerConfig();
    expect(cfg.canalesPorTipo.cuotas).toEqual({ enviarPush: true, enviarEmail: false });
    expect(cfg.canalesPorTipo.actividades).toEqual({ enviarPush: false, enviarEmail: false });
    expect(cfg.canalesPorTipo.cumpleanos).toEqual({ enviarPush: false, enviarEmail: true });
    // Clave ausente cae al fallback global (enviarPush: true, enviarEmail: false)
    expect(cfg.canalesPorTipo.legajos).toEqual({ enviarPush: true, enviarEmail: false });

    const res = await service.ejecutar();
    expect(res.advertencias).toBeUndefined();
    expect(crearDelSistema).toHaveBeenCalledTimes(2);
    expect(crearDelSistema.mock.calls[0][0]).toMatchObject({ enviarPush: true, enviarEmail: false });
    expect(crearDelSistema.mock.calls[1][0]).toMatchObject({ enviarPush: false, enviarEmail: false });
  });
});
