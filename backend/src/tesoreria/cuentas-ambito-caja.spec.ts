import { BadRequestException } from '@nestjs/common';
import { AlcanceRol } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { alcanceListadoCuentas } from './tesoreria.controller.js';

// Jefe de Rama: caja de su rama (unidad 5), pero eventos y cobranzas de todo el grupo.
const jefeDeRama = {
  sub: 7,
  dni: '30111222',
  asignaciones: [
    {
      unidadId: 5,
      rolId: 3,
      alcance: AlcanceRol.GLOBAL,
      permisos: [
        'caja.ver',
        'caja.editar',
        'eventos.editar',
        'cobranzas.editar',
      ],
      permisosAlcance: {
        'caja.ver': AlcanceRol.UNIDAD,
        'caja.editar': AlcanceRol.UNIDAD,
        'eventos.editar': AlcanceRol.GLOBAL,
        'cobranzas.editar': AlcanceRol.GLOBAL,
      },
    },
  ],
} as unknown as AuthUser;

const alcanceRuta: AlcanceAcceso = { tipo: 'GLOBAL' };

describe('alcanceListadoCuentas', () => {
  it('sin ámbito conserva el alcance de la ruta (cobros y eventos eligen cualquier cuenta)', () => {
    expect(alcanceListadoCuentas(jefeDeRama, alcanceRuta)).toBe(alcanceRuta);
    expect(alcanceListadoCuentas(jefeDeRama, alcanceRuta, '')).toBe(
      alcanceRuta,
    );
  });

  it('con ámbito caja usa solo el alcance de caja: las cuentas de su rama', () => {
    expect(alcanceListadoCuentas(jefeDeRama, alcanceRuta, 'caja')).toEqual({
      tipo: 'UNIDAD',
      unidadIds: [5],
      usuarioIdPropio: 7,
    });
  });

  it('con ámbito caja y sin permiso de caja cae a PROPIO (el servicio lo rechaza)', () => {
    const vendedor = {
      ...jefeDeRama,
      asignaciones: [
        { ...jefeDeRama.asignaciones[0], permisos: ['eventos.editar'] },
      ],
    } as AuthUser;
    expect(alcanceListadoCuentas(vendedor, alcanceRuta, 'caja')).toEqual({
      tipo: 'PROPIO',
      usuarioId: 7,
    });
  });

  it('rechaza un ámbito desconocido', () => {
    expect(() =>
      alcanceListadoCuentas(jefeDeRama, alcanceRuta, 'otro'),
    ).toThrow(BadRequestException);
  });

  it('con ámbito cobranzas usa solo cobranzas.editar/caja.editar aunque tenga caja.ver o eventos.editar global', () => {
    const educadorSeccion = {
      sub: 7,
      dni: '30111222',
      asignaciones: [
        {
          unidadId: 5,
          rolId: 3,
          alcance: AlcanceRol.UNIDAD,
          permisos: ['caja.ver', 'eventos.editar', 'cobranzas.editar'],
          permisosAlcance: {
            'caja.ver': AlcanceRol.GLOBAL,
            'eventos.editar': AlcanceRol.GLOBAL,
            'cobranzas.editar': AlcanceRol.UNIDAD,
          },
        },
      ],
    } as unknown as AuthUser;

    expect(alcanceListadoCuentas(educadorSeccion, alcanceRuta, 'cobranzas')).toEqual({
      tipo: 'UNIDAD',
      unidadIds: [5],
      usuarioIdPropio: 7,
    });
  });

  it('con ámbito cobranzas devuelve GLOBAL si tiene cobranzas.editar global', () => {
    expect(alcanceListadoCuentas(jefeDeRama, alcanceRuta, 'cobranzas')).toEqual({
      tipo: 'GLOBAL',
    });
  });

  it('con ámbito cobranzas y sin permiso de cobro cae a PROPIO', () => {
    const soloLectura = {
      ...jefeDeRama,
      asignaciones: [
        { ...jefeDeRama.asignaciones[0], permisos: ['caja.ver', 'eventos.editar'] },
      ],
    } as AuthUser;

    expect(alcanceListadoCuentas(soloLectura, alcanceRuta, 'cobranzas')).toEqual({
      tipo: 'PROPIO',
      usuarioId: 7,
    });
  });
});
