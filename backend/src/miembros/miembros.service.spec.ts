import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AlcanceRol, TipoUnidad } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  ActualizarMiPerfilSchema,
  CrearNotaMiembroSchema,
  EditarMiembroSchema,
} from './miembros.dto.js';
import { MIEMBRO_SELECT, MiembrosService } from './miembros.service.js';

describe('DNI en los esquemas de miembro', () => {
  it('guarda el documento sin puntos, espacios ni guiones (extranjeros incluidos)', () => {
    expect(EditarMiembroSchema.parse({ dni: ' 990101-12345 ' })).toEqual({ dni: '99010112345' });
    expect(EditarMiembroSchema.parse({ dni: '30.111.222' })).toEqual({ dni: '30111222' });
    expect(EditarMiembroSchema.safeParse({ dni: '---' }).success).toBe(false);
  });
});

describe('MiembrosService - Permisos Granulares por Campo', () => {
  const crearMockPrisma = () => {
    const mock: any = {
      usuario: {
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb: any) => cb(mock)),
    };
    return mock;
  };

  const usuarioObjetivo = {
    id: 10,
    dni: '30111222',
    nombre: 'Juan',
    apellido: 'Pérez',
    fechaNacimiento: new Date('2010-05-15T00:00:00.000Z'),
    emailContacto: 'juan@test.com',
    telefonoContacto: '11223344',
    activo: true,
    datosFijosJson: { domicilio: 'Calle 123' },
    asignaciones: [{ unidadId: 1, rolId: 1, activo: true, rol: { alcancePorDefecto: 'UNIDAD' } }],
  };

  const alcanceGlobal: AlcanceAcceso = { tipo: 'GLOBAL' };

  it('rechaza modificación de datos si solo tiene padron.ver (sin padron.editar)', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValue(usuarioObjetivo);

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Scout',
          rol: 'Educador',
          alcance: 'GLOBAL',
          permisos: ['padron.ver'], // carece de padron.editar
        },
      ],
    };

    await expect(
      service.editar(actor, alcanceGlobal, 10, {
        nombre: 'Nuevo Nombre',
      }),
    ).rejects.toThrow(/No tiene permiso para modificar: nombre/);
  });

  it('permite modificar identidad si el actor tiene padron.editar', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce({ ...usuarioObjetivo, nombre: 'Juan Carlos' });

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Jefe',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'padron.editar'],
        },
      ],
    };

    const res = await service.editar(actor, alcanceGlobal, 10, {
      nombre: 'Juan Carlos',
    });

    expect(prisma.usuario.update).toHaveBeenCalled();
    expect(res.nombre).toBe('Juan Carlos');
  });

  it('permite a un usuario con permiso padron.editar cambiar el nombre de un miembro de su unidad sin error 403', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce({ ...usuarioObjetivo, nombre: 'Juan Modificado' });

    const service = new MiembrosService(prisma);
    const actorEducadorUnidad: AuthUser = {
      sub: 88,
      dni: '88888888',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Manada',
          rol: 'Dirigente',
          alcance: 'UNIDAD',
          permisos: ['padron.ver', 'padron.editar'],
        },
      ],
    };

    const alcanceUnidad: AlcanceAcceso = {
      tipo: 'UNIDAD',
      unidadIds: [1],
    };

    const res = await service.editar(actorEducadorUnidad, alcanceUnidad, 10, {
      nombre: 'Juan Modificado',
    });

    expect(prisma.usuario.update).toHaveBeenCalled();
    expect(res.nombre).toBe('Juan Modificado');
  });

  const actorUnidad = (permisos: string[]): AuthUser => ({
    sub: 88,
    dni: '88888888',
    requiereCambioClave: false,
    asignaciones: [{ unidadId: 1, unidadNombre: 'Manada', rol: 'Dirigente', alcance: 'UNIDAD', permisos }],
  });
  const alcanceUnidad1: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1] };

  it('rechaza cambiar alergias o dieta de otro miembro sin legajos.editar', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    const service = new MiembrosService(prisma);
    await expect(
      service.editar(actorUnidad(['padron.ver', 'padron.editar']), alcanceUnidad1, 10, {
        datosFijosJson: { domicilio: 'Calle 123', alergias_tipos: ['MANI'] },
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('permite cambiar alergias con padron.editar y legajos.editar sobre la unidad', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce(usuarioObjetivo);
    const service = new MiembrosService(prisma);
    await service.editar(actorUnidad(['padron.ver', 'padron.editar', 'legajos.editar']), alcanceUnidad1, 10, {
      datosFijosJson: { domicilio: 'Calle 123', alergias_tipos: ['MANI'] },
    });
    expect(prisma.usuario.update).toHaveBeenCalled();
  });

  it('rechaza cambiar medicación u otro dato clínico de otro miembro sin legajos.editar', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    const service = new MiembrosService(prisma);
    await expect(
      service.editar(actorUnidad(['padron.ver', 'padron.editar']), alcanceUnidad1, 10, {
        datosFijosJson: { esta_anticoagulado: 'SI', anticoagulado_droga: 'Warfarina' },
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  describe('datos de salud en el padrón', () => {
    const conSalud = {
      ...usuarioObjetivo,
      datosFijosJson: { domicilio: 'Calle 123', esta_anticoagulado: 'SI', medicacion_habitual: 'X', tiene_cud: true },
    };

    it('quien solo tiene padron.ver no recibe la ficha médica', async () => {
      const prisma = crearMockPrisma();
      prisma.usuario.findFirst.mockResolvedValueOnce(conSalud);
      const service = new MiembrosService(prisma);

      const res = await service.obtener(alcanceUnidad1, 10, undefined, actorUnidad(['padron.ver']));
      expect(res.datosFijosJson).toEqual({ domicilio: 'Calle 123' });
    });

    it('con legajos.ver sobre la unidad del miembro, o sobre uno mismo, se ve completa', async () => {
      const prisma = crearMockPrisma();
      prisma.usuario.findFirst.mockResolvedValueOnce(conSalud).mockResolvedValueOnce({ ...conSalud, id: 88 });
      const service = new MiembrosService(prisma);

      const conLegajos = await service.obtener(alcanceUnidad1, 10, undefined, actorUnidad(['padron.ver', 'legajos.ver']));
      expect(conLegajos.datosFijosJson).toEqual(conSalud.datosFijosJson);
      const propio = await service.obtener(alcanceUnidad1, 88, undefined, actorUnidad(['padron.ver']));
      expect(propio.datosFijosJson).toEqual(conSalud.datosFijosJson);
    });

    it('en un ciclo pasado la ficha médica solo se ve con legajos.ver global', async () => {
      const prisma = crearMockPrisma();
      prisma.usuario.findFirst.mockResolvedValueOnce(conSalud);
      const service = new MiembrosService(prisma);

      const res = await service.obtener(alcanceUnidad1, 10, 2020, actorUnidad(['padron.ver', 'legajos.ver']));
      expect(res.datosFijosJson).toEqual({ domicilio: 'Calle 123' });
    });
  });

  it('no exige legajos.editar si los datos fijos no tocan salud', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce(usuarioObjetivo);
    const service = new MiembrosService(prisma);
    await service.editar(actorUnidad(['padron.ver', 'padron.editar']), alcanceUnidad1, 10, {
      datosFijosJson: { domicilio: 'Calle 456' },
    });
    expect(prisma.usuario.update).toHaveBeenCalled();
  });

  it('no exige permiso de edición sobre un campo si el valor enviado es idéntico al actual', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce({ ...usuarioObjetivo, telefonoContacto: '99887766' });

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Scout',
          rol: 'Educador',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'padron.editar'],
        },
      ],
    };

    // Envía nombre idéntico pero cambia teléfono
    const res = await service.editar(actor, alcanceGlobal, 10, {
      nombre: 'Juan',
      telefonoContacto: '99887766',
    });

    expect(prisma.usuario.update).toHaveBeenCalled();
    expect(res.telefonoContacto).toBe('99887766');
  });

  it('rechaza cambio de activo (baja) si no tiene padron.editar', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValue(usuarioObjetivo);

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Scout',
          rol: 'Educador',
          alcance: 'GLOBAL',
          permisos: ['padron.ver'], // carece de padron.editar
        },
      ],
    };

    await expect(
      service.editar(actor, alcanceGlobal, 10, {
        activo: false,
      }),
    ).rejects.toThrow(/No tiene permiso para modificar: activo/);
  });

  it('permite cambio de estado activo (baja o reactivación) con padron.editar', async () => {
    const prisma = crearMockPrisma();
    prisma.usuario.findFirst.mockResolvedValueOnce(usuarioObjetivo);
    prisma.usuario.update.mockResolvedValueOnce({ ...usuarioObjetivo, activo: false });

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Secretario',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'padron.editar'],
        },
      ],
    };

    const res = await service.editar(actor, alcanceGlobal, 10, {
      activo: false,
    });

    expect(prisma.usuario.update).toHaveBeenCalled();
    expect(res.activo).toBe(false);
  });

  it('verifica que el último administrador activo no pueda darse de baja a sí mismo (Anti-Lockout)', async () => {
    const prisma = crearMockPrisma();
    const adminObjetivo = {
      ...usuarioObjetivo,
      id: 1,
      asignaciones: [
        {
          id: 10,
          unidadId: 1,
          rolId: 1,
          activo: true,
          rol: {
            alcancePorDefecto: 'GLOBAL',
            permisos: [{ permiso: { clave: 'organizacion.editar' } }],
          },
        },
      ],
    };
    prisma.usuario.findFirst.mockResolvedValueOnce(adminObjetivo);
    prisma.asignacionMiembro = {
      findMany: vi.fn().mockResolvedValue([]),
    };

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 1,
      dni: '11111111',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'padron.editar', 'organizacion.editar'],
        },
      ],
    };

    await expect(
      service.editar(actor, alcanceGlobal, 1, {
        activo: false,
      }),
    ).rejects.toThrow(/último administrador global activo/);
  });

  it('impide cerrar la asignación del último administrador global activo (Anti-Lockout)', async () => {
    const prisma = crearMockPrisma();
    prisma.asignacionMiembro = {
      findFirst: vi.fn().mockResolvedValueOnce({
        id: 10,
        usuarioId: 1,
        unidadId: 1,
        activo: true,
        rol: {
          alcancePorDefecto: 'GLOBAL',
          permisos: [{ permiso: { clave: 'organizacion.editar' } }],
        },
      }),
      findMany: vi.fn().mockResolvedValue([]),
    };

    const service = new MiembrosService(prisma);
    const actor: AuthUser = {
      sub: 1,
      dni: '11111111',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'padron.editar', 'organizacion.editar'],
        },
      ],
    };

    await expect(service.cerrarAsignacion(actor, alcanceGlobal, 1, 10)).rejects.toThrow(
      /último administrador global activo/,
    );
  });
});

