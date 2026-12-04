import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  AlcanceCumpleanosCalendario,
  DestinatarioAvisoTipo,
  EstadoCampamento,
  ModoCumpleanosUsuario,
  Prisma,
  TipoActividadCalendario,
  TipoEvento,
  TipoUnidad,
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
      findMany: vi.fn().mockResolvedValue([]),
    },
    usuario: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    configuracionCalendario: {
      findUnique: vi.fn().mockResolvedValue(null),
      upsert: vi.fn(),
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

  it('activa, consulta, edita categorías, regenera y revoca la suscripción iCal/Google Calendar del usuario', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);
    const alcancePropio = { tipo: 'PROPIO' as const, usuarioId: 50 };

    prisma.usuario.findUnique.mockResolvedValueOnce({
      activo: true,
      calendarioFeedToken: null,
      calendarioFeedOrigenes: null,
    });
    const inactivo = await service.obtenerSuscripcion(protagonistaLobatos, alcancePropio);
    expect(inactivo).toEqual({
      activo: false,
      url: null,
      urlWebcal: null,
      urlGoogleCalendar: null,
      categorias: ['ACTIVIDAD', 'CAMPAMENTO', 'EVENTO'],
      puedeVerCumpleanos: true,
      puedeVerEventos: true,
      puedeVerVencimientos: true,
    });

    prisma.usuario.findUnique.mockResolvedValueOnce({
      activo: true,
      calendarioFeedToken: null,
      calendarioFeedOrigenes: null,
    });
    prisma.usuario.update.mockResolvedValueOnce({});
    const activado = await service.activarSuscripcion(protagonistaLobatos, alcancePropio, {
      categorias: ['CAMPAMENTO', 'CUMPLEANOS'],
    });
    expect(activado.activo).toBe(true);
    expect(activado.categorias).toEqual(['CAMPAMENTO', 'CUMPLEANOS']);
    expect(activado.url).toMatch(/\/api\/calendario\/feed\/[A-Za-z0-9_-]+\.ics$/);
    expect(activado.urlWebcal).toMatch(/^webcal:\/\//);
    expect(activado.urlGoogleCalendar).toContain('https://calendar.google.com/calendar/r?cid=');

    const tokenGuardado = prisma.usuario.update.mock.calls[0][0].data.calendarioFeedToken as string;
    prisma.usuario.findUnique.mockResolvedValueOnce({
      activo: true,
      calendarioFeedToken: tokenGuardado,
    });
    prisma.usuario.update.mockResolvedValueOnce({});
    const actualizado = await service.actualizarCategoriasSuscripcion(
      protagonistaLobatos,
      alcancePropio,
      ['ACTIVIDAD', 'CUMPLEANOS'],
    );
    expect(actualizado.url).toBe(activado.url);
    expect(actualizado.categorias).toEqual(['ACTIVIDAD', 'CUMPLEANOS']);

    prisma.usuario.findUnique.mockResolvedValueOnce({
      activo: true,
      calendarioFeedToken: tokenGuardado,
      calendarioFeedOrigenes: ['ACTIVIDAD', 'CUMPLEANOS'],
    });
    prisma.usuario.update.mockResolvedValueOnce({});
    const regenerado = await service.activarSuscripcion(protagonistaLobatos, alcancePropio, {
      regenerar: true,
    });
    expect(regenerado.url).not.toBe(activado.url);

    prisma.usuario.update.mockResolvedValueOnce({
      calendarioFeedOrigenes: ['ACTIVIDAD', 'CUMPLEANOS'],
    });
    const revocado = await service.revocarSuscripcion(protagonistaLobatos, alcancePropio);
    expect(revocado.activo).toBe(false);
    expect(prisma.usuario.update).toHaveBeenLastCalledWith({
      where: { id: 50 },
      data: { calendarioFeedToken: null },
      select: {
        calendarioFeedOrigenes: true,
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
  });

  it('generarFeedIcsPorToken respeta las categorías elegidas por el usuario y rechaza tokens inválidos', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);

    await expect(service.generarFeedIcsPorToken('corto')).rejects.toThrow(NotFoundException);

    const tokenValido = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-ab';
    prisma.usuario.findUnique.mockResolvedValueOnce(null);
    await expect(service.generarFeedIcsPorToken(`${tokenValido}.ics`)).rejects.toThrow(
      NotFoundException,
    );

    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      dni: '45111222',
      activo: true,
      requiereCambioClave: false,
      tipoMiembro: 'PROTAGONISTA',
      calendarioFeedOrigenes: ['ACTIVIDAD', 'CUMPLEANOS'],
      asignaciones: [
        {
          unidadId: 1,
          unidad: { id: 1, nombre: 'Rama Lobatos', activa: true },
          rol: {
            id: 3,
            nombre: 'Protagonista',
            activo: true,
            alcancePorDefecto: 'PROPIO',
            tipoMiembro: 'PROTAGONISTA',
            requiereRama: true,
            tipoUnidad: 'SECCION_RAMA',
            permisos: [
              { alcance: 'PROPIO', permiso: { clave: 'calendario.ver' } },
              { alcance: 'PROPIO', permiso: { clave: 'cobranzas.ver' } },
            ],
          },
        },
      ],
    });
    prisma.actividadCalendario.findMany.mockResolvedValueOnce([
      {
        id: 101,
        titulo: 'Fogón de Manada',
        descripcion: 'Traer linterna y abrigo',
        tipo: TipoActividadCalendario.REUNION_ESPECIAL,
        fechaInicio: new Date('2026-12-12T18:00:00.000Z'),
        fechaFin: new Date('2026-12-12T21:00:00.000Z'),
        todoElDia: false,
        lugar: 'Sede Parroquial',
        unidadId: 1,
        unidad: { id: 1, nombre: 'Rama Lobatos' },
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      },
    ]);
    prisma.campamento.findMany.mockResolvedValueOnce([
      {
        id: 77,
        titulo: 'Campamento excluido por filtro',
        descripcion: null,
        lugar: 'Sierra',
        fechaInicio: new Date('2026-12-20T00:00:00.000Z'),
        fechaFin: new Date('2026-12-22T00:00:00.000Z'),
        fechaLimiteConfirmacion: null,
        estado: EstadoCampamento.PUBLICADO,
        unidadId: 1,
        unidad: { id: 1, nombre: 'Rama Lobatos' },
        unidades: [],
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
      },
    ]);
    prisma.usuario.findMany.mockResolvedValueOnce([
      {
        id: 51,
        nombre: 'Sofía',
        apellido: 'Álvarez',
        fechaNacimiento: new Date('2015-12-15T00:00:00.000Z'),
        asignaciones: [
          { unidadId: 1, unidad: { id: 1, nombre: 'Rama Lobatos', tipo: TipoUnidad.SECCION_RAMA } },
        ],
      },
    ]);

    const ics = await service.generarFeedIcsPorToken(`${tokenValido}.ics`);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Fogón de Manada');
    expect(ics).toContain('SUMMARY:Cumpleaños de Sofía Álvarez');
    expect(ics).not.toContain('Campamento excluido por filtro');
    expect(ics).not.toContain('Cumple 11 años');
    expect(prisma.cargoMiembro.findMany).not.toHaveBeenCalled();
    expect(prisma.conceptoCuota.findMany).not.toHaveBeenCalled();
  });

  it('muestra cumpleaños respetando alcance configurable, 29 de febrero en años no bisiestos y privacidad de edad', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);

    // 1. Protagonista con alcance NADIE -> no consulta usuarios ni devuelve cumpleaños
    prisma.configuracionCalendario.findUnique.mockResolvedValueOnce({
      id: 1,
      alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.NADIE,
      alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario.UNIDAD,
      alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario.GLOBAL,
      mostrarEdadAProtagonistas: false,
    });
    const sinCumples = await service.listarUnificado(
      protagonistaLobatos,
      { tipo: 'PROPIO', usuarioId: 50 },
      { desde: '2026-02-01', hasta: '2026-02-28' },
    );
    expect(sinCumples.items.filter((i) => i.origen === 'CUMPLEANOS')).toHaveLength(0);
    expect(prisma.usuario.findMany).not.toHaveBeenCalled();

    // 2. Educador (UNIDAD) con cumple del 29/02 en año no bisiesto (2026 -> 28/02) + muestra edad
    prisma.configuracionCalendario.findUnique.mockResolvedValueOnce({
      id: 1,
      alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.UNIDAD,
      alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario.UNIDAD,
      alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario.GLOBAL,
      mostrarEdadAProtagonistas: false,
    });
    prisma.usuario.findMany.mockResolvedValueOnce([
      {
        id: 60,
        nombre: 'Mateo',
        apellido: 'Gómez',
        fechaNacimiento: new Date('2016-02-29T00:00:00.000Z'),
        asignaciones: [
          { unidadId: 1, unidad: { id: 1, nombre: 'Rama Lobatos', tipo: TipoUnidad.SECCION_RAMA } },
        ],
      },
    ]);
    const conCumple = await service.listarUnificado(
      educadorLobatos,
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
      { desde: '2026-02-01', hasta: '2026-02-28' },
    );
    const cumple = conCumple.items.find((i) => i.origen === 'CUMPLEANOS');
    expect(cumple).toBeDefined();
    expect(cumple?.fechaInicioLocal).toBe('2026-02-28');
    expect(cumple?.titulo).toBe('Cumpleaños de Mateo Gómez');
    expect(cumple?.descripcion).toBe('Cumple 10 años · Rama Lobatos');
    expect(cumple?.rutaInterna).toBeNull(); // educadorLobatos en fixture no tiene padron.ver

    // 3. actualizarConfiguracion exige alcance GLOBAL
    await expect(
      service.actualizarConfiguracion(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
        { alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.GLOBAL },
      ),
    ).rejects.toThrow(ForbiddenException);

    prisma.configuracionCalendario.upsert.mockResolvedValueOnce({
      id: 1,
      alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.GLOBAL,
      alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario.UNIDAD,
      alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario.GLOBAL,
      mostrarEdadAProtagonistas: true,
    });
    const guardada = await service.actualizarConfiguracion(
      { tipo: 'GLOBAL' },
      {
        alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.GLOBAL,
        mostrarEdadAProtagonistas: true,
      },
    );
    expect(guardada.alcanceCumpleanosProtagonistas).toBe(AlcanceCumpleanosCalendario.GLOBAL);
    expect(guardada.mostrarEdadAProtagonistas).toBe(true);
  });

  it('para protagonistas la regla del grupo es un tope: la preferencia personal solo achica lo que se ve', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);
    const propio = { tipo: 'PROPIO' as const, usuarioId: 50 };
    const rango = { desde: '2026-05-01', hasta: '2026-05-31' };
    const configCon = (protagonistas: AlcanceCumpleanosCalendario) => ({
      id: 1,
      alcanceCumpleanosProtagonistas: protagonistas,
      alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario.UNIDAD,
      alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario.GLOBAL,
      mostrarEdadAProtagonistas: false,
    });
    const unidadesGrupo = [
      { id: 1, nombre: 'Manada Lobatos', tipo: TipoUnidad.SECCION_RAMA, rama: { nombre: 'Lobatos', ordenProgresion: 1 } },
      { id: 2, nombre: 'Unidad Scout', tipo: TipoUnidad.SECCION_RAMA, rama: { nombre: 'Scouts', ordenProgresion: 2 } },
      { id: 3, nombre: 'Jefatura', tipo: TipoUnidad.JEFATURA, rama: null },
    ];

    // 1. El grupo dice NADIE: pedir "todos" no muestra ningún cumpleaños.
    prisma.configuracionCalendario.findUnique.mockResolvedValueOnce(configCon(AlcanceCumpleanosCalendario.NADIE));
    prisma.usuario.findUnique.mockResolvedValueOnce({
      calendarioCumpleanosModo: ModoCumpleanosUsuario.GLOBAL,
      calendarioCumpleanosUnidadIds: null,
    });
    const resNadie = await service.listarUnificado(protagonistaLobatos, propio, rango);
    expect(resNadie.items.some((i) => i.origen === 'CUMPLEANOS')).toBe(false);
    expect(prisma.usuario.findMany).not.toHaveBeenCalled();

    // 2. El grupo dice UNIDAD (valor por defecto): pedir "todos" se recorta a la propia sección.
    prisma.usuario.findUnique.mockResolvedValueOnce({
      calendarioCumpleanosModo: ModoCumpleanosUsuario.GLOBAL,
      calendarioCumpleanosUnidadIds: null,
    });
    await service.listarUnificado(protagonistaLobatos, propio, rango);
    expect(prisma.usuario.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { activo: true, asignaciones: { some: { activo: true, unidadId: { in: [1] } } } },
      }),
    );

    // 3. Secciones elegidas: se guardan, pero solo cuentan las secciones donde está el miembro.
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce(unidadesGrupo);
    await expect(
      service.actualizarPreferenciaCumpleanos(protagonistaLobatos, propio, {
        modo: ModoCumpleanosUsuario.SECCIONES,
        unidadIds: [999],
      }),
    ).rejects.toThrow(BadRequestException);
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce(unidadesGrupo);
    const prefSecciones = await service.actualizarPreferenciaCumpleanos(protagonistaLobatos, propio, {
      modo: ModoCumpleanosUsuario.SECCIONES,
      unidadIds: [1, 2, 1],
    });
    expect(prefSecciones.unidadIds).toEqual([1, 2]);
    expect(prisma.usuario.update).toHaveBeenLastCalledWith({
      where: { id: 50 },
      data: { calendarioCumpleanosModo: ModoCumpleanosUsuario.SECCIONES, calendarioCumpleanosUnidadIds: [1, 2] },
    });
    prisma.usuario.findUnique.mockResolvedValueOnce({
      calendarioCumpleanosModo: ModoCumpleanosUsuario.SECCIONES,
      calendarioCumpleanosUnidadIds: [1, 2],
    });
    await service.listarUnificado(protagonistaLobatos, propio, rango);
    expect(prisma.usuario.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { activo: true, asignaciones: { some: { activo: true, unidadId: { in: [1] } } } },
      }),
    );

    // 4. Volver al valor del grupo limpia las secciones.
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce(unidadesGrupo);
    const prefReset = await service.actualizarPreferenciaCumpleanos(protagonistaLobatos, propio, { modo: null });
    expect(prefReset.modoEfectivo).toBe(ModoCumpleanosUsuario.UNIDAD);
    expect(prisma.usuario.update).toHaveBeenLastCalledWith({
      where: { id: 50 },
      data: { calendarioCumpleanosModo: null, calendarioCumpleanosUnidadIds: Prisma.DbNull },
    });

    // 5. Si el grupo habilita GLOBAL, la preferencia "todos" se respeta, sin edad ni link al legajo.
    prisma.configuracionCalendario.findUnique.mockResolvedValueOnce(configCon(AlcanceCumpleanosCalendario.GLOBAL));
    prisma.usuario.findUnique.mockResolvedValueOnce({
      calendarioCumpleanosModo: ModoCumpleanosUsuario.GLOBAL,
      calendarioCumpleanosUnidadIds: null,
    });
    prisma.usuario.findMany.mockResolvedValueOnce([
      {
        id: 88,
        nombre: 'Camila',
        apellido: 'Rojas',
        fechaNacimiento: new Date('2012-05-14T00:00:00.000Z'),
        asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Unidad Scout', tipo: TipoUnidad.SECCION_RAMA } }],
      },
    ]);
    const resGlobal = await service.listarUnificado(protagonistaLobatos, propio, rango);
    const cumpleCamila = resGlobal.items.find((i) => i.origen === 'CUMPLEANOS');
    expect(cumpleCamila?.titulo).toBe('Cumpleaños de Camila Rojas');
    expect(cumpleCamila?.descripcion).toBe('Unidad Scout');
    expect(cumpleCamila?.rutaInterna).toBeNull();
    expect(prisma.usuario.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { activo: true } }));

    // 6. La suscripción tampoco ofrece cumpleaños si el grupo dice NADIE.
    prisma.configuracionCalendario.findUnique.mockResolvedValueOnce(configCon(AlcanceCumpleanosCalendario.NADIE));
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      activo: true,
      calendarioFeedToken: null,
      calendarioFeedOrigenes: null,
      calendarioCumpleanosModo: ModoCumpleanosUsuario.GLOBAL,
      calendarioCumpleanosUnidadIds: null,
    });
    const sub = await service.obtenerSuscripcion(protagonistaLobatos, propio);
    expect(sub.puedeVerCumpleanos).toBe(false);
  });

  it('el feed iCal no responde si el usuario no tiene asignaciones vigentes o no cambió la clave inicial', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);
    const token = 'a'.repeat(64);
    const asignacionVigente = {
      unidadId: 1,
      unidad: { id: 1, nombre: 'Manada', activa: true },
      rol: { id: 1, nombre: 'Protagonista', activo: true, alcancePorDefecto: 'PROPIO', permisos: [] },
    };

    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, activo: true, requiereCambioClave: false, asignaciones: [] });
    await expect(service.generarFeedIcsPorToken(token)).rejects.toThrow(NotFoundException);

    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      activo: true,
      requiereCambioClave: true,
      asignaciones: [asignacionVigente],
    });
    await expect(service.generarFeedIcsPorToken(token)).rejects.toThrow(NotFoundException);
    // Llegó a buscar al usuario: el rechazo no vino del formato del token.
    expect(prisma.usuario.findUnique).toHaveBeenCalledTimes(2);
  });

  it('los vencimientos de una unidad pedida fuera del alcance de tesorería no aparecen', async () => {
    const prisma = crearMockPrisma();
    const service = new CalendarioService(prisma as any);
    // calendario.ver en las unidades 1 y 2, pero cobranzas.ver solo en la 1.
    const educador: AuthUser = {
      sub: 20,
      dni: '20',
      requiereCambioClave: false,
      asignaciones: [
        { unidadId: 1, unidadNombre: 'Manada', rol: 'Educador', alcance: 'UNIDAD', permisos: ['calendario.ver', 'cobranzas.ver'] },
        { unidadId: 2, unidadNombre: 'Scouts', rol: 'Apoyo', alcance: 'UNIDAD', permisos: ['calendario.ver'] },
      ],
    };

    await service.listarUnificado(
      educador,
      { tipo: 'UNIDAD', unidadIds: [1, 2], usuarioIdPropio: 20 },
      { desde: '2026-05-01', hasta: '2026-05-31', unidadId: 2, incluirCumpleanos: false },
    );
    expect(prisma.conceptoCuota.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: { in: [] } }) }),
    );
  });

  it('crearActividad avisa a los destinatarios solo si se marca la casilla, sin incluir a quien la crea', async () => {
    const prisma = crearMockPrisma();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 1, activa: true });
    prisma.actividadCalendario.create.mockImplementation(async ({ data }: any) => ({
      id: 11,
      ...data,
      unidad: { id: 1, nombre: 'Rama Lobatos' },
    }));
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const service = new CalendarioService(prisma as any, avisos as any);
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [1], usuarioIdPropio: 20 };
    const dto = {
      titulo: 'Salida al Parque',
      tipo: TipoActividadCalendario.SALIDA,
      fechaInicio: '2026-06-13T14:30',
      todoElDia: false,
      lugar: 'Parque Sarmiento',
      destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
    };

    await service.crearActividad(educadorLobatos, alcance, dto);
    expect(avisos.crearDelSistema).not.toHaveBeenCalled();

    // Sin avisos.editar no puede avisar a los destinatarios.
    await expect(
      service.crearActividad(educadorLobatos, alcance, { ...dto, notificarAviso: true }),
    ).rejects.toThrow(ForbiddenException);
    expect(avisos.crearDelSistema).not.toHaveBeenCalled();

    const conAvisos: AuthUser = {
      ...educadorLobatos,
      asignaciones: [
        { ...educadorLobatos.asignaciones[0], permisos: [...educadorLobatos.asignaciones[0].permisos, 'avisos.editar'] },
      ],
    };
    await service.crearActividad(conAvisos, alcance, { ...dto, notificarAviso: true });
    expect(avisos.crearDelSistema).toHaveBeenCalledWith(
      expect.objectContaining({
        titulo: 'Nueva actividad: Salida al Parque',
        destinatarioTipo: DestinatarioAvisoTipo.PROTAGONISTAS,
        unidadId: 1,
        excepcionesIds: [educadorLobatos.sub],
      }),
    );
    expect(avisos.crearDelSistema.mock.calls[0][0].mensaje).toContain('sábado 13/06 a las 14:30');
  });
});
