import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AlcanceRol, EstadoCargo, Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { CampamentosService } from './campamentos.service.js';

const actorGlobal: AuthUser = {
  sub: 1,
  dni: '10000001',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Jefatura',
      rol: 'Jefe de Grupo',
      alcance: AlcanceRol.GLOBAL,
      permisos: ['campamentos.ver', 'campamentos.editar', 'avisos.editar'],
    },
  ],
};

const actorUnidad: AuthUser = {
  sub: 20,
  dni: '20000020',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 3,
      unidadNombre: 'Rama Scout',
      rol: 'Educador',
      alcance: AlcanceRol.UNIDAD,
      permisos: ['campamentos.ver', 'campamentos.editar'],
    },
  ],
};

const crearMockPrisma = () => {
  const mock: any = {
    unidadOrganizativa: { findUnique: vi.fn(), findMany: vi.fn() },
    usuario: { findMany: vi.fn(), findUnique: vi.fn(), count: vi.fn() },
    conceptoCuota: { create: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
    cargoMiembro: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn().mockResolvedValue(0),
    },
    entregaFormulario: { findFirst: vi.fn(), findMany: vi.fn() },
    pagoImputacion: { findMany: vi.fn(), delete: vi.fn(), update: vi.fn() },
    pago: { deleteMany: vi.fn(), delete: vi.fn(), update: vi.fn() },
    aviso: { deleteMany: vi.fn() },
    campamento: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    campamentoUnidad: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    campamentoInscripcion: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      createMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(async (fn: (tx: any) => Promise<any>) => fn(mock)),
  };
  return mock;
};