describe('MiembrosService - Trayectoria y MIEMBRO_SELECT', () => {
  it('la proyección MIEMBRO_SELECT no filtra asignaciones inactivas y ordena activos primero', () => {
    const asigSelect = MIEMBRO_SELECT.asignaciones;
    expect(asigSelect).toBeDefined();

    // No debe contener where: { activo: true } ni ningún filtro excluyente de asignaciones históricas
    expect((asigSelect as any).where).toBeUndefined();

    // Debe ordenar con activos primero, luego fechaInicio desc, y desempate por id desc
    expect((asigSelect as any).orderBy).toEqual([
      { activo: 'desc' },
      { fechaInicio: 'desc' },
      { id: 'desc' },
    ]);

    // Debe incluir fechaFin y activo en asignación
    expect((asigSelect as any).select.fechaFin).toBe(true);
    expect((asigSelect as any).select.activo).toBe(true);
    expect((asigSelect as any).select.cicloAnio).toBe(true);
    expect((asigSelect as any).select.fechaInicio).toBe(true);

    // Debe incluir activa en unidad y rama para advertencias de secciones/ramas inactivas
    expect((asigSelect as any).select.unidad.select.activa).toBe(true);
    expect((asigSelect as any).select.unidad.select.rama.select.activa).toBe(true);
  });

  it('obtener() invoca findFirst con MIEMBRO_SELECT y retorna trayectoria completa con asignaciones activas e inactivas', async () => {
    const mockPrisma: any = {
      usuario: {
        findFirst: vi.fn(),
      },
    };

    const miembroMock = {
      id: 5,
      nombre: 'Lucía',
      apellido: 'Gómez',
      asignaciones: [
        {
          id: 102,
          unidadId: 3,
          rolId: 2,
          cicloAnio: 2025,
          fechaInicio: new Date('2025-03-01'),
          fechaFin: null,
          activo: true,
          unidad: {
            id: 3,
            nombre: 'Comunidad Rover',
            tipo: 'ROVER',
            activa: true,
            ramaId: 4,
            rama: { id: 4, nombre: 'Rover', ordenProgresion: 4, edadMinima: 17, edadMaxima: 21, activa: true },
          },
          rol: { id: 2, nombre: 'Beneficiario', alcancePorDefecto: 'UNIDAD', tipoMiembro: 'JOVEN', requiereRama: true },
        },
        {
          id: 85,
          unidadId: 2,
          rolId: 2,
          cicloAnio: 2023,
          fechaInicio: new Date('2023-03-01'),
          fechaFin: new Date('2024-12-15'),
          activo: false,
          unidad: {
            id: 2,
            nombre: 'Comunidad Caminantes',
            tipo: 'CAMINANTES',
            activa: true,
            ramaId: 3,
            rama: { id: 3, nombre: 'Caminantes', ordenProgresion: 3, edadMinima: 14, edadMaxima: 17, activa: true },
          },
          rol: { id: 2, nombre: 'Beneficiario', alcancePorDefecto: 'UNIDAD', tipoMiembro: 'JOVEN', requiereRama: true },
        },
      ],
    };

    mockPrisma.usuario.findFirst.mockResolvedValue(miembroMock);
    const service = new MiembrosService(mockPrisma);

    const alcance: AlcanceAcceso = { tipo: 'GLOBAL' };
    const resultado = await service.obtener(alcance, 5);

    expect(mockPrisma.usuario.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        AND: expect.arrayContaining([{ id: 5 }]),
      }),
      select: MIEMBRO_SELECT,
    });
    expect(resultado).toEqual(miembroMock);
    expect(resultado.asignaciones).toHaveLength(2);
    expect(resultado.asignaciones[0].activo).toBe(true);
    expect(resultado.asignaciones[1].activo).toBe(false);
    expect(resultado.asignaciones[1].fechaFin).toBeDefined();
  });

  it('obtener() respeta alcance y lanza NotFoundException si el miembro no está en el alcance del usuario', async () => {
    const mockPrisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new MiembrosService(mockPrisma);
    const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [99] };

    await expect(service.obtener(alcanceUnidad, 5)).rejects.toThrow(NotFoundException);
  });

  it('P1-3: educador de una sola unidad no puede cambiar identidad ni dar de baja a miembro multi-unidad', async () => {
    const mockPrisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 25,
          dni: '44000111',
          nombre: 'Multi',
          apellido: 'Rama',
          fechaNacimiento: new Date('2008-01-01T00:00:00.000Z'),
          activo: true,
          asignaciones: [
            { unidadId: 1, rolId: 1, activo: true, rol: { alcancePorDefecto: 'UNIDAD' } },
            { unidadId: 2, rolId: 2, activo: true, rol: { alcancePorDefecto: 'UNIDAD' } },
          ],
        }),
      },
    };
    const service = new MiembrosService(mockPrisma);
    const actor: AuthUser = {
      sub: 50,
      requiereCambioClave: false,
      dni: '33000111',
      asignaciones: [
        { unidadId: 1, unidadNombre: 'U1', rol: 'Educador', alcance: 'UNIDAD', permisos: ['padron.editar'] },
      ],
    };
    const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 50 };

    await expect(service.editar(actor, alcanceUnidad, 25, { nombre: 'Otro' })).rejects.toThrow(ForbiddenException);
    await expect(service.editar(actor, alcanceUnidad, 25, { activo: false })).rejects.toThrow(ForbiddenException);
  });

  it('P1-4: buscarHermanosPorCriterio permite buscar no-GLOBAL cross-rama para alcance UNIDAD y redacta datos fuera de unidad', async () => {
    const mockPrisma: any = {
      usuario: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 20, dni: '40111222', nombre: 'Sofía', apellido: 'Pérez', grupoFamiliar: null },
          ])
          .mockResolvedValueOnce([
            {
              id: 20,
              dni: '40111222',
              nombre: 'Sofía',
              apellido: 'Pérez',
              emailContacto: 'sofia@test.com',
              telefonoContacto: '3511111111',
              datosFijosJson: { domicilio: 'Calle Falsa 123' },
              grupoFamiliar: {
                id: 5,
                nombreFamilia: 'Familia Pérez',
                porcentajeDescuentoHermanos: '10.00',
                miembros: [{ id: 20, dni: '40111222', nombre: 'Sofía', apellido: 'Pérez', asignaciones: [] }],
              },
              asignaciones: [{ unidad: { id: 9, nombre: 'Unidad Scout' } }],
            },
          ]),
      },
      plantillaFormulario: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new MiembrosService(mockPrisma);
    const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 };

    const res = await service.buscarHermanosPorCriterio(alcanceUnidad, 'Perez');

    expect(mockPrisma.usuario.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: {
          AND: [
            { activo: true },
            expect.objectContaining({ NOT: expect.anything() }),
          ],
        },
      }),
    );
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe(20);
    expect(res[0].emailContacto).toBeNull();
    expect(res[0].telefonoContacto).toBeNull();
    expect(res[0].datosCompartidos).toEqual({});
    expect(res[0].grupoFamiliar).toEqual({
      id: 5,
      nombreFamilia: 'Familia Pérez',
    });
  });

  it('P2: ActualizarMiPerfilSchema rechaza campos administrativos y acepta contacto propio', () => {
    expect(ActualizarMiPerfilSchema.safeParse({ dni: '99999999' }).success).toBe(false);
    expect(ActualizarMiPerfilSchema.safeParse({ activo: false }).success).toBe(false);
    expect(
      ActualizarMiPerfilSchema.safeParse({
        emailContacto: 'nuevo@test.com',
        telefonoContacto: '1155556666',
        datosFijosJson: { domicilio: 'Av. Siempre Viva 742' },
      }).success,
    ).toBe(true);
  });

  it('P2: actualizarMiPerfil sanitiza claves de prototipo en JSON y usa lock transaccional', async () => {
    const mockPrisma: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, datosFijosJson: { domicilio: 'Viejo' } }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    };
    const service = new MiembrosService(mockPrisma);

    const payload = JSON.parse('{"telefono_urgencias":"123","__proto__":{"admin":true},"nested":{"constructor":"x","ok":1}}');
    await service.actualizarMiPerfil(7, { datosFijosJson: payload });

    expect(mockPrisma.$queryRaw).toHaveBeenCalledTimes(1);
    const updateArg = mockPrisma.usuario.update.mock.calls[0][0].data.datosFijosJson;
    expect(updateArg).toEqual({
      domicilio: 'Viejo',
      telefono_urgencias: '123',
      nested: { ok: 1 },
    });
    expect(Object.prototype.hasOwnProperty.call(updateArg, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(updateArg.nested, 'constructor')).toBe(false);
  });

  it('P2: cerrarAsignacion lanza ConflictException si otra operación la cerró concurrentemente', async () => {
    const mockPrisma: any = {
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue({
          id: 50,
          usuarioId: 10,
          unidadId: 1,
          rol: { alcancePorDefecto: 'UNIDAD', permisos: [] },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
    };
    const service = new MiembrosService(mockPrisma);
    const actor: AuthUser = {
      sub: 1,
      dni: '100',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['pases.editar'],
        },
      ],
    };

    await expect(service.cerrarAsignacion(actor, { tipo: 'GLOBAL' }, 10, 50)).rejects.toThrow(ConflictException);
  });

  it('A3: resolverYValidarUnidadYRol permite asignar libremente cualquier rol a cualquier tipo de unidad activa', async () => {
    const mockPrisma: any = {
      rol: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 1, alcancePorDefecto: 'UNIDAD', requiereRama: false, activo: true, permisos: [] })
          .mockResolvedValueOnce({ id: 2, alcancePorDefecto: 'PROPIO', requiereRama: true, activo: true, permisos: [] }),
      },
      unidadOrganizativa: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({ id: 10, activa: true, tipo: TipoUnidad.SECCION_RAMA })
          .mockResolvedValueOnce({ id: 20, activa: true, tipo: TipoUnidad.JEFATURA }),
      },
      usuario: {
        findFirst: vi.fn().mockResolvedValue({ id: 5, activo: true, asignaciones: [] }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 5, asignaciones: [] }),
      },
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: 99 }),
      },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };
    const service = new MiembrosService(mockPrisma);
    const actorGlobalAsignar: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['pases.editar'],
        },
      ],
    };

    await expect(
      service.agregarAsignacion(actorGlobalAsignar, { tipo: 'GLOBAL' }, 5, { rolId: 1, unidadId: 10 }),
    ).resolves.toBeDefined();

    await expect(
      service.agregarAsignacion(actorGlobalAsignar, { tipo: 'GLOBAL' }, 5, { rolId: 2, unidadId: 20 }),
    ).resolves.toBeDefined();
  });

  it('P1-20: listar con búsqueda q hidrata MIEMBRO_SELECT solo para los IDs paginados', async () => {
    const mockPrisma: any = {
      usuario: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 1, nombre: 'Juan', apellido: 'Pérez', dni: '100', grupoFamiliar: null },
            { id: 2, nombre: 'María', apellido: 'López', dni: '200', grupoFamiliar: null },
            { id: 3, nombre: 'Pedro', apellido: 'Pérez', dni: '300', grupoFamiliar: null },
          ])
          .mockResolvedValueOnce([
            { id: 3, nombre: 'Pedro', apellido: 'Pérez' },
          ]),
      },
    };
    const service = new MiembrosService(mockPrisma);

    const res = await service.listar({ tipo: 'GLOBAL' }, { q: 'perez', pagina: 2, porPagina: 1, ids: undefined });
    expect(res.total).toBe(2);
    expect(res.items.map((i: any) => i.id)).toEqual([3]);
    expect(mockPrisma.usuario.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: { in: [3] } },
        select: MIEMBRO_SELECT,
      }),
    );
  });

  it('P1-20: buscarHermanosPorCriterio usa proyección liviana primero e hidrata solo coincidencias', async () => {
    const mockPrisma: any = {
      usuario: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 1, dni: '100', nombre: 'Juan', apellido: 'Pérez', grupoFamiliar: null },
            { id: 2, dni: '200', nombre: 'María', apellido: 'López', grupoFamiliar: null },
          ])
          .mockResolvedValueOnce([
            {
              id: 1,
              dni: '100',
              nombre: 'Juan',
              apellido: 'Pérez',
              emailContacto: null,
              telefonoContacto: null,
              datosFijosJson: { domicilio: 'Av. Siempreviva 123', medico: 'Oculto' },
              grupoFamiliar: null,
              asignaciones: [],
            },
          ]),
      },
      plantillaFormulario: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const service = new MiembrosService(mockPrisma);

    const res = await service.buscarHermanosPorCriterio({ tipo: 'GLOBAL' }, 'perez');
    expect(res).toHaveLength(1);
    expect(res[0].id).toBe(1);
    expect(mockPrisma.usuario.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        select: expect.not.objectContaining({ datosFijosJson: true }),
      }),
    );
    expect(mockPrisma.usuario.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { id: { in: [1] } },
      }),
    );
  });

  it('el alta no carga datos de salud sin legajos.editar sobre la unidad', async () => {
    const txUsuarioCreate = vi.fn();
    const mockPrisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.PROPIO,
          tipoMiembro: 'PROTAGONISTA',
        }),
      },
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }) },
      $transaction: vi.fn((cb: any) => cb({ usuario: { create: txUsuarioCreate } })),
      usuario: { findUniqueOrThrow: vi.fn() },
    };
    const service = new MiembrosService(mockPrisma);
    const actor: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        { unidadId: 1, unidadNombre: 'Jefatura', rol: 'Admin', alcance: AlcanceRol.GLOBAL, permisos: ['padron.editar'] },
      ],
    };

    await expect(
      service.crear(actor, { tipo: 'GLOBAL' }, {
        dni: '44555666',
        copiarDatosHermano: false,
        soloEnviarPorCorreo: false,
        nombre: 'Lucia',
        apellido: 'Scout',
        fechaNacimiento: '2014-05-10',
        unidadId: 1,
        rolId: 2,
        datosFijosJson: { medicacion_habitual: 'Insulina' },
      }),
    ).rejects.toThrow(/datos de salud/);
    expect(txUsuarioCreate).not.toHaveBeenCalled();
  });

  it('P1-6 & P1-20: ListarMiembrosSchema limita porPagina <= 200 y parsea ids; crear genera una claveTemporal aleatoria distinta del DNI', async () => {
    const { ListarMiembrosSchema } = await import('./miembros.dto.js');
    expect(ListarMiembrosSchema.safeParse({ porPagina: 2000 }).success).toBe(false);
    const parsed = ListarMiembrosSchema.parse({ ids: '3, 7, 3, invalid', porPagina: 200 });
    expect(parsed.ids).toEqual([3, 7]);
    expect(parsed.porPagina).toBe(200);

    const mailerMock = { enviarBienvenidaAlta: vi.fn().mockResolvedValue(true) };
    const txUsuarioCreate = vi.fn().mockResolvedValue({ id: 91 });
    const mockPrisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.PROPIO,
          tipoMiembro: 'PROTAGONISTA',
        }),
      },
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }) },
      $transaction: vi.fn((cb: any) =>
        cb({
          usuario: { create: txUsuarioCreate },
        }),
      ),
      usuario: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 91,
          dni: '44555666',
          nombre: 'Lucia',
          apellido: 'Scout',
          emailContacto: 'familia@scout.test',
          asignaciones: [{ unidad: { nombre: 'Manada' }, rol: { nombre: 'Protagonista' } }],
        }),
      },
    };
    const service = new MiembrosService(mockPrisma, undefined, mailerMock as any);
    const actorCrearGlobal: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['padron.editar'],
        },
      ],
    };

    const res = await service.crear(actorCrearGlobal, { tipo: 'GLOBAL' }, {
      dni: '44555666',
      copiarDatosHermano: false,
      soloEnviarPorCorreo: false,
      nombre: 'Lucia',
      apellido: 'Scout',
      fechaNacimiento: '2014-05-10',
      unidadId: 1,
      rolId: 2,
    });
    const claveTemporal = (res as Record<string, unknown>).claveTemporal;
    expect(typeof claveTemporal).toBe('string');
    expect(claveTemporal).not.toBe('44555666');
    expect((claveTemporal as string).length).toBeGreaterThanOrEqual(8);
    expect(mailerMock.enviarBienvenidaAlta).toHaveBeenCalledWith(
      expect.objectContaining({
        dni: '44555666',
        claveTemporal,
      }),
    );
    const { passwordHash } = txUsuarioCreate.mock.calls[0][0].data;
    expect(await bcrypt.compare('44555666', passwordHash)).toBe(false);
    expect(await bcrypt.compare(claveTemporal as string, passwordHash)).toBe(true);
  });

  it('MiembrosService.crear con soloEnviarPorCorreo=true omite claveTemporal y exige email y SMTP activo', async () => {
    const mailerMock = {
      estaDisponibleParaEnvio: vi.fn().mockResolvedValue(true),
      enviarBienvenidaAlta: vi.fn().mockResolvedValue(true),
    };
    const txUsuarioCreate = vi.fn().mockResolvedValue({ id: 92 });
    const mockPrisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.PROPIO,
          tipoMiembro: 'PROTAGONISTA',
        }),
      },
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }) },
      $transaction: vi.fn((cb: any) =>
        cb({
          usuario: { create: txUsuarioCreate },
        }),
      ),
      usuario: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 92,
          dni: '44555777',
          nombre: 'Mateo',
          apellido: 'Scout',
          emailContacto: 'mateo@scout.test',
          asignaciones: [{ unidad: { nombre: 'Manada' }, rol: { nombre: 'Protagonista' } }],
        }),
      },
    };
    const service = new MiembrosService(mockPrisma, undefined, mailerMock as any);
    const actorCrearGlobal: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['padron.editar'],
        },
      ],
    };

    const res = await service.crear(
      actorCrearGlobal,
      { tipo: 'GLOBAL' },
      {
        dni: '44555777',
        copiarDatosHermano: false,
        nombre: 'Mateo',
        apellido: 'Scout',
        fechaNacimiento: '2014-05-10',
        emailContacto: 'mateo@scout.test',
        unidadId: 1,
        rolId: 2,
        soloEnviarPorCorreo: true,
      },
    );

    expect((res as Record<string, unknown>).claveTemporal).toBeUndefined();
    expect((res as Record<string, unknown>).emailEnviado).toBe(true);
    expect((res as Record<string, unknown>).emailDestino).toBe('mateo@scout.test');
    expect(mailerMock.enviarBienvenidaAlta).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatario: 'mateo@scout.test',
        dni: '44555777',
      }),
    );

    await expect(
      service.crear(
        actorCrearGlobal,
        { tipo: 'GLOBAL' },
        {
          dni: '44555888',
          copiarDatosHermano: false,
          nombre: 'SinMail',
          apellido: 'Scout',
          fechaNacimiento: '2014-05-10',
          unidadId: 1,
          rolId: 2,
          soloEnviarPorCorreo: true,
        },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('P1-20: listar y buscarHermanosPorCriterio usan SQL unaccent/ILIKE paginado cuando $queryRaw está disponible', async () => {
    const queryRaw = vi
      .fn()
      // listar: count + ids
      .mockResolvedValueOnce([{ total: 1 }])
      .mockResolvedValueOnce([{ id: 42 }])
      // buscarHermanosPorCriterio: top 15 ids
      .mockResolvedValueOnce([{ id: 42 }]);

    const mockPrisma: any = {
      $queryRaw: queryRaw,
      usuario: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: 42, nombre: 'José', apellido: 'Pérez', dni: '30111222' }])
          .mockResolvedValueOnce([
            {
              id: 42,
              dni: '30111222',
              nombre: 'José',
              apellido: 'Pérez',
              emailContacto: null,
              telefonoContacto: null,
              datosFijosJson: {},
              grupoFamiliar: null,
              asignaciones: [],
            },
          ]),
      },
      plantillaFormulario: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const service = new MiembrosService(mockPrisma);

    const listado = await service.listar(
      { tipo: 'GLOBAL' },
      { pagina: 1, porPagina: 10, q: 'jose perez', ids: undefined },
    );
    expect(listado.total).toBe(1);
    expect(listado.items).toHaveLength(1);
    expect(listado.items[0].id).toBe(42);
    expect(mockPrisma.usuario.findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ where: { id: { in: [42] } } }),
    );

    const hermanos = await service.buscarHermanosPorCriterio({ tipo: 'GLOBAL' }, 'perez');
    expect(hermanos).toHaveLength(1);
    expect(hermanos[0].id).toBe(42);
    expect(queryRaw).toHaveBeenCalledTimes(3);
  });
});

