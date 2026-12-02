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

const cargar = () => vite.ssrLoadModule('/src/lib/historialCambios.ts');

describe('Historial de cambios — detalle legible', () => {
  it('en una edición muestra solo lo que cambió, de qué valor a qué valor', async () => {
    const { describirCambios } = await cargar();
    const lineas = describirCambios({
      params: { id: '5' },
      datos: { metodoPago: 'TRANSFERENCIA', observaciones: 'igual', fechaPago: '2026-03-10' },
      antes: { metodoPago: 'EFECTIVO', observaciones: 'igual', fechaPago: '2026-03-01T00:00:00.000Z' },
      resultado: { id: 5 },
    });
    assert.deepEqual(lineas, [
      { campo: 'Medio de pago', antes: 'Efectivo', valor: 'Transferencia' },
      { campo: 'Fecha de pago', antes: '01/03/2026', valor: '10/03/2026' },
    ]);
  });

  it('montos iguales con distinto formato no cuentan como cambio', async () => {
    const { describirCambios } = await cargar();
    const lineas = describirCambios({
      datos: { montoOriginal: 1000, montoDescuento: 200 },
      antes: { montoOriginal: '1000.00', montoDescuento: '0' },
    });
    assert.equal(lineas.length, 1);
    assert.equal(lineas[0].campo, 'Descuento');
    assert.match(lineas[0].antes, /\$\s?0/);
    assert.match(lineas[0].valor, /\$\s?200/);
  });

  it('sin valores anteriores lista los datos cargados, sin JSON ni campos técnicos', async () => {
    const { describirCambios } = await cargar();
    const lineas = describirCambios({
      datos: { montoTotal: 15000, usarSaldoAFavor: false, claveIdempotencia: 'abc', imputaciones: [{ cargoId: 1 }, { cargoId: 2 }] },
    });
    assert.deepEqual(
      lineas.map((l: { campo: string }) => l.campo),
      ['Monto total', 'Usar saldo a favor', 'Imputaciones'],
    );
    assert.equal(lineas[1].valor, 'No');
    assert.equal(lineas[2].valor, '2 elementos');
    assert.ok(lineas.every((l: { valor: string }) => !l.valor.includes('{')));
  });

  it('al eliminar sin datos enviados muestra el resultado de la operación', async () => {
    const { describirCambios } = await cargar();
    assert.deepEqual(describirCambios({ datos: {}, resultado: { mensaje: 'Pago revertido' } }), [
      { campo: 'Resultado', valor: 'Pago revertido' },
    ]);
  });
});
