import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  EstadoCampamento,
  TipoActividadCalendario,
  TipoEvento,
} from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { CalendarioService } from './calendario.service.js';

function crearMockPrisma() {
  return {
    actividadCalendario: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    campamento: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    evento: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    cargoMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    conceptoCuota: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    unidadOrganizativa: {
      findUnique: vi.fn(),
    },
  };
}

const protagonistaLobatos: AuthUser = {
  sub: 50,
  dni: '45111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      alcance: 'PROPIO',
      permisos: ['calendario.ver', 'campamentos.ver', 'eventos.ver', 'cobranzas.ver'],
    },
  ],
};

const educadorLobatos: AuthUser = {
  sub: 20,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: [
        'calendario.ver',
        'calendario.editar',
        'campamentos.ver',
        'eventos.ver',
        'cobranzas.ver',
      ],
    },
  ],
};

const educadorMultiUnidad: AuthUser = {
  sub: 21,
  dni: '30111223',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: ['calendario.ver', 'calendario.editar'],
    },
    {
      unidadId: 2,
      unidadNombre: 'Rama Scout',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: ['calendario.ver', 'calendario.editar'],
    },
  ],
};

const jefeGlobal: AuthUser = {
  sub: 1,
  dni: '20111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 10,
      unidadNombre: 'Jefatura de Grupo',
      rol: 'Jefe de Grupo',
      tipoMiembro: 'EDUCADOR',
      alcance: 'GLOBAL',
      permisos: [
        'calendario.ver',
        'calendario.editar',
        'campamentos.ver',
        'eventos.ver',
        'cobranzas.ver',
      ],
    },
  ],
};