describe('MiembrosService - Eliminación definitiva de miembros dados de baja', () => {
  const actorGlobal: AuthUser = {
    sub: 1,
    dni: '10000001',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Jefe de Grupo',
        alcance: 'GLOBAL',
        permisos: ['padron.ver', 'padron.editar'],
      },
    ],
  };

  const crearPrismaMock = (overrides: Record<string, any> = {}) => {
    const mock: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 50,
          nombre: 'Miembro',
          apellido: 'Prueba',
          activo: false,
          saldoAFavor: 0,
          grupoFamiliarId: null,
        }),
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn(),
        delete: vi.fn().mockResolvedValue({ id: 50 }),
      },
      cargoMiembro: {
        count: vi.fn().mockResolvedValue(0),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      pago: { count: vi.fn().mockResolvedValue(0) },
      movimientoFinanciero: { count: vi.fn().mockResolvedValue(0) },
      gasto: { count: vi.fn().mockResolvedValue(0) },
      evento: { count: vi.fn().mockResolvedValue(0) },
      pedidoEvento: { count: vi.fn().mockResolvedValue(0) },
      ticketEvento: { count: vi.fn().mockResolvedValue(0) },
      entregaFormulario: {
        count: vi.fn().mockResolvedValue(0),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      grupoFamiliar: { deleteMany: vi.fn().mockResolvedValue({ count: 0 }) },
      $transaction: vi.fn(async (cb: any) => cb(mock)),
      ...overrides,
    };
    return mock;
  };

  it('rechaza eliminación definitiva si el alcance no es GLOBAL', async () => {
    const prisma = crearPrismaMock();
    const service = new MiembrosService(prisma);

    await expect(
      service.eliminarDefinitivo(actorGlobal, { tipo: 'UNIDAD', unidadIds: [1] }, 50),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rechaza auto-eliminación definitiva', async () => {
    const prisma = crearPrismaMock();
    const service = new MiembrosService(prisma);

    await expect(
      service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 1),
    ).rejects.toThrow(BadRequestException);
  });

  it('rechaza eliminar un miembro que todavía está activo', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Activo',
      apellido: 'Prueba',
      activo: true,
      saldoAFavor: 0,
      grupoFamiliarId: null,
    });
    const service = new MiembrosService(prisma);

    await expect(
      service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });

  it('rechaza con ConflictException si el miembro posee historial asociado', async () => {
    const prisma = crearPrismaMock({
      pago: { count: vi.fn().mockResolvedValue(2) },
      entregaFormulario: { count: vi.fn().mockResolvedValue(1) },
    });
    const service = new MiembrosService(prisma);

    await expect(
      service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50),
    ).rejects.toThrow(ConflictException);
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });

  it('elimina definitivamente un miembro dado de baja sin historial y limpia grupo familiar huérfano', async () => {
    const prisma = crearPrismaMock();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Test',
      apellido: 'Usuario',
      activo: false,
      saldoAFavor: 0,
      grupoFamiliarId: 9,
    });
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 51 }]);
    const tesoreriaMock: any = {
      recalcularCargosPendientesDeUsuariosEnTx: vi.fn().mockResolvedValue(undefined),
    };
    const service = new MiembrosService(prisma, tesoreriaMock);

    const res = await service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50);

    expect(res.eliminado).toBe(true);
    expect(prisma.cargoMiembro.deleteMany).toHaveBeenCalledWith({
      where: { usuarioId: 50, estado: 'ANULADO' },
    });
    expect(prisma.usuario.delete).toHaveBeenCalledWith({ where: { id: 50 } });
    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 51 },
      data: { grupoFamiliarId: null, vinculoFamiliar: null },
    });
    expect(tesoreriaMock.recalcularCargosPendientesDeUsuariosEnTx).toHaveBeenCalledWith(prisma, [51]);
    expect(prisma.grupoFamiliar.deleteMany).toHaveBeenCalledWith({ where: { id: 9 } });
  });

  it('indica puedeForzarFichas cuando el único historial bloqueante son fichas médicas propias y permite eliminar con forzarFichas=true', async () => {
    const entregaCount = vi.fn().mockImplementation(async ({ where }: any) => {
      if (where?.usuarioId === 50 && where?.estado) return 1;
      return 0;
    });
    const entregaDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma = crearPrismaMock({
      entregaFormulario: { count: entregaCount, deleteMany: entregaDeleteMany },
    });
    const service = new MiembrosService(prisma);

    let errorSinForzar: any;
    try {
      await service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50);
    } catch (err) {
      errorSinForzar = err;
    }
    expect(errorSinForzar).toBeInstanceOf(ConflictException);
    expect(errorSinForzar.getResponse()).toMatchObject({
      statusCode: 409,
      puedeForzarFichas: true,
    });
    expect(prisma.usuario.delete).not.toHaveBeenCalled();

    const res = await service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50, true);
    expect(res.eliminado).toBe(true);
    expect(entregaDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 50 } });
    expect(prisma.usuario.delete).toHaveBeenCalledWith({ where: { id: 50 } });
  });

  it('mantiene el bloqueo con ConflictException aunque forzarFichas=true si posee pagos o validó fichas ajenas', async () => {
    const prisma = crearPrismaMock({
      pago: { count: vi.fn().mockResolvedValue(1) },
      entregaFormulario: {
        count: vi.fn().mockResolvedValue(1),
        deleteMany: vi.fn(),
      },
    });
    const service = new MiembrosService(prisma);

    let errorConForzar: any;
    try {
      await service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50, true);
    } catch (err) {
      errorConForzar = err;
    }
    expect(errorConForzar).toBeInstanceOf(ConflictException);
    expect(errorConForzar.getResponse()?.puedeForzarFichas).toBeUndefined();
    expect(prisma.usuario.delete).not.toHaveBeenCalled();
  });
  it('al eliminar definitivamente también borra su foto de perfil', async () => {
    const prisma = crearPrismaMock({
      archivoAdjunto: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
    });
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Con',
      apellido: 'Foto',
      activo: false,
      saldoAFavor: 0,
      grupoFamiliarId: null,
      fotoArchivoId: 33,
    });
    const service = new MiembrosService(prisma);

    await service.eliminarDefinitivo(actorGlobal, { tipo: 'GLOBAL' }, 50);
    expect(prisma.usuario.delete).toHaveBeenCalledWith({ where: { id: 50 } });
    expect(prisma.archivoAdjunto.deleteMany).toHaveBeenCalledWith({ where: { id: 33 } });
  });
});

