import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { AlcanceAcceso } from '../common/types/auth.types.js';
import { RegistrarGastoSchema, ActualizarGastoSchema } from './tesoreria.dto.js';
import { TesoreriaCajaService } from './tesoreria-caja.service.js';

const alcanceGlobal: AlcanceAcceso = { tipo: 'GLOBAL' };
const actor = { sub: 1 } as any;
const archivoDto = {
  nombreOriginal: 'ticket.pdf',
  mimeType: 'application/pdf' as const,
  contenidoBase64: Buffer.from('%PDF-1.4 ticket').toString('base64'),
};

function crearStorage(idNuevo = 77) {
  return {
    guardarBase64: vi.fn().mockResolvedValue({
      id: idNuevo,
      nombreOriginal: 'ticket.pdf',
      mimeType: 'application/pdf',
      tamanoBytes: 15,
    }),
    eliminar: vi.fn().mockResolvedValue(undefined),
    obtener: vi.fn().mockResolvedValue({ id: idNuevo, contenido: Buffer.from('x') }),
  };
}

function txRegistrar(saldoIngreso = '50000.00') {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    cuentaFinanciera: {
      findUnique: vi.fn().mockResolvedValue({ id: 1, nombre: 'Caja Chica', activa: true, unidadId: null }),
    },
    rubroContable: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ id: 3, nombre: 'Materiales', tipo: 'EGRESO', activo: true, unidadId: null }),
    },
    movimientoFinanciero: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { montoIngreso: saldoIngreso, montoEgreso: '0' } }),
      create: vi.fn().mockResolvedValue({ id: 55 }),
    },
    gasto: {
      create: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 10, ...data })),
    },
  };
}

function txActualizar(comprobanteArchivoId: number | null) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    gasto: {
      findUnique: vi.fn().mockResolvedValue({
        id: 10,
        fecha: new Date('2026-12-01T12:00:00Z'),
        monto: '4500.00',
        descripcion: 'Pintura',
        rubroId: 3,
        cuentaId: 1,
        comprobanteNro: null,
        comprobanteUrl: null,
        comprobanteArchivoId,
        anulado: false,
        rubro: { id: 3, nombre: 'Materiales', unidadId: null },
        cuenta: { id: 1, nombre: 'Caja Chica', activa: true, unidadId: null },
      }),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ id: 10, ...data })),
    },
    movimientoFinanciero: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
  };
}

