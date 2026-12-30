import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AlcanceRol, DestinatarioAvisoTipo, EstadoEncuesta } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { EncuestasService } from './encuestas.service.js';

const ACTOR_PROTAGONISTA: AuthUser = {
  sub: 30,
  dni: '40111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 2,
      unidadNombre: 'Manada',
      rol: 'Protagonista',
      alcance: AlcanceRol.PROPIO,
      permisos: ['avisos.ver'],
    },
  ],
};

const ACTOR_EDUCADOR_U2: AuthUser = {
  sub: 12,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 2,
      unidadNombre: 'Manada',
      rol: 'Educador',
      alcance: AlcanceRol.UNIDAD,
      permisos: ['avisos.ver', 'avisos.editar'],
    },
  ],
};

const ALCANCE_UNIDAD_2: AlcanceAcceso = {
  tipo: 'UNIDAD',
  unidadIds: [2],
  usuarioIdPropio: 12,
};

function crearPrismaMock() {
  const prisma: any = {
    usuario: {
      findUnique: vi.fn().mockResolvedValue({
        tipoMiembro: 'PROTAGONISTA',
        asignaciones: [{ unidadId: 2 }],
      }),
    },
    unidadOrganizativa: {
      findUnique: vi.fn().mockResolvedValue({ id: 2 }),
    },
    encuesta: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    encuestaVoto: {
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
      create: vi.fn(),
    },
  };
  prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
  return prisma;
}

