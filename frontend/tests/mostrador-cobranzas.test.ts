import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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

describe('Mostrador de cobranzas — construirItemsMostrador', () => {
  const miembroBase = (overrides: Record<string, unknown>) => ({
    id: 1,
    dni: '40111222',
    nombre: 'Ana',
    apellido: 'Pérez',
    grupoFamiliarId: null,
    grupoFamiliarNombre: null,
    unidadId: 1,
    unidadNombre: 'Rama Lobatos',
    asignaciones: [{ unidadId: 1, unidad: { id: 1, nombre: 'Rama Lobatos' } }],
    saldoAFavor: 0,
    deudaVencida: 0,
    cuotasProximas: 0,
    cantidadCargosVencidos: 0,
    cantidadCargosProximos: 0,
    comprobantesPendientes: 0,
    ...overrides,
  });

  it('unifica familias e integrantes individuales sin duplicar hermanos y agrega montos/comprobantes', async () => {
    const { construirItemsMostrador } = await vite.ssrLoadModule('/src/lib/mostradorCobranzas.ts');

    const familias = [
      {
        id: 10,
        nombreFamilia: 'Familia Pérez',
        porcentajeDescuentoHermanos: 15,
        miembros: [
          {
            id: 1,
            nombre: 'Ana',
            apellido: 'Pérez',
            dni: '40111222',
            activo: true,
            asignaciones: [{ unidadId: 1, unidad: { id: 1, nombre: 'Rama Lobatos' } }],
          },
          {
            id: 2,
            nombre: 'Juan',
            apellido: 'Pérez',
            dni: '40222333',
            activo: true,
            asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Rama Scout' } }],
          },
        ],
      },
    ];

    const miembrosMostrador = [
      miembroBase({
        id: 1,
        nombre: 'Ana',
        apellido: 'Pérez',
        deudaVencida: 1000.25,
        cuotasProximas: 500,
        saldoAFavor: 200,
        conceptosVencidos: ['Afiliación 2026'],
        conceptosProximos: ['Cuota 2026 - Diciembre'],
        comprobantesPendientes: 1,
      }),
      miembroBase({
        id: 2,
        nombre: 'Juan',
        apellido: 'Pérez',
        unidadId: 2,
        unidadNombre: 'Rama Scout',
        asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Rama Scout' } }],
        deudaVencida: 2500.5,
        cuotasProximas: 0,
        saldoAFavor: 50.25,
        conceptosVencidos: ['Afiliación 2026', 'Cuota 2026 - Noviembre'],
        conceptosProximos: [],
        comprobantesPendientes: 0,
      }),
      miembroBase({
        id: 3,
        nombre: 'Lucas',
        apellido: 'Gómez',
        dni: '40333444',
        deudaVencida: 800,
        conceptosVencidos: ['Campamento Verano'],
        comprobantesPendientes: 2,
      }),
      miembroBase({
        id: 4,
        nombre: 'Sofía',
        apellido: 'Alvarez',
        dni: '40444555',
        deudaVencida: 0,
        cuotasProximas: 1200,
      }),
    ];

    const todos = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: '',
      filtro: 'TODOS',
      activeUnitId: 'ALL',
    });

    assert.equal(todos.items.length, 3);
    assert.deepEqual(todos.conteos, {
      todos: 3,
      conDeuda: 2,
      soloFamilias: 1,
      conComprobante: 2,
    });

    const famItem = todos.items.find((i: any) => i.tipo === 'FAMILIA');
    assert.ok(famItem);
    assert.equal(famItem.deudaVencida, 3500.75);
    assert.equal(famItem.cuotasProximas, 500);
    assert.equal(famItem.saldoAFavor, 250.25);
    assert.equal(famItem.comprobantesPendientes, 1);
    assert.deepEqual(famItem.conceptosVencidos, ['Afiliación 2026', 'Cuota 2026 - Noviembre']);
    assert.deepEqual(famItem.conceptosProximos, ['Cuota 2026 - Diciembre']);

    // Búsqueda por nombre de concepto (sin tildes)
    const porConcepto = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: 'afiliacion',
      filtro: 'TODOS',
      activeUnitId: 'ALL',
    });
    assert.deepEqual(
      porConcepto.items.map((i: any) => i.clave),
      ['fam-10'],
    );

    // Búsqueda insensible a tildes y mayúsculas
    const porBusqueda = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: 'perez',
      filtro: 'TODOS',
      activeUnitId: 'ALL',
    });
    assert.equal(porBusqueda.items.length, 1);
    assert.equal(porBusqueda.items[0].tipo, 'FAMILIA');

    // Filtro CON_DEUDA ordena de mayor a menor deuda
    const conDeuda = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: '',
      filtro: 'CON_DEUDA',
      activeUnitId: 'ALL',
    });
    assert.deepEqual(
      conDeuda.items.map((i: any) => i.clave),
      ['fam-10', 'ind-3'],
    );

    // Filtro SOLO_FAMILIAS
    const soloFam = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: '',
      filtro: 'SOLO_FAMILIAS',
      activeUnitId: 'ALL',
    });
    assert.deepEqual(
      soloFam.items.map((i: any) => i.clave),
      ['fam-10'],
    );

    // Filtro CON_COMPROBANTE ordena por cantidad de comprobantes pendientes
    const conComp = construirItemsMostrador({
      familias,
      miembrosMostrador,
      busqueda: '',
      filtro: 'CON_COMPROBANTE',
      activeUnitId: 'ALL',
    });
    assert.deepEqual(
      conComp.items.map((i: any) => i.clave),
      ['ind-3', 'fam-10'],
    );
  });
});

