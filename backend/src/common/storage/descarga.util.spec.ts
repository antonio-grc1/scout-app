import { validateHeaderValue } from 'node:http';
import { describe, expect, it, vi } from 'vitest';
import { contentDispositionInline, enviarArchivoInline } from './descarga.util.js';

describe('contentDispositionInline', () => {
  it.each([
    'Comprobante — junio.pdf',
    '“transferencia”.pdf',
    'recibo 🎉.png',
    'Cuota de mayo.pdf'.normalize('NFD'),
    'a"b\\c.pdf',
  ])('arma un encabezado que Node acepta para %s', (nombre) => {
    const valor = contentDispositionInline(nombre);
    expect(() => validateHeaderValue('Content-Disposition', valor)).not.toThrow();
  });

  it('manda un nombre ASCII de respaldo y el nombre real codificado en filename*', () => {
    expect(contentDispositionInline('Año — 1.pdf')).toBe(
      `inline; filename="Ano _ 1.pdf"; filename*=UTF-8''A%C3%B1o%20%E2%80%94%201.pdf`,
    );
  });

  it('sin nombre usa "archivo"', () => {
    expect(contentDispositionInline(null)).toBe(`inline; filename="archivo"; filename*=UTF-8''archivo`);
  });
});

describe('enviarArchivoInline', () => {
  it('aísla el contenido con CSP sandbox y nosniff', () => {
    const res = { setHeader: vi.fn(), send: vi.fn() };
    enviarArchivoInline(res as never, {
      nombreOriginal: 'x.pdf',
      mimeType: 'application/pdf',
      tamanoBytes: 3,
      contenido: Buffer.from('abc'),
    });
    expect(res.setHeader).toHaveBeenCalledWith('Content-Security-Policy', "default-src 'none'; sandbox");
    expect(res.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
    expect(res.send).toHaveBeenCalledWith(Buffer.from('abc'));
  });
});
