import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(String(key), String(value));
    },
  };
}

let vite: ViteDevServer;

before(async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: createMemoryStorage(),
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
});

after(async () => {
  await vite?.close();
});

describe('Bloque 6: caché offline por usuario', () => {
  it('cada sesión solo lee lo que guardó ella', async () => {
    const offlineCache = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
    offlineCache.limpiarCacheApi();

    offlineCache.establecerDuenioCache(1);
    offlineCache.guardarEnCache('/miembros', null, { items: [{ id: 7, nombre: 'Ana' }] });
    assert.equal(offlineCache.obtenerDeCache('/miembros')?.data?.items?.[0]?.nombre, 'Ana');
    assert.equal(offlineCache.obtenerDeCache('/miembros/7')?.data?.nombre, 'Ana');

    offlineCache.establecerDuenioCache(2);
    assert.equal(offlineCache.obtenerDeCache('/miembros'), null);
    assert.equal(offlineCache.obtenerDeCache('/miembros/7'), null);
    assert.equal(offlineCache.contarMiembrosEnCache(), 0);

    offlineCache.establecerDuenioCache(null);
    offlineCache.limpiarCacheApi();
  });

  it('una respuesta pedida antes de limpiar la caché no se guarda', async () => {
    const offlineCache = await vite.ssrLoadModule('/src/lib/offlineCache.ts');
    offlineCache.limpiarCacheApi();
    const generacion = offlineCache.obtenerGeneracionCache();

    offlineCache.limpiarCacheApi(); // cierre de sesión mientras la petición estaba en vuelo
    offlineCache.guardarEnCache('/legajos/entregas', null, [{ id: 1, usuarioId: 3 }], { generacion });
    assert.equal(offlineCache.obtenerDeCache('/legajos/entregas'), null);

    offlineCache.guardarEnCache('/legajos/entregas', null, [{ id: 2, usuarioId: 3 }], {
      generacion: offlineCache.obtenerGeneracionCache(),
    });
    assert.equal(offlineCache.obtenerDeCache('/legajos/entregas')?.data?.[0]?.id, 2);
    offlineCache.limpiarCacheApi();
  });
});

describe('Bloque 6: borradores locales sin sesión', () => {
  it('sin usuario no lista los borradores de nadie', async () => {
    localStorage.clear();
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    const campamentoSync = await vite.ssrLoadModule('/src/core/offline/campamentoSync.ts');
    useAuthStore.getState().limpiarSesionLocal();

    await campamentoSync.guardarBorradorLegajoLocal({
      ownerUserId: 5,
      usuarioId: 9,
      plantillaId: 1,
      cicloAnio: 2026,
      respuestas: { alergias: 'polen' },
    });

    assert.deepEqual(await campamentoSync.listarBorradoresLegajoLocales(null), []);
    assert.equal((await campamentoSync.listarBorradoresLegajoLocales(5)).length, 1);
  });
});

describe('Bloque 6: planillas, PDF base y logo', () => {
  it('neutraliza fórmulas con espacios, saltos de línea o barra al inicio', async () => {
    const { sanitizarCeldaPlanilla } = await vite.ssrLoadModule('/src/utils/exportadorPlanillas.ts');
    for (const peligroso of ['=1+1', ' =1+1', '\n=HYPERLINK("x")', '\t@SUM(A1)', '|cmd', '＝1+1', '\r+1']) {
      assert.ok(String(sanitizarCeldaPlanilla(peligroso)).startsWith("'"), JSON.stringify(peligroso));
    }
    assert.equal(sanitizarCeldaPlanilla('Ana Pérez'), 'Ana Pérez');
    assert.equal(sanitizarCeldaPlanilla(-12), -12);
  });

  it('el PDF base solo sale de los moldes de la app', async () => {
    const { esPdfBaseUrlPermitida } = await vite.ssrLoadModule('/src/services/pdfGenerator.ts');
    assert.equal(esPdfBaseUrlPermitida('/pdf-templates/legajo_menores_2026_acroform.pdf'), true);
    assert.equal(esPdfBaseUrlPermitida('/pdf-templates/Papeles Afiliación.mayores.2026.pdf'), true);
    for (const url of [
      'https://evil.example/x.pdf',
      '//evil.example/x.pdf',
      '/pdf-templates//evil.example/x.pdf',
      '/pdf-templates/../api/miembros.pdf',
      '/api/miembros',
      '__UPLOADED_PDF__',
      null,
    ]) {
      assert.equal(esPdfBaseUrlPermitida(url), false, String(url));
    }
  });

  it('el logo no acepta URLs //host', async () => {
    const { esLogoUrlSegura } = await vite.ssrLoadModule('/src/store/themeStore.ts');
    assert.equal(esLogoUrlSegura('/logo-grupo.png'), true);
    assert.equal(esLogoUrlSegura('//evil.example/logo.png'), false);
  });
});