describe('EncuestasService', () => {
  it('impide que un rol UNIDAD cree una encuesta para todo el grupo', async () => {
    const prisma = crearPrismaMock();
    const service = new EncuestasService(prisma);

    await expect(
      service.crear(ACTOR_EDUCADOR_U2, ALCANCE_UNIDAD_2, {
        titulo: '¿Qué día hacemos el fogón?',
        unidadId: null,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        permiteMultiples: false,
        anonima: false,
        opciones: ['Sábado', 'Domingo'],
        notificarAviso: false,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rechaza votar en una encuesta cerrada o vencida', async () => {
    const prisma = crearPrismaMock();
    prisma.encuesta.findUnique.mockResolvedValue({
      id: 1,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      estado: EstadoEncuesta.CERRADA,
      fechaCierre: null,
      opciones: [{ id: 10, texto: 'Sí', orden: 0 }],
    });
    const service = new EncuestasService(prisma);

    await expect(
      service.votar(ACTOR_PROTAGONISTA, 1, { opcionesIds: [10] }),
    ).rejects.toThrow(BadRequestException);

    prisma.encuesta.findUnique.mockResolvedValue({
      id: 2,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: new Date('2020-01-01T00:00:00.000Z'),
      opciones: [{ id: 10, texto: 'Sí', orden: 0 }],
    });

    await expect(
      service.votar(ACTOR_PROTAGONISTA, 2, { opcionesIds: [10] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza elegir más de una opción cuando permiteMultiples es false', async () => {
    const prisma = crearPrismaMock();
    prisma.encuesta.findUnique.mockResolvedValue({
      id: 3,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      opciones: [
        { id: 10, texto: 'Opción A', orden: 0 },
        { id: 11, texto: 'Opción B', orden: 1 },
      ],
    });
    const service = new EncuestasService(prisma);

    await expect(
      service.votar(ACTOR_PROTAGONISTA, 3, { opcionesIds: [10, 11] }),
    ).rejects.toThrow(BadRequestException);
  });

  it('impide votar a un usuario de otra unidad o tipo de destinatario no elegible', async () => {
    const prisma = crearPrismaMock();
    prisma.encuesta.findUnique.mockResolvedValue({
      id: 4,
      unidadId: 5,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      opciones: [{ id: 10, texto: 'Sí', orden: 0 }],
    });
    const service = new EncuestasService(prisma);

    await expect(
      service.votar(ACTOR_PROTAGONISTA, 4, { opcionesIds: [10] }),
    ).rejects.toThrow(ForbiddenException);

    prisma.encuesta.findUnique.mockResolvedValue({
      id: 5,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.EDUCADORES,
      permiteMultiples: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      opciones: [{ id: 10, texto: 'Sí', orden: 0 }],
    });

    await expect(
      service.votar(ACTOR_PROTAGONISTA, 5, { opcionesIds: [10] }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('oculta votantes en encuestas anónimas incluso para gestores y los muestra en no anónimas', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValue({
      tipoMiembro: 'EDUCADOR',
      asignaciones: [{ unidadId: 2 }],
    });
    const base = {
      titulo: 'Menú campamento',
      descripcion: null,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      creadoPorId: 12,
      createdAt: new Date(),
      updatedAt: new Date(),
      opciones: [
        { id: 1, texto: 'Fideos', orden: 0 },
        { id: 2, texto: 'Polenta', orden: 1 },
      ],
      votos: [
        {
          opcionId: 1,
          usuarioId: 30,
          usuario: { id: 30, nombre: 'Ana', apellido: 'Pérez' },
        },
      ],
    };
    prisma.encuesta.findMany.mockResolvedValue([
      { ...base, id: 10, anonima: true },
      { ...base, id: 11, anonima: false },
    ]);

    const service = new EncuestasService(prisma);
    const lista = await service.listar(ACTOR_EDUCADOR_U2, { estado: 'TODAS' });

    const anon = lista.find((e) => e.id === 10);
    const nominal = lista.find((e) => e.id === 11);

    expect(anon?.opciones[0]).not.toHaveProperty('votantes');
    expect(nominal?.opciones[0]).toHaveProperty('votantes', [
      { id: 30, nombre: 'Ana', apellido: 'Pérez' },
    ]);
  });

  it('reemplaza el voto anterior dentro de una transacción', async () => {
    const prisma = crearPrismaMock();
    const enc = {
      id: 7,
      titulo: 'Horario',
      descripcion: null,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      permiteMultiples: false,
      anonima: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      creadoPorId: 12,
      createdAt: new Date(),
      updatedAt: new Date(),
      opciones: [
        { id: 10, texto: '14:00', orden: 0 },
        { id: 11, texto: '15:00', orden: 1 },
      ],
      votos: [{ opcionId: 11, usuarioId: 30 }],
    };
    prisma.encuesta.findUnique.mockResolvedValue(enc);

    const service = new EncuestasService(prisma);
    const res = await service.votar(ACTOR_PROTAGONISTA, 7, { opcionesIds: [11] });

    expect(prisma.encuestaVoto.deleteMany).toHaveBeenCalledWith({
      where: { encuestaId: 7, usuarioId: 30 },
    });
    expect(prisma.encuestaVoto.createMany).toHaveBeenCalledWith({
      data: [{ encuestaId: 7, opcionId: 11, usuarioId: 30 }],
    });
    expect(res.misOpcionesIds).toEqual([11]);
    expect(res.totalVotantes).toBe(1);
  });

  it('permite votar a un ADULTO_RESPONSABLE en encuestas PROTAGONISTAS de la unidad de su hijo', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValue({
      tipoMiembro: 'EDUCADOR',
      vinculoFamiliar: 'ADULTO_RESPONSABLE',
      grupoFamiliarId: 50,
      asignaciones: [],
    });
    prisma.usuario.findMany = vi.fn().mockResolvedValue([
      { asignaciones: [{ unidadId: 2 }] },
    ]);
    prisma.encuesta.findUnique.mockResolvedValue({
      id: 9,
      titulo: 'Salida de Rama',
      descripcion: null,
      unidadId: 2,
      destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
      permiteMultiples: false,
      anonima: false,
      estado: EstadoEncuesta.ABIERTA,
      fechaCierre: null,
      creadoPorId: 12,
      createdAt: new Date(),
      updatedAt: new Date(),
      opciones: [{ id: 10, texto: 'Sí', orden: 0 }],
      votos: [{ opcionId: 10, usuarioId: 30 }],
    });

    const service = new EncuestasService(prisma);
    const res = await service.votar(ACTOR_PROTAGONISTA, 9, { opcionesIds: [10] });
    expect(res.misOpcionesIds).toEqual([10]);
  });
});
