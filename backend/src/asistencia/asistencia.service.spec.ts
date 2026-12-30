import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { vi } from 'vitest';
import { GuardarGrillaSchema } from './asistencia.dto.js';
import { AsistenciaService } from './asistencia.service.js';

describe('GuardarGrillaSchema (título opcional)', () => {
  it('recorta espacios, normaliza vacío a null y rechaza títulos mayores a 160 caracteres', () => {
    const parsed = GuardarGrillaSchema.parse({
      cambios: [
        { fecha: '2026-11-21', titulo: '  Día de nudos  ', registros: [] },
        { fecha: '2026-11-28', titulo: '   ', registros: [] },
        { fecha: '2026-11-14', registros: [] },
        { fecha: '2026-11-07', titulo: 'a'.repeat(160), registros: [] },
      ],
    });
    expect(parsed.cambios[0].titulo).toBe('Día de nudos');
    expect(parsed.cambios[1].titulo).toBeNull();
    expect(parsed.cambios[2].titulo).toBeUndefined();
    expect(parsed.cambios[3].titulo).toHaveLength(160);

    const invalido = GuardarGrillaSchema.safeParse({
      cambios: [{ fecha: '2026-11-21', titulo: 'a'.repeat(161), registros: [] }],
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
      ausentes: 1,
      ausentesConAviso: 0,
      total: 2,
      porcentaje: 50,
      registros: [
        {
          fecha: '2025-05-10',
          unidad: 'Manada',
          titulo: 'Día de nudos',
          presente: true,
          estado: 'PRESENTE',
          motivoAviso: null,
          esFutura: false,
        },
        {
          fecha: '2025-05-03',
          unidad: 'Manada',
          titulo: null,
          presente: false,
          estado: 'AUSENTE',
          motivoAviso: null,
          esFutura: false,
        },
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
      ausentes: 0,
      ausentesConAviso: 0,
      total: 1,
      porcentaje: 100,
      registros: [
        {
          fecha: '2026-04-04',
          unidad: 'Tropa',
          titulo: null,
          presente: true,
          estado: 'PRESENTE',
          motivoAviso: null,
          esFutura: false,
        },
      ],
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

describe('Bloque 2.1: avisarInasistencia y AUSENTE_CON_AVISO', () => {
  const hoyIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const sumarDias = (dias: number) =>
    new Date(Date.parse(`${hoyIso}T00:00:00.000Z`) + dias * 86_400_000).toISOString().slice(0, 10);

  it('rechaza fechas pasadas y usuarios de otra familia', async () => {
    const service = new AsistenciaService({
      usuario: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 100,
            activo: true,
            tipoMiembro: 'EDUCADOR',
            vinculoFamiliar: 'ADULTO_RESPONSABLE',
            grupoFamiliarId: 5,
          })
          .mockResolvedValueOnce({
            id: 99,
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            vinculoFamiliar: 'PROTAGONISTA',
            grupoFamiliarId: 88,
          }),
      },
    } as any);

    await expect(
      service.avisarInasistencia({ sub: 100 } as any, { fecha: sumarDias(-1) }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.avisarInasistencia({ sub: 100 } as any, { fecha: sumarDias(2), usuarioId: 99 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite a un adulto responsable avisar inasistencia por su hijo y guarda AUSENTE_CON_AVISO', async () => {
    const upsertRegistro = vi.fn().mockResolvedValue({});
    const mockPrisma: any = {
      usuario: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: 100,
            activo: true,
            tipoMiembro: 'EDUCADOR',
            vinculoFamiliar: 'ADULTO_RESPONSABLE',
            grupoFamiliarId: 5,
          })
          .mockResolvedValueOnce({
            id: 10,
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            vinculoFamiliar: 'PROTAGONISTA',
            grupoFamiliarId: 5,
          }),
      },
      asignacionMiembro: {
        findMany: vi.fn().mockResolvedValue([{ unidadId: 3 }]),
      },
      reunionAsistencia: {
        upsert: vi.fn().mockResolvedValue({ id: 50 }),
      },
      asistenciaRegistro: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: upsertRegistro,
      },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };

    const service = new AsistenciaService(mockPrisma);
    const fecha = sumarDias(3);
    const res = await service.avisarInasistencia({ sub: 100 } as any, {
      fecha,
      usuarioId: 10,
      motivo: 'Viaje familiar',
    });

    expect(res).toEqual({
      ok: true,
      fecha,
      estado: 'AUSENTE_CON_AVISO',
      motivoAviso: 'Viaje familiar',
    });
    expect(upsertRegistro).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          presente: false,
          estado: 'AUSENTE_CON_AVISO',
          motivoAviso: 'Viaje familiar',
          avisadoPorUsuarioId: 100,
        }),
      }),
    );
  });

  it('mia excluye avisos futuros del porcentaje y separa ausentesConAviso de ausentes', async () => {
    const fechaFutura = sumarDias(4);
    const anio = Number(hoyIso.slice(0, 4));
    const service = new AsistenciaService({
      asistenciaRegistro: {
        findMany: vi.fn().mockResolvedValue([
          {
            presente: true,
            estado: 'PRESENTE',
            motivoAviso: null,
            reunion: { fecha: new Date(`${hoyIso}T00:00:00.000Z`), titulo: null, unidad: { nombre: 'Lobatos' } },
          },
          {
            presente: false,
            estado: 'AUSENTE_CON_AVISO',
            motivoAviso: 'Enfermedad',
            reunion: { fecha: new Date(`${sumarDias(-7)}T00:00:00.000Z`), titulo: null, unidad: { nombre: 'Lobatos' } },
          },
          {
            presente: false,
            estado: 'AUSENTE_CON_AVISO',
            motivoAviso: 'Viaje',
            reunion: { fecha: new Date(`${fechaFutura}T00:00:00.000Z`), titulo: null, unidad: { nombre: 'Lobatos' } },
          },
        ]),
      },
    } as any);

    const res = await service.mia({ sub: 10 } as any, anio);
    expect(res.presentes).toBe(1);
    expect(res.ausentes).toBe(0);
    expect(res.ausentesConAviso).toBe(1);
    expect(res.total).toBe(2);
    expect(res.porcentaje).toBe(50);
    expect(res.registros.find((r) => r.fecha === fechaFutura)?.esFutura).toBe(true);
  });
});

