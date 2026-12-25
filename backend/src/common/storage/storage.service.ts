import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  s3DeleteObject,
  s3GetObject,
  s3PutObject,
  type ConfigS3,
} from './s3-sigv4.util.js';

export const MIMES_ADJUNTOS_PERMITIDOS = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type MimeAdjuntoPermitido = (typeof MIMES_ADJUNTOS_PERMITIDOS)[number];

export const LIMITE_IMAGEN_BYTES = 512 * 1024; // 512 KB (el navegador comprime a <= 400 KB)
export const LIMITE_PDF_BYTES = 2 * 1024 * 1024; // 2 MB (fallback PostgreSQL)
export const LIMITE_PDF_R2_BYTES = 15 * 1024 * 1024; // 15 MB (cuando Cloudflare R2/S3 está activo)

export interface GuardarArchivoBase64Input {
  nombreOriginal: string;
  mimeType: string;
  contenidoBase64: string;
  subidoPorId?: number | null;
  mimesPermitidos?: readonly MimeAdjuntoPermitido[];
  maxBytesImagen?: number;
  maxBytesPdf?: number;
  permitirPdfGrande?: boolean;
}

export interface GuardarArchivoBufferInput {
  nombreOriginal: string;
  mimeType: string;
  contenido: Buffer;
  subidoPorId?: number | null;
  mimesPermitidos?: readonly MimeAdjuntoPermitido[];
  maxBytesImagen?: number;
  maxBytesPdf?: number;
  permitirPdfGrande?: boolean;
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

function slugParaKeyS3(nombreSeguro: string): string {
  return (
    nombreSeguro
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || 'archivo'
  );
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
 * Servicio híbrido de almacenamiento:
 * - Si están configuradas las variables STORAGE_* (Cloudflare R2 / S3 compatible), guarda los
 *   bytes en el bucket externo y mantiene solo metadata + storageKey en PostgreSQL (PDF hasta 15 MB).
 * - Si no están configuradas, usa PostgreSQL Bytes (fallback seguro, PDF hasta 2 MB).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(private readonly prisma: PrismaService) {}

  obtenerConfigS3(): ConfigS3 | null {
    const endpoint = process.env.STORAGE_ENDPOINT?.trim();
    const bucket = process.env.STORAGE_BUCKET?.trim();
    const accessKey = process.env.STORAGE_ACCESS_KEY?.trim();
    const secretKey = process.env.STORAGE_SECRET_KEY?.trim();
    const region = process.env.STORAGE_REGION?.trim() || 'auto';

    if (!endpoint || !bucket || !accessKey || !secretKey) {
      return null;
    }
    return { endpoint, bucket, accessKey, secretKey, region };
  }

  esStorageExternoActivo(): boolean {
    return this.obtenerConfigS3() !== null;
  }

  obtenerLimitePdfBytes(): number {
    return this.esStorageExternoActivo() ? LIMITE_PDF_R2_BYTES : LIMITE_PDF_BYTES;
  }

  async guardarBuffer(input: GuardarArchivoBufferInput): Promise<ArchivoGuardadoResumen> {
    const permitidos = input.mimesPermitidos ?? MIMES_ADJUNTOS_PERMITIDOS;
    const mime = input.mimeType.trim().toLowerCase() as MimeAdjuntoPermitido;
    if (!(permitidos as readonly string[]).includes(mime)) {
      throw new BadRequestException(
        'Formato de archivo no permitido. Usá JPG, PNG, WebP o PDF.',
      );
    }

    const buffer = input.contenido;
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('El archivo está vacío.');
    }

    const esPdf = mime === 'application/pdf';
    const limitePdfDefault =
      input.permitirPdfGrande && this.esStorageExternoActivo()
        ? LIMITE_PDF_R2_BYTES
        : LIMITE_PDF_BYTES;
    const limite = esPdf
      ? (input.maxBytesPdf ?? limitePdfDefault)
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
    const configS3 = this.obtenerConfigS3();

    if (configS3) {
      const ahora = new Date();
      const anio = ahora.getUTCFullYear();
      const mes = String(ahora.getUTCMonth() + 1).padStart(2, '0');
      const storageKey = `archivos/${anio}/${mes}/${randomUUID()}-${slugParaKeyS3(nombreSeguro)}`;

      await s3PutObject(configS3, storageKey, buffer, mime);

      try {
        return await this.prisma.archivoAdjunto.create({
          data: {
            nombreOriginal: nombreSeguro,
            mimeType: mime,
            tamanoBytes: buffer.length,
            contenido: null,
            storageKey,
            subidoPorId: input.subidoPorId ?? null,
          },
          select: {
            id: true,
            nombreOriginal: true,
            mimeType: true,
            tamanoBytes: true,
          },
        });
      } catch (err) {
        await s3DeleteObject(configS3, storageKey).catch((e: unknown) => {
          this.logger.warn(
            `No se pudo limpiar objeto R2 tras error en BD (${storageKey}): ${(e as Error).message}`,
          );
        });
        throw err;
      }
    }

    const bytes = new Uint8Array(
      buffer.buffer,
      buffer.byteOffset,
      buffer.byteLength,
    ) as Uint8Array<ArrayBuffer>;

    return this.prisma.archivoAdjunto.create({
      data: {
        nombreOriginal: nombreSeguro,
        mimeType: mime,
        tamanoBytes: buffer.length,
        contenido: bytes,
        storageKey: null,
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

  async guardarBase64(input: GuardarArchivoBase64Input): Promise<ArchivoGuardadoResumen> {
    const sinPrefijo = input.contenidoBase64
      .trim()
      .replace(/^data:[^;]+;base64,/i, '')
      .replace(/\s+/g, '');

    if (!sinPrefijo || !/^[A-Za-z0-9+/]+={0,2}$/.test(sinPrefijo)) {
      throw new BadRequestException('El contenido del archivo está dañado o no es base64 válido.');
    }

    const buffer = Buffer.from(sinPrefijo, 'base64');
    return this.guardarBuffer({
      nombreOriginal: input.nombreOriginal,
      mimeType: input.mimeType,
      contenido: buffer,
      subidoPorId: input.subidoPorId,
      mimesPermitidos: input.mimesPermitidos,
      maxBytesImagen: input.maxBytesImagen,
      maxBytesPdf: input.maxBytesPdf,
      permitirPdfGrande: input.permitirPdfGrande,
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

    if (archivo.storageKey) {
      const configS3 = this.obtenerConfigS3();
      if (!configS3) {
        throw new ServiceUnavailableException(
          'El almacenamiento externo no está configurado para recuperar este archivo.',
        );
      }
      const contenido = await s3GetObject(configS3, archivo.storageKey);
      return {
        id: archivo.id,
        nombreOriginal: archivo.nombreOriginal,
        mimeType: archivo.mimeType,
        tamanoBytes: archivo.tamanoBytes,
        contenido,
      };
    }

    if (!archivo.contenido) {
      throw new NotFoundException('Contenido del archivo no disponible');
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
    const existente = await this.prisma.archivoAdjunto
      ?.findUnique?.({
        where: { id: archivoId },
        select: { storageKey: true },
      })
      ?.catch?.(() => null);

    let eliminadoEnDb = false;
    if (typeof this.prisma.archivoAdjunto?.delete === 'function') {
      try {
        await this.prisma.archivoAdjunto.delete({ where: { id: archivoId } });
        eliminadoEnDb = true;
      } catch {
        // Si la fila sigue referenciada o no existe, no borrar el objeto externo.
      }
    }

    if (eliminadoEnDb && existente?.storageKey) {
      const configS3 = this.obtenerConfigS3();
      if (configS3) {
        await s3DeleteObject(configS3, existente.storageKey).catch((e: unknown) => {
          this.logger.warn(
            `No se pudo eliminar objeto externo (${existente.storageKey}): ${(e as Error).message}`,
          );
        });
      }
    }
  }

  /** Elimina archivos sin referencias creados hace más de `antiguedadHoras` (tandas de hasta 200). */
  async limpiarHuerfanos(antiguedadHoras = 24): Promise<{ eliminados: number }> {
    if (typeof this.prisma.archivoAdjunto?.findMany !== 'function') {
      return { eliminados: 0 };
    }
    const limite = new Date(Date.now() - antiguedadHoras * 60 * 60 * 1000);
    const huerfanos = await this.prisma.archivoAdjunto.findMany({
      where: {
        createdAt: { lt: limite },
        comprobantes: { none: {} },
        recursosBiblioteca: { none: {} },
        fotoDeUsuario: null,
        comprobanteDeGasto: null,
        documentoEducador: null,
      },
      select: { id: true },
      take: 200,
    });
    for (const h of huerfanos) {
      await this.eliminar(h.id);
    }
    return { eliminados: huerfanos.length };
  }
}
