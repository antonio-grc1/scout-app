import { ForbiddenException } from '@nestjs/common';
import { AlcanceRol } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../types/auth.types.js';
import {
  assertActorCubrePermisosConAlcance,
  assertActorDominaAsignacion,
  esAdultoResponsableDeProtagonista,
  resolverAlcance,
} from './alcance.util.js';

// Educador de la unidad 3 que además ve el calendario de todo el grupo.
const educadorConLecturaGlobal: AuthUser = {
  sub: 10,
  dni: '10000010',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 3,
      unidadNombre: 'Tropa',
      rol: 'Educador con calendario global',
      alcance: AlcanceRol.GLOBAL,
      permisos: ['padron.ver', 'padron.editar', 'calendario.ver'],
      permisosAlcance: {
        'padron.ver': AlcanceRol.UNIDAD,
        'padron.editar': AlcanceRol.UNIDAD,
        'calendario.ver': AlcanceRol.GLOBAL,
      },
    },
  ],
};

const rolProtagonista = {
  alcancePorDefecto: AlcanceRol.PROPIO,
  tipoMiembro: 'PROTAGONISTA',
  permisos: [{ alcance: AlcanceRol.PROPIO, permiso: { clave: 'padron.ver' } }],
};

describe('assertActorDominaAsignacion', () => {
  const alcancePadron = resolverAlcance(educadorConLecturaGlobal, 'padron.editar')!;

  it('un permiso GLOBAL de solo lectura no habilita a gestionar personas de otras unidades', () => {
    expect(() =>
      assertActorDominaAsignacion(
        educadorConLecturaGlobal,
        { rol: rolProtagonista, unidadId: 5 },
        alcancePadron,
        'sin dominio',
      ),
    ).toThrow(new ForbiddenException('sin dominio'));
  });

  it('gestiona a un protagonista de una unidad que cubre el permiso con el que opera', () => {
    expect(() =>
      assertActorDominaAsignacion(educadorConLecturaGlobal, { rol: rolProtagonista, unidadId: 3 }, alcancePadron),
    ).not.toThrow();
  });

  it('con el permiso de gestión GLOBAL domina en cualquier unidad', () => {
    expect(() =>
      assertActorDominaAsignacion(educadorConLecturaGlobal, { rol: rolProtagonista, unidadId: 5 }, { tipo: 'GLOBAL' }),
    ).not.toThrow();
  });
});

describe('assertActorCubrePermisosConAlcance', () => {
  it('otorgar un permiso UNIDAD en un rol exige tenerlo GLOBAL', () => {
    expect(() =>
      assertActorCubrePermisosConAlcance(educadorConLecturaGlobal, { 'padron.ver': AlcanceRol.UNIDAD }),
    ).toThrow(ForbiddenException);
    expect(() =>
      assertActorCubrePermisosConAlcance(educadorConLecturaGlobal, {
        'padron.ver': AlcanceRol.PROPIO,
        'calendario.ver': AlcanceRol.UNIDAD,
      }),
    ).not.toThrow();
  });

  it('Jefatura con roles.editar y programa.ver GLOBAL puede delegar programa.editar UNIDAD pero no GLOBAL', () => {
    const jefaturaSoloLecturaPrograma: AuthUser = {
      sub: 1,
      dni: '10000001',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 6,
          unidadNombre: 'Jefatura de Grupo',
          rol: 'Jefe de Grupo',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['roles.editar', 'pases.editar', 'programa.ver'],
          permisosAlcance: {
            'roles.editar': AlcanceRol.GLOBAL,
            'pases.editar': AlcanceRol.GLOBAL,
            'programa.ver': AlcanceRol.GLOBAL,
          },
        },
      ],
    };

    expect(() =>
      assertActorCubrePermisosConAlcance(jefaturaSoloLecturaPrograma, {
        'programa.ver': AlcanceRol.UNIDAD,
        'programa.editar': AlcanceRol.UNIDAD,
      }),
    ).not.toThrow();

    expect(() =>
      assertActorCubrePermisosConAlcance(jefaturaSoloLecturaPrograma, {
        'programa.ver': AlcanceRol.GLOBAL,
        'programa.editar': AlcanceRol.GLOBAL,
      }),
    ).toThrow(ForbiddenException);

    const rolJefeRama = {
      alcancePorDefecto: AlcanceRol.UNIDAD,
      tipoMiembro: 'EDUCADOR',
      permisos: [
        { alcance: AlcanceRol.UNIDAD, permiso: { clave: 'programa.ver' } },
        { alcance: AlcanceRol.UNIDAD, permiso: { clave: 'programa.editar' } },
      ],
    };
    expect(() =>
      assertActorDominaAsignacion(
        jefaturaSoloLecturaPrograma,
        { rol: rolJefeRama, unidadId: 2 },
        { tipo: 'GLOBAL' },
      ),
    ).not.toThrow();

    expect(() =>
      assertActorCubrePermisosConAlcance(educadorConLecturaGlobal, {
        'programa.editar': AlcanceRol.UNIDAD,
      }),
    ).toThrow(ForbiddenException);
  });
});

describe('esAdultoResponsableDeProtagonista', () => {
  const crearPrismaMock = (actor: any, target: any) => ({
    usuario: {
      findUnique: async ({ where }: { where: { id: number } }) =>
        where.id === 1 ? actor : where.id === 2 ? target : null,
    },
  });

  it('permite adulto responsable activo del mismo grupo sobre protagonista activo', async () => {
    const prisma = crearPrismaMock(
      { id: 1, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE', grupoFamiliarId: 9 },
      { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', grupoFamiliarId: 9 },
    );
    await expect(esAdultoResponsableDeProtagonista(prisma, 1, 2)).resolves.toBe(true);
  });

  it('rechaza si es de otro grupo, inactivo, o no es adulto responsable sobre protagonista', async () => {
    const otroGrupo = crearPrismaMock(
      { id: 1, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE', grupoFamiliarId: 9 },
      { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', grupoFamiliarId: 10 },
    );
    await expect(esAdultoResponsableDeProtagonista(otroGrupo, 1, 2)).resolves.toBe(false);

    const inactivo = crearPrismaMock(
      { id: 1, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE', grupoFamiliarId: 9 },
      { id: 2, activo: false, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', grupoFamiliarId: 9 },
    );
    await expect(esAdultoResponsableDeProtagonista(inactivo, 1, 2)).resolves.toBe(false);

    const entreProtagonistas = crearPrismaMock(
      { id: 1, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', grupoFamiliarId: 9 },
      { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', grupoFamiliarId: 9 },
    );
    await expect(esAdultoResponsableDeProtagonista(entreProtagonistas, 1, 2)).resolves.toBe(false);
  });
});
