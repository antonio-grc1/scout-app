import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EstadoCargo, EstadoSeguimientoMorosidad, Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { TesoreriaBecasService } from './tesoreria-becas.service.js';
import { calcularMontosCargo } from './tesoreria-shared.js';

const ACTOR_GLOBAL: AuthUser = {
  sub: 10,
  dni: '11111111',
  requiereCambioClave: false,
  asignaciones: [],
};

const ALCANCE_GLOBAL: AlcanceAcceso = { tipo: 'GLOBAL' };
const ALCANCE_UNIDAD_2: AlcanceAcceso = {
  tipo: 'UNIDAD',
  unidadIds: [2],
  usuarioIdPropio: 10,
};
const ALCANCE_PROPIO: AlcanceAcceso = { tipo: 'PROPIO', usuarioId: 10 };

function crearPrismaMock() {
  const prisma: any = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    usuario: {
      findUnique: vi.fn(),
    },
    becaMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
    },
    cargoMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    pagoImputacion: {
      findMany: vi.fn().mockResolvedValue([]),
      delete: vi.fn(),
      update: vi.fn(),
    },
    seguimientoMorosidad: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn(),
    },
  };
  prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
  return prisma;
}

describe('calcularMontosCargo con beca', () => {
  it('aplica la beca cuando es mayor que el descuento por hermanos (no acumula)', () => {
    const res = calcularMontosCargo(
      10000,
      true,
      null,
      { porcentajeDescuentoHermanos: 20, protagonistasActivos: 2 },
      true,
      50,
    );
    expect(Number(res.montoOriginal)).toBe(10000);
    expect(Number(res.montoDescuento)).toBe(5000);
    expect(Number(res.montoFinal)).toBe(5000);
  });

  it('mantiene el descuento por hermanos cuando es mayor que la beca', () => {
    const res = calcularMontosCargo(
      10000,
      true,
      30,
      { porcentajeDescuentoHermanos: 10, protagonistasActivos: 2 },
      true,
      15,
    );
    expect(Number(res.montoDescuento)).toBe(3000);
    expect(Number(res.montoFinal)).toBe(7000);
  });

  it('aplica beca del 100% dejando montoFinal en 0', () => {
    const res = calcularMontosCargo(12500, false, null, null, true, 100);
    expect(Number(res.montoDescuento)).toBe(12500);
    expect(Number(res.montoFinal)).toBe(0);
  });

  it('aplica beca incluso cuando permiteDescuentoHermanos es false', () => {
    const res = calcularMontosCargo(8000, false, null, null, false, 25);
    expect(Number(res.montoDescuento)).toBe(2000);
    expect(Number(res.montoFinal)).toBe(6000);
  });
});