describe('MiembrosService - Reglas de Educadores en Asignaciones', () => {
  const actorUnidadEducador: AuthUser = {
    sub: 999,
    dni: '12345678',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Manada',
        rol: 'Educador de Rama',
        alcance: AlcanceRol.UNIDAD,
        permisos: ['pases.editar'],
      },
    ],
  };

  it('impide que un usuario UNIDAD otorgue un rol EDUCADOR en agregarAsignacion', async () => {
    const prisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          nombre: 'Educador de Rama',
          tipoMiembro: 'EDUCADOR',
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.UNIDAD,
        }),
      },
      unidadOrganizativa: {
        findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }),
      },
    };
    const service = new MiembrosService(prisma);

    await expect(
      service.agregarAsignacion(actorUnidadEducador, { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 }, 50, {
        unidadId: 1,
        rolId: 2,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('impide que un usuario UNIDAD agregue o cierre asignaciones de un miembro EDUCADOR', async () => {
    const prisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          nombre: 'Protagonista',
          tipoMiembro: 'PROTAGONISTA',
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.PROPIO,
        }),
      },
      unidadOrganizativa: {
        findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }),
      },
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 50,
          activo: true,
          asignaciones: [
            {
              id: 20,
              unidadId: 1,
              activo: true,
              rol: { id: 2, tipoMiembro: 'EDUCADOR', alcancePorDefecto: AlcanceRol.UNIDAD },
            },
          ],
        }),
      },
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue({
          id: 20,
          usuarioId: 50,
          unidadId: 1,
          activo: true,
          rol: { id: 2, tipoMiembro: 'EDUCADOR', alcancePorDefecto: AlcanceRol.UNIDAD, permisos: [] },
        }),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new MiembrosService(prisma);

    await expect(
      service.agregarAsignacion(actorUnidadEducador, { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 }, 50, {
        unidadId: 1,
        rolId: 1,
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.cerrarAsignacion(actorUnidadEducador, { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 }, 50, 20),
    ).rejects.toThrow(ForbiddenException);
  });
});