describe('CampamentosService', () => {
  it('en el ciclo actual la gestión también trae los campamentos del año siguiente', async () => {
    const prisma = crearMockPrisma();
    prisma.campamento.findMany.mockResolvedValue([]);
    const service = new CampamentosService(prisma);
    await service.listarGestion({ tipo: 'GLOBAL' }, 1, { cicloAnio: 2026, incluirPosteriores: true });
    await service.listarGestion({ tipo: 'GLOBAL' }, 1, { cicloAnio: 2026 });
    const ciclos = prisma.campamento.findMany.mock.calls.map((c: any) => c[0].where.cicloAnio);
    expect(ciclos).toEqual([{ gte: 2026 }, 2026]);
  });

  it('crea campamento con concepto POR_CONFIRMACION sin generar cargos por adelantado y dispara aviso opcional', async () => {
    const prisma = crearMockPrisma();
    const avisosMock = { crearDelSistema: vi.fn().mockResolvedValue({ id: 99 }) };
    const service = new CampamentosService(prisma, avisosMock as any);

    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ id: 3 }]);
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 10 }, { id: 11 }]);
    prisma.conceptoCuota.create.mockResolvedValueOnce({ id: 50 });
    prisma.campamento.create.mockResolvedValueOnce({
      id: 7,
      titulo: 'Campamento de Primavera',
      lugar: 'Sierra de los Padres',
      fechaInicio: new Date('2026-10-10T00:00:00.000Z'),
      fechaFin: new Date('2026-10-12T00:00:00.000Z'),
      costoBase: 25000,
      unidadId: 3,
      estado: 'PUBLICADO',
    });

    const res = await service.crear({ tipo: 'GLOBAL' }, actorGlobal, {
      titulo: 'Campamento de Primavera',
      lugar: 'Sierra de los Padres',
      fechaInicio: '2026-10-10',
      fechaFin: '2026-10-12',
      unidadId: 3,
      costoBase: 25000,
      notificarAviso: true,
      notificarPush: true,
      notificarEmail: false,
    });

    expect(prisma.conceptoCuota.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          tipo: 'CAMPAMENTO',
          destinatarioTipo: 'POR_CONFIRMACION',
          montoBase: 25000,
        }),
      }),
    );
    expect(prisma.cargoMiembro.create).not.toHaveBeenCalled();
    expect(avisosMock.crearDelSistema).toHaveBeenCalledWith(
      expect.objectContaining({
        campamentoId: 7,
      }),
    );
    expect(res).toEqual({
      id: 7,
      titulo: 'Campamento de Primavera',
      estado: 'PUBLICADO',
      totalInvitados: 2,
    });
  });

  it('al confirmar asistencia genera CargoMiembro con descuento familiar y devuelve estado de ficha médica', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'PENDIENTE',
      observaciones: null,
      cargo: null,
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        cicloAnio: 2026,
        costoBase: 20000,
        permiteDescuentoHermanos: true,
        porcentajeDescuentoHermanos: null,
        conceptoCuotaId: 50,
        fechaLimiteConfirmacion: new Date('2028-01-01T23:59:59.000Z'),
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce(null); // sin ficha validada
    prisma.usuario.findUnique.mockResolvedValueOnce({
      grupoFamiliar: { porcentajeDescuentoHermanos: 25 },
    });
    prisma.cargoMiembro.create.mockResolvedValueOnce({
      id: 300,
      montoFinal: 15000,
      montoPagado: 0,
      estado: EstadoCargo.PENDIENTE,
    });
    prisma.campamentoInscripcion.update.mockResolvedValueOnce({
      id: 21,
      estado: 'CONFIRMADO',
      confirmadoAt: new Date(),
    });

    const res = await service.responder(10, 7, { accion: 'CONFIRMAR' });
    expect(prisma.cargoMiembro.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        usuarioId: 10,
        conceptoId: 50,
        montoOriginal: new Prisma.Decimal(20000),
        montoDescuento: new Prisma.Decimal(5000),
        montoFinal: new Prisma.Decimal(15000),
        estado: EstadoCargo.PENDIENTE,
      }),
    });
    expect(res.fichaValidada).toBe(false);
    expect(res.estado).toBe('CONFIRMADO');
    expect(res.cargo?.montoFinal).toBe(15000);
  });

  it('al marcar NO_ASISTE anula cargo impago, pero bloquea si ya registró pagos', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    // Caso 1: impago -> anula
    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'CONFIRMADO',
      observaciones: null,
      cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE },
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        cicloAnio: 2026,
        fechaLimiteConfirmacion: new Date('2028-01-01T23:59:59.000Z'),
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce({ id: 1 });
    prisma.campamentoInscripcion.update.mockResolvedValueOnce({
      id: 21,
      estado: 'NO_ASISTE',
      confirmadoAt: null,
    });

    const ok = await service.responder(10, 7, { accion: 'NO_ASISTE' });
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith({
      where: { id: 300 },
      data: { estado: EstadoCargo.ANULADO },
    });
    expect(ok.estado).toBe('NO_ASISTE');

    // Caso 2: con pago -> bloquea
    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'CONFIRMADO',
      cargo: { id: 300, montoPagado: 5000, estado: EstadoCargo.PARCIAL },
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        cicloAnio: 2026,
        fechaLimiteConfirmacion: new Date('2028-01-01T23:59:59.000Z'),
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce({ id: 1 });

    await expect(service.responder(10, 7, { accion: 'NO_ASISTE' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('educador puede dar de baja una inscripción pagada pasando el dinero a saldo a favor y anulando el cargo', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'CONFIRMADO',
      cargo: { id: 300, montoPagado: 15000, estado: EstadoCargo.PAGADO },
      campamento: { id: 7, unidadId: 3, creadoPorUsuarioId: 20 },
      usuario: { asignaciones: [{ unidadId: 3 }] },
    });
    prisma.pagoImputacion.findMany.mockResolvedValueOnce([]);
    prisma.usuario.update = vi.fn().mockResolvedValueOnce({ id: 10 });
    prisma.campamentoInscripcion.update.mockResolvedValueOnce({
      id: 21,
      estado: 'CANCELADO',
    });

    const res = await service.gestionarInscripcion(
      { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 },
      actorUnidad,
      7,
      10,
      { estado: 'CANCELADO' },
    );

    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 10 },
      data: { saldoAFavor: { increment: new Prisma.Decimal(15000) } },
    });
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith({
      where: { id: 300 },
      data: { montoPagado: 0, estado: EstadoCargo.ANULADO },
    });
    expect(res.saldoLiberado).toBe(15000);
  });

  it('respeta alcance RBAC (PROPIO bloqueado en gestión, UNIDAD bloqueado fuera de su unidad) y bloquea eliminar con pagos', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);
    const alcancePropio: AlcanceAcceso = { tipo: 'PROPIO', usuarioId: 10 };

    await expect(service.listarGestion(alcancePropio, 10, {})).rejects.toThrow(ForbiddenException);
    await expect(
      service.crear({ tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 }, actorUnidad, {
        titulo: 'Global',
        lugar: 'Tandil',
        fechaInicio: '2026-11-28',
        fechaFin: '2026-11-30',
        unidadId: null,
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      unidadId: 3,
      creadoPorUsuarioId: 20,
      inscripciones: [{ cargo: { id: 300, montoPagado: 5000, estado: EstadoCargo.PARCIAL } }],
    });
    await expect(
      service.eliminar({ tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 }, 20, 7),
    ).rejects.toThrow(ConflictException);
  });

  it('crea campamento con múltiples unidadesIds y restringe si UNIDAD incluye rama ajena', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    await expect(
      service.crear({ tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 }, actorUnidad, {
        titulo: 'Multi ajeno',
        lugar: 'Tandil',
        fechaInicio: '2026-11-28',
        fechaFin: '2026-11-30',
        unidadesIds: [3, 4],
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ id: 2 }, { id: 3 }]);
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 10 }, { id: 11 }, { id: 12 }]);
    prisma.campamento.create.mockResolvedValueOnce({
      id: 8,
      titulo: 'Inter-ramas',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      costoBase: 0,
      unidadId: null,
      estado: 'PUBLICADO',
    });

    const ok = await service.crear({ tipo: 'GLOBAL' }, actorGlobal, {
      titulo: 'Inter-ramas',
      lugar: 'Tandil',
      fechaInicio: '2026-11-28',
      fechaFin: '2026-11-30',
      unidadesIds: [2, 3],
      costoBase: 0,
    });

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          asignaciones: { some: { activo: true, unidadId: { in: [2, 3] } } },
        }),
      }),
    );
    expect(prisma.campamento.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          unidadId: null,
          unidades: {
            createMany: {
              data: [{ unidadId: 2 }, { unidadId: 3 }],
              skipDuplicates: true,
            },
          },
        }),
      }),
    );
    expect(ok.totalInvitados).toBe(3);
  });

  it('edita destinatarios de campamento sincronizando invitados y bloquea si un removido ya tiene pagos', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    // 1) Caso bloqueado por pago en miembro quitado
    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      titulo: 'Camp',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      cicloAnio: 2026,
      costoBase: 10000,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: 300, cargo: { id: 300, montoPagado: 5000, estado: EstadoCargo.PARCIAL } },
      ],
    });
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ id: 3 }]);
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 20 }]);

    await expect(
      service.editar({ tipo: 'GLOBAL' }, actorGlobal, 7, { unidadesIds: [3] }),
    ).rejects.toThrow(ConflictException);

    // 2) Caso exitoso: quita usuario 10 con cargo impago (lo anula), agrega usuario 20, conserva usuario 15
    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      titulo: 'Camp',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      cicloAnio: 2026,
      costoBase: 10000,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: 300, cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE } },
        { id: 101, usuarioId: 15, estado: 'PENDIENTE', cargoId: null, cargo: null },
      ],
    });
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ id: 3 }, { id: 4 }]);
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 15 }, { id: 20 }]);
    prisma.campamento.update.mockResolvedValueOnce({ id: 7, titulo: 'Camp', estado: 'PUBLICADO' });

    const editRes = await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 7, {
      unidadesIds: [3, 4],
    });

    expect(prisma.cargoMiembro.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [300] }, montoPagado: 0 },
      data: { estado: EstadoCargo.ANULADO },
    });
    expect(prisma.campamentoInscripcion.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: [100] } },
    });
    expect(prisma.campamentoInscripcion.createMany).toHaveBeenCalledWith({
      data: [{ campamentoId: 7, usuarioId: 20, estado: 'PENDIENTE' }],
      skipDuplicates: true,
    });
    expect(prisma.campamentoUnidad.createMany).toHaveBeenCalledWith({
      data: [
        { campamentoId: 7, unidadId: 3 },
        { campamentoId: 7, unidadId: 4 },
      ],
      skipDuplicates: true,
    });
    expect(editRes.totalInvitados).toBe(2);
  });

  it('editar otros campos reenviando los mismos destinatarios no toca las inscripciones', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      titulo: 'Camp',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: null,
      cicloAnio: 2026,
      costoBase: 10000,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }, { unidadId: 3 }],
      inscripciones: [
        // Usuario 10 se pasó de rama: no debe perder su inscripción confirmada y pagada.
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: 300, cargo: { id: 300, montoPagado: 5000, estado: EstadoCargo.PARCIAL } },
      ],
    });
    // Relectura bloqueada de los cargos de las inscripciones, y después los cargos pendientes.
    prisma.cargoMiembro.findMany
      .mockResolvedValueOnce([{ id: 300, montoPagado: 5000, estado: EstadoCargo.PARCIAL }])
      .mockResolvedValueOnce([]);
    prisma.campamento.update.mockResolvedValueOnce({ id: 7, titulo: 'Camp corregido', estado: 'PUBLICADO' });

    const res = await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 7, {
      titulo: 'Camp corregido',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadesIds: [3, 2],
      costoBase: 10000,
    });

    expect(prisma.usuario.findMany).not.toHaveBeenCalled();
    expect(prisma.campamentoInscripcion.deleteMany).not.toHaveBeenCalled();
    expect(prisma.campamentoInscripcion.createMany).not.toHaveBeenCalled();
    expect(prisma.campamentoUnidad.deleteMany).not.toHaveBeenCalled();
    expect(prisma.cargoMiembro.updateMany).not.toHaveBeenCalled();
    expect(res.totalInvitados).toBe(1);
  });

  it('editar con los mismos invitados en modo USUARIOS no re-sincroniza', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 8,
      titulo: 'Salida',
      lugar: 'Sierras',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-29T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'USUARIOS',
      unidadId: null,
      cicloAnio: 2026,
      costoBase: 0,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: null,
      creadoPorUsuarioId: 1,
      unidades: [],
      inscripciones: [
        { id: 200, usuarioId: 10, estado: 'PENDIENTE', cargoId: null, cargo: null },
        { id: 201, usuarioId: 11, estado: 'CONFIRMADO', cargoId: null, cargo: null },
      ],
    });
    prisma.campamento.update.mockResolvedValueOnce({ id: 8, titulo: 'Salida', estado: 'PUBLICADO' });

    await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 8, {
      lugar: 'Sierras Chicas',
      destinatarioTipo: 'USUARIOS',
      unidadesIds: [],
      usuariosIds: [11, 10],
    });

    expect(prisma.usuario.findMany).not.toHaveBeenCalled();
    expect(prisma.campamentoInscripcion.deleteMany).not.toHaveBeenCalled();
    expect(prisma.campamentoInscripcion.createMany).not.toHaveBeenCalled();
  });

  it('al cancelar un campamento anula sus deudas y pasa lo pagado a Saldo a favor', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 9,
      titulo: 'Camp',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      cicloAnio: 2026,
      costoBase: 10000,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: 300, cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE } },
        { id: 101, usuarioId: 11, estado: 'CONFIRMADO', cargoId: 301, cargo: { id: 301, montoPagado: 4000, estado: EstadoCargo.PARCIAL } },
        { id: 102, usuarioId: 12, estado: 'NO_ASISTE', cargoId: 302, cargo: { id: 302, montoPagado: 0, estado: EstadoCargo.ANULADO } },
        { id: 103, usuarioId: 13, estado: 'PENDIENTE', cargoId: null, cargo: null },
      ],
    });
    prisma.pagoImputacion.findMany.mockResolvedValueOnce([]);
    prisma.usuario.update = vi.fn();
    prisma.campamento.update.mockResolvedValueOnce({ id: 9, titulo: 'Camp', estado: 'CANCELADO' });

    await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 9, { estado: 'CANCELADO' });

    expect(prisma.cargoMiembro.update).toHaveBeenCalledTimes(2);
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith({
      where: { id: 300 },
      data: { montoPagado: 0, estado: EstadoCargo.ANULADO },
    });
    expect(prisma.cargoMiembro.update).toHaveBeenCalledWith({
      where: { id: 301 },
      data: { montoPagado: 0, estado: EstadoCargo.ANULADO },
    });
    expect(prisma.usuario.update).toHaveBeenCalledWith({
      where: { id: 11 },
      data: { saldoAFavor: { increment: expect.anything() } },
    });
    expect(Number(prisma.usuario.update.mock.calls[0][0].data.saldoAFavor.increment)).toBe(4000);
  });

  it('si el costo pasa de 0 a más de 0, genera el cargo a quienes ya confirmaron', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 10,
      titulo: 'Salida',
      lugar: 'Sierras',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-29T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      cicloAnio: 2026,
      costoBase: 0,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: null,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: null, cargo: null },
        { id: 101, usuarioId: 11, estado: 'PENDIENTE', cargoId: null, cargo: null },
        { id: 102, usuarioId: 12, estado: 'NO_ASISTE', cargoId: null, cargo: null },
      ],
    });
    prisma.conceptoCuota.create.mockResolvedValueOnce({ id: 60 });
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([]);
    prisma.usuario.findMany.mockResolvedValueOnce([
      { id: 10, grupoFamiliar: { porcentajeDescuentoHermanos: new Prisma.Decimal(10) } },
    ]);
    prisma.cargoMiembro.create.mockResolvedValueOnce({ id: 400 });
    prisma.campamento.update.mockResolvedValueOnce({ id: 10, titulo: 'Salida', estado: 'PUBLICADO' });

    await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 10, { costoBase: 8000 });

    expect(prisma.cargoMiembro.create).toHaveBeenCalledTimes(1);
    const dataCargo = prisma.cargoMiembro.create.mock.calls[0][0].data;
    expect(dataCargo.usuarioId).toBe(10);
    expect(dataCargo.conceptoId).toBe(60);
    expect(Number(dataCargo.montoFinal)).toBe(7200);
    expect(dataCargo.estado).toBe(EstadoCargo.PENDIENTE);
    expect(prisma.campamentoInscripcion.update).toHaveBeenCalledWith({
      where: { id: 100 },
      data: { cargoId: 400 },
    });
  });

  describe('editar no reabre deudas ya pagadas', () => {
    const preparar = () => {
      const prisma = crearMockPrisma();
      prisma.campamento.findUnique.mockResolvedValueOnce({
        id: 10,
        titulo: 'Salida',
        lugar: 'Sierras',
        fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
        fechaFin: new Date('2026-11-29T00:00:00.000Z'),
        fechaLimiteConfirmacion: null,
        estado: 'PUBLICADO',
        destinatarioTipo: 'PROTAGONISTAS',
        unidadId: 2,
        cicloAnio: 2026,
        costoBase: new Prisma.Decimal(50000),
        permiteDescuentoHermanos: true,
        porcentajeDescuentoHermanos: new Prisma.Decimal(10),
        rubroId: null,
        conceptoCuotaId: 60,
        creadoPorUsuarioId: 1,
        unidades: [{ unidadId: 2 }],
        inscripciones: [],
      });
      prisma.campamento.update.mockResolvedValueOnce({ id: 10, titulo: 'Salida', estado: 'PUBLICADO' });
      prisma.cargoMiembro.findMany.mockResolvedValue([
        // Beca de 20.000, pagado completo.
        { id: 1, usuarioId: 11, estado: EstadoCargo.PAGADO, montoFinal: 30000, montoPagado: 30000, usuario: null },
        { id: 2, usuarioId: 12, estado: EstadoCargo.PARCIAL, montoFinal: 50000, montoPagado: 10000, usuario: null },
        { id: 3, usuarioId: 13, estado: EstadoCargo.PAGADO, montoFinal: 0, montoPagado: 0, usuario: null },
      ]);
      return { prisma, service: new CampamentosService(prisma) };
    };

    it('cambiar solo el lugar no recalcula cargos aunque el formulario mande costo y descuento', async () => {
      const { prisma, service } = preparar();
      await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 10, {
        lugar: 'Delta',
        costoBase: 50000,
        permiteDescuentoHermanos: true,
        porcentajeDescuentoHermanos: 10,
      });
      expect(prisma.cargoMiembro.update).not.toHaveBeenCalled();
    });

    it('un aumento alcanza a parciales y cargos de $0, pero no a quien ya pagó', async () => {
      const { prisma, service } = preparar();
      await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 10, { costoBase: 60000 });
      const tocados = prisma.cargoMiembro.update.mock.calls.map((c: any) => [
        c[0].where.id,
        Number(c[0].data.montoFinal),
        c[0].data.estado,
      ]);
      expect(tocados).toEqual([
        [2, 60000, EstadoCargo.PARCIAL],
        [3, 60000, EstadoCargo.PENDIENTE],
      ]);
    });
  });

  it('el miembro no puede revertir una baja registrada por su educador', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValue({
      id: 100,
      estado: 'CANCELADO',
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        fechaLimiteConfirmacion: null,
        costoBase: 10000,
        conceptoCuotaId: 50,
        cicloAnio: 2026,
      },
      cargo: null,
    });

    await expect(service.responder(10, 7, { accion: 'CONFIRMAR' })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.responder(10, 7, { accion: 'NO_ASISTE' })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.cargoMiembro.create).not.toHaveBeenCalled();
    expect(prisma.campamentoInscripcion.update).not.toHaveBeenCalled();
  });

  it('si dos confirmaciones llegan a la vez, la segunda falla y no deja un cargo vinculado de más', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 100,
      usuarioId: 10,
      estado: 'PENDIENTE',
      cargoId: null,
      cargo: null,
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        fechaLimiteConfirmacion: null,
        costoBase: 10000,
        conceptoCuotaId: 50,
        permiteDescuentoHermanos: false,
        porcentajeDescuentoHermanos: null,
        cicloAnio: 2026,
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce(null);
    prisma.usuario.findUnique.mockResolvedValueOnce({ grupoFamiliar: null });
    prisma.cargoMiembro.create.mockResolvedValueOnce({ id: 500 });
    // Otra solicitud ya vinculó un cargo: el vínculo condicional no afecta filas.
    prisma.campamentoInscripcion.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.responder(10, 7, { accion: 'CONFIRMAR' })).rejects.toThrow(
      ConflictException,
    );
    expect(prisma.campamentoInscripcion.updateMany).toHaveBeenCalledWith({
      where: { id: 100, cargoId: null },
      data: { cargoId: 500 },
    });
    expect(prisma.campamentoInscripcion.update).not.toHaveBeenCalled();
  });

  it('no elimina un campamento si un cargo desvinculado de su concepto tiene pagos', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      unidadId: 3,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 3 }],
      inscripciones: [{ cargo: null }],
    });
    prisma.cargoMiembro.count.mockResolvedValueOnce(1);

    await expect(service.eliminar({ tipo: 'GLOBAL' }, 1, 7)).rejects.toThrow(ConflictException);
    expect(prisma.cargoMiembro.count).toHaveBeenCalledWith({
      where: { conceptoId: 50, montoPagado: { gt: 0 } },
    });
    expect(prisma.campamento.delete).not.toHaveBeenCalled();
  });

  it('"No asisto" bloquea el campamento y relee el cargo: un pago que entró recién impide anularlo', async () => {
    const prisma = crearMockPrisma();
    prisma.$queryRaw = vi.fn().mockResolvedValue([]);
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'CONFIRMADO',
      // Lectura vieja: impago. La relectura bloqueada ve el pago recién registrado.
      cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE },
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        cicloAnio: 2026,
        fechaLimiteConfirmacion: new Date('2028-01-01T23:59:59.000Z'),
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce({ id: 1 });
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([
      { id: 300, montoPagado: 2000, estado: EstadoCargo.PARCIAL },
    ]);

    await expect(service.responder(10, 7, { accion: 'NO_ASISTE' })).rejects.toThrow(BadRequestException);
    expect(prisma.cargoMiembro.update).not.toHaveBeenCalled();

    const sqls = prisma.$queryRaw.mock.calls.map((c: any[]) => (c[0] as Prisma.Sql).sql);
    expect(sqls[0]).toContain('FROM campamentos');
    expect(sqls[0]).toContain('FOR UPDATE');
    expect(sqls.some((q: string) => q.includes('FROM cargos_miembro') && q.includes('FOR UPDATE'))).toBe(true);
  });

  it('"No asisto" no vuelve a anular un cargo que otra operación ya anuló', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
      id: 21,
      campamentoId: 7,
      usuarioId: 10,
      estado: 'CONFIRMADO',
      cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE },
      campamento: {
        id: 7,
        estado: 'PUBLICADO',
        cicloAnio: 2026,
        fechaLimiteConfirmacion: new Date('2028-01-01T23:59:59.000Z'),
      },
    });
    prisma.entregaFormulario.findFirst.mockResolvedValueOnce({ id: 1 });
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([
      { id: 300, montoPagado: 0, estado: EstadoCargo.ANULADO },
    ]);
    prisma.campamentoInscripcion.update.mockResolvedValueOnce({ id: 21, estado: 'NO_ASISTE', confirmadoAt: null });

    const res = await service.responder(10, 7, { accion: 'NO_ASISTE' });
    expect(res.estado).toBe('NO_ASISTE');
    expect(prisma.cargoMiembro.update).not.toHaveBeenCalled();
  });

  it('no elimina el campamento si un cobro entró entre el chequeo previo y la transacción', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      unidadId: 3,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 3 }],
      inscripciones: [{ cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE } }],
    });
    prisma.cargoMiembro.count.mockResolvedValueOnce(0);
    prisma.cargoMiembro.findMany
      .mockResolvedValueOnce([{ id: 300 }])
      .mockResolvedValueOnce([{ id: 300, montoPagado: 1500, estado: EstadoCargo.PARCIAL }]);

    await expect(service.eliminar({ tipo: 'GLOBAL' }, 1, 7)).rejects.toThrow(ConflictException);
    expect(prisma.cargoMiembro.deleteMany).not.toHaveBeenCalled();
    expect(prisma.campamento.delete).not.toHaveBeenCalled();
  });

  describe('campamento compartido entre unidades', () => {
    const compartido = {
      id: 7,
      unidadId: null,
      conceptoCuotaId: null,
      creadoPorUsuarioId: 20,
      estado: 'PUBLICADO',
      unidades: [{ unidadId: 2 }, { unidadId: 3 }],
      inscripciones: [],
    };
    const alcanceUnidad3: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 };

    it('una unidad que cubre solo parte no edita ni elimina el campamento, aunque lo haya creado', async () => {
      const prisma = crearMockPrisma();
      prisma.campamento.findUnique.mockResolvedValue(compartido);
      const service = new CampamentosService(prisma);

      await expect(service.editar(alcanceUnidad3, actorUnidad, 7, { titulo: 'Nuevo' })).rejects.toThrow(
        /jefatura de grupo/,
      );
      await expect(service.eliminar(alcanceUnidad3, 20, 7)).rejects.toThrow(/jefatura de grupo/);
      expect(prisma.campamento.update).not.toHaveBeenCalled();
      expect(prisma.campamento.delete).not.toHaveBeenCalled();
    });

    it('el detalle solo trae los inscriptos de las unidades del educador', async () => {
      const prisma = crearMockPrisma();
      prisma.campamento.findUnique.mockResolvedValueOnce({
        ...compartido,
        titulo: 'Camp',
        costoBase: 0,
        porcentajeDescuentoHermanos: null,
        unidad: null,
        unidades: [
          { unidadId: 2, unidad: { id: 2, nombre: 'Manada' } },
          { unidadId: 3, unidad: { id: 3, nombre: 'Scouts' } },
        ],
      });
      prisma.entregaFormulario.findMany.mockResolvedValueOnce([]);
      const service = new CampamentosService(prisma);

      const res = await service.obtenerDetalle(alcanceUnidad3, 20, 7);
      expect(res.campamento.puedeEditar).toBe(false);
      const where = prisma.campamento.findUnique.mock.calls[0][0].include.inscripciones.where;
      expect(JSON.stringify(where)).toContain('"unidadId":{"in":[3]}');
    });

    it('no gestiona la inscripción de un miembro de la otra unidad', async () => {
      const prisma = crearMockPrisma();
      prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
        id: 21,
        campamentoId: 7,
        usuarioId: 10,
        estado: 'CONFIRMADO',
        cargo: null,
        campamento: compartido,
        usuario: { asignaciones: [{ unidadId: 2 }] },
      });
      const service = new CampamentosService(prisma);

      await expect(
        service.gestionarInscripcion(alcanceUnidad3, actorUnidad, 7, 10, { estado: 'CANCELADO' }),
      ).rejects.toThrow(/no pertenece a sus unidades/);
      expect(prisma.campamentoInscripcion.update).not.toHaveBeenCalled();
    });

    it('quien lo creó pierde el acceso si ya no está en ninguna de sus unidades', async () => {
      const prisma = crearMockPrisma();
      prisma.campamento.findUnique.mockResolvedValue(compartido);
      const service = new CampamentosService(prisma);

      await expect(
        service.obtenerDetalle({ tipo: 'UNIDAD', unidadIds: [9], usuarioIdPropio: 20 }, 20, 7),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  it('envía el aviso a nombre del sistema aunque el usuario no tenga permiso de avisos', async () => {
    const prisma = crearMockPrisma();
    const avisos = { crearDelSistema: vi.fn() } as any;
    const service = new CampamentosService(prisma, avisos);

    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ id: 3 }]);
    prisma.usuario.findMany.mockResolvedValueOnce([{ id: 30 }]);
    prisma.campamento.create.mockResolvedValueOnce({
      id: 11,
      titulo: 'Camp rama',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-12-05T00:00:00.000Z'),
      fechaFin: new Date('2026-12-07T00:00:00.000Z'),
      costoBase: 0,
      unidadId: 3,
      estado: 'PUBLICADO',
    });

    // actorUnidad tiene campamentos.editar pero no avisos.editar
    await service.crear(
      { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 20 },
      actorUnidad,
      {
        titulo: 'Camp rama',
        lugar: 'Tandil',
        fechaInicio: '2026-12-05',
        fechaFin: '2026-12-07',
        unidadesIds: [3],
        notificarAviso: true,
      },
    );

    expect(avisos.crearDelSistema).toHaveBeenCalledWith(expect.objectContaining({ campamentoId: 11, usuariosIds: [30] }));
  });

  it('no permite reactivar un campamento cancelado', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 9,
      estado: 'CANCELADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [],
    });

    await expect(
      service.editar({ tipo: 'GLOBAL' }, actorGlobal, 9, { estado: 'PUBLICADO' }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.campamento.update).not.toHaveBeenCalled();
  });

  it('al eliminar un campamento elimina también las alertas vinculadas y el concepto si no tiene cargos', async () => {
    const prisma = crearMockPrisma();
    const service = new CampamentosService(prisma);

    prisma.campamento.findUnique.mockResolvedValueOnce({
      id: 7,
      unidadId: 3,
      conceptoCuotaId: 50,
      creadoPorUsuarioId: 20,
      unidades: [{ unidadId: 3 }],
      inscripciones: [{ cargo: { id: 300, montoPagado: 0, estado: EstadoCargo.PENDIENTE } }],
    });

    const res = await service.eliminar({ tipo: 'GLOBAL' }, 1, 7);

    expect(prisma.cargoMiembro.deleteMany).toHaveBeenCalledWith({
      where: { conceptoId: 50, montoPagado: 0 },
    });
    expect(prisma.aviso.deleteMany).toHaveBeenCalledWith({
      where: { campamentoId: 7 },
    });
    expect(prisma.campamento.delete).toHaveBeenCalledWith({
      where: { id: 7 },
    });
    expect(prisma.conceptoCuota.deleteMany).toHaveBeenCalledWith({
      where: { id: 50, cargos: { none: {} } },
    });
    expect(res).toEqual({ eliminado: true, id: 7 });
  });

  describe('avisos a inscriptos de un campamento ya publicado', () => {
    const campamentoPublicado = () => ({
      id: 9,
      titulo: 'Camp',
      lugar: 'Tandil',
      fechaInicio: new Date('2026-11-28T00:00:00.000Z'),
      fechaFin: new Date('2026-11-30T00:00:00.000Z'),
      fechaLimiteConfirmacion: null,
      estado: 'PUBLICADO',
      destinatarioTipo: 'PROTAGONISTAS',
      unidadId: 2,
      cicloAnio: 2026,
      costoBase: 0,
      permiteDescuentoHermanos: true,
      porcentajeDescuentoHermanos: null,
      rubroId: null,
      conceptoCuotaId: null,
      creadoPorUsuarioId: 1,
      unidades: [{ unidadId: 2 }],
      inscripciones: [
        { id: 100, usuarioId: 10, estado: 'CONFIRMADO', cargoId: null, cargo: null },
        { id: 101, usuarioId: 11, estado: 'NO_ASISTE', cargoId: null, cargo: null },
        { id: 102, usuarioId: 12, estado: 'PENDIENTE', cargoId: null, cargo: null },
      ],
    });

    it('avisa la cancelación a confirmados y pendientes, no a quien dijo que no va', async () => {
      const prisma = crearMockPrisma();
      const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
      const service = new CampamentosService(prisma, avisos as any);
      prisma.campamento.findUnique.mockResolvedValueOnce(campamentoPublicado());
      prisma.campamento.update.mockResolvedValueOnce({ ...campamentoPublicado(), estado: 'CANCELADO' });

      await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 9, { estado: 'CANCELADO' });

      expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);
      expect(avisos.crearDelSistema).toHaveBeenCalledWith(
        expect.objectContaining({ titulo: 'Campamento cancelado: Camp', usuariosIds: [10, 12], campamentoId: 9 }),
      );
    });

    it('avisa si cambian las fechas o el lugar, pero no por otros cambios', async () => {
      const prisma = crearMockPrisma();
      const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
      const service = new CampamentosService(prisma, avisos as any);

      prisma.campamento.findUnique.mockResolvedValueOnce(campamentoPublicado());
      prisma.campamento.update.mockResolvedValueOnce({ ...campamentoPublicado(), titulo: 'Camp de verano' });
      await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 9, { titulo: 'Camp de verano' });
      expect(avisos.crearDelSistema).not.toHaveBeenCalled();

      prisma.campamento.findUnique.mockResolvedValueOnce(campamentoPublicado());
      prisma.campamento.update.mockResolvedValueOnce({ ...campamentoPublicado(), lugar: 'Sierra' });
      await service.editar({ tipo: 'GLOBAL' }, actorGlobal, 9, { lugar: 'Sierra' });
      expect(avisos.crearDelSistema).toHaveBeenCalledWith(
        expect.objectContaining({ titulo: 'Cambios en el campamento: Camp', usuariosIds: [10, 12] }),
      );
    });

    it('impide gestionarInscripcion en campamentos CANCELADO o BORRADOR y oculta DNI sin padron.ver', async () => {
      const prisma = crearMockPrisma();
      const service = new CampamentosService(prisma);

      prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
        id: 1,
        campamentoId: 9,
        usuarioId: 10,
        estado: 'PENDIENTE',
        cargo: null,
        campamento: { ...campamentoPublicado(), estado: 'CANCELADO' },
        usuario: { asignaciones: [{ unidadId: 2 }] },
      });
      await expect(
        service.gestionarInscripcion({ tipo: 'GLOBAL' }, actorGlobal, 9, 10, { estado: 'CONFIRMADO' }),
      ).rejects.toThrow(BadRequestException);

      prisma.campamento.findUnique.mockResolvedValueOnce({
        ...campamentoPublicado(),
        rubro: null,
        creadoPor: null,
        unidad: { id: 2, nombre: 'Manada' },
        unidades: [{ unidadId: 2, unidad: { id: 2, nombre: 'Manada' } }],
        inscripciones: [
          {
            id: 100,
            usuarioId: 10,
            estado: 'CONFIRMADO',
            observaciones: null,
            confirmadoAt: null,
            cargo: null,
            usuario: {
              id: 10,
              nombre: 'Ana',
              apellido: 'Scout',
              dni: '40123456',
              tipoMiembro: 'PROTAGONISTA',
              asignaciones: [{ unidad: { id: 2, nombre: 'Manada' } }],
            },
          },
        ],
      });
      prisma.entregaFormulario.findMany.mockResolvedValueOnce([]);
      const detalle = await service.obtenerDetalle({ tipo: 'GLOBAL' }, actorGlobal.sub, 9, actorGlobal);
      expect(detalle.inscripciones[0]?.usuario.dni).toBeNull();
      expect(detalle.inscripciones[0]?.usuario.datosFijosJson).toBeNull();
      expect(detalle.inscripciones[0]?.usuario.snapshotLegajo).toBeNull();
    });

    it('incluye datosFijosJson y snapshotLegajo en obtenerDetalle solo con permiso legajos.ver', async () => {
      const prisma = crearMockPrisma();
      const service = new CampamentosService(prisma);
      const actorConLegajos: AuthUser = {
        ...actorGlobal,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Jefatura',
            rol: 'Jefe de Grupo',
            alcance: 'GLOBAL',
            permisos: ['padron.ver', 'legajos.ver', 'campamentos.ver'],
          },
        ],
      };
      prisma.campamento.findUnique.mockResolvedValueOnce({
        ...campamentoPublicado(),
        rubro: null,
        creadoPor: null,
        unidad: { id: 2, nombre: 'Manada' },
        unidades: [{ unidadId: 2, unidad: { id: 2, nombre: 'Manada' } }],
        inscripciones: [
          {
            id: 100,
            usuarioId: 10,
            estado: 'CONFIRMADO',
            observaciones: 'Vegetariana',
            confirmadoAt: null,
            cargo: null,
            usuario: {
              id: 10,
              nombre: 'Ana',
              apellido: 'Scout',
              dni: '40123456',
              telefonoContacto: '3515551234',
              datosFijosJson: { grupo_sanguineo: 'O+' },
              tipoMiembro: 'PROTAGONISTA',
              asignaciones: [{ unidad: { id: 2, nombre: 'Manada' } }],
            },
          },
        ],
      });
      prisma.entregaFormulario.findMany.mockResolvedValueOnce([
        {
          usuarioId: 10,
          estado: 'VALIDADO_FISICAMENTE',
          respuestasSnapshotJson: { regimen_dietario_tipos: ['VEGETARIANA'] },
          plantilla: { esquemaCamposJson: { esPrincipal: true } },
        },
      ]);

      const detalle = await service.obtenerDetalle({ tipo: 'GLOBAL' }, actorConLegajos.sub, 9, actorConLegajos);
      expect(detalle.inscripciones[0]?.usuario.telefonoContacto).toBe('3515551234');
      expect(detalle.inscripciones[0]?.usuario.datosFijosJson).toEqual({ grupo_sanguineo: 'O+' });
      expect(detalle.inscripciones[0]?.usuario.snapshotLegajo).toEqual({
        regimen_dietario_tipos: ['VEGETARIANA'],
      });
    });

    it('consulta entregaFormulario.findMany solo con campos válidos en Prisma DMMF y ordena por id asc', async () => {
      const { Prisma } = await import('@prisma/client');
      const modelos = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));

      const revisarCampos = (modelo: string, obj: Record<string, unknown>, ruta: string) => {
        const def = modelos.get(modelo);
        expect(def, `modelo ${modelo}`).toBeTruthy();
        for (const [campo, valor] of Object.entries(obj)) {
          const f = def!.fields.find((x) => x.name === campo);
          expect(f, `${ruta}.${campo} no existe en ${modelo}`).toBeTruthy();
          const subSelect = (valor as { select?: Record<string, unknown> } | null)?.select;
          if (subSelect) {
            revisarCampos(f!.type, subSelect, `${ruta}.${campo}`);
          }
        }
      };

      const prisma = crearMockPrisma();
      const service = new CampamentosService(prisma);
      const actorConLegajos: AuthUser = {
        ...actorGlobal,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Jefatura',
            rol: 'Jefe de Grupo',
            alcance: 'GLOBAL',
            permisos: ['padron.ver', 'legajos.ver', 'campamentos.ver'],
          },
        ],
      };

      prisma.campamento.findUnique.mockResolvedValueOnce({
        ...campamentoPublicado(),
        rubro: null,
        creadoPor: null,
        unidad: { id: 2, nombre: 'Manada' },
        unidades: [{ unidadId: 2, unidad: { id: 2, nombre: 'Manada' } }],
        inscripciones: [
          {
            id: 100,
            usuarioId: 10,
            estado: 'CONFIRMADO',
            observaciones: null,
            confirmadoAt: null,
            cargo: null,
            usuario: {
              id: 10,
              nombre: 'Ana',
              apellido: 'Scout',
              dni: '40123456',
              telefonoContacto: '3515551234',
              datosFijosJson: {},
              tipoMiembro: 'PROTAGONISTA',
              asignaciones: [{ unidad: { id: 2, nombre: 'Manada' } }],
            },
          },
        ],
      });
      prisma.entregaFormulario.findMany.mockResolvedValueOnce([]);

      await service.obtenerDetalle({ tipo: 'GLOBAL' }, actorConLegajos.sub, 9, actorConLegajos);

      expect(prisma.entregaFormulario.findMany).toHaveBeenCalledTimes(1);
      const args = prisma.entregaFormulario.findMany.mock.calls[0][0] as {
        where?: Record<string, unknown>;
        orderBy?: Record<string, unknown> | Array<Record<string, unknown>>;
        select?: Record<string, unknown>;
      };

      expect(args.orderBy).toEqual({ id: 'asc' });

      if (args.where) {
        revisarCampos('EntregaFormulario', args.where, 'EntregaFormulario.where');
      }
      if (args.orderBy) {
        const orderByItems = Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy];
        for (const item of orderByItems) {
          revisarCampos('EntregaFormulario', item, 'EntregaFormulario.orderBy');
        }
      }
      if (args.select) {
        revisarCampos('EntregaFormulario', args.select, 'EntregaFormulario.select');
      }
    });
  });

  describe('Bloque 1.2: respuesta de campamento por adulto responsable vinculado', () => {
    it('permite a un ADULTO_RESPONSABLE del mismo GrupoFamiliar confirmar por su hijo protagonista', async () => {
      const prisma = crearMockPrisma();
      prisma.usuario.findUnique
        .mockResolvedValueOnce({
          id: 100,
          activo: true,
          tipoMiembro: 'EDUCADOR',
          vinculoFamiliar: 'ADULTO_RESPONSABLE',
          grupoFamiliarId: 5,
        })
        .mockResolvedValueOnce({
          id: 10,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          vinculoFamiliar: 'PROTAGONISTA',
          grupoFamiliarId: 5,
        })
        .mockResolvedValueOnce({
          id: 10,
          tipoMiembro: 'PROTAGONISTA',
          vinculoFamiliar: 'PROTAGONISTA',
          grupoFamiliar: null,
        });
      prisma.campamentoInscripcion.findUnique.mockResolvedValueOnce({
        id: 55,
        campamentoId: 9,
        usuarioId: 10,
        estado: 'PENDIENTE',
        cargoId: null,
        cargo: null,
        campamento: {
          id: 9,
          titulo: 'Campamento Verano',
          estado: 'PUBLICADO',
          cicloAnio: 2026,
          costoBase: 0,
          fechaInicio: new Date('2027-01-20T00:00:00.000Z'),
          fechaFin: new Date('2027-01-25T00:00:00.000Z'),
          fechaLimiteConfirmacion: new Date('2027-01-10T00:00:00.000Z'),
          permiteDescuentoHermanos: true,
          porcentajeDescuentoHermanos: null,
          conceptoCuotaId: null,
        },
      });
      prisma.entregaFormulario.findFirst.mockResolvedValueOnce({ id: 1 });
      prisma.campamentoInscripcion.update.mockResolvedValueOnce({
        id: 55,
        estado: 'CONFIRMADO',
        confirmadoAt: new Date(),
      });

      const service = new CampamentosService(prisma);
      const res = await service.responder(100, 9, { accion: 'CONFIRMAR', usuarioId: 10 });

      expect(res.estado).toBe('CONFIRMADO');
      expect(prisma.campamentoInscripcion.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 55 },
          data: expect.objectContaining({
            estado: 'CONFIRMADO',
            confirmadoPorUsuarioId: 100,
          }),
        }),
      );
    });

    it('rechaza con ForbiddenException si no es adulto responsable o es de otra familia', async () => {
      const prisma = crearMockPrisma();
      prisma.usuario.findUnique
        .mockResolvedValueOnce({
          id: 10,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          vinculoFamiliar: 'PROTAGONISTA',
          grupoFamiliarId: 5,
        })
        .mockResolvedValueOnce({
          id: 11,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          vinculoFamiliar: 'PROTAGONISTA',
          grupoFamiliarId: 5,
        });

      const service = new CampamentosService(prisma);
      await expect(service.responder(10, 9, { accion: 'CONFIRMAR', usuarioId: 11 })).rejects.toThrow(
        ForbiddenException,
      );

      prisma.usuario.findUnique
        .mockResolvedValueOnce({
          id: 100,
          activo: true,
          tipoMiembro: 'EDUCADOR',
          vinculoFamiliar: 'ADULTO_RESPONSABLE',
          grupoFamiliarId: 5,
        })
        .mockResolvedValueOnce({
          id: 22,
          activo: true,
          tipoMiembro: 'PROTAGONISTA',
          vinculoFamiliar: 'PROTAGONISTA',
          grupoFamiliarId: 99,
        });

      await expect(service.responder(100, 9, { accion: 'CONFIRMAR', usuarioId: 22 })).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('check-in de salida, retiro y balance (Bloques 3.1-3.3)', () => {
    it('registrarCheckinSalida rechaza no confirmados y registra/quita para confirmados', async () => {
      const prisma = crearMockPrisma();
      const actor = { sub: 1, dni: '1', requiereCambioClave: false, asignaciones: [] } as any;
      const alcance = { tipo: 'GLOBAL' as const };
      const service = new CampamentosService(prisma);

      prisma.campamento.findUnique.mockResolvedValue({
        id: 5,
        unidadId: 2,
        creadoPorUsuarioId: 1,
        destinatarioTipo: 'PROTAGONISTAS',
        unidades: [{ unidadId: 2 }],
      });
      prisma.campamentoInscripcion.findFirst = vi
        .fn()
        .mockResolvedValueOnce({ id: 50, estado: 'PENDIENTE' })
        .mockResolvedValueOnce({ id: 50, estado: 'CONFIRMADO' });

      await expect(
        service.registrarCheckinSalida(alcance, actor, 5, 10, { presente: true }),
      ).rejects.toThrow(BadRequestException);

      prisma.campamentoInscripcion.update.mockResolvedValueOnce({
        id: 50,
        usuarioId: 10,
        checkinSalidaAt: new Date('2026-12-25T10:00:00.000Z'),
        checkinSalidaPor: { id: 1, nombre: 'Admin', apellido: 'Test' },
      });

      const res = await service.registrarCheckinSalida(alcance, actor, 5, 10, { presente: true });
      expect(res.checkinSalidaAt).toBeTruthy();
      expect(prisma.campamentoInscripcion.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 50 },
          data: expect.objectContaining({ checkinSalidaPorId: 1 }),
        }),
      );
    });

    it('registrarRetiro guarda responsable y flag verificadoAutorizado y permite revertir', async () => {
      const prisma = crearMockPrisma();
      const actor = { sub: 1, dni: '1', requiereCambioClave: false, asignaciones: [] } as any;
      const alcance = { tipo: 'GLOBAL' as const };
      const service = new CampamentosService(prisma);

      prisma.campamento.findUnique.mockResolvedValue({
        id: 5,
        unidadId: 2,
        creadoPorUsuarioId: 1,
        destinatarioTipo: 'PROTAGONISTAS',
        unidades: [{ unidadId: 2 }],
      });
      prisma.campamentoInscripcion.findFirst = vi.fn().mockResolvedValue({ id: 50, estado: 'CONFIRMADO' });
      prisma.campamentoInscripcion.update.mockResolvedValueOnce({
        id: 50,
        usuarioId: 10,
        retiroAt: new Date('2026-12-27T18:00:00.000Z'),
        retiroResponsableNombre: 'María Gómez',
        retiroResponsableDni: '28111222',
        retiroResponsableVinculo: 'Madre',
        retiroVerificadoAutorizado: true,
        retiroPor: { id: 1, nombre: 'Admin', apellido: 'Test' },
      });

      const res = await service.registrarRetiro(alcance, actor, 5, 10, {
        retirado: true,
        responsableNombre: 'María Gómez',
        responsableDni: '28111222',
        responsableVinculo: 'Madre',
        verificadoAutorizado: true,
      });
      expect(res.retiroVerificadoAutorizado).toBe(true);
      expect(prisma.campamentoInscripcion.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            retiroResponsableNombre: 'María Gómez',
            retiroVerificadoAutorizado: true,
          }),
        }),
      );

      prisma.campamentoInscripcion.update.mockResolvedValueOnce({
        id: 50,
        usuarioId: 10,
        retiroAt: null,
        retiroResponsableNombre: null,
        retiroResponsableDni: null,
        retiroResponsableVinculo: null,
        retiroVerificadoAutorizado: false,
        retiroPor: null,
      });
      await service.registrarRetiro(alcance, actor, 5, 10, { retirado: false });
      expect(prisma.campamentoInscripcion.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            retiroAt: null,
            retiroResponsableNombre: null,
            retiroVerificadoAutorizado: false,
          }),
        }),
      );
    });

    it('obtenerDetalle calcula balance con gastos si actor tiene caja.ver y los oculta si no', async () => {
      const prisma = crearMockPrisma();
      prisma.gasto = {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 7,
            fecha: new Date('2026-12-20T00:00:00.000Z'),
            monto: 25000,
            descripcion: 'Micro',
            comprobanteNro: '0001',
            rubro: { id: 1, nombre: 'Transporte' },
            cuenta: { id: 1, nombre: 'Caja Grupo', tipo: 'CAJA_EFECTIVO' },
            registradoPor: { id: 1, nombre: 'Admin', apellido: 'Test' },
          },
        ]),
      };
      const campFixture = {
        id: 5,
        titulo: 'Verano',
        descripcion: null,
        lugar: 'Sierra',
        fechaInicio: new Date('2027-01-10T00:00:00.000Z'),
        fechaFin: new Date('2027-01-15T00:00:00.000Z'),
        fechaLimiteConfirmacion: null,
        estado: 'PUBLICADO',
        destinatarioTipo: 'PROTAGONISTAS',
        unidadId: 2,
        unidad: { id: 2, nombre: 'Scout' },
        unidades: [{ unidad: { id: 2, nombre: 'Scout' } }],
        cicloAnio: 2027,
        costoBase: 40000,
        permiteDescuentoHermanos: false,
        porcentajeDescuentoHermanos: null,
        rubroId: null,
        rubro: null,
        creadoPor: { id: 1, nombre: 'Admin', apellido: 'Test' },
        creadoPorUsuarioId: 1,
        inscripciones: [
          {
            id: 1,
            usuarioId: 10,
            estado: 'CONFIRMADO',
            observaciones: null,
            confirmadoAt: new Date(),
            checkinSalidaAt: null,
            checkinSalidaPor: null,
            retiroAt: null,
            retiroPor: null,
            retiroResponsableNombre: null,
            retiroResponsableDni: null,
            retiroResponsableVinculo: null,
            retiroVerificadoAutorizado: false,
            usuario: {
              id: 10,
              nombre: 'Ana',
              apellido: 'Pérez',
              dni: '50111222',
              telefonoContacto: null,
              datosFijosJson: {},
              tipoMiembro: 'PROTAGONISTA',
              asignaciones: [{ unidad: { id: 2, nombre: 'Scout' } }],
            },
            cargo: {
              id: 1,
              montoOriginal: 40000,
              montoDescuento: 0,
              montoFinal: 40000,
              montoPagado: 40000,
              estado: 'PAGADO',
            },
          },
        ],
      };
      prisma.campamento.findUnique.mockResolvedValue(campFixture);
      prisma.entregaFormulario.findMany.mockResolvedValue([]);

      const service = new CampamentosService(prisma);
      const actorSinCaja = {
        sub: 2,
        dni: '2',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 2,
            unidadNombre: 'Scout',
            rol: 'Edu',
            tipoMiembro: 'EDUCADOR',
            alcance: 'GLOBAL',
            permisos: ['campamentos.ver'],
          },
        ],
      } as any;
      const sinCaja = await service.obtenerDetalle({ tipo: 'GLOBAL' }, 2, 5, actorSinCaja);
      expect(sinCaja.balance.puedeVerGastos).toBe(false);
      expect(sinCaja.balance.totalGastos).toBeNull();
      expect(sinCaja.balance.gastos).toEqual([]);

      const actorConCaja = {
        ...actorSinCaja,
        asignaciones: [
          {
            ...actorSinCaja.asignaciones[0],
            permisos: ['campamentos.ver', 'caja.ver'],
          },
        ],
      } as any;
      const conCaja = await service.obtenerDetalle({ tipo: 'GLOBAL' }, 2, 5, actorConCaja);
      expect(conCaja.balance.puedeVerGastos).toBe(true);
      expect(conCaja.balance.totalGastos).toBe(25000);
      expect(conCaja.balance.resultadoNeto).toBe(15000);
      expect(conCaja.balance.gastos).toHaveLength(1);
    });
  });
});
