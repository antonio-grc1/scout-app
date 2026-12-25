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

describe('Asistente de apertura de ciclo anual (Bloque 6.2)', () => {
  it('obtenerCicloObjetivoApertura sugiere el año siguiente desde octubre', async () => {
    const { obtenerCicloObjetivoApertura, obtenerOpcionesCicloApertura } =
      await vite.ssrLoadModule('/src/lib/aperturaCiclo.ts');

    assert.equal(obtenerCicloObjetivoApertura(new Date(2026, 1, 15)), 2026);
    assert.equal(obtenerCicloObjetivoApertura(new Date(2026, 8, 30)), 2026);
    assert.equal(obtenerCicloObjetivoApertura(new Date(2026, 9, 1)), 2027);
    assert.equal(obtenerCicloObjetivoApertura(new Date(2026, 11, 24)), 2027);
    assert.deepEqual(obtenerOpcionesCicloApertura(new Date(2026, 11, 24)), [2026, 2027]);
  });

  it('calcularProgresoApertura ignora pasos SIN_PERMISO', async () => {
    const { calcularProgresoApertura } = await vite.ssrLoadModule('/src/lib/aperturaCiclo.ts');

    assert.deepEqual(
      calcularProgresoApertura(['SIN_PERMISO', 'SIN_PERMISO']),
      { totalHabilitados: 0, completados: 0, porcentaje: 0 },
    );
    assert.deepEqual(
      calcularProgresoApertura(['LISTO', 'PENDIENTE', 'SIN_PERMISO', 'ATENCION', 'LISTO']),
      { totalHabilitados: 4, completados: 2, porcentaje: 50 },
    );
    assert.deepEqual(
      calcularProgresoApertura(['LISTO', 'LISTO', 'SIN_PERMISO']),
      { totalHabilitados: 2, completados: 2, porcentaje: 100 },
    );
  });
});
