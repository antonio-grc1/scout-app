import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { TesoreriaCuotasService } from './tesoreria-cuotas.service.js';

const fechaUtc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('Mostrador de cobranzas', () => {
  it('calcula deuda vencida, cuotas próximas, saldo a favor, comprobantes y excluye aplicaciones de saldo del efectivo/total del día', async () => {
    const hoy = fechaIsoArgentinaHoy();
    const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const maniana = new Date(Date.parse(`${hoy}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

    const prisma: any = {
      usuario: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 1,
            dni: '40111222',
            nombre: 'Ana',
            apellido: 'Pérez',
            saldoAFavor: '500.25',
            grupoFamiliarId: 10,
            grupoFamiliar: { id: 10, nombreFamilia: 'Familia Pérez' },
            asignaciones: [
              {
                unidadId: 2,
                esPrincipal: true,
                unidad: { id: 2, nombre: 'Rama Lobatos' },
                rol: { id: 1, nombre: 'Protagonista' },
              },
            ],
          },
          {
            id: 2,
            dni: '40333444',
            nombre: 'Lucas',
            apellido: 'Gómez',
            saldoAFavor: '0',
            grupoFamiliarId: null,
            grupoFamiliar: null,
            asignaciones: [],
          },
        ]),
      },
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          {
            usuarioId: 1,
            montoFinal: '1000.00',
            montoPagado: '250.50',
            concepto: { fechaVencimiento: fechaUtc(ayer) },
          },
          {
            usuarioId: 1,
            montoFinal: '1500.00',
            montoPagado: '0',
            concepto: { fechaVencimiento: fechaUtc(maniana) },
          },
          {
            usuarioId: 2,
            montoFinal: '800.00',
            montoPagado: '0',
            concepto: { fechaVencimiento: null },
          },
        ]),
      },
      comprobanteTransferencia: {
        findMany: vi.fn().mockResolvedValue([{ usuarioId: 1 }, { usuarioId: 1 }]),
      },
      pago: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 101,
            fechaPago: new Date(`${hoy}T18:00:00.000Z`),
            montoTotal: '1200.50',
            metodoPago: 'EFECTIVO',
            esAplicacionSaldoAFavor: false,
            referenciaComprobante: null,
            usuario: { id: 1, nombre: 'Ana', apellido: 'Pérez', dni: '40111222' },
            registradoPor: { id: 9, nombre: 'Teso', apellido: 'Uno' },
            imputaciones: [
              {
                cargo: {
                  concepto: { nombre: 'Cuota Abril' },
                  usuario: { nombre: 'Ana', apellido: 'Pérez' },
                },
              },
            ],
          },
          {
            id: 102,
            fechaPago: new Date(`${hoy}T18:10:00.000Z`),
            montoTotal: '2300.00',
            metodoPago: 'TRANSFERENCIA',
            esAplicacionSaldoAFavor: false,
            referenciaComprobante: 'TR-99',
            usuario: { id: 2, nombre: 'Lucas', apellido: 'Gómez', dni: '40333444' },
            registradoPor: { id: 9, nombre: 'Teso', apellido: 'Uno' },
            imputaciones: [],
          },
          {
            id: 103,
            fechaPago: new Date(`${hoy}T18:20:00.000Z`),
            montoTotal: '400.00',
            metodoPago: 'OTRO',
            esAplicacionSaldoAFavor: false,
            referenciaComprobante: 'MP-1',
            usuario: { id: 2, nombre: 'Lucas', apellido: 'Gómez', dni: '40333444' },
            registradoPor: { id: 9, nombre: 'Teso', apellido: 'Uno' },
            imputaciones: [],
          },
          {
            id: 104,
            fechaPago: new Date(`${hoy}T18:30:00.000Z`),
            montoTotal: '500.00',
            metodoPago: 'EFECTIVO',
            esAplicacionSaldoAFavor: true,
            referenciaComprobante: 'APLICACION_SALDO_A_FAVOR',
            usuario: { id: 1, nombre: 'Ana', apellido: 'Pérez', dni: '40111222' },
            registradoPor: { id: 9, nombre: 'Teso', apellido: 'Uno' },
            imputaciones: [],
          },
        ]),
      },
    };

    const service = new TesoreriaCuotasService(prisma);
    const res = await service.obtenerMostradorCobranzas({ tipo: 'GLOBAL' }, {});

    expect(res.fecha).toBe(hoy);
    expect(res.miembros).toHaveLength(2);
    expect(res.miembros[0]).toMatchObject({
      id: 1,
      unidadId: 2,
      unidadNombre: 'Rama Lobatos',
      saldoAFavor: 500.25,
      deudaVencida: 749.5,
      cuotasProximas: 1500,
      cantidadCargosVencidos: 1,
      cantidadCargosProximos: 1,
      comprobantesPendientes: 2,
    });
    expect(res.miembros[1]).toMatchObject({
      id: 2,
      unidadId: null,
      unidadNombre: 'Sin sección',
      saldoAFavor: 0,
      deudaVencida: 800,
      cuotasProximas: 0,
      cantidadCargosVencidos: 1,
      cantidadCargosProximos: 0,
      comprobantesPendientes: 0,
    });

    expect(res.resumenDia.totalEfectivo).toBe(1200.5);
    expect(res.resumenDia.totalTransferencia).toBe(2300);
    expect(res.resumenDia.totalOtro).toBe(400);
    expect(res.resumenDia.totalCobrado).toBe(3900.5);
    expect(res.resumenDia.totalSaldoAFavorAplicado).toBe(500);
    expect(res.resumenDia.cantidadPagos).toBe(3);
    expect(res.resumenDia.pagos).toHaveLength(4);
    expect(res.resumenDia.pagos[3].esAplicacionSaldoAFavor).toBe(true);
    expect(res.resumenDia.pagos[0].conceptos).toEqual(['Cuota Abril']);
    expect(res.resumenDia.pagos[0].integrantes).toEqual(['Ana Pérez']);
  });

  it('incluye hermanos del mismo grupo familiar al filtrar por unidadId', async () => {
    const findManyUsuarios = vi.fn().mockResolvedValue([]);
    const prisma: any = {
      usuario: { findMany: findManyUsuarios },
      pago: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new TesoreriaCuotasService(prisma);

    await service.obtenerMostradorCobranzas({ tipo: 'GLOBAL' }, { unidadId: 2 });

    expect(findManyUsuarios).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            {
              OR: [
                { asignaciones: { some: { activo: true, unidadId: 2 } } },
                {
                  grupoFamiliar: {
                    miembros: {
                      some: {
                        activo: true,
                        asignaciones: { some: { activo: true, unidadId: 2 } },
                      },
                    },
                  },
                },
              ],
            },
          ]),
        }),
      }),
    );
  });

  it('rechaza alcance PROPIO y unidadId fuera de alcance', async () => {
    const prisma: any = {};
    const service = new TesoreriaCuotasService(prisma);

    await expect(
      service.obtenerMostradorCobranzas({ tipo: 'PROPIO', usuarioId: 5 }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.obtenerMostradorCobranzas({ tipo: 'UNIDAD', unidadIds: [2] }, { unidadId: 9 }),
    ).rejects.toThrow(ForbiddenException);
  });
});
