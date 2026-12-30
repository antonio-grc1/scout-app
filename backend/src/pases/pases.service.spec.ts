import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { TipoUnidad, AlcanceRol, EstadoSolicitudPase } from '@prisma/client';
import type { AuthUser } from '../common/types/auth.types.js';
import { PasesService } from './pases.service.js';

const actorGlobalPases: AuthUser = {
  sub: 1,
  dni: '10000001',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Jefatura',
      rol: 'Jefe de Grupo',
      alcance: AlcanceRol.GLOBAL,
      permisos: ['pases.ver', 'pases.editar'],
    },
  ],
};

const mkActorUnidadPases = (unidadIds: number[], sub = 999): AuthUser => ({
  sub,
  dni: String(sub),
  requiereCambioClave: false,
  asignaciones: unidadIds.map((unidadId) => ({
    unidadId,
    unidadNombre: `Unidad ${unidadId}`,
    rol: 'Educador de Rama',
    alcance: AlcanceRol.UNIDAD,
    permisos: ['pases.ver', 'pases.editar'],
  })),
});

describe('PasesService - Validaciones de Rama y Rol', () => {
  const mockTx = {
    asignacionMiembro: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    unidadOrganizativa: {
      findUnique: vi.fn(),
    },
    rol: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
    },
  };

  const mockPrisma = {
    $transaction: vi.fn(async (cb: any) => cb(mockTx)),
  } as any;

  const service = new PasesService(mockPrisma);

  const mockOrigen = {
    id: 10,
    usuarioId: 100,
    unidadId: 2,
    rolId: 1,
    activo: true,
    rol: { id: 1, nombre: 'Protagonista', alcancePorDefecto: AlcanceRol.PROPIO },
    usuario: { id: 100, activo: true, fechaNacimiento: new Date('2015-01-01') },
  };

  it('A3: permite asignar libremente cualquier rol a una sección de rama (desacoplado de requiereRama)', async () => {
    mockTx.asignacionMiembro.findUnique.mockResolvedValueOnce(mockOrigen);
    mockTx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 3,
      nombre: 'Rama Caminantes',
      tipo: TipoUnidad.SECCION_RAMA,
      activa: true,
    });
    mockTx.rol.findUnique.mockResolvedValueOnce({
      id: 4,
      nombre: 'Educador Sin Rama',
      alcancePorDefecto: AlcanceRol.GLOBAL,
      activo: true,
      permisos: [],
    });
    mockTx.asignacionMiembro.updateMany.mockResolvedValueOnce({ count: 1 });
    mockTx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 21,
      usuarioId: 100,
      unidadId: 3,
      rolId: 4,
      unidad: { id: 3, nombre: 'Rama Caminantes' },
      rol: { id: 4, nombre: 'Educador Sin Rama' },
    });

    const resultado = await service.ejecutar(
      { tipo: 'GLOBAL' },
      {
        asignacionOrigenId: 10,
        unidadDestinoId: 3,
        rolDestinoId: 4,
      },
      actorGlobalPases,
    );

    expect((resultado as unknown as { asignacionNueva: Record<string, unknown> }).asignacionNueva.rolId).toBe(4);
    expect((resultado as unknown as { asignacionNueva: Record<string, unknown> }).asignacionNueva.unidadId).toBe(3);
  });

  it('rechaza si un Educador de Unidad (alcance UNIDAD) intenta otorgar Jefe de Grupo', async () => {
    mockTx.asignacionMiembro.findUnique.mockResolvedValueOnce(mockOrigen);
    mockTx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 6,
      nombre: 'Jefatura de Grupo',
      tipo: TipoUnidad.JEFATURA,
      activa: true,
    });
    mockTx.rol.findUnique.mockResolvedValueOnce({
      id: 3,
      nombre: 'Jefe de Grupo',
      alcancePorDefecto: AlcanceRol.GLOBAL,
    });

    await expect(
      service.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [2] },
        {
          asignacionOrigenId: 10,
          unidadDestinoId: 6,
          rolDestinoId: 3,
        },
        mkActorUnidadPases([2]),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('un educador de unidad no mueve a alguien que además tiene una asignación global', async () => {
    const asignacionesActivas = vi.fn().mockResolvedValue([
      { id: 10, usuarioId: 100, unidadId: 2, rol: { alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] } },
      { id: 12, usuarioId: 100, unidadId: 1, rol: { alcancePorDefecto: AlcanceRol.GLOBAL, permisos: [] } },
    ]);
    const tx: any = {
      asignacionMiembro: {
        findMany: vi.fn().mockResolvedValueOnce([mockOrigen]).mockImplementation(asignacionesActivas),
        updateMany: vi.fn(),
        create: vi.fn(),
      },
    };
    const svc = new PasesService({ $transaction: vi.fn(async (cb: any) => cb(tx)) } as any);

    await expect(
      svc.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [2] },
        { asignacionOrigenId: 10, unidadDestinoId: 3, rolDestinoId: 1 },
        mkActorUnidadPases([2]),
      ),
    ).rejects.toThrow(/mover a alguien con alcance global/);
    expect(tx.asignacionMiembro.updateMany).not.toHaveBeenCalled();
    expect(tx.asignacionMiembro.create).not.toHaveBeenCalled();
  });

  it('permite que un Educador de Unidad ejecute el pase entre ramas con rol Protagonista', async () => {
    mockTx.asignacionMiembro.findUnique.mockResolvedValueOnce(mockOrigen);
    mockTx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 3,
      nombre: 'Rama Caminantes',
      tipo: TipoUnidad.SECCION_RAMA,
      activa: true,
    });
    mockTx.rol.findUnique.mockResolvedValueOnce({
      id: 1,
      nombre: 'Protagonista',
      alcancePorDefecto: AlcanceRol.PROPIO,
    });
    mockTx.asignacionMiembro.updateMany.mockResolvedValueOnce({ count: 1 });
    mockTx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 11,
      usuarioId: 100,
      unidadId: 3,
      rolId: 1,
      unidad: { id: 3, nombre: 'Rama Caminantes' },
      rol: { id: 1, nombre: 'Protagonista' },
    });

    const resultado = await service.ejecutar(
      { tipo: 'UNIDAD', unidadIds: [2] },
      {
        asignacionOrigenId: 10,
        unidadDestinoId: 3,
        rolDestinoId: 1,
      },
      mkActorUnidadPases([2]),
    );

    expect(resultado).toBeDefined();
    expect(resultado.usuarioId).toBe(100);
    expect((resultado as unknown as { asignacionNueva: Record<string, unknown> }).asignacionNueva.unidadId).toBe(3);
  });

  it('asigna automáticamente Educador Sin Rama al pasar a SIN_RAMA_APOYO sin especificar rol', async () => {
    const origenRover = {
      ...mockOrigen,
      usuario: { id: 100, activo: true, fechaNacimiento: new Date('2004-01-01') },
    };
    mockTx.asignacionMiembro.findUnique.mockResolvedValueOnce(origenRover);
    mockTx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 7,
      nombre: 'Educadores Sin Rama / Apoyo',
      tipo: TipoUnidad.SIN_RAMA_APOYO,
      activa: true,
    });
    mockTx.rol.findFirst.mockResolvedValueOnce({
      id: 4,
      nombre: 'Educador Sin Rama',
      tipoMiembro: 'EDUCADOR',
      requiereRama: false,
      alcancePorDefecto: AlcanceRol.GLOBAL,
    });
    mockTx.asignacionMiembro.updateMany.mockResolvedValueOnce({ count: 1 });
    mockTx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 12,
      usuarioId: 100,
      unidadId: 7,
      rolId: 4,
      unidad: { id: 7, nombre: 'Educadores Sin Rama / Apoyo' },
      rol: { id: 4, nombre: 'Educador Sin Rama' },
    });

    const resultado = await service.ejecutar(
      { tipo: 'GLOBAL' },
      {
        asignacionOrigenId: 10,
        unidadDestinoId: 7,
      },
      actorGlobalPases,
    );

    expect(resultado).toBeDefined();
    expect(mockTx.rol.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tipoMiembro: 'EDUCADOR',
          requiereRama: false,
          permisos: expect.objectContaining({
            none: expect.objectContaining({
              permiso: expect.objectContaining({
                clave: expect.objectContaining({
                  in: expect.arrayContaining(['organizacion.editar', 'caja.editar']),
                }),
              }),
            }),
          }),
        }),
        orderBy: { id: 'asc' },
      }),
    );
    expect((resultado as unknown as { asignacionNueva: Record<string, unknown> }).asignacionNueva.rolId).toBe(4);
  });

  it('asigna automáticamente Educador de Rama al pasar un Rover egresado a una sección de rama sin rol especificado', async () => {
    const origenRover = {
      ...mockOrigen,
      usuario: { id: 100, activo: true, fechaNacimiento: new Date('2004-01-01') },
    };
    mockTx.asignacionMiembro.findUnique.mockResolvedValueOnce(origenRover);
    mockTx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 1,
      nombre: 'Rama Lobatos',
      tipo: TipoUnidad.SECCION_RAMA,
      activa: true,
    });
    mockTx.rol.findFirst.mockResolvedValueOnce({
      id: 2,
      nombre: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      requiereRama: true,
      alcancePorDefecto: AlcanceRol.UNIDAD,
    });
    mockTx.asignacionMiembro.updateMany.mockResolvedValueOnce({ count: 1 });
    mockTx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 13,
      usuarioId: 100,
      unidadId: 1,
      rolId: 2,
      unidad: { id: 1, nombre: 'Rama Lobatos' },
      rol: { id: 2, nombre: 'Educador de Rama' },
    });

    const resultado = await service.ejecutar(
      { tipo: 'GLOBAL' },
      {
        asignacionOrigenId: 10,
        unidadDestinoId: 1,
      },
      actorGlobalPases,
    );

    expect(resultado).toBeDefined();
    expect((resultado as unknown as { asignacionNueva: Record<string, unknown> }).asignacionNueva.rolId).toBe(2);
  });

  it('candidatos incluye secciones de rama y sin rama para un pase de egreso (Rover >= 22 años)', async () => {
    mockPrisma.rama = {
      findMany: vi.fn().mockResolvedValue([
        { id: 1, nombre: 'Lobatos', ordenProgresion: 1, edadMinima: 7, edadMaxima: 9 },
        { id: 4, nombre: 'Rover', ordenProgresion: 4, edadMinima: 18, edadMaxima: 21 },
      ]),
    };
    mockPrisma.unidadOrganizativa = {
      findMany: vi.fn().mockResolvedValue([
        { id: 1, nombre: 'Manada Roca de la Paz', tipo: TipoUnidad.SECCION_RAMA, ramaId: 1 },
        { id: 5, nombre: 'Comunidad Rover', tipo: TipoUnidad.SECCION_RAMA, ramaId: 4 },
        { id: 7, nombre: 'Equipo de Apoyo', tipo: TipoUnidad.SIN_RAMA_APOYO, ramaId: null },
      ]),
    };
    mockPrisma.asignacionMiembro = {
      findMany: vi.fn().mockResolvedValue([
        {
          id: 50,
          unidadId: 5,
          activo: true,
          rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA' },
          unidad: {
            id: 5,
            nombre: 'Comunidad Rover',
            tipo: TipoUnidad.SECCION_RAMA,
            rama: { id: 4, nombre: 'Rover', edadMinima: 18, edadMaxima: 21, ordenProgresion: 4 },
          },
          usuario: {
            id: 200,
            dni: '44000111',
            nombre: 'Juan',
            apellido: 'Pérez',
            fechaNacimiento: new Date('2004-01-01'),
            activo: true,
          },
        },
      ]),
    };

    const candidatos = await service.candidatos({ tipo: 'GLOBAL' }, {});
    expect(candidatos).toHaveLength(1);
    expect(candidatos[0].tipo).toBe('EGRESO');
    const unidadesIds = candidatos[0].unidadesDestino.map((u: any) => u.id);
    expect(unidadesIds).toContain(7); // Equipo de Apoyo
    expect(unidadesIds).toContain(1); // Manada Roca de la Paz
    expect(unidadesIds).toContain(5); // Comunidad Rover
  });

  it('P2-5: ejecutarLote precarga asignaciones, roles y unidades en lote evitando N+1 findUnique', async () => {
    const asigFindMany = vi.fn().mockResolvedValue([
      {
        id: 1,
        activo: true,
        esPrincipal: true,
        usuarioId: 10,
        unidadId: 1,
        rolId: 1,
        usuario: { id: 10, activo: true, fechaNacimiento: new Date('2015-01-01') },
        unidad: { id: 1, tipo: TipoUnidad.SECCION_RAMA, activa: true, rama: null },
        rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      },
      {
        id: 2,
        activo: true,
        esPrincipal: true,
        usuarioId: 11,
        unidadId: 1,
        rolId: 1,
        usuario: { id: 11, activo: true, fechaNacimiento: new Date('2015-02-01') },
        unidad: { id: 1, tipo: TipoUnidad.SECCION_RAMA, activa: true, rama: null },
        rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      },
    ]);
    const asigFindUnique = vi.fn();
    const unidadFindMany = vi.fn().mockResolvedValue([
      { id: 2, nombre: 'Unidad', tipo: TipoUnidad.SECCION_RAMA, activa: true },
    ]);
    const tx: any = {
      rama: { findFirst: vi.fn().mockResolvedValue({ edadMaxima: 21 }) },
      asignacionMiembro: {
        findMany: asigFindMany,
        findUnique: asigFindUnique,
        findFirst: vi.fn().mockResolvedValue(null),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockResolvedValue({ id: 99, unidad: { id: 2, nombre: 'Unidad' }, rol: { id: 1, nombre: 'Protagonista' } }),
      },
      unidadOrganizativa: { findMany: unidadFindMany, findUnique: vi.fn() },
    };
    const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
    const pasesSvc = new PasesService(prisma);

    const res = await pasesSvc.ejecutarLote(
      { tipo: 'GLOBAL' },
      {
        pases: [
          { asignacionOrigenId: 1, unidadDestinoId: 2 },
          { asignacionOrigenId: 2, unidadDestinoId: 2 },
        ],
      },
      actorGlobalPases,
    );
    expect(res.total).toBe(2);
    expect(asigFindMany).toHaveBeenCalledTimes(1);
    expect(asigFindUnique).not.toHaveBeenCalled();
    expect(unidadFindMany).toHaveBeenCalledTimes(1);
  });
});

