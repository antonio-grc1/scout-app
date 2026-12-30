import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EstadoPreinscripcion } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  PreinscripcionesService,
  calcularEdadAlCorte30Junio,
} from './preinscripciones.service.js';

const ACTOR_GLOBAL: AuthUser = {
  sub: 1,
  dni: '20111222',
  requiereCambioClave: false,
  asignaciones: [],
};

const ALCANCE_GLOBAL: AlcanceAcceso = { tipo: 'GLOBAL' };
const ALCANCE_UNIDAD_2: AlcanceAcceso = {
  tipo: 'UNIDAD',
  unidadIds: [2],
  usuarioIdPropio: 12,
};
const ALCANCE_PROPIO: AlcanceAcceso = { tipo: 'PROPIO', usuarioId: 30 };

function crearMocks() {
  const prisma: any = {
    rama: {
      findMany: vi.fn().mockResolvedValue([
        { id: 1, nombre: 'Lobatos', edadMinima: 7, edadMaxima: 10, ordenProgresion: 1 },
        { id: 2, nombre: 'Scouts', edadMinima: 11, edadMaxima: 14, ordenProgresion: 2 },
      ]),
    },
    unidadOrganizativa: {
      findFirst: vi.fn().mockResolvedValue({ id: 2 }),
    },
    preinscripcion: {
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      delete: vi.fn(),
    },
    asignacionMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  const miembros: any = {
    crear: vi.fn().mockResolvedValue({
      id: 777,
      dni: '50111222',
      nombre: 'Sofía',
      apellido: 'Díaz',
      claveTemporal: 'Temp1234!',
    }),
  };
  return { prisma, miembros };
}

describe('PreinscripcionesService', () => {
  it('calcula correctamente la edad al corte del 30 de junio', () => {
    expect(calcularEdadAlCorte30Junio(new Date('2016-06-30T00:00:00.000Z'), 2026)).toBe(10);
    expect(calcularEdadAlCorte30Junio(new Date('2016-07-01T00:00:00.000Z'), 2026)).toBe(9);
  });

  it('ignora silenciosamente envíos con el campo honeypot completo', async () => {
    const { prisma, miembros } = crearMocks();
    const service = new PreinscripcionesService(prisma, miembros);

    const res = await service.crearPublica({
      nombre: 'Bot',
      apellido: 'Spam',
      fechaNacimiento: '2016-03-10',
      nombreResponsable: 'Bot Resp',
      telefonoContacto: '1155551111',
      sitioWeb: 'https://spam.example',
    });

    expect(res).toEqual({ id: 0, recibido: true, ramaSugeridaNombre: null });
    expect(prisma.preinscripcion.create).not.toHaveBeenCalled();
  });

  it('sugiere rama y unidad automáticamente según la edad al corte', async () => {
    const { prisma, miembros } = crearMocks();
    prisma.preinscripcion.create.mockResolvedValue({
      id: 5,
      nombre: 'Sofía',
      apellido: 'Díaz',
      nombreResponsable: 'Marta',
      telefonoContacto: '1155552222',
    });
    const service = new PreinscripcionesService(prisma, miembros);

    const res = await service.crearPublica({
      nombre: 'Sofía',
      apellido: 'Díaz',
      fechaNacimiento: '2016-05-01',
      nombreResponsable: 'Marta',
      telefonoContacto: '1155552222',
    });

    expect(res.ramaSugeridaNombre).toBe('Lobatos');
    expect(prisma.preinscripcion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ramaSugeridaId: 1,
          unidadSugeridaId: 2,
          estado: EstadoPreinscripcion.NUEVA,
        }),
      }),
    );
  });

  it('bloquea listado a PROPIO y acceso a otra unidad para UNIDAD', async () => {
    const { prisma, miembros } = crearMocks();
    const service = new PreinscripcionesService(prisma, miembros);

    await expect(service.listar(ALCANCE_PROPIO, {})).rejects.toThrow(ForbiddenException);
    await expect(service.listar(ALCANCE_UNIDAD_2, { unidadId: 9 })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('convierte una pre-inscripción en miembro y rechaza doble conversión', async () => {
    const { prisma, miembros } = crearMocks();
    prisma.preinscripcion.findUnique.mockResolvedValueOnce({
      id: 8,
      nombre: 'Sofía',
      apellido: 'Díaz',
      dni: null,
      fechaNacimiento: new Date('2016-05-01T00:00:00.000Z'),
      nombreResponsable: 'Marta',
      telefonoContacto: '1155552222',
      emailContacto: 'marta@test.com',
      observacionesFamilia: 'Sin alergias',
      unidadSugeridaId: 2,
      estado: EstadoPreinscripcion.CONTACTADA,
      usuarioCreadoId: null,
    });
    prisma.preinscripcion.update.mockResolvedValue({
      id: 8,
      estado: EstadoPreinscripcion.CONVERTIDA,
      usuarioCreadoId: 777,
    });
    const service = new PreinscripcionesService(prisma, miembros);

    const res = await service.convertirAMiembro(ACTOR_GLOBAL, ALCANCE_GLOBAL, 8, {
      dni: '50111222',
      unidadId: 2,
      rolId: 1,
    });

    expect(miembros.crear).toHaveBeenCalled();
    expect(res.miembro.id).toBe(777);
    expect(res.preinscripcion.estado).toBe(EstadoPreinscripcion.CONVERTIDA);

    prisma.preinscripcion.findUnique.mockResolvedValueOnce({
      id: 8,
      estado: EstadoPreinscripcion.CONVERTIDA,
      usuarioCreadoId: 777,
    });

    await expect(
      service.convertirAMiembro(ACTOR_GLOBAL, ALCANCE_GLOBAL, 8, {
        dni: '50111222',
        unidadId: 2,
        rolId: 1,
      }),
    ).rejects.toThrow(ConflictException);
  });
});
