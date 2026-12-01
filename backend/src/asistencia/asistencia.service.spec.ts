import { BadRequestException } from '@nestjs/common';
import { vi } from 'vitest';
import { AsistenciaService } from './asistencia.service.js';

describe('AsistenciaService.mia', () => {
  const actor: any = { sub: 42, dni: '30111222', asignaciones: [] };

  it('filtra reuniones del año indicado entre 01-01 y 12-31 y calcula el porcentaje', async () => {
    const findMany = vi.fn().mockResolvedValue([
      {
        presente: true,
        reunion: { fecha: new Date('2025-05-10T00:00:00.000Z'), unidad: { nombre: 'Manada' } },
      },
      {
        presente: false,
        reunion: { fecha: new Date('2025-05-03T00:00:00.000Z'), unidad: { nombre: 'Manada' } },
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
        { fecha: '2025-05-10', unidad: 'Manada', presente: true },
        { fecha: '2025-05-03', unidad: 'Manada', presente: false },
      ],
    });
  });

  it('rechaza años fuera de rango válido', async () => {
    const service = new AsistenciaService({ asistenciaRegistro: { findMany: vi.fn() } } as any);
    await expect(service.mia(actor, 1999)).rejects.toThrow(BadRequestException);
    await expect(service.mia(actor, 2200)).rejects.toThrow(BadRequestException);
  });
});
