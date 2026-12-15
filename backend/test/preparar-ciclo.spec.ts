import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso } from '../src/common/types/auth.types.js';
import { cicloOrigenDePreparacion, mencionaAnio, reemplazarAnio } from '../src/common/utils/ciclo.util.js';
import { construirPlantillaParaCiclo, LegajosService } from '../src/legajos/legajos.service.js';
import { PLANTILLAS_OFICIALES_2026 } from '../prisma/plantilla-oficial-2026.js';
import { TesoreriaCuotasService } from '../src/tesoreria/tesoreria-cuotas.service.js';

const GLOBAL: AlcanceAcceso = { tipo: 'GLOBAL' };
const UNIDAD_1 = { tipo: 'UNIDAD', unidadIds: [1] } as AlcanceAcceso;
const fecha = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-15T15:00:00Z'), toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('utilidades de ciclo', () => {
  it('reemplaza solo el año suelto', () => {
    expect(reemplazarAnio('Cuota 2026', 2026, 2027)).toBe('Cuota 2027');
    expect(reemplazarAnio('LEGAJO_MENORES_2026', 2026, 2027)).toBe('LEGAJO_MENORES_2027');
    expect(reemplazarAnio('Tel 4202612', 2026, 2027)).toBe('Tel 4202612');
    expect(mencionaAnio('Ciclo 2026', 2026)).toBe(true);
    expect(mencionaAnio('120260', 2026)).toBe(false);
  });

  it('solo admite el ciclo en curso o el siguiente', () => {
    expect(cicloOrigenDePreparacion(2026)).toBe(2025);
    expect(cicloOrigenDePreparacion(2027)).toBe(2026);
    expect(() => cicloOrigenDePreparacion(2028)).toThrow(BadRequestException);
    expect(() => cicloOrigenDePreparacion(2025)).toThrow(BadRequestException);
  });
});