describe('TesoreriaBecasService', () => {
  it('prohíbe otorgarse o modificar su propia beca', async () => {
    const prisma = crearPrismaMock();
    const service = new TesoreriaBecasService(prisma);

    await expect(
      service.guardarBeca(ACTOR_GLOBAL, ALCANCE_GLOBAL, 10, {
        cicloAnio: 2026,
        porcentaje: 50,
        aplicaACuotas: true,
        aplicaACampamentos: false,
        activa: true,
        recalcularCargosPendientes: true,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prohíbe a un usuario con alcance UNIDAD otorgar beca a un miembro de otra unidad', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValue({
      id: 42,
      nombre: 'Ana',
      apellido: 'Pérez',
      dni: '40111222',
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: null,
      asignaciones: [{ unidadId: 5 }],
      grupoFamiliar: null,
    });
    const service = new TesoreriaBecasService(prisma);

    await expect(
      service.guardarBeca(ACTOR_GLOBAL, ALCANCE_UNIDAD_2, 42, {
        cicloAnio: 2026,
        porcentaje: 50,
        aplicaACuotas: true,
        aplicaACampamentos: false,
        activa: true,
        recalcularCargosPendientes: true,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('otorga beca y recalcula cargos pendientes respetando cuotas de campamento según aplicaACampamentos', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValue({
      id: 42,
      nombre: 'Ana',
      apellido: 'Pérez',
      dni: '40111222',
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: null,
      asignaciones: [{ unidadId: 2 }],
      grupoFamiliar: {
        porcentajeDescuentoHermanos: new Prisma.Decimal(10),
        miembros: [{ activo: true, tipoMiembro: 'PROTAGONISTA' }, { activo: true, tipoMiembro: 'PROTAGONISTA' }],
      },
    });
    prisma.becaMiembro.upsert.mockResolvedValue({
      id: 7,
      usuarioId: 42,
      cicloAnio: 2026,
      porcentaje: new Prisma.Decimal(50),
      aplicaACuotas: true,
      aplicaACampamentos: false,
      motivo: 'Evaluación familiar',
      activa: true,
      otorgadaPorId: 10,
    });
    prisma.cargoMiembro.findMany.mockResolvedValue([
      {
        id: 101,
        usuarioId: 42,
        montoOriginal: new Prisma.Decimal(10000),
        montoDescuento: new Prisma.Decimal(1000),
        montoFinal: new Prisma.Decimal(9000),
        montoPagado: new Prisma.Decimal(0),
        estado: EstadoCargo.PENDIENTE,
        montoManual: false,
        concepto: {
          id: 1,
          cicloAnio: 2026,
          tipo: 'CUOTA_MENSUAL',
          destinatarioTipo: 'TODOS',
          montoBase: new Prisma.Decimal(10000),
          permiteDescuentoHermanos: true,
          porcentajeDescuentoHermanos: null,
        },
      },
      {
        id: 102,
        usuarioId: 42,
        montoOriginal: new Prisma.Decimal(50000),
        montoDescuento: new Prisma.Decimal(5000),
        montoFinal: new Prisma.Decimal(45000),
        montoPagado: new Prisma.Decimal(0),
        estado: EstadoCargo.PENDIENTE,
        montoManual: false,
        concepto: {
          id: 2,
          cicloAnio: 2026,
          tipo: 'CAMPAMENTO',
          destinatarioTipo: 'POR_CONFIRMACION',
          montoBase: new Prisma.Decimal(50000),
          permiteDescuentoHermanos: true,
          porcentajeDescuentoHermanos: null,
        },
      },
    ]);
    prisma.cargoMiembro.update.mockResolvedValue({});

    const service = new TesoreriaBecasService(prisma);
    const res = await service.guardarBeca(ACTOR_GLOBAL, ALCANCE_UNIDAD_2, 42, {
      cicloAnio: 2026,
      porcentaje: 50,
      aplicaACuotas: true,
      aplicaACampamentos: false,
      motivo: 'Evaluación familiar',
      activa: true,
      recalcularCargosPendientes: true,
    });

    expect(res.cargosRecalculados).toBe(1);
    expect(prisma.cargoMiembro.update).toHaveBeenCalledTimes(1);
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 101 },
        data: expect.objectContaining({
          montoDescuento: new Prisma.Decimal('5000.00'),
          montoFinal: new Prisma.Decimal('5000.00'),
          estado: EstadoCargo.PENDIENTE,
        }),
      }),
    );
  });

  it('guarda seguimiento de morosidad y rechaza alcance PROPIO o miembro fuera de unidad', async () => {
    const prisma = crearPrismaMock();
    const service = new TesoreriaBecasService(prisma);

    await expect(
      service.guardarSeguimiento(ACTOR_GLOBAL, ALCANCE_PROPIO, 42, {
        cicloAnio: 2026,
        estado: EstadoSeguimientoMorosidad.CONTACTADO,
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.usuario.findUnique.mockResolvedValue(null);
    await expect(
      service.guardarSeguimiento(ACTOR_GLOBAL, ALCANCE_GLOBAL, 999, {
        cicloAnio: 2026,
        estado: EstadoSeguimientoMorosidad.CONTACTADO,
      }),
    ).rejects.toThrow(NotFoundException);

    prisma.usuario.findUnique.mockResolvedValue({
      id: 42,
      nombre: 'Ana',
      apellido: 'Pérez',
      dni: '40111222',
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: null,
      asignaciones: [{ unidadId: 2 }],
      grupoFamiliar: null,
    });
    prisma.seguimientoMorosidad.upsert.mockResolvedValue({
      id: 1,
      usuarioId: 42,
      cicloAnio: 2026,
      estado: EstadoSeguimientoMorosidad.ACUERDO_PAGO,
      nota: 'Paga el viernes',
      fechaCompromiso: new Date('2026-05-15T00:00:00.000Z'),
      responsableId: 10,
    });

    const res = await service.guardarSeguimiento(ACTOR_GLOBAL, ALCANCE_UNIDAD_2, 42, {
      cicloAnio: 2026,
      estado: EstadoSeguimientoMorosidad.ACUERDO_PAGO,
      nota: 'Paga el viernes',
      fechaCompromiso: '2026-05-15',
    });

    expect(res.estado).toBe(EstadoSeguimientoMorosidad.ACUERDO_PAGO);
    expect(prisma.seguimientoMorosidad.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { usuarioId_cicloAnio: { usuarioId: 42, cicloAnio: 2026 } },
        update: expect.objectContaining({ responsableId: 10 }),
      }),
    );
  });

  it('impide revocar la propia beca', async () => {
    const prisma = crearPrismaMock();
    prisma.becaMiembro.findUnique.mockResolvedValue({
      id: 9,
      usuarioId: 10,
      cicloAnio: 2026,
    });
    const service = new TesoreriaBecasService(prisma);

    await expect(service.desactivarBeca(ACTOR_GLOBAL, ALCANCE_GLOBAL, 9)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('recalcula cargos PAGADO con montoPagado === 0 (100% becados) al bajar una beca', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValue({
      id: 42,
      nombre: 'Ana',
      apellido: 'Pérez',
      dni: '40111222',
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: null,
      asignaciones: [{ unidadId: 2 }],
      grupoFamiliar: null,
    });
    prisma.becaMiembro.upsert.mockResolvedValue({
      id: 5,
      usuarioId: 42,
      cicloAnio: 2026,
      porcentaje: new Prisma.Decimal('0.00'),
      activa: false,
      aplicaACuotas: true,
      aplicaACampamentos: false,
    });
    prisma.cargoMiembro.findMany.mockResolvedValue([
      {
        id: 202,
        usuarioId: 42,
        estado: EstadoCargo.PAGADO,
        montoManual: false,
        montoOriginal: new Prisma.Decimal('10000.00'),
        montoDescuento: new Prisma.Decimal('10000.00'),
        montoFinal: new Prisma.Decimal('0.00'),
        montoPagado: new Prisma.Decimal('0.00'),
        concepto: {
          id: 1,
          cicloAnio: 2026,
          tipo: 'CUOTA_MENSUAL',
          destinatarioTipo: 'TODOS',
          montoBase: new Prisma.Decimal('10000.00'),
          permiteDescuentoHermanos: false,
          porcentajeDescuentoHermanos: null,
        },
      },
    ]);
    prisma.cargoMiembro.update.mockResolvedValue({});

    const service = new TesoreriaBecasService(prisma);
    const res = await service.guardarBeca(ACTOR_GLOBAL, ALCANCE_UNIDAD_2, 42, {
      cicloAnio: 2026,
      porcentaje: 0,
      aplicaACuotas: true,
      aplicaACampamentos: false,
      activa: false,
      recalcularCargosPendientes: true,
    });

    expect(res.cargosRecalculados).toBe(1);
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 202 },
        data: expect.objectContaining({
          montoFinal: new Prisma.Decimal('10000.00'),
          estado: EstadoCargo.PENDIENTE,
        }),
      }),
    );
  });
});
