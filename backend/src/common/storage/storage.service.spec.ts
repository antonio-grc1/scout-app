import { BadRequestException, NotFoundException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LIMITE_IMAGEN_BYTES,
  LIMITE_PDF_BYTES,
  StorageService,
  sanitizarNombreArchivo,
  validarMagicBytes,
} from './storage.service.js';

describe('StorageService (Híbrido PostgreSQL / Cloudflare R2)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const crearPrisma = () => ({
    archivoAdjunto: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue({}),
    },
  });

  const pdfValidoB64 = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n').toString('base64');
  const pngValidoB64 = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]).toString('base64');

  it('valida magic bytes reales de JPEG, PNG, WebP y PDF', () => {
    expect(validarMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg')).toBe(true);
    expect(validarMagicBytes(Buffer.from('%PDF-1.7'), 'application/pdf')).toBe(true);
    expect(validarMagicBytes(Buffer.from('<html>script</html>'), 'application/pdf')).toBe(false);
    expect(validarMagicBytes(Buffer.from('not-a-png-file'), 'image/png')).toBe(false);
  });

  it('rechaza archivos disfrazados cuyos magic bytes no coinciden con el MIME', async () => {
    const prisma = crearPrisma();
    const service = new StorageService(prisma as any);

    await expect(
      service.guardarBase64({
        nombreOriginal: 'falso.pdf',
        mimeType: 'application/pdf',
        contenidoBase64: Buffer.from('<script>alert(1)</script>').toString('base64'),
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.archivoAdjunto.create).not.toHaveBeenCalled();
  });

  it('rechaza imágenes mayores al tope de 512 KB y guarda archivos válidos sanitizando el nombre', async () => {
    const prisma = crearPrisma();
    prisma.archivoAdjunto.create.mockImplementation(async ({ data }: any) => ({
      id: 42,
      nombreOriginal: data.nombreOriginal,
      mimeType: data.mimeType,
      tamanoBytes: data.tamanoBytes,
    }));
    const service = new StorageService(prisma as any);

    const pngEnorme = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.alloc(LIMITE_IMAGEN_BYTES + 100),
    ]).toString('base64');

    await expect(
      service.guardarBase64({
        nombreOriginal: 'gigante.png',
        mimeType: 'image/png',
        contenidoBase64: pngEnorme,
      }),
    ).rejects.toThrow(BadRequestException);

    const guardado = await service.guardarBase64({
      nombreOriginal: '../../comprobante\r\n"mal".pdf',
      mimeType: 'application/pdf',
      contenidoBase64: `data:application/pdf;base64,${pdfValidoB64}`,
      subidoPorId: 10,
    });
    expect(guardado.id).toBe(42);
    expect(guardado.nombreOriginal).not.toContain('/');
    expect(guardado.nombreOriginal).not.toContain('\n');
    expect(sanitizarNombreArchivo('foto pago.png')).toBe('foto pago.png');

    const imgGuardada = await service.guardarBase64({
      nombreOriginal: 'captura.png',
      mimeType: 'image/png',
      contenidoBase64: pngValidoB64,
    });
    expect(imgGuardada.mimeType).toBe('image/png');
  });

  it('obtener lanza NotFoundException cuando no existe el archivo', async () => {
    const prisma = crearPrisma();
    prisma.archivoAdjunto.findUnique.mockResolvedValueOnce(null);
    const service = new StorageService(prisma as any);

    await expect(service.obtener(999)).rejects.toThrow(NotFoundException);
  });

  it('usa R2/S3 cuando STORAGE_* está configurado, admite PDF > 2 MB con permitirPdfGrande y borra en bucket', async () => {
    vi.stubEnv('STORAGE_ENDPOINT', 'https://acc.r2.cloudflarestorage.com');
    vi.stubEnv('STORAGE_BUCKET', 'scout-files');
    vi.stubEnv('STORAGE_ACCESS_KEY', 'AKIA1');
    vi.stubEnv('STORAGE_SECRET_KEY', 'SEC1');
    vi.stubEnv('STORAGE_REGION', 'auto');

    const pdf3Mb = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(LIMITE_PDF_BYTES + 1024)]);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200 }) // PUT
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        arrayBuffer: async () => pdf3Mb.buffer.slice(pdf3Mb.byteOffset, pdf3Mb.byteOffset + pdf3Mb.byteLength),
      }) // GET
      .mockResolvedValueOnce({ ok: true, status: 204 }); // DELETE
    vi.stubGlobal('fetch', fetchMock);

    const prisma = crearPrisma();
    prisma.archivoAdjunto.create.mockImplementation(async ({ data }: any) => ({
      id: 77,
      nombreOriginal: data.nombreOriginal,
      mimeType: data.mimeType,
      tamanoBytes: data.tamanoBytes,
    }));

    const service = new StorageService(prisma as any);
    expect(service.esStorageExternoActivo()).toBe(true);

    const guardado = await service.guardarBuffer({
      nombreOriginal: 'cancionero.pdf',
      mimeType: 'application/pdf',
      contenido: pdf3Mb,
      subidoPorId: 5,
      permitirPdfGrande: true,
    });
    expect(guardado.id).toBe(77);
    const dataCreate = prisma.archivoAdjunto.create.mock.calls[0][0].data;
    expect(dataCreate.contenido).toBeNull();
    expect(dataCreate.storageKey).toMatch(/^archivos\/\d{4}\/\d{2}\/.+-cancionero\.pdf$/);

    prisma.archivoAdjunto.findUnique.mockResolvedValue({
      id: 77,
      nombreOriginal: 'cancionero.pdf',
      mimeType: 'application/pdf',
      tamanoBytes: pdf3Mb.length,
      contenido: null,
      storageKey: dataCreate.storageKey,
    });

    const obtenido = await service.obtener(77);
    expect(obtenido.contenido.length).toBe(pdf3Mb.length);

    await service.eliminar(77);
    expect(prisma.archivoAdjunto.delete).toHaveBeenCalledWith({ where: { id: 77 } });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('limpiarHuerfanos elimina archivos sin referencias', async () => {
    const prisma = crearPrisma();
    prisma.archivoAdjunto.findMany.mockResolvedValueOnce([{ id: 10 }, { id: 11 }]);
    prisma.archivoAdjunto.findUnique.mockResolvedValue({ storageKey: null });
    const service = new StorageService(prisma as any);

    const res = await service.limpiarHuerfanos(24);
    expect(res).toEqual({ eliminados: 2 });
    expect(prisma.archivoAdjunto.delete).toHaveBeenCalledWith({ where: { id: 10 } });
    expect(prisma.archivoAdjunto.delete).toHaveBeenCalledWith({ where: { id: 11 } });
  });
});
