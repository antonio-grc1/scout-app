/**
 * Foto de perfil de los miembros: URL versionada, encuadre (zoom + desplazamiento) y recorte
 * cuadrado en el navegador antes de subirla.
 */

const rawApiUrl = import.meta.env?.VITE_API_URL?.trim();
const API_BASE = rawApiUrl ? `${rawApiUrl.replace(/\/$/, '')}/api` : '/api';

/** Lado del recorte final en px: alcanza para mostrarla nítida a 128 px en pantallas 3x. */
export const LADO_FOTO_PERFIL = 400;
/** Objetivo en el cliente (el servidor acepta hasta 200 KB). */
export const MAX_BYTES_FOTO_PERFIL = 150 * 1024;
export const ZOOM_MINIMO = 1;
export const ZOOM_MAXIMO = 3;

/**
 * URL de la foto. El `v` es el id del archivo: cambia con cada foto nueva, así el navegador
 * puede guardarla en caché sin vencimiento y nunca muestra una foto vieja.
 */
export function urlFotoMiembro(miembroId: number, fotoArchivoId: number | null | undefined): string | null {
  if (!fotoArchivoId) return null;
  return `${API_BASE}/miembros/${miembroId}/foto?v=${fotoArchivoId}`;
}

/**
 * Encuadre elegido por el usuario. `x`/`y` desplazan el centro de la imagen, medidos en
 * fracciones del lado del recuadro (0 = centrada); `zoom` 1 = la imagen apenas cubre el recuadro.
 */
export interface EncuadreFoto {
  zoom: number;
  x: number;
  y: number;
}

export const ENCUADRE_INICIAL: EncuadreFoto = { zoom: 1, x: 0, y: 0 };

/** Máximo desplazamiento permitido en cada eje para que la imagen siempre cubra el recuadro. */
export function limitesDesplazamiento(ancho: number, alto: number, zoom: number): { x: number; y: number } {
  const lado = Math.min(ancho, alto) / zoom;
  return {
    x: Math.max(0, (ancho / lado - 1) / 2),
    y: Math.max(0, (alto / lado - 1) / 2),
  };
}

export function ajustarEncuadre(ancho: number, alto: number, e: EncuadreFoto): EncuadreFoto {
  const zoom = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, e.zoom));
  const lim = limitesDesplazamiento(ancho, alto, zoom);
  return {
    zoom,
    x: Math.min(lim.x, Math.max(-lim.x, e.x)),
    y: Math.min(lim.y, Math.max(-lim.y, e.y)),
  };
}

/** Cuadrado de la imagen original (en px de la imagen) que corresponde al encuadre. */
export function calcularRecorte(
  ancho: number,
  alto: number,
  encuadre: EncuadreFoto,
): { sx: number; sy: number; lado: number } {
  const e = ajustarEncuadre(ancho, alto, encuadre);
  const lado = Math.min(ancho, alto) / e.zoom;
  return {
    sx: ancho / 2 - e.x * lado - lado / 2,
    sy: alto / 2 - e.y * lado - lado / 2,
    lado,
  };
}

/** Posición y tamaño (en px del recuadro de vista previa) con que se dibuja la imagen. */
export function estiloVistaPrevia(
  ancho: number,
  alto: number,
  encuadre: EncuadreFoto,
  ladoVista: number,
): { left: number; top: number; width: number; height: number } {
  const e = ajustarEncuadre(ancho, alto, encuadre);
  const escala = (ladoVista / Math.min(ancho, alto)) * e.zoom;
  const width = ancho * escala;
  const height = alto * escala;
  return {
    left: ladoVista / 2 + e.x * ladoVista - width / 2,
    top: ladoVista / 2 + e.y * ladoVista - height / 2,
    width,
    height,
  };
}

export function cargarImagenDeArchivo(file: File): Promise<HTMLImageElement> {
  if (file.type && !file.type.startsWith('image/')) {
    return Promise.reject(new Error('Elegí una imagen (JPG, PNG o WebP).'));
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('No se pudo abrir la imagen. Probá con una foto JPG o PNG.'));
    };
    img.src = url;
  });
}

function canvasABlob(canvas: HTMLCanvasElement, mime: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, calidad));
}

function blobABase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const r = typeof reader.result === 'string' ? reader.result : '';
      const i = r.indexOf(',');
      resolve(i >= 0 ? r.slice(i + 1) : r);
    };
    reader.onerror = () => reject(new Error('No se pudo leer la foto.'));
    reader.readAsDataURL(blob);
  });
}

export interface FotoPerfilPreparada {
  mimeType: 'image/webp' | 'image/jpeg';
  contenidoBase64: string;
  tamanoBytes: number;
}

/** Recorta el cuadrado elegido, lo lleva a 400×400 y lo comprime (WebP, o JPEG si el navegador no sabe WebP). */
export async function prepararFotoPerfil(img: HTMLImageElement, encuadre: EncuadreFoto): Promise<FotoPerfilPreparada> {
  const ancho = img.naturalWidth || img.width;
  const alto = img.naturalHeight || img.height;
  const { sx, sy, lado } = calcularRecorte(ancho, alto, encuadre);
  const destino = Math.min(LADO_FOTO_PERFIL, Math.round(lado));

  const canvas = document.createElement('canvas');
  canvas.width = destino;
  canvas.height = destino;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('El navegador no pudo procesar la foto.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, lado, lado, 0, 0, destino, destino);

  let mejor: { blob: Blob; mime: 'image/webp' | 'image/jpeg' } | null = null;
  for (const calidad of [0.85, 0.75, 0.6, 0.45]) {
    let blob = await canvasABlob(canvas, 'image/webp', calidad);
    let mime: 'image/webp' | 'image/jpeg' = 'image/webp';
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasABlob(canvas, 'image/jpeg', calidad);
      mime = 'image/jpeg';
    }
    if (!blob) continue;
    if (!mejor || blob.size < mejor.blob.size) mejor = { blob, mime };
    if (blob.size <= MAX_BYTES_FOTO_PERFIL) break;
  }
  if (!mejor) throw new Error('No se pudo comprimir la foto.');

  return {
    mimeType: mejor.mime,
    contenidoBase64: await blobABase64(mejor.blob),
    tamanoBytes: mejor.blob.size,
  };
}

/** Días que el cartel de Inicio "Sumá tu foto de perfil" queda oculto tras tocar "Ahora no". */
export const DIAS_POSPONER_FOTO = 14;

/** true si la persona tocó "Ahora no" (marca de tiempo guardada) hace menos de DIAS_POSPONER_FOTO días. */
export function fotoPerfilPospuesta(valorGuardado: string | null, ahora = Date.now()): boolean {
  const desde = Number(valorGuardado);
  if (!valorGuardado || !Number.isFinite(desde)) return false;
  const transcurrido = ahora - desde;
  return transcurrido >= 0 && transcurrido < DIAS_POSPONER_FOTO * 24 * 60 * 60 * 1000;
}