describe('MiembrosService - tipoMiembro y asignaciones secundarias', () => {
  const actorUnidad: AuthUser = {
    sub: 88,
    dni: '88888888',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Manada',
        rol: 'Dirigente',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'padron.editar', 'miembros.editar'],
      },
    ],
  };
  const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 };

  it('desde una unidad no se marca a un miembro como educador', async () => {
    const prisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 10,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          datosFijosJson: {},
          asignaciones: [{ unidadId: 1, activo: true, rol: { alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] } }],
        }),
        update: vi.fn(),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new MiembrosService(prisma);

    await expect(service.editar(actorUnidad, alcanceUnidad, 10, { tipoMiembro: 'EDUCADOR' })).rejects.toThrow(
      /marcar a alguien como educador/,
    );
    expect(prisma.usuario.update).not.toHaveBeenCalled();
  });

  it('desde una unidad no se cierra la asignación de alguien que tiene otra global', async () => {
    const prisma: any = {
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue({
          id: 20,
          usuarioId: 50,
          unidadId: 1,
          activo: true,
          rol: { id: 3, alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
        }),
        findMany: vi.fn().mockResolvedValue([
          { unidadId: 1, rol: { alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] } },
          { unidadId: 9, rol: { alcancePorDefecto: AlcanceRol.GLOBAL, permisos: [] } },
        ]),
        updateMany: vi.fn(),
      },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const service = new MiembrosService(prisma);

    await expect(service.cerrarAsignacion(actorUnidad, alcanceUnidad, 50, 20)).rejects.toThrow(
      /usuario con alcance global/,
    );
    expect(prisma.asignacionMiembro.updateMany).not.toHaveBeenCalled();
  });
});

describe('MiembrosService - Reconstrucción histórica por cicloAnio', () => {
  it('listar con cicloAnio anterior proyecta asignaciones y estado activo del año consultado', async () => {
    const miembroConPase = {
      id: 10,
      nombre: 'Sofía',
      apellido: 'Díaz',
      activo: true,
      asignaciones: [
        {
          id: 2,
          unidadId: 2,
          rolId: 1,
          cicloAnio: 2026,
          fechaInicio: new Date('2026-03-01T00:00:00.000Z'),
          fechaFin: null,
          activo: true,
          unidad: { id: 2, nombre: 'Unidad Scout' },
        },
        {
          id: 1,
          unidadId: 1,
          rolId: 1,
          cicloAnio: 2025,
          fechaInicio: new Date('2025-03-01T00:00:00.000Z'),
          fechaFin: new Date('2026-03-01T00:00:00.000Z'),
          activo: false,
          unidad: { id: 1, nombre: 'Manada' },
        },
      ],
    };
    const miembroEgresado = {
      id: 11,
      nombre: 'Lucas',
      apellido: 'Paz',
      activo: false,
      asignaciones: [
        {
          id: 3,
          unidadId: 4,
          rolId: 1,
          cicloAnio: 2024,
          fechaInicio: new Date('2024-03-01T00:00:00.000Z'),
          fechaFin: new Date('2026-02-01T00:00:00.000Z'),
          activo: false,
          unidad: { id: 4, nombre: 'Comunidad Rover' },
        },
      ],
    };

    const countMock = vi.fn().mockResolvedValue(2);
    const findManyMock = vi.fn().mockResolvedValue([miembroConPase, miembroEgresado]);
    const prisma: any = {
      usuario: { count: countMock, findMany: findManyMock },
      $transaction: vi.fn((ops: Promise<unknown>[]) => Promise.all(ops)),
    };
    const service = new MiembrosService(prisma);

    const res = await service.listar(
      { tipo: 'GLOBAL' },
      { cicloAnio: 2025, pagina: 1, porPagina: 50, q: undefined, ids: undefined },
    );

    expect(res.total).toBe(2);
    // Sofía en 2025 figuraba en Manada (no en Unidad Scout de 2026)
    expect(res.items[0].asignaciones).toHaveLength(1);
    expect(res.items[0].asignaciones[0].unidad.nombre).toBe('Manada');
    expect(res.items[0].asignaciones[0].activo).toBe(true);
    // Lucas egresó en 2026 pero en 2025 estaba activo en Comunidad Rover
    expect(res.items[1].activo).toBe(true);
    expect(res.items[1].asignaciones).toHaveLength(1);
    expect(res.items[1].asignaciones[0].unidad.nombre).toBe('Comunidad Rover');
    expect(res.items[1].asignaciones[0].activo).toBe(true);
  });

  it('obtener con cicloAnio anterior autoriza alcance UNIDAD usando asignaciones vigentes en ese ciclo', async () => {
    const findFirst = vi.fn().mockResolvedValue({ id: 10, nombre: 'Sofía', asignaciones: [] });
    const prisma: any = { usuario: { findFirst } };
    const service = new MiembrosService(prisma);

    await service.obtener({ tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 999 }, 10, 2025);

    const argWhere = findFirst.mock.calls[0][0].where;
    expect(JSON.stringify(argWhere)).toContain('2025-01-01');
    expect(JSON.stringify(argWhere)).toContain('2025-12-31');
  });
});

