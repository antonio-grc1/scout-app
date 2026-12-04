import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { StorageService } from '../common/storage/storage.service.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { LIMITE_FOTO_PERFIL_BYTES, SubirFotoPerfilSchema } from './miembros.dto.js';
import { MIEMBRO_SELECT, MiembrosService } from './miembros.service.js';

const actorUnidad: AuthUser = {
  sub: 88,
  dni: '88888888',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Scout',
      rol: 'Educador de Rama',
      alcance: 'UNIDAD',
      permisos: ['padron.ver', 'padron.editar'],
    },
  ],
};
const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 };
const alcanceGlobal: AlcanceAcceso = { tipo: 'GLOBAL' };

/** JPEG mínimo: alcanza con los bytes mágicos para la validación del almacenamiento. */
const JPEG_BASE64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]).toString('base64');

const dtoFoto = { mimeType: 'image/jpeg' as const, contenidoBase64: JPEG_BASE64 };

function crearPrisma(objetivo: { fotoArchivoId: number | null; alcanceRol?: string } | null) {
  const mock: any = {
    usuario: {
      findFirst: vi.fn().mockResolvedValue(
        objetivo
          ? {
              id: 10,
              fotoArchivoId: objetivo.fotoArchivoId,
              asignaciones: [{ rol: { alcancePorDefecto: objetivo.alcanceRol ?? 'PROPIO' } }],
            }
          : null,
      ),
      findUnique: vi.fn().mockResolvedValue(objetivo ? { fotoArchivoId: objetivo.fotoArchivoId } : null),
      update: vi.fn().mockResolvedValue({}),
    },
    archivoAdjunto: {
      create: vi.fn().mockResolvedValue({ id: 500, nombreOriginal: 'foto', mimeType: 'image/jpeg', tamanoBytes: 10 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      delete: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (cb: any) => cb(mock)),
  };
  return mock;
}

function crearServicio(prisma: any) {
  const storage = new StorageService(prisma);
  return { service: new MiembrosService(prisma, undefined, undefined, storage), storage };
}

describe('MiembrosService - Foto de perfil', () => {
  it('MIEMBRO_SELECT expone el id de la foto para versionar su URL', () => {
    expect(MIEMBRO_SELECT.fotoArchivoId).toBe(true);
  });

  it('el DTO valida la imagen y no pide confirmar ninguna autorización', () => {
    expect(SubirFotoPerfilSchema.safeParse(dtoFoto).success).toBe(true);
    // Clientes viejos que todavía mandan el campo siguen funcionando (se descarta).
    const conCampoViejo = SubirFotoPerfilSchema.safeParse({ ...dtoFoto, confirmaAutorizacion: true });
    expect(conCampoViejo.success && !('confirmaAutorizacion' in conCampoViejo.data)).toBe(true);
    expect(SubirFotoPerfilSchema.safeParse({ ...dtoFoto, mimeType: 'application/pdf' }).success).toBe(false);
  });

  it('guarda la foto nueva, la asigna al miembro y borra la anterior', async () => {
    const prisma = crearPrisma({ fotoArchivoId: 7 });
    const { service } = crearServicio(prisma);

    const res = await service.subirFoto(actorUnidad, alcanceUnidad, 10, dtoFoto);

    expect(res).toEqual({ id: 10, fotoArchivoId: 500, tamanoBytes: 10 });
    expect(prisma.archivoAdjunto.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ mimeType: 'image/jpeg', subidoPorId: 88, nombreOriginal: 'foto-miembro-10.jpg' }),
      }),
    );
    expect(prisma.usuario.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { fotoArchivoId: 500 } });
    expect(prisma.archivoAdjunto.deleteMany).toHaveBeenCalledWith({ where: { id: 7 } });
  });

  it('busca al miembro dentro del alcance del actor', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    const { service } = crearServicio(prisma);

    await service.subirFoto(actorUnidad, alcanceUnidad, 10, dtoFoto);

    const where = prisma.usuario.findFirst.mock.calls[0][0].where;
    expect(where.AND[0]).toEqual({ id: 10 });
    expect(JSON.stringify(where.AND[1])).toContain('"unidadId":{"in":[1]}');
  });

  it('rechaza un miembro fuera del alcance sin guardar nada', async () => {
    const prisma = crearPrisma(null);
    const { service } = crearServicio(prisma);

    await expect(service.subirFoto(actorUnidad, alcanceUnidad, 10, dtoFoto)).rejects.toThrow(NotFoundException);
    expect(prisma.archivoAdjunto.create).not.toHaveBeenCalled();
  });

  it('un actor sin alcance global no cambia la foto de un usuario global', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null, alcanceRol: 'GLOBAL' });
    const { service } = crearServicio(prisma);

    await expect(service.subirFoto(actorUnidad, alcanceUnidad, 10, dtoFoto)).rejects.toThrow(ForbiddenException);
    expect(prisma.archivoAdjunto.create).not.toHaveBeenCalled();
  });

  it('un educador no cambia la foto de alguien de su unidad con más permisos', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 30,
      asignaciones: [
        {
          unidadId: 1,
          rol: {
            alcancePorDefecto: 'UNIDAD',
            tipoMiembro: 'EDUCADOR',
            permisos: [{ alcance: 'UNIDAD', permiso: { clave: 'roles.editar' } }],
          },
        },
      ],
    });
    const { service } = crearServicio(prisma);

    await expect(service.subirFoto(actorUnidad, alcanceUnidad, 30, dtoFoto)).rejects.toThrow(ForbiddenException);
    expect(prisma.archivoAdjunto.create).not.toHaveBeenCalled();
  });

  it('un usuario global puede cambiar su propia foto con alcance de unidad', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null, alcanceRol: 'GLOBAL' });
    prisma.usuario.findFirst.mockResolvedValueOnce({ id: 88, asignaciones: [{ rol: { alcancePorDefecto: 'GLOBAL' } }] });
    const { service } = crearServicio(prisma);

    await expect(service.subirFoto(actorUnidad, alcanceUnidad, 88, dtoFoto)).resolves.toMatchObject({ id: 88 });
  });

  it('rechaza una foto más pesada que el tope de perfil', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    const { service } = crearServicio(prisma);
    const grande = Buffer.alloc(LIMITE_FOTO_PERFIL_BYTES + 1);
    grande.set([0xff, 0xd8, 0xff], 0);

    await expect(
      service.subirFoto(actorUnidad, alcanceGlobal, 10, { ...dtoFoto, contenidoBase64: grande.toString('base64') }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('rechaza contenido que no es una imagen aunque declare image/jpeg', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    const { service } = crearServicio(prisma);

    await expect(
      service.subirFoto(actorUnidad, alcanceGlobal, 10, {
        ...dtoFoto,
        contenidoBase64: Buffer.from('%PDF-1.4 no es foto').toString('base64'),
      }),
    ).rejects.toThrow(/no coincide con el formato/);
  });

  it('si falla la asignación, borra el archivo recién guardado', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    prisma.usuario.update.mockRejectedValueOnce(new Error('falla de base'));
    const { service } = crearServicio(prisma);

    await expect(service.subirFoto(actorUnidad, alcanceGlobal, 10, dtoFoto)).rejects.toThrow('falla de base');
    expect(prisma.archivoAdjunto.delete).toHaveBeenCalledWith({ where: { id: 500 } });
  });

  it('quitar la foto deja el miembro sin foto y borra el archivo', async () => {
    const prisma = crearPrisma({ fotoArchivoId: 7 });
    const { service } = crearServicio(prisma);

    await expect(service.eliminarFoto(actorUnidad, alcanceUnidad, 10)).resolves.toEqual({ id: 10, fotoArchivoId: null });
    expect(prisma.usuario.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { fotoArchivoId: null } });
    expect(prisma.archivoAdjunto.deleteMany).toHaveBeenCalledWith({ where: { id: 7 } });
  });

  it('quitar la foto de un miembro sin foto no toca nada', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    const { service } = crearServicio(prisma);

    await service.eliminarFoto(actorUnidad, alcanceUnidad, 10);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
    expect(prisma.archivoAdjunto.deleteMany).not.toHaveBeenCalled();
  });

  it('obtener la foto responde 404 si el miembro no tiene foto o está fuera del alcance', async () => {
    const prisma = crearPrisma({ fotoArchivoId: null });
    const { service } = crearServicio(prisma);
    await expect(service.obtenerFoto(alcanceUnidad, 10)).rejects.toThrow(NotFoundException);

    prisma.usuario.findFirst.mockResolvedValueOnce(null);
    await expect(service.obtenerFoto(alcanceUnidad, 10)).rejects.toThrow(NotFoundException);
  });

  it('obtener la foto devuelve los bytes del archivo asignado', async () => {
    const prisma = crearPrisma({ fotoArchivoId: 7 });
    prisma.archivoAdjunto.findUnique.mockResolvedValue({
      id: 7,
      nombreOriginal: 'foto-miembro-10.jpg',
      mimeType: 'image/jpeg',
      tamanoBytes: 3,
      contenido: new Uint8Array([0xff, 0xd8, 0xff]),
    });
    const { service } = crearServicio(prisma);

    const archivo = await service.obtenerFoto({ tipo: 'PROPIO', usuarioId: 10 }, 10);
    expect(archivo).toMatchObject({ id: 7, mimeType: 'image/jpeg' });
    expect(prisma.usuario.findFirst.mock.calls[0][0].where.AND[1]).toEqual({ id: 10 });
  });
});
