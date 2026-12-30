import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { TipoDocumentoEducador } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  DocumentosEducadorService,
  calcularEstadoDocumento,
} from './documentos-educador.service.js';

const EDUCADOR: AuthUser = {
  sub: 12,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [],
};

const ALCANCE_UNIDAD_2: AlcanceAcceso = {
  tipo: 'UNIDAD',
  unidadIds: [2],
  usuarioIdPropio: 12,
};

function crearMocks() {
  const prisma: any = {
    usuario: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
    },
    documentoEducador: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  };
  const storage: any = {
    guardarBase64: vi.fn().mockResolvedValue({ id: 77 }),
    obtener: vi.fn(),
    eliminar: vi.fn().mockResolvedValue(undefined),
  };
  return { prisma, storage };
}

describe('calcularEstadoDocumento', () => {
  it('clasifica correctamente EN_TRAMITE, VENCIDO, POR_VENCER y VIGENTE', () => {
    expect(
      calcularEstadoDocumento(
        { enTramite: true, fechaVencimiento: new Date('2020-01-01T00:00:00.000Z') },
        '2026-05-01',
      ),
    ).toEqual({ estadoCalculado: 'EN_TRAMITE', diasRestantes: null });

    expect(
      calcularEstadoDocumento(
        { enTramite: false, fechaVencimiento: new Date('2026-04-25T00:00:00.000Z') },
        '2026-05-01',
      ),
    ).toEqual({ estadoCalculado: 'VENCIDO', diasRestantes: -6 });

    expect(
      calcularEstadoDocumento(
        { enTramite: false, fechaVencimiento: new Date('2026-05-20T00:00:00.000Z') },
        '2026-05-01',
      ),
    ).toEqual({ estadoCalculado: 'POR_VENCER', diasRestantes: 19 });

    expect(
      calcularEstadoDocumento(
        { enTramite: false, fechaVencimiento: new Date('2026-08-01T00:00:00.000Z') },
        '2026-05-01',
      ),
    ).toEqual({ estadoCalculado: 'VIGENTE', diasRestantes: 92 });
  });
});

describe('DocumentosEducadorService', () => {
  it('permite que un educador cargue su propio documento', async () => {
    const { prisma, storage } = crearMocks();
    prisma.usuario.findUnique.mockResolvedValue({
      id: 12,
      activo: true,
      tipoMiembro: 'EDUCADOR',
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.documentoEducador.create.mockResolvedValue({
      id: 1,
      usuarioId: 12,
      tipo: TipoDocumentoEducador.APTO_FISICO,
      titulo: 'Apto físico 2026',
      enTramite: false,
      fechaVencimiento: new Date('2028-06-01T00:00:00.000Z'),
      archivoId: null,
      archivo: null,
    });

    const service = new DocumentosEducadorService(prisma, storage);
    const res = await service.crear(EDUCADOR, ALCANCE_UNIDAD_2, {
      tipo: TipoDocumentoEducador.APTO_FISICO,
      titulo: 'Apto físico 2026',
      enTramite: false,
      fechaVencimiento: '2028-06-01',
    });

    expect(res.estadoCalculado).toBe('VIGENTE');
    expect(prisma.documentoEducador.create).toHaveBeenCalled();
  });

  it('impide cargar documentación para un protagonista o para un educador de otra unidad', async () => {
    const { prisma, storage } = crearMocks();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      activo: true,
      tipoMiembro: 'PROTAGONISTA',
      asignaciones: [{ unidadId: 2 }],
    });
    const service = new DocumentosEducadorService(prisma, storage);

    await expect(
      service.crear(EDUCADOR, ALCANCE_UNIDAD_2, {
        usuarioId: 50,
        tipo: TipoDocumentoEducador.ANTECEDENTES_PENALES,
        titulo: 'Certificado',
        enTramite: false,
      }),
    ).rejects.toThrow(BadRequestException);

    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 99,
      activo: true,
      tipoMiembro: 'EDUCADOR',
      asignaciones: [{ unidadId: 5 }],
    });

    await expect(
      service.crear(EDUCADOR, ALCANCE_UNIDAD_2, {
        usuarioId: 99,
        tipo: TipoDocumentoEducador.ANTECEDENTES_PENALES,
        titulo: 'Certificado',
        enTramite: false,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('impide a UNIDAD gestionar documentación de un usuario GLOBAL o un par y rechaza usuarios dados de baja', async () => {
    const { prisma, storage } = crearMocks();
    const actorUnidad: AuthUser = {
      sub: 12,
      dni: '30111222',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 2,
          unidadNombre: 'Scout',
          rol: 'Educador',
          tipoMiembro: 'EDUCADOR',
          alcance: 'UNIDAD',
          permisos: ['legajos.ver', 'legajos.editar'],
        },
      ],
    };
    const service = new DocumentosEducadorService(prisma, storage);

    // Usuario inactivo
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 30,
      activo: false,
      tipoMiembro: 'EDUCADOR',
      asignaciones: [{ unidadId: 2, rol: { alcancePorDefecto: 'UNIDAD', tipoMiembro: 'EDUCADOR', permisos: [] } }],
    });
    await expect(
      service.crear(actorUnidad, ALCANCE_UNIDAD_2, {
        usuarioId: 30,
        tipo: TipoDocumentoEducador.APTO_FISICO,
        titulo: 'Apto',
        enTramite: false,
      }),
    ).rejects.toThrow(BadRequestException);

    // Jefe global en misma unidad
    prisma.documentoEducador.findUnique.mockResolvedValueOnce({
      id: 5,
      usuarioId: 1,
      archivoId: 9,
      usuario: {
        id: 1,
        asignaciones: [
          {
            unidadId: 2,
            rol: {
              alcancePorDefecto: 'GLOBAL',
              tipoMiembro: 'EDUCADOR',
              permisos: [{ alcance: 'GLOBAL', permiso: { clave: 'legajos.editar' } }],
            },
          },
        ],
      },
    });
    await expect(service.obtenerArchivo(actorUnidad, ALCANCE_UNIDAD_2, 5)).rejects.toThrow(
      ForbiddenException,
    );

    // Par con permiso superior (p. ej. roles.editar)
    prisma.documentoEducador.findUnique.mockResolvedValueOnce({
      id: 6,
      usuarioId: 15,
      archivoId: 10,
      usuario: {
        id: 15,
        asignaciones: [
          {
            unidadId: 2,
            rol: {
              alcancePorDefecto: 'UNIDAD',
              tipoMiembro: 'EDUCADOR',
              permisos: [{ alcance: 'UNIDAD', permiso: { clave: 'padron.editar' } }],
            },
          },
        ],
      },
    });
    await expect(service.eliminar(actorUnidad, ALCANCE_UNIDAD_2, 6)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
