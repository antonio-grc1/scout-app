import type { PrismaClient } from '@prisma/client';
import { PLANTILLAS_OFICIALES_2026, seedPlantillaOficial } from '../prisma/plantilla-oficial-2026.js';

interface Fila {
  id: number;
  codigo: string;
  titulo: string;
  version: string;
  cicloAnio: number;
  activa: boolean;
  esquemaCamposJson: unknown;
  mapeoPdfJson: unknown;
}

/** Tabla en memoria. No expone delete ni updateMany: si el seed los usara, el test fallaría. */
function prismaEnMemoria(inicial: Fila[]) {
  const filas = inicial.map((f) => ({ ...f }));
  const prisma = {
    plantillaFormulario: {
      findFirst: async ({ where }: { where: { codigo: string } }) =>
        filas.find((f) => f.codigo === where.codigo) ?? null,
      create: async ({ data }: { data: Omit<Fila, 'id'> }) => {
        const fila = { ...data, id: Math.max(0, ...filas.map((f) => f.id)) + 1 };
        filas.push(fila);
        return fila;
      },
      update: async ({ where, data }: { where: { id: number }; data: Partial<Fila> }) =>
        Object.assign(filas.find((f) => f.id === where.id)!, data),
    },
  } as unknown as PrismaClient;
  return { prisma, filas };
}

const oficial = PLANTILLAS_OFICIALES_2026[0];
const fila = (cambios: Partial<Fila>): Fila => ({
  id: 1,
  codigo: oficial.codigo,
  titulo: 'Título del grupo',
  version: oficial.version,
  cicloAnio: 2026,
  activa: true,
  esquemaCamposJson: { secciones: ['del grupo'] },
  mapeoPdfJson: { campos: {} },
  ...cambios,
});

describe('seedPlantillaOficial (corre en cada arranque de producción)', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('en una base vacía crea las oficiales y repetirlo no duplica nada', async () => {
    const { prisma, filas } = prismaEnMemoria([]);
    await seedPlantillaOficial(prisma);
    await seedPlantillaOficial(prisma);
    expect(filas.map((f) => f.codigo)).toEqual(PLANTILLAS_OFICIALES_2026.map((p) => p.codigo));
  });

  it('no borra ni pausa las plantillas creadas por el grupo', async () => {
    const propia = fila({ id: 9, codigo: 'DOC_LEGAJO_2027_AB12', cicloAnio: 2027 });
    const { prisma, filas } = prismaEnMemoria([propia]);
    await seedPlantillaOficial(prisma);
    expect(filas.find((f) => f.id === 9)).toEqual(propia);
  });

  it.each([
    ['con la misma versión', {}],
    ['con una versión propia', { version: '1.0' }],
    ['con una versión más nueva', { version: '2026.99' }],
    ['pausada', { activa: false }],
    ['pasada al ciclo 2027', { cicloAnio: 2027 }],
  ])('no pisa una oficial editada desde la app (%s)', async (_caso, cambios) => {
    const editada = fila(cambios);
    const { prisma, filas } = prismaEnMemoria([editada]);
    await seedPlantillaOficial(prisma);
    expect(filas.filter((f) => f.codigo === oficial.codigo)).toEqual([editada]);
  });

  it('actualiza una versión oficial anterior sin reactivarla ni cambiarle el ciclo', async () => {
    const { prisma, filas } = prismaEnMemoria([fila({ version: '2026.2', activa: false, cicloAnio: 2027 })]);
    await seedPlantillaOficial(prisma);
    expect(filas[0]).toMatchObject({
      titulo: oficial.titulo,
      version: oficial.version,
      esquemaCamposJson: oficial.esquemaCamposJson,
      activa: false,
      cicloAnio: 2027,
    });
  });
});