describe('Gastos de caja: foto o PDF del comprobante', () => {
  it('el DTO acepta el archivo al registrar y null al editar', () => {
    const base = { monto: 100, descripcion: 'Pintura', rubroId: 3, cuentaId: 1 };
    expect(RegistrarGastoSchema.safeParse({ ...base, comprobanteArchivo: archivoDto }).success).toBe(true);
    expect(
      RegistrarGastoSchema.safeParse({
        ...base,
        comprobanteArchivo: { ...archivoDto, mimeType: 'text/html' },
      }).success,
    ).toBe(false);
    expect(ActualizarGastoSchema.safeParse({ comprobanteArchivo: null }).success).toBe(true);
  });

  it('RegistrarGastoSchema acepta null en campos opcionales al registrar sin comprobante ni campamento', () => {
    const res = RegistrarGastoSchema.safeParse({
      monto: 100,
      descripcion: 'Pintura',
      rubroId: 3,
      cuentaId: 1,
      campamentoId: null,
      comprobanteNro: null,
      comprobanteUrl: null,
      comprobanteArchivo: null,
    });
    expect(res.success).toBe(true);
  });

  it('registrarGasto guarda el archivo y lo vincula al gasto', async () => {
    const tx = txRegistrar();
    const storage = crearStorage(77);
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    const res = await service.registrarGasto(actor, alcanceGlobal, {
      cuentaId: 1,
      rubroId: 3,
      monto: 4500,
      descripcion: 'Pintura',
      comprobanteArchivo: archivoDto,
    });

    expect(storage.guardarBase64).toHaveBeenCalledWith(expect.objectContaining({ subidoPorId: 1 }));
    expect(res.comprobanteArchivoId).toBe(77);
    expect(storage.eliminar).not.toHaveBeenCalled();
  });

  it('registrarGasto borra el archivo si el gasto no se registra', async () => {
    const tx = txRegistrar('100.00'); // saldo insuficiente
    const storage = crearStorage(78);
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await expect(
      service.registrarGasto(actor, alcanceGlobal, {
        cuentaId: 1,
        rubroId: 3,
        monto: 4500,
        descripcion: 'Pintura',
        comprobanteArchivo: archivoDto,
      }),
    ).rejects.toThrow('Saldo insuficiente');
    expect(storage.eliminar).toHaveBeenCalledWith(78);
    expect(tx.gasto.create).not.toHaveBeenCalled();
  });

  it('actualizarGasto con archivo nuevo reemplaza y borra el anterior', async () => {
    const tx = txActualizar(5);
    const storage = crearStorage(90);
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await service.actualizarGasto(actor, alcanceGlobal, 10, { comprobanteArchivo: archivoDto });

    expect(tx.gasto.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ comprobanteArchivoId: 90 }) }),
    );
    expect(storage.eliminar).toHaveBeenCalledWith(5);
    expect(storage.eliminar).not.toHaveBeenCalledWith(90);
  });

  it('actualizarGasto con null quita el archivo', async () => {
    const tx = txActualizar(5);
    const storage = crearStorage();
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await service.actualizarGasto(actor, alcanceGlobal, 10, { comprobanteArchivo: null });

    expect(tx.gasto.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ comprobanteArchivoId: null }) }),
    );
    expect(storage.guardarBase64).not.toHaveBeenCalled();
    expect(storage.eliminar).toHaveBeenCalledWith(5);
  });

  it('actualizarGasto sin el campo deja el archivo como estaba', async () => {
    const tx = txActualizar(5);
    const storage = crearStorage();
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await service.actualizarGasto(actor, alcanceGlobal, 10, { descripcion: 'Pintura blanca' });

    const data = tx.gasto.update.mock.calls[0][0].data;
    expect(data).not.toHaveProperty('comprobanteArchivoId');
    expect(storage.eliminar).not.toHaveBeenCalled();
  });

  it('actualizarGasto borra el archivo nuevo si la edición falla', async () => {
    const tx = txActualizar(5);
    tx.gasto.findUnique.mockResolvedValue({ ...(await tx.gasto.findUnique()), anulado: true });
    const storage = crearStorage(91);
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await expect(
      service.actualizarGasto(actor, alcanceGlobal, 10, { comprobanteArchivo: archivoDto }),
    ).rejects.toThrow('anulado');
    expect(storage.eliminar).toHaveBeenCalledWith(91);
    expect(storage.eliminar).not.toHaveBeenCalledWith(5);
  });

  it('obtenerComprobanteArchivoGasto respeta el alcance de la cuenta', async () => {
    const prisma = {
      gasto: {
        findUnique: vi.fn().mockResolvedValue({ comprobanteArchivoId: 5, cuenta: { id: 1, unidadId: 2 } }),
      },
    };
    const storage = crearStorage();
    const service = new TesoreriaCajaService(prisma as any, storage as any);

    await expect(
      service.obtenerComprobanteArchivoGasto({ tipo: 'UNIDAD', unidadIds: [9] } as AlcanceAcceso, 10),
    ).rejects.toThrow(ForbiddenException);
    expect(storage.obtener).not.toHaveBeenCalled();

    await service.obtenerComprobanteArchivoGasto({ tipo: 'UNIDAD', unidadIds: [2] } as AlcanceAcceso, 10);
    expect(storage.obtener).toHaveBeenCalledWith(5);
  });

  it('obtenerComprobanteArchivoGasto avisa si el gasto no tiene archivo', async () => {
    const prisma = {
      gasto: {
        findUnique: vi.fn().mockResolvedValue({ comprobanteArchivoId: null, cuenta: { id: 1, unidadId: null } }),
      },
    };
    const service = new TesoreriaCajaService(prisma as any, crearStorage() as any);

    await expect(service.obtenerComprobanteArchivoGasto(alcanceGlobal, 10)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('registrarGasto valida campamentoId cuando se especifica', async () => {
    const tx = txRegistrar();
    (tx as any).campamento = {
      findUnique: vi
        .fn()
        .mockResolvedValueOnce({ id: 5, unidadId: 1, unidades: [{ unidadId: 1 }] })
        .mockResolvedValueOnce(null),
    };
    const storage = crearStorage();
    const service = new TesoreriaCajaService(
      { $transaction: vi.fn().mockImplementation((cb) => cb(tx)) } as any,
      storage as any,
    );

    await service.registrarGasto(actor, alcanceGlobal, {
      cuentaId: 1,
      rubroId: 3,
      monto: 4500,
      descripcion: 'Comida campamento',
      campamentoId: 5,
    });
    expect(tx.gasto.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ campamentoId: 5 }) }),
    );

    await expect(
      service.registrarGasto(actor, alcanceGlobal, {
        cuentaId: 1,
        rubroId: 3,
        monto: 4500,
        descripcion: 'Comida campamento',
        campamentoId: 999,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