describe('MiembrosService - Notas internas del perfil', () => {
  const actorUnidad: AuthUser = {
    sub: 88,
    dni: '88888888',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Rama Scout',
        rol: 'Educador de Rama',
        alcance: 'UNIDAD',
        permisos: ['padron.ver', 'padron.editar'],
      },
    ],
  };

  const actorGlobal: AuthUser = {
    sub: 99,
    dni: '99999999',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Jefe de Grupo',
        alcance: 'GLOBAL',
        permisos: ['padron.ver', 'padron.editar'],
      },
    ],
  };

  const crearPrismaNotas = () => ({
    usuario: {
      findFirst: vi.fn(),
    },
    notaMiembro: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
  });

  it('MIEMBRO_SELECT no incluye notasRecibidas (evita fugas en mi-perfil y autogestión)', () => {
    expect('notasRecibidas' in MIEMBRO_SELECT).toBe(false);
  });

  it('listarNotas rechaza alcance PROPIO incluso sobre el propio usuario', async () => {
    const prisma = crearPrismaNotas();
    const service = new MiembrosService(prisma as any);

    await expect(
      service.listarNotas({ tipo: 'PROPIO', usuarioId: 10 }, 10),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.findMany).not.toHaveBeenCalled();
  });

  it('listarNotas devuelve notas ordenadas si el miembro está en alcance UNIDAD', async () => {
    const prisma = crearPrismaNotas();
    const notasMock = [
      {
        id: 2,
        usuarioId: 10,
        autorId: 88,
        contenido: 'Seguimiento de campamento',
        createdAt: new Date('2026-12-01T15:00:00.000Z'),
        updatedAt: new Date('2026-12-01T15:00:00.000Z'),
        autor: { id: 88, nombre: 'Ana', apellido: 'Gómez' },
      },
    ];
    prisma.usuario.findFirst.mockResolvedValueOnce({ id: 10 });
    prisma.notaMiembro.findMany.mockResolvedValueOnce(notasMock);
    const service = new MiembrosService(prisma as any);

    const res = await service.listarNotas({ tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 }, 10);
    expect(res).toEqual(notasMock);
    expect(prisma.notaMiembro.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { usuarioId: 10 },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('listarNotas lanza NotFoundException si el miembro está fuera de alcance', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce(null);
    const service = new MiembrosService(prisma as any);

    await expect(
      service.listarNotas({ tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 }, 999),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.notaMiembro.findMany).not.toHaveBeenCalled();
  });

  it('crearNota rechaza alcance PROPIO', async () => {
    const prisma = crearPrismaNotas();
    const service = new MiembrosService(prisma as any);

    await expect(
      service.crearNota(actorUnidad, { tipo: 'PROPIO', usuarioId: 10 }, 10, { contenido: 'Nota' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.create).not.toHaveBeenCalled();
  });

  it('crearNota impide que un actor de UNIDAD agregue notas a un usuario GLOBAL', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 99,
      asignaciones: [{ rol: { alcancePorDefecto: AlcanceRol.GLOBAL } }],
    });
    const service = new MiembrosService(prisma as any);

    await expect(
      service.crearNota(actorUnidad, { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 }, 99, {
        contenido: 'Nota no permitida',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.create).not.toHaveBeenCalled();
  });

  it('crearNota guarda la nota asociando usuarioId y autorId del actor', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 10,
      asignaciones: [{ rol: { alcancePorDefecto: AlcanceRol.PROPIO } }],
    });
    const creada = {
      id: 5,
      usuarioId: 10,
      autorId: 88,
      contenido: 'Habló con la familia por beca',
      createdAt: new Date(),
      updatedAt: new Date(),
      autor: { id: 88, nombre: 'Ana', apellido: 'Gómez' },
    };
    prisma.notaMiembro.create.mockResolvedValueOnce(creada);
    const service = new MiembrosService(prisma as any);

    const res = await service.crearNota(
      actorUnidad,
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 },
      10,
      { contenido: 'Habló con la familia por beca' },
    );
    expect(res).toEqual(creada);
    expect(prisma.notaMiembro.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          usuarioId: 10,
          autorId: 88,
          contenido: 'Habló con la familia por beca',
        },
      }),
    );
  });

  it('eliminarNota lanza NotFoundException si la nota no pertenece al miembro indicado', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 10,
      asignaciones: [{ rol: { alcancePorDefecto: AlcanceRol.PROPIO } }],
    });
    prisma.notaMiembro.findFirst.mockResolvedValueOnce(null);
    const service = new MiembrosService(prisma as any);

    await expect(
      service.eliminarNota(actorGlobal, { tipo: 'GLOBAL' }, 10, 777),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.notaMiembro.delete).not.toHaveBeenCalled();
  });

  it('eliminarNota elimina la nota cuando el actor tiene permiso y pertenece al miembro', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 10,
      asignaciones: [{ rol: { alcancePorDefecto: AlcanceRol.PROPIO } }],
    });
    prisma.notaMiembro.findFirst.mockResolvedValueOnce({ id: 5 });
    prisma.notaMiembro.delete.mockResolvedValueOnce({ id: 5 });
    const service = new MiembrosService(prisma as any);

    const res = await service.eliminarNota(actorGlobal, { tipo: 'GLOBAL' }, 10, 5);
    expect(res).toEqual({ id: 5, usuarioId: 10, eliminada: true });
    expect(prisma.notaMiembro.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('sin alcance global nadie lee, escribe ni borra las notas sobre sí mismo', async () => {
    const prisma = crearPrismaNotas();
    const service = new MiembrosService(prisma as any);
    const alcance: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 };

    await expect(service.listarNotas(alcance, 88)).rejects.toThrow(ForbiddenException);
    await expect(service.crearNota(actorUnidad, alcance, 88, { contenido: 'x' })).rejects.toThrow(ForbiddenException);
    await expect(service.eliminarNota(actorUnidad, alcance, 88, 5)).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.findMany).not.toHaveBeenCalled();
    expect(prisma.notaMiembro.delete).not.toHaveBeenCalled();
  });

  it('listarNotas de un ciclo pasado solo trae las notas escritas hasta el fin de ese año', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({ id: 10 });
    prisma.notaMiembro.findMany.mockResolvedValueOnce([]);
    const service = new MiembrosService(prisma as any);

    await service.listarNotas({ tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 }, 10, 2023);
    expect(prisma.notaMiembro.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { usuarioId: 10, createdAt: { lt: new Date('2024-01-01T03:00:00.000Z') } },
      }),
    );
  });

  it('eliminarNota: sin alcance global solo se borran las notas propias', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValue({
      id: 10,
      asignaciones: [{ unidadId: 1, rol: { alcancePorDefecto: AlcanceRol.PROPIO } }],
    });
    prisma.notaMiembro.findFirst.mockResolvedValueOnce({ id: 5, autorId: 1 });
    const service = new MiembrosService(prisma as any);
    const alcance: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 };

    await expect(service.eliminarNota(actorUnidad, alcance, 10, 5)).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.delete).not.toHaveBeenCalled();

    prisma.notaMiembro.findFirst.mockResolvedValueOnce({ id: 6, autorId: 88 });
    prisma.notaMiembro.delete.mockResolvedValueOnce({ id: 6 });
    await expect(service.eliminarNota(actorUnidad, alcance, 10, 6)).resolves.toMatchObject({ eliminada: true });
  });

  it('crearNota rechaza notas sobre alguien con más permisos en la misma unidad', async () => {
    const prisma = crearPrismaNotas();
    prisma.usuario.findFirst.mockResolvedValueOnce({
      id: 30,
      asignaciones: [
        {
          unidadId: 1,
          rol: {
            alcancePorDefecto: AlcanceRol.UNIDAD,
            tipoMiembro: 'EDUCADOR',
            permisos: [{ alcance: AlcanceRol.UNIDAD, permiso: { clave: 'roles.editar' } }],
          },
        },
      ],
    });
    const service = new MiembrosService(prisma as any);

    await expect(
      service.crearNota(actorUnidad, { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 88 }, 30, { contenido: 'x' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.notaMiembro.create).not.toHaveBeenCalled();
  });

  it('CrearNotaMiembroSchema valida contenido no vacío y recorta espacios', () => {
    expect(CrearNotaMiembroSchema.parse({ contenido: '  Observación pedagógica  ' })).toEqual({
      contenido: 'Observación pedagógica',
    });
    expect(() => CrearNotaMiembroSchema.parse({ contenido: '   ' })).toThrow();
    expect(() => CrearNotaMiembroSchema.parse({ contenido: 'a'.repeat(2001) })).toThrow();
  });
});

describe('MiembrosService.crear - clave inicial', () => {
  it('con soloEnviarPorCorreo, si el correo falla devuelve la clave para entregarla en mano', async () => {
    const mailerMock = {
      estaDisponibleParaEnvio: vi.fn().mockResolvedValue(true),
      enviarBienvenidaAlta: vi.fn().mockResolvedValue(false),
    };
    const mockPrisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          requiereRama: true,
          alcancePorDefecto: AlcanceRol.PROPIO,
          tipoMiembro: 'PROTAGONISTA',
        }),
      },
      unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 1, activa: true, tipo: TipoUnidad.SECCION_RAMA }) },
      $transaction: vi.fn((cb: any) => cb({ usuario: { create: vi.fn().mockResolvedValue({ id: 93 }) } })),
      usuario: {
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 93,
          dni: '44555999',
          nombre: 'Ana',
          apellido: 'Scout',
          emailContacto: 'ana@scout.test',
          asignaciones: [{ unidad: { nombre: 'Manada' }, rol: { nombre: 'Protagonista' } }],
        }),
      },
    };
    const service = new MiembrosService(mockPrisma, undefined, mailerMock as any);
    const actor: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        { unidadId: 1, unidadNombre: 'Jefatura', rol: 'Admin', alcance: AlcanceRol.GLOBAL, permisos: ['padron.editar'] },
      ],
    };

    const res = (await service.crear(actor, { tipo: 'GLOBAL' }, {
      dni: '44555999',
      copiarDatosHermano: false,
      nombre: 'Ana',
      apellido: 'Scout',
      fechaNacimiento: '2014-05-10',
      emailContacto: 'ana@scout.test',
      unidadId: 1,
      rolId: 2,
      soloEnviarPorCorreo: true,
    })) as Record<string, unknown>;

    expect(res.emailEnviado).toBe(false);
    expect(typeof res.claveTemporal).toBe('string');
    expect(res.claveTemporal).not.toBe('44555999');
  });
});

