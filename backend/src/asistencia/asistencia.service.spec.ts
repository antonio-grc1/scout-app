import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { vi } from 'vitest';
import { GuardarGrillaSchema } from './asistencia.dto.js';
import { AsistenciaService } from './asistencia.service.js';

describe('GuardarGrillaSchema (título opcional)', () => {
  it('recorta espacios, normaliza vacío a null y rechaza títulos mayores a 150 caracteres', () => {
    const parsed = GuardarGrillaSchema.parse({
      cambios: [
        { fecha: '2026-11-21', titulo: '  Día de nudos  ', registros: [] },
        { fecha: '2026-11-28', titulo: '   ', registros: [] },
        { fecha: '2026-11-14', registros: [] },
      ],
    });
    expect(parsed.cambios[0].titulo).toBe('Día de nudos');
    expect(parsed.cambios[1].titulo).toBeNull();
    expect(parsed.cambios[2].titulo).toBeUndefined();

    const invalido = GuardarGrillaSchema.safeParse({
      cambios: [{ fecha: '2026-11-21', titulo: 'a'.repeat(151), registros: [] }],
    });
    expect(invalido.success).toBe(false);
  });
});

describe('AsistenciaService.mia', () => {
  const actor: any = { sub: 42, dni: '30111222', asignaciones: [] };

  it('filtra reuniones del año indicado entre 01-01 y 12-31 y calcula el porcentaje', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        presente: true,
        reunion: { fecha: new Date('2025-05-10T00:00:00.000Z'), titulo: 'Día de nudos', unidad: { nombre: 'Manada' } },
      },
      {
        presente: false,
        reunion: { fecha: new Date('2025-05-03T00:00:00.000Z'), titulo: null, unidad: { nombre: 'Manada' } },
      },
    ]);
    const service = new AsistenciaService({ asistenciaRegistro: { findMany } } as any);

    const res = await service.mia(actor, 2025);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          usuarioId: 42,
          reunion: {
            fecha: {
              gte: new Date('2025-01-01T00:00:00.000Z'),
              lte: new Date('2025-12-31T00:00:00.000Z'),
            },
          },
        },
      }),
    );
    expect(res).toEqual({
      anio: 2025,
      presentes: 1,
      total: 2,
      porcentaje: 50,
      registros: [
        { fecha: '2025-05-10', unidad: 'Manada', titulo: 'Día de nudos', presente: true },
        { fecha: '2025-05-03', unidad: 'Manada', titulo: null, presente: false },
      ],
    });
  });

  it('rechaza años fuera de rango válido', async () => {
    const service = new AsistenciaService({ asistenciaRegistro: { findMany: vi.fn() } } as any);
    await expect(service.mia(actor, 1999)).rejects.toThrow(BadRequestException);
    await expect(service.mia(actor, 2200)).rejects.toThrow(BadRequestException);
  });
});

describe('AsistenciaService.porMiembro', () => {
  const actor: any = {
    sub: 10,
    dni: '20111222',
    asignaciones: [{ unidadId: 3, alcance: 'UNIDAD', permisos: ['padron.ver', 'asistencia.ver'] }],
  };

  it('impide a un usuario con alcance PROPIO ver la asistencia de otra persona', async () => {
    const service = new AsistenciaService({} as any);
    await expect(
      service.porMiembro(actor, { tipo: 'PROPIO', usuarioId: 10 }, 99, 2026),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite consultar la asistencia de un miembro dentro del alcance UNIDAD', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 99 });
    const findMany = vi.fn().mockResolvedValue([
      {
        presente: true,
        reunion: { fecha: new Date('2026-04-04T00:00:00.000Z'), unidad: { nombre: 'Tropa' } },
      },
    ]);
    const service = new AsistenciaService({
      usuario: { findFirst, findUnique: vi.fn() },
      asistenciaRegistro: { findMany },
    } as any);

    const res = await service.porMiembro(
      actor,
      { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 },
      99,
      2026,
    );

    expect(findFirst).toHaveBeenCalled();
    expect(res).toEqual({
      anio: 2026,
      presentes: 1,
      total: 1,
      porcentaje: 100,
      registros: [{ fecha: '2026-04-04', unidad: 'Tropa', titulo: null, presente: true }],
    });
  });

  it('devuelve 404 si el miembro no existe y 403 si está fuera de alcance', async () => {
    const serviceNoExiste = new AsistenciaService({
      usuario: { findFirst: vi.fn().mockResolvedValue(null), findUnique: vi.fn().mockResolvedValue(null) },
    } as any);
    await expect(
      serviceNoExiste.porMiembro(actor, { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 }, 999, 2026),
    ).rejects.toThrow(NotFoundException);

    const serviceFuera = new AsistenciaService({
      usuario: { findFirst: vi.fn().mockResolvedValue(null), findUnique: vi.fn().mockResolvedValue({ id: 88 }) },
    } as any);
    await expect(
      serviceFuera.porMiembro(actor, { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 }, 88, 2026),
    ).rejects.toThrow(ForbiddenException);
  });
});
