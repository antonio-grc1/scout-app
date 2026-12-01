import 'dotenv/config';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AlcanceRol, TipoUnidad } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AsistenciaService } from '../src/asistencia/asistencia.service.js';
import type { AuthUser } from '../src/common/types/auth.types.js';
import { fechaIsoArgentinaHoy } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Asistencia semanal (PostgreSQL real)', () => {
  const prisma = new PrismaService();
  const service = new AsistenciaService(prisma);
  const tag = `ASIS_${Date.now()}`;
  const creados = { usuarios: [] as number[], unidades: [] as number[] };
  let unidadId: number;
  let otraUnidadId: number;
  let actor: AuthUser;
  let ana: number;
  let beto: number;
  let ajeno: number;

  const crearProtagonista = async (nombre: string, unidad: number, rolId: number, sufijo: string) => {
    const u = await prisma.usuario.create({
      data: {
        dni: `97${sufijo}${String(Date.now()).slice(-5)}`,
        passwordHash: 'hash',
        nombre,
        apellido: tag,
        fechaNacimiento: new Date('2014-01-01'),
        tipoMiembro: 'PROTAGONISTA',
      },
    });
    creados.usuarios.push(u.id);
    await prisma.asignacionMiembro.create({ data: { usuarioId: u.id, unidadId: unidad, rolId, cicloAnio: 2026 } });
    return u.id;
  };

  beforeAll(async () => {
    await prisma.$connect();
    const rolProtagonista = await prisma.rol.findFirst({ where: { alcancePorDefecto: AlcanceRol.PROPIO } });
    const admin = await prisma.usuario.findFirst({ where: { activo: true }, orderBy: { id: 'asc' } });
    if (!rolProtagonista || !admin) throw new Error('Requiere seed básico');
    const [u1, u2] = await Promise.all([
      prisma.unidadOrganizativa.create({ data: { nombre: `${tag}_Manada`, tipo: TipoUnidad.SECCION_RAMA } }),
      prisma.unidadOrganizativa.create({ data: { nombre: `${tag}_Tropa`, tipo: TipoUnidad.SECCION_RAMA } }),
    ]);
    unidadId = u1.id;
    otraUnidadId = u2.id;
    creados.unidades.push(u1.id, u2.id);
    ana = await crearProtagonista('Ana', unidadId, rolProtagonista.id, '1');
    beto = await crearProtagonista('Beto', unidadId, rolProtagonista.id, '2');
    ajeno = await crearProtagonista('Ciro', otraUnidadId, rolProtagonista.id, '3');
    actor = { sub: admin.id, dni: admin.dni, requiereCambioClave: false, asignaciones: [] };
  });

  afterAll(async () => {
    await prisma.reunionAsistencia.deleteMany({ where: { unidadId: { in: creados.unidades } } });
    await prisma.asignacionMiembro.deleteMany({ where: { usuarioId: { in: creados.usuarios } } });
    await prisma.usuario.deleteMany({ where: { id: { in: creados.usuarios } } });
    await prisma.unidadOrganizativa.deleteMany({ where: { id: { in: creados.unidades } } });
    await prisma.$disconnect();
  });

  it('arma la lista con los protagonistas de la unidad, guarda y corrige sin duplicar la reunión', async () => {
    const unidadAlcance = { tipo: 'UNIDAD' as const, unidadIds: [unidadId] };
    const fecha = '2026-11-21';

    const vacia = await service.planilla(unidadAlcance, unidadId, fecha);
    expect(vacia.reunionId).toBeNull();
    expect(vacia.miembros.map((m) => m.id).sort((a, b) => a - b)).toEqual([ana, beto].sort((a, b) => a - b));
    expect(vacia.miembros.every((m) => m.presente === null)).toBe(true);

    const primera = await service.guardar(actor, unidadAlcance, unidadId, {
      fecha,
      registros: [
        { usuarioId: ana, presente: true },
        { usuarioId: beto, presente: false },
      ],
    });
    const corregida = await service.guardar(actor, unidadAlcance, unidadId, {
      fecha,
      registros: [
        { usuarioId: ana, presente: true },
        { usuarioId: beto, presente: true },
      ],
    });
    expect(corregida.id).toBe(primera.id);
    expect(await prisma.reunionAsistencia.count({ where: { unidadId } })).toBe(1);

    const planilla = await service.planilla(unidadAlcance, unidadId, fecha);
    expect(planilla.miembros.find((m) => m.id === beto)?.presente).toBe(true);
  });

  it('calcula el resumen por protagonista y la asistencia propia', async () => {
    await service.guardar(actor, { tipo: 'GLOBAL' }, unidadId, {
      fecha: '2026-11-28',
      registros: [
        { usuarioId: ana, presente: false },
        { usuarioId: beto, presente: true },
      ],
    });
    const resumen = await service.resumen({ tipo: 'GLOBAL' }, unidadId, { desde: '2026-01-01', hasta: '2026-12-31' });
    expect(resumen.reuniones).toHaveLength(2);
    expect(resumen.reuniones[0].fecha).toBe('2026-11-28');
    const anaRes = resumen.miembros.find((m) => m.id === ana);
    expect(anaRes).toMatchObject({ presentes: 1, total: 2, porcentaje: 50 });

    const mia = await service.mia({ sub: beto, dni: 'x', requiereCambioClave: false, asignaciones: [] });
    expect(mia).toMatchObject({ presentes: 2, total: 2, porcentaje: 100 });
  });

  it('rechaza fechas futuras, personas de otra unidad y unidades fuera del alcance', async () => {
    const manana = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect(manana > fechaIsoArgentinaHoy()).toBe(true);
    await expect(
      service.guardar(actor, { tipo: 'GLOBAL' }, unidadId, { fecha: manana, registros: [{ usuarioId: ana, presente: true }] }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.guardar(actor, { tipo: 'GLOBAL' }, unidadId, { fecha: '2026-11-14', registros: [{ usuarioId: ajeno, presente: true }] }),
    ).rejects.toThrow(/no son protagonistas/);
    await expect(
      service.planilla({ tipo: 'UNIDAD', unidadIds: [unidadId] }, otraUnidadId, '2026-11-14'),
    ).rejects.toThrow(ForbiddenException);
  });
});