describe('Padrón discreto — MiembroCard', () => {
  it('no expone el monto de deuda a simple vista y muestra el ícono discreto de cuotas', async () => {
    const { useAuthStore } = await vite.ssrLoadModule('/src/store/authStore.ts');
    useAuthStore.getState().setSesion({
      usuario: { id: 99, dni: '20000000', nombre: 'Edu', apellido: 'Uno', tipoMiembro: 'EDUCADOR' },
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Rama Lobatos',
          rol: 'Educador de Rama',
          tipoMiembro: 'EDUCADOR',
          alcance: 'UNIDAD',
          permisos: ['padron.ver', 'cobranzas.ver', 'cobranzas.editar', 'legajos.ver'],
        },
      ],
    });

    const { MiembroCard } = await vite.ssrLoadModule('/src/components/MiembroCard.tsx');
    const html = renderToStaticMarkup(
      React.createElement(MiembroCard, {
        miembro: {
          id: 5,
          nombre: 'Ana',
          apellido: 'Pérez',
          activo: true,
          fechaNacimiento: '2017-05-10',
          asignaciones: [
            {
              activo: true,
              unidad: { id: 1, nombre: 'Rama Lobatos' },
              rol: { nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA' },
            },
          ],
          cargos: [
            {
              id: 1,
              estado: 'PENDIENTE',
              montoFinal: 12500,
              montoPagado: 0,
              concepto: { fechaVencimiento: '2025-01-10' },
            },
          ],
        },
        unidades: [{ id: 1, nombre: 'Rama Lobatos', rama: { nombre: 'Lobatos' } }],
        entrega: null,
        tienePaseSugerido: false,
        onAbrirDetalle: () => {},
      }),
    );

    assert.equal(html.includes('Debe'), false);
    assert.equal(html.includes('12.500'), false);
    assert.equal(html.includes('aria-label="Ver cuotas y pagos"'), true);
  });
});

describe('Cartel de cobro con opciones de recibo', () => {
  it('avisarCobroConRecibo setea reciboPagoId, tipo éxito y duración extendida; sin pagoId usa toast simple', async () => {
    const { useToastStore } = await vite.ssrLoadModule('/src/store/toastStore.ts');
    const { avisarCobroConRecibo } = await vite.ssrLoadModule('/src/lib/reciboPago.ts');

    useToastStore.setState({ toast: null });
    avisarCobroConRecibo('Pago registrado.', 42);
    const conRecibo = useToastStore.getState().toast;
    assert.ok(conRecibo);
    assert.equal(conRecibo.reciboPagoId, 42);
    assert.equal(conRecibo.tipo, 'exito');
    assert.equal(conRecibo.duracionMs, 15000);
    assert.equal(conRecibo.texto, 'Pago registrado.');

    useToastStore.setState({ toast: null });
    avisarCobroConRecibo('Operación sin recibo.', undefined);
    const sinRecibo = useToastStore.getState().toast;
    assert.ok(sinRecibo);
    assert.equal(sinRecibo.reciboPagoId, undefined);
    assert.equal(sinRecibo.texto, 'Operación sin recibo.');

    useToastStore.getState().cerrarToast();
  });

  it('BotonesEnvioRecibo renderiza Descargar, WhatsApp y Mail cuando incluirDescarga es true', async () => {
    const { BotonesEnvioRecibo } = await vite.ssrLoadModule('/src/components/BotonesEnvioRecibo.tsx');
    const html = renderToStaticMarkup(
      React.createElement(BotonesEnvioRecibo, {
        pagoId: 42,
        incluirDescarga: true,
        direccionMenu: 'arriba',
        variante: 'boton',
      }),
    );

    assert.equal(html.includes('Descargar'), true);
    assert.equal(html.includes('WhatsApp'), true);
    assert.equal(html.includes('Mail'), true);
  });
});

describe('Concepto editable para adelantos — ModalCobrarDeuda', () => {
  it('sin cargos pendientes muestra el campo Concepto del adelanto con valor por defecto Adelanto', async () => {
    const { ModalCobrarDeuda } = await vite.ssrLoadModule('/src/components/ModalCobrarDeuda.tsx');
    const html = renderToStaticMarkup(
      React.createElement(ModalCobrarDeuda, {
        abierto: true,
        embedded: true,
        miembro: { id: 1, nombre: 'Ana', apellido: 'Pérez', dni: '40111222', saldoAFavor: 0 },
        cargosPendientes: [],
        onCerrar: () => {},
        onPagoExitoso: () => {},
      }),
    );

    assert.equal(html.includes('Concepto del adelanto'), true);
    assert.equal(html.includes('value="Adelanto"'), true);
  });
});