describe('PasesService - Reglas de Alcance, Progresión y Solicitudes en Dos Pasos', () => {
  const ramasActivas = [
    { id: 1, ordenProgresion: 1 }, // Manada
    { id: 2, ordenProgresion: 2 }, // Unidad Scout
    { id: 3, ordenProgresion: 3 }, // Caminantes
    { id: 4, ordenProgresion: 4 }, // Rover
  ];

  const crearTxBase = () => ({
    rama: {
      findFirst: vi.fn().mockResolvedValue({ edadMaxima: 21 }),
      findMany: vi.fn().mockResolvedValue(ramasActivas),
    },
    asignacionMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      create: vi.fn(),
    },
    unidadOrganizativa: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(1),
    },
    rol: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
    },
    solicitudPase: {
      findFirst: vi.fn().mockResolvedValue(null),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  });

  it('bloquea a un usuario UNIDAD si intenta mover a un EDUCADOR o asignar rol EDUCADOR', async () => {
    const tx = crearTxBase();
    const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
    const service = new PasesService(prisma);

    // Caso 1: origen EDUCADOR
    tx.asignacionMiembro.findUnique.mockResolvedValueOnce({
      id: 10,
      usuarioId: 100,
      unidadId: 1,
      rolId: 2,
      activo: true,
      rol: { id: 2, nombre: 'Educador', tipoMiembro: 'EDUCADOR', alcancePorDefecto: AlcanceRol.UNIDAD, permisos: [] },
      unidad: { id: 1, tipo: TipoUnidad.SECCION_RAMA, ramaId: 1 },
      usuario: { id: 100, activo: true, fechaNacimiento: new Date('1990-01-01') },
    });
    await expect(
      service.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 },
        { asignacionOrigenId: 10, unidadDestinoId: 1 },
        mkActorUnidadPases([1]),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Caso 2: protagonista destino rol EDUCADOR (ej. Rover -> Educador)
    tx.asignacionMiembro.findUnique.mockResolvedValueOnce({
      id: 11,
      usuarioId: 101,
      unidadId: 4,
      rolId: 1,
      activo: true,
      rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      unidad: { id: 4, tipo: TipoUnidad.SECCION_RAMA, ramaId: 4 },
      usuario: { id: 101, activo: true, fechaNacimiento: new Date('2004-01-01') },
    });
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 1,
      nombre: 'Manada A',
      tipo: TipoUnidad.SECCION_RAMA,
      ramaId: 1,
      activa: true,
    });
    tx.rol.findUnique.mockResolvedValueOnce({
      id: 2,
      nombre: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      requiereRama: true,
      alcancePorDefecto: AlcanceRol.UNIDAD,
    });

    await expect(
      service.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [4], usuarioIdPropio: 999 },
        { asignacionOrigenId: 11, unidadDestinoId: 1, rolDestinoId: 2 },
        mkActorUnidadPases([4]),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('bloquea a un usuario UNIDAD si salta más de una rama o retrocede a una rama anterior', async () => {
    const tx = crearTxBase();
    const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
    const service = new PasesService(prisma);

    const origenManada = {
      id: 20,
      usuarioId: 102,
      unidadId: 1,
      rolId: 1,
      activo: true,
      rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', requiereRama: true, alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      unidad: { id: 1, tipo: TipoUnidad.SECCION_RAMA, ramaId: 1 },
      usuario: { id: 102, activo: true, fechaNacimiento: new Date('2015-01-01') },
    };

    // Salto Manada (1) -> Caminantes (3)
    tx.asignacionMiembro.findUnique.mockResolvedValueOnce(origenManada);
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 5,
      nombre: 'Caminantes',
      tipo: TipoUnidad.SECCION_RAMA,
      ramaId: 3,
      activa: true,
    });
    tx.rol.findUnique.mockResolvedValueOnce(origenManada.rol);

    await expect(
      service.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 },
        { asignacionOrigenId: 20, unidadDestinoId: 5, rolDestinoId: 1 },
        mkActorUnidadPases([1]),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Retroceso Caminantes (3) -> Unidad Scout (2)
    tx.asignacionMiembro.findUnique.mockResolvedValueOnce({
      ...origenManada,
      unidadId: 5,
      unidad: { id: 5, tipo: TipoUnidad.SECCION_RAMA, ramaId: 3 },
    });
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 3,
      nombre: 'Unidad Scout A',
      tipo: TipoUnidad.SECCION_RAMA,
      ramaId: 2,
      activa: true,
    });
    tx.rol.findUnique.mockResolvedValueOnce(origenManada.rol);

    await expect(
      service.ejecutar(
        { tipo: 'UNIDAD', unidadIds: [5], usuarioIdPropio: 999 },
        { asignacionOrigenId: 20, unidadDestinoId: 3, rolDestinoId: 1 },
        mkActorUnidadPases([5]),
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('crea SolicitudPase PENDIENTE cuando UNIDAD pasa a rama multi-sección fuera de alcance, y se aprueba en destino', async () => {
    const tx = crearTxBase();
    tx.unidadOrganizativa.count.mockResolvedValueOnce(2); // Rama destino tiene 2 secciones activas
    tx.asignacionMiembro.findUnique.mockResolvedValueOnce({
      id: 30,
      usuarioId: 103,
      unidadId: 1,
      rolId: 1,
      activo: true,
      rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', requiereRama: true, alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      unidad: { id: 1, tipo: TipoUnidad.SECCION_RAMA, ramaId: 1 },
      usuario: { id: 103, activo: true, fechaNacimiento: new Date('2015-01-01') },
    });
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 3,
      nombre: 'Unidad Scout A',
      tipo: TipoUnidad.SECCION_RAMA,
      ramaId: 2,
      activa: true,
    });
    tx.rol.findUnique.mockResolvedValueOnce({
      id: 1,
      nombre: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      requiereRama: true,
      alcancePorDefecto: AlcanceRol.PROPIO,
    });
    tx.solicitudPase.create.mockResolvedValueOnce({
      id: 77,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
    });

    const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
    const service = new PasesService(prisma);

    const resultadoSolicitud: any = await service.ejecutar(
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 },
      { asignacionOrigenId: 30, unidadDestinoId: 3, rolDestinoId: 1 },
      mkActorUnidadPases([1], 999),
    );

    expect(resultadoSolicitud.pendienteAprobacion).toBe(true);
    expect(resultadoSolicitud.solicitud.id).toBe(77);
    expect(tx.asignacionMiembro.updateMany).not.toHaveBeenCalled();

    // Emisor no puede aprobar su propia solicitud saliente
    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 77,
      asignacionOrigenId: 30,
      usuarioId: 103,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      rolDestinoId: 1,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadDestino: { id: 3, ramaId: 2, tipo: TipoUnidad.SECCION_RAMA, activa: true },
      rolDestino: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      asignacionOrigen: {
        id: 30,
        activo: true,
        rol: { id: 1, tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
        unidad: { id: 1, ramaId: 1 },
        usuario: { id: 103, activo: true, fechaNacimiento: new Date('2015-01-01') },
      },
    });
    await expect(
      service.aprobarSolicitud(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 },
        77,
        {},
        mkActorUnidadPases([1], 999),
      ),
    ).rejects.toThrow(ForbiddenException);

    // Unidad destino aprueba (redirigiendo a Unidad Scout B = 4 dentro de misma ramaId=2)
    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 77,
      asignacionOrigenId: 30,
      usuarioId: 103,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      rolDestinoId: 1,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadDestino: { id: 3, ramaId: 2, tipo: TipoUnidad.SECCION_RAMA, activa: true },
      rolDestino: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
      asignacionOrigen: {
        id: 30,
        activo: true,
        rol: { id: 1, tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
        unidad: { id: 1, ramaId: 1 },
        usuario: { id: 103, activo: true, fechaNacimiento: new Date('2015-01-01') },
      },
    });
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 4,
      ramaId: 2,
      tipo: TipoUnidad.SECCION_RAMA,
      activa: true,
    });
    tx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 31,
      usuarioId: 103,
      unidadId: 4,
      rolId: 1,
      unidad: { id: 4, nombre: 'Unidad Scout B' },
      rol: { id: 1, nombre: 'Protagonista' },
    });

    const aprobacion = await service.aprobarSolicitud(
      { tipo: 'UNIDAD', unidadIds: [3, 4], usuarioIdPropio: 888 },
      77,
      { unidadDestinoId: 4 },
      mkActorUnidadPases([3, 4], 888),
    );
    expect(aprobacion.aprobada).toBe(true);
    expect(aprobacion.asignacionNueva.unidadId).toBe(4);
  });

  it('permite rechazar a la unidad receptora (RECHAZADA) o cancelar a la emisora (CANCELADA)', async () => {
    const tx = crearTxBase();
    const prisma: any = { $transaction: vi.fn(async (cb: any) => cb(tx)) };
    const service = new PasesService(prisma);

    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 88,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      estado: EstadoSolicitudPase.PENDIENTE,
    });
    const resRechazo = await service.rechazarSolicitud(
      { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 888 },
      88,
      { motivo: 'Seccion llena' },
      888,
    );
    expect(resRechazo.estado).toBe(EstadoSolicitudPase.RECHAZADA);

    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 89,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      estado: EstadoSolicitudPase.PENDIENTE,
    });
    const resCancel = await service.rechazarSolicitud(
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 },
      89,
      {},
      999,
    );
    expect(resCancel.estado).toBe(EstadoSolicitudPase.CANCELADA);
  });

  it('aprobarSolicitud verifica assertPuedeOtorgar sobre la unidad redirigida y rechaza objetivos GLOBAL para no globales', async () => {
    const tx = crearTxBase();
    const rolUnidadDestino = {
      id: 2,
      nombre: 'Subjefe',
      tipoMiembro: 'PROTAGONISTA',
      alcancePorDefecto: AlcanceRol.UNIDAD,
      activo: true,
      permisos: [{ permiso: { clave: 'padron.ver' } }],
    };
    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 91,
      asignacionOrigenId: 30,
      usuarioId: 103,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      rolDestinoId: 2,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadDestino: { id: 3, ramaId: 2, tipo: TipoUnidad.SECCION_RAMA, activa: true },
      rolDestino: rolUnidadDestino,
      asignacionOrigen: {
        id: 30,
        usuarioId: 103,
        unidadId: 1,
        rolId: 1,
        activo: true,
        rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
        unidad: { id: 1, rama: { id: 1, nombre: 'Manada' } },
        usuario: {
          id: 103,
          activo: true,
          fechaNacimiento: new Date('2015-01-01'),
          tipoMiembro: 'PROTAGONISTA',
          asignaciones: [
            {
              unidadId: 99,
              activo: true,
              rol: { id: 99, nombre: 'Global', alcancePorDefecto: AlcanceRol.GLOBAL, permisos: [] },
            },
          ],
        },
      },
    });
    const service = new PasesService({ $transaction: vi.fn(async (cb: any) => cb(tx)) } as any);
    const actorMultiUnidad: AuthUser = {
      sub: 20,
      dni: '20111222',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 3,
          unidadNombre: 'Scout A',
          rol: 'Dirigente',
          alcance: AlcanceRol.UNIDAD,
          permisos: ['pases.editar', 'padron.ver'],
        },
        {
          unidadId: 4,
          unidadNombre: 'Scout B',
          rol: 'Ayudante',
          alcance: AlcanceRol.UNIDAD,
          permisos: ['pases.editar'],
        },
      ],
    };

    await expect(
      service.aprobarSolicitud({ tipo: 'UNIDAD', unidadIds: [3, 4], usuarioIdPropio: 20 }, 91, {}, actorMultiUnidad),
    ).rejects.toThrow(ForbiddenException);

    // Ahora sin asignación GLOBAL en el objetivo, redirigiendo a unidad 4 donde el actor no tiene padron.ver
    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 92,
      asignacionOrigenId: 30,
      usuarioId: 103,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      rolDestinoId: 2,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadDestino: { id: 3, ramaId: 2, tipo: TipoUnidad.SECCION_RAMA, activa: true },
      rolDestino: rolUnidadDestino,
      asignacionOrigen: {
        id: 30,
        usuarioId: 103,
        unidadId: 1,
        rolId: 1,
        activo: true,
        rol: { id: 1, nombre: 'Protagonista', tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
        unidad: { id: 1, rama: { id: 1, nombre: 'Manada' } },
        usuario: { id: 103, activo: true, fechaNacimiento: new Date('2015-01-01'), tipoMiembro: 'PROTAGONISTA', asignaciones: [] },
      },
    });
    tx.unidadOrganizativa.findUnique.mockResolvedValueOnce({
      id: 4,
      ramaId: 2,
      tipo: TipoUnidad.SECCION_RAMA,
      activa: true,
    });

    await expect(
      service.aprobarSolicitud(
        { tipo: 'UNIDAD', unidadIds: [3, 4], usuarioIdPropio: 20 },
        92,
        { unidadDestinoId: 4 },
        actorMultiUnidad,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite a la unidad destino aprobar una solicitud de un protagonista de otra unidad y envía resueltoAt (no resueltaAt)', async () => {
    const tx = crearTxBase();
    const rolProtagonista = {
      id: 1,
      nombre: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      alcancePorDefecto: AlcanceRol.PROPIO,
      activo: true,
      permisos: [],
    };
    const rolDestino = {
      id: 2,
      nombre: 'Caminante',
      tipoMiembro: 'PROTAGONISTA',
      alcancePorDefecto: AlcanceRol.PROPIO,
      activo: true,
      permisos: [],
    };
    tx.solicitudPase.findUnique.mockResolvedValueOnce({
      id: 93,
      asignacionOrigenId: 30,
      usuarioId: 103,
      unidadOrigenId: 1,
      unidadDestinoId: 3,
      rolDestinoId: 2,
      estado: EstadoSolicitudPase.PENDIENTE,
      unidadDestino: { id: 3, ramaId: 2, tipo: TipoUnidad.SECCION_RAMA, activa: true },
      rolDestino,
      asignacionOrigen: {
        id: 30,
        usuarioId: 103,
        unidadId: 1,
        rolId: 1,
        activo: true,
        esPrincipal: true,
        rol: rolProtagonista,
        unidad: { id: 1, rama: { id: 1, nombre: 'Manada' } },
        usuario: {
          id: 103,
          activo: true,
          fechaNacimiento: new Date('2012-01-01'),
          tipoMiembro: 'PROTAGONISTA',
          asignaciones: [
            {
              id: 30,
              unidadId: 1,
              activo: true,
              rol: rolProtagonista,
            },
          ],
        },
      },
    });
    tx.asignacionMiembro.findUnique.mockResolvedValue({ esPrincipal: true });
    tx.asignacionMiembro.create.mockResolvedValueOnce({
      id: 31,
      usuarioId: 103,
      unidadId: 3,
      rolId: 2,
      unidad: { id: 3, nombre: 'Unidad Scout' },
      rol: { id: 2, nombre: 'Caminante' },
    });

    const service = new PasesService({ $transaction: vi.fn(async (cb: any) => cb(tx)) } as any);
    const actorReceptor = mkActorUnidadPases([3], 20);

    const res = await service.aprobarSolicitud(
      { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 },
      93,
      {},
      actorReceptor,
    );

    expect(res.aprobada).toBe(true);
    const cancelCall = tx.solicitudPase.updateMany.mock.calls.find(
      (c: any[]) => c[0]?.data?.estado === EstadoSolicitudPase.CANCELADA,
    );
    expect(cancelCall).toBeTruthy();
    expect(cancelCall![0].data.resueltoAt).toBeInstanceOf(Date);
    expect(cancelCall![0].data.resueltaAt).toBeUndefined();
  });
});

