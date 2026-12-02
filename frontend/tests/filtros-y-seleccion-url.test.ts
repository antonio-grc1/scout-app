import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

const USUARIO_TEST = {
  id: 1,
  dni: '100',
  nombre: 'Admin',
  apellido: 'Grupo',
  tipoMiembro: 'EDUCADOR',
};

const ASIGNACIONES_TEST = [
  {
    unidadId: 2,
    unidadNombre: 'Manada',
    rol: 'Jefe de Grupo',
    alcance: 'GLOBAL' as const,
    permisos: [
      'padron.ver',
      'padron.editar',
      'legajos.ver',
      'legajos.editar',
      'cobranzas.ver',
      'eventos.ver',
      'pases.ver',
    ],
    permisosAlcance: {},
  },
  {
    unidadId: 5,
    unidadNombre: 'Unidad Scout',
    rol: 'Educador',
    alcance: 'UNIDAD' as const,
    permisos: ['padron.ver'],
    permisosAlcance: {},
  },
];

before(async () => {
  const storage = createMemoryStorage();
  storage.setItem('scout_user', JSON.stringify(USUARIO_TEST));
  storage.setItem('scout_asignaciones', JSON.stringify(ASIGNACIONES_TEST));
  storage.setItem('scout_cambio_clave', 'false');
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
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

describe('navegacionLista — persistencia de filtros y retorno seguro', () => {
  it('valida rutas internas seguras y bloquea redirecciones abiertas', async () => {
    const nav = await vite.ssrLoadModule('/src/lib/navegacionLista.ts');

    assert.equal(nav.esRutaInternaSegura('/miembros'), true);
    assert.equal(nav.esRutaInternaSegura('/miembros?filtro=CON_DEUDA&q=lopez'), true);
    assert.equal(nav.esRutaInternaSegura('https://evil.example/miembros'), false);
    assert.equal(nav.esRutaInternaSegura('//evil.example/miembros'), false);
    assert.equal(nav.esRutaInternaSegura('/\\evil.example'), false);
    assert.equal(nav.esRutaInternaSegura('miembros'), false);
    assert.equal(nav.esRutaInternaSegura(''), false);
    assert.equal(nav.esRutaInternaSegura(null), false);
  });

  it('resuelve el destino de retorno con filtros y usa fallback si el estado falta o es inseguro', async () => {
    const nav = await vite.ssrLoadModule('/src/lib/navegacionLista.ts');

    const estado = nav.crearEstadoRetornoLista(
      '/miembros?filtro=CON_DEUDA&secciones=2,5&q=perez',
      'Miembros',
    );
    const resuelto = nav.resolverRetornoLista(estado, '/miembros', 'Miembros');
    assert.deepEqual(resuelto, {
      to: '/miembros?filtro=CON_DEUDA&secciones=2,5&q=perez',
      label: 'Miembros',
      esPersonalizado: true,
    });

    const desdeLegajos = nav.resolverRetornoLista(
      nav.crearEstadoRetornoLista('/legajos?tab=salud&dieta=CELIACO', 'Legajos'),
      '/miembros',
      'Miembros',
    );
    assert.deepEqual(desdeLegajos, {
      to: '/legajos?tab=salud&dieta=CELIACO',
      label: 'Legajos',
      esPersonalizado: true,
    });

    assert.deepEqual(nav.resolverRetornoLista(null, '/eventos', 'Eventos'), {
      to: '/eventos',
      label: 'Eventos',
      esPersonalizado: false,
    });

    assert.deepEqual(
      nav.resolverRetornoLista({ returnTo: '//atacante.test/phish' }, '/miembros', 'Miembros'),
      {
        to: '/miembros',
        label: 'Miembros',
        esPersonalizado: false,
      },
    );
  });

  it('construirUrlLista conserva filtros, aplica texto pendiente y omite el drawer abierto', async () => {
    const nav = await vite.ssrLoadModule('/src/lib/navegacionLista.ts');

    const params = new URLSearchParams(
      'filtro=ALERTA_MEDICA&medico=DIETA&secciones=2,5&miembro=42&tab=cuotas',
    );
    const url = nav.construirUrlLista(
      '/miembros',
      params,
      { q: 'garcia' },
      ['miembro', 'tab'],
    );
    const parsed = new URL(`http://local${url}`);
    assert.equal(parsed.pathname, '/miembros');
    assert.equal(parsed.searchParams.get('filtro'), 'ALERTA_MEDICA');
    assert.equal(parsed.searchParams.get('medico'), 'DIETA');
    assert.equal(parsed.searchParams.get('secciones'), '2,5');
    assert.equal(parsed.searchParams.get('q'), 'garcia');
    assert.equal(parsed.searchParams.get('miembro'), null);
    assert.equal(parsed.searchParams.get('tab'), null);
  });

  it('quitarParamsDeUrl remueve solo los parámetros indicados preservando el resto de filtros', async () => {
    const nav = await vite.ssrLoadModule('/src/lib/navegacionLista.ts');

    assert.equal(
      nav.quitarParamsDeUrl('/progresion?filtro=pendientes&q=ana&miembro=42', ['miembro', 'tab']),
      '/progresion?filtro=pendientes&q=ana',
    );
    assert.equal(nav.quitarParamsDeUrl('/miembros?miembro=42', ['miembro']), '/miembros');
    assert.equal(nav.quitarParamsDeUrl('/miembros', ['miembro']), '/miembros');
    assert.equal(nav.quitarParamsDeUrl('//evil.example?a=1', ['a']), '/');
  });

  it('parsea y serializa IDs, enteros positivos y enums ignorando valores inválidos', async () => {
    const nav = await vite.ssrLoadModule('/src/lib/navegacionLista.ts');

    assert.deepEqual(nav.parsearIdsParam('2, 5, 2, abc, -3, 0, 9.5, 7'), [2, 5, 7]);
    assert.deepEqual(nav.parsearIdsParam(null), []);
    assert.equal(nav.serializarIdsParam([2, 5, 2, -1, 0, 7]), '2,5,7');
    assert.equal(nav.serializarIdsParam([]), null);

    assert.equal(nav.parsearEnteroPositivoParam('42'), 42);
    assert.equal(nav.parsearEnteroPositivoParam('0'), null);
    assert.equal(nav.parsearEnteroPositivoParam('-5'), null);
    assert.equal(nav.parsearEnteroPositivoParam('abc'), null);

    assert.equal(
      nav.parsearEnumParam('CON_DEUDA', ['TODOS', 'CON_DEUDA'] as const, 'TODOS'),
      'CON_DEUDA',
    );
    assert.equal(
      nav.parsearEnumParam('INVALIDO', ['TODOS', 'CON_DEUDA'] as const, 'TODOS'),
      'TODOS',
    );
  });
});

describe('Persistencia de filtros al volver y selección de miembro al recargar', () => {
  it('MiembroDetallePage renderiza el botón Volver con los filtros de la lista de origen', async () => {
    const React = (await import('react')).default;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { MemoryRouter, Route, Routes } = await import('react-router-dom');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { MiembroDetallePage } = await vite.ssrLoadModule(
      '/src/pages/miembros/MiembroDetallePage.tsx',
    );

    const renderConEstado = (state: unknown) => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      return renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(
            MemoryRouter,
            {
              initialEntries: [{ pathname: '/miembros/42', search: '?tab=cuotas', state }],
            },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: '/miembros/:id',
                element: React.createElement(MiembroDetallePage),
              }),
            ),
          ),
        ),
      );
    };

    const htmlDesdeMiembros = renderConEstado({
      returnTo: '/miembros?filtro=CON_DEUDA&secciones=2,5&q=perez',
      returnLabel: 'Miembros',
    });
    assert.ok(
      htmlDesdeMiembros.includes('href="/miembros?filtro=CON_DEUDA&amp;secciones=2,5&amp;q=perez"'),
      'El botón Volver debe conservar todos los filtros de Miembros',
    );
    assert.ok(htmlDesdeMiembros.includes('Volver a miembros'));

    const htmlDesdeLegajos = renderConEstado({
      returnTo: '/legajos?tab=salud&dieta=CELIACO',
      returnLabel: 'Legajos',
    });
    assert.ok(
      htmlDesdeLegajos.includes('href="/legajos?tab=salud&amp;dieta=CELIACO"'),
      'Al entrar desde Legajos, Volver debe regresar a Legajos con sus filtros',
    );
    assert.ok(htmlDesdeLegajos.includes('Volver a legajos'));
  });

  it('MiembrosPage hidrata filtros desde la URL al volver/recargar y desactiva historial duplicado en DrawerMiembro360', async () => {
    const React = (await import('react')).default;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { MemoryRouter } = await import('react-router-dom');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { MiembrosPage } = await vite.ssrLoadModule('/src/pages/miembros/MiembrosPage.tsx');

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: qc },
        React.createElement(
          MemoryRouter,
          {
            initialEntries: [
              '/miembros?filtro=ALERTA_MEDICA&medico=DIETA&secciones=2,5&roles=3&camadas=2015&q=lopez&orden=miembro&dir=desc',
            ],
          },
          React.createElement(MiembrosPage),
        ),
      ),
    );

    assert.ok(html.includes('value="lopez"'), 'Debe restaurar la búsqueda desde ?q=');
    assert.ok(
      html.includes('2 secciones seleccionadas'),
      'Debe restaurar secciones múltiples desde ?secciones=',
    );
    assert.ok(html.includes('1 rol'), 'Debe restaurar roles desde ?roles=');
    assert.ok(html.includes('Camada 2015'), 'Debe restaurar camadas desde ?camadas=');
    assert.ok(html.includes('Categoría médica:'), 'Debe restaurar el chip ALERTA_MEDICA');
    assert.ok(
      html.includes('Z → A (Apellido)'),
      'Debe restaurar ordenamiento desde ?orden= y ?dir=',
    );

    // Contrato crítico: MiembrosPage persiste ?miembro= y ?tab= en URL y desactiva el pushState
    // propio del Drawer para evitar historial duplicado al cerrar/recargar.
    const miembrosSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/pages/miembros/MiembrosPage.tsx'),
      'utf8',
    );
    assert.ok(miembrosSrc.includes("searchParams.get('miembro')"));
    assert.ok(miembrosSrc.includes("searchParams.get('tab')"));
    assert.ok(miembrosSrc.includes('manejarHistorial={false}'));
    assert.ok(miembrosSrc.includes('onTabChange={cambiarTabDrawer}'));
    assert.ok(miembrosSrc.includes('onAbrirCompleto={abrirMiembroCompleto}'));
  });

  it('AppShell breadcrumb y las demás listas restauran filtros y destino de retorno desde la URL', async () => {
    const React = (await import('react')).default;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { MemoryRouter } = await import('react-router-dom');
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const { AppShell } = await vite.ssrLoadModule('/src/components/layout/AppShell.tsx');
    const { EventosCatalogoPage } = await vite.ssrLoadModule(
      '/src/pages/eventos/EventosCatalogoPage.tsx',
    );
    const { LegajosPage } = await vite.ssrLoadModule('/src/pages/legajos/LegajosPage.tsx');
    const { PasesPage } = await vite.ssrLoadModule('/src/pages/pases/PasesPage.tsx');

    const render = (url: string, el: React.ReactElement, state?: unknown) => {
      const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      return renderToStaticMarkup(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(
            MemoryRouter,
            { initialEntries: [state ? { pathname: url.split('?')[0], search: url.includes('?') ? `?${url.split('?')[1]}` : '', state } : url] },
            el,
          ),
        ),
      );
    };

    const htmlBreadcrumb = render(
      '/eventos/9',
      React.createElement(
        AppShell,
        {
          title: 'Evento',
          breadcrumb: { parentLabel: 'Eventos', parentTo: '/eventos', currentLabel: 'Panel del evento' },
        },
        React.createElement('div', null, 'contenido'),
      ),
      { returnTo: '/eventos?filtro=PUBLICADOS', returnLabel: 'Eventos' },
    );
    assert.ok(
      htmlBreadcrumb.includes('href="/eventos?filtro=PUBLICADOS"'),
      'El breadcrumb de AppShell debe conservar el returnTo con filtros',
    );

    const htmlEventos = render('/eventos?filtro=FINALIZADOS', React.createElement(EventosCatalogoPage));
    assert.ok(
      htmlEventos.includes('aria-selected="true"') && htmlEventos.includes('Finalizados'),
      'EventosCatalogoPage debe restaurar ?filtro=FINALIZADOS',
    );

    const htmlLegajos = render(
      '/legajos?tab=salud&qSalud=celiaco&novedades=1',
      React.createElement(LegajosPage),
    );
    assert.ok(htmlLegajos.includes('value="celiaco"'), 'LegajosPage debe restaurar ?qSalud=');
    assert.ok(htmlLegajos.includes('checked=""'), 'LegajosPage debe restaurar ?novedades=1');

    const htmlPases = render('/pases?corte=2026-12-31', React.createElement(PasesPage));
    assert.ok(htmlPases.includes('value="2026-12-31"'), 'PasesPage debe restaurar ?corte=');
  });
});
