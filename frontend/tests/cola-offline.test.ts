import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;

before(async () => {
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

describe('Cola offline extendida (Bloque 6.4)', () => {
  it('encolarOperacionOffline deduplica por claveUnica para el mismo usuario', async () => {
    const mod = await vite.ssrLoadModule('/src/core/offline/colaOperacionesOffline.ts');
    mod.limpiarColaOfflineParaTests();

    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'CAMPAMENTO_CHECKIN',
      claveUnica: 'checkin:5:42',
      etiqueta: 'Check-in scout 42',
      payload: { campamentoId: 5, usuarioId: 42, presente: true },
    });
    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'CAMPAMENTO_CHECKIN',
      claveUnica: 'checkin:5:42',
      etiqueta: 'Check-in scout 42 actualizado',
      payload: { campamentoId: 5, usuarioId: 42, presente: false },
    });

    const items = mod.useColaOperacionesOfflineStore.getState().items;
    assert.equal(items.length, 1);
    assert.equal(items[0].payload.presente, false);
  });

  it('sincronizarColaOperacionesOffline envía FIFO, retiene errores de red y marca 4xx sin bloquear', async () => {
    const mod = await vite.ssrLoadModule('/src/core/offline/colaOperacionesOffline.ts');
    mod.limpiarColaOfflineParaTests();

    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'NOTA_MIEMBRO',
      etiqueta: 'Nota 1',
      payload: { miembroId: 1, contenido: 'Primera' },
    });
    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'GASTO_EFECTIVO',
      etiqueta: 'Gasto inválido',
      payload: { monto: 100 },
    });
    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'CAMPAMENTO_CHECKIN',
      etiqueta: 'Check-in sin red',
      payload: { campamentoId: 5, usuarioId: 2, presente: true },
    });
    await mod.encolarOperacionOffline({
      ownerUserId: 10,
      tipo: 'NOTA_MIEMBRO',
      etiqueta: 'Nota final',
      payload: { miembroId: 1, contenido: 'Última' },
    });

    const orden: string[] = [];
    const res = await mod.sincronizarColaOperacionesOffline({
      ownerUserId: 10,
      ejecutor: async (item: { etiqueta: string }) => {
        orden.push(item.etiqueta);
        if (item.etiqueta === 'Gasto inválido') {
          const err: any = new Error('Bad Request');
          err.response = { status: 400, data: { message: 'Saldo insuficiente' } };
          throw err;
        }
        if (item.etiqueta === 'Check-in sin red') {
          const err: any = new Error('Network Error');
          err.code = 'ERR_NETWORK';
          throw err;
        }
      },
    });

    assert.deepEqual(orden, ['Nota 1', 'Gasto inválido', 'Check-in sin red', 'Nota final']);
    assert.deepEqual(res, { enviados: 2, pendientes: 1, conError: 1 });

    const restantes = mod.useColaOperacionesOfflineStore.getState().items;
    assert.equal(restantes.length, 2);
    const gasto = restantes.find((x: { etiqueta: string }) => x.etiqueta === 'Gasto inválido');
    const checkin = restantes.find((x: { etiqueta: string }) => x.etiqueta === 'Check-in sin red');
    assert.ok(gasto?.errorRechazo);
    assert.equal(checkin?.errorRechazo, undefined);
  });
});
