import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  codificarKeyS3,
  firmarRequestS3,
  s3DeleteObject,
  s3GetObject,
  s3PutObject,
  type ConfigS3,
} from './s3-sigv4.util.js';

const CONFIG: ConfigS3 = {
  endpoint: 'https://acc123.r2.cloudflarestorage.com',
  bucket: 'scout-archivos',
  accessKey: 'AKIAEXAMPLE',
  secretKey: 'SECRETEXAMPLE',
  region: 'auto',
};

describe('s3-sigv4.util', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('codifica segmentos de key según RFC 3986 conservando slashes', () => {
    expect(codificarKeyS3('/archivos/2026/12/mi archivo (1).pdf')).toBe(
      'archivos/2026/12/mi%20archivo%20%281%29.pdf',
    );
  });

  it('firma requests AWS4-HMAC-SHA256 con headers requeridos y URL path-style', () => {
    const { url, headers } = firmarRequestS3({
      config: CONFIG,
      method: 'PUT',
      key: 'archivos/2026/12/doc.pdf',
      body: Buffer.from('%PDF-1.4'),
      contentType: 'application/pdf',
      ahora: new Date('2026-12-21T12:00:00.000Z'),
    });

    expect(url).toBe('https://acc123.r2.cloudflarestorage.com/scout-archivos/archivos/2026/12/doc.pdf');
    expect(headers['x-amz-date']).toBe('20261221T120000Z');
    expect(headers['x-amz-content-sha256']).toMatch(/^[0-9a-f]{64}$/);
    expect(headers.Authorization).toContain('AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20261221/auto/s3/aws4_request');
    expect(headers.Authorization).toContain('SignedHeaders=host;x-amz-content-sha256;x-amz-date');
    expect(headers['Content-Type']).toBe('application/pdf');
  });

  it('ejecuta put, get y delete tolerando 404 en delete', async () => {
    const pdfBuf = Buffer.from('contenido-pdf');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => pdfBuf.buffer.slice(pdfBuf.byteOffset, pdfBuf.byteOffset + pdfBuf.byteLength),
      })
      .mockResolvedValueOnce({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      s3PutObject(CONFIG, 'a/b.pdf', Buffer.from('contenido-pdf'), 'application/pdf'),
    ).resolves.toBeUndefined();
    const descargado = await s3GetObject(CONFIG, 'a/b.pdf');
    expect(descargado.toString()).toBe('contenido-pdf');
    await expect(s3DeleteObject(CONFIG, 'a/b.pdf')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