describe('copia de documentos al ciclo siguiente', () => {
  it('cambia código, título y versión, y conserva preguntas y molde PDF', () => {
    const oficial = PLANTILLAS_OFICIALES_2026[0];
    const copia = construirPlantillaParaCiclo(oficial, 2027);
    expect(copia.codigo).toBe('LEGAJO_MENORES_2027');
    expect(copia.titulo).toBe('Legajo de Ingreso 2027 — Menores de 18 años');
    expect(copia.version).toBe('2027.1');
    expect(copia.cicloAnio).toBe(2027);
    const esquema = copia.esquemaCamposJson as any;
    expect(esquema.tituloDocumento).toBe('Legajo de Ingreso 2027 — Menores de 18 años');
    expect(esquema.secciones).toEqual((oficial.esquemaCamposJson as any).secciones);
    expect(copia.mapeoPdfJson).toEqual({ ...(oficial.mapeoPdfJson as object), anioImpreso: 2027 });
    // El original no se modifica.
    expect((oficial.esquemaCamposJson as any).tituloDocumento).toContain('2026');
  });

  it('los documentos editables llevan el esquema del ciclo nuevo también en el mapeo', () => {
    const esquema = { tituloDocumento: 'Ficha 2026', subtituloDocumento: 'Ciclo Scout 2026', secciones: [] };
    const copia = construirPlantillaParaCiclo(
      {
        codigo: 'DOC_ficha_2026_a',
        titulo: 'Ficha 2026',
        version: '1.0',
        cicloAnio: 2026,
        esquemaCamposJson: esquema,
        mapeoPdfJson: { pdfBaseUrl: '__DISENO_SECCIONES__', esquemaDocumento: esquema, campos: {} },
      },
      2027,
    );
    expect(copia.version).toBe('1.0');
    expect((copia.mapeoPdfJson as any).esquemaDocumento).toMatchObject({
      tituloDocumento: 'Ficha 2027',
      subtituloDocumento: 'Ciclo Scout 2027',
    });
  });

  const armar = (codigosDestino: string[] = []) => {
    const origen = [
      { id: 1, ...PLANTILLAS_OFICIALES_2026[0], activa: true },
      {
        id: 2,
        codigo: 'DOC_salida_2026_ab1',
        titulo: 'Salida',
        version: '1.0',
        cicloAnio: 2026,
        activa: true,
        esquemaCamposJson: {
          secciones: [{ id: 's', titulo: 'S', textoLegal: 'Actividades de 2026', campos: [] }],
        },
        mapeoPdfJson: { pdfBaseUrl: '__UPLOADED_PDF__', pdfBaseDataUrl: 'data:application/pdf;base64,AA2026' },
      },
    ];
    const prisma: any = {
      plantillaFormulario: {
        findMany: vi.fn(async ({ where }: any) =>
          where.cicloAnio === 2027
            ? codigosDestino.map((codigo) => ({ codigo }))
            : origen.filter((p) => !where.id || where.id.in.includes(p.id)),
        ),
        createMany: vi.fn(async ({ data }: any) => ({
          count: data.filter((d: any) => !codigosDestino.includes(d.codigo)).length,
        })),
      },
    };
    return { prisma, servicio: new LegajosService(prisma) };
  };

  it('avisa qué falta, qué ya está y qué hay que revisar a mano', async () => {
    const { servicio } = armar(['LEGAJO_MENORES_2027']);
    const r = await servicio.previsualizarPlantillasCiclo(GLOBAL, 2027);
    expect(r.items.map((i) => [i.plantillaId, i.yaPreparada, i.pdfPropio, i.textosConAnioAnterior])).toEqual([
      [1, true, false, 0],
      [2, false, true, 1],
    ]);
  });

  it('copia sin duplicar y rechaza alcance de unidad o documentos que ya no están', async () => {
    const { servicio, prisma } = armar(['LEGAJO_MENORES_2027']);
    const r = await servicio.prepararPlantillasCiclo(GLOBAL, { cicloAnio: 2027, plantillaIds: [1, 2, 2] });
    expect(r).toMatchObject({ creadas: 1, yaExistian: 1 });
    expect(prisma.plantillaFormulario.createMany.mock.calls[0][0].skipDuplicates).toBe(true);

    await expect(servicio.prepararPlantillasCiclo(UNIDAD_1, { cicloAnio: 2027, plantillaIds: [1] })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(servicio.prepararPlantillasCiclo(GLOBAL, { cicloAnio: 2027, plantillaIds: [99] })).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('copia de cobros mensuales al ciclo siguiente', () => {
  const plan = (extra: object = {}) => ({
    id: 1,
    nombre: 'Cuota 2026',
    cicloAnio: 2026,
    montoMensual: new Prisma.Decimal(10000),
    diaVencimiento: 10,
    mesesHabilitadosJson: [3, 4],
    destinatarioTipo: 'PROTAGONISTAS',
    unidadId: null,
    unidad: null,
    rubroId: 7,
    rubro: { activo: true },
    permiteDescuentoHermanos: true,
    porcentajeDescuentoHermanos: new Prisma.Decimal(15),
    excepciones: [{ usuarioId: 5 }],
    activa: true,
    ...extra,
  });

  const armar = (origen: any[], destino: any[] = []) => {
    const prisma: any = {
      planCuotaMensual: {
        findMany: vi.fn(async ({ where }: any) =>
          where.cicloAnio === 2027 ? destino : origen.filter((p) => !where.id || where.id.in.includes(p.id)),
        ),
        create: vi.fn(async ({ data }: any) => ({ id: 100, ...data, unidad: null, excepciones: [{ usuarioId: 5 }] })),
      },
      rubroContable: { findFirst: vi.fn().mockResolvedValue({ id: 3 }) },
    };
    prisma.$transaction = (fn: any) => fn(prisma);
    const servicio = new TesoreriaCuotasService(prisma);
    const meses = vi.spyOn(servicio, 'sincronizarMesDePlanEnTx').mockResolvedValue(undefined as any);
    return { prisma, servicio, meses };
  };

  it('crea el plan con el monto nuevo, mismas condiciones y sus meses', async () => {
    const { prisma, servicio, meses } = armar([plan()]);
    const r = await servicio.prepararPlanesCiclo(GLOBAL, {
      cicloAnio: 2027,
      planes: [{ planId: 1, montoMensual: 15000 }],
    });
    expect(r).toMatchObject({ creados: 1, yaExistian: 0 });
    const data = prisma.planCuotaMensual.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ nombre: 'Cuota 2027', cicloAnio: 2027, rubroId: 7, mesesHabilitadosJson: [3, 4] });
    expect(Number(data.montoMensual)).toBe(15000);
    expect(Number(data.porcentajeDescuentoHermanos)).toBe(15);
    expect(data.excepciones.create).toEqual([{ usuarioId: 5 }]);
    expect(meses.mock.calls.map((c) => c[2])).toEqual([3, 4]);
  });

  it('no duplica un plan que ya está en el ciclo', async () => {
    const { prisma, servicio } = armar(
      [plan()],
      [{ nombre: 'cuota 2027', unidadId: null, destinatarioTipo: 'PROTAGONISTAS' }],
    );
    const previa = await servicio.previsualizarPlanesCiclo(GLOBAL, 2027);
    expect(previa.items[0]).toMatchObject({ nombreNuevo: 'Cuota 2027', yaPreparado: true, becados: 1 });
    const r = await servicio.prepararPlanesCiclo(GLOBAL, {
      cicloAnio: 2027,
      planes: [{ planId: 1, montoMensual: 15000 }],
    });
    expect(r).toMatchObject({ creados: 0, yaExistian: 1 });
    expect(prisma.planCuotaMensual.create).not.toHaveBeenCalled();
  });

  it('un rubro desactivado no se arrastra al plan nuevo', async () => {
    const { prisma, servicio } = armar([plan({ rubro: { activo: false } })]);
    await servicio.prepararPlanesCiclo(GLOBAL, { cicloAnio: 2027, planes: [{ planId: 1, montoMensual: 1 }] });
    expect(prisma.planCuotaMensual.create.mock.calls[0][0].data.rubroId).toBe(3);
  });

  it('con alcance de unidad no puede copiar un plan general ni el de otra unidad', async () => {
    for (const unidadId of [null, 2]) {
      const { prisma, servicio } = armar([plan({ unidadId })]);
      await expect(
        servicio.prepararPlanesCiclo(UNIDAD_1, { cicloAnio: 2027, planes: [{ planId: 1, montoMensual: 1 }] }),
      ).rejects.toThrow(ForbiddenException);
      expect(prisma.planCuotaMensual.create).not.toHaveBeenCalled();
    }
  });
});

describe('alta de un miembro con el ciclo siguiente ya preparado', () => {
  const concepto = (id: number, cicloAnio: number, mes: number) => ({
    id,
    cicloAnio,
    mes,
    planCuotaMensualId: cicloAnio,
    destinatarioTipo: 'PROTAGONISTAS',
    montoBase: new Prisma.Decimal(100),
    permiteDescuentoHermanos: false,
    porcentajeDescuentoHermanos: null,
    unidadId: null,
    excepciones: [],
  });

  const sincronizar = async (fechaIngreso: Date, mes: number, ciclo: number) => {
    const create = vi.fn();
    const findMany = vi.fn(async ({ where }: any) =>
      [concepto(1, 2026, 11), concepto(2, 2026, 12), concepto(3, 2027, 3), concepto(4, 2027, 4)].filter((c) =>
        typeof where.cicloAnio === 'number' ? c.cicloAnio === where.cicloAnio : c.cicloAnio >= where.cicloAnio.gte,
      ),
    );
    const tx: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 9,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          fechaIngreso,
          grupoFamiliar: null,
          asignaciones: [],
          cargos: [],
        }),
      },
      conceptoCuota: { findMany },
      cargoMiembro: { create, updateMany: vi.fn(), update: vi.fn() },
    };
    await new TesoreriaCuotasService({} as any).sincronizarCuotasMiembroActivoEnTx(tx, 9, mes, ciclo);
    return create.mock.calls.map((c) => c[0].data.conceptoId);
  };

  it('si ingresa en diciembre recibe diciembre y todo el año siguiente', async () => {
    expect(await sincronizar(fecha('2026-12-10'), 12, 2026)).toEqual([2, 3, 4]);
  });

  it('si ingresa en abril del año siguiente, recién desde abril', async () => {
    expect(await sincronizar(fecha('2027-04-01'), 4, 2027)).toEqual([4]);
  });

  it('en un ciclo anterior no genera cuotas de otros años', async () => {
    expect(await sincronizar(fecha('2025-01-01'), 1, 2025)).toEqual([]);
  });
});