describe('Sincronización de nombre de día entre Asistencia y Programa', () => {
  const actor: any = {
    sub: 10,
    dni: '20111222',
    asignaciones: [{ unidadId: 3, alcance: 'UNIDAD', permisos: ['padron.ver', 'asistencia.ver', 'asistencia.editar'] }],
  };
  const hoyIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const sumarDias = (dias: number) =>
    new Date(Date.parse(`${hoyIso}T00:00:00.000Z`) + dias * 86_400_000).toISOString().slice(0, 10);

  it('grilla incluye títulos de Programa sin fila de asistencia y como respaldo respetando prioridad de ciclo', async () => {
    const fechaSinAsis = '2026-04-11';
    const fechaConAsisSinTitulo = '2026-04-04';
    const fechaConAmbos = '2026-04-18';
    const service = new AsistenciaService({
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 3, nombre: 'Tropa' }) },
      asignacionMiembro: { findMany: vi.fn().mockResolvedValue([]) },
      reunionAsistencia: {
        findMany: vi.fn().mockResolvedValue([
          { id: 1, fecha: new Date(`${fechaConAsisSinTitulo}T00:00:00.000Z`), titulo: null, registros: [] },
          { id: 2, fecha: new Date(`${fechaConAmbos}T00:00:00.000Z`), titulo: 'Nombre Asistencia', registros: [] },
        ]),
      },
      planReunion: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 10,
            fecha: new Date(`${fechaSinAsis}T00:00:00.000Z`),
            titulo: 'Borrador viejo',
            updatedAt: new Date('2026-03-10T00:00:00.000Z'),
            cicloPrograma: { estado: 'BORRADOR' },
          },
          {
            id: 11,
            fecha: new Date(`${fechaSinAsis}T00:00:00.000Z`),
            titulo: 'Finalizado medio',
            updatedAt: new Date('2026-03-05T00:00:00.000Z'),
            cicloPrograma: { estado: 'FINALIZADO' },
          },
          {
            id: 12,
            fecha: new Date(`${fechaSinAsis}T00:00:00.000Z`),
            titulo: 'Activo ganador',
            updatedAt: new Date('2026-03-01T00:00:00.000Z'),
            cicloPrograma: { estado: 'ACTIVO' },
          },
          {
            id: 13,
            fecha: new Date(`${fechaConAsisSinTitulo}T00:00:00.000Z`),
            titulo: 'Fallback Programa',
            updatedAt: new Date('2026-03-01T00:00:00.000Z'),
            cicloPrograma: { estado: 'ACTIVO' },
          },
          {
            id: 14,
            fecha: new Date(`${fechaConAmbos}T00:00:00.000Z`),
            titulo: 'Otro Programa',
            updatedAt: new Date('2026-03-01T00:00:00.000Z'),
            cicloPrograma: { estado: 'ACTIVO' },
          },
        ]),
      },
    } as any);

    const res = await service.grilla(actor, { tipo: 'UNIDAD', unidadIds: [3] }, 3, '2026-04-01', '2026-04-30');
    expect(res.reuniones.map((r) => [r.id, r.fecha, r.titulo])).toEqual([
      [1, fechaConAsisSinTitulo, 'Fallback Programa'],
      [0, fechaSinAsis, 'Activo ganador'],
      [2, fechaConAmbos, 'Nombre Asistencia'],
    ]);
  });

  it('guardarGrilla sincroniza título nuevo, borra título en Programa aunque no haya marcas y no toca Programa si titulo es undefined', async () => {
    const planUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const deleteManyReunion = vi.fn().mockResolvedValue({ count: 0 });
    const upsertReunion = vi.fn().mockResolvedValue({ id: 55 });
    const mockPrisma: any = {
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 3, nombre: 'Tropa' }) },
      asignacionMiembro: { findMany: vi.fn().mockResolvedValue([]) },
      reunionAsistencia: {
        findMany: vi.fn().mockResolvedValue([]),
        deleteMany: deleteManyReunion,
        upsert: upsertReunion,
      },
      asistenciaRegistro: {
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      planReunion: {
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: planUpdateMany,
      },
      $queryRaw: vi.fn().mockResolvedValue([]),
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };
    const service = new AsistenciaService(mockPrisma);

    const fecha = `${hoyIso.slice(0, 4)}-01-10`;
    // 1. Título nuevo -> actualiza Programa
    await service.guardarGrilla(actor, { tipo: 'UNIDAD', unidadIds: [3] }, 3, {
      cambios: [{ fecha, titulo: 'Jornada Scout', registros: [] }],
    });
    expect(planUpdateMany).toHaveBeenLastCalledWith({
      where: { fecha: new Date(`${fecha}T00:00:00.000Z`), cicloPrograma: { unidadId: 3 } },
      data: { titulo: 'Jornada Scout' },
    });

    // 2. Título borrado (null) sin marcas y sin fila previa -> limpia Programa y cuenta como guardado
    const resClear = await service.guardarGrilla(actor, { tipo: 'UNIDAD', unidadIds: [3] }, 3, {
      cambios: [{ fecha, titulo: null, registros: [] }],
    });
    expect(resClear).toEqual({ guardados: 1, borrados: 0 });
    expect(planUpdateMany).toHaveBeenLastCalledWith({
      where: { fecha: new Date(`${fecha}T00:00:00.000Z`), cicloPrograma: { unidadId: 3 } },
      data: { titulo: null },
    });
    expect(deleteManyReunion).toHaveBeenCalled();

    // 3. titulo undefined -> no toca Programa
    planUpdateMany.mockClear();
    await service.guardarGrilla(actor, { tipo: 'UNIDAD', unidadIds: [3] }, 3, {
      cambios: [{ fecha, registros: [] }],
    });
    expect(planUpdateMany).not.toHaveBeenCalled();
  });

  it('avisarInasistencia hereda el título de Programa al crear la reunión de asistencia', async () => {
    const fecha = sumarDias(3);
    const upsertReunion = vi.fn().mockResolvedValue({ id: 50 });
    const mockPrisma: any = {
      asignacionMiembro: { findMany: vi.fn().mockResolvedValue([{ unidadId: 3 }]) },
      planReunion: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 9,
            fecha: new Date(`${fecha}T00:00:00.000Z`),
            titulo: 'Salida al Parque',
            updatedAt: new Date(),
            cicloPrograma: { estado: 'ACTIVO' },
          },
        ]),
      },
      reunionAsistencia: { upsert: upsertReunion },
      asistenciaRegistro: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };

    const service = new AsistenciaService(mockPrisma);
    await service.avisarInasistencia({ sub: 10 } as any, { fecha, motivo: 'Médico' });
    expect(upsertReunion).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ titulo: 'Salida al Parque' }),
      }),
    );
  });

  it('mia usa el título de Programa como respaldo cuando reunionAsistencia.titulo es null', async () => {
    const fecha = '2026-04-04';
    const service = new AsistenciaService({
      asistenciaRegistro: {
        findMany: vi.fn().mockResolvedValue([
          {
            presente: true,
            estado: 'PRESENTE',
            motivoAviso: null,
            reunion: {
              unidadId: 3,
              fecha: new Date(`${fecha}T00:00:00.000Z`),
              titulo: null,
              unidad: { nombre: 'Tropa' },
            },
          },
        ]),
      },
      planReunion: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 22,
            fecha: new Date(`${fecha}T00:00:00.000Z`),
            titulo: 'Gran Juego de Otoño',
            updatedAt: new Date(),
            cicloPrograma: { unidadId: 3, estado: 'ACTIVO' },
          },
        ]),
      },
    } as any);

    const res = await service.mia({ sub: 10 } as any, 2026);
    expect(res.registros[0].titulo).toBe('Gran Juego de Otoño');
  });
});
