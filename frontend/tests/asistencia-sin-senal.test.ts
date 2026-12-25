import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let api: any;
let auth: any;
let cola: any;
let cache: any;

const dia = (marcas: Record<number, boolean | null>, titulo: string | null = null) => ({ marcas, titulo });
const entrar = (id: number) =>
  auth.getState().setSesion({
    usuario: { id, dni: String(id), nombre: 'Edu', apellido: 'Scout' },
    requiereCambioClave: false,
    asignaciones: [],
  });
const guardar = (base: any, local: any, fecha = '2026-12-12') =>
  cola.guardarAsistenciaPendiente([{ unidadId: 3, unidadNombre: 'Manada', fecha, base, local }]);
const items = () => cola.useAsistenciaPendienteStore.getState().items;

/** Servidor simulado con un solo día; `status` hace fallar el guardado, `sinRed` corta todo. */
function servidor(opciones: { registros?: Record<number, boolean>; titulo?: string; status?: number; sinRed?: boolean; alGuardar?: () => Promise<void> } = {}) {
  const guardados: any[] = [];
  api.defaults.adapter = async (config: any) => {
    const responder = (data: unknown, status = 200) => ({ data, status, statusText: '', headers: {}, config });
    if (opciones.sinRed) throw Object.assign(new Error('Network Error'), { config, code: 'ERR_NETWORK', isAxiosError: true });
    if (config.method === 'put') {
      if (opciones.status) {
        throw Object.assign(new Error('x'), { config, response: responder({ message: 'No tiene permisos' }, opciones.status) });
      }
      guardados.push(JSON.parse(config.data).cambios[0]);
      await opciones.alGuardar?.();
      return responder({ guardados: 1, borrados: 0 });
    }
    return responder({
      unidad: { id: 3, nombre: 'Manada' },
      personas: [1, 2, 3].map((id) => ({ id, nombre: `P${id}`, apellido: 'Scout', actual: true })),
      reuniones: opciones.registros
        ? [{ id: 1, fecha: config.params.desde, titulo: opciones.titulo ?? null, registros: opciones.registros }]
        : [],
    });
  };
  return guardados;
}
const marcas = (cambio: any) => Object.fromEntries(cambio.registros.map((r: any) => [r.usuarioId, r.presente]));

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
  cola = await vite.ssrLoadModule('/src/core/offline/asistenciaPendiente.ts');
  cache = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
});

beforeEach(() => {
  servidor();
  cola.useAsistenciaPendienteStore.setState({ items: [] });
  entrar(7);
});

after(async () => {
  await vite?.close();
});

describe('Asistencia sin señal — combinar con el servidor', () => {
  it('conserva lo que cargó otra persona y aplica solo lo cambiado acá', () => {
    const r = cola.combinarDia(dia({ 1: true }, 'Nudos'), dia({ 1: null, 2: true }, 'Nudos'), dia({ 1: true, 3: false }, 'Salida'));
    assert.deepEqual(r, { marcas: { 1: null, 2: 'PRESENTE', 3: 'AUSENTE' }, titulo: 'Salida', conflictos: [], conflictoTitulo: false });
  });

  it('hay conflicto solo si los dos cambiaron lo mismo con valores distintos', () => {
    const r = cola.combinarDia(dia({}), dia({ 1: true, 2: true }, 'A'), dia({ 1: true, 2: false }, 'B'));
    assert.deepEqual(r.conflictos, [2]);
    assert.equal(r.conflictoTitulo, true);
    assert.equal(r.marcas[2], 'PRESENTE');
  });

  it('soporta AUSENTE_CON_AVISO y lo normaliza junto con marcas legacy booleanas', () => {
    assert.equal(cola.normalizarMarcaAsistencia(true), 'PRESENTE');
    assert.equal(cola.normalizarMarcaAsistencia(false), 'AUSENTE');
    assert.equal(cola.normalizarMarcaAsistencia('AUSENTE_CON_AVISO'), 'AUSENTE_CON_AVISO');
    assert.equal(cola.normalizarMarcaAsistencia(null), null);

    const r = cola.combinarDia(
      { marcas: { 1: true, 2: 'AUSENTE_CON_AVISO' }, titulo: null },
      { marcas: { 1: 'PRESENTE', 2: 'AUSENTE_CON_AVISO', 3: 'AUSENTE_CON_AVISO' }, titulo: null },
      { marcas: { 1: true, 2: 'AUSENTE' }, titulo: null },
    );
    assert.deepEqual(r.conflictos, []);
    assert.equal(r.marcas[2], 'AUSENTE');
    assert.equal(r.marcas[3], 'AUSENTE_CON_AVISO');
  });
});

