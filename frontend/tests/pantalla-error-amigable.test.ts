import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let mod: typeof import('../src/components/ErrorBoundary');

before(async () => {
  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
  mod = (await vite.ssrLoadModule('/src/components/ErrorBoundary.tsx')) as typeof mod;
});

after(async () => {
  await vite?.close();
});

describe('PantallaErrorAmigable y RutaErrorElement', () => {
  it('App.tsx registra errorElement con RutaErrorElement en createBrowserRouter', () => {
    const fuenteApp = fs.readFileSync(
      path.resolve(process.cwd(), 'src/App.tsx'),
      'utf8',
    );
    assert.match(
      fuenteApp,
      /createBrowserRouter\([\s\S]*?errorElement:\s*<RutaErrorElement\s*\/>/,
    );
  });

  it('clasificarErrorPantalla categoriza actualización, sin conexión e inesperado correctamente', () => {
    assert.equal(
      mod.clasificarErrorPantalla(new Error('Failed to fetch dynamically imported module')),
      'actualizacion',
    );
    assert.equal(
      mod.clasificarErrorPantalla(new Error('Loading chunk 42 failed')),
      'actualizacion',
    );
    assert.equal(
      mod.clasificarErrorPantalla(new Error('Failed to fetch')),
      'sin_conexion',
    );
    assert.equal(
      mod.clasificarErrorPantalla(new Error('Minified React error #185')),
      'inesperado',
    );
  });

  it('renderiza mensajes amigables sin jerga técnica ni pantallas por defecto del router', () => {
    const inesperado = renderToStaticMarkup(
      React.createElement(mod.PantallaErrorAmigable, {
        tipo: 'inesperado',
        onReintentar: () => {},
      }),
    );
    assert.match(inesperado, /Algo salió mal al mostrar esta pantalla/);
    assert.match(inesperado, /Reintentar/);
    assert.match(inesperado, /Ir al inicio/);
    assert.match(inesperado, /Recargar página/);
    assert.doesNotMatch(inesperado, /Minified React error/i);
    assert.doesNotMatch(inesperado, /Hey developer/i);

    const actualizacion = renderToStaticMarkup(
      React.createElement(mod.PantallaErrorAmigable, {
        tipo: 'actualizacion',
        onReintentar: () => {},
      }),
    );
    assert.match(actualizacion, /Hay una versión nueva disponible/);
    assert.doesNotMatch(actualizacion, /Reintentar/);
    assert.match(actualizacion, /Ir al inicio/);
    assert.match(actualizacion, /Recargar página/);

    const noEncontrado = renderToStaticMarkup(
      React.createElement(mod.PantallaErrorAmigable, {
        tipo: 'no_encontrado',
      }),
    );
    assert.match(noEncontrado, /No encontramos esta página/);
    assert.match(noEncontrado, /Ir al inicio/);
    assert.match(noEncontrado, /Recargar página/);
  });
});