describe('PasesService - Avisos de solicitudes de pase', () => {
  const aprobador = (usuarioId: number, unidadId: number, alcance: AlcanceRol) => ({
    usuarioId,
    unidadId,
    rol: {
      nombre: 'Rol',
      alcancePorDefecto: alcance,
      permisos: [{ alcance, permiso: { clave: 'pases.editar' } }],
    },
  });

  it('avisa a quienes pueden aprobar en la unidad destino y a los globales, no a otras unidades ni al actor', async () => {
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const prisma: any = {
      $transaction: vi.fn().mockResolvedValue([
        {
          usuarioId: 100,
          pendienteAprobacion: true,
          solicitud: { usuarioId: 100, unidadOrigen: { nombre: 'Manada A' }, unidadDestino: { id: 7, nombre: 'Tropa B' } },
        },
      ]),
      asignacionMiembro: {
        findMany: vi.fn().mockResolvedValue([
          aprobador(10, 7, AlcanceRol.UNIDAD),
          aprobador(11, 8, AlcanceRol.UNIDAD),
          aprobador(12, 1, AlcanceRol.GLOBAL),
          aprobador(999, 2, AlcanceRol.UNIDAD),
        ]),
      },
      usuario: { findMany: vi.fn().mockResolvedValue([{ id: 100, nombre: 'Ana', apellido: 'Paz' }]) },
    };
    const service = new PasesService(prisma, undefined, avisos as any);

    await service.ejecutar(
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 999 },
      { asignacionOrigenId: 10, unidadDestinoId: 7 },
      mkActorUnidadPases([2]),
    );

    expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);
    const dto = avisos.crearDelSistema.mock.calls[0][0];
    expect(dto.usuariosIds).toEqual([10, 12]);
    expect(dto.titulo).toBe('Solicitud de pase a Tropa B');
    expect(dto.mensaje).toContain('Ana Paz (desde Manada A)');
  });

  it('avisa a quien pidió el pase cuando otro lo rechaza, con el motivo', async () => {
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const prisma: any = {
      $transaction: vi.fn().mockResolvedValue({ solicitudId: 5, estado: EstadoSolicitudPase.RECHAZADA }),
      solicitudPase: {
        findUnique: vi.fn().mockResolvedValue({
          estado: EstadoSolicitudPase.RECHAZADA,
          motivoRechazo: 'Sin cupo',
          solicitadoPorId: 50,
          usuario: { nombre: 'Ana', apellido: 'Paz' },
          unidadDestino: { nombre: 'Tropa B' },
        }),
      },
    };
    const service = new PasesService(prisma, undefined, avisos as any);

    await service.rechazarSolicitud({ tipo: 'GLOBAL' }, 5, { motivo: 'Sin cupo' }, 60);
    expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);
    const dto = avisos.crearDelSistema.mock.calls[0][0];
    expect(dto.usuariosIds).toEqual([50]);
    expect(dto.titulo).toBe('Pase rechazado: Ana Paz');
    expect(dto.mensaje).toContain('Motivo: Sin cupo');

    avisos.crearDelSistema.mockClear();
    await service.rechazarSolicitud({ tipo: 'GLOBAL' }, 5, { motivo: 'Sin cupo' }, 50);
    expect(avisos.crearDelSistema).not.toHaveBeenCalled();
  });
});