describe('Asistencia sin señal — envío', () => {
  it('envía la lista combinada, omite a quien dejó la sección y la borra del dispositivo', async () => {
    await guardar(dia({}), dia({ 1: true, 99: true }));
    const guardados = servidor({ registros: { 2: false } });
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 1, conProblema: 0 });
    assert.deepEqual(marcas(guardados[0]), { 1: true, 2: false });
    assert.equal(items().length, 0);
  });

  it('con un conflicto no pisa nada: avisa la diferencia y se envía solo si se elige', async () => {
    await guardar(dia({}), dia({ 1: true }));
    const guardados = servidor({ registros: { 1: false } });
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 0, conProblema: 1 });
    assert.equal(guardados.length, 0);
    assert.deepEqual(items()[0].problema, {
      tipo: 'CONFLICTO',
      diferencias: [{ nombre: 'P1 Scout', local: 'presente', servidor: 'ausente' }],
    });
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 0, conProblema: 0 });
    assert.deepEqual(await cola.enviarAsistenciaPendiente({ soloClave: items()[0].clave }), { enviados: 1, conProblema: 0 });
    assert.deepEqual(marcas(guardados[0]), { 1: true });
  });

  it('sin señal o con el servidor caído queda guardada; si la rechaza, muestra el motivo', async () => {
    await guardar(dia({}), dia({ 1: true }));
    servidor({ sinRed: true });
    await assert.rejects(cola.enviarAsistenciaPendiente());
    servidor({ status: 503 });
    await assert.rejects(cola.enviarAsistenciaPendiente());
    assert.equal(items()[0].problema, undefined);
    servidor({ status: 403 });
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 0, conProblema: 1 });
    assert.equal(items()[0].problema.tipo, 'RECHAZADA');
  });

  it('si el día se vuelve a guardar mientras se envía, la versión nueva no se pierde', async () => {
    await guardar(dia({}), dia({ 1: true }));
    servidor({
      alGuardar: async () => {
        await new Promise((r) => setTimeout(r, 5));
        await guardar(dia({}), dia({ 1: false }));
      },
    });
    await cola.enviarAsistenciaPendiente();
    assert.equal(items().length, 1);
    const guardados = servidor({ registros: { 1: true } });
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 1, conProblema: 0 });
    assert.deepEqual(marcas(guardados[0]), { 1: false });
  });

  it('cada cuenta envía solo lo suyo, y cerrar sesión no lo borra', async () => {
    await guardar(dia({}), dia({ 1: true }));
    const guardados = servidor();
    auth.getState().limpiarSesionLocal();
    entrar(8);
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 0, conProblema: 0 });
    entrar(7);
    assert.deepEqual(await cola.enviarAsistenciaPendiente(), { enviados: 1, conProblema: 0 });
    assert.equal(guardados.length, 1);
  });
});

describe('Planilla de asistencia guardada en el dispositivo', () => {
  const url = '/asistencia/unidades/3/grilla';

  it('"Guardar datos sin conexión" descarga las planillas y se pueden abrir sin señal', async () => {
    const pedidas: string[] = [];
    api.defaults.adapter = async (config: any) => {
      const responder = (data: unknown) => ({ data, status: 200, statusText: '', headers: {}, config });
      if (config.url === '/asistencia/unidades') {
        return responder([
          { id: 5, nombre: 'Manada', miembros: 2, propia: true },
          { id: 6, nombre: 'Vacía', miembros: 0, propia: false },
        ]);
      }
      if (config.url.endsWith('/grilla')) {
        pedidas.push(config.url);
        return responder({ unidad: { id: 5, nombre: 'Manada' }, ...config.params, personas: [{ id: 1 }], reuniones: [] });
      }
      return responder(config.url.startsWith('/miembros') ? { items: [], total: 0 } : []);
    };
    const { sincronizarParaCampamento } = await vite.ssrLoadModule('/src/core/offline/campamentoSync.ts');
    const { hoyArgentinaIso } = await vite.ssrLoadModule('/src/lib/cuotas.ts');
    await sincronizarParaCampamento({ usuarioId: 7 });
    assert.deepEqual(pedidas, ['/asistencia/unidades/5/grilla']);

    const hace = (dias: number) =>
      new Date(Date.parse(`${hoyArgentinaIso()}T00:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10);
    servidor({ sinRed: true });
    const { data, headers } = await api.get('/asistencia/unidades/5/grilla', { params: { desde: hace(45), hasta: hace(-4) } });
    assert.equal(headers['x-from-cache'], 'true');
    assert.equal(data.personas.length, 1);
    assert.equal((await api.get('/asistencia/unidades')).data.length, 2);
  });

  it('el sábado siguiente usa la última guardada si cubre el período', () => {
    const grilla = {
      desde: '2026-10-17',
      hasta: '2026-12-05',
      personas: [],
      reuniones: [{ fecha: '2026-10-17' }, { fecha: '2026-11-28' }],
    };
    cache.guardarEnCache(url, { desde: grilla.desde, hasta: grilla.hasta }, grilla);
    const r = cache.obtenerDeCache(url, { desde: '2026-10-24', hasta: '2026-12-12' });
    assert.deepEqual(r.data.reuniones, [{ fecha: '2026-11-28' }]);
    assert.equal(r.data.hasta, '2026-12-12');
    assert.equal(cache.obtenerDeCache(url, { desde: '2026-01-03', hasta: '2026-12-12' }), null);
    assert.equal(cache.obtenerDeCache('/asistencia/unidades/4/grilla', { desde: '2026-10-24', hasta: '2026-12-12' }), null);
  });
});