describe('MiembrosService - rol principal', () => {
  const actorGlobal: AuthUser = {
    sub: 1,
    dni: '10000001',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Admin',
        alcance: AlcanceRol.GLOBAL,
        permisos: ['pases.editar'],
      },
    ],
  };

  it('agregarAsignacion: cuando el miembro ya tiene un rol activo, el nuevo se crea con esPrincipal: false', async () => {
    const createAsignacion = vi.fn().mockResolvedValue({ id: 99 });
    const updateManyAsignacion = vi.fn().mockResolvedValue({ count: 1 });
    const mockPrisma: any = {
      rol: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          alcancePorDefecto: AlcanceRol.UNIDAD,
          requiereRama: true,
          activo: true,
          permisos: [],
        }),
      },
      unidadOrganizativa: {
        findUnique: vi.fn().mockResolvedValue({ id: 20, activa: true, tipo: TipoUnidad.SECCION_RAMA }),
      },
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 5,
          activo: true,
          asignaciones: [
            {
              id: 10,
              esPrincipal: true,
              rol: { id: 1, alcancePorDefecto: AlcanceRol.PROPIO, permisos: [] },
            },
          ],
        }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 5, asignaciones: [] }),
      },
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([
          { id: 10, esPrincipal: true, unidad: { tipo: TipoUnidad.SECCION_RAMA }, rol: { tipoMiembro: 'PROTAGONISTA' } },
          { id: 99, esPrincipal: false, unidad: { tipo: TipoUnidad.SECCION_RAMA }, rol: { tipoMiembro: 'EDUCADOR' } },
        ]),
        create: createAsignacion,
        updateMany: updateManyAsignacion,
      },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };

    const service = new MiembrosService(mockPrisma);
    await service.agregarAsignacion(actorGlobal, { tipo: 'GLOBAL' }, 5, { rolId: 2, unidadId: 20 });

    expect(createAsignacion).toHaveBeenCalledWith({
      data: expect.objectContaining({
        usuarioId: 5,
        unidadId: 20,
        rolId: 2,
        esPrincipal: false,
      }),
    });
  });

  it('marcarAsignacionPrincipal: desmarca las demás asignaciones activas y marca la elegida', async () => {
    const updateManyAsignacion = vi.fn().mockResolvedValue({ count: 1 });
    const updateAsignacion = vi.fn().mockResolvedValue({ id: 20, esPrincipal: true });
    const mockPrisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({ id: 5 }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 5,
          asignaciones: [
            { id: 10, esPrincipal: false },
            { id: 20, esPrincipal: true },
          ],
        }),
      },
      asignacionMiembro: {
        findFirst: vi.fn().mockResolvedValue({ id: 20, usuarioId: 5, activo: true }),
        updateMany: updateManyAsignacion,
        update: updateAsignacion,
      },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };

    const service = new MiembrosService(mockPrisma);
    const res = await service.marcarAsignacionPrincipal(actorGlobal, { tipo: 'GLOBAL' }, 5, 20);

    expect(updateManyAsignacion).toHaveBeenCalledWith({
      where: { usuarioId: 5, activo: true, id: { not: 20 } },
      data: { esPrincipal: false },
    });
    expect(updateAsignacion).toHaveBeenCalledWith({
      where: { id: 20 },
      data: { esPrincipal: true },
    });
    expect(res.asignaciones).toHaveLength(2);
  });

  it('marcarAsignacionPrincipal: rechaza acceso si alcance es PROPIO', async () => {
    const service = new MiembrosService({} as any);
    await expect(
      service.marcarAsignacionPrincipal(actorGlobal, { tipo: 'PROPIO', usuarioId: 5 }, 5, 20),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Bloque 1.1: buscarHermanosPorCriterio permite a UNIDAD encontrar adultos no-GLOBAL en SIN_RAMA_APOYO redactando contacto', async () => {
    const mockPrisma: any = {
      usuario: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([
            { id: 30, dni: '25111222', nombre: 'Marta', apellido: 'López', grupoFamiliar: null },
            { id: 31, dni: '25333444', nombre: 'Carlos', apellido: 'López', grupoFamiliar: null },
          ])
          .mockResolvedValueOnce([
            {
              id: 30,
              dni: '25111222',
              nombre: 'Marta',
              apellido: 'López',
              tipoMiembro: 'EDUCADOR',
              vinculoFamiliar: 'ADULTO_RESPONSABLE',
              emailContacto: 'marta@test.com',
              telefonoContacto: '3512222222',
              datosFijosJson: { domicilio: 'Calle Cooperadora 1' },
              grupoFamiliar: null,
              asignaciones: [
                {
                  unidad: { id: 9, nombre: 'Cooperadora', tipo: 'SIN_RAMA_APOYO' },
                  rol: { tipoMiembro: 'EDUCADOR', alcancePorDefecto: 'UNIDAD' },
                },
              ],
            },
            {
              id: 31,
              dni: '25333444',
              nombre: 'Carlos',
              apellido: 'López',
              tipoMiembro: 'EDUCADOR',
              vinculoFamiliar: null,
              emailContacto: 'carlos@test.com',
              telefonoContacto: '3513333333',
              datosFijosJson: {},
              grupoFamiliar: null,
              asignaciones: [
                {
                  unidad: { id: 2, nombre: 'Rama Caminantes', tipo: 'SECCION_RAMA' },
                  rol: { tipoMiembro: 'EDUCADOR', alcancePorDefecto: 'UNIDAD' },
                },
              ],
            },
          ]),
      },
      plantillaFormulario: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const service = new MiembrosService(mockPrisma);
    const res = await service.buscarHermanosPorCriterio(
      { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 10 },
      'Lopez',
    );

    expect(res).toHaveLength(1);
    expect(res[0].id).toBe(30);
    expect(res[0].emailContacto).toBeNull();
    expect(res[0].telefonoContacto).toBeNull();
    expect(res[0].datosCompartidos).toEqual({});
  });

  it('Bloque 1.1: editar recalcula cargos pendientes de otros integrantes del grupo familiar al dar de baja a un miembro', async () => {
    const recalcularSpy = vi.fn().mockResolvedValue(undefined);
    const anularSpy = vi.fn().mockResolvedValue(undefined);
    const mockTesoreria: any = {
      anularCargosImpagosDeMiembroEnTx: anularSpy,
      recalcularCargosPendientesDeUsuariosEnTx: recalcularSpy,
    };
    const mockPrisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 11,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          grupoFamiliarId: 77,
          datosFijosJson: {},
          asignaciones: [
            {
              unidadId: 1,
              rol: { alcancePorDefecto: AlcanceRol.PROPIO, tipoMiembro: 'PROTAGONISTA', permisos: [] },
            },
          ],
        }),
        findMany: vi.fn().mockResolvedValue([{ id: 12 }]),
        update: vi.fn().mockResolvedValue({
          id: 11,
          activo: false,
          tipoMiembro: 'PROTAGONISTA',
          grupoFamiliarId: 77,
          datosFijosJson: {},
        }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 11,
          activo: false,
          tipoMiembro: 'PROTAGONISTA',
          grupoFamiliarId: 77,
          datosFijosJson: {},
          asignaciones: [],
        }),
      },
      solicitudPase: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) },
      $transaction: vi.fn((cb: any) => cb(mockPrisma)),
    };

    const actorAdmin: AuthUser = {
      sub: 99,
      dni: '99999999',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rolId: 1,
          rol: 'Jefe de Grupo',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['padron.ver', 'padron.editar'],
          permisosAlcance: {
            'padron.ver': AlcanceRol.GLOBAL,
            'padron.editar': AlcanceRol.GLOBAL,
          },
        },
      ],
    };
    const service = new MiembrosService(mockPrisma, mockTesoreria);
    await service.editar(actorAdmin, { tipo: 'GLOBAL' }, 11, { activo: false });

    expect(anularSpy).toHaveBeenCalledWith(mockPrisma, 11);
    expect(recalcularSpy).toHaveBeenCalledWith(mockPrisma, [12]);
  });

  describe('Bloque 1.2: obtenerMiFamiliaResumen', () => {
    it('retorna null si el usuario no pertenece a ningún grupo familiar', async () => {
      const mockPrisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            vinculoFamiliar: null,
            grupoFamiliarId: null,
          }),
        },
      };
      const service = new MiembrosService(mockPrisma);
      expect(await service.obtenerMiFamiliaResumen(1)).toBeNull();
    });

    it('devuelve resumen consolidado de hijos protagonistas para un adulto responsable (Cooperadora)', async () => {
      const mockPrisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 100,
            activo: true,
            tipoMiembro: 'EDUCADOR',
            vinculoFamiliar: 'ADULTO_RESPONSABLE',
            grupoFamiliarId: 5,
          }),
        },
        grupoFamiliar: {
          findUnique: vi.fn().mockResolvedValue({
            id: 5,
            nombreFamilia: 'Familia Pérez',
            porcentajeDescuentoHermanos: '20.00',
            miembros: [
              {
                id: 100,
                nombre: 'Marta',
                apellido: 'Pérez',
                dni: '20111222',
                tipoMiembro: 'EDUCADOR',
                vinculoFamiliar: 'ADULTO_RESPONSABLE',
                fotoArchivoId: null,
                saldoAFavor: '0.00',
                asignaciones: [{ unidad: { id: 9, nombre: 'Cooperadora' }, rol: { nombre: 'Apoyo' } }],
              },
              {
                id: 10,
                nombre: 'Ana',
                apellido: 'Pérez',
                dni: '45111222',
                tipoMiembro: 'PROTAGONISTA',
                vinculoFamiliar: 'PROTAGONISTA',
                fotoArchivoId: null,
                saldoAFavor: '500.00',
                asignaciones: [{ unidad: { id: 1, nombre: 'Lobatos' }, rol: { nombre: 'Protagonista' } }],
              },
              {
                id: 11,
                nombre: 'Tomás',
                apellido: 'Pérez',
                dni: '46111222',
                tipoMiembro: 'PROTAGONISTA',
                vinculoFamiliar: 'PROTAGONISTA',
                fotoArchivoId: null,
                saldoAFavor: '0.00',
                asignaciones: [{ unidad: { id: 2, nombre: 'Scout' }, rol: { nombre: 'Protagonista' } }],
              },
            ],
          }),
        },
        cargoMiembro: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 501,
              usuarioId: 10,
              montoFinal: '8000.00',
              montoPagado: '0.00',
              estado: 'PENDIENTE',
              concepto: { fechaVencimiento: new Date('2025-01-10T00:00:00.000Z') },
            },
          ]),
        },
        entregaFormulario: {
          findMany: vi.fn().mockResolvedValue([
            { usuarioId: 10, estado: 'VALIDADO_FISICAMENTE' },
          ]),
        },
        campamentoInscripcion: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 301,
              usuarioId: 11,
              estado: 'PENDIENTE',
              cargo: null,
              campamento: {
                id: 77,
                titulo: 'Campamento de Verano',
                lugar: 'Sierra',
                fechaInicio: new Date('2027-01-20T00:00:00.000Z'),
                fechaFin: new Date('2027-01-24T00:00:00.000Z'),
                fechaLimiteConfirmacion: new Date('2027-01-10T00:00:00.000Z'),
                costoBase: '25000.00',
              },
            },
          ]),
        },
        avisoDestinatario: {
          findMany: vi.fn().mockResolvedValue([
            {
              usuarioId: 10,
              aviso: {
                id: 90,
                titulo: 'Traer pañuelo',
                prioridad: 'NORMAL',
                createdAt: new Date('2026-12-20T12:00:00.000Z'),
                unidad: { nombre: 'Lobatos' },
              },
            },
            {
              usuarioId: 11,
              aviso: {
                id: 90,
                titulo: 'Traer pañuelo',
                prioridad: 'NORMAL',
                createdAt: new Date('2026-12-20T12:00:00.000Z'),
                unidad: { nombre: 'Lobatos' },
              },
            },
          ]),
        },
        asistenciaRegistro: {
          findMany: vi.fn().mockResolvedValue([
            { usuarioId: 10, presente: true },
            { usuarioId: 10, presente: false },
          ]),
        },
      };

      const service = new MiembrosService(mockPrisma);
      const res = await service.obtenerMiFamiliaResumen(100, 2026);
      expect(res).not.toBeNull();
      expect(res!.actorEsAdulto).toBe(true);
      expect(res!.integrantes.map((i) => i.id)).toEqual([10, 11]);
      expect(res!.totales.saldoVencido).toBe(8000);
      expect(res!.totales.cargosVencidosIds).toEqual([501]);
      expect(res!.totales.legajosPendientes).toBe(1);
      expect(res!.totales.campamentosSinConfirmar).toBe(1);
      expect(res!.totales.avisosSinLeer).toBe(1);
      expect(res!.avisosRecientes[0].paraNombres).toEqual(['Ana', 'Tomás']);
    });

    it('excluye adultos responsables cuando consulta un protagonista y retorna null si es único protagonista', async () => {
      const mockPrisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 10,
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            vinculoFamiliar: 'PROTAGONISTA',
            grupoFamiliarId: 5,
          }),
        },
        grupoFamiliar: {
          findUnique: vi.fn().mockResolvedValue({
            id: 5,
            nombreFamilia: 'Familia Única',
            porcentajeDescuentoHermanos: '0.00',
            miembros: [
              {
                id: 10,
                nombre: 'Ana',
                apellido: 'Pérez',
                dni: '45111222',
                tipoMiembro: 'PROTAGONISTA',
                vinculoFamiliar: 'PROTAGONISTA',
                fotoArchivoId: null,
                saldoAFavor: '0.00',
                asignaciones: [],
              },
              {
                id: 100,
                nombre: 'Marta',
                apellido: 'Pérez',
                dni: '20111222',
                tipoMiembro: 'EDUCADOR',
                vinculoFamiliar: 'ADULTO_RESPONSABLE',
                fotoArchivoId: null,
                saldoAFavor: '0.00',
                asignaciones: [],
              },
            ],
          }),
        },
      };
      const service = new MiembrosService(mockPrisma);
      expect(await service.obtenerMiFamiliaResumen(10, 2026)).toBeNull();
    });
  });

  describe('Credencial Digital Scout offline y verificación QR (Bloque 3.4)', () => {
    it('obtenerMiCredencial emite datos del miembro, ficha y tokenQr verificable', async () => {
      const mockPrisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 42,
            nombre: 'Sofía',
            apellido: 'Álvarez',
            dni: '50111222',
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            fotoArchivoId: 7,
            datosFijosJson: { grupo_sanguineo: 'O+', obra_social: 'OSDE' },
            asignaciones: [
              {
                esPrincipal: true,
                unidad: { id: 2, nombre: 'Unidad Scout', rama: { id: 2, nombre: 'Scout' } },
                rol: { nombre: 'Protagonista' },
              },
            ],
          }),
        },
        entregaFormulario: {
          findMany: vi.fn().mockResolvedValue([{ estado: 'VALIDADO_FISICAMENTE' }]),
        },
      };

      const service = new MiembrosService(mockPrisma);
      const cred = await service.obtenerMiCredencial(42);
      expect(cred.usuarioId).toBe(42);
      expect(cred.fichaValidada).toBe(true);
      expect(cred.grupoSanguineo).toBe('O+');
      expect(cred.obraSocial).toBe('OSDE');
      expect(cred.tokenQr.startsWith('SCOUT_ID:42:50111222:')).toBe(true);
    });

    it('verificarCredencialQr oculta DNI/salud fuera de alcance y rechaza QR adulterado', async () => {
      const mockPrisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 42,
            nombre: 'Sofía',
            apellido: 'Álvarez',
            dni: '50111222',
            activo: true,
            tipoMiembro: 'PROTAGONISTA',
            fotoArchivoId: null,
            datosFijosJson: { grupo_sanguineo: 'O+' },
            asignaciones: [
              {
                unidadId: 2,
                unidad: { id: 2, nombre: 'Unidad Scout', rama: { id: 2, nombre: 'Scout' } },
                rol: { nombre: 'Protagonista' },
              },
            ],
          }),
        },
        entregaFormulario: {
          findMany: vi.fn().mockResolvedValue([{ estado: 'VALIDADO_FISICAMENTE' }]),
        },
      };

      const service = new MiembrosService(mockPrisma);
      const invalida = await service.verificarCredencialQr(
        { sub: 1, dni: '1', requiereCambioClave: false, asignaciones: [] },
        { tipo: 'GLOBAL' },
        'SCOUT_ID:42:50111222:2026.' + '0'.repeat(32),
      );
      expect(invalida.valida).toBe(false);
      expect(invalida.miembro).toBeNull();

      const cred = await service.obtenerMiCredencial(42);
      const actorOtraUnidad: any = {
        sub: 99,
        dni: '20999888',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Manada',
            rol: 'Educador',
            tipoMiembro: 'EDUCADOR',
            alcance: 'UNIDAD',
            permisos: ['padron.ver', 'legajos.ver'],
          },
        ],
      };

      const fuera = await service.verificarCredencialQr(
        actorOtraUnidad,
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 },
        cred.tokenQr,
      );
      expect(fuera.valida).toBe(true);
      expect(fuera.fueraDeAlcance).toBe(true);
      expect(fuera.miembro?.dni).toBeNull();
      expect(fuera.miembro?.grupoSanguineo).toBeNull();
      expect(fuera.miembro?.fichaValidada).toBeNull();

      const actorMismaUnidad: any = {
        ...actorOtraUnidad,
        asignaciones: [{ ...actorOtraUnidad.asignaciones[0], unidadId: 2 }],
      };
      const dentro = await service.verificarCredencialQr(
        actorMismaUnidad,
        { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 99 },
        cred.tokenQr,
      );
      expect(dentro.valida).toBe(true);
      expect(dentro.fueraDeAlcance).toBe(false);
      expect(dentro.miembro?.dni).toBe('50111222');
      expect(dentro.miembro?.grupoSanguineo).toBe('O+');
      expect(dentro.miembro?.fichaValidada).toBe(true);
    });
  });
});
