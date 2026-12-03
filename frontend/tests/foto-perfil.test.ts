import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer;
let foto: typeof import('../src/lib/fotoPerfil.ts');

before(async () => {
  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
  foto = (await vite.ssrLoadModule('/src/lib/fotoPerfil.ts')) as typeof foto;
});

after(async () => {
  await vite?.close();
});

describe('Foto de perfil', () => {
  it('la URL lleva el id del archivo como versión, y no hay URL sin foto', () => {
    assert.equal(foto.urlFotoMiembro(12, 345), '/api/miembros/12/foto?v=345');
    assert.equal(foto.urlFotoMiembro(12, null), null);
    assert.equal(foto.urlFotoMiembro(12, undefined), null);
  });

  it('sin mover ni acercar, recorta el cuadrado central de una foto vertical', () => {
    const r = foto.calcularRecorte(1000, 1500, foto.ENCUADRE_INICIAL);
    assert.deepEqual(r, { sx: 0, sy: 250, lado: 1000 });
  });

  it('con zoom 2 recorta un cuadrado de la mitad del lado, centrado', () => {
    const r = foto.calcularRecorte(1000, 1000, { zoom: 2, x: 0, y: 0 });
    assert.deepEqual(r, { sx: 250, sy: 250, lado: 500 });
  });

  it('arrastrar la foto hacia abajo muestra la parte de arriba (la cara), sin salirse de la imagen', () => {
    const arriba = foto.calcularRecorte(1000, 1500, { zoom: 1, x: 0, y: 10 });
    assert.deepEqual(arriba, { sx: 0, sy: 0, lado: 1000 });
    const abajo = foto.calcularRecorte(1000, 1500, { zoom: 1, x: 0, y: -10 });
    assert.deepEqual(abajo, { sx: 0, sy: 500, lado: 1000 });
  });

  it('el zoom queda entre 1 y 3 y el desplazamiento se ajusta al nuevo zoom', () => {
    const e = foto.ajustarEncuadre(1000, 1000, { zoom: 10, x: 5, y: -5 });
    assert.equal(e.zoom, 3);
    assert.equal(e.x, 1);
    assert.equal(e.y, -1);
    assert.equal(foto.ajustarEncuadre(1000, 1000, { zoom: 0.2, x: 0.3, y: 0 }).zoom, 1);
    assert.equal(foto.ajustarEncuadre(1000, 1000, { zoom: 0.2, x: 0.3, y: 0 }).x, 0);
  });

  it('la vista previa dibuja la imagen cubriendo el recuadro en la misma posición que el recorte', () => {
    const e = { zoom: 1.5, x: 0.1, y: -0.2 };
    const v = foto.estiloVistaPrevia(1200, 800, e, 256);
    const r = foto.calcularRecorte(1200, 800, e);
    const escala = v.width / 1200;
    // El borde superior izquierdo del recuadro cae sobre (sx, sy) de la imagen original.
    assert.ok(Math.abs(-v.left / escala - r.sx) < 1e-6);
    assert.ok(Math.abs(-v.top / escala - r.sy) < 1e-6);
    assert.ok(Math.abs(256 / escala - r.lado) < 1e-6);
    assert.ok(v.left <= 0 && v.top <= 0 && v.left + v.width >= 256 && v.top + v.height >= 256);
  });
});

describe('fotoPerfilPospuesta (cartel de Inicio "Ahora no")', () => {
  const DIA = 24 * 60 * 60 * 1000;
  const ahora = Date.UTC(2026, 11, 3);

  it('sin marca guardada o con basura, el cartel se muestra', () => {
    assert.equal(foto.fotoPerfilPospuesta(null, ahora), false);
    assert.equal(foto.fotoPerfilPospuesta('', ahora), false);
    assert.equal(foto.fotoPerfilPospuesta('no-es-fecha', ahora), false);
  });

  it('queda oculto durante DIAS_POSPONER_FOTO días y vuelve después', () => {
    assert.equal(foto.fotoPerfilPospuesta(String(ahora - DIA), ahora), true);
    assert.equal(
      foto.fotoPerfilPospuesta(String(ahora - (foto.DIAS_POSPONER_FOTO * DIA - 1)), ahora),
      true,
    );
    assert.equal(foto.fotoPerfilPospuesta(String(ahora - foto.DIAS_POSPONER_FOTO * DIA), ahora), false);
  });

  it('una marca en el futuro (reloj cambiado) no lo oculta para siempre', () => {
    assert.equal(foto.fotoPerfilPospuesta(String(ahora + 365 * DIA), ahora), false);
  });
});
