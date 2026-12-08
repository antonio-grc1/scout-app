import { Prisma } from '@prisma/client';
import { lastValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AUDITAR_KEY, AuditoriaInterceptor, resumirParaAuditoria } from './auditoria.interceptor.js';

const crear = (opciones?: { entidad: string; accion: string }) => {
  const create = vi.fn().mockResolvedValue({});
  const reflector: any = { get: vi.fn((key: string) => (key === AUDITAR_KEY ? opciones : undefined)) };
  const interceptor = new AuditoriaInterceptor(reflector, { registroAuditoria: { create } } as any);
  return { interceptor, create };
};

const ctx = (req: Record<string, unknown>): any => ({
  getHandler: () => () => undefined,
  switchToHttp: () => ({ getRequest: () => req }),
});

describe('Historial de cambios (AuditoriaInterceptor)', () => {
  it('registra quién hizo qué, sobre qué id y con qué datos cuando la operación sale bien', async () => {
    const { interceptor, create } = crear({ entidad: 'Pago', accion: 'ELIMINAR' });
    const req = { method: 'DELETE', originalUrl: '/api/tesoreria/pagos/79', params: { id: '79' }, body: {}, user: { sub: 1 } };
    await lastValueFrom(interceptor.intercept(ctx(req), { handle: () => of({ mensaje: 'Pago revertido' }) }));

    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        usuarioId: 1,
        accion: 'ELIMINAR',
        entidad: 'Pago',
        entidadId: 79,
        ruta: 'DELETE /api/tesoreria/pagos/79',
        detalleJson: expect.objectContaining({ resultado: { mensaje: 'Pago revertido' } }),
      }),
    });
  });

  it('toma el id de la respuesta cuando se crea algo nuevo', async () => {
    const { interceptor, create } = crear({ entidad: 'Pago', accion: 'CREAR' });
    const req = { method: 'POST', originalUrl: '/api/tesoreria/pagos', params: {}, body: { montoTotal: 15000 }, user: { sub: 1 } };
    await lastValueFrom(
      interceptor.intercept(ctx(req), {
        handle: () => of({ id: 80, montoTotal: new Prisma.Decimal('15000'), imputaciones: [{ x: 1 }] }),
      }),
    );
    const data = create.mock.calls[0][0].data;
    expect(data.entidadId).toBe(80);
    expect(data.detalleJson.datos).toEqual({ montoTotal: 15000 });
    expect(data.detalleJson.resultado).toEqual({ id: 80, montoTotal: '15000' });
  });

  it('al editar guarda el valor anterior de los campos que se cambiaron', async () => {
    const create = vi.fn().mockResolvedValue({});
    const findUnique = vi.fn().mockResolvedValue({
      id: 5,
      metodoPago: 'EFECTIVO',
      observaciones: 'viejo',
      montoTotal: new Prisma.Decimal('1000'),
    });
    const reflector: any = { get: vi.fn(() => ({ entidad: 'Pago', accion: 'EDITAR' })) };
    const interceptor = new AuditoriaInterceptor(reflector, { registroAuditoria: { create }, pago: { findUnique } } as any);
    const req = {
      method: 'PATCH',
      originalUrl: '/api/tesoreria/pagos/5',
      params: { id: '5' },
      body: { metodoPago: 'TRANSFERENCIA', observaciones: 'nuevo' },
      user: { sub: 1 },
    };
    await lastValueFrom(interceptor.intercept(ctx(req), { handle: () => of({ id: 5 }) }));

    expect(findUnique).toHaveBeenCalledWith({ where: { id: 5 } });
    expect(create.mock.calls[0][0].data.detalleJson.antes).toEqual({ metodoPago: 'EFECTIVO', observaciones: 'viejo' });

    const createMeta = vi.fn().mockResolvedValue({});
    const reflectorMeta: any = { get: vi.fn(() => ({ entidad: 'MetaPlanPersonal', accion: 'EDITAR' })) };
    const interceptorMeta = new AuditoriaInterceptor(reflectorMeta, {
      registroAuditoria: { create: createMeta },
      metaPlanPersonal: { findUnique: vi.fn().mockResolvedValue({ id: 12, titulo: 'Prev' }) },
    } as any);
    await lastValueFrom(
      interceptorMeta.intercept(
        ctx({ method: 'PATCH', url: '/metas/12', params: { metaId: '12' }, body: { titulo: 'Nueva' } }),
        { handle: () => of({ pagoId: 99 }) },
      ),
    );
    expect(createMeta.mock.calls[0][0].data.entidadId).toBe(12);
  });

  it('si no puede leer el estado previo, igual completa la edición y la registra', async () => {
    const create = vi.fn().mockResolvedValue({});
    const findUnique = vi.fn().mockRejectedValue(new Error('BD caída'));
    const reflector: any = { get: vi.fn(() => ({ entidad: 'Gasto', accion: 'EDITAR' })) };
    const interceptor = new AuditoriaInterceptor(reflector, { registroAuditoria: { create }, gasto: { findUnique } } as any);
    const req = { method: 'PATCH', url: '/x', params: { id: '3' }, body: { monto: 10 } };
    const res = await lastValueFrom(interceptor.intercept(ctx(req), { handle: () => of({ id: 3 }) }));

    expect(res).toEqual({ id: 3 });
    expect(create.mock.calls[0][0].data.detalleJson).not.toHaveProperty('antes');
  });

  it('no registra nada si la operación falla ni en endpoints sin @Auditar', async () => {
    const fallida = crear({ entidad: 'Pago', accion: 'CREAR' });
    await expect(
      lastValueFrom(
        fallida.interceptor.intercept(ctx({ params: {}, body: {} }), { handle: () => throwError(() => new Error('x')) }),
      ),
    ).rejects.toThrow('x');
    expect(fallida.create).not.toHaveBeenCalled();

    const sinMarca = crear(undefined);
    await lastValueFrom(sinMarca.interceptor.intercept(ctx({ params: {}, body: {} }), { handle: () => of({ id: 1 }) }));
    expect(sinMarca.create).not.toHaveBeenCalled();
  });

  it('un fallo al guardar el historial no rompe la operación del usuario', async () => {
    const { interceptor, create } = crear({ entidad: 'Gasto', accion: 'CREAR' });
    create.mockRejectedValue(new Error('BD caída'));
    const res = await lastValueFrom(
      interceptor.intercept(ctx({ method: 'POST', url: '/x', params: {}, body: {} }), { handle: () => of({ id: 5 }) }),
    );
    expect(res).toEqual({ id: 5 });
  });

  it('no guarda contraseñas, tokens ni PDFs y acota textos y listas largas', () => {
    const extraKeys: Record<string, number> = {};
    for (let i = 0; i < 60; i++) extraKeys[`k${i}`] = i;

    const resumen: any = resumirParaAuditoria({
      claveNueva: 'secreta',
      passEncrypted: 'x',
      apiKey: 'xkeysib-secret',
      datosFijosJson: { alergia: 'polen' },
      token: 'abc',
      pdfBase64: 'JVBER',
      descripcion: 'a'.repeat(400),
      imputaciones: Array.from({ length: 60 }, (_, i) => ({ cargoId: i })),
      nested: extraKeys,
    });
    expect(resumen).not.toHaveProperty('claveNueva');
    expect(resumen).not.toHaveProperty('passEncrypted');
    expect(resumen).not.toHaveProperty('apiKey');
    expect(resumen).not.toHaveProperty('datosFijosJson');
    expect(resumen).not.toHaveProperty('token');
    expect(resumen).not.toHaveProperty('pdfBase64');
    expect(resumen.descripcion).toHaveLength(301);
    expect(resumen.imputaciones).toHaveLength(51);
    expect(resumen.nested.__truncado).toBe('+10 claves');
  });
});
