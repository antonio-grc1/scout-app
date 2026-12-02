import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

describe('Comprobantes de transferencia — visor embebido mobile sin descarga', () => {
  it('esComprobantePdf identifica PDFs por MIME o extensión y separa imágenes', async () => {
    const { esComprobantePdf } = await vite.ssrLoadModule('/src/services/comprobantes.service.ts');

    assert.equal(esComprobantePdf({ mimeType: 'application/pdf', nombreOriginal: 'comp.pdf' }), true);
    assert.equal(esComprobantePdf({ mimeType: ' APPLICATION/PDF ', nombreOriginal: 'recibo' }), true);
    assert.equal(
      esComprobantePdf({ mimeType: 'application/octet-stream', nombreOriginal: 'comprobante.PDF' }),
      true,
    );
    assert.equal(esComprobantePdf({ mimeType: 'image/jpeg', nombreOriginal: 'captura.jpg' }), false);
    assert.equal(esComprobantePdf({ mimeType: 'image/png', nombreOriginal: 'captura.png' }), false);
    assert.equal(esComprobantePdf({ mimeType: 'image/webp', nombreOriginal: 'captura.webp' }), false);
  });

  it('asegurarMimeBlob conserva el tipo válido y repara blobs vacíos o octet-stream', async () => {
    const { asegurarMimeBlob } = await vite.ssrLoadModule('/src/services/comprobantes.service.ts');

    const pdfValido = new Blob(['%PDF-1.4'], { type: 'application/pdf' });
    assert.equal(asegurarMimeBlob(pdfValido, 'application/pdf'), pdfValido);

    const sinTipo = new Blob(['%PDF-1.4']);
    const reparadoPdf = asegurarMimeBlob(sinTipo, 'application/pdf');
    assert.equal(reparadoPdf.type, 'application/pdf');

    const octetImg = new Blob(['fake'], { type: 'application/octet-stream' });
    const reparadoImg = asegurarMimeBlob(octetImg, 'image/webp');
    assert.equal(reparadoImg.type, 'image/webp');
  });

  it('calcularAnchoPaginaPdf ajusta el ancho en cajones móviles angostos sin desbordar', async () => {
    const { calcularAnchoPaginaPdf } = await vite.ssrLoadModule('/src/components/PdfViewerModal.tsx');

    // En celulares de 320-360px el contenedor interno mide ~260-300px: no debe forzar 280px fijos
    assert.equal(calcularAnchoPaginaPdf(260, 1), 236);
    assert.equal(calcularAnchoPaginaPdf(280, 1), 256);
    assert.equal(calcularAnchoPaginaPdf(320, 1), 296);

    // Respeta zoom y tope en desktop
    assert.equal(calcularAnchoPaginaPdf(320, 1.5), 444);
    assert.equal(calcularAnchoPaginaPdf(1200, 1), 860);
    assert.equal(calcularAnchoPaginaPdf(1200, 2), 1720);
  });

  it('PanelComprobantesTesoreria renderiza PDFs con PdfViewerModal en canvas (sin iframe) y ofrece zoom/ampliar', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/components/tesoreria/PanelComprobantesTesoreria.tsx'),
      'utf8',
    );

    assert.equal(src.includes('<iframe'), false, 'No debe usar <iframe> para PDFs en mobile');
    assert.ok(src.includes('<PdfViewerModal'), 'Debe reutilizar PdfViewerModal para PDFs');
    assert.ok(src.includes('embedded={true}'), 'Debe montar PdfViewerModal en modo embebido');
    assert.ok(src.includes('blob={archivoBlob}'), 'Debe pasar el Blob directo al visor PDF');
    assert.ok(src.includes('allowFullscreen={true}'), 'El Drawer debe permitir pantalla completa');
    assert.ok(src.includes('setVistaAmpliada'), 'Debe ofrecer vista ampliada sin perder el formulario');
    assert.ok(src.includes('setZoomImagen'), 'Debe ofrecer controles de zoom para capturas de imagen');
  });
});
