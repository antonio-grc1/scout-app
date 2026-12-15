import 'dotenv/config';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AlcanceAcceso } from '../src/common/types/auth.types.js';
import { anioActual } from '../src/common/utils/fechas.util.js';
import { LegajosService } from '../src/legajos/legajos.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TesoreriaCuotasService } from '../src/tesoreria/tesoreria-cuotas.service.js';

describe('Integración PostgreSQL - Preparar el ciclo siguiente', () => {
  const prisma = new PrismaService();
  const cuotas = new TesoreriaCuotasService(prisma);
  const legajos = new LegajosService(prisma);
  const alcance: AlcanceAcceso = { tipo: 'GLOBAL' };
  const tag = `INT_CICLO_${Date.now()}`;
  const actual = anioActual();
  const siguiente = actual + 1;

  beforeAll(() => prisma.$connect());

  afterAll(async () => {
    const planes = await prisma.planCuotaMensual.findMany({
      where: { nombre: { startsWith: tag } },
      select: { id: true },
    });
    for (const p of planes) await cuotas.eliminarPlanCuotaMensual(alcance, p.id);
    await prisma.plantillaFormulario.deleteMany({ where: { codigo: { startsWith: tag } } });
    await prisma.$disconnect();
  });

  it('dos copias simultáneas de un cobro mensual crean un solo plan, con sus cuotas', async () => {
    const origen = await cuotas.crearPlanCuotaMensual(alcance, {
      nombre: `${tag} ${actual}`,
      cicloAnio: actual,
      montoMensual: 1000,
      diaVencimiento: 31,
      mesesHabilitados: [2, 3],
      destinatarioTipo: 'TODOS',
    });
    const dto = { cicloAnio: siguiente, planes: [{ planId: origen.id, montoMensual: 1500 }] };
    const resultados = await Promise.all([
      cuotas.prepararPlanesCiclo(alcance, dto),
      cuotas.prepararPlanesCiclo(alcance, dto),
    ]);
    expect(resultados.map((r) => r.creados).sort((a, b) => a - b)).toEqual([0, 1]);

    const copias = await prisma.planCuotaMensual.findMany({
      where: { nombre: `${tag} ${siguiente}` },
      include: { conceptos: { orderBy: { mes: 'asc' }, include: { _count: { select: { cargos: true } } } } },
    });
    expect(copias).toHaveLength(1);
    expect(copias[0].conceptos.map((c) => [c.mes, c.cicloAnio, Number(c.montoBase)])).toEqual([
      [2, siguiente, 1500],
      [3, siguiente, 1500],
    ]);
    expect(copias[0].conceptos.every((c) => c.fechaVencimiento?.getUTCFullYear() === siguiente)).toBe(true);
    expect(copias[0].conceptos[0]._count.cargos).toBeGreaterThan(0);
  });

  it('copia un documento una sola vez', async () => {
    const origen = await prisma.plantillaFormulario.create({
      data: {
        codigo: `${tag}_${actual}`,
        titulo: `Documento ${actual}`,
        version: '1.0',
        cicloAnio: actual,
        esquemaCamposJson: { secciones: [] },
        mapeoPdfJson: {},
      },
    });
    const dto = { cicloAnio: siguiente, plantillaIds: [origen.id] };
    expect(await legajos.prepararPlantillasCiclo(alcance, dto)).toMatchObject({ creadas: 1, yaExistian: 0 });
    expect(await legajos.prepararPlantillasCiclo(alcance, dto)).toMatchObject({ creadas: 0, yaExistian: 1 });
    const copia = await prisma.plantillaFormulario.findFirst({ where: { codigo: `${tag}_${siguiente}` } });
    expect(copia).toMatchObject({ titulo: `Documento ${siguiente}`, cicloAnio: siguiente, activa: true });
  });
});
