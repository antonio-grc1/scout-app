import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';
import type { RecursoBibliotecaItem } from '../src/services/biblioteca.service.ts';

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

function crearRecursoMock(
  overrides: Partial<RecursoBibliotecaItem> & { id: number; titulo: string },
): RecursoBibliotecaItem {
  return {
    descripcion: null,
    categoria: 'OTRO',
    tipo: 'ARCHIVO',
    archivoId: null,
    urlExterna: null,
    unidadId: null,
    destinatarioTipo: 'TODOS',
    destacadoOffline: false,
    createdAt: '2026-06-01T12:00:00.000Z',
    updatedAt: '2026-06-01T12:00:00.000Z',
    archivo: null,
    unidad: null,
    creadoPor: { id: 1, nombre: 'Ana', apellido: 'Scout' },
    puedeEditar: false,
    ...overrides,
  };
}

describe('Biblioteca — cuadrícula de imágenes y claves de caché', () => {
  it('detecta imágenes válidas y las separa de PDFs y enlaces preservando el orden', async () => {
    const { esRecursoImagen, separarRecursosBiblioteca } = await vite.ssrLoadModule(
      '/src/services/biblioteca.service.ts',
    );

    const imgWebp = crearRecursoMock({
      id: 1,
      titulo: 'Mapa del campo',
      destacadoOffline: true,
      archivoId: 101,
      archivo: {
        id: 101,
        nombreOriginal: 'mapa.webp',
        mimeType: 'image/webp',
        tamanoBytes: 120_000,
      },
    });
    const pdf = crearRecursoMock({
      id: 2,
      titulo: 'Reglamento',
      archivoId: 102,
      archivo: {
        id: 102,
        nombreOriginal: 'reglamento.pdf',
        mimeType: 'application/pdf',
        tamanoBytes: 450_000,
      },
    });
    const enlace = crearRecursoMock({
      id: 3,
      titulo: 'Carpeta Drive',
      tipo: 'ENLACE',
      urlExterna: 'https://drive.google.com/carpeta',
    });
    const imgJpg = crearRecursoMock({
      id: 4,
      titulo: 'Lista de equipo',
      archivoId: 104,
      archivo: {
        id: 104,
        nombreOriginal: 'equipo.jpg',
        mimeType: 'image/jpeg',
        tamanoBytes: 85_000,
      },
    });
    const archivoSinMeta = crearRecursoMock({
      id: 5,
      titulo: 'Archivo huérfano',
      tipo: 'ARCHIVO',
      archivo: null,
    });

    assert.equal(esRecursoImagen(imgWebp), true);
    assert.equal(esRecursoImagen(imgJpg), true);
    assert.equal(esRecursoImagen(pdf), false);
    assert.equal(esRecursoImagen(enlace), false);
    assert.equal(esRecursoImagen(archivoSinMeta), false);

    const { imagenes, documentos } = separarRecursosBiblioteca([
      imgWebp,
      pdf,
      enlace,
      imgJpg,
      archivoSinMeta,
    ]);

    assert.deepEqual(
      imagenes.map((r: RecursoBibliotecaItem) => r.id),
      [1, 4],
    );
    assert.deepEqual(
      documentos.map((r: RecursoBibliotecaItem) => r.id),
      [2, 3, 5],
    );
  });

  it('genera claves de caché aisladas por usuario, recurso y archivoId (sin prefijo biblioteca)', async () => {
    const { bibliotecaArchivoBlobQueryKey } = await vite.ssrLoadModule(
      '/src/services/biblioteca.service.ts',
    );

    const k1 = bibliotecaArchivoBlobQueryKey(7, 10, 500);
    const k2 = bibliotecaArchivoBlobQueryKey(7, 10, 501);
    const kOtroUsuario = bibliotecaArchivoBlobQueryKey(8, 10, 500);
    const kSinUsuario = bibliotecaArchivoBlobQueryKey(undefined, 10, 500);

    // No debe empezar con 'biblioteca' para que invalidarBibliotecaQueries no refetchée todas las miniaturas
    assert.notEqual(k1[0], 'biblioteca');
    assert.deepEqual(k1, ['biblioteca-archivo-blob', 7, 10, 500]);
    assert.notDeepEqual(k1, k2);
    assert.notDeepEqual(k1, kOtroUsuario);
    assert.deepEqual(kSinUsuario, ['biblioteca-archivo-blob', null, 10, 500]);
  });
});
