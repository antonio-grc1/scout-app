import assert from 'node:assert/strict';
import { after, afterEach, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let mod: any;

before(async () => {
  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
  mod = await vite.ssrLoadModule('/src/core/offline/colaOperacionesOffline.ts');
});

after(async () => {
  await vite?.close();
});

describe('colaOperacionesOffline — endurecimiento', () => {
  afterEach(() => {
    mod?.limpiarColaOfflineParaTests();
  });

  it('trata HTTP 401, 408 y 429 como reintentables y no como errorRechazo permanente', async () => {
    await mod.encolarOperacionOffline({
      tipo: 'NOTA_MIEMBRO',
      etiqueta: 'Nota prueba',
      payload: { miembroId: 10, contenido: 'Hola' },
      ownerUserId: 1,
    });

    for (const status of [401, 408, 429]) {
      const res = await mod.sincronizarColaOperacionesOffline({
        ownerUserId: 1,
        ejecutor: async () => {
          throw { response: { status } };
        },
      });
      assert.equal(res.pendientes, 1);
      assert.equal(res.conError, 0);
      assert.equal(
        mod.useColaOperacionesOfflineStore.getState().items[0]?.errorRechazo,
        undefined,
      );
    }
  });

  it('asigna claveIdempotencia estable para GASTO_EFECTIVO', async () => {
    const item = await mod.encolarOperacionOffline({
      tipo: 'GASTO_EFECTIVO',
      etiqueta: 'Gasto efectivo',
      payload: { cuentaId: 1, monto: 500 },
      ownerUserId: 2,
    });
    assert.ok(item?.claveIdempotencia);
    assert.equal(typeof item?.claveIdempotencia, 'string');
  });

  it('purgarOperacionesOfflineDeUsuario elimina únicamente las del usuario indicado', async () => {
    await mod.encolarOperacionOffline({
      tipo: 'NOTA_MIEMBRO',
      etiqueta: 'De usuario 1',
      payload: { miembroId: 1, contenido: 'A' },
      ownerUserId: 1,
    });
    await mod.encolarOperacionOffline({
      tipo: 'NOTA_MIEMBRO',
      etiqueta: 'De usuario 2',
      payload: { miembroId: 2, contenido: 'B' },
      ownerUserId: 2,
    });

    await mod.purgarOperacionesOfflineDeUsuario(1);
    const items = mod.useColaOperacionesOfflineStore.getState().items;
    assert.equal(items.length, 1);
    assert.equal(items[0].ownerUserId, 2);
  });

  it('BannerOffline renderiza sin loop de selector (error #185) y usa referencias estables', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const React = await import('react');
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { BannerOffline } = await vite.ssrLoadModule('/src/components/BannerOffline.tsx');

    const fuente = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/BannerOffline.tsx'),
      'utf8',
    );
    assert.match(fuente, /useColaOperacionesOfflineStore\(\(s\) => s\.items\)/);
    assert.doesNotMatch(fuente, /useColaOperacionesOfflineStore\(\(s\) =>[^;]*\.filter\(/);

    const vacio = renderToStaticMarkup(React.createElement(BannerOffline));
    assert.equal(vacio, '');
  });
});
