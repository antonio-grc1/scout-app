import 'dotenv/config';
import { TipoRubro } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CampamentosService } from '../src/campamentos/campamentos.service.js';
import type { AlcanceAcceso, AuthUser } from '../src/common/types/auth.types.js';
import { anioActual } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TesoreriaCuotasService } from '../src/tesoreria/tesoreria-cuotas.service.js';
import { TesoreriaEventosService } from '../src/tesoreria/tesoreria-eventos.service.js';

describe('Integración PostgreSQL - vencimientos, rubros y datos del vendedor', () => {
  const prisma = new PrismaService();
  const cuotas = new TesoreriaCuotasService(prisma);
  const campamentos = new CampamentosService(prisma);
  const eventos = new TesoreriaEventosService(prisma);
  const alcance: AlcanceAcceso = { tipo: 'GLOBAL' };
  const tag = `INT_VTO_${Date.now()}`;
  const ciclo = anioActual();
  let adminId = 0;

  const vence = async (id: number) =>
    (await prisma.conceptoCuota.findUniqueOrThrow({ where: { id } })).fechaVencimiento?.toISOString().slice(0, 10);

  beforeAll(async () => {
    await prisma.$connect();
    adminId = (await prisma.usuario.findFirstOrThrow({ orderBy: { id: 'asc' } })).id;
  });
  afterEach(() => void vi.useRealTimers());
  afterAll(async () => {
    const eventosTag = await prisma.evento.findMany({ where: { titulo: { startsWith: tag } }, select: { id: true } });
    const ids = { in: eventosTag.map((e) => e.id) };
    await prisma.ticketEvento.deleteMany({ where: { pedido: { eventoId: ids } } });
    await prisma.pedidoEvento.deleteMany({ where: { eventoId: ids } });
    await prisma.evento.deleteMany({ where: { id: ids } });
    await prisma.campamento.deleteMany({ where: { titulo: { startsWith: tag } } });
    await prisma.cargoMiembro.deleteMany({ where: { concepto: { nombre: { contains: tag } } } });
    await prisma.conceptoCuota.deleteMany({ where: { nombre: { contains: tag } } });
    await prisma.planCuotaMensual.deleteMany({ where: { nombre: { startsWith: tag } } });
    await prisma.$disconnect();
  });

  it('el cobro del campamento vence el mismo día que la fecha límite, al crearlo y al editarlo', async () => {
    const actor = { sub: adminId, asignaciones: [] } as unknown as AuthUser;
    await campamentos.crear(alcance, actor, {
      titulo: `${tag} Camp`,
      lugar: 'Sierra',
      fechaInicio: `${ciclo + 1}-01-20`,
      fechaFin: `${ciclo + 1}-01-25`,
      fechaLimiteConfirmacion: `${ciclo + 1}-01-10`,
      costoBase: 5000,
      destinatarioTipo: 'USUARIOS',
      usuariosIds: [adminId],
    } as any);
    const camp = await prisma.campamento.findFirstOrThrow({ where: { titulo: `${tag} Camp` } });
    expect(await vence(camp.conceptoCuotaId!)).toBe(`${ciclo + 1}-01-10`);
    await campamentos.editar(alcance, actor, camp.id, { fechaLimiteConfirmacion: `${ciclo + 1}-01-12` } as any);
    expect(await vence(camp.conceptoCuotaId!)).toBe(`${ciclo + 1}-01-12`);
    await campamentos.editar(alcance, actor, camp.id, { fechaLimiteConfirmacion: null } as any);
    expect(await vence(camp.conceptoCuotaId!)).toBe(`${ciclo + 1}-01-20`);
  });

  it('un vencimiento de hoy cargado a las 22 no pasa a mañana', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${ciclo}-12-11T01:00:00Z`) });
    const c = await cuotas.crearConcepto(alcance, {
      nombre: `${tag} hoy`,
      tipo: 'OTRO',
      montoBase: 100,
      cicloAnio: ciclo,
      fechaVencimiento: `${ciclo}-12-10`,
      generarCargosInmediatos: false,
    } as any);
    expect(await vence(c.id)).toBe(`${ciclo}-12-10`);
  });

  it('un plan sin rubro no queda en un rubro desactivado', async () => {
    const activos = await prisma.rubroContable.findMany({
      where: { tipo: TipoRubro.INGRESO, activo: true, nombre: { contains: 'Cuota', mode: 'insensitive' } },
      select: { id: true },
    });
    const ids = { in: activos.map((r) => r.id) };
    await prisma.rubroContable.updateMany({ where: { id: ids }, data: { activo: false } });
    try {
      const plan = await cuotas.crearPlanCuotaMensual(alcance, {
        nombre: `${tag} plan`,
        cicloAnio: ciclo,
        montoMensual: 100,
        diaVencimiento: 10,
        mesesHabilitados: [],
        destinatarioTipo: 'TODOS',
      });
      expect(plan.rubroId).toBeNull();
    } finally {
      await prisma.rubroContable.updateMany({ where: { id: ids }, data: { activo: true } });
    }
  });

  it('no deja reactivar una cuota anulada si ya hay otra activa del mismo cobro', async () => {
    const concepto = await prisma.conceptoCuota.create({
      data: { nombre: `${tag} doble`, tipo: 'OTRO', montoBase: 100, cicloAnio: ciclo },
    });
    const datos = { usuarioId: adminId, conceptoId: concepto.id, montoOriginal: 100, montoFinal: 100 };
    const anulado = await prisma.cargoMiembro.create({ data: { ...datos, estado: 'ANULADO' } });
    await prisma.cargoMiembro.create({ data: datos });
    await expect(cuotas.reactivarCargo(alcance, anulado.id)).rejects.toThrow('otra cuota activa');
  });

  it('quien vende no recibe el costo ni el stock de los productos, tampoco dentro de sus pedidos', async () => {
    const actor = {
      sub: adminId,
      asignaciones: [{ unidadId: 1, permisos: ['eventos.ver', 'eventos.editar'], alcance: 'GLOBAL' }],
    } as unknown as AuthUser;
    const evento = await prisma.evento.create({
      data: {
        titulo: `${tag} Locro`,
        fechaEvento: new Date(),
        creadoPorUsuarioId: adminId,
        estado: 'PUBLICADO',
        items: { create: { nombre: 'Porción', precioVenta: 100, costoUnitario: 37, gananciaUnitaria: 63, stockTotal: 50, stockDisponible: 50 } },
      } as any,
      include: { items: true },
    });
    const creado = await eventos.crearPedidoEvento(actor, { tipo: 'PROPIO', usuarioId: adminId }, {
      eventoId: evento.id,
      compradorNombre: 'Ana',
      items: [{ itemId: evento.items[0].id, cantidad: 1 }],
    } as any);
    const visto = await eventos.obtenerEventoPorId({ tipo: 'PROPIO', usuarioId: adminId }, evento.id);
    expect(visto.pedidos).toHaveLength(1);
    for (const respuesta of [creado, visto]) {
      expect(JSON.stringify(respuesta)).not.toMatch(/costoUnitario|stockTotal/);
    }
    const global = await eventos.obtenerEventoPorId(alcance, evento.id);
    expect(Number((global.items[0] as { costoUnitario?: unknown }).costoUnitario)).toBe(37);
  });
});