describe('CalendarioService', () => {
  it('unifica actividades, campamentos (+ límite), eventos y vencimientos deduplicados ordenados por fecha', async () => {
    const prisma = crearMockPrisma();
    prisma.actividadCalendario.findMany.mockResolvedValueOnce([
      {
        id: 1,
        titulo: 'Ceremonia de Pases',
        descripcion: 'Traer uniforme completo',
        tipo: TipoActividadCalendario.CEREMONIA,
        fechaInicio: new Date('2026-05-16T17:30:00.000Z'), // 14:30 GMT-3
        fechaFin: new Date('2026-05-16T21:00:00.000Z'),
        todoElDia: false,
        lugar: 'Sede Juan XXIII',
        unidadId: null,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        unidad: null,
      },
    ]);
    prisma.campamento.findMany.mockResolvedValueOnce([
      {
        id: 7,
        titulo: 'Campamento de Otoño',
        descripcion: 'Fin de semana en las sierras',
        lugar: 'Alta Gracia',
        fechaInicio: new Date('2026-05-23T00:00:00.000Z'),
        fechaFin: new Date('2026-05-25T00:00:00.000Z'),
        fechaLimiteConfirmacion: new Date('2026-05-15T23:59:00.000Z'),
        estado: EstadoCampamento.PUBLICADO,
        destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
        unidadId: 1,
        unidad: { id: 1, nombre: 'Rama Lobatos' },
        unidades: [],
      },
    ]);
    prisma.evento.findMany.mockResolvedValueOnce([
      {
        id: 3,
        titulo: 'Venta de Locro',
        descripcion: null,
        tipo: TipoEvento.RECAUDACION_PEDIDOS,
        fechaEvento: new Date('2026-05-25T15:00:00.000Z'),
        fechaFin: null,
        lugarEntrega: 'Patio Parroquial',
      },
    ]);
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([
      {
        id: 99,
        conceptoId: 40,
        montoFinal: 15000,
        montoPagado: 5000,
        concepto: {
          id: 40,
          nombre: 'Cuota Mayo 2026',
          fechaVencimiento: new Date('2026-05-10T00:00:00.000Z'),
          unidadId: null,
          unidad: null,
        },
      },
    ]);
    prisma.conceptoCuota.findMany.mockResolvedValueOnce([
      {
        id: 40, // mismo concepto que cargo propio → debe deduplicarse
        nombre: 'Cuota Mayo 2026',
        fechaVencimiento: new Date('2026-05-10T00:00:00.000Z'),
        unidadId: null,
        unidad: null,
      },
      {
        id: 41,
        nombre: 'Seña Campamento',
        fechaVencimiento: new Date('2026-05-18T00:00:00.000Z'),
        unidadId: 1,
        unidad: { id: 1, nombre: 'Rama Lobatos' },
      },
    ]);

    const service = new CalendarioService(prisma as any);
    const res = await service.listarUnificado(
      jefeGlobal,
      { tipo: 'GLOBAL' },
      { desde: '2026-05-01', hasta: '2026-05-31' },
    );

    expect(res.items.map((i) => `${i.fechaInicioLocal}:${i.origen}`)).toEqual([
      '2026-05-10:VENCIMIENTO_CUOTA',
      '2026-05-15:CAMPAMENTO_LIMITE',
      '2026-05-16:ACTIVIDAD',
      '2026-05-18:VENCIMIENTO_CUOTA',
      '2026-05-23:CAMPAMENTO',
      '2026-05-25:EVENTO',
    ]);
    // Verifica deduplicación del concepto 40 (queda el propio con ruta a Mis Cuotas)
    expect(res.items[0].rutaInterna).toBe('/mi-espacio?tab=cuotas');
    expect(res.items[2].puedeEditar).toBe(true);
    expect(res.items[4].fechaFinLocal).toBe('2026-05-25');
  });

  it('impide a un protagonista consultar el calendario de otra unidad y restringe destinatarios', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);

    await expect(
      service.listarUnificado(
        protagonistaLobatos,
        { tipo: 'PROPIO', usuarioId: 50 },
        { desde: '2026-05-01', hasta: '2026-05-31', unidadId: 2 },
      ),
    ).rejects.toThrow(ForbiddenException);

    await service.listarUnificado(
      protagonistaLobatos,
      { tipo: 'PROPIO', usuarioId: 50 },
      { desde: '2026-05-01', hasta: '2026-05-31' },
    );

    const whereActividad = prisma.actividadCalendario.findMany.mock.calls[0][0].where;
    expect(JSON.stringify(whereActividad)).toContain('PROTAGONISTAS');
    expect(JSON.stringify(whereActividad)).not.toContain('EDUCADORES');
  });

  it('rechaza rangos de fechas invertidos o mayores a 400 días', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);

    await expect(
      service.listarUnificado(
        jefeGlobal,
        { tipo: 'GLOBAL' },
        { desde: '2026-06-01', hasta: '2026-05-01' },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.listarUnificado(
        jefeGlobal,
        { tipo: 'GLOBAL' },
        { desde: '2026-01-01', hasta: '2028-01-01' },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('crearActividad exige alcance UNIDAD/GLOBAL, valida unidad y fechas en hora Argentina', async () => {
    const prisma = crearMockPrisma();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 1, activa: true });
    prisma.actividadCalendario.create.mockImplementation(async ({ data }: any) => ({
      id: 10,
      ...data,
      unidad: { id: 1, nombre: 'Rama Lobatos' },
    }));
    const service = new CalendarioService(prisma as any);

    // PROPIO bloqueado
    await expect(
      service.crearActividad(protagonistaLobatos, { tipo: 'PROPIO', usuarioId: 50 }, {
        titulo: 'Reunión',
        tipo: TipoActividadCalendario.REUNION_ESPECIAL,
        fechaInicio: '2026-06-10T14:30',
        todoElDia: false,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Educador multi-unidad no puede dejar unidadId null (global)
    await expect(
      service.crearActividad(
        educadorMultiUnidad,
        { tipo: 'UNIDAD', unidadIds: [1, 2], usuarioIdPropio: 21 },
        {
          titulo: 'Reunión grupal',
          tipo: TipoActividadCalendario.REUNION_ESPECIAL,
          fechaInicio: '2026-06-10T14:30',
          todoElDia: false,
          unidadId: null,
          destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Fecha fin anterior a inicio
    await expect(
      service.crearActividad(
        educadorLobatos,
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
        {
          titulo: 'Salida inválida',
          tipo: TipoActividadCalendario.SALIDA,
          fechaInicio: '2026-06-10T18:00',
          fechaFin: '2026-06-10T14:00',
          todoElDia: false,
          unidadId: 1,
          destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        },
      ),
    ).rejects.toThrow(BadRequestException);

    // Educador de 1 unidad: autoasigna su unidad y guarda hora GMT-3 -> UTC (+3h)
    const creada = await service.crearActividad(
      educadorLobatos,
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
      {
        titulo: 'Salida al Parque',
        tipo: TipoActividadCalendario.SALIDA,
        fechaInicio: '2026-06-13T14:30',
        fechaFin: '2026-06-13T18:00',
        todoElDia: false,
        lugar: 'Parque Sarmiento',
        destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
      },
    );

    expect(creada.unidadId).toBe(1);
    expect(creada.fechaInicio.toISOString()).toBe('2026-06-13T17:30:00.000Z');
    expect(creada.fechaFin?.toISOString()).toBe('2026-06-13T21:00:00.000Z');
  });

  it('editarActividad y eliminarActividad impiden a alcance UNIDAD modificar actividades globales o ajenas', async () => {
    const prisma = crearMockPrisma();
    prisma.actividadCalendario.findUnique.mockResolvedValueOnce({
      id: 5,
      unidadId: null,
      fechaInicio: new Date('2026-06-10T17:00:00.000Z'),
      fechaFin: null,
      todoElDia: false,
    });
    const service = new CalendarioService(prisma as any);

    await expect(
      service.editarActividad(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
        5,
        { titulo: 'Hack' },
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.actividadCalendario.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.eliminarActividad({ tipo: 'GLOBAL' }, 999),
    ).rejects.toThrow(NotFoundException);

    prisma.actividadCalendario.findUnique.mockResolvedValueOnce({
      id: 6,
      unidadId: 1,
      fechaInicio: new Date('2026-06-10T17:00:00.000Z'),
      fechaFin: null,
      todoElDia: false,
    });
    prisma.actividadCalendario.delete.mockResolvedValueOnce({ id: 6 });

    const eliminada = await service.eliminarActividad(
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
      6,
    );
    expect(eliminada).toEqual({ id: 6, eliminada: true });
  });
});
