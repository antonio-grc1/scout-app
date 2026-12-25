import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  EstadoElementoInventario,
  EstadoNecesidadInventario,
  PrioridadNecesidadInventario,
  TipoNecesidadInventario,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { InventarioService } from './inventario.service.js';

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
const ALCANCE_PROPIO: AlcanceAcceso = { tipo: 'PROPIO', usuarioId: 12 };

function crearPrismaMock() {
  return {
    unidadOrganizativa: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue({ id: 2 }),
    },
    elementoInventario: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    necesidadInventario: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  } as any;
}

describe('InventarioService', () => {
  it('permite a un educador UNIDAD ver y editar inventario del Grupo (unidadId = null)', async () => {
    const prisma = crearPrismaMock();
    prisma.elementoInventario.create.mockResolvedValue({ id: 1, unidadId: null, nombre: 'Carpa 6p' });
    prisma.elementoInventario.findUnique.mockResolvedValue({ id: 1, unidadId: null });
    prisma.elementoInventario.update.mockResolvedValue({ id: 1, unidadId: null, cantidad: 4 });
    prisma.elementoInventario.delete.mockResolvedValue({});

    const service = new InventarioService(prisma);

    await service.listarElementos(ALCANCE_UNIDAD_2, { ambito: 'GRUPO' });
    expect(prisma.elementoInventario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ unidadId: null }) }),
    );

    await service.crearElemento(EDUCADOR, ALCANCE_UNIDAD_2, {
      unidadId: null,
      nombre: 'Carpa 6p',
      categoria: 'Carpas y Refugios',
      cantidad: 3,
      estado: EstadoElementoInventario.DISPONIBLE,
    });
    expect(prisma.elementoInventario.create).toHaveBeenCalled();

    await service.actualizarElemento(ALCANCE_UNIDAD_2, 1, { cantidad: 4 });
    expect(prisma.elementoInventario.update).toHaveBeenCalled();

    await service.eliminarElemento(ALCANCE_UNIDAD_2, 1);
    expect(prisma.elementoInventario.delete).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it('bloquea a un educador UNIDAD ver, crear, editar o borrar inventario de otra sección', async () => {
    const prisma = crearPrismaMock();
    prisma.elementoInventario.findUnique.mockResolvedValue({ id: 50, unidadId: 5 });
    const service = new InventarioService(prisma);

    await expect(service.listarElementos(ALCANCE_UNIDAD_2, { unidadId: 5 })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.crearElemento(EDUCADOR, ALCANCE_UNIDAD_2, {
        unidadId: 5,
        nombre: 'Olla',
        categoria: 'Cocina',
        cantidad: 1,
        estado: EstadoElementoInventario.DISPONIBLE,
      }),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.actualizarElemento(ALCANCE_UNIDAD_2, 50, { cantidad: 2 })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.eliminarElemento(ALCANCE_UNIDAD_2, 50)).rejects.toThrow(ForbiddenException);
  });

  it('bloquea el acceso a usuarios con alcance PROPIO', async () => {
    const prisma = crearPrismaMock();
    const service = new InventarioService(prisma);

    await expect(service.listarElementos(ALCANCE_PROPIO, {})).rejects.toThrow(ForbiddenException);
    await expect(service.listarNecesidades(ALCANCE_PROPIO, {})).rejects.toThrow(ForbiddenException);
  });

  it('rechaza vincular un elemento de otro inventario en crearNecesidad', async () => {
    const prisma = crearPrismaMock();
    prisma.elementoInventario.findUnique.mockResolvedValue({ id: 10, unidadId: 2 });
    const service = new InventarioService(prisma);

    await expect(
      service.crearNecesidad(EDUCADOR, ALCANCE_UNIDAD_2, {
        unidadId: null,
        elementoId: 10,
        tipo: TipoNecesidadInventario.ARREGLAR,
        titulo: 'Cambiar cierre de carpa',
        cantidad: 1,
        prioridad: PrioridadNecesidadInventario.ALTA,
        estado: EstadoNecesidadInventario.PENDIENTE,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('marca resueltoPorId y resueltoAt al resolver y los limpia al reabrir una necesidad', async () => {
    const prisma = crearPrismaMock();
    prisma.necesidadInventario.findUnique
      .mockResolvedValueOnce({
        id: 20,
        unidadId: 2,
        elementoId: null,
        estado: EstadoNecesidadInventario.PENDIENTE,
      })
      .mockResolvedValueOnce({
        id: 20,
        unidadId: 2,
        elementoId: null,
        estado: EstadoNecesidadInventario.RESUELTO,
      });
    prisma.necesidadInventario.update.mockResolvedValue({});

    const service = new InventarioService(prisma);

    await service.actualizarNecesidad(EDUCADOR, ALCANCE_UNIDAD_2, 20, {
      estado: EstadoNecesidadInventario.RESUELTO,
    });
    expect(prisma.necesidadInventario.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          estado: EstadoNecesidadInventario.RESUELTO,
          resueltoPor: { connect: { id: 12 } },
          resueltoAt: expect.any(Date),
        }),
      }),
    );

    await service.actualizarNecesidad(EDUCADOR, ALCANCE_UNIDAD_2, 20, {
      estado: EstadoNecesidadInventario.PENDIENTE,
    });
    expect(prisma.necesidadInventario.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          estado: EstadoNecesidadInventario.PENDIENTE,
          resueltoPor: { disconnect: true },
          resueltoAt: null,
        }),
      }),
    );
  });
});
