import 'dotenv/config';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AlcanceRol, TipoUnidad } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AsistenciaService } from '../src/asistencia/asistencia.service.js';
import type { AuthUser } from '../src/common/types/auth.types.js';
import { fechaIsoArgentinaHoy } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Asistencia en planilla de sábados (PostgreSQL real)', () => {
  const prisma = new PrismaService();
  const service = new AsistenciaService(prisma);
  const tag = `ASIS_${Date.now()}`;
  const creados = { usuarios: [] as number[], unidades: [] as number[] };
  let unidadId: number;
  let otraUnidadId: number;
  let actor: AuthUser;
  let ana: number;
  let beto: number;
  let educadora: number;
  let ajeno: number;

  const crearPersona = async (nombre: string, unidad: number, rolId: number, tipo: 'PROTAGONISTA' | 'EDUCADOR', sufijo: string) => {
    const u = await prisma.usuario.create({
      data: {
        dni: `97${sufijo}${String(Date.now()).slice(-5)}`,
        passwordHash: 'hash',
        nombre,
        apellido: tag,
        fechaNacimiento: new Date('2014-01-01'),
        tipoMiembro: tipo,
      },
    });
    creados.usuarios.push(u.id);
    await prisma.asignacionMiembro.create({ data: { usuarioId: u.id, unidadId: unidad, rolId, cicloAnio: 2026 } });
    return u.id;
  };

  beforeAll(async () => {
    await prisma.$connect();
    const rolProtagonista = await prisma.rol.findFirst({ where: { alcancePorDefecto: AlcanceRol.PROPIO } });
    const rolEducador = await prisma.rol.findFirst({ where: { alcancePorDefecto: AlcanceRol.UNIDAD } });
    const admin = await prisma.usuario.findFirst({ where: { activo: true }, orderBy: { id: 'asc' } });
    if (!rolProtagonista || !rolEducador || !admin) throw new Error('Requiere seed básico');
    const [u1, u2] = await Promise.all([
      prisma.unidadOrganizativa.create({ data: { nombre: `${tag}_Manada`, tipo: TipoUnidad.SECCION_RAMA } }),
      prisma.unidadOrganizativa.create({ data: { nombre: `${tag}_Tropa`, tipo: TipoUnidad.SECCION_RAMA } }),
    ]);
    unidadId = u1.id;
    otraUnidadId = u2.id;
    creados.unidades.push(u1.id, u2.id);
    ana = await crearPersona('Ana', unidadId, rolProtagonista.id, 'PROTAGONISTA', '1');
    beto = await crearPersona('Beto', unidadId, rolProtagonista.id, 'PROTAGONISTA', '2');
    educadora = await crearPersona('Eva', unidadId, rolEducador.id, 'EDUCADOR', '4');
    ajeno = await crearPersona('Ciro', otraUnidadId, rolProtagonista.id, 'PROTAGONISTA', '3');
    actor = {
      sub: admin.id,
      dni: admin.dni,
      requiereCambioClave: false,
      // Ve todo el padrón: así el alcance que recibe cada prueba es el que manda.
      asignaciones: [
        {
          unidadId,
          unidadNombre: 'x',
          rol: 'x',
          alcance: AlcanceRol.UNIDAD,
          permisos: ['padron.ver'],
          permisosAlcance: { 'padron.ver': AlcanceRol.GLOBAL },
        },
      ],
    };
  });

  afterAll(async () => {
    await prisma.reunionAsistencia.deleteMany({ where: { unidadId: { in: creados.unidades } } });
    await prisma.asignacionMiembro.deleteMany({ where: { usuarioId: { in: creados.usuarios } } });
    await prisma.usuario.deleteMany({ where: { id: { in: creados.usuarios } } });
    await prisma.unidadOrganizativa.deleteMany({ where: { id: { in: creados.unidades } } });
    await prisma.$disconnect();
  });

  it('la planilla trae protagonistas y educadores de la sección, y nada de otras secciones', async () => {
    const grilla = await service.grilla(actor, { tipo: 'UNIDAD', unidadIds: [unidadId] }, unidadId, '2026-11-01', '2026-11-30');
    expect(Object.fromEntries(grilla.personas.map((p) => [p.id, p.tipo]))).toEqual({
      [ana]: 'PROTAGONISTA',
      [beto]: 'PROTAGONISTA',
      [educadora]: 'EDUCADOR',
    });
    expect(grilla.reuniones).toEqual([]);
  });

  it('guarda varios días en lote, los corrige y borra un día al dejarlo vacío', async () => {
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [unidadId] };
    await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [
        {
          fecha: '2026-11-21',
          titulo: 'Día de nudos',
          registros: [{ usuarioId: ana, presente: true }, { usuarioId: educadora, presente: true }],
        },
        { fecha: '2026-11-25', registros: [{ usuarioId: beto, presente: false }] }, // día extra (miércoles)
        { fecha: '2026-11-28', registros: [{ usuarioId: ana, presente: false }, { usuarioId: beto, presente: true }] },
      ],
    });
    const res = await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [
        {
          fecha: '2026-11-21',
          titulo: 'Día de nudos y amarres',
          registros: [{ usuarioId: ana, presente: true }, { usuarioId: beto, presente: true }],
        },
        { fecha: '2026-11-25', registros: [] },
      ],
    });
    expect(res).toEqual({ guardados: 1, borrados: 1 });

    const grilla = await service.grilla(actor, alcance, unidadId, '2026-11-01', '2026-11-30');
    expect(grilla.reuniones.map((r) => r.fecha)).toEqual(['2026-11-21', '2026-11-28']);
    expect(grilla.reuniones[0].titulo).toBe('Día de nudos y amarres');
    expect(grilla.reuniones[1].titulo).toBeNull();
    expect(grilla.reuniones[0].registros).toEqual({ [ana]: true, [beto]: true });
    expect(await prisma.reunionAsistencia.count({ where: { unidadId } })).toBe(2);

    const mia = await service.mia({ sub: beto, dni: 'x', requiereCambioClave: false, asignaciones: [] });
    expect(mia).toMatchObject({ presentes: 2, total: 2, porcentaje: 100 });
    expect(mia.registros.find((r) => r.fecha === '2026-11-21')?.titulo).toBe('Día de nudos y amarres');
    expect(mia.registros.find((r) => r.fecha === '2026-11-28')?.titulo).toBeNull();
  });

  it('permite guardar solo título en un día, editarlo, quitarlo y borrar el día al vaciarlo', async () => {
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [unidadId] };
    // Guardar día solo con título (sin marcas todavía)
    const soloTitulo = await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-11-07', titulo: 'Jornada de cocina', registros: [] }],
    });
    expect(soloTitulo).toEqual({ guardados: 1, borrados: 0 });

    const grilla1 = await service.grilla(actor, alcance, unidadId, '2026-11-01', '2026-11-10');
    expect(grilla1.reuniones).toEqual([
      expect.objectContaining({ fecha: '2026-11-07', titulo: 'Jornada de cocina', registros: {} }),
    ]);

    // Agregar marcas sin mandar título preserva el título existente
    await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-11-07', registros: [{ usuarioId: ana, presente: true }] }],
    });
    const grilla2 = await service.grilla(actor, alcance, unidadId, '2026-11-01', '2026-11-10');
    expect(grilla2.reuniones[0].titulo).toBe('Jornada de cocina');

    // Quitar el título explícitamente con null lo borra conservando las marcas
    await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-11-07', titulo: null, registros: [{ usuarioId: ana, presente: true }] }],
    });
    const grilla3 = await service.grilla(actor, alcance, unidadId, '2026-11-01', '2026-11-10');
    expect(grilla3.reuniones[0].titulo).toBeNull();
    expect(grilla3.reuniones[0].registros).toEqual({ [ana]: true });

    // Vaciar marcas y título elimina la reunión
    const borrado = await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-11-07', titulo: null, registros: [] }],
    });
    expect(borrado).toEqual({ guardados: 0, borrados: 1 });
  });

  it('quitar todas las marcas sin mandar título conserva un día que tiene título', async () => {
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [unidadId] };
    await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-10-03', titulo: 'Salida al río', registros: [{ usuarioId: ana, presente: true }] }],
    });
    const res = await service.guardarGrilla(actor, alcance, unidadId, {
      cambios: [{ fecha: '2026-10-03', registros: [] }],
    });
    expect(res).toEqual({ guardados: 1, borrados: 0 });
    const grilla = await service.grilla(actor, alcance, unidadId, '2026-10-01', '2026-10-05');
    expect(grilla.reuniones).toEqual([
      expect.objectContaining({ fecha: '2026-10-03', titulo: 'Salida al río', registros: {} }),
    ]);
  });

  it('dos guardados simultáneos del mismo día no chocan ni mezclan listas', async () => {
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [unidadId] };
    const resultados = await Promise.allSettled([
      service.guardarGrilla(actor, alcance, unidadId, {
        cambios: [{ fecha: '2026-10-10', registros: [{ usuarioId: ana, presente: true }] }],
      }),
      service.guardarGrilla(actor, alcance, unidadId, {
        cambios: [{ fecha: '2026-10-10', registros: [{ usuarioId: beto, presente: false }] }],
      }),
    ]);
    expect(resultados.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    const grilla = await service.grilla(actor, alcance, unidadId, '2026-10-08', '2026-10-12');
    const registros = grilla.reuniones[0].registros;
    // Gana el último en guardar, entero: nunca una mezcla de las dos listas.
    expect([{ [ana]: true }, { [beto]: false }]).toContainEqual(registros);
  });

  it('rechaza fechas futuras, personas de otra sección y secciones fuera del alcance', async () => {
    const manana = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect(manana > fechaIsoArgentinaHoy()).toBe(true);
    await expect(
      service.guardarGrilla(actor, { tipo: 'GLOBAL' }, unidadId, {
        cambios: [{ fecha: manana, registros: [{ usuarioId: ana, presente: true }] }],
      }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.guardarGrilla(actor, { tipo: 'GLOBAL' }, unidadId, {
        cambios: [{ fecha: '2026-11-14', registros: [{ usuarioId: ajeno, presente: true }] }],
      }),
    ).rejects.toThrow(/no son de esta sección/);
    await expect(
      service.grilla(actor, { tipo: 'UNIDAD', unidadIds: [unidadId] }, otraUnidadId, '2026-11-01', '2026-11-30'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('lista primero las secciones propias', async () => {
    const unidades = await service.unidades(actor, { tipo: 'GLOBAL' });
    expect(unidades[0]).toMatchObject({ id: unidadId, propia: true });
    expect(unidades.find((u) => u.id === otraUnidadId)?.propia).toBe(false);
  });

  it('sin padrón sobre una sección no se ve ni se toma su asistencia, aunque el permiso sea global', async () => {
    const soloPadronPropio: AuthUser = {
      ...actor,
      asignaciones: [
        { unidadId, unidadNombre: 'x', rol: 'x', alcance: AlcanceRol.UNIDAD, permisos: ['padron.ver'] },
      ],
    };
    const unidades = await service.unidades(soloPadronPropio, { tipo: 'GLOBAL' });
    expect(unidades.map((u) => u.id)).toContain(unidadId);
    expect(unidades.map((u) => u.id)).not.toContain(otraUnidadId);
    await expect(
      service.grilla(soloPadronPropio, { tipo: 'GLOBAL' }, otraUnidadId, '2026-11-01', '2026-11-30'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.porMiembro(soloPadronPropio, { tipo: 'GLOBAL' }, ajeno, 2026),
    ).rejects.toThrow(ForbiddenException);

    // Un rol administrativo con asistencia global pero sin padrón (p. ej. Tesorería) no ve a nadie.
    const sinPadron: AuthUser = {
      ...actor,
      asignaciones: [
        { unidadId, unidadNombre: 'x', rol: 'x', alcance: AlcanceRol.GLOBAL, permisos: ['asistencia.editar'] },
      ],
    };
    expect(await service.unidades(sinPadron, { tipo: 'GLOBAL' })).toEqual([]);
    await expect(
      service.guardarGrilla(sinPadron, { tipo: 'GLOBAL' }, unidadId, {
        cambios: [{ fecha: '2026-11-14', registros: [{ usuarioId: ana, presente: true }] }],
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
