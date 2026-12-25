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

const cargar = () => vite.ssrLoadModule('/src/lib/cuotas.ts');

const cargo = (id: number, estado: string, fechaVencimiento: string | null) => ({
  id,
  estado,
  montoFinal: 1000,
  montoPagado: estado === 'PAGADO' ? 1000 : 0,
  concepto: { fechaVencimiento },
});

describe('Mis cuotas — orden para familias', () => {
  it('vencidas primero (la más vieja arriba), después próximas, pagadas y anuladas', async () => {
    const { ordenarCargosParaFamilia } = await cargar();
    const hoy = '2026-12-02';
    const cargos = [
      cargo(1, 'PENDIENTE', '2027-03-10'), // próxima lejana
      cargo(2, 'PENDIENTE', '2026-04-10'), // vencida
      cargo(3, 'PAGADO', '2026-10-10'),
      cargo(4, 'PENDIENTE', '2026-03-10'), // vencida más vieja
      cargo(5, 'PARCIAL', '2026-12-10'), // próxima cercana
      cargo(6, 'ANULADO', '2026-01-10'),
      cargo(7, 'PAGADO', '2026-11-10'),
      cargo(8, 'PENDIENTE', null), // sin vencimiento: es exigible ya
    ];

    const orden = ordenarCargosParaFamilia(cargos, hoy).map((c: { id: number }) => c.id);

    assert.deepEqual(orden, [8, 4, 2, 5, 1, 7, 3, 6]);
  });

  it('no modifica la lista original y tolera que no haya cargos', async () => {
    const { ordenarCargosParaFamilia } = await cargar();
    const cargos = [cargo(2, 'PAGADO', '2026-01-10'), cargo(1, 'PENDIENTE', '2026-01-10')];
    ordenarCargosParaFamilia(cargos, '2026-12-02');
    assert.deepEqual(cargos.map((c) => c.id), [2, 1]);
    assert.deepEqual(ordenarCargosParaFamilia(undefined), []);
  });
});

describe('Informar transferencia — cuotas marcadas al abrir', () => {
  const c = (id: number, extra: object) => ({
    id,
    esPropio: true,
    vencido: false,
    enRevision: false,
    fechaVencimiento: '2027-03-10',
    ...extra,
  });

  it('marca las vencidas propias; si está al día, solo la próxima', async () => {
    const { cargosSugeridosParaPagar } = await cargar();
    assert.deepEqual(
      cargosSugeridosParaPagar([
        c(1, { vencido: true, fechaVencimiento: '2026-11-10' }),
        c(2, { vencido: true, fechaVencimiento: null }),
        c(3, { vencido: true, enRevision: true }),
        c(4, { vencido: true, esPropio: false }),
        c(5, {}),
      ]),
      [1, 2],
    );
    assert.deepEqual(
      cargosSugeridosParaPagar([
        c(1, { fechaVencimiento: '2027-05-10' }),
        c(2, { fechaVencimiento: '2027-04-10' }),
        c(3, { esPropio: false, fechaVencimiento: '2027-03-10' }),
      ]),
      [2],
    );
    assert.deepEqual(cargosSugeridosParaPagar([]), []);
  });

  it('obtenerCargosVencidosPagablesIds excluye próximas, en revisión, pagadas y ajenas', async () => {
    const { obtenerCargosVencidosPagablesIds } = await cargar();
    assert.deepEqual(
      obtenerCargosVencidosPagablesIds([
        { id: 1, esPropio: true, vencido: true, enRevision: false, saldoPendiente: 5000 },
        { id: 2, esPropio: true, vencido: true, enRevision: false, saldoPendiente: 0 },
        { id: 3, esPropio: true, vencido: true, enRevision: true, saldoPendiente: 5000 },
        { id: 4, esPropio: true, vencido: false, enRevision: false, saldoPendiente: 5000 },
        { id: 5, esPropio: false, vencido: true, enRevision: false, saldoPendiente: 5000 },
        { id: 6, esPropio: true, vencido: true, enRevision: false, saldoPendiente: 2500 },
      ]),
      [1, 6],
    );
  });
});
