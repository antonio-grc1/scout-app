import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let api: any;
let traducirErrorAmigable: any;
let enviados: any[] = [];

const gasto = { monto: 1500, descripcion: 'Pintura', cuentaId: 1 };
const clave = (i: number) => enviados[i].headers.get('Idempotency-Key');

/** Servidor simulado: cada respuesta es un código, o 'corte' si no llega ninguna. */
function servidor(...respuestas: Array<number | 'corte' | 'en-curso'>) {
  enviados = [];
  api.defaults.adapter = async (config: any) => {
    enviados.push(config);
    const r = respuestas.shift() ?? 201;
    if (r === 'corte') {
      throw Object.assign(new Error('timeout of 30000ms exceeded'), { config, code: 'ECONNABORTED', isAxiosError: true });
    }
    const status = r === 'en-curso' ? 409 : r;
    const response = { data: r === 'en-curso' ? { code: 'OPERACION_EN_CURSO' } : { id: 1 }, status, statusText: '', headers: {}, config };
    if (status >= 400) throw Object.assign(new Error('x'), { config, response });
    return response;
  };
}
const fallo = (p: Promise<unknown>) => p.then(() => assert.fail('tenía que fallar'), (e) => e);

before(async () => {
  const datos = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      get length() {
        return datos.size;
      },
      key: (i: number) => [...datos.keys()][i] ?? null,
      getItem: (k: string) => datos.get(k) ?? null,
      setItem: (k: string, v: string) => void datos.set(k, String(v)),
      removeItem: (k: string) => void datos.delete(k),
      clear: () => datos.clear(),
    },
    configurable: true,
    writable: true,
  });
  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
  ({ api } = await vite.ssrLoadModule('/src/api/client.ts'));
  ({ traducirErrorAmigable } = await vite.ssrLoadModule('/src/lib/formatters.ts'));
});
after(async () => {
  await vite?.close();
});

describe('Altas de Tesorería sin duplicados', () => {
  it('reintentar lo mismo después de un corte manda la misma clave; una vez confirmado, una nueva', async () => {
    servidor('corte', 'en-curso', 504, 201, 201);
    for (let i = 0; i < 3; i++) await fallo(api.post('/tesoreria/gastos', gasto));
    await api.post('/tesoreria/gastos', gasto);
    await api.post('/tesoreria/gastos', gasto);
    assert.match(clave(0), /^[A-Za-z0-9-]{16,64}$/);
    assert.deepEqual([clave(1), clave(2), clave(3)], [clave(0), clave(0), clave(0)]);
    assert.notEqual(clave(4), clave(0));
  });

  it('si cambian los datos o el servidor rechaza el pedido, la clave es otra', async () => {
    servidor('corte', 400, 201);
    await fallo(api.post('/tesoreria/ingresos', gasto));
    await fallo(api.post('/tesoreria/ingresos', { ...gasto, monto: 2000 }));
    await api.post('/tesoreria/ingresos', { ...gasto, monto: 2000 });
    assert.equal(new Set([clave(0), clave(1), clave(2)]).size, 3);
  });

  it('solo las altas de la lista llevan clave', async () => {
    servidor();
    await api.post('/avisos', {});
    await api.patch('/tesoreria/gastos/3', gasto);
    await api.post('/tesoreria/gastos/3/anular');
    assert.deepEqual([clave(0), clave(1), clave(2)].filter(Boolean), []);
  });

  it('guardar espera 30 s, leer 7 s y se respeta la espera pedida', async () => {
    servidor();
    await api.post('/avisos', {});
    await api.get('/avisos');
    await api.post('/tesoreria/planes-mensuales', {}, { timeout: 60000 });
    assert.deepEqual(enviados.map((c) => c.timeout), [30000, 7000, 60000]);
  });

  it('el mensaje de un corte no afirma que falló ni culpa a la señal', async () => {
    servidor('corte', 'corte', 'corte');
    const unica = traducirErrorAmigable(await fallo(api.post('/tesoreria/transferencias', gasto)));
    const comun = traducirErrorAmigable(await fallo(api.patch('/tesoreria/gastos/3', gasto)));
    const ingreso = traducirErrorAmigable(await fallo(api.post('/auth/login', {})));
    assert.match(unica, /no se repite/);
    assert.match(comun, /puede que se haya guardado/);
    assert.match(ingreso, /Sin conexión/);
  });
});
