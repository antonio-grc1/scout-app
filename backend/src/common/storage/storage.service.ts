import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

export const MIMES_ADJUNTOS_PERMITIDOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type MimeAdjuntoPermitido = (typeof MIMES_ADJUNTOS_PERMITIDOS)[number];

export const LIMITE_IMAGEN_BYTES = 512 * 1024; // 512 KB (el navegador comprime a <= 400 KB)
export const LIMITE_PDF_BYTES = 2 * 1024 * 1024; // 2 MB

export interface GuardarArchivoBase64Input {
  nombreOriginal: string;
  mimeType: string;
  contenidoBase64: string;
  subidoPorId?: number | null;
  mimesPermitidos?: readonly MimeAdjuntoPermitido[];
  maxBytesImagen?: number;
  maxBytesPdf?: number;
}

export interface ArchivoGuardadoResumen {
  id: number;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
}

export function sanitizarNombreArchivo(nombre: string): string {
  const limpio = nombre
    .replace(/[\r\n\t\0]/g, '')
    .replace(/[/\\:"*?<>|]/g, '_')
    .trim()
    .slice(0, 200);
  return limpio || 'archivo';
}

export function validarMagicBytes(buffer: Buffer, mimeType: MimeAdjuntoPermitido): boolean {
  if (buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
}

/**
 * Servicio de almacenamiento de archivos (Opción A: PostgreSQL Bytes con validación estricta).
 * Centralizado para compartir entre Comprobantes de Transferencia y Biblioteca de Recursos.
 */
@Injectable()
export class StorageService {
  constructor(private readonly prisma: PrismaService) {}

  async guardarBase64(input: GuardarArchivoBase64Input): Promise<ArchivoGuardadoResumen> {
    const permitidos = input.mimesPermitidos ?? MIMES_ADJUNTOS_PERMITIDOS;
    const mime = input.mimeType.trim().toLowerCase() as MimeAdjuntoPermitido;
    if (!(permitidos as readonly string[]).includes(mime)) {
      throw new BadRequestException(
        'Formato de archivo no permitido. Usá JPG, PNG, WebP o PDF.',
      );
    }

    const sinPrefijo = input.contenidoBase64
      .trim()
      .replace(/^data:[^;]+;base64,/i, '')
      .replace(/\s+/g, '');

    if (!sinPrefijo || !/^[A-Za-z0-9+/]+={0,2}$/.test(sinPrefijo)) {
      throw new BadRequestException('El contenido del archivo está dañado o no es base64 válido.');
    }

    const buffer = Buffer.from(sinPrefijo, 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('El archivo está vacío.');
    }

    const esPdf = mime === 'application/pdf';
    const limite = esPdf
      ? (input.maxBytesPdf ?? LIMITE_PDF_BYTES)
      : (input.maxBytesImagen ?? LIMITE_IMAGEN_BYTES);
    if (buffer.length > limite) {
      const limiteTexto = esPdf
        ? `${Math.round(limite / (1024 * 1024))} MB`
        : `${Math.round(limite / 1024)} KB`;
      throw new BadRequestException(
        `El archivo supera el tamaño máximo permitido (${limiteTexto}).`,
      );
    }

    if (!validarMagicBytes(buffer, mime)) {
      throw new BadRequestException(
        'El contenido del archivo no coincide con el formato declarado.',
      );
    }

    const nombreSeguro = sanitizarNombreArchivo(input.nombreOriginal);
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) as Uint8Array<ArrayBuffer>;

    return this.prisma.archivoAdjunto.create({
      data: {
        nombreOriginal: nombreSeguro,
        mimeType: mime,
        tamanoBytes: buffer.length,
        contenido: bytes,
        subidoPorId: input.subidoPorId ?? null,
      },
      select: {
        id: true,
        nombreOriginal: true,
        mimeType: true,
        tamanoBytes: true,
      },
    });
  }

  async obtener(archivoId: number): Promise<{
    id: number;
    nombreOriginal: string;
    mimeType: string;
    tamanoBytes: number;
    contenido: Buffer;
  }> {
    const archivo = await this.prisma.archivoAdjunto.findUnique({
      where: { id: archivoId },
    });
    if (!archivo) {
      throw new NotFoundException('Archivo no encontrado');
    }
    return {
      id: archivo.id,
      nombreOriginal: archivo.nombreOriginal,
      mimeType: archivo.mimeType,
      tamanoBytes: archivo.tamanoBytes,
      contenido: Buffer.from(archivo.contenido),
    };
  }

  async eliminar(archivoId: number): Promise<void> {
    await this.prisma.archivoAdjunto.delete({ where: { id: archivoId } }).catch(() => undefined);
  }
}
