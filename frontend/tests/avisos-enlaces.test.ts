import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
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

const renderizar = async (texto: string) => {
  const { TextoAviso } = await vite.ssrLoadModule('/src/components/avisos/TextoAviso.tsx');
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(TextoAviso, { texto })));
};

describe('Avisos — secciones mencionadas como enlaces', () => {
  it('convierte "Mi espacio → Mis cuotas" y "Mi espacio > Mis cuotas" en un enlace a Mis cuotas', async () => {
    const html = await renderizar(
      'Tu transferencia por $10.000,00 fue aprobada. Ya podés descargar tu recibo en Mi espacio → Mis cuotas.',
    );
    assert.match(html, /<a [^>]*href="\/mi-espacio\?tab=cuotas"[^>]*>Mi espacio → Mis cuotas<\/a>\./);
    assert.match(html, /^Tu transferencia por \$10\.000,00 fue aprobada\./);

    const html2 = await renderizar('Revisalos en Tesorería > Comprobantes.\nY en Mi espacio > Mi legajo.');
    assert.match(html2, /href="\/tesoreria\?sub=comprobantes"[^>]*>Tesorería &gt; Comprobantes<\/a>/);
    assert.match(html2, /href="\/mi-espacio\?tab=legajo"/);
  });

  it('enlaza solo la palabra de la sección en frases como "la sección Campamentos"', async () => {
    const html = await renderizar('Confirmalo desde la sección Campamentos de la app. Mirala en el Calendario de la app.');
    assert.match(html, /la sección <a [^>]*href="\/campamentos"[^>]*>Campamentos<\/a> de la app/);
    assert.match(html, /el <a [^>]*href="\/calendario"[^>]*>Calendario<\/a> de la app/);
  });

  it('deja igual un texto sin secciones conocidas', async () => {
    assert.equal(await renderizar('Reunión de padres el sábado.'), 'Reunión de padres el sábado.');
  });
});
