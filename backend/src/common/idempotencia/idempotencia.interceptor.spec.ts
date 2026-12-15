import { lastValueFrom, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { IdempotenciaInterceptor } from './idempotencia.interceptor.js';

type Fila = { id: number; usuarioId: number; clave: string; ruta: string; completada: boolean; respuestaJson?: unknown; createdAt: Date };

/** Tabla en memoria con el mismo índice único (usuario, clave) que la base. */
function tabla() {
  const filas: Fila[] = [];
  const buscar = (w: any) => filas.find((f) => f.usuarioId === w.usuarioId_clave.usuarioId && f.clave === w.usuarioId_clave.clave);
  return {
    filas,
    deleteMany: vi.fn(async ({ where }: any) => {
      const sobran = filas.filter((f) =>
        where.createdAt ? f.createdAt < where.createdAt.lt : f.usuarioId === where.usuarioId && f.clave === where.clave,
      );
      for (const f of sobran) filas.splice(filas.indexOf(f), 1);
      return { count: sobran.length };
    }),
    createMany: vi.fn(async ({ data: [d] }: any) => {
      if (filas.some((f) => f.usuarioId === d.usuarioId && f.clave === d.clave)) return { count: 0 };
      filas.push({ id: filas.length + 1, completada: false, createdAt: new Date(), ...d });
      return { count: 1 };
    }),
    findUnique: vi.fn(async ({ where }: any) => buscar(where) ?? null),
    update: vi.fn(async ({ where, data }: any) => Object.assign(buscar(where)!, data)),
    updateMany: vi.fn(async ({ where, data }: any) => {
      const f = filas.find((x) => x.id === where.id && !x.completada && x.createdAt === where.createdAt);
      if (f) Object.assign(f, data);
      return { count: f ? 1 : 0 };
    }),
  };
}

const CLAVE = 'a1b2c3d4-0000-4000-8000-000000000001';
function preparar() {
  const t = tabla();
  const interceptor = new IdempotenciaInterceptor({ operacionIdempotente: t } as any);
  const pedir = (handler: () => any, { clave = CLAVE, sub = 1, url = '/api/tesoreria/gastos' } = {}) => {
    const req: any = { method: 'POST', originalUrl: url, headers: clave ? { 'idempotency-key': clave } : {}, user: { sub } };
    const ctx: any = { switchToHttp: () => ({ getRequest: () => req }) };
    return { req, resultado: async () => lastValueFrom(interceptor.intercept(ctx, { handle: handler })) };
  };
  return { t, pedir };
}

describe('IdempotenciaInterceptor', () => {
  it('el reintento con la misma clave devuelve la respuesta guardada sin volver a ejecutar', async () => {
    const { pedir } = preparar();
    const handler = vi.fn(() => of({ id: 7, monto: 1500 }));
    await pedir(handler).resultado();
    const segundo = pedir(handler);
    expect(await segundo.resultado()).toEqual({ id: 7, monto: 1500 });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(segundo.req.operacionRepetida).toBe(true);
  });

  it('sin clave, con otra clave o de otro usuario se ejecuta siempre', async () => {
    const { pedir } = preparar();
    const handler = vi.fn(() => of({ id: 1 }));
    await pedir(handler, { clave: '' }).resultado();
    await pedir(handler, { clave: '' }).resultado();
    await pedir(handler).resultado();
    await pedir(handler, { clave: 'otra-clave-0000000000' }).resultado();
    await pedir(handler, { sub: 2 }).resultado();
    expect(handler).toHaveBeenCalledTimes(5);
  });

  it('si la operación falla se libera la clave y el reintento se ejecuta', async () => {
    const { pedir } = preparar();
    await expect(pedir(() => throwError(() => new Error('saldo insuficiente'))).resultado()).rejects.toThrow('saldo insuficiente');
    expect(await pedir(() => of({ id: 2 })).resultado()).toEqual({ id: 2 });
  });

  it('mientras la primera sigue en curso el reintento recibe 409; si quedó cortada, se retoma', async () => {
    const { t, pedir } = preparar();
    t.filas.push({ id: 1, usuarioId: 1, clave: CLAVE, ruta: 'POST /api/tesoreria/gastos', completada: false, createdAt: new Date() });
    const handler = vi.fn(() => of({ id: 3 }));
    await expect(pedir(handler).resultado()).rejects.toMatchObject({ response: { code: 'OPERACION_EN_CURSO' } });
    expect(handler).not.toHaveBeenCalled();
    t.filas[0].createdAt = new Date(Date.now() - 3 * 60_000);
    expect(await pedir(handler).resultado()).toEqual({ id: 3 });
  });

  it('rechaza claves mal formadas y la misma clave en otra ruta', async () => {
    const { pedir } = preparar();
    await expect(pedir(() => of(1), { clave: 'corta' }).resultado()).rejects.toThrow('inválida');
    await pedir(() => of(1)).resultado();
    await expect(pedir(() => of(1), { url: '/api/tesoreria/ingresos' }).resultado()).rejects.toThrow('otra cosa');
  });
});
