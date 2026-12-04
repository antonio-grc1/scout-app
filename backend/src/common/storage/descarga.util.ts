import type { Response } from 'express';

export interface ArchivoParaEnviar {
  nombreOriginal?: string | null;
  mimeType: string;
  tamanoBytes: number;
  contenido: Buffer | Uint8Array;
}

/**
 * Valor de `Content-Disposition` válido para cualquier nombre. Node rechaza el encabezado si tiene
 * caracteres fuera de Latin-1 ("—", comillas tipográficas, emojis, tildes descompuestas de iOS) y
 * la descarga terminaba en 500. Va un nombre ASCII de respaldo y el nombre real en `filename*`
 * (RFC 6266 / RFC 5987), que los navegadores prefieren.
 */
export function contentDispositionInline(nombre: string | null | undefined): string {
  const original = (nombre ?? '').replace(/[\r\n\t\0]/g, '').trim() || 'archivo';
  const ascii =
    original
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7e]/g, '_')
      .replace(/["\\]/g, '_')
      .trim() || 'archivo';
  const codificado = encodeURIComponent(original.normalize('NFC')).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="${ascii}"; filename*=UTF-8''${codificado}`;
}

/**
 * Envía un archivo subido por usuarios para verlo en el navegador. Además del nombre seguro, aísla
 * el contenido: si alguien abre la URL directo, un PDF o imagen maliciosos no ejecutan scripts ni
 * cargan nada en el origen de la API (`sandbox`), y el navegador no adivina otro tipo (`nosniff`).
 * La app los pide por XHR como Blob, así que estos encabezados no cambian cómo se ven ahí.
 */
export function enviarArchivoInline(res: Response, archivo: ArchivoParaEnviar): void {
  res.setHeader('Content-Type', archivo.mimeType);
  res.setHeader('Content-Length', String(archivo.tamanoBytes));
  res.setHeader('Content-Disposition', contentDispositionInline(archivo.nombreOriginal));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(archivo.contenido);
}
