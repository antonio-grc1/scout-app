import 'dotenv/config';
import { EstadoCargo, Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AvisosService } from '../src/avisos/avisos.service.js';
import { anioActual, fechaIsoArgentinaHoy } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RecordatoriosService } from '../src/recordatorios/recordatorios.service.js';

describe('Recordatorios automáticos (PostgreSQL real)', () => {
  const prisma = new PrismaService();
  const service = new RecordatoriosService(prisma, new AvisosService(prisma));
  const tag = `REC_${Date.now()}`;
  let configOriginal: Awaited<ReturnType<typeof prisma.configuracionRecordatorios.findUnique>>;
  let socioId: number;
  let conceptoId: number;
  let adminId: number;
  const avisosAntes = { ids: [] as number[] };
  // El recordatorio de legajos alcanza a todos los que no lo completaron (no solo al socio de prueba):
  // al terminar se borra todo lo registrado durante el test.
  let ultimoRecordatorioAntes = 0;

  beforeAll(async () => {
    await prisma.$connect();
    configOriginal = await prisma.configuracionRecordatorios.findUnique({ where: { id: 1 } });
    ultimoRecordatorioAntes = (await prisma.recordatorioEnviado.aggregate({ _max: { id: true } }))._max.id ?? 0;
    const admin = await prisma.usuario.findFirst({ where: { activo: true }, orderBy: { id: 'asc' } });
    const asignacion = await prisma.asignacionMiembro.findFirst({ where: { activo: true } });
    if (!admin || !asignacion) throw new Error('Requiere seed básico');
    adminId = admin.id;
    avisosAntes.ids = (await prisma.aviso.findMany({ select: { id: true } })).map((a) => a.id);

    const socio = await prisma.usuario.create({
      data: {
        dni: `96${String(Date.now()).slice(-6)}`,
        passwordHash: 'hash',
        nombre: 'Rita',
        apellido: tag,
        fechaNacimiento: new Date('2013-02-02'),
      },
    });
    socioId = socio.id;
    await prisma.asignacionMiembro.create({
      data: { usuarioId: socio.id, unidadId: asignacion.unidadId, rolId: asignacion.rolId, cicloAnio: anioActual() },
    });
    const vence = new Date(Date.parse(`${fechaIsoArgentinaHoy()}T00:00:00.000Z`) + 2 * 86_400_000);
    const concepto = await prisma.conceptoCuota.create({
      data: {
        nombre: `${tag} Cuota`,
        tipo: 'CUOTA_MENSUAL',
        montoBase: new Prisma.Decimal('1000'),
        cicloAnio: anioActual(),
        fechaVencimiento: vence,
      },
    });
    conceptoId = concepto.id;
    await prisma.cargoMiembro.create({
      data: {
        usuarioId: socio.id,
        conceptoId,
        montoOriginal: new Prisma.Decimal('1000'),
        montoFinal: new Prisma.Decimal('1000'),
        estado: EstadoCargo.PENDIENTE,
      },
    });
  });

  afterAll(async () => {
    const nuevos = await prisma.aviso.findMany({ where: { id: { notIn: avisosAntes.ids } }, select: { id: true } });
    await prisma.avisoDestinatario.deleteMany({ where: { avisoId: { in: nuevos.map((a) => a.id) } } });
    await prisma.aviso.deleteMany({ where: { id: { in: nuevos.map((a) => a.id) } } });
    await prisma.recordatorioEnviado.deleteMany({ where: { id: { gt: ultimoRecordatorioAntes } } });
    await prisma.cargoMiembro.deleteMany({ where: { usuarioId: socioId } });
    await prisma.conceptoCuota.deleteMany({ where: { id: conceptoId } });
    await prisma.asignacionMiembro.deleteMany({ where: { usuarioId: socioId } });
    await prisma.usuario.deleteMany({ where: { id: socioId } });
    if (configOriginal) {
      const { id: _id, updatedAt: _u, ...resto } = configOriginal;
      await prisma.configuracionRecordatorios.update({
        where: { id: 1 },
        data: { ...resto, ultimoResultadoJson: resto.ultimoResultadoJson as Prisma.InputJsonValue },
      });
    } else {
      await prisma.configuracionRecordatorios.deleteMany({ where: { id: 1 } });
    }
    await prisma.$disconnect();
  });

  const avisosRecibidos = (titulo: string) =>
    prisma.avisoDestinatario.count({ where: { usuarioId: socioId, aviso: { titulo: { contains: titulo } } } });

  it('apagados o sin remitente no hacen nada', async () => {
    await prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: { cuotasActivo: false, legajosActivo: false, ultimaEjecucion: null },
    });
    expect((await service.ejecutar()).omitido).toMatch(/desactivados/);
  });

  it('avisa una sola vez por cuota que vence pronto y espacia los recordatorios de legajo', async () => {
    await service.guardarConfig(
      { sub: adminId, dni: '', requiereCambioClave: false, asignaciones: [] },
      { cuotasActivo: true, cuotasDiasAntes: 3, legajosActivo: true, legajosCadaDias: 7, enviarPush: false, enviarEmail: false },
    );
    await prisma.configuracionRecordatorios.update({ where: { id: 1 }, data: { ultimaEjecucion: null } });

    const primera = await service.ejecutar();
    expect(primera.omitido).toBeUndefined();
    expect(primera.errores).toBeUndefined();
    expect(await avisosRecibidos(`${tag} Cuota`)).toBe(1);
    expect(await avisosRecibidos('completá el legajo')).toBe(1);

    // Otra ejecución enseguida queda frenada por la pausa entre ejecuciones.
    expect((await service.ejecutar()).omitido).toMatch(/menos de 5 minutos/);

    // Pasada la pausa, no se repite ni la cuota (ya avisada) ni el legajo (dentro de los 7 días).
    await prisma.configuracionRecordatorios.update({ where: { id: 1 }, data: { ultimaEjecucion: null } });
    await service.ejecutar();
    expect(await avisosRecibidos(`${tag} Cuota`)).toBe(1);
    expect(await avisosRecibidos('completá el legajo')).toBe(1);
  });
});
