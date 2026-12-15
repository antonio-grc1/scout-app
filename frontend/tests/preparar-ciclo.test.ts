import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

describe('Preparación del ciclo siguiente', () => {
  let vite: ViteDevServer;
  before(async () => {
    vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
  });
  after(async () => {
    await vite.close();
  });

  it('el catálogo de respaldo ignora los documentos ya preparados para el año que viene', async () => {
    const { plantillasDelCicloMasReciente } = await vite.ssrLoadModule('/src/lib/formatters.ts');
    const lista = [
      { id: 1, cicloAnio: 2025 },
      { id: 2, cicloAnio: 2026 },
      { id: 3, cicloAnio: 2027 },
    ];
    const ids = (tope: number) =>
      plantillasDelCicloMasReciente(lista, tope).map((p: { id: number }) => p.id);
    assert.deepEqual(ids(2026), [2]);
    assert.deepEqual(ids(2027), [3]);
    assert.deepEqual(ids(2024), []);
  });

  it('ofrece el año que viene desde octubre, y el actual mientras esté vacío', async () => {
    const { obtenerCicloAPreparar } = await vite.ssrLoadModule('/src/store/cicloStore.ts');
    assert.equal(obtenerCicloAPreparar(false, new Date(2026, 8, 30)), null);
    assert.equal(obtenerCicloAPreparar(false, new Date(2026, 9, 1)), 2027);
    assert.equal(obtenerCicloAPreparar(false, new Date(2026, 11, 15)), 2027);
    assert.equal(obtenerCicloAPreparar(true, new Date(2027, 0, 5)), 2027);
    assert.equal(obtenerCicloAPreparar(false, new Date(2027, 0, 5)), null);
  });

  it('los moldes oficiales se corrigen solo si la plantilla es de otro ciclo', async () => {
    const { estampadoDinamicoPdf } = await vite.ssrLoadModule('/src/services/pdfGenerator.ts');
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = (async (url: string) =>
      new Response(fs.readFileSync(path.join(process.cwd(), 'public', String(url))))) as typeof fetch;
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const contar = async (molde: string, anioImpreso?: number) => {
      const bytes = await estampadoDinamicoPdf(
        { pdfBaseUrl: molde, campos: {}, ...(anioImpreso ? { anioImpreso } : {}) },
        {},
        'HASH-DE-PRUEBA',
        1,
        { blank: true },
      );
      const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes) }).promise;
      let total = 0;
      for (let i = 1; i <= doc.numPages; i += 1) {
        const { items } = await (await doc.getPage(i)).getTextContent();
        const viejos = items.filter((t: any) => /- 2026$/.test(t.str ?? '')) as any[];
        const nuevos = items.filter((t: any) => t.str === '2027') as any[];
        total += nuevos.length;
        if (anioImpreso) {
          // Cada año nuevo cae justo sobre el final del título viejo de la misma página.
          assert.equal(nuevos.length, viejos.length);
          viejos.forEach((v, k) => {
            const fin = v.transform[4] + v.width;
            assert.ok(Math.abs(nuevos[k].transform[4] + nuevos[k].width - fin) < 1);
            assert.ok(Math.abs(nuevos[k].transform[5] - v.transform[5]) < 1);
          });
        }
      }
      return total;
    };
    try {
      assert.equal(await contar('/pdf-templates/legajo_menores_2026_acroform.pdf'), 0);
      assert.equal(await contar('/pdf-templates/legajo_menores_2026_acroform.pdf', 2027), 4);
      assert.equal(await contar('/pdf-templates/legajo_mayores_2026_acroform.pdf', 2027), 3);
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  });
});
