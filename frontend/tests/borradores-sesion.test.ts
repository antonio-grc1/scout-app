import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let api: any;
let auth: any;
let sync: any;
let adapterOriginal: any;

const DIA_MS = 24 * 60 * 60 * 1000;
const entrar = (id: number) =>
  auth.getState().setSesion({
    usuario: { id, dni: String(id), nombre: 'Ana', apellido: 'Scout' },
    requiereCambioClave: false,
    asignaciones: [],
  });
const guardar = (ownerUserId: number, usuarioId: number) =>
  sync.guardarBorradorLegajoLocal({
    ownerUserId,
    usuarioId,
    plantillaId: 5,
    cicloAnio: 2026,
    respuestas: { alergias_detalle: 'Polen' },
  });
const cantidad = async (id: number) => (await sync.listarBorradoresLegajoLocales(id)).length;
/** Los borrados al cerrar o cambiar de sesión corren en segundo plano. */
const esperar = () => new Promise((r) => setTimeout(r, 20));

/** Servidor simulado: `conEntrega` son los miembros que ya tienen el legajo cargado. */
function servidor(opciones: { conEntrega?: number[]; vencida?: boolean } = {}): number[] {
  const enviados: number[] = [];
  api.defaults.adapter = async (config: any) => {
    const responder = (data: unknown, status = 200) => ({ data, status, statusText: '', headers: {}, config });
    if (opciones.vencida) {
      throw Object.assign(new Error('401'), { config, response: responder({ message: 'vencido' }, 401) });
    }
    const precarga = /\/legajos\/miembro\/(\d+)\//.exec(config.url);
    if (precarga) {
      const tiene = opciones.conEntrega?.includes(Number(precarga[1]));
      return responder({ ultimaEntrega: tiene ? { id: 1 } : null });
    }
    if (config.method === 'post' && config.url === '/legajos/entregas') {
      enviados.push(JSON.parse(config.data).usuarioId);
      await esperar();
    }
    return responder({});
  };
  return enviados;
}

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
  ({ useAuthStore: auth } = await vite.ssrLoadModule('/src/store/authStore.ts'));
  sync = await vite.ssrLoadModule('/src/core/offline/campamentoSync.ts');
  adapterOriginal = api.defaults.adapter;
});

beforeEach(async () => {
  await sync.purgarCampamentoOffline();
  servidor();
  auth.getState().limpiarSesionLocal();
});

after(async () => {
  api.defaults.adapter = adapterOriginal;
  await vite?.close();
});

describe('Legajos guardados sin conexión y fin de la sesión', () => {
  it('si la sesión vence (401) se conservan y se envían al volver a entrar', async () => {
    entrar(7);
    await guardar(7, 70);

    servidor({ vencida: true });
    await assert.rejects(api.get('/auth/me'));
    await esperar();
    assert.equal(auth.getState().autenticado, false);
    assert.equal(await cantidad(7), 1);

    const enviados = servidor();
    entrar(7);
    assert.deepEqual(await sync.sincronizarBorradoresLegajoLocales(7, { soloNuevos: true }), {
      sincronizados: 1,
      fallidos: 0,
    });
    assert.deepEqual(enviados, [70]);
    assert.equal(await cantidad(7), 0);
  });

  it('"Cerrar sesión" borra los de esa cuenta, aunque la sesión ya estuviera vencida', async () => {
    entrar(7);
    await guardar(7, 70);
    await guardar(8, 80);
    servidor({ vencida: true });
    await auth.getState().logout();
    await esperar();
    assert.equal(await cantidad(7), 0);
    assert.equal(await cantidad(8), 1);
  });

  it('si entra otra cuenta no los pierde, salvo que tengan más de 15 días', async () => {
    await guardar(7, 70);
    const viejo = await guardar(7, 71);
    viejo.actualizadoEn = Date.now() - 16 * DIA_MS;
    const propioViejo = await guardar(8, 80);
    propioViejo.actualizadoEn = Date.now() - 16 * DIA_MS;
    entrar(8);
    await esperar();
    const quedan = await sync.listarBorradoresLegajoLocales(7);
    assert.deepEqual(quedan.map((b: any) => b.usuarioId), [70]);
    assert.equal(await cantidad(8), 1);
  });

  it('el envío automático no pisa legajos que ya están en el servidor; el manual sí los envía', async () => {
    entrar(7);
    await guardar(7, 70);
    await guardar(7, 71);
    const enviados = servidor({ conEntrega: [71] });

    // Pedido a mano con el automático en curso: espera y envía también el que quedó.
    const automatico = sync.sincronizarBorradoresLegajoLocales(7, { soloNuevos: true });
    const manual = sync.sincronizarBorradoresLegajoLocales(7);
    assert.deepEqual(await automatico, { sincronizados: 1, fallidos: 0 });
    assert.deepEqual(await manual, { sincronizados: 1, fallidos: 0 });
    assert.deepEqual(enviados, [70, 71]);
    assert.equal(await cantidad(7), 0);
  });

  it('lo que se sigue escribiendo mientras se envía el borrador no se pierde', async () => {
    entrar(7);
    await guardar(7, 70);
    servidor();
    const envio = sync.sincronizarBorradoresLegajoLocales(7, { soloNuevos: true });
    await new Promise((r) => setTimeout(r, 5));
    await sync.guardarBorradorLegajoLocal({ ownerUserId: 7, usuarioId: 70, plantillaId: 5, cicloAnio: 2026, respuestas: { alergias_detalle: 'Polen y maní' } });
    await envio;
    const [queda] = await sync.listarBorradoresLegajoLocales(7);
    assert.equal(queda?.respuestas.alergias_detalle, 'Polen y maní');
    await sync.sincronizarBorradoresLegajoLocales(7);
    assert.equal(await cantidad(7), 0);
  });

  it('sin señal, la ficha se precarga con la última entrega de ese formulario, esa persona y ese año', async () => {
    entrar(7);
    const cache: any = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
    const entrega = (id: number, plantillaId: number, cicloAnio = 2026, usuarioId = 70) => ({ id, plantillaId, cicloAnio, usuarioId });
    cache.guardarEnCache('/miembros/70', null, { id: 70, nombre: 'Ana' });
    cache.guardarEnCache('/legajos/plantillas?cicloAnio=2026', null, [{ id: 1 }, { id: 2 }]);
    cache.guardarEnCache('/legajos/entregas?usuarioId=70&cicloAnio=2026', null, [entrega(30, 2), entrega(20, 2), entrega(10, 1)]);
    cache.guardarEnCache('/legajos/entregas?usuarioId=70&cicloAnio=2025', null, [entrega(5, 2, 2025), entrega(4, 1, 2025)]);
    // Una lista más larga, de otra persona, no la puede tapar
    cache.guardarEnCache('/legajos/entregas?usuarioId=71', null, [41, 42, 43, 44, 45].map((id) => entrega(id, 2, 2026, 71)));

    const precarga = (plantillaId: number, ciclo: number) =>
      cache.obtenerDeCache(`/legajos/miembro/70/plantilla/${plantillaId}/precarga?cicloAnio=${ciclo}`).data;
    assert.equal(precarga(2, 2026).ultimaEntrega.id, 30);
    assert.equal(precarga(1, 2026).ultimaEntrega.id, 10);
    assert.equal(precarga(2, 2025).ultimaEntrega.id, 5);
    assert.equal(precarga(2, 2026).usuario.nombre, 'Ana');
    assert.equal(precarga(3, 2026).ultimaEntrega, null);
    assert.deepEqual(precarga(3, 2026).plantilla, {});
  });
});
