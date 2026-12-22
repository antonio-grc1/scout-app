import 'dotenv/config';
import { EstadoCargo } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AlcanceAcceso } from '../src/common/types/auth.types.js';
import { anioActual, hoyUtc } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TesoreriaCuotasService } from '../src/tesoreria/tesoreria-cuotas.service.js';

describe('Integración PostgreSQL - cargos ajustados o anulados a mano', () => {
  const prisma = new PrismaService();
  const cuotas = new TesoreriaCuotasService(prisma);
  const alcance: AlcanceAcceso = { tipo: 'GLOBAL' };
  const tag = `INT_MANUAL_${Date.now()}`;
  const ciclo = anioActual();
  let adminId = 0;
  let usuarioId = 0;
  let unidadId = 0;
  let n = 0;

  const sincronizar = () =>
    prisma.$transaction((tx) => cuotas.sincronizarCuotasMiembroActivoEnTx(tx, usuarioId, 1, ciclo));
  const baja = () => prisma.$transaction((tx) => cuotas.anularCargosImpagosDeMiembroEnTx(tx, usuarioId));
  const cargoDe = (conceptoId: number) => prisma.cargoMiembro.findFirstOrThrow({ where: { usuarioId, conceptoId } });

  async function concepto() {
    const creado = await cuotas.crearConcepto(alcance, {
      nombre: `${tag} ${++n}`,
      tipo: 'OTRO',
      montoBase: 1000,
      cicloAnio: ciclo,
      destinatarioTipo: 'TODOS',
      unidadId,
      permiteDescuentoHermanos: true,
      generarCargosInmediatos: true,
    } as any);
    return creado.id;
  }

  beforeAll(async () => {
    await prisma.$connect();
    adminId = (await prisma.usuario.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
    const rol = await prisma.rol.findFirstOrThrow({ where: { tipoMiembro: 'PROTAGONISTA' } });
    const unidad = await prisma.unidadOrganizativa.findFirstOrThrow({ where: { tipo: 'SECCION_RAMA' } });
    unidadId = unidad.id;
    const usuario = await prisma.usuario.create({
      data: {
        dni: String(Date.now()).slice(-9),
        nombre: tag,
        apellido: 'Prueba',
        fechaNacimiento: new Date('2014-01-01'),
        passwordHash: 'x',
        tipoMiembro: 'PROTAGONISTA',
        asignaciones: { create: { unidadId, rolId: rol.id, cicloAnio: ciclo, activo: true, esPrincipal: true } },
      } as any,
    });
    usuarioId = usuario.id;
  });

  afterAll(async () => {
    await prisma.campamento.deleteMany({ where: { titulo: { startsWith: tag } } });
    await prisma.cargoMiembro.deleteMany({ where: { OR: [{ usuarioId }, { concepto: { nombre: { startsWith: tag } } }] } });
    await prisma.conceptoCuota.deleteMany({ where: { nombre: { startsWith: tag } } });
    await prisma.asignacionMiembro.deleteMany({ where: { usuarioId } });
    await prisma.usuario.delete({ where: { id: usuarioId } });
    await prisma.$disconnect();
  });

  it('la beca se mantiene al cambiar el precio o la familia, y se puede volver al monto general', async () => {
    const conceptoId = await concepto();
    const cargo = await cargoDe(conceptoId);
    await cuotas.editarCargoIndividual(alcance, cargo.id, { montoOriginal: 1000, montoDescuento: 600 } as any);

    await cuotas.editarConcepto(alcance, conceptoId, { montoBase: 1500 } as any);
    await prisma.$transaction((tx) => cuotas.recalcularCargosPendientesDeUsuariosEnTx(tx, [usuarioId]));
    expect(Number((await cargoDe(conceptoId)).montoFinal)).toBe(400);

    // También si se da de baja y vuelve
    await baja();
    await sincronizar();
    expect(await cargoDe(conceptoId)).toMatchObject({ estado: EstadoCargo.PENDIENTE, montoManual: true });
    expect(Number((await cargoDe(conceptoId)).montoFinal)).toBe(400);

    await cuotas.editarCargoIndividual(alcance, cargo.id, { montoOriginal: 1500, montoDescuento: 0 } as any);
    await cuotas.editarConcepto(alcance, conceptoId, { montoBase: 1800 } as any);
    expect(Number((await cargoDe(conceptoId)).montoFinal)).toBe(1800);
  });

  it('lo anulado a mano no revive; lo anulado por la baja sí', async () => {
    const aMano = await concepto();
    const porBaja = await concepto();
    await cuotas.anularCargo(alcance, (await cargoDe(aMano)).id);
    await baja();
    await sincronizar();
    expect((await cargoDe(aMano)).estado).toBe(EstadoCargo.ANULADO);
    expect((await cargoDe(porBaja)).estado).toBe(EstadoCargo.PENDIENTE);

    // Si Tesorería lo reactiva, vuelve a ser uno común
    await cuotas.reactivarCargo(alcance, (await cargoDe(aMano)).id);
    await baja();
    await sincronizar();
    expect((await cargoDe(aMano)).estado).toBe(EstadoCargo.PENDIENTE);
  });

  describe('campamento confirmado', () => {
    let cargoId = 0;
    let campamentoId = 0;
    const dias = (d: number) => new Date(hoyUtc().getTime() + d * 86_400_000);

    beforeEach(async () => {
      const titulo = `${tag} Campamento ${++n}`;
      const camp = await prisma.campamento.create({
        data: {
          titulo,
          lugar: 'Sierra',
          fechaInicio: dias(10),
          fechaFin: dias(15),
          cicloAnio: ciclo,
          costoBase: 5000,
          creadoPor: { connect: { id: adminId } },
          conceptoCuota: {
            create: { nombre: titulo, tipo: 'CAMPAMENTO', montoBase: 5000, cicloAnio: ciclo, destinatarioTipo: 'POR_CONFIRMACION' },
          },
        },
      });
      campamentoId = camp.id;
      const cargo = await prisma.cargoMiembro.create({
        data: { usuarioId, conceptoId: camp.conceptoCuotaId!, montoOriginal: 5000, montoFinal: 5000 },
      });
      cargoId = cargo.id;
      await prisma.campamentoInscripcion.create({ data: { campamentoId, usuarioId, estado: 'CONFIRMADO', cargoId } });
    });
    const estado = async () => (await prisma.cargoMiembro.findUniqueOrThrow({ where: { id: cargoId } })).estado;

    it('al volver de una baja se le cobra de nuevo', async () => {
      await baja();
      expect(await estado()).toBe(EstadoCargo.ANULADO);
      await sincronizar();
      expect(await estado()).toBe(EstadoCargo.PENDIENTE);
    });

    it('no se le cobra si el campamento ya terminó, se canceló o no va', async () => {
      await baja();
      await prisma.campamento.update({ where: { id: campamentoId }, data: { fechaInicio: dias(-9), fechaFin: dias(-1) } });
      await sincronizar();
      expect(await estado()).toBe(EstadoCargo.ANULADO);
      await prisma.campamento.update({ where: { id: campamentoId }, data: { fechaFin: dias(1), estado: 'CANCELADO' } });
      await sincronizar();
      expect(await estado()).toBe(EstadoCargo.ANULADO);
      await prisma.campamento.update({ where: { id: campamentoId }, data: { estado: 'PUBLICADO' } });
      await prisma.campamentoInscripcion.updateMany({ where: { campamentoId }, data: { estado: 'NO_ASISTE' } });
      await sincronizar();
      expect(await estado()).toBe(EstadoCargo.ANULADO);
    });

    it('Tesorería no puede anular ni eliminar ese cobro, pero sí bonificarlo', async () => {
      await expect(cuotas.anularCargo(alcance, cargoId)).rejects.toThrow('Campamentos');
      await expect(cuotas.eliminarCargo(alcance, cargoId)).rejects.toThrow('Campamentos');
      await cuotas.editarCargoIndividual(alcance, cargoId, { montoOriginal: 5000, montoDescuento: 5000 } as any);
      expect(await estado()).toBe(EstadoCargo.PAGADO);
    });
  });
});
