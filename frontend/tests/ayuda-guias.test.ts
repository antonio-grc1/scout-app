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

describe('Centro de Ayuda: guías por capacidades (sin hardcoding por rol)', () => {
  it('muestra solo familias y protagonistas a un usuario con alcance PROPIO', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');
    const { obtenerPerfilesVisiblesAyuda, detectarPerfilAyudaInicial } = await vite.ssrLoadModule(
      '/src/data/guiasAyuda.ts',
    );

    const caps = computeCapabilities([
      {
        unidadId: 1,
        unidadNombre: 'Rama Lobatos',
        rol: 'Protagonista',
        tipoMiembro: 'PROTAGONISTA',
        alcance: 'PROPIO',
        permisos: ['padron.ver', 'legajos.ver', 'legajos.editar', 'cobranzas.ver', 'eventos.ver'],
      },
    ]);

    assert.deepEqual(obtenerPerfilesVisiblesAyuda(caps), ['familias', 'protagonistas']);
    assert.equal(detectarPerfilAyudaInicial(caps), 'familias');
  });

  it('muestra los 4 perfiles y elige educadores para un educador de rama', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');
    const { obtenerPerfilesVisiblesAyuda, detectarPerfilAyudaInicial } = await vite.ssrLoadModule(
      '/src/data/guiasAyuda.ts',
    );

    const caps = computeCapabilities([
      {
        unidadId: 2,
        unidadNombre: 'Rama Scout',
        rol: 'Rol Personalizado Rama',
        tipoMiembro: 'EDUCADOR',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'asistencia.editar', 'cobranzas.editar'],
      },
    ]);

    assert.deepEqual(obtenerPerfilesVisiblesAyuda(caps), [
      'familias',
      'protagonistas',
      'educadores',
      'cooperadora',
    ]);
    assert.equal(detectarPerfilAyudaInicial(caps), 'educadores');
  });

  it('elige cooperadora por permisos reales aunque el rol tenga nombre arbitrario', async () => {
    const { computeCapabilities } = await vite.ssrLoadModule('/src/core/capabilities.ts');
    const { obtenerPerfilesVisiblesAyuda, detectarPerfilAyudaInicial } = await vite.ssrLoadModule(
      '/src/data/guiasAyuda.ts',
    );

    const caps = computeCapabilities([
      {
        unidadId: 6,
        unidadNombre: 'Jefatura de Grupo',
        rol: 'Comisión Padres',
        tipoMiembro: 'EDUCADOR',
        alcance: 'GLOBAL',
        permisos: ['cobranzas.editar', 'caja.editar', 'eventos.editar', 'inventario.ver'],
      },
    ]);

    const visibles = obtenerPerfilesVisiblesAyuda(caps);
    assert.equal(visibles.includes('cooperadora'), true);
    assert.equal(visibles.includes('educadores'), false);
    assert.equal(detectarPerfilAyudaInicial(caps), 'cooperadora');
  });

  it('valida integridad estructural de guías y FAQs', async () => {
    const { GUIAS_AYUDA, FAQS_AYUDA } = await vite.ssrLoadModule('/src/data/guiasAyuda.ts');

    const idsGuias = new Set<string>();
    for (const g of GUIAS_AYUDA) {
      assert.equal(idsGuias.has(g.id), false, `ID duplicado en GUIAS_AYUDA: ${g.id}`);
      idsGuias.add(g.id);
      assert.ok(g.pasos.length >= 2, `La guía ${g.id} debe tener al menos 2 pasos`);
      for (const p of g.pasos) {
        assert.ok(p.trim().length > 0, `Paso vacío en la guía ${g.id}`);
      }
      if (g.ruta) {
        assert.ok(g.ruta.startsWith('/'), `La ruta de ${g.id} debe comenzar con '/': ${g.ruta}`);
      }
    }

    const idsFaqs = new Set<string>();
    for (const f of FAQS_AYUDA) {
      assert.equal(idsFaqs.has(f.id), false, `ID duplicado en FAQS_AYUDA: ${f.id}`);
      idsFaqs.add(f.id);
      assert.ok(f.pregunta.trim().length > 0);
      assert.ok(f.respuesta.trim().length > 0);
      assert.ok(f.perfiles.length >= 1);
    }
  });

  it('filtra sin acentos y respeta los perfiles visibles del usuario', async () => {
    const { GUIAS_AYUDA, filtrarGuiasAyuda, obtenerFaqsVisibles } = await vite.ssrLoadModule(
      '/src/data/guiasAyuda.ts',
    );

    const soloPropio = ['familias', 'protagonistas'] as const;

    // Búsqueda de "tesoreria" para un perfil PROPIO no debe exponer guías de cooperadora
    const resTesoreria = filtrarGuiasAyuda(GUIAS_AYUDA, {
      perfilesVisibles: soloPropio,
      perfilActivo: 'familias',
      busqueda: 'tesoreria',
    });
    assert.ok(resTesoreria.every((g) => g.perfil !== 'cooperadora' && g.perfil !== 'educadores'));

    // Búsqueda sin acentos de "progresion" desde la pestaña familias debe encontrar la guía de protagonistas
    const resProgresion = filtrarGuiasAyuda(GUIAS_AYUDA, {
      perfilesVisibles: soloPropio,
      perfilActivo: 'familias',
      busqueda: 'progresion',
    });
    assert.ok(resProgresion.some((g) => g.id === 'prot-progresion'));

    // Búsqueda de "hermanos" encuentra la guía de multi-cuenta para familias
    const resHermanos = filtrarGuiasAyuda(GUIAS_AYUDA, {
      perfilesVisibles: soloPropio,
      perfilActivo: 'protagonistas',
      busqueda: 'hermanos',
    });
    assert.ok(resHermanos.some((g) => g.id === 'fam-multicuenta-familia'));

    // Búsqueda de "campamento" para educador devuelve guías de campamento
    const resCamp = filtrarGuiasAyuda(GUIAS_AYUDA, {
      perfilesVisibles: ['familias', 'protagonistas', 'educadores', 'cooperadora'],
      perfilActivo: 'educadores',
      busqueda: 'campamento',
    });
    assert.ok(resCamp.some((g) => g.id === 'edu-campamentos-offline'));

    // FAQs respetan perfiles visibles
    const faqsPropio = obtenerFaqsVisibles(soloPropio, 'familias', 'permisos');
    assert.equal(faqsPropio.length, 0);
  });
});
