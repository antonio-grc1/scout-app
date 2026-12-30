import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AlcanceRol, Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  CrearConceptoSchema,
  CrearItemEventoSchema,
  CrearTransferenciaSchema,
  EditarPagoSchema,
  RegistrarPagoSchema,
} from './tesoreria.dto.js';
import { TesoreriaService } from './tesoreria.service.js';
import {
  calcularMontosCargo,
  contarProtagonistasActivosEnFamilia,
  prepararGrupoFamiliarCalculo,
} from './tesoreria-shared.js';

describe('TesoreriaService - Flujo Completo Reversible y Modificable', () => {
  const alcanceGlobal: AlcanceAcceso = {
    tipo: 'GLOBAL',
  };

  const alcancePropio: AlcanceAcceso = {
    tipo: 'PROPIO',
    usuarioId: 2,
  };

  it('eliminarConcepto: rechaza acceso si alcance es PROPIO', async () => {
    const mockPrisma = {} as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(service.eliminarConcepto(alcancePropio, 1)).rejects.toThrow(ForbiddenException);
  });

  it('confirma que un usuario con alcance PROPIO no pueda acceder al listado general de planes ni a la facturación total del grupo', async () => {
    const mockPrisma = {} as any;
    const service = new TesoreriaService(mockPrisma);

    // Listar planes incluye resumenRecaudacion con la facturación y recaudación global del grupo
    await expect(service.listarPlanesCuotaMensual(alcancePropio)).rejects.toThrow(ForbiddenException);
    await expect(service.listarConceptos(alcancePropio)).rejects.toThrow(ForbiddenException);
  });

  it('listarPlanesCuotaMensual: rechaza acceso si alcance es PROPIO', async () => {
    const mockPrisma = {} as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(service.listarPlanesCuotaMensual(alcancePropio)).rejects.toThrow(ForbiddenException);
  });

  it('listarConceptos: rechaza acceso si alcance es PROPIO', async () => {
    const mockPrisma = {} as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(service.listarConceptos(alcancePropio)).rejects.toThrow(ForbiddenException);
  });

  it('eliminarConcepto: lanza NotFoundException si el concepto no existe', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(service.eliminarConcepto(alcanceGlobal, 999)).rejects.toThrow(NotFoundException);
  });

  it('eliminarConcepto: rechaza eliminar desde Tesorería un concepto de campamento', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 7,
          unidadId: null,
          destinatarioTipo: 'POR_CONFIRMACION',
          _count: { cargos: 3 },
        }),
        delete: vi.fn(),
      },
      cargoMiembro: { deleteMany: vi.fn() },
    } as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(service.eliminarConcepto(alcanceGlobal, 7)).rejects.toThrow(ConflictException);
    expect(mockPrisma.conceptoCuota.delete).not.toHaveBeenCalled();
    expect(mockPrisma.cargoMiembro.deleteMany).not.toHaveBeenCalled();
  });

  it('editarConcepto: rechaza editar desde Tesorería un concepto de campamento', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 7,
          unidadId: null,
          destinatarioTipo: 'POR_CONFIRMACION',
        }),
        update: vi.fn(),
      },
      $transaction: vi.fn(),
    } as any;
    const service = new TesoreriaService(mockPrisma);

    await expect(
      service.editarConcepto(alcanceGlobal, 7, { destinatarioTipo: 'PROTAGONISTAS' } as any),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.conceptoCuota.update).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('eliminarConcepto: elimina directamente si no tiene cargos asociados', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          nombre: 'Cuota Enero',
          unidadId: null,
          _count: { cargos: 0 },
        }),
        delete: vi.fn().mockResolvedValue({ id: 5 }),
      },
    } as any;
    const service = new TesoreriaService(mockPrisma);

    const res = await service.eliminarConcepto(alcanceGlobal, 5);
    expect(res).toEqual({ id: 5 });
    expect(mockPrisma.conceptoCuota.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('eliminarConcepto: si existen pagos registrados para los cargos, acredita el monto pagado a Saldo a Favor y elimina concepto', async () => {
    const txMock = {
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          { id: 50, usuarioId: 10, montoPagado: '4500.00' },
          { id: 51, usuarioId: 11, montoPagado: '0.00' },
        ]),
        deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      pagoImputacion: {
        findMany: vi.fn().mockResolvedValue([
          { id: 90, cargoId: 50, montoImputado: '4500.00', pago: { id: 1, referenciaComprobante: 'EF-123' } },
        ]),
        delete: vi.fn().mockResolvedValue({ id: 90 }),
      },
      usuario: {
        update: vi.fn().mockResolvedValue({ id: 10 }),
      },
      conceptoCuota: {
        delete: vi.fn().mockResolvedValue({ id: 5 }),
      },
    };
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          nombre: 'Campamento',
          unidadId: null,
          _count: { cargos: 2 },
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(txMock)),
    } as any;
    const service = new TesoreriaService(mockPrisma);

    const res = await service.eliminarConcepto(alcanceGlobal, 5);
    expect(res).toEqual({ id: 5 });
    expect(txMock.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 10 },
        data: expect.objectContaining({
          saldoAFavor: { increment: expect.any(Object) },
        }),
      }),
    );
    expect(txMock.cargoMiembro.deleteMany).toHaveBeenCalledWith({ where: { conceptoId: 5 } });
    expect(txMock.conceptoCuota.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('eliminarConcepto: elimina cargos y concepto en transacción si no hay pagos', async () => {
    const txMock = {
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          { id: 50, usuarioId: 10, montoPagado: '0.00' },
        ]),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      conceptoCuota: {
        delete: vi.fn().mockResolvedValue({ id: 5 }),
      },
    };
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          nombre: 'Campamento',
          unidadId: null,
          _count: { cargos: 1 },
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(txMock)),
    } as any;
    const service = new TesoreriaService(mockPrisma);

    const res = await service.eliminarConcepto(alcanceGlobal, 5);
    expect(res).toEqual({ id: 5 });
    expect(txMock.cargoMiembro.deleteMany).toHaveBeenCalledWith({ where: { conceptoId: 5 } });
    expect(txMock.conceptoCuota.delete).toHaveBeenCalledWith({ where: { id: 5 } });
  });

  it('editarConcepto: acepta conservar un rubro desactivado, pero no elegir uno', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Cuota', unidadId: null, rubroId: 9 }),
        update: vi.fn().mockResolvedValue({ id: 1, nombre: 'Cuota nueva', montoBase: '100.00' }),
      },
      rubroContable: {
        findUnique: vi.fn().mockResolvedValue({ id: 8, activo: false, tipo: 'INGRESO', unidadId: null }),
      },
    } as any;
    const service = new TesoreriaService(mockPrisma);

    await service.editarConcepto(alcanceGlobal, 1, { nombre: 'Cuota nueva', rubroId: 9 } as any);
    expect(mockPrisma.conceptoCuota.update).toHaveBeenCalledTimes(1);
    await expect(service.editarConcepto(alcanceGlobal, 1, { rubroId: 8 } as any)).rejects.toThrow(/inactivo/);
  });

  it('editarConcepto: actualiza datos correctamente y sincroniza cargos', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          nombre: 'Cuota Original',
          unidadId: null,
        }),
        update: vi.fn().mockResolvedValue({
          id: 1,
          nombre: 'Cuota Modificada',
          montoBase: '20000.00',
        }),
      },
    } as any;
    const service = new TesoreriaService(mockPrisma);

    const res = await service.editarConcepto(alcanceGlobal, 1, {
      nombre: 'Cuota Modificada',
      montoBase: 20000,
    });

    expect(res).toEqual({
      id: 1,
      nombre: 'Cuota Modificada',
      montoBase: '20000.00',
      excepcionesJson: [],
      unidades: [],
      unidadesIds: [],
    });
    expect(mockPrisma.conceptoCuota.update).toHaveBeenCalled();
  });

  it('generarCargos: no aplica descuento si el concepto tiene permiteDescuentoHermanos = false', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 1,
          nombre: 'Campamento 2026',
          montoBase: '10000.00',
          unidadId: null,
          permiteDescuentoHermanos: false,
          esParaEducadores: false,
        }),
      },
      usuario: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 10,
            cargos: [],
            grupoFamiliar: { porcentajeDescuentoHermanos: '20.00' },
          },
        ]),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => {
        const tx = {
          cargoMiembro: {
            create: vi.fn().mockImplementation(({ data }) => Promise.resolve(data)),
          },
        };
        return cb(tx);
      }),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.generarCargos(alcanceGlobal, {
      conceptoId: 1,
      aplicarDescuentoFamiliar: true,
    });

    expect(res.totalGenerados).toBe(1);
    expect(Number(res.cargos[0].montoDescuento)).toBe(0);
    expect(Number(res.cargos[0].montoFinal)).toBe(10000);
  });

  it('generarCargos: rechaza los cobros de campamento (se generan al confirmar asistencia)', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({ id: 3, montoBase: '9000.00', unidadId: null, destinatarioTipo: 'POR_CONFIRMACION' }),
      },
      usuario: { findMany: vi.fn() },
      $transaction: vi.fn(),
    } as any;

    await expect(
      new TesoreriaService(mockPrisma).generarCargos(alcanceGlobal, { conceptoId: 3, aplicarDescuentoFamiliar: false }),
    ).rejects.toThrow(ConflictException);
    expect(mockPrisma.usuario.findMany).not.toHaveBeenCalled();
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('generarCargos: con elegidos y excluidos genera solo para los elegidos que no están excluidos', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({ id: 4, montoBase: '1000.00', unidadId: null, excepciones: [{ usuarioId: 12 }] }),
      },
      usuario: { findMany: vi.fn().mockResolvedValue([]) },
      $transaction: vi.fn(),
    } as any;

    await new TesoreriaService(mockPrisma).generarCargos(alcanceGlobal, {
      conceptoId: 4,
      usuarioIds: [10, 11, 12],
      aplicarDescuentoFamiliar: false,
    });

    expect(mockPrisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { in: [10, 11, 12], notIn: [12] } }),
      }),
    );
  });

  it('generarCargos: bloquea el concepto y no duplica cargos creados por otra generación simultánea', async () => {
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      cargoMiembro: {
        // El miembro 20 recibió su cargo en otra generación que terminó mientras esta esperaba.
        findMany: vi.fn().mockResolvedValue([{ usuarioId: 20 }]),
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve(data)),
      },
    };
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({ id: 5, montoBase: '1000.00', unidadId: null, excepciones: [] }),
      },
      usuario: {
        findMany: vi.fn().mockResolvedValue([
          { id: 20, cargos: [], grupoFamiliar: null },
          { id: 21, cargos: [], grupoFamiliar: null },
        ]),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    const res = await new TesoreriaService(mockPrisma).generarCargos(alcanceGlobal, {
      conceptoId: 5,
      aplicarDescuentoFamiliar: false,
    });

    expect(res.totalGenerados).toBe(1);
    expect(tx.cargoMiembro.create).toHaveBeenCalledTimes(1);
    expect(tx.cargoMiembro.create.mock.calls[0][0].data.usuarioId).toBe(21);
    const sql = (tx.$queryRaw.mock.calls[0][0] as Prisma.Sql).sql;
    expect(sql).toContain('FROM conceptos_cuota');
    expect(sql).toContain('FOR UPDATE');
  });

  it('generarCargos: aplica porcentaje específico del concepto si está definido', async () => {
    const mockPrisma = {
      conceptoCuota: {
        findUnique: vi.fn().mockResolvedValue({
          id: 2,
          nombre: 'Inscripción Anual',
          montoBase: '10000.00',
          unidadId: null,
          permiteDescuentoHermanos: true,
          porcentajeDescuentoHermanos: '15.00',
          esParaEducadores: false,
        }),
      },
      usuario: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 11,
            cargos: [],
            grupoFamiliar: { porcentajeDescuentoHermanos: '50.00' },
          },
        ]),
      },
      $transaction: vi.fn().mockImplementation(async (cb) => {
        const tx = {
          cargoMiembro: {
            create: vi.fn().mockImplementation(({ data }) => Promise.resolve(data)),
          },
        };
        return cb(tx);
      }),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.generarCargos(alcanceGlobal, {
      conceptoId: 2,
      aplicarDescuentoFamiliar: true,
    });

    expect(res.totalGenerados).toBe(1);
    expect(Number(res.cargos[0].montoDescuento)).toBe(1500);
    expect(Number(res.cargos[0].montoFinal)).toBe(8500);
  });

  it('registrarPago: acredita el excedente pagado en el saldo a favor del miembro', async () => {
    const actor = { sub: 1 } as any;
    const tx = {
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({
          id: 101,
          montoFinal: '5000.00',
          montoPagado: '0.00',
          estado: 'PENDIENTE',
          usuario: { id: 7, asignaciones: [] },
        }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PAGADO' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00' }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      pago: {
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data })),
      },
    };

    const mockPrisma = {
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.registrarPago(actor, alcanceGlobal, {
      usuarioId: 7,
      montoTotal: 6000,
      metodoPago: 'EFECTIVO',
      imputaciones: [{ cargoId: 101, monto: 5000 }],
    });

    expect(res.excedenteAcreditado).toBe(1000);
    expect(tx.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({
          saldoAFavor: { increment: expect.any(Object) },
        }),
      }),
    );
  });

  it('registrarPago: permite pago combinado usando Saldo a Favor disponible + Efectivo', async () => {
    const actor = { sub: 1 } as any;
    const tx = {
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({
          id: 101,
          montoFinal: '5000.00',
          montoPagado: '0.00',
          estado: 'PENDIENTE',
          usuario: { id: 7, asignaciones: [] },
        }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PAGADO' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '2000.00' }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      pago: {
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data })),
      },
    };

    const mockPrisma = {
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.registrarPago(actor, alcanceGlobal, {
      usuarioId: 7,
      usarSaldoAFavor: true,
      montoTotal: 3000, // 2000 de saldo + 3000 en efectivo = 5000
      metodoPago: 'EFECTIVO',
      imputaciones: [{ cargoId: 101, monto: 5000 }],
    });

    expect(res.saldoAFavorAplicado).toBe(2000);
    expect(res.excedenteAcreditado).toBe(0);
    expect(tx.pago.create).toHaveBeenCalledTimes(2);
  });

  it('revertirPago: restaura la deuda en los cargos y descuenta el excedente generado', async () => {
    const tx = {
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({
          id: 101,
          montoFinal: '5000.00',
          montoPagado: '5000.00',
          estado: 'PAGADO',
        }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '1000.00' }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      pago: {
        delete: vi.fn().mockResolvedValue({ id: 15 }),
      },
    };

    const mockPrisma = {
      pago: {
        findUnique: vi.fn().mockResolvedValue({
          id: 15,
          montoTotal: '6000.00',
          referenciaComprobante: 'EF-99',
          usuario: { id: 7, saldoAFavor: '1000.00', asignaciones: [] },
          imputaciones: [
            {
              id: 201,
              cargoId: 101,
              montoImputado: '5000.00',
              cargo: { usuario: { id: 7, saldoAFavor: '1000.00', asignaciones: [] } },
            },
          ],
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.revertirPago(alcanceGlobal, 15);

    expect(res.mensaje).toContain('Pago revertido');
    expect(tx.cargoMiembro.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 101 },
        data: expect.objectContaining({ estado: 'PENDIENTE' }),
      }),
    );
    expect(tx.pago.delete).toHaveBeenCalledWith({ where: { id: 15 } });
  });

  it('revertirPago: un pago real no acredita saldo a favor aunque su referencia diga APLICACION_SALDO_A_FAVOR', async () => {
    const tx = {
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({ id: 101, montoFinal: '5000.00', montoPagado: '5000.00', estado: 'PAGADO' }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00' }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      pago: { delete: vi.fn().mockResolvedValue({ id: 16 }) },
    };
    const mockPrisma = {
      pago: {
        findUnique: vi.fn().mockResolvedValue({
          id: 16,
          montoTotal: '5000.00',
          referenciaComprobante: 'APLICACION_SALDO_A_FAVOR',
          esAplicacionSaldoAFavor: false,
          usuario: { id: 7, saldoAFavor: '0.00', asignaciones: [] },
          imputaciones: [
            { id: 202, cargoId: 101, montoImputado: '5000.00', cargo: { usuario: { id: 7, asignaciones: [] } } },
          ],
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    await new TesoreriaService(mockPrisma).revertirPago(alcanceGlobal, 16);

    const incrementos = tx.usuario.update.mock.calls.filter((c: any[]) => c[0]?.data?.saldoAFavor?.increment);
    expect(incrementos).toHaveLength(0);
  });

  it('revertirPago: el comprobante de transferencia que originó el pago vuelve a pendiente', async () => {
    const tx = {
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({ id: 101, montoFinal: '5000.00', montoPagado: '5000.00', estado: 'PAGADO' }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00' }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      comprobanteTransferencia: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
      pago: { delete: vi.fn().mockResolvedValue({ id: 17 }) },
    };
    const mockPrisma = {
      pago: {
        findUnique: vi.fn().mockResolvedValue({
          id: 17,
          montoTotal: '5000.00',
          esAplicacionSaldoAFavor: false,
          usuario: { id: 7, saldoAFavor: '0.00', asignaciones: [] },
          imputaciones: [
            { id: 203, cargoId: 101, montoImputado: '5000.00', cargo: { usuario: { id: 7, asignaciones: [] } } },
          ],
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    await new TesoreriaService(mockPrisma).revertirPago(alcanceGlobal, 17);

    expect(tx.comprobanteTransferencia.updateMany).toHaveBeenCalledWith({
      where: { pagoId: 17 },
      data: { estado: 'PENDIENTE', pagoId: null, revisadoPorId: null, revisadoAt: null },
    });
    // Se reabre antes de borrar el pago, dentro de la misma transacción.
    expect(tx.comprobanteTransferencia.updateMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.pago.delete.mock.invocationCallOrder[0],
    );
  });

  describe('editarPago', () => {
    const pagoBase = {
      id: 20,
      metodoPago: 'EFECTIVO',
      esAplicacionSaldoAFavor: false,
      usuario: { id: 7, asignaciones: [] },
      imputaciones: [],
    };
    const crearPrisma = (pago: any, movimientoIncompatible: unknown = null) =>
      ({
        pago: { findUnique: vi.fn().mockResolvedValue(pago) },
        movimientoFinanciero: { findFirst: vi.fn().mockResolvedValue(movimientoIncompatible) },
        $transaction: vi.fn().mockImplementation((cb) =>
          cb({
            pago: { update: vi.fn().mockResolvedValue({ ...pago }) },
            movimientoFinanciero: { updateMany: vi.fn() },
          }),
        ),
      }) as any;

    it('no deja cambiar medio de pago ni referencia de una aplicación de saldo a favor', async () => {
      const prisma = crearPrisma({ ...pagoBase, metodoPago: 'OTRO', esAplicacionSaldoAFavor: true });
      const service = new TesoreriaService(prisma);
      await expect(service.editarPago(alcanceGlobal, 20, { referenciaComprobante: 'EF-1' })).rejects.toThrow(
        /aplicación de saldo a favor/,
      );
      await expect(service.editarPago(alcanceGlobal, 20, { metodoPago: 'EFECTIVO' as any })).rejects.toThrow(
        /aplicación de saldo a favor/,
      );
      await expect(service.editarPago(alcanceGlobal, 20, { observaciones: 'ok' })).resolves.toBeDefined();
    });

    it('no deja pasar a transferencia un cobro que ingresó a la caja de efectivo', async () => {
      const prisma = crearPrisma(pagoBase, { id: 99 });
      await expect(
        new TesoreriaService(prisma).editarPago(alcanceGlobal, 20, { metodoPago: 'TRANSFERENCIA' as any }),
      ).rejects.toThrow(/caja de efectivo/);
      expect(prisma.movimientoFinanciero.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { pagoId: 20, cuenta: { tipo: { not: 'BANCO' } } } }),
      );
    });

    it('el texto reservado APLICACION_SALDO_A_FAVOR no se acepta como referencia', () => {
      expect(EditarPagoSchema.safeParse({ referenciaComprobante: 'aplicacion_saldo_a_favor' }).success).toBe(false);
      expect(
        RegistrarPagoSchema.safeParse({
          montoTotal: 100,
          metodoPago: 'EFECTIVO',
          referenciaComprobante: 'APLICACION_SALDO_A_FAVOR',
          usuarioId: 1,
        }).success,
      ).toBe(false);
      expect(EditarPagoSchema.safeParse({ referenciaComprobante: 'EF-0001' }).success).toBe(true);
    });
  });

  it('aplicarSaldoAFavor: descuenta saldo disponible e imputa a las deudas', async () => {
    const actor = { sub: 1 } as any;
    const tx = {
      usuario: {
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({
          id: 102,
          usuarioId: 7,
          montoFinal: '3000.00',
          montoPagado: '0.00',
          estado: 'PENDIENTE',
        }),
        update: vi.fn().mockResolvedValue({ id: 102, estado: 'PAGADO' }),
      },
      pago: {
        create: vi.fn().mockResolvedValue({ id: 99 }),
      },
    };

    const mockPrisma = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 7,
          saldoAFavor: '4000.00',
          asignaciones: [],
        }),
      },
      $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
    } as any;

    const service = new TesoreriaService(mockPrisma);
    const res = await service.aplicarSaldoAFavor(actor, alcanceGlobal, {
      usuarioId: 7,
      imputaciones: [{ cargoId: 102, monto: 3000 }],
    });

    expect(res.pagoId).toBe(99);
    expect(tx.usuario.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({
          saldoAFavor: { decrement: expect.any(Object) },
        }),
      }),
    );
  });
});

describe('TesoreriaService - Motor Financiero: Cuentas, Libro Diario y Transferencias (Fase 1)', () => {
  const actor = { sub: 10 } as any;

  const alcanceGlobal: AlcanceAcceso = {
    tipo: 'GLOBAL',
  };

  const alcancePropio: AlcanceAcceso = {
    tipo: 'PROPIO',
    usuarioId: 2,
  };

  describe('Cuentas Financieras', () => {
    it('listarCuentasFinancieras: rechaza si el alcance es PROPIO', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(service.listarCuentasFinancieras(alcancePropio)).rejects.toThrow(ForbiddenException);
    });

    it('listarCuentasFinancieras: calcula correctamente saldo actual, total ingresos y egresos', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Caja Chica Central', tipo: 'CAJA_EFECTIVO', activa: true, createdAt: new Date(), updatedAt: new Date() },
            { id: 2, nombre: 'Banco Principal', tipo: 'BANCO', activa: true, createdAt: new Date(), updatedAt: new Date() },
          ]),
        },
        movimientoFinanciero: {
          groupBy: vi.fn().mockResolvedValue([
            { cuentaId: 1, _sum: { montoIngreso: 15000, montoEgreso: 5000 }, _count: { id: 4 } },
            { cuentaId: 2, _sum: { montoIngreso: 80000, montoEgreso: 10000 }, _count: { id: 6 } },
          ]),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.listarCuentasFinancieras(alcanceGlobal);

      expect(res).toHaveLength(2);
      expect(res[0]).toMatchObject({
        id: 1,
        nombre: 'Caja Chica Central',
        mostrarEnMisCuotas: true,
        saldoActual: 10000,
        totalIngresos: 15000,
        totalEgresos: 5000,
        cantidadMovimientos: 4,
      });
      expect(res[1]).toMatchObject({
        id: 2,
        nombre: 'Banco Principal',
        mostrarEnMisCuotas: true,
        saldoActual: 70000,
        totalIngresos: 80000,
        totalEgresos: 10000,
        cantidadMovimientos: 6,
      });
    });

    it('listarCuentasFinancieras: expone mostrarEnMisCuotas en false cuando está oculta', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 2,
              nombre: 'Banco Eventos',
              tipo: 'BANCO',
              activa: true,
              mostrarEnMisCuotas: false,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ]),
        },
        movimientoFinanciero: {
          groupBy: vi.fn().mockResolvedValue([]),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.listarCuentasFinancieras(alcanceGlobal);

      expect(res[0]).toMatchObject({
        id: 2,
        nombre: 'Banco Eventos',
        mostrarEnMisCuotas: false,
      });
    });

    it('crearCuentaFinanciera: gestiona mostrarEnMisCuotas según tipo y valor indicado', async () => {
      const create = vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 3, ...data }));
      const mockPrisma = {
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue(null),
          create,
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);

      const bancoPorDefecto = await service.crearCuentaFinanciera(actor, alcanceGlobal, {
        nombre: 'Banco Grupo',
        tipo: 'BANCO',
      });
      expect(bancoPorDefecto.mostrarEnMisCuotas).toBe(true);

      const bancoOculto = await service.crearCuentaFinanciera(actor, alcanceGlobal, {
        nombre: 'Banco Reservado',
        tipo: 'BANCO',
        mostrarEnMisCuotas: false,
      });
      expect(bancoOculto.mostrarEnMisCuotas).toBe(false);

      const cajaEfectivo = await service.crearCuentaFinanciera(actor, alcanceGlobal, {
        nombre: 'Caja Chica',
        tipo: 'CAJA_EFECTIVO',
        mostrarEnMisCuotas: true,
      });
      expect(cajaEfectivo.mostrarEnMisCuotas).toBe(false);
    });

    it('crearCuentaFinanciera: crea una nueva cuenta exitosamente', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 3, ...data })),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.crearCuentaFinanciera(actor, alcanceGlobal, {
        nombre: 'Caja Campamento Verano',
        tipo: 'CAJA_EFECTIVO',
      });

      expect(res.id).toBe(3);
      expect(res.nombre).toBe('Caja Campamento Verano');
      expect(res.activa).toBe(true);
    });

    it('crearCuentaFinanciera: rechaza nombres duplicados', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica Central' }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(
        service.crearCuentaFinanciera(actor, alcanceGlobal, {
          nombre: 'caja chica central',
          tipo: 'CAJA_EFECTIVO',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('actualizarCuentaFinanciera: rechaza desactivar cuenta con saldo no nulo', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 5000, montoEgreso: 2000 },
          }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(
        service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, { activa: false }),
      ).rejects.toThrow(BadRequestException);
    });

    it('actualizarCuentaFinanciera: desactiva cuenta si el saldo es cero', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true }),
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data })),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 5000, montoEgreso: 5000 },
          }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, { activa: false });
      expect(res.activa).toBe(false);
    });

    it('actualizarCuentaFinanciera: actualiza nombre y tipo de cuenta', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', tipo: 'CAJA_EFECTIVO', activa: true }),
          findFirst: vi.fn().mockResolvedValue(null),
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data })),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, {
        nombre: 'Caja Grande',
        tipo: 'BANCO' as any,
      });
      expect(res.nombre).toBe('Caja Grande');
      expect(res.tipo).toBe('BANCO');
    });

    it('actualizarCuentaFinanciera: actualiza mostrarEnMisCuotas, lo preserva si se omite y lo apaga para efectivo', async () => {
      const update = vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data }));
      const findUnique = vi.fn();
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique,
          findFirst: vi.fn().mockResolvedValue(null),
          update,
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);

      findUnique.mockResolvedValueOnce({
        id: 1,
        nombre: 'Banco Grupo',
        tipo: 'BANCO',
        activa: true,
        mostrarEnMisCuotas: true,
      });
      await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, {
        mostrarEnMisCuotas: false,
      });
      expect(update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { mostrarEnMisCuotas: false } }),
      );

      findUnique.mockResolvedValueOnce({
        id: 1,
        nombre: 'Banco Grupo',
        tipo: 'BANCO',
        activa: true,
        mostrarEnMisCuotas: false,
      });
      await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, {
        mostrarEnMisCuotas: true,
      });
      expect(update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { mostrarEnMisCuotas: true } }),
      );

      findUnique.mockResolvedValueOnce({
        id: 1,
        nombre: 'Banco Grupo',
        tipo: 'BANCO',
        activa: true,
        mostrarEnMisCuotas: false,
      });
      await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, {
        nombre: 'Banco Grupo 2',
      });
      expect(update.mock.calls.at(-1)?.[0].data).not.toHaveProperty('mostrarEnMisCuotas');

      findUnique.mockResolvedValueOnce({
        id: 1,
        nombre: 'Banco Grupo',
        tipo: 'BANCO',
        activa: true,
        mostrarEnMisCuotas: true,
      });
      await service.actualizarCuentaFinanciera(actor, alcanceGlobal, 1, {
        tipo: 'CAJA_EFECTIVO' as any,
      });
      expect(update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: { tipo: 'CAJA_EFECTIVO', mostrarEnMisCuotas: false },
        }),
      );
    });

    it('eliminarCuentaFinanciera: rechaza si la cuenta tiene saldo no nulo', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja', activa: true, _count: { movimientos: 2 } }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 5000, montoEgreso: 2000 },
          }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(service.eliminarCuentaFinanciera(actor, alcanceGlobal, 1)).rejects.toThrow(BadRequestException);
    });

    it('eliminarCuentaFinanciera: desactiva (soft-delete) si tiene movimientos y saldo cero', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja', activa: true, _count: { movimientos: 3 } }),
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, nombre: 'Caja', ...data })),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 2000, montoEgreso: 2000 },
          }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.eliminarCuentaFinanciera(actor, alcanceGlobal, 1);
      expect(res.activa).toBe(false);
      expect(res.eliminadoPermanente).toBe(false);
    });

    it('eliminarCuentaFinanciera: elimina permanente si no tiene movimientos', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Vacía', activa: true, _count: { movimientos: 0 } }),
          delete: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Vacía' }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 0, montoEgreso: 0 },
          }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.eliminarCuentaFinanciera(actor, alcanceGlobal, 1);
      expect(res.eliminadoPermanente).toBe(true);
      expect(mockPrisma.cuentaFinanciera.delete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('eliminarCuentaFinanciera: desactiva en vez de borrar si solo quedan gastos anulados (evita P2003)', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            nombre: 'Caja',
            activa: true,
            _count: { movimientos: 0, gastos: 2, eventos: 0, pedidosEvento: 0 },
          }),
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, nombre: 'Caja', ...data })),
          delete: vi.fn(),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: 0, montoEgreso: 0 } }),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.eliminarCuentaFinanciera(actor, alcanceGlobal, 1);
      expect(res.eliminadoPermanente).toBe(false);
      expect(res.activa).toBe(false);
      expect(mockPrisma.cuentaFinanciera.delete).not.toHaveBeenCalled();
    });

    it('restaurarCuentaFinanciera y restaurarRubroContable reactivan registros soft-deleted', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 4, nombre: 'Caja Archivo', activa: false }),
          update: vi.fn().mockResolvedValue({ id: 4, nombre: 'Caja Archivo', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({
            id: 9,
            nombre: 'Eventos',
            activo: false,
            unidadId: null,
            _count: { conceptos: 1, planesCuota: 0, gastos: 0, movimientos: 0 },
          }),
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 9, ...data })),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const resCuenta = await service.restaurarCuentaFinanciera(actor, alcanceGlobal, 4);
      expect(resCuenta.activa).toBe(true);

      const resDelRubro = await service.eliminarRubroContable(alcanceGlobal, 9);
      expect((resDelRubro as any).eliminadoPermanente).toBe(false);

      const resRestRubro = await service.restaurarRubroContable(alcanceGlobal, 9);
      expect(resRestRubro.activo).toBe(true);
    });
  });

  describe('Libro Diario y Saldo Continuo', () => {
    it('obtenerLibroDiario: calcula saldo anterior y saldo acumulado continuo por fila', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            nombre: 'Caja Chica Central',
            tipo: 'CAJA_EFECTIVO',
            activa: true,
          }),
        },
        movimientoFinanciero: {
          aggregate: vi
            .fn()
            .mockResolvedValueOnce({
              _sum: { montoIngreso: 5000, montoEgreso: 2000 },
            })
            .mockResolvedValueOnce({
              _sum: { montoIngreso: 8000, montoEgreso: 3000 },
            }),
          findMany: vi.fn().mockResolvedValue([
            {
              id: 10,
              cuentaId: 1,
              fecha: new Date('2026-11-02T10:00:00Z'),
              tipo: 'INGRESO_COBRANZA',
              montoIngreso: 2000,
              montoEgreso: 0,
              conceptoTexto: 'Cobro cuota #1',
              pagoId: 5,
              gastoId: null,
              creadoPorUsuarioId: 1,
              creadoPor: { id: 1, nombre: 'Jefe', apellido: 'Grupo' },
            },
            {
              id: 11,
              cuentaId: 1,
              fecha: new Date('2026-11-02T11:00:00Z'),
              tipo: 'TRANSFERENCIA_SALIDA',
              montoIngreso: 0,
              montoEgreso: 1000,
              conceptoTexto: 'Traspaso a banco',
              pagoId: null,
              gastoId: null,
              creadoPorUsuarioId: 1,
              creadoPor: { id: 1, nombre: 'Jefe', apellido: 'Grupo' },
            },
            {
              id: 12,
              cuentaId: 1,
              fecha: new Date('2026-11-02T12:00:00Z'),
              tipo: 'INGRESO_OTRO',
              montoIngreso: 1000,
              montoEgreso: 0,
              conceptoTexto: 'Donación',
              pagoId: null,
              gastoId: null,
              creadoPorUsuarioId: 1,
              creadoPor: { id: 1, nombre: 'Jefe', apellido: 'Grupo' },
            },
          ]),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.obtenerLibroDiario(alcanceGlobal, 1, {
        desde: '2026-11-02',
        hasta: '2026-11-02',
      });

      expect(res.saldoAnterior).toBe(3000);
      expect(res.movimientos).toHaveLength(3);
      expect(res.movimientos[0].saldoAcumulado).toBe(5000);
      expect(res.movimientos[1].saldoAcumulado).toBe(4000);
      expect(res.movimientos[2].saldoAcumulado).toBe(5000);
      expect(res.totalIngresosPeriodo).toBe(3000);
      expect(res.totalEgresosPeriodo).toBe(1000);
      expect(res.saldoFinalPeriodo).toBe(5000);
      expect(res.saldoActualConsolidado).toBe(5000);
    });

    it('obtenerLibroDiario: reemplaza Miembro ID #ID con el nombre completo del miembro', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            nombre: 'Caja Chica Central',
            tipo: 'CAJA_EFECTIVO',
            activa: true,
          }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: 2000, montoEgreso: 0 },
          }),
          findMany: vi.fn().mockResolvedValue([
            {
              id: 10,
              cuentaId: 1,
              fecha: new Date('2026-11-02T10:00:00Z'),
              tipo: 'INGRESO_COBRANZA',
              montoIngreso: 2000,
              montoEgreso: 0,
              conceptoTexto: 'Cobro cuota - Miembro ID #7',
              pagoId: 5,
              gastoId: null,
              creadoPorUsuarioId: 1,
              creadoPor: { id: 1, nombre: 'Jefe', apellido: 'Grupo' },
              pago: {
                id: 5,
                usuarioId: 7,
                usuario: { id: 7, nombre: 'Lucas', apellido: 'Gómez' },
                imputaciones: [],
              },
            },
          ]),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.obtenerLibroDiario(alcanceGlobal, 1, {});

      expect(res.movimientos[0].conceptoTexto).toBe('Cobro cuota - Lucas Gómez');
      expect(res.movimientos[0].miembroNombre).toBe('Lucas Gómez');
    });

    it('obtenerLibroDiario: lanza NotFoundException si la cuenta no existe', async () => {
      const mockPrisma = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(service.obtenerLibroDiario(alcanceGlobal, 999, {})).rejects.toThrow(NotFoundException);
    });
  });

  describe('Transferencias Internas', () => {
    it('transferirEntreCuentas: ejecuta transferencia atómica y actualiza saldos', async () => {
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockImplementation(({ where }) => {
            if (where.id === 1) return Promise.resolve({ id: 1, nombre: 'Caja Chica', activa: true });
            if (where.id === 2) return Promise.resolve({ id: 2, nombre: 'Banco Principal', activa: true });
            return Promise.resolve(null);
          }),
        },
        movimientoFinanciero: {
          aggregate: vi
            .fn()
            .mockResolvedValueOnce({ _sum: { montoIngreso: 10000, montoEgreso: 2000 } })
            .mockResolvedValueOnce({ _sum: { montoIngreso: 50000, montoEgreso: 10000 } }),
          create: vi.fn().mockResolvedValue({ id: 101 }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.transferirEntreCuentas(actor, alcanceGlobal, {
        origenCuentaId: 1,
        destinoCuentaId: 2,
        monto: 3000,
        concepto: 'Depósito semanal en banco',
      });

      expect(res.monto).toBe(3000);
      expect(res.saldoOrigen).toBe(5000);
      expect(tx.movimientoFinanciero.create).toHaveBeenCalledTimes(2);
      expect(tx.movimientoFinanciero.create).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 1,
            tipo: 'TRANSFERENCIA_SALIDA',
            montoEgreso: expect.any(Object),
            transferenciaGrupoId: expect.any(String),
          }),
        }),
      );
      expect(tx.movimientoFinanciero.create).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 2,
            tipo: 'TRANSFERENCIA_ENTRADA',
            montoIngreso: expect.any(Object),
            transferenciaGrupoId: tx.movimientoFinanciero.create.mock.calls[0][0].data.transferenciaGrupoId,
          }),
        }),
      );
    });

    it('transferirEntreCuentas: rechaza si origen y destino son la misma cuenta', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.transferirEntreCuentas(actor, alcanceGlobal, {
          origenCuentaId: 1,
          destinoCuentaId: 1,
          monto: 100,
          concepto: 'Misma cuenta',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('transferirEntreCuentas: rechaza si saldo es insuficiente en origen', async () => {
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockImplementation(({ where }) => {
            if (where.id === 1) return Promise.resolve({ id: 1, nombre: 'Caja Chica', activa: true });
            if (where.id === 2) return Promise.resolve({ id: 2, nombre: 'Banco Principal', activa: true });
            return null;
          }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: 1000, montoEgreso: 500 } }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(
        service.transferirEntreCuentas(actor, alcanceGlobal, {
          origenCuentaId: 1,
          destinoCuentaId: 2,
          monto: 2000,
          concepto: 'Excede saldo',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('transferirEntreCuentas: rechaza si una de las cuentas está inactiva', async () => {
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockImplementation(({ where }) => {
            if (where.id === 1) return Promise.resolve({ id: 1, nombre: 'Caja Chica', activa: false });
            if (where.id === 2) return Promise.resolve({ id: 2, nombre: 'Banco Principal', activa: true });
            return null;
          }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await expect(
        service.transferirEntreCuentas(actor, alcanceGlobal, {
          origenCuentaId: 1,
          destinoCuentaId: 2,
          monto: 500,
          concepto: 'Cuenta inactiva',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Integración con Cobranzas y Reversiones', () => {
    it('registrarPago: genera MovimientoFinanciero en caja de efectivo con nombre de miembro', async () => {
      const tx = {
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            montoFinal: '5000.00',
            montoPagado: '0.00',
            estado: 'PENDIENTE',
            concepto: { nombre: 'Cuota Mensual' },
            usuario: { id: 7, nombre: 'Lucas', apellido: 'Gómez', asignaciones: [] },
          }),
          update: vi.fn().mockResolvedValue({ id: 101, estado: 'PAGADO' }),
        },
        usuario: {
          findUnique: vi.fn().mockResolvedValue({ id: 7, nombre: 'Lucas', apellido: 'Gómez', saldoAFavor: '0.00' }),
          update: vi.fn().mockResolvedValue({ id: 7 }),
        },
        pago: {
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 88, ...data })),
        },
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica Central', tipo: 'CAJA_EFECTIVO', activa: true }),
        },
        movimientoFinanciero: {
          create: vi.fn().mockResolvedValue({ id: 501 }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await service.registrarPago(actor, alcanceGlobal, {
        usuarioId: 7,
        montoTotal: 5000,
        metodoPago: 'EFECTIVO',
        imputaciones: [{ cargoId: 101, monto: 5000 }],
      });

      expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 1,
            tipo: 'INGRESO_COBRANZA',
            pagoId: 88,
            conceptoTexto: expect.stringContaining('Lucas Gómez'),
          }),
        }),
      );
    });

    it('registrarPago: genera MovimientoFinanciero en banco cuando se indica cuentaId bancaria', async () => {
      const tx = {
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            montoFinal: '5000.00',
            montoPagado: '0.00',
            estado: 'PENDIENTE',
            usuario: { id: 7, asignaciones: [] },
          }),
          update: vi.fn().mockResolvedValue({ id: 101, estado: 'PAGADO' }),
        },
        usuario: {
          findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00' }),
          update: vi.fn().mockResolvedValue({ id: 7 }),
        },
        pago: {
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 89, ...data })),
        },
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue({ id: 2, nombre: 'Banco Principal', tipo: 'BANCO', activa: true }),
        },
        movimientoFinanciero: {
          create: vi.fn().mockResolvedValue({ id: 502 }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      await service.registrarPago(actor, alcanceGlobal, {
        usuarioId: 7,
        cuentaId: 2,
        montoTotal: 5000,
        metodoPago: 'TRANSFERENCIA',
        referenciaComprobante: 'TRX-12345',
        imputaciones: [{ cargoId: 101, monto: 5000 }],
      });

      expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 2,
            tipo: 'INGRESO_COBRANZA',
            pagoId: 89,
            conceptoTexto: expect.stringContaining('TRX-12345'),
          }),
        }),
      );
    });

    const crearTxCobro = (cuenta: any) => ({
      cargoMiembro: {
        findUnique: vi.fn().mockResolvedValue({
          id: 101,
          montoFinal: '5000.00',
          montoPagado: '0.00',
          estado: 'PENDIENTE',
          usuario: { id: 7, asignaciones: [{ unidadId: 3 }] },
        }),
        update: vi.fn().mockResolvedValue({ id: 101, estado: 'PAGADO' }),
      },
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00', asignaciones: [{ unidadId: 3 }] }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
      pago: {
        create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 90, ...data })),
      },
      cuentaFinanciera: {
        findFirst: vi.fn().mockResolvedValue(cuenta),
        create: vi.fn().mockResolvedValue({ id: 99, tipo: 'CAJA_EFECTIVO', activa: true, unidadId: null }),
      },
      movimientoFinanciero: { create: vi.fn().mockResolvedValue({ id: 503 }) },
    });

    it('registrarPago: con "Otro medio" y sin cuenta elegida no imputa en ninguna caja', async () => {
      const tx = crearTxCobro({ id: 1, tipo: 'CAJA_EFECTIVO', activa: true, unidadId: null });
      const service = new TesoreriaService({ $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any);

      await service.registrarPago(actor, alcanceGlobal, {
        usuarioId: 7,
        montoTotal: 5000,
        metodoPago: 'OTRO',
        imputaciones: [{ cargoId: 101, monto: 5000 }],
      });

      expect(tx.cuentaFinanciera.findFirst).not.toHaveBeenCalled();
      expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
    });

    it('registrarPago: una unidad sin caja propia no imputa en la caja central ni la crea', async () => {
      const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 };
      const tx = crearTxCobro(null);
      const service = new TesoreriaService({ $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any);

      await service.registrarPago(actor, alcanceUnidad, {
        usuarioId: 7,
        montoTotal: 5000,
        metodoPago: 'EFECTIVO',
        imputaciones: [{ cargoId: 101, monto: 5000 }],
      });

      expect(tx.cuentaFinanciera.findFirst).toHaveBeenCalledTimes(1);
      expect(tx.cuentaFinanciera.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { activa: true, tipo: 'CAJA_EFECTIVO', unidadId: { in: [3] } },
        }),
      );
      expect(tx.cuentaFinanciera.create).not.toHaveBeenCalled();
      expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
    });

    it('revertirPago: una unidad no revierte un cobro que entró en una cuenta central', async () => {
      const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 10 };
      const tx = {
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({ id: 101, montoFinal: '5000.00', montoPagado: '5000.00', estado: 'PAGADO' }),
          update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
        },
        usuario: {
          findUnique: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: '0.00' }),
          update: vi.fn().mockResolvedValue({ id: 7 }),
        },
        movimientoFinanciero: {
          findMany: vi.fn().mockResolvedValue([
            { id: 600, cuentaId: 1, montoIngreso: '5000.00', cuenta: { id: 1, nombre: 'Caja Central', activa: true, unidadId: null } },
          ]),
          deleteMany: vi.fn(),
        },
        pago: { delete: vi.fn() },
      };
      const mockPrisma = {
        pago: {
          findUnique: vi.fn().mockResolvedValue({
            id: 18,
            montoTotal: '5000.00',
            esAplicacionSaldoAFavor: false,
            usuario: { id: 7, saldoAFavor: '0.00', asignaciones: [{ unidadId: 3 }] },
            imputaciones: [
              { id: 204, cargoId: 101, montoImputado: '5000.00', cargo: { usuario: { id: 7, asignaciones: [{ unidadId: 3 }] } } },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      await expect(new TesoreriaService(mockPrisma).revertirPago(alcanceUnidad, 18)).rejects.toThrow(
        ForbiddenException,
      );
      expect(tx.movimientoFinanciero.deleteMany).not.toHaveBeenCalled();
      expect(tx.pago.delete).not.toHaveBeenCalled();
    });

    it('revertirPago: elimina atómicamente el MovimientoFinanciero asociado al pago', async () => {
      const tx = {
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            montoFinal: '5000.00',
            montoPagado: '5000.00',
            estado: 'PAGADO',
          }),
          update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
        },
        movimientoFinanciero: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        pago: {
          delete: vi.fn().mockResolvedValue({ id: 55 }),
        },
      };

      const mockPrisma = {
        pago: {
          findUnique: vi.fn().mockResolvedValue({
            id: 55,
            montoTotal: '5000.00',
            referenciaComprobante: null,
            usuario: null,
            imputaciones: [
              {
                id: 1,
                montoImputado: '5000.00',
                cargoId: 101,
                cargo: { usuario: { id: 7, asignaciones: [] } },
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.revertirPago(alcanceGlobal, 55);

      expect(res.mensaje).toContain('revertido correctamente');
      expect(tx.movimientoFinanciero.deleteMany).toHaveBeenCalledWith({
        where: { pagoId: 55 },
      });
      expect(tx.pago.delete).toHaveBeenCalledWith({ where: { id: 55 } });
    });

    it('revertirPago: reversión de pago histórico sin movimientos contables se ejecuta limpiamente', async () => {
      const tx = {
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({
            id: 101,
            montoFinal: '5000.00',
            montoPagado: '5000.00',
            estado: 'PAGADO',
          }),
          update: vi.fn().mockResolvedValue({ id: 101, estado: 'PENDIENTE' }),
        },
        movimientoFinanciero: {
          deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        pago: {
          delete: vi.fn().mockResolvedValue({ id: 1 }),
        },
      };

      const mockPrisma = {
        pago: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            montoTotal: '5000.00',
            referenciaComprobante: null,
            usuario: null,
            imputaciones: [
              {
                id: 1,
                montoImputado: '5000.00',
                cargoId: 101,
                cargo: { usuario: { id: 7, asignaciones: [] } },
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;

      const service = new TesoreriaService(mockPrisma);
      const res = await service.revertirPago(alcanceGlobal, 1);

      expect(res.mensaje).toContain('revertido correctamente');
      expect(tx.movimientoFinanciero.deleteMany).toHaveBeenCalledWith({
        where: { pagoId: 1 },
      });
    });
  });

  describe('Fase 2: Rubros Contables y Gastos Operativos', () => {
    it('crearRubroContable: rechaza creación si el rubro es general y el alcance no es GLOBAL', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.crearRubroContable(alcancePropio, {
          nombre: 'Comida',
          tipo: 'EGRESO' as any,
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('crearRubroContable: crea exitosamente un nuevo rubro contable', async () => {
      const mockPrisma = {
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 1, ...data })),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.crearRubroContable(alcanceGlobal, {
        nombre: 'Programa Manada',
        tipo: 'EGRESO' as any,
        permiteDescuentoDefault: false,
      });

      expect(res.nombre).toBe('Programa Manada');
      expect(res.tipo).toBe('EGRESO');
      expect(mockPrisma.rubroContable.create).toHaveBeenCalled();
    });

    it('registrarGasto: rechaza si el rubro seleccionado no es de tipo EGRESO', async () => {
      const actor = { sub: 1 } as any;
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 2, nombre: 'Cuota', tipo: 'INGRESO', activo: true }),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.registrarGasto(actor, alcanceGlobal, {
          cuentaId: 1,
          rubroId: 2,
          monto: 5000,
          descripcion: 'Compra de cartulinas',
        }),
      ).rejects.toThrow('El rubro seleccionado debe ser de tipo EGRESO');
    });

    it('registrarGasto: rechaza si el saldo en la cuenta es insuficiente', async () => {
      const actor = { sub: 1 } as any;
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 3, nombre: 'Programa Manada', tipo: 'EGRESO', activo: true }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: '1000.00', montoEgreso: '800.00' }, // Saldo disponible: 200
          }),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.registrarGasto(actor, alcanceGlobal, {
          cuentaId: 1,
          rubroId: 3,
          monto: 500, // Intenta gastar 500 habiendo solo 200
          descripcion: 'Compra de materiales',
        }),
      ).rejects.toThrow('Saldo insuficiente en Caja Chica');
    });

    it('registrarGasto: crea el gasto y genera el movimiento financiero de egreso si hay saldo disponible', async () => {
      const actor = { sub: 1 } as any;
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 3, nombre: 'Programa Manada', tipo: 'EGRESO', activo: true }),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({
            _sum: { montoIngreso: '50000.00', montoEgreso: '10000.00' }, // Saldo disponible: 40000
          }),
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 55, ...data })),
        },
        gasto: {
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 10, ...data })),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.registrarGasto(actor, alcanceGlobal, {
        cuentaId: 1,
        rubroId: 3,
        monto: 4500,
        descripcion: 'Pintura y pinceles',
        comprobanteNro: 'FAC-0012',
      });

      expect(res.id).toBe(10);
      expect(tx.gasto.create).toHaveBeenCalled();
      expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 1,
            montoEgreso: expect.any(Object),
            gastoId: 10,
            tipo: 'EGRESO_GASTO',
          }),
        }),
      );
    });

    it('restaurarGasto: toma el gasto antes de leerlo para no duplicar el egreso', async () => {
      const actor = { sub: 1 } as any;
      const orden: string[] = [];
      const tx = {
        $queryRaw: vi.fn().mockImplementation((q: Prisma.Sql) => {
          orden.push(q.sql.includes('FROM gastos') ? 'lock-gasto' : 'lock-otro');
          return Promise.resolve([]);
        }),
        gasto: {
          findUnique: vi.fn().mockImplementation(() => {
            orden.push('leer-gasto');
            // Otra restauración ya terminó mientras esta esperaba el bloqueo.
            return Promise.resolve({
              id: 10,
              monto: '4500.00',
              anulado: false,
              cuentaId: 1,
              cuenta: { id: 1, nombre: 'Caja Chica', activa: true, unidadId: null },
              rubro: { id: 3, nombre: 'Programa Manada', unidadId: null },
            });
          }),
          update: vi.fn(),
        },
        movimientoFinanciero: { create: vi.fn() },
      };
      const service = new TesoreriaService({ $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any);

      await expect(service.restaurarGasto(actor, alcanceGlobal, 10)).rejects.toThrow(BadRequestException);
      expect(orden.slice(0, 2)).toEqual(['lock-gasto', 'leer-gasto']);
      expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
    });

    it('anularGasto: marca el gasto como anulado y remueve los movimientos financieros asociados', async () => {
      const actor = { sub: 1 } as any;
      const tx = {
        movimientoFinanciero: {
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        gasto: {
          update: vi.fn().mockResolvedValue({ id: 10, anulado: true }),
        },
      };
      const mockPrisma = {
        gasto: {
          findUnique: vi.fn().mockResolvedValue({
            id: 10,
            monto: '4500.00',
            anulado: false,
            cuenta: { id: 1, nombre: 'Caja Chica' },
            rubro: { id: 3, nombre: 'Programa Manada' },
          }),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.anularGasto(actor, alcanceGlobal, 10);
      expect(res.anulado).toBe(true);
      expect(tx.movimientoFinanciero.deleteMany).toHaveBeenCalledWith({
        where: { gastoId: 10 },
      });
      expect(tx.gasto.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: { anulado: true },
        }),
      );
    });
  });

  describe('Ingresos Directos / Manuales', () => {
    it('registrarIngreso: rechaza si el rubro seleccionado no es de tipo INGRESO', async () => {
      const actor = { sub: 1 } as any;
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Banco Galicia', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 2, nombre: 'Librería y Papelería', tipo: 'EGRESO', activo: true }),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.registrarIngreso(actor, alcanceGlobal, {
          cuentaId: 1,
          rubroId: 2,
          monto: 15000,
          descripcion: 'Donación anónima',
        }),
      ).rejects.toThrow('El rubro seleccionado debe ser de tipo INGRESO');
    });

    it('registrarIngreso: crea el movimiento financiero con tipo INGRESO_OTRO', async () => {
      const actor = { sub: 5 } as any;
      const tx = {
        cuentaFinanciera: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Banco Galicia', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 8, nombre: 'Donaciones', tipo: 'INGRESO', activo: true }),
        },
        movimientoFinanciero: {
          create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 99, ...data })),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.registrarIngreso(actor, alcanceGlobal, {
        cuentaId: 1,
        rubroId: 8,
        monto: 25000,
        descripcion: 'Donación de empresa colaboradora',
        comprobanteNro: 'REC-0099',
      });

      expect(res.id).toBe(99);
      expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 1,
            rubroId: 8,
            montoIngreso: expect.any(Object),
            montoEgreso: 0,
            tipo: 'INGRESO_OTRO',
            creadoPorUsuarioId: 5,
          }),
        }),
      );
    });

    it('actualizarIngreso: modifica monto y concepto en el movimiento financiero', async () => {
      const actor = { sub: 1 } as any;
      const movExistente = {
        id: 99,
        cuentaId: 1,
        rubroId: 8,
        tipo: 'INGRESO_OTRO',
        montoIngreso: '25000.00',
        conceptoTexto: 'Ingreso: Donación inicial - Donaciones',
        fecha: new Date('2026-05-01'),
        rubro: { id: 8, nombre: 'Donaciones' },
        cuenta: { id: 1, nombre: 'Banco Galicia' },
      };
      const tx = {
        movimientoFinanciero: {
          update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...movExistente, ...data })),
        },
      };
      const mockPrisma = {
        movimientoFinanciero: {
          findUnique: vi.fn().mockResolvedValue(movExistente),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await service.actualizarIngreso(actor, alcanceGlobal, 99, {
        monto: 30000,
        descripcion: 'Donación ampliada',
      });

      expect(tx.movimientoFinanciero.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 99 },
          data: expect.objectContaining({
            montoIngreso: expect.any(Object),
            conceptoTexto: 'Ingreso: Donación ampliada - Donaciones',
          }),
        }),
      );
    });

    it('eliminarIngreso: remueve el movimiento si es de tipo INGRESO_OTRO', async () => {
      const actor = { sub: 1 } as any;
      const movExistente = {
        id: 99,
        tipo: 'INGRESO_OTRO',
      };
      const mockPrisma = {
        movimientoFinanciero: {
          findUnique: vi.fn().mockResolvedValue(movExistente),
          delete: vi.fn().mockResolvedValue(movExistente),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.eliminarIngreso(actor, alcanceGlobal, 99);
      expect(res.exito).toBe(true);
      expect(mockPrisma.movimientoFinanciero.delete).toHaveBeenCalledWith({
        where: { id: 99 },
      });
    });
  });

  describe('Cuadro de Resultados y Balance Contable (Fase 3)', () => {
    it('obtenerCuadroResultados: rechaza acceso a usuarios con alcance PROPIO', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.obtenerCuadroResultados(alcancePropio, { anio: 2026 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('obtenerCuadroResultados: calcula ingresos, egresos, resultado neto y evolución mensual consolidada', async () => {
      const mockPrisma = {
        rubroContable: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Cuota', tipo: 'INGRESO', activo: true },
            { id: 2, nombre: 'Programa Manada', tipo: 'EGRESO', activo: true },
          ]),
        },
        pago: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 101,
              fechaPago: new Date('2026-05-10T15:00:00.000Z'),
              montoTotal: '10000.00',
              imputaciones: [
                {
                  montoImputado: '10000.00',
                  cargo: {
                    concepto: {
                      id: 20,
                      nombre: 'Cuota Mayo 2026',
                      rubroId: 1,
                      rubro: { id: 1, nombre: 'Cuota' },
                    },
                  },
                },
              ],
            },
          ]),
        },
        movimientoFinanciero: {
          findMany: vi.fn().mockResolvedValue([]),
          groupBy: vi.fn().mockResolvedValue([
            { cuentaId: 1, _sum: { montoIngreso: '5000.00', montoEgreso: '0.00' }, _count: { id: 1 } },
            { cuentaId: 2, _sum: { montoIngreso: '20000.00', montoEgreso: '0.00' }, _count: { id: 1 } },
          ]),
        },
        gasto: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 50,
              fecha: new Date('2026-05-15T15:00:00.000Z'),
              monto: '3000.00',
              rubroId: 2,
              rubro: { id: 2, nombre: 'Programa Manada' },
            },
          ]),
        },
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 1,
              nombre: 'Caja Chica',
              tipo: 'CAJA_EFECTIVO',
              saldoInicial: '5000.00',
              movimientos: [],
            },
            {
              id: 2,
              nombre: 'Banco Santander',
              tipo: 'BANCO',
              saldoInicial: '20000.00',
              movimientos: [],
            },
          ]),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.obtenerCuadroResultados(alcanceGlobal, { anio: 2026 });

      expect(mockPrisma.pago.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ esAplicacionSaldoAFavor: false }),
        }),
      );

      expect(res.anio).toBe(2026);
      expect(res.resumen.totalIngresos).toBe(10000);
      expect(res.resumen.totalEgresos).toBe(3000);
      expect(res.resumen.resultadoNeto).toBe(7000);
      expect(res.resumen.margenOperativoPorcentaje).toBe(70);

      // Mayo es el mes 5 (índice 4 en el array de evolución)
      const mayo = res.evolucionMensual.find((m) => m.mes === 5);
      expect(mayo).toBeDefined();
      expect(mayo?.ingresos).toBe(10000);
      expect(mayo?.egresos).toBe(3000);
      expect(mayo?.resultadoNeto).toBe(7000);

      // Disponibilidad en cuentas
      expect(res.disponibilidadActual.totalCaja).toBe(5000);
      expect(res.disponibilidadActual.totalBanco).toBe(20000);
      expect(res.disponibilidadActual.totalDisponible).toBe(25000);

      // Rubros
      expect(res.ingresosPorRubro[0].rubroNombre).toBe('Cuota');
      expect(res.ingresosPorRubro[0].total).toBe(10000);
      expect(res.ingresosPorRubro[0].porcentaje).toBe(100);

      expect(res.egresosPorRubro[0].rubroNombre).toBe('Programa Manada');
      expect(res.egresosPorRubro[0].total).toBe(3000);
      expect(res.egresosPorRubro[0].porcentaje).toBe(100);
    });

    it('obtenerCuadroResultados: filtra por mes específico correctamente', async () => {
      const mockPrisma = {
        rubroContable: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Cuota', tipo: 'INGRESO', activo: true },
            { id: 2, nombre: 'Programa Manada', tipo: 'EGRESO', activo: true },
          ]),
        },
        pago: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 101,
              fechaPago: new Date('2026-05-10T15:00:00.000Z'),
              montoTotal: '10000.00',
              imputaciones: [
                {
                  montoImputado: '10000.00',
                  cargo: {
                    concepto: {
                      id: 20,
                      nombre: 'Cuota Mayo 2026',
                      rubroId: 1,
                      rubro: { id: 1, nombre: 'Cuota' },
                    },
                  },
                },
              ],
            },
          ]),
        },
        movimientoFinanciero: {
          findMany: vi.fn().mockResolvedValue([]),
          groupBy: vi.fn().mockResolvedValue([
            { cuentaId: 1, _sum: { montoIngreso: '5000.00', montoEgreso: '0.00' }, _count: { id: 1 } },
            { cuentaId: 2, _sum: { montoIngreso: '20000.00', montoEgreso: '0.00' }, _count: { id: 1 } },
          ]),
        },
        gasto: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      // Si se filtra por mes 6 (Junio), no hay movimientos en junio
      const resJunio = await service.obtenerCuadroResultados(alcanceGlobal, { anio: 2026, mes: 6 });
      expect(resJunio.mesFiltro).toBe(6);
      expect(resJunio.resumen.totalIngresos).toBe(0);

      // Si se filtra por mes 5 (Mayo), el total es 10000
      const resMayo = await service.obtenerCuadroResultados(alcanceGlobal, { anio: 2026, mes: 5 });
      expect(resMayo.mesFiltro).toBe(5);
      expect(resMayo.resumen.totalIngresos).toBe(10000);
    });

    it('obtenerCuadroResultados: suma cobros de cuotas con comprobante null y deduce rubro Cuota', async () => {
      const mockPrisma = {
        rubroContable: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Cuota', tipo: 'INGRESO', activo: true },
          ]),
        },
        pago: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 102,
              fechaPago: new Date('2026-11-03T15:00:00.000Z'),
              referenciaComprobante: null,
              montoTotal: '45000.00',
              imputaciones: [
                {
                  montoImputado: '15000.00',
                  cargo: {
                    concepto: {
                      id: 40,
                      nombre: 'Cuota 2026 - Octubre',
                      tipo: 'CUOTA_MENSUAL',
                      rubroId: null,
                      rubro: null,
                    },
                  },
                },
                {
                  montoImputado: '15000.00',
                  cargo: {
                    concepto: {
                      id: 41,
                      nombre: 'Cuota 2026 - Noviembre',
                      tipo: 'CUOTA_MENSUAL',
                      rubroId: null,
                      rubro: null,
                    },
                  },
                },
                {
                  montoImputado: '15000.00',
                  cargo: {
                    concepto: {
                      id: 42,
                      nombre: 'Cuota 2026 - Diciembre',
                      tipo: 'CUOTA_MENSUAL',
                      rubroId: null,
                      rubro: null,
                    },
                  },
                },
              ],
            },
          ]),
        },
        movimientoFinanciero: {
          findMany: vi.fn().mockResolvedValue([]),
          groupBy: vi.fn().mockResolvedValue([]),
        },
        gasto: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.obtenerCuadroResultados(alcanceGlobal, { anio: 2026 });
      expect(res.resumen.totalIngresos).toBe(45000);
      const cuotaRubro = res.ingresosPorRubro.find((r) => r.rubroNombre === 'Cuota');
      expect(cuotaRubro).toBeDefined();
      expect(cuotaRubro?.total).toBe(45000);
      expect(cuotaRubro?.meses[11]).toBe(45000);
    });
  });

  describe('Eventos Económicos y Entradas con QR (Fase 4)', () => {
    const actor = {
      sub: 1,
      dni: '11111111',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Tesorero',
          alcance: 'GLOBAL',
          permisos: ['eventos.ver', 'eventos.editar', 'eventos.editar', 'caja.editar'],
        },
      ],
    } as any;

    it('crearEvento: rechaza si el alcance es PROPIO', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.crearEvento(actor, alcancePropio, {
          titulo: 'Venta de Pizzas',
          fechaEvento: '2026-05-20',
          items: [{ nombre: 'Pizza Muzza', precioVenta: 5000 }],
        } as any),
      ).rejects.toThrow(ForbiddenException);
    });

    it('crearPedidoEvento: genera pedido, calcula totales y crea tickets con token QR criptográfico', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            titulo: 'Venta de Pizzas',
            estado: 'PUBLICADO',
            rubroId: 5,
            items: [
              {
                id: 10,
                nombre: 'Pizza Muzza',
                precioVenta: '5000.00',
                costoUnitario: '3000.00',
                gananciaUnitaria: '2000.00',
                stockDisponible: 50,
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => {
          const tx = {
            pedidoEvento: {
              create: vi.fn().mockResolvedValue({ id: 99 }),
              findUnique: vi.fn().mockResolvedValue({
                id: 99,
                total: '10000.00',
                totalGanancia: '4000.00',
                detalles: [{ itemId: 10, cantidad: 2 }],
                tickets: [{ id: 1, tokenQr: 'mock.qr', cantidad: 2 }],
              }),
            },
            ticketEvento: {
              create: vi.fn().mockResolvedValue({ id: 1 }),
            },
            itemEvento: {
              update: vi.fn().mockResolvedValue({}),
            },
            movimientoFinanciero: {
              create: vi.fn().mockResolvedValue({}),
            },
          };
          return cb(tx);
        }),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const pedido = await service.crearPedidoEvento(actor, alcanceGlobal, {
        eventoId: 1,
        compradorNombre: 'Marta Pérez',
        vendedorUsuarioId: 2,
        items: [{ itemId: 10, cantidad: 2 }],
      });

      expect(pedido?.id).toBe(99);
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it('crearPedidoEvento: rechaza cargar pedidos si el evento no está publicado (ej: FINALIZADO o BORRADOR)', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            titulo: 'Venta Finalizada',
            estado: 'FINALIZADO',
            items: [],
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.crearPedidoEvento(actor, alcanceGlobal, {
          eventoId: 1,
          compradorNombre: 'Marta Pérez',
          items: [{ itemId: 1, cantidad: 1 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('crearPedidoEvento: escribe con el alcance de eventos.editar, no con el de eventos.ver', async () => {
      // Ve eventos de todo el grupo, pero solo vende en su unidad: no puede imputar cobros a cuentas.
      const actorMixto: AuthUser = {
        sub: 30,
        dni: '30000030',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 3,
            unidadNombre: 'Tropa',
            rol: 'Educador',
            alcance: AlcanceRol.GLOBAL,
            permisos: ['eventos.ver', 'eventos.editar'],
            permisosAlcance: { 'eventos.ver': AlcanceRol.GLOBAL, 'eventos.editar': AlcanceRol.UNIDAD },
          },
        ],
      };
      const service = new TesoreriaService({
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            estado: 'PUBLICADO',
            unidadId: null,
            items: [],
          }),
        },
      } as any);

      await expect(
        service.crearPedidoEvento(actorMixto, { tipo: 'GLOBAL' }, {
          eventoId: 1,
          compradorNombre: 'Marta Pérez',
          vendedorUsuarioId: 2,
          cuentaId: 5,
          items: [{ itemId: 10, cantidad: 1 }],
        }),
      ).rejects.toThrow('Solo un usuario con alcance global puede imputar cobros a cuentas financieras');
    });

    it('crearPedidoEvento: sin eventos.editar ni caja.editar no vende con alcance de unidad', async () => {
      const actorLector: AuthUser = {
        sub: 31,
        dni: '30000031',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 3,
            unidadNombre: 'Tropa',
            rol: 'Educador',
            alcance: AlcanceRol.UNIDAD,
            permisos: ['eventos.ver'],
            permisosAlcance: { 'eventos.ver': AlcanceRol.UNIDAD },
          },
        ],
      };
      const service = new TesoreriaService({
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            estado: 'PUBLICADO',
            unidadId: null,
            items: [],
          }),
        },
      } as any);

      await expect(
        service.crearPedidoEvento(actorLector, { tipo: 'UNIDAD', unidadIds: [3], usuarioIdPropio: 31 }, {
          eventoId: 1,
          compradorNombre: 'Marta Pérez',
          vendedorUsuarioId: 2,
          items: [{ itemId: 10, cantidad: 1 }],
        }),
      ).rejects.toThrow('Solo puedes cargar pedidos a tu propio nombre');
    });

    it('crearPedidoEvento: beneficiario con alcance PROPIO puede cargar sus propias ventas', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            titulo: 'Venta de Empanadas',
            estado: 'PUBLICADO',
            rubroId: 5,
            items: [
              {
                id: 10,
                nombre: 'Docena Empanadas',
                precioVenta: '6000.00',
                costoUnitario: '3500.00',
                gananciaUnitaria: '2500.00',
                stockDisponible: 20,
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => {
          const tx = {
            pedidoEvento: {
              create: vi.fn().mockResolvedValue({ id: 50 }),
              findUnique: vi.fn().mockResolvedValue({
                id: 50,
                vendedorUsuarioId: 1,
                total: '6000.00',
              }),
            },
            ticketEvento: { create: vi.fn().mockResolvedValue({ id: 1 }) },
            itemEvento: { update: vi.fn().mockResolvedValue({}) },
          };
          return cb(tx);
        }),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.crearPedidoEvento(actor, alcancePropio, {
        eventoId: 1,
        compradorNombre: 'Tía Nora',
        vendedorUsuarioId: 1,
        items: [{ itemId: 10, cantidad: 1 }],
      });

      expect(res?.id).toBe(50);
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it('crearPedidoEvento: beneficiario con alcance PROPIO no puede asignar ventas a otro usuario', async () => {
      const mockPrisma = {} as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.crearPedidoEvento(actor, alcancePropio, {
          eventoId: 1,
          compradorNombre: 'Cliente X',
          vendedorUsuarioId: 999, // Distinto a actor.sub (1)
          items: [{ itemId: 10, cantidad: 1 }],
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('validarTicketQr: valida ticket activo y previene doble uso', async () => {
      const { generateTokenQR } = await import('../common/utils/qr-token.util.js');
      const validToken = generateTokenQR();

      const tx = {
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            id: 15,
            tokenQr: validToken,
            cantidad: 2,
            estado: 'ACTIVO',
            item: { nombre: 'Pizza Muzza' },
            pedido: {
              id: 99,
              total: 5000,
              estado: 'PENDIENTE',
              compradorNombre: 'Marta Pérez',
              evento: { titulo: 'Venta de Pizzas' },
              vendedorUsuario: { nombre: 'Lucas', apellido: 'Gómez' },
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };

      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      // Sin confirmar entrega sin pago, un pedido PENDIENTE frena antes de entregar o seleccionar
      const resPagoPend = await service.validarTicketQr(actor, alcanceGlobal, { tokenQr: validToken });
      expect(resPagoPend.ok).toBe(false);
      expect(resPagoPend.estado).toBe('PAGO_PENDIENTE');
      expect(tx.ticketEvento.updateMany).not.toHaveBeenCalled();

      // Confirmando entrega sin pago y con más de una unidad pendiente, primero se pide elegir qué se entrega
      const resSeleccion = await service.validarTicketQr(actor, alcanceGlobal, {
        tokenQr: validToken,
        confirmarEntregaSinPago: true,
      });
      expect(resSeleccion.ok).toBe(false);
      expect(resSeleccion.estado).toBe('SELECCION');
      expect(resSeleccion.vales).toEqual([
        { ticketId: 15, producto: 'Pizza Muzza', cantidad: 2, retirada: 0, pendiente: 2 },
      ]);
      expect(tx.ticketEvento.updateMany).not.toHaveBeenCalled();

      const res = await service.validarTicketQr(actor, alcanceGlobal, {
        tokenQr: validToken,
        entregas: [{ ticketId: 15, cantidad: 2 }],
        confirmarEntregaSinPago: true,
      });
      expect(res.ok).toBe(true);
      expect(res.estado).toBe('VALIDADO');
      expect(res.pedidoId).toBe(99);
      expect(res.alertaPagoPendiente).toBe(true);
      expect(res.ticket?.pedidoId).toBe(99);
      expect(res.pendiente).toBeNull();
      expect(tx.ticketEvento.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 15, estado: 'ACTIVO', cantidadRetirada: 0 },
          data: expect.objectContaining({ estado: 'UTILIZADO', cantidadRetirada: 2 }),
        }),
      );

      // Si ya fue utilizado previamente
      tx.ticketEvento.findFirst = vi.fn().mockResolvedValue({
        id: 15,
        tokenQr: validToken,
        cantidad: 2,
        estado: 'UTILIZADO',
        fechaUso: new Date(),
        item: { nombre: 'Pizza Muzza' },
        pedido: {
          compradorNombre: 'Marta Pérez',
          evento: { titulo: 'Venta de Pizzas' },
          vendedorUsuario: null,
        },
      });

      const resReuso = await service.validarTicketQr(actor, alcanceGlobal, { tokenQr: validToken });
      expect(resReuso.ok).toBe(false);
      expect(resReuso.estado).toBe('YA_UTILIZADO');

      // Token v2 vinculado a otro eventoId debe ser rechazado
      const tokenOtroEvento = generateTokenQR({ eventoId: 777, pedidoId: 99 });
      tx.ticketEvento.findFirst = vi.fn().mockResolvedValue({
        id: 15,
        pedidoId: 99,
        tokenQr: tokenOtroEvento,
        cantidad: 1,
        estado: 'ACTIVO',
        item: { nombre: 'Pizza Muzza' },
        pedido: {
          id: 99,
          eventoId: 1,
          estado: 'PAGADO',
          compradorNombre: 'Marta Pérez',
          evento: { id: 1, titulo: 'Venta de Pizzas' },
          vendedorUsuario: null,
        },
      });
      await expect(
        service.validarTicketQr(actor, alcanceGlobal, { tokenQr: tokenOtroEvento }),
      ).rejects.toThrow(/evento o pedido/i);
    });

    it('validarTicketQr: un único QR por compra permite retirar productos y unidades por partes', async () => {
      const { generateTokenQR } = await import('../common/utils/qr-token.util.js');
      const token = generateTokenQR({ eventoId: 3, pedidoId: 50 });
      const vales = [
        { id: 30, tokenQr: token, cantidad: 2, estado: 'ACTIVO', item: { nombre: 'Docena' } },
        { id: 31, tokenQr: token, cantidad: 1, estado: 'ACTIVO', item: { nombre: 'Media docena' } },
      ];
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            ...vales[0],
            pedidoId: 50,
            pedido: {
              id: 50,
              eventoId: 3,
              total: 14000,
              estado: 'PAGADO',
              compradorNombre: 'Ana',
              evento: { id: 3, titulo: 'Medialunas', estado: 'PUBLICADO' },
              vendedorUsuario: null,
              tickets: vales,
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
      const service = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any);

      const seleccion = await service.validarTicketQr(actor, alcanceGlobal, { tokenQr: token });
      expect(seleccion.estado).toBe('SELECCION');
      expect(seleccion.ticket?.detalle).toBe('2x Docena + 1x Media docena');

      // Entrega parcial: 1 de las 2 docenas; la media docena queda pendiente
      const res = await service.validarTicketQr(actor, alcanceGlobal, {
        tokenQr: token,
        entregas: [{ ticketId: 30, cantidad: 1 }],
      });
      expect(res.ok).toBe(true);
      expect(res.ticket?.detalle).toBe('1x Docena');
      expect(res.pendiente).toBe('1x Docena + 1x Media docena');
      expect(res.mensaje).toContain('Queda por retirar: 1x Docena + 1x Media docena');
      expect(tx.ticketEvento.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.ticketEvento.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 30, estado: 'ACTIVO', cantidadRetirada: 0 },
          data: expect.objectContaining({ cantidadRetirada: 1, estado: 'ACTIVO' }),
        }),
      );

      // No se puede entregar más de lo pendiente ni productos ajenos al QR
      await expect(
        service.validarTicketQr(actor, alcanceGlobal, { tokenQr: token, entregas: [{ ticketId: 31, cantidad: 2 }] }),
      ).rejects.toThrow(/Solo quedan 1/);
      await expect(
        service.validarTicketQr(actor, alcanceGlobal, { tokenQr: token, entregas: [{ ticketId: 999, cantidad: 1 }] }),
      ).rejects.toThrow(/no corresponde/);

      // Si otro dispositivo lo modificó en el medio, se rechaza y se revierte
      tx.ticketEvento.updateMany = vi.fn().mockResolvedValue({ count: 0 });
      await expect(
        service.validarTicketQr(actor, alcanceGlobal, { tokenQr: token, entregas: [{ ticketId: 31, cantidad: 1 }] }),
      ).rejects.toThrow(/otro dispositivo/);
    });

    it('validarTicketQr: con una sola unidad pendiente entrega directo sin pedir selección', async () => {
      const { generateTokenQR } = await import('../common/utils/qr-token.util.js');
      const token = generateTokenQR({ eventoId: 3, pedidoId: 51 });
      const vales = [
        { id: 40, tokenQr: token, cantidad: 2, cantidadRetirada: 2, estado: 'UTILIZADO', item: { nombre: 'Docena' } },
        { id: 41, tokenQr: token, cantidad: 3, cantidadRetirada: 2, estado: 'ACTIVO', item: { nombre: 'Empanada' } },
      ];
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            ...vales[0],
            pedidoId: 51,
            pedido: {
              id: 51,
              eventoId: 3,
              total: 9000,
              estado: 'PAGADO',
              compradorNombre: 'Ana',
              evento: { id: 3, titulo: 'Medialunas', estado: 'PUBLICADO' },
              vendedorUsuario: null,
              tickets: vales,
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
      const service = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any);

      const res = await service.validarTicketQr(actor, alcanceGlobal, { tokenQr: token });
      expect(res.estado).toBe('VALIDADO');
      expect(res.ticket?.detalle).toBe('1x Empanada');
      expect(res.pendiente).toBeNull();
      expect(tx.ticketEvento.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 41, estado: 'ACTIVO', cantidadRetirada: 2 },
          data: expect.objectContaining({ cantidadRetirada: 3, estado: 'UTILIZADO' }),
        }),
      );
    });

    it('acreditarGananciasEvento: incrementa saldoAFavor del scout vendedor para pedidos retirados', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            pedidos: [
              {
                id: 101,
                vendedorUsuarioId: 5,
                totalGanancia: '4000.00',
                gananciaAcreditada: false,
                tickets: [{ id: 1, estado: 'UTILIZADO' }],
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => {
          const tx = {
            usuario: { update: vi.fn().mockResolvedValue({}) },
            pedidoEvento: { update: vi.fn().mockResolvedValue({}) },
          };
          return cb(tx);
        }),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.acreditarGananciasEvento(actor, alcanceGlobal, {
        eventoId: 1,
        soloRetirados: true,
      });

      expect(res.pedidosAcreditados).toBe(1);
      expect(res.totalGananciaAcreditada).toBe(4000);
      expect(mockPrisma.evento.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          include: expect.objectContaining({
            pedidos: expect.objectContaining({
              where: expect.objectContaining({
                estado: 'PAGADO',
              }),
            }),
          }),
        }),
      );
    });

    it('acreditarGananciasEvento: liquida y acredita pedidos con ganancia igual a cero', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            pedidos: [
              {
                id: 102,
                vendedorUsuarioId: 5,
                totalGanancia: '0.00',
                gananciaAcreditada: false,
                tickets: [{ id: 2, estado: 'UTILIZADO' }],
              },
            ],
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => {
          const tx = {
            usuario: { update: vi.fn().mockResolvedValue({}) },
            pedidoEvento: { update: vi.fn().mockResolvedValue({}) },
          };
          return cb(tx);
        }),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.acreditarGananciasEvento(actor, alcanceGlobal, {
        eventoId: 1,
        soloRetirados: true,
      });

      expect(res.pedidosAcreditados).toBe(1);
      expect(res.totalGananciaAcreditada).toBe(0);
    });

    it('actualizarPedidoEvento: rechaza modificar productos de un pedido cuyos tickets ya fueron utilizados', async () => {
      const mockPrisma = {
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 200,
            vendedorUsuarioId: 1,
            tickets: [{ id: 1, estado: 'UTILIZADO' }],
            detalles: [],
            evento: { items: [] },
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.actualizarPedidoEvento(actor, alcanceGlobal, 200, {
          items: [{ itemId: 1, cantidad: 2 }],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('actualizarPedidoEvento: rechaza pedidos cancelados y cambios de ítems en eventos finalizados, pero permite cobrar pendiente como GLOBAL', async () => {
      const findUnique = vi.fn();
      const update = vi.fn().mockResolvedValue({ id: 200, estado: 'PAGADO', total: '1000.00', totalGanancia: '400.00', detalles: [], tickets: [] });
      const mockPrisma = {
        pedidoEvento: { findUnique, update },
        movimientoFinanciero: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: 1 }) },
        cuentaFinanciera: { findUnique: vi.fn().mockResolvedValue({ id: 5, tipo: 'CAJA_EFECTIVO', activa: true }) },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      findUnique.mockResolvedValueOnce({
        id: 200,
        estado: 'CANCELADO',
        tickets: [],
        detalles: [],
        evento: { estado: 'PUBLICADO', items: [] },
      });
      await expect(
        service.actualizarPedidoEvento(actor, alcanceGlobal, 200, { observaciones: 'x' }),
      ).rejects.toThrow('cancelado');

      findUnique.mockResolvedValueOnce({
        id: 200,
        estado: 'PENDIENTE',
        compradorNombre: 'Juan',
        tickets: [],
        detalles: [{ itemId: 1, cantidad: 1 }],
        evento: { estado: 'FINALIZADO', items: [] },
      });
      await expect(
        service.actualizarPedidoEvento(actor, alcanceGlobal, 200, { items: [{ itemId: 1, cantidad: 2 }] }),
      ).rejects.toThrow('finalizado');

      findUnique.mockResolvedValueOnce({
        id: 200,
        estado: 'PENDIENTE',
        compradorNombre: 'Juan',
        total: '1000.00',
        totalGanancia: '400.00',
        metodoPago: 'EFECTIVO',
        cuentaId: null,
        tickets: [],
        detalles: [{ itemId: 1, cantidad: 1 }],
        evento: { id: 1, titulo: 'Venta', estado: 'FINALIZADO', items: [] },
      });
      const resCobro = await service.actualizarPedidoEvento(actor, alcanceGlobal, 200, {
        cuentaId: 5,
        metodoPago: 'EFECTIVO',
      });
      expect(resCobro.estado).toBe('PAGADO');
    });

    it('obtenerMisPedidos y obtenerMisTickets no devuelven el costo ni el stock del grupo', async () => {
      const mockPrisma = {
        pedidoEvento: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 1,
              total: 1000,
              totalGanancia: 400,
              evento: { id: 1, items: [{ id: 5, nombre: 'Pizza', precioUnitario: 1000, costoUnitario: 600, gananciaUnitaria: 400, stockTotal: 50 }] },
              detalles: [{ itemId: 5, cantidad: 1, gananciaUnitaria: 400, item: { id: 5, costoUnitario: 600 } }],
              tickets: [],
            },
          ]),
        },
        ticketEvento: {
          findMany: vi.fn().mockResolvedValue([{ id: 1, item: { id: 5, nombre: 'Pizza', costoUnitario: 600, gananciaUnitaria: 400 } }]),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);
      const pedidos = await service.obtenerMisPedidos(actor);
      const tickets = await service.obtenerMisTickets(actor);
      const texto = JSON.stringify([pedidos, tickets]);
      expect(texto).not.toMatch(/costoUnitario|stockTotal/);
      // La ganancia es de la familia y la app se la muestra.
      expect(texto).toContain('totalGanancia');
      expect(texto).toContain('Pizza');
    });

    it('actualizarPedidoEvento: permite cobrar un pedido pendiente cuyos tickets ya fueron utilizados', async () => {
      const tx = {
        movimientoFinanciero: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 999 }),
        },
        pedidoEvento: {
          update: vi.fn().mockResolvedValue({
            id: 200,
            estado: 'PAGADO',
            cuentaId: 10,
            metodoPago: 'EFECTIVO',
          }),
        },
      };

      const mockPrisma = {
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 200,
            vendedorUsuarioId: 1,
            total: 5000,
            totalGanancia: 1500,
            estado: 'PENDIENTE',
            tickets: [{ id: 1, estado: 'UTILIZADO' }],
            detalles: [],
            evento: { id: 1, titulo: 'Venta Empanadas', items: [] },
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.actualizarPedidoEvento(actor, alcanceGlobal, 200, {
        cuentaId: 10,
        metodoPago: 'EFECTIVO',
      });

      expect(res.estado).toBe('PAGADO');
      expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cuentaId: 10,
            montoIngreso: new Prisma.Decimal('5000.00'),
            pedidoEventoId: 200,
          }),
        }),
      );
      expect(tx.pedidoEvento.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 200 },
          data: expect.objectContaining({
            estado: 'PAGADO',
            cuentaId: 10,
            metodoPago: 'EFECTIVO',
          }),
        }),
      );
    });

    it('actualizarPedidoEvento: si se envían los mismos items que ya tenía un pedido con tickets utilizados, no rechaza y actualiza el pago', async () => {
      const tx = {
        movimientoFinanciero: {
          findFirst: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 999 }),
        },
        pedidoEvento: {
          update: vi.fn().mockResolvedValue({
            id: 200,
            estado: 'PAGADO',
            cuentaId: 10,
            metodoPago: 'EFECTIVO',
          }),
        },
      };

      const mockPrisma = {
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 200,
            vendedorUsuarioId: 1,
            total: 5000,
            totalGanancia: 1500,
            estado: 'PENDIENTE',
            tickets: [{ id: 1, estado: 'UTILIZADO' }],
            detalles: [{ itemId: 1, cantidad: 2 }],
            evento: { id: 1, titulo: 'Venta Empanadas', items: [] },
          }),
        },
        $transaction: vi.fn().mockImplementation(async (cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.actualizarPedidoEvento(actor, alcanceGlobal, 200, {
        cuentaId: 10,
        metodoPago: 'EFECTIVO',
        items: [{ itemId: 1, cantidad: 2 }],
      });

      expect(res.estado).toBe('PAGADO');
    });

    it('actualizarPedidoEvento: rechaza si el alcance es PROPIO y no le pertenece', async () => {
      const mockPrisma = {
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 201,
            vendedorUsuarioId: 99,
            registradoPorUsuarioId: 99,
            tickets: [{ id: 1, estado: 'ACTIVO' }],
            detalles: [],
            evento: { items: [] },
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.actualizarPedidoEvento({ sub: 5 } as any, alcancePropio, 201, { compradorNombre: 'Intento' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('eliminarEvento: rechaza si el alcance es PROPIO', async () => {
      const service = new TesoreriaService({
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            estado: 'PUBLICADO',
            unidadId: null,
            items: [],
          }),
        },
      } as any);
      await expect(service.eliminarEvento(alcancePropio, 1)).rejects.toThrow(ForbiddenException);
    });

    it('eliminarEvento: lanza NotFoundException si no existe', async () => {
      const mockPrisma = {
        evento: { findUnique: vi.fn().mockResolvedValue(null) },
      } as any;
      const service = new TesoreriaService(mockPrisma);
      await expect(service.eliminarEvento(alcanceGlobal, 999)).rejects.toThrow(NotFoundException);
    });

    it('eliminarEvento: rechaza si tiene pedidos con ganancias liquidadas', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            pedidos: [{ id: 10, gananciaAcreditada: true, tickets: [] }],
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);
      await expect(service.eliminarEvento(alcanceGlobal, 1)).rejects.toThrow(BadRequestException);
    });

    it('eliminarEvento: rechaza si tiene tickets utilizados', async () => {
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            pedidos: [{ id: 10, gananciaAcreditada: false, tickets: [{ id: 1, estado: 'UTILIZADO' }] }],
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);
      await expect(service.eliminarEvento(alcanceGlobal, 1)).rejects.toThrow(BadRequestException);
    });

    it('eliminarEvento: elimina evento y relaciones en transaccion si no tiene vales utilizados ni ganancias liquidadas', async () => {
      const tx = {
        movimientoFinanciero: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        ticketEvento: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        detallePedidoEvento: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        pedidoEvento: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
        itemEvento: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
        evento: { delete: vi.fn().mockResolvedValue({ id: 1, titulo: 'Bono Contribución' }) },
      };
      const mockPrisma = {
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            titulo: 'Bono Contribución',
            pedidos: [{ id: 10, gananciaAcreditada: false, tickets: [{ id: 1, estado: 'ACTIVO' }] }],
          }),
        },
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any;
      const service = new TesoreriaService(mockPrisma);
      const res = await service.eliminarEvento(alcanceGlobal, 1);
      expect(res.id).toBe(1);
      expect(tx.evento.delete).toHaveBeenCalledWith({ where: { id: 1 } });
    });

    it('obtenerMisPedidos: consulta solo pedidos donde el usuario es vendedor', async () => {
      const mockPrisma = {
        pedidoEvento: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, compradorNombre: 'Tía Marta', total: '5000.00' },
          ]),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const pedidos = await service.obtenerMisPedidos({ sub: 10 } as any);
      expect(pedidos).toHaveLength(1);
      expect(mockPrisma.pedidoEvento.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { vendedorUsuarioId: 10 },
        }),
      );
    });

    it('sincronizarCuotasMiembroActivoEnTx: Prevalencia de Protagonista ante rol dual (Protagonista + Educador)', async () => {
      const txMock = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 20,
            activo: true,
            grupoFamiliar: null,
            asignaciones: [
              { unidadId: 1, rol: { tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: 'PROPIO' } },
              { unidadId: 2, rol: { tipoMiembro: 'EDUCADOR', alcancePorDefecto: 'GLOBAL' } },
            ],
            cargos: [],
          }),
        },
        conceptoCuota: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 101,
              cicloAnio: 2026,
              destinatarioTipo: 'EDUCADORES',
              esParaEducadores: true,
              planCuotaMensualId: 1,
              mes: 4,
              montoBase: '5000.00',
              excepcionesJson: [],
            },
            {
              id: 102,
              cicloAnio: 2026,
              destinatarioTipo: 'PROTAGONISTAS',
              esParaEducadores: false,
              planCuotaMensualId: 1,
              mes: 4,
              montoBase: '8000.00',
              excepcionesJson: [],
            },
          ]),
        },
        cargoMiembro: {
          create: vi.fn().mockResolvedValue({ id: 1 }),
        },
      } as any;

      const service = new TesoreriaService({
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            estado: 'PUBLICADO',
            unidadId: null,
            items: [],
          }),
        },
      } as any);
      await service.sincronizarCuotasMiembroActivoEnTx(txMock, 20, 4, 2026);

      // Debería haberse creado cargo para el concepto 102 (Protagonistas) pero NO para el 101 (Educadores)
      expect(txMock.cargoMiembro.create).toHaveBeenCalledTimes(1);
      expect(txMock.cargoMiembro.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            conceptoId: 102,
            usuarioId: 20,
          }),
        }),
      );
    });
  });

  describe('Hardening Crítico P0 (Seguridad y Concurrencia)', () => {
    const alcanceUnidad: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1] };

    it('P0-2: listarEventos y obtenerEventoPorId ocultan costos internos y borradores a alcance PROPIO', async () => {
      const mockPrisma = {
        evento: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 1,
              titulo: 'Rifa',
              estado: 'PUBLICADO',
              cuentaId: 9,
              cuenta: { id: 9, nombre: 'Caja', tipo: 'CAJA_EFECTIVO' },
              items: [{ id: 10, nombre: 'Número', precioVenta: '1000', costoUnitario: '200', gananciaUnitaria: '800', stockTotal: 100, stockDisponible: 80 }],
              pedidos: [{ id: 1, total: '5000', totalGanancia: '4000', estado: 'PAGADO', tickets: [] }],
            },
          ]),
          findUnique: vi.fn().mockResolvedValue({
            id: 2,
            titulo: 'Borrador secreto',
            estado: 'BORRADOR',
            items: [],
            pedidos: [],
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const list = await service.listarEventos(alcancePropio);
      expect(list[0].cuenta).toBeNull();
      expect((list[0] as any).metricas).toBeUndefined();
      expect((list[0].items[0] as any).costoUnitario).toBeUndefined();
      expect((list[0].items[0] as any).stockTotal).toBeUndefined();
      expect((list[0].items[0] as any).gananciaUnitaria).toBe('800');

      await expect(service.obtenerEventoPorId(alcancePropio, 2)).rejects.toThrow(NotFoundException);
    });

    it('P0-2: bloquear modificar/eliminar pedidos PAGADO sin permiso de gestión y validarTicketQr en evento BORRADOR o alcance PROPIO (permite FINALIZADO)', async () => {
      const mockPrisma = {
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 10,
            vendedorUsuarioId: 1,
            registradoPorUsuarioId: 1,
            estado: 'PAGADO',
            tickets: [],
            detalles: [],
            evento: { items: [] },
          }),
        },
      } as any;
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.actualizarPedidoEvento({ sub: 1 } as any, alcancePropio, 10, { compradorNombre: 'Cambio' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.eliminarPedidoEvento({ sub: 1 } as any, alcancePropio, 10),
      ).rejects.toThrow(ForbiddenException);

      const { generateTokenQR } = await import('../common/utils/qr-token.util.js');
      const token = generateTokenQR();

      await expect(
        service.validarTicketQr({ sub: 1 } as any, alcancePropio, { tokenQr: token }),
      ).rejects.toThrow(ForbiddenException);

      const txBorrador = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            id: 20,
            pedidoId: 10,
            tokenQr: token,
            estado: 'ACTIVO',
            item: { nombre: 'Pizza' },
            pedido: {
              id: 10,
              estado: 'PAGADO',
              evento: { titulo: 'Venta', estado: 'BORRADOR' },
              vendedorUsuario: null,
            },
          }),
        },
      };
      const serviceBorrador = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(txBorrador)),
      } as any);
      const actorValidador = {
        sub: 10,
        dni: '10000010',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Jefatura',
            rol: 'Tesorero',
            alcance: 'GLOBAL',
            permisos: ['eventos.editar', 'eventos.editar'],
          },
        ],
      } as any;
      const qrRes = await serviceBorrador.validarTicketQr(actorValidador, alcanceGlobal, { tokenQr: token });
      expect(qrRes.ok).toBe(false);
      expect(qrRes.estado).toBe('BORRADOR');

      const txFinalizado = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            id: 20,
            pedidoId: 10,
            tokenQr: token,
            cantidad: 1,
            cantidadRetirada: 0,
            estado: 'ACTIVO',
            item: { nombre: 'Pizza' },
            pedido: {
              id: 10,
              estado: 'PAGADO',
              compradorNombre: 'Ana',
              evento: { titulo: 'Venta', estado: 'FINALIZADO' },
              vendedorUsuario: null,
              tickets: [],
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
      const serviceFinalizado = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(txFinalizado)),
      } as any);
      const qrFin = await serviceFinalizado.validarTicketQr(actorValidador, alcanceGlobal, { tokenQr: token });
      expect(qrFin.ok).toBe(true);

      // Pedido PENDIENTE: frena antes de entregar si no viene confirmarEntregaSinPago
      const txPendiente = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        ticketEvento: {
          findFirst: vi.fn().mockResolvedValue({
            id: 21,
            pedidoId: 11,
            tokenQr: token,
            cantidad: 1,
            cantidadRetirada: 0,
            estado: 'ACTIVO',
            item: { nombre: 'Pizza' },
            pedido: {
              id: 11,
              estado: 'PENDIENTE',
              total: 5000,
              compradorNombre: 'Juan',
              evento: { titulo: 'Venta', estado: 'PUBLICADO' },
              vendedorUsuario: null,
              tickets: [],
            },
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
      };
      const servicePendiente = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(txPendiente)),
      } as any);
      const qrPend = await servicePendiente.validarTicketQr(actorValidador, alcanceGlobal, { tokenQr: token });
      expect(qrPend.ok).toBe(false);
      expect(qrPend.estado).toBe('PAGO_PENDIENTE');
      expect(txPendiente.ticketEvento.updateMany).not.toHaveBeenCalled();

      const qrPendConfirmado = await servicePendiente.validarTicketQr(actorValidador, alcanceGlobal, {
        tokenQr: token,
        confirmarEntregaSinPago: true,
      });
      expect(qrPendConfirmado.ok).toBe(true);
      expect(txPendiente.ticketEvento.updateMany).toHaveBeenCalled();
    });

    it('P0-4: bloquea consultas financieras sobre cuentas globales o de otras ramas y habilita caja acotada para UNIDAD', async () => {
      const service = new TesoreriaService({
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([
            { id: 10, nombre: 'Caja Manada', tipo: 'CAJA_EFECTIVO', unidadId: 1, activa: true, unidad: { id: 1, nombre: 'Manada' } },
          ]),
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Central', activa: true, unidadId: null }),
        },
        movimientoFinanciero: {
          groupBy: vi.fn().mockResolvedValue([{ cuentaId: 10, _sum: { montoIngreso: 1000, montoEgreso: 200 }, _count: { id: 2 } }]),
          aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: 1000, montoEgreso: 200 } }),
          findMany: vi.fn().mockResolvedValue([]),
        },
        rubroContable: { findMany: vi.fn().mockResolvedValue([]) },
        pago: { findMany: vi.fn().mockResolvedValue([]) },
        gasto: { findMany: vi.fn().mockResolvedValue([]) },
        $transaction: vi.fn().mockImplementation(async (cb) =>
          cb({
            cuentaFinanciera: { findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Central', activa: true, unidadId: null }) },
            rubroContable: { findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'General', tipo: 'EGRESO', activo: true, unidadId: null }) },
          }),
        ),
      } as any);

      const cuentasUnidad = await service.listarCuentasFinancieras(alcanceUnidad);
      expect(cuentasUnidad).toHaveLength(1);
      expect(cuentasUnidad[0].unidadId).toBe(1);

      const cuadroUnidad = await service.obtenerCuadroResultados(alcanceUnidad, { anio: 2026 });
      expect(cuadroUnidad.disponibilidadActual.totalDisponible).toBe(800);

      await expect(service.obtenerLibroDiario(alcanceUnidad, 1, {})).rejects.toThrow(ForbiddenException);
      await expect(
        service.registrarGasto({ sub: 1 } as any, alcanceUnidad, { cuentaId: 1, rubroId: 1, monto: 100, descripcion: 'Test' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('P0-5 & P0-7: adquiere locks FOR UPDATE para cargos/usuarios/cuentas y ejecuta eliminarIngreso en transacción', async () => {
      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        movimientoFinanciero: {
          findUnique: vi.fn().mockResolvedValue({
            id: 50,
            tipo: 'INGRESO_OTRO',
            cuentaId: 3,
            montoIngreso: '1000.00',
            rubro: { id: 1, unidadId: null },
            cuenta: { id: 3, nombre: 'Caja', activa: true },
          }),
          aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: '2000.00', montoEgreso: '0.00' } }),
          delete: vi.fn().mockResolvedValue({ id: 50 }),
        },
      };
      const mockPrisma = {
        $transaction: vi.fn().mockImplementation((cb) => cb(txMock)),
      } as any;
      const service = new TesoreriaService(mockPrisma);

      const res = await service.eliminarIngreso({ sub: 1 } as any, alcanceGlobal, 50);
      expect(res.exito).toBe(true);
      expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
      // Primero el ingreso, después la cuenta (para el chequeo de saldo).
      const sqls = txMock.$queryRaw.mock.calls.map((c: any[]) => (c[0] as Prisma.Sql).sql);
      expect(sqls).toHaveLength(2);
      expect(sqls[0]).toContain('FROM movimientos_financieros');
      expect(sqls[1]).toContain('FROM cuentas_financieras');
    });

    it('P0-6: acreditarGananciasEvento omite pedido ya reclamado concurrentemente (count === 0)', async () => {
      const txMock = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        evento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            pedidos: [
              { id: 101, vendedorUsuarioId: 5, totalGanancia: '4000.00', gananciaAcreditada: false, tickets: [{ estado: 'UTILIZADO' }] },
            ],
          }),
        },
        pedidoEvento: {
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        usuario: {
          update: vi.fn(),
        },
      };
      const service = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(txMock)),
      } as any);

      const res = await service.acreditarGananciasEvento({ sub: 1 } as any, alcanceGlobal, {
        eventoId: 1,
        soloRetirados: true,
      });

      expect(res.pedidosAcreditados).toBe(0);
      expect(res.totalGananciaAcreditada).toBe(0);
      expect(txMock.usuario.update).not.toHaveBeenCalled();
    });
  });

  describe('Hardening P1 (Validación, Concurrencia, Scope y Transacciones)', () => {
    it('P1-4: bloquea actualizarDescuentoFamilia con alcance UNIDAD si la familia incluye miembros de otra unidad', async () => {
      const service = new TesoreriaService({
        grupoFamiliar: {
          findUnique: vi.fn().mockResolvedValue({
            id: 7,
            miembros: [
              { id: 1, asignaciones: [{ unidadId: 1 }] },
              { id: 2, asignaciones: [{ unidadId: 99 }] },
            ],
          }),
        },
      } as any);

      await expect(
        service.actualizarDescuentoFamilia(
          { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 50 },
          7,
          { porcentajeDescuentoHermanos: 20 },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('P1-9 & P1-15: DTOs rechazan fechas inexistentes y costoUnitario mayor a precioVenta', () => {
      const resFecha = CrearTransferenciaSchema.safeParse({
        origenCuentaId: 1,
        destinoCuentaId: 2,
        monto: 100,
        concepto: 'Pase',
        fecha: '2026-02-30',
      });
      expect(resFecha.success).toBe(false);

      const resItem = CrearItemEventoSchema.safeParse({
        nombre: 'Pizza',
        precioVenta: 5000,
        costoUnitario: 6000,
      });
      expect(resItem.success).toBe(false);
    });

    it('P1-12 & P1-15: registrarPago sin titular ni imputaciones, anularCargo ya anulado y actualizarEvento con pedidos fallan explícitamente', async () => {
      const tx = {
        $queryRaw: vi.fn().mockResolvedValue([]),
        cargoMiembro: {
          findUnique: vi.fn().mockResolvedValue({
            id: 10,
            estado: 'ANULADO',
            montoPagado: '0',
            usuario: { id: 1, asignaciones: [] },
          }),
        },
        evento: {
          findUnique: vi.fn().mockResolvedValue({ id: 2, estado: 'PUBLICADO' }),
        },
        pedidoEvento: {
          count: vi.fn().mockResolvedValue(3),
        },
      };
      const service = new TesoreriaService({
        $transaction: vi.fn().mockImplementation((cb) => cb(tx)),
      } as any);

      await expect(
        service.registrarPago({ sub: 1 } as any, alcanceGlobal, {
          montoTotal: 1000,
          metodoPago: 'EFECTIVO',
          imputaciones: [],
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(service.anularCargo(alcanceGlobal, 10)).rejects.toThrow(ConflictException);

      await expect(
        service.actualizarEvento({ sub: 1 } as any, alcanceGlobal, 2, {
          items: [{ nombre: 'Otro', precioVenta: 1000 }],
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('Hardening P2 (Decimales, Hermanos y Clasificación de Roles)', () => {
    it('P2: CrearConceptoSchema rechaza montos con más de 2 decimales y acepta 2 decimales exactos', () => {
      const invalido = CrearConceptoSchema.safeParse({
        nombre: 'Cuota',
        montoBase: 100.123,
        cicloAnio: 2026,
      });
      expect(invalido.success).toBe(false);

      const valido = CrearConceptoSchema.safeParse({
        nombre: 'Cuota',
        montoBase: 19.99,
        cicloAnio: 2026,
      });
      expect(valido.success).toBe(true);
    });

    it('P2: vincularHermano rechaza hermano inactivo y conserva el mayor descuento al fusionar grupos', async () => {
      const mockTx: any = {
        grupoFamiliar: {
          findMany: vi.fn().mockResolvedValue([
            { id: 10, porcentajeDescuentoHermanos: 5 },
            { id: 20, porcentajeDescuentoHermanos: 15 },
          ]),
          update: vi.fn().mockResolvedValue({}),
          deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
          findUnique: vi.fn().mockResolvedValue({ id: 10, miembros: [{ id: 1 }, { id: 2 }] }),
        },
        usuario: {
          findMany: vi.fn().mockResolvedValue([]),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          update: vi.fn().mockResolvedValue({}),
        },
        cargoMiembro: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      };
      const mockPrisma: any = {
        usuario: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({ id: 1, activo: true, apellido: 'A', grupoFamiliarId: 10, datosFijosJson: {}, asignaciones: [] })
            .mockResolvedValueOnce({ id: 2, activo: false, apellido: 'A', grupoFamiliarId: 20, datosFijosJson: {}, asignaciones: [] })
            .mockResolvedValueOnce({ id: 1, activo: true, apellido: 'A', grupoFamiliarId: 10, datosFijosJson: {}, asignaciones: [] })
            .mockResolvedValueOnce({ id: 2, activo: true, apellido: 'A', grupoFamiliarId: 20, datosFijosJson: {}, asignaciones: [] }),
        },
        $transaction: vi.fn((cb: any) => cb(mockTx)),
      };

      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.vincularHermano(alcanceGlobal, { usuarioId: 1, hermanoDni: '20000000' }),
      ).rejects.toThrow(BadRequestException);

      await service.vincularHermano(alcanceGlobal, { usuarioId: 1, hermanoDni: '20000000' });
      expect(mockTx.grupoFamiliar.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 10 },
          data: expect.objectContaining({ porcentajeDescuentoHermanos: expect.anything() }),
        }),
      );
    });

    it('P2-3: generarCargos filtra por tipoMiembro en Usuario (independiente del rol de permisos)', async () => {
      const findMany = vi.fn().mockResolvedValue([]);
      const service = new TesoreriaService({
        conceptoCuota: {
          findUnique: vi.fn().mockResolvedValue({
            id: 5,
            nombre: 'Cuota Educador',
            destinatarioTipo: 'EDUCADORES',
            esParaEducadores: true,
            unidadId: null,
            excepcionesJson: [],
          }),
        },
        usuario: { findMany },
      } as any);

      const res = await service.generarCargos(alcanceGlobal, { conceptoId: 5, aplicarDescuentoFamiliar: false });
      expect(res.totalGenerados).toBe(0);
      const wherePassed = findMany.mock.calls[0][0].where;
      expect(wherePassed.tipoMiembro).toBe('EDUCADOR');
    });

    it('P1-14 & P2-5: aplicarSaldoAFavor redondea con round2, usa batch lookup y omite updates redundantes', async () => {
      const findManyCargos = vi.fn().mockResolvedValue([
        {
          id: 11,
          usuarioId: 7,
          montoFinal: '100.10',
          montoPagado: '33.40',
          estado: 'PARCIAL',
          usuario: { id: 7, grupoFamiliarId: null },
        },
      ]);
      const updateCargo = vi.fn().mockResolvedValue({});
      const mockTx: any = {
        $executeRaw: vi.fn().mockResolvedValue(1),
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 7,
            grupoFamiliarId: null,
            saldoAFavor: '100.00',
            asignaciones: [{ unidadId: 1 }],
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        cargoMiembro: {
          findMany: findManyCargos,
          update: updateCargo,
        },
        pago: {
          create: vi.fn().mockResolvedValue({ id: 99 }),
        },
      };
      const service = new TesoreriaService({
        $transaction: vi.fn((cb: any) => cb(mockTx)),
      } as any);

      const res = await service.aplicarSaldoAFavor(actor, alcanceGlobal, {
        usuarioId: 7,
        imputaciones: [{ cargoId: 11, monto: 66.7 }],
      });
      expect(res.pagoId).toBe(99);
      expect(findManyCargos).toHaveBeenCalledTimes(1);
      expect(updateCargo).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ estado: 'PAGADO' }),
        }),
      );

      // Recálculo de cargos sin cambios no dispara cargoMiembro.update (P2-5)
      const updateSinCambios = vi.fn();
      await service.recalcularCargosPendientesDeUsuariosEnTx(
        {
          usuario: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: 7,
                grupoFamiliar: null,
                cargos: [
                  {
                    id: 12,
                    estado: 'PENDIENTE',
                    montoOriginal: '1000.00',
                    montoDescuento: '0.00',
                    montoFinal: '1000.00',
                    montoPagado: '0.00',
                    concepto: {
                      destinatarioTipo: 'TODOS',
                      montoBase: '1000.00',
                      permiteDescuentoHermanos: true,
                      porcentajeDescuentoHermanos: null,
                    },
                  },
                ],
              },
            ]),
          },
          cargoMiembro: { update: updateSinCambios },
        } as any,
        [7],
      );
      expect(updateSinCambios).not.toHaveBeenCalled();
    });

    it('P1-14 & P1-20: obtenerCuadroResultados y listarEventos usan agregación SQL GROUP BY cuando $queryRaw está disponible', async () => {
      const queryRawCuadro = vi
        .fn()
        // 1. Imputaciones de pagos
        .mockResolvedValueOnce([
          {
            mes: 5,
            conceptoNombre: 'Cuota Mayo',
            conceptoTipo: 'CUOTA_MENSUAL',
            conceptoRubroId: 1,
            rubroId: 1,
            rubroNombre: 'Cuota',
            total: new Prisma.Decimal('15000.00'),
          },
        ])
        // 2. Remanentes saldo a favor
        .mockResolvedValueOnce([{ mes: 5, total: new Prisma.Decimal('2500.50') }])
        // 3. Otros ingresos + eventos
        .mockResolvedValueOnce([
          {
            mes: 5,
            movRubroId: null,
            movRubroNombre: null,
            esEvento: true,
            eventoRubroId: null,
            eventoRubroNombre: null,
            total: new Prisma.Decimal('4000.25'),
          },
        ])
        // 4. Gastos
        .mockResolvedValueOnce([
          {
            mes: 5,
            rubroId: 2,
            rubroNombre: 'Mantenimiento',
            total: new Prisma.Decimal('5000.75'),
          },
        ]);

      const mockPrismaCuadro = {
        $queryRaw: queryRawCuadro,
        rubroContable: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Cuota', tipo: 'INGRESO' },
            { id: 2, nombre: 'Mantenimiento', tipo: 'EGRESO' },
          ]),
        },
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([{ id: 1, nombre: 'Caja', tipo: 'CAJA_EFECTIVO', activa: true, createdAt: new Date() }]),
        },
        movimientoFinanciero: {
          groupBy: vi.fn().mockResolvedValue([
            { cuentaId: 1, _sum: { montoIngreso: new Prisma.Decimal('21500.75'), montoEgreso: new Prisma.Decimal('5000.75') }, _count: { id: 4 } },
          ]),
        },
        pago: { findMany: vi.fn() },
        gasto: { findMany: vi.fn() },
      } as any;

      const serviceCuadro = new TesoreriaService(mockPrismaCuadro);
      const cuadro = await serviceCuadro.obtenerCuadroResultados(alcanceGlobal, { anio: 2026 });

      expect(queryRawCuadro).toHaveBeenCalledTimes(4);
      expect(mockPrismaCuadro.pago.findMany).not.toHaveBeenCalled();
      expect(cuadro.resumen.totalIngresos).toBe(21500.75);
      expect(cuadro.resumen.totalEgresos).toBe(5000.75);
      expect(cuadro.resumen.resultadoNeto).toBe(16500);
      expect(cuadro.disponibilidadActual.totalDisponible).toBe(16500);

      // listarEventos con groupBy + SQL GROUP BY para tickets
      const queryRawEventos = vi.fn().mockResolvedValue([
        { eventoId: 10, estado: 'UTILIZADO', cantidad: 3, retirada: 3 },
        { eventoId: 10, estado: 'ACTIVO', cantidad: 1, retirada: 0 },
      ]);
      const mockPrismaEventos = {
        $queryRaw: queryRawEventos,
        evento: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 10,
              titulo: 'Locro 25 de Mayo',
              descripcion: null,
              tipo: 'RECAUDACION_PEDIDOS',
              estado: 'PUBLICADO',
              fechaEvento: new Date(),
              fechaFin: null,
              lugarEntrega: null,
              rubro: null,
              rubroId: null,
              cuenta: null,
              cuentaId: null,
              creadoPor: { id: 1, nombre: 'Admin', apellido: 'Test' },
              items: [],
            },
          ]),
        },
        pedidoEvento: {
          groupBy: vi.fn().mockResolvedValue([
            {
              eventoId: 10,
              estado: 'PAGADO',
              _count: { id: 2 },
              _sum: { total: new Prisma.Decimal('12000.00'), totalGanancia: new Prisma.Decimal('4000.00') },
            },
            {
              eventoId: 10,
              estado: 'CANCELADO',
              _count: { id: 1 },
              _sum: { total: new Prisma.Decimal('6000.00'), totalGanancia: new Prisma.Decimal('2000.00') },
            },
          ]),
        },
      } as any;

      const serviceEventos = new TesoreriaService(mockPrismaEventos);
      const listaEventos = await serviceEventos.listarEventos(alcanceGlobal);

      expect(mockPrismaEventos.evento.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ take: 200 }),
      );
      expect(listaEventos[0].metricas).toEqual({
        cantidadPedidos: 3,
        totalVenta: 12000,
        totalGanancia: 4000,
        totalTickets: 4,
        ticketsRetirados: 3,
        porcentajeRetirado: 75,
      });
    });

    it('obtenerEventoPorId devuelve las métricas del panel del evento (sin sumar cancelados)', async () => {
      const eventoDetalle = {
        id: 10,
        titulo: 'Locro 25 de Mayo',
        estado: 'PUBLICADO',
        cuenta: null,
        cuentaId: null,
        items: [],
        pedidos: [
          {
            id: 1,
            estado: 'PAGADO',
            total: new Prisma.Decimal('8000.00'),
            totalGanancia: new Prisma.Decimal('2500.50'),
            tickets: [{ cantidad: 2, cantidadRetirada: 2 }],
          },
          {
            id: 2,
            estado: 'PENDIENTE',
            total: new Prisma.Decimal('4000.00'),
            totalGanancia: new Prisma.Decimal('1500.00'),
            tickets: [{ cantidad: 2, cantidadRetirada: 1 }],
          },
          {
            id: 3,
            estado: 'CANCELADO',
            total: new Prisma.Decimal('6000.00'),
            totalGanancia: new Prisma.Decimal('2000.00'),
            tickets: [{ cantidad: 3, cantidadRetirada: 0 }],
          },
        ],
      };
      const serviceDetalle = new TesoreriaService({
        evento: { findUnique: vi.fn().mockResolvedValue(eventoDetalle) },
      } as any);

      const metricasEsperadas = {
        cantidadPedidos: 3,
        totalVenta: 12000,
        totalGanancia: 4000.5,
        totalTickets: 4,
        ticketsRetirados: 3,
        porcentajeRetirado: 75,
      };
      const global = await serviceDetalle.obtenerEventoPorId(alcanceGlobal, 10);
      expect((global as any).metricas).toEqual(metricasEsperadas);

      const unidad = await serviceDetalle.obtenerEventoPorId(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 },
        10,
      );
      expect((unidad as any).metricas).toEqual(metricasEsperadas);
    });

    it('Etapa 2 (A2 & COD-08): caja por rama UNIDAD, bloqueo de secuestro de rubros/cuentas y validaciones de cuotas', async () => {
      const alcanceManada: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 };
      const actorCobradorSinAjuste: any = {
        sub: 99,
        dni: '99111222',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Rama Manada',
            rol: 'Educador',
            alcance: 'UNIDAD',
            permisos: ['cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar'],
          },
        ],
      };

      const txMock: any = {
        cuentaFinanciera: {
          findUnique: vi.fn(),
          findFirst: vi.fn(),
        },
        rubroContable: {
          findUnique: vi.fn(),
        },
        movimientoFinanciero: {
          aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: '5000.00', montoEgreso: '0.00' } }),
          create: vi.fn().mockResolvedValue({ id: 901 }),
        },
        gasto: {
          create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 701, ...data })),
        },
      };

      const mockPrisma: any = {
        cuentaFinanciera: {
          findFirst: vi.fn().mockResolvedValue(null),
          findUnique: vi.fn(),
          create: vi.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 20, ...data })),
        },
        unidadOrganizativa: {
          findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Rama Manada', activa: true }),
        },
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({
            id: 5,
            nombre: 'Mantenimiento',
            tipo: 'EGRESO',
            activo: false,
            unidadId: null, // rubro general inactivo
          }),
        },
        conceptoCuota: {
          findUnique: vi.fn().mockResolvedValue({ id: 30, unidadId: 1, montoBase: 1000, excepciones: [] }),
        },
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 50,
            activo: true,
            asignaciones: [{ unidadId: 1 }],
          }),
        },
        pago: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        $transaction: vi.fn(async (cb: any) => cb(txMock)),
      };

      const service = new TesoreriaService(mockPrisma);

      // 1) A2: UNIDAD puede crear cuenta propia pero NO puede crear cuenta global (unidadId: null) ni de otra rama
      await expect(
        service.crearCuentaFinanciera(actorCobradorSinAjuste, alcanceManada, {
          nombre: 'Caja Global Hack',
          tipo: 'CAJA_EFECTIVO' as any,
          unidadId: null,
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.crearCuentaFinanciera(actorCobradorSinAjuste, alcanceManada, {
          nombre: 'Caja Otra Rama',
          tipo: 'CAJA_EFECTIVO' as any,
          unidadId: 2,
        }),
      ).rejects.toThrow(ForbiddenException);

      const cuentaManada = await service.crearCuentaFinanciera(actorCobradorSinAjuste, alcanceManada, {
        nombre: 'Caja Chica Manada',
        tipo: 'CAJA_EFECTIVO' as any,
      });
      expect(cuentaManada.unidadId).toBe(1);

      // 2) A2: UNIDAD puede registrar gasto en su propia cuenta usando un rubro general compartido (unidadId: null)
      txMock.cuentaFinanciera.findUnique.mockResolvedValueOnce({
        id: 20,
        nombre: 'Caja Chica Manada',
        unidadId: 1,
        activa: true,
      });
      txMock.rubroContable.findUnique.mockResolvedValueOnce({
        id: 8,
        nombre: 'Comida e Insumos',
        tipo: 'EGRESO',
        activo: true,
        unidadId: null,
      });
      const gastoManada = await service.registrarGasto(actorCobradorSinAjuste, alcanceManada, {
        cuentaId: 20,
        rubroId: 8,
        monto: 1200,
        descripcion: 'Fideos campamento',
      });
      expect(gastoManada.id).toBe(701);

      // Pero UNIDAD sigue bloqueada si el rubro es de OTRA rama
      txMock.cuentaFinanciera.findUnique.mockResolvedValueOnce({
        id: 20,
        nombre: 'Caja Chica Manada',
        unidadId: 1,
        activa: true,
      });
      txMock.rubroContable.findUnique.mockResolvedValueOnce({
        id: 9,
        nombre: 'Programa Rover',
        tipo: 'EGRESO',
        activo: true,
        unidadId: 5,
      });
      await expect(
        service.registrarGasto(actorCobradorSinAjuste, alcanceManada, {
          cuentaId: 20,
          rubroId: 9,
          monto: 500,
          descripcion: 'Rubro ajeno',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 3) A2: transferirEntreCuentas bloquea si destino está fuera de la unidad del actor
      txMock.cuentaFinanciera.findUnique
        .mockResolvedValueOnce({ id: 20, nombre: 'Caja Manada', unidadId: 1, activa: true })
        .mockResolvedValueOnce({ id: 1, nombre: 'Banco Central', unidadId: null, activa: true });
      await expect(
        service.transferirEntreCuentas(actorCobradorSinAjuste, alcanceManada, {
          origenCuentaId: 20,
          destinoCuentaId: 1,
          monto: 1000,
          concepto: 'Transferencia prohibida',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 4) A2: crearRubroContable impide secuestrar rubro general inactivo desde UNIDAD
      await expect(
        service.crearRubroContable(alcanceManada, {
          nombre: 'Mantenimiento',
          tipo: 'EGRESO' as any,
          unidadId: 1,
        }),
      ).rejects.toThrow(ConflictException);

      // 5) COD-08: generarCargoIndividual exige cobranzas.editar/caja.editar si montoDescuento > 0
      const actorPlanesSinCobranzasEditar: any = {
        sub: 98,
        dni: '98111222',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Rama Manada',
            rol: 'Gestor Planes',
            alcance: 'UNIDAD',
            permisos: ['cobranzas.ver', 'planes.ver', 'planes.editar'],
          },
        ],
      };
      await expect(
        service.generarCargoIndividual(actorPlanesSinCobranzasEditar, alcanceManada, {
          usuarioId: 50,
          monto: 2000,
          montoDescuento: 500,
          nombreConcepto: 'Beca indebida',
        }),
      ).rejects.toThrow(ForbiddenException);

      // 6) COD-08: generarCargos rechaza especificar dto.unidadId distinto de concepto.unidadId
      await expect(
        service.generarCargos({ tipo: 'GLOBAL' }, { conceptoId: 30, unidadId: 2, aplicarDescuentoFamiliar: false }),
      ).rejects.toThrow(BadRequestException);

      // 7) COD-08: listarPagos en alcance UNIDAD incluye usuarioIdPropio del actor
      await service.listarPagos(alcanceManada);
      expect(mockPrisma.pago.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: expect.arrayContaining([
                  { usuarioId: 99 },
                  { imputaciones: { some: { cargo: { usuarioId: 99 } } } },
                ]),
              },
            ],
          },
        }),
      );
    });

    it('Batch 2: trunca conceptoTexto >300, valida rubro de ingreso en crearConcepto y bloquea cargo sobre concepto de campamento', async () => {
      const { truncarConceptoTexto } = await import('./tesoreria-shared.js');
      const largo = 'x'.repeat(350);
      const truncado = truncarConceptoTexto(largo);
      expect(truncado).toHaveLength(300);
      expect(truncado.endsWith('…')).toBe(true);

      const mockPrisma: any = {
        rubroContable: {
          findUnique: vi.fn().mockResolvedValue({ id: 4, activo: true, tipo: 'EGRESO', unidadId: null }),
        },
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 50,
            activo: true,
            asignaciones: [{ unidadId: 1 }],
          }),
        },
        conceptoCuota: {
          findUnique: vi.fn().mockResolvedValue({
            id: 7,
            unidadId: null,
            destinatarioTipo: 'POR_CONFIRMACION',
          }),
        },
      };
      const service = new TesoreriaService(mockPrisma);

      await expect(
        service.crearConcepto(alcanceGlobal, {
          nombre: 'Cuota inválida',
          tipo: 'CUOTA_MENSUAL',
          montoBase: 1000,
          cicloAnio: 2026,
          rubroId: 4,
          destinatarioTipo: 'TODOS',
        } as any),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.generarCargoIndividual(
          { sub: 1, dni: '1', requiereCambioClave: false, asignaciones: [] },
          alcanceGlobal,
          { usuarioId: 50, conceptoId: 7, monto: 5000 } as any,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('Batch 2 cierre: reservas idempotencia, masking de saldos sin caja.ver, PROPIO eventos y acreditar CANCELADO', async () => {
      expect(() =>
        RegistrarPagoSchema.parse({
          usuarioId: 1,
          montoTotal: 1000,
          metodoPago: 'EFECTIVO',
          imputaciones: [],
          claveIdempotencia: 'comprobante-aprob-000001',
        }),
      ).toThrow();

      const mockPrisma: any = {
        cuentaFinanciera: {
          findMany: vi.fn().mockResolvedValue([
            { id: 1, nombre: 'Caja Central', tipo: 'CAJA_EFECTIVO', unidadId: null, activa: true },
          ]),
        },
        movimientoFinanciero: {
          groupBy: vi.fn().mockResolvedValue([
            { cuentaId: 1, _sum: { montoIngreso: 5000, montoEgreso: 1000 }, _count: { id: 4 } },
          ]),
        },
        pedidoEvento: {
          findUnique: vi.fn().mockResolvedValue({
            id: 55,
            estado: 'PENDIENTE',
            vendedorUsuarioId: 88,
            registradoPorUsuarioId: 10,
            evento: { estado: 'PUBLICADO', items: [] },
            detalles: [],
            tickets: [],
          }),
        },
        evento: {
          findUnique: vi.fn().mockResolvedValue({ id: 9, estado: 'CANCELADO', pedidos: [] }),
        },
        $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      };
      const service = new TesoreriaService(mockPrisma);

      const cuentasSinCaja = await service.listarCuentasFinancieras(alcanceGlobal, false, null);
      expect(cuentasSinCaja[0]?.saldoActual).toBeNull();
      expect(cuentasSinCaja[0]?.totalIngresos).toBeNull();

      await expect(
        service.actualizarPedidoEvento(
          { sub: 10, dni: '10', requiereCambioClave: false, asignaciones: [] },
          { tipo: 'PROPIO', usuarioId: 10 },
          55,
          { vendedorUsuarioId: 10 },
        ),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        service.acreditarGananciasEvento(
          { sub: 1, dni: '1', requiereCambioClave: false, asignaciones: [] },
          alcanceGlobal,
          { eventoId: 9, soloRetirados: false },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('permite a UNIDAD editar un cargo INDIVIDUAL creado por GLOBAL (unidadId null) pero rechaza conceptos grupales o compartidos', async () => {
      const alcanceManada: AlcanceAcceso = { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 };
      const cargoUpdate = vi.fn().mockResolvedValue({ id: 70, estado: 'PENDIENTE' });
      const conceptoUpdate = vi.fn().mockResolvedValue({ id: 80 });
      const countMock = vi.fn().mockResolvedValue(1);
      const cargoBase = {
        id: 70,
        usuarioId: 50,
        conceptoId: 80,
        montoOriginal: 3000,
        montoDescuento: 0,
        montoFinal: 3000,
        montoPagado: 0,
        estado: 'PENDIENTE',
        usuario: { id: 50, asignaciones: [{ unidadId: 1 }] },
        concepto: {
          id: 80,
          nombre: 'Uniforme',
          destinatarioTipo: 'INDIVIDUAL',
          unidadId: null,
        },
      };
      const findUniqueCargo = vi.fn().mockResolvedValue(cargoBase);
      const mockPrisma: any = {
        $transaction: vi.fn(async (cb: any) =>
          cb({
            $queryRaw: vi.fn(),
            cargoMiembro: {
              findUnique: findUniqueCargo,
              count: countMock,
              update: cargoUpdate,
            },
            conceptoCuota: { update: conceptoUpdate },
          }),
        ),
      };
      const service = new TesoreriaService(mockPrisma);

      await service.editarCargoIndividual(alcanceManada, 70, {
        montoOriginal: 3000,
        montoDescuento: 500,
        nombreConcepto: 'Uniforme con beca',
        fechaVencimiento: '2026-06-01',
      });
      expect(conceptoUpdate).toHaveBeenCalledTimes(1);
      expect(cargoUpdate).toHaveBeenCalledTimes(1);

      // Concepto compartido por más de 1 cargo => 403
      countMock.mockResolvedValueOnce(2);
      await expect(
        service.editarCargoIndividual(alcanceManada, 70, {
          montoOriginal: 3000,
          montoDescuento: 0,
          nombreConcepto: 'Cambio indebido',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Concepto grupal => 403
      findUniqueCargo.mockResolvedValueOnce({
        ...cargoBase,
        concepto: { id: 81, nombre: 'Mensual', destinatarioTipo: 'TODOS', unidadId: 1 },
      });
      await expect(
        service.editarCargoIndividual(alcanceManada, 70, {
          montoOriginal: 3000,
          montoDescuento: 0,
          nombreConcepto: 'Cambio grupal',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Cobros puntuales multi-unidad', () => {
    it('crearConcepto con múltiples unidadesIds persiste unidadId null y sincroniza cargos solo en esas ramas', async () => {
      const findManyUnidades = vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]);
      const findManyUsuarios = vi.fn().mockResolvedValue([
        { id: 101, grupoFamiliar: null, fechaIngreso: null },
        { id: 102, grupoFamiliar: null, fechaIngreso: null },
      ]);
      const createConcepto = vi.fn().mockImplementation(async ({ data }: any) => ({
        id: 500,
        ...data,
        unidad: null,
        unidadId: null,
        excepciones: [],
        unidades: [
          { unidadId: 1, unidad: { id: 1, nombre: 'Manada' } },
          { unidadId: 2, unidad: { id: 2, nombre: 'Tropa' } },
        ],
      }));
      const createManyCargos = vi.fn().mockResolvedValue({ count: 2 });

      const mockPrisma: any = {
        unidadOrganizativa: { findMany: findManyUnidades },
        conceptoCuotaUnidad: {
          findMany: vi.fn().mockResolvedValue([]),
          deleteMany: vi.fn(),
          createMany: vi.fn(),
        },
        conceptoCuota: { create: createConcepto },
        cargoMiembro: {
          findMany: vi.fn().mockResolvedValue([]),
          createMany: createManyCargos,
        },
        usuario: { findMany: findManyUsuarios },
        $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      };

      const service = new TesoreriaService(mockPrisma);
      const res: any = await service.crearConcepto(
        { tipo: 'GLOBAL' },
        {
          nombre: 'Insumos Manada y Tropa',
          tipo: 'MATERIALES',
          montoBase: 5000,
          cicloAnio: 2026,
          unidadesIds: [1, 2],
          destinatarioTipo: 'PROTAGONISTAS',
          generarCargosInmediatos: true,
        },
      );

      expect(res.unidadesIds).toEqual([1, 2]);
      expect(res.unidades).toEqual([
        { id: 1, nombre: 'Manada' },
        { id: 2, nombre: 'Tropa' },
      ]);
      expect(createConcepto).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            unidades: { create: [{ unidadId: 1 }, { unidadId: 2 }] },
          }),
        }),
      );
      expect(findManyUsuarios).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            asignaciones: { some: { activo: true, unidadId: { in: [1, 2] } } },
          }),
        }),
      );
      expect(createManyCargos).toHaveBeenCalledTimes(1);
    });

    it('perfil UNIDAD que solo cubre 1 de 2 ramas no puede editar ni eliminar el cobro compartido', async () => {
      const mockPrisma: any = {
        conceptoCuotaUnidad: {
          findMany: vi.fn(),
          deleteMany: vi.fn(),
          createMany: vi.fn(),
        },
        conceptoCuota: {
          findUnique: vi.fn().mockResolvedValue({
            id: 501,
            nombre: 'Cobro compartido',
            unidadId: null,
            destinatarioTipo: 'PROTAGONISTAS',
            unidades: [{ unidadId: 1 }, { unidadId: 2 }],
            _count: { cargos: 0 },
          }),
        },
      };

      const service = new TesoreriaService(mockPrisma);
      const alcanceSoloManada = { tipo: 'UNIDAD' as const, unidadIds: [1], usuarioIdPropio: 9 };

      await expect(
        service.editarConcepto(alcanceSoloManada, 501, { nombre: 'Otro nombre' }),
      ).rejects.toThrow(ForbiddenException);

      await expect(service.eliminarConcepto(alcanceSoloManada, 501)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('editarConcepto quitando una rama libera pagos de esa rama a saldoAFavor y borra su cargo', async () => {
      const findUniqueConcepto = vi.fn().mockResolvedValue({
        id: 502,
        nombre: 'Materiales',
        tipo: 'MATERIALES',
        montoBase: 4000,
        cicloAnio: 2026,
        unidadId: null,
        rubroId: null,
        destinatarioTipo: 'PROTAGONISTAS',
        permiteDescuentoHermanos: false,
        porcentajeDescuentoHermanos: null,
        unidades: [{ unidadId: 1 }, { unidadId: 2 }],
      });
      const updateConcepto = vi.fn().mockResolvedValue({
        id: 502,
        nombre: 'Materiales',
        tipo: 'MATERIALES',
        montoBase: 4000,
        cicloAnio: 2026,
        unidadId: 1,
        destinatarioTipo: 'PROTAGONISTAS',
        permiteDescuentoHermanos: false,
        porcentajeDescuentoHermanos: null,
        excepciones: [],
        unidades: [{ unidadId: 1, unidad: { id: 1, nombre: 'Manada' } }],
      });
      const cargoDelete = vi.fn().mockResolvedValue({});
      const usuarioUpdate = vi.fn().mockResolvedValue({});
      const conceptoCuotaUnidadDeleteMany = vi.fn().mockResolvedValue({ count: 2 });
      const conceptoCuotaUnidadCreateMany = vi.fn().mockResolvedValue({ count: 1 });

      const mockPrisma: any = {
        unidadOrganizativa: { findMany: vi.fn().mockResolvedValue([{ id: 1 }]) },
        conceptoCuotaUnidad: {
          deleteMany: conceptoCuotaUnidadDeleteMany,
          createMany: conceptoCuotaUnidadCreateMany,
        },
        conceptoCuota: {
          findUnique: findUniqueConcepto,
          update: updateConcepto,
        },
        usuario: {
          // Solo quedan candidatos de la unidad 1 (usuario 101); el 202 de la unidad 2 queda afuera
          findMany: vi.fn().mockResolvedValue([
            { id: 101, grupoFamiliar: null, fechaIngreso: null },
          ]),
          update: usuarioUpdate,
        },
        cargoMiembro: {
          findMany: vi.fn().mockResolvedValue([
            {
              id: 901,
              usuarioId: 101,
              montoOriginal: 4000,
              montoDescuento: 0,
              montoFinal: 4000,
              montoPagado: 0,
              estado: 'PENDIENTE',
              montoManual: false,
            },
            {
              id: 902,
              usuarioId: 202,
              montoOriginal: 4000,
              montoDescuento: 0,
              montoFinal: 4000,
              montoPagado: 1500,
              estado: 'PARCIAL',
              montoManual: false,
            },
          ]),
          delete: cargoDelete,
          update: vi.fn(),
        },
        pagoImputacion: {
          findMany: vi.fn().mockResolvedValue([]),
        },
        $transaction: vi.fn(async (cb: any) => cb(mockPrisma)),
      };

      const service = new TesoreriaService(mockPrisma);
      const res: any = await service.editarConcepto(
        { tipo: 'GLOBAL' },
        502,
        { unidadesIds: [1], sincronizarCargos: true },
      );

      expect(res.unidadesIds).toEqual([1]);
      expect(conceptoCuotaUnidadDeleteMany).toHaveBeenCalledWith({ where: { conceptoId: 502 } });
      expect(conceptoCuotaUnidadCreateMany).toHaveBeenCalledWith({
        data: [{ conceptoId: 502, unidadId: 1 }],
        skipDuplicates: true,
      });
      expect(usuarioUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 202 },
          data: expect.objectContaining({ saldoAFavor: expect.anything() }),
        }),
      );
      expect(cargoDelete).toHaveBeenCalledWith({ where: { id: 902 } });
    });
  });

  describe('Bloque 1.1: Grupo Familiar con Cooperadora / Adulto Responsable y familias multi-rama', () => {
    it('no aplica descuento de hermanos con 1 protagonista + 1 adulto responsable y sí con 2+ protagonistas solo a protagonistas', () => {
      const familiaUnHijoYPadre = {
        porcentajeDescuentoHermanos: 20,
        miembros: [
          { id: 1, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA' as const },
          { id: 2, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE' as const },
        ],
      };
      expect(contarProtagonistasActivosEnFamilia(familiaUnHijoYPadre.miembros)).toBe(1);

      const calcHijoUnico = prepararGrupoFamiliarCalculo(
        familiaUnHijoYPadre.miembros[0],
        familiaUnHijoYPadre,
      );
      const montoHijoUnico = calcularMontosCargo(10000, true, null, calcHijoUnico.grupoCalculo, calcHijoUnico.aplicaDescuentoAlMiembro);
      expect(Number(montoHijoUnico.montoDescuento)).toBe(0);
      expect(Number(montoHijoUnico.montoFinal)).toBe(10000);

      const familiaDosHijosYPadre = {
        porcentajeDescuentoHermanos: 20,
        miembros: [
          { id: 1, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA' as const },
          { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA' as const },
          { id: 3, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE' as const },
        ],
      };
      expect(contarProtagonistasActivosEnFamilia(familiaDosHijosYPadre.miembros)).toBe(2);

      const calcHijo = prepararGrupoFamiliarCalculo(
        familiaDosHijosYPadre.miembros[0],
        familiaDosHijosYPadre,
      );
      const montoHijo = calcularMontosCargo(10000, true, null, calcHijo.grupoCalculo, calcHijo.aplicaDescuentoAlMiembro);
      expect(Number(montoHijo.montoDescuento)).toBe(2000);
      expect(Number(montoHijo.montoFinal)).toBe(8000);

      const calcPadre = prepararGrupoFamiliarCalculo(
        familiaDosHijosYPadre.miembros[2],
        familiaDosHijosYPadre,
      );
      const montoPadre = calcularMontosCargo(10000, true, null, calcPadre.grupoCalculo, calcPadre.aplicaDescuentoAlMiembro);
      expect(Number(montoPadre.montoDescuento)).toBe(0);
      expect(Number(montoPadre.montoFinal)).toBe(10000);
    });

    it('vincularHermano permite a alcance UNIDAD vincular protagonista propio con adulto de SIN_RAMA_APOYO (Cooperadora) sin copiar datosFijosJson', async () => {
      const updateUsuario = vi.fn().mockResolvedValue({});
      const mockTx: any = {
        grupoFamiliar: {
          create: vi.fn().mockResolvedValue({ id: 55 }),
          findUnique: vi.fn().mockResolvedValue({ id: 55, miembros: [{ id: 10 }, { id: 20 }] }),
        },
        usuario: {
          findMany: vi.fn().mockResolvedValue([]),
          update: updateUsuario,
        },
        cargoMiembro: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      };
      const mockPrisma: any = {
        usuario: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({
              id: 10,
              activo: true,
              apellido: 'Gómez',
              tipoMiembro: 'PROTAGONISTA',
              vinculoFamiliar: null,
              grupoFamiliarId: null,
              datosFijosJson: { domicilio: 'Calle Uno 123' },
              asignaciones: [{ unidadId: 1 }],
            })
            .mockResolvedValueOnce({
              id: 20,
              activo: true,
              apellido: 'Gómez',
              tipoMiembro: 'EDUCADOR',
              vinculoFamiliar: null,
              grupoFamiliarId: null,
              datosFijosJson: { madre_telefono: '3519999999' },
              asignaciones: [
                {
                  unidadId: 9,
                  unidad: { id: 9, tipo: 'SIN_RAMA_APOYO' },
                  rol: { alcancePorDefecto: 'UNIDAD', tipoMiembro: 'EDUCADOR', permisos: [] },
                },
              ],
            }),
        },
        $transaction: vi.fn((cb: any) => cb(mockTx)),
      };

      const service = new TesoreriaService(mockPrisma);
      await service.vincularHermano(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 },
        {
          usuarioId: 10,
          hermanoDni: '20111222',
          vinculoUsuario: 'PROTAGONISTA',
          vinculoHermano: 'ADULTO_RESPONSABLE',
        },
      );

      expect(updateUsuario).toHaveBeenNthCalledWith(1, {
        where: { id: 10 },
        data: {
          grupoFamiliarId: 55,
          vinculoFamiliar: 'PROTAGONISTA',
          datosFijosJson: { domicilio: 'Calle Uno 123' },
        },
      });
      expect(updateUsuario).toHaveBeenNthCalledWith(2, {
        where: { id: 20 },
        data: {
          grupoFamiliarId: 55,
          vinculoFamiliar: 'ADULTO_RESPONSABLE',
          datosFijosJson: { madre_telefono: '3519999999' },
        },
      });
    });

    it('desvincularHermano permite a UNIDAD desvincular adulto responsable en familia multi-rama, pero bloquea si quitaría descuento de otro hermano fuera de alcance', async () => {
      const mockTx: any = {
        usuario: {
          update: vi.fn().mockResolvedValue({}),
          findMany: vi.fn().mockResolvedValue([
            { id: 2, cargos: [] },
            { id: 3, cargos: [] },
          ]),
        },
        cargoMiembro: { findMany: vi.fn().mockResolvedValue([]) },
        grupoFamiliar: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      };

      // Caso 1: adulto responsable en familia multi-rama con 20% descuento -> PERMITIDO
      const serviceAdulto = new TesoreriaService({
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            tipoMiembro: 'EDUCADOR',
            vinculoFamiliar: 'ADULTO_RESPONSABLE',
            grupoFamiliarId: 7,
            grupoFamiliar: { porcentajeDescuentoHermanos: '20.00' },
            asignaciones: [{ unidadId: 1 }],
          }),
          findMany: vi.fn().mockResolvedValue([
            { id: 1, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE', asignaciones: [{ unidadId: 1 }] },
            { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', asignaciones: [{ unidadId: 2 }] },
            { id: 3, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', asignaciones: [{ unidadId: 3 }] },
          ]),
        },
        $transaction: vi.fn((cb: any) => cb(mockTx)),
      } as any);

      const resAdulto = await serviceAdulto.desvincularHermano(
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 },
        { usuarioId: 1 },
      );
      expect(resAdulto.grupoEliminado).toBe(false);
      expect(mockTx.usuario.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { grupoFamiliarId: null, vinculoFamiliar: null },
      });

      // Caso 2: 1 de 2 protagonistas con 20% descuento y otro hermano en otra rama -> BLOQUEADO
      const serviceProtagonista = new TesoreriaService({
        usuario: {
          findUnique: vi.fn().mockResolvedValue({
            id: 1,
            tipoMiembro: 'PROTAGONISTA',
            vinculoFamiliar: 'PROTAGONISTA',
            grupoFamiliarId: 7,
            grupoFamiliar: { porcentajeDescuentoHermanos: '20.00' },
            asignaciones: [{ unidadId: 1 }],
          }),
          findMany: vi.fn().mockResolvedValue([
            { id: 1, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', asignaciones: [{ unidadId: 1 }] },
            { id: 2, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA', asignaciones: [{ unidadId: 99 }] },
          ]),
        },
      } as any);

      await expect(
        serviceProtagonista.desvincularHermano(
          { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 99 },
          { usuarioId: 1 },
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('Eventos propios de rama (Bloque 4.1)', () => {
    it('permite a UNIDAD crear y editar evento propio de su rama usando su cuenta de rama y bloquea eventos/cuentas del grupo', async () => {
      const mockPrisma: any = {
        unidadOrganizativa: { findUnique: vi.fn().mockResolvedValue({ id: 2, activa: true }) },
        cuentaFinanciera: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({ id: 20, activa: true, unidadId: 2 })
            .mockResolvedValueOnce({ id: 1, activa: true, unidadId: null }),
        },
        evento: {
          create: vi.fn().mockResolvedValue({ id: 100, unidadId: 2, cuentaId: 20 }),
          findUnique: vi.fn().mockResolvedValue({ id: 50, unidadId: null, estado: 'PUBLICADO' }),
        },
        $transaction: vi.fn().mockImplementation((cb: any) => cb(mockPrisma)),
      };
      const service = new TesoreriaService(mockPrisma);
      const eduRama: any = {
        sub: 20,
        dni: '30111222',
        requiereCambioClave: false,
        asignaciones: [
          { unidadId: 2, unidadNombre: 'Unidad Scout', rol: 'Educador', alcance: 'UNIDAD', permisos: ['eventos.editar'] },
        ],
      };
      const alcanceUnidad: any = { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 };

      // Rechaza crear evento de grupo (unidadId: null)
      await expect(
        service.crearEvento(eduRama, alcanceUnidad, {
          titulo: 'Rifa grupo',
          tipo: 'RECAUDACION_PEDIDOS',
          fechaEvento: '2026-12-28',
          unidadId: null,
          items: [{ nombre: 'Número', precioVenta: 1000 }],
        }),
      ).rejects.toThrow(ForbiddenException);

      // Crea evento propio de rama con cuenta propia
      const creado = await service.crearEvento(eduRama, alcanceUnidad, {
        titulo: 'Pizzas Scout',
        tipo: 'RECAUDACION_PEDIDOS',
        fechaEvento: '2026-12-28',
        unidadId: 2,
        cuentaId: 20,
        items: [{ nombre: 'Pizza', precioVenta: 5000 }],
      });
      expect(creado.unidadId).toBe(2);

      // Rechaza usar cuenta general del grupo desde UNIDAD
      await expect(
        service.crearEvento(eduRama, alcanceUnidad, {
          titulo: 'Pizzas Scout 2',
          tipo: 'RECAUDACION_PEDIDOS',
          fechaEvento: '2026-12-28',
          unidadId: 2,
          cuentaId: 1,
          items: [{ nombre: 'Pizza', precioVenta: 5000 }],
        }),
      ).rejects.toThrow(ForbiddenException);

      // Rechaza editar evento de grupo desde UNIDAD
      await expect(
        service.actualizarEvento(eduRama, alcanceUnidad, 50, { titulo: 'Hack' }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
