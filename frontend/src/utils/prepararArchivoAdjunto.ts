export type MimeAdjunto = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export interface ArchivoAdjuntoPreparado {
  nombreOriginal: string;
  mimeType: MimeAdjunto;
  tamanoBytes: number;
  contenidoBase64: string;
  fueComprimida: boolean;
}

export interface ArchivoBinarioPreparado {
  nombreOriginal: string;
  mimeType: MimeAdjunto;
  tamanoBytes: number;
  blob: Blob;
  fueComprimida: boolean;
}

export const MAX_BYTES_IMAGEN_OBJETIVO = 400 * 1024; // 400 KB objetivo en cliente
export const MAX_BYTES_IMAGEN_DURO = 512 * 1024; // 512 KB tope del servidor
export const MAX_BYTES_PDF = 2 * 1024 * 1024; // 2 MB

export function formatearTamanoArchivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}

function blobABase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(blob);
  });
}

function cargarImagen(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo abrir la imagen. Probá con otro archivo JPG, PNG o WebP.'));
    };
    img.src = url;
  });
}

function canvasABlob(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  calidad: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, calidad);
  });
}

async function comprimirImagen(file: File): Promise<{ blob: Blob; mime: 'image/webp' | 'image/jpeg' }> {
  const img = await cargarImagen(file);
  const intentos = [
    { maxLado: 1600, calidad: 0.82 },
    { maxLado: 1400, calidad: 0.72 },
    { maxLado: 1200, calidad: 0.6 },
    { maxLado: 960, calidad: 0.5 },
  ];

  let mejorBlob: Blob | null = null;
  let mejorMime: 'image/webp' | 'image/jpeg' = 'image/jpeg';

  for (const { maxLado, calidad } of intentos) {
    const escala = Math.min(1, maxLado / Math.max(img.width, img.height, 1));
    const ancho = Math.max(1, Math.round(img.width * escala));
    const alto = Math.max(1, Math.round(img.height * escala));

    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('El navegador no pudo procesar la imagen.');
    ctx.drawImage(img, 0, 0, ancho, alto);

    let blob = await canvasABlob(canvas, 'image/webp', calidad);
    let mime: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasABlob(canvas, 'image/jpeg', calidad);
      mime = 'image/jpeg';
    }
    if (!blob) continue;

    if (!mejorBlob || blob.size < mejorBlob.size) {
      mejorBlob = blob;
      mejorMime = mime;
    }
    if (blob.size <= MAX_BYTES_IMAGEN_OBJETIVO) {
      return { blob, mime };
    }
  }

  if (!mejorBlob) {
    throw new Error('No se pudo comprimir la imagen seleccionada.');
  }
  return { blob: mejorBlob, mime: mejorMime };
}

/**
 * Valida y prepara un archivo (imagen o PDF) para subirlo al servidor.
 * Las imágenes se comprimen automáticamente en el navegador para quedar <= 400 KB.
 */
export async function prepararArchivoAdjunto(file: File): Promise<ArchivoAdjuntoPreparado> {
  const tipo = (file.type || '').toLowerCase();

  if (tipo === 'application/pdf') {
    if (file.size === 0) {
      throw new Error('El archivo PDF está vacío.');
    }
    if (file.size > MAX_BYTES_PDF) {
      throw new Error(
        `El PDF supera el máximo de 2 MB (pesa ${formatearTamanoArchivo(file.size)}).`,
      );
    }
    const contenidoBase64 = await blobABase64(file);
    return {
      nombreOriginal: file.name || 'comprobante.pdf',
      mimeType: 'application/pdf',
      tamanoBytes: file.size,
      contenidoBase64,
      fueComprimida: false,
    };
  }

  if (tipo === 'image/jpeg' || tipo === 'image/png' || tipo === 'image/webp') {
    if (file.size === 0) {
      throw new Error('La imagen está vacía.');
    }
    if (file.size <= MAX_BYTES_IMAGEN_OBJETIVO) {
      const contenidoBase64 = await blobABase64(file);
      return {
        nombreOriginal: file.name || 'comprobante.jpg',
        mimeType: tipo,
        tamanoBytes: file.size,
        contenidoBase64,
        fueComprimida: false,
      };
    }

    const { blob, mime } = await comprimirImagen(file);
    if (blob.size > MAX_BYTES_IMAGEN_DURO) {
      throw new Error(
        `La imagen sigue pesando demasiado tras comprimirla (${formatearTamanoArchivo(blob.size)}). Sacá una captura más liviana.`,
      );
    }
    const contenidoBase64 = await blobABase64(blob);
    const ext = mime === 'image/webp' ? 'webp' : 'jpg';
    const base = (file.name || 'comprobante').replace(/\.[^.]+$/, '');
    return {
      nombreOriginal: `${base}.${ext}`,
      mimeType: mime,
      tamanoBytes: blob.size,
      contenidoBase64,
      fueComprimida: true,
    };
  }

  throw new Error('Formato no soportado. Subí una foto (JPG, PNG, WebP) o un PDF.');
}

/**
 * Valida y prepara un archivo (imagen o PDF) como Blob binario para subir por multipart/form-data
 * sin convertirlo a base64 (ideal para PDFs grandes de hasta 15 MB con Cloudflare R2).
 */
export async function prepararArchivoBinario(
  file: File,
  opciones?: { maxBytesPdf?: number },
): Promise<ArchivoBinarioPreparado> {
  const tipo = (file.type || '').toLowerCase();
  const maxBytesPdf = opciones?.maxBytesPdf ?? MAX_BYTES_PDF;

  if (tipo === 'application/pdf') {
    if (file.size === 0) {
      throw new Error('El archivo PDF está vacío.');
    }
    if (file.size > maxBytesPdf) {
      const mb = Math.round(maxBytesPdf / (1024 * 1024));
      throw new Error(
        `El PDF supera el máximo de ${mb} MB (pesa ${formatearTamanoArchivo(file.size)}).`,
      );
    }
    return {
      nombreOriginal: file.name || 'documento.pdf',
      mimeType: 'application/pdf',
      tamanoBytes: file.size,
      blob: file,
      fueComprimida: false,
    };
  }

  if (tipo === 'image/jpeg' || tipo === 'image/png' || tipo === 'image/webp') {
    if (file.size === 0) {
      throw new Error('La imagen está vacía.');
    }
    if (file.size <= MAX_BYTES_IMAGEN_OBJETIVO) {
      return {
        nombreOriginal: file.name || 'imagen.jpg',
        mimeType: tipo,
        tamanoBytes: file.size,
        blob: file,
        fueComprimida: false,
      };
    }

    const { blob, mime } = await comprimirImagen(file);
    if (blob.size > MAX_BYTES_IMAGEN_DURO) {
      throw new Error(
        `La imagen sigue pesando demasiado tras comprimirla (${formatearTamanoArchivo(blob.size)}). Sacá una captura más liviana.`,
      );
    }
    const ext = mime === 'image/webp' ? 'webp' : 'jpg';
    const base = (file.name || 'imagen').replace(/\.[^.]+$/, '');
    return {
      nombreOriginal: `${base}.${ext}`,
      mimeType: mime,
      tamanoBytes: blob.size,
      blob,
      fueComprimida: true,
    };
  }

  throw new Error('Formato no soportado. Subí una foto (JPG, PNG, WebP) o un PDF.');
}
