import { ConflictException, ForbiddenException } from '@nestjs/common';
import { EstadoCargo, EstadoComprobanteTransferencia, MetodoPago } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import {
  MAX_COMPROBANTES_PENDIENTES_POR_USUARIO,
  TesoreriaComprobantesService,
} from './tesoreria-comprobantes.service.js';

const familiaActor: AuthUser = {
  sub: 50,
  dni: '45111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      alcance: 'PROPIO',
      permisos: ['cobranzas.ver'],
    },
  ],
};

const tesoreroUnidad: AuthUser = {
  sub: 20,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 1,
      unidadNombre: 'Rama Lobatos',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: ['cobranzas.ver', 'cobranzas.editar', 'avisos.editar'],
    },
  ],
};

const tesoreroGlobal: AuthUser = {
  sub: 1,
  dni: '20111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 10,
      unidadNombre: 'Jefatura',
      rol: 'Tesorero',
      tipoMiembro: 'EDUCADOR',
      alcance: 'GLOBAL',
      permisos: ['cobranzas.ver', 'cobranzas.editar', 'caja.editar', 'avisos.editar'],
    },
  ],
};

describe('TesoreriaComprobantesService', () => {
  const crearDeps = () => {
    const prisma: any = {
      usuario: { findUnique: vi.fn() },
      cargoMiembro: { findMany: vi.fn() },
      comprobanteTransferencia: {
        create: vi.fn(),
        findMany: vi.fn(),
        findUnique: vi.fn(),
        count: vi.fn(),
        updateMany: vi.fn(),
        update: vi.fn(),
        findUniqueOrThrow: vi.fn(),
      },
    };
    const storage: any = {
      guardarBase64: vi.fn().mockResolvedValue({
        id: 77,
        nombreOriginal: 'comp.pdf',
        mimeType: 'application/pdf',
        tamanoBytes: 1200,
      }),
      obtener: vi.fn(),
      eliminar: vi.fn(),
    };
    const cuotas: any = {
      registrarPago: vi.fn(),
    };
    const avisos: any = {
      crearDelSistema: vi.fn().mockResolvedValue({ id: 500 }),
    };
    return { prisma, storage, cuotas, avisos };
  };

  it('impide a un usuario informar transferencias para otro miembro fuera de su grupo familiar', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    prisma.usuario.findUnique
      .mockResolvedValueOnce({ id: 50, activo: true, grupoFamiliarId: 5 })
      .mockResolvedValueOnce({ id: 99, activo: true, grupoFamiliarId: 8 });

    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    await expect(
      service.informar(familiaActor, {
        usuarioId: 99,
        montoInformado: 15000,
        fechaTransferencia: '2026-05-10',
        cargosIds: [],
        archivo: {
          nombreOriginal: 'comp.pdf',
          mimeType: 'application/pdf',
          contenidoBase64: Buffer.from('%PDF-1.4 test').toString('base64'),
        },
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(storage.guardarBase64).not.toHaveBeenCalled();
  });

  it('no deja informar más comprobantes con el tope de pendientes alcanzado', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, activo: true, grupoFamiliarId: 5 });
    prisma.comprobanteTransferencia.count.mockResolvedValueOnce(MAX_COMPROBANTES_PENDIENTES_POR_USUARIO);
    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    await expect(
      service.informar(familiaActor, {
        montoInformado: 15000,
        fechaTransferencia: '2026-05-10',
        cargosIds: [],
        archivo: {
          nombreOriginal: 'comp.pdf',
          mimeType: 'application/pdf',
          contenidoBase64: Buffer.from('%PDF-1.4 test').toString('base64'),
        },
      }),
    ).rejects.toThrow(ConflictException);
    expect(prisma.comprobanteTransferencia.count).toHaveBeenCalledWith({
      where: { enviadoPorUsuarioId: 50, estado: EstadoComprobanteTransferencia.PENDIENTE },
    });
    expect(storage.guardarBase64).not.toHaveBeenCalled();
  });

  it('impide aprobar un comprobante fuera de la unidad o aprobar dos veces el mismo comprobante', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    // Miembro pertenece a unidad 2, tesorero tiene unidad 1 -> 403
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 10,
      usuarioId: 60,
      montoInformado: 10000,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      cargosSugeridosJson: [],
      usuario: { id: 60, asignaciones: [{ unidadId: 2 }] },
    });
    await expect(
      service.aprobar(
        tesoreroUnidad,
        { tipo: 'UNIDAD', unidadIds: [1], usuarioIdPropio: 20 },
        10,
        {},
      ),
    ).rejects.toThrow(ForbiddenException);

    // Otra aprobación simultánea tomó el comprobante primero: dentro de la transacción del cobro
    // ya no está PENDIENTE -> 409, y al fallar el paso extra el cobro se deshace con la transacción.
    const compPendiente = {
      id: 11,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      montoInformado: 10000,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      cargosSugeridosJson: [],
      usuario: { id: 50, asignaciones: [{ unidadId: 1 }] },
    };
    const txMock: any = { comprobanteTransferencia: { updateMany: vi.fn().mockResolvedValueOnce({ count: 0 }) } };
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce(compPendiente);
    cuotas.registrarPago.mockImplementationOnce(async (_a: any, _b: any, _dto: any, opciones: any) => {
      await opciones.alRegistrarEnTx(txMock, { id: 400 });
      return { id: 400 };
    });
    await expect(
      service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 11, {}),
    ).rejects.toThrow(ConflictException);

    // La clave de idempotencia ya tenía un pago: otra aprobación de este comprobante ya se guardó -> 409.
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce(compPendiente);
    cuotas.registrarPago.mockResolvedValueOnce({ id: 400, repetido: true });
    await expect(
      service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 11, {}),
    ).rejects.toThrow(ConflictException);
    expect(prisma.comprobanteTransferencia.findUniqueOrThrow).not.toHaveBeenCalled();
    expect(avisos.crearDelSistema).not.toHaveBeenCalled();
  });

  it('nadie aprueba un comprobante que envió o que es de su propia cuenta', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);
    const base = {
      id: 12,
      montoInformado: 10000,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      cargosSugeridosJson: [],
    };

    // Lo envió el mismo tesorero (para su hijo).
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      ...base,
      usuarioId: 50,
      enviadoPorUsuarioId: tesoreroGlobal.sub,
      usuario: { id: 50, asignaciones: [{ unidadId: 1 }] },
    });
    await expect(service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 12, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Es de la cuenta del propio tesorero, aunque lo haya subido otra persona.
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      ...base,
      usuarioId: tesoreroGlobal.sub,
      enviadoPorUsuarioId: 50,
      usuario: { id: tesoreroGlobal.sub, asignaciones: [{ unidadId: 10 }] },
    });
    await expect(service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 12, {})).rejects.toThrow(
      ForbiddenException,
    );
    expect(cuotas.registrarPago).not.toHaveBeenCalled();
  });

  it('al aprobar imputa cuotas sugeridas y guarda el cobro y la aprobación en la misma transacción', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    const compBase = {
      id: 15,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      montoInformado: 15000,
      referencia: 'TRX-8899',
      observaciones: 'Cuota mayo',
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      cargosSugeridosJson: [101, 102],
      usuario: {
        id: 50,
        nombre: 'Sofía',
        apellido: 'Alvarez',
        grupoFamiliarId: 5,
        asignaciones: [{ unidadId: 1 }],
      },
    };

    // Caso 1: éxito completo
    const txMock: any = { comprobanteTransferencia: { updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }) } };
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce(compBase);
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([
      { id: 101, montoFinal: 10000, montoPagado: 0, estado: EstadoCargo.PENDIENTE },
      { id: 102, montoFinal: 10000, montoPagado: 2000, estado: EstadoCargo.PARCIAL },
    ]);
    cuotas.registrarPago.mockImplementationOnce(async (_a: any, _b: any, _dto: any, opciones: any) => {
      await opciones.alRegistrarEnTx(txMock, { id: 300 });
      return { id: 300, montoTotal: 15000 };
    });
    prisma.comprobanteTransferencia.findUniqueOrThrow.mockResolvedValueOnce({
      ...compBase,
      estado: EstadoComprobanteTransferencia.APROBADO,
      pagoId: 300,
      archivo: { id: 77, nombreOriginal: 'comp.pdf', mimeType: 'application/pdf', tamanoBytes: 1200 },
      pago: { id: 300, fechaPago: new Date(), montoTotal: 15000 },
    });

    const res = await service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 15, { cuentaId: 2 });
    expect(res.pago.id).toBe(300);
    expect(res.comprobante.pagoId).toBe(300);
    expect(cuotas.registrarPago).toHaveBeenCalledWith(
      tesoreroGlobal,
      { tipo: 'GLOBAL' },
      expect.objectContaining({
        usuarioId: 50,
        cuentaId: 2,
        montoTotal: 15000,
        metodoPago: MetodoPago.TRANSFERENCIA,
        referenciaComprobante: 'TRX-8899',
        claveIdempotencia: 'comprobante-aprob-000015',
        imputaciones: [
          { cargoId: 101, monto: 10000 },
          { cargoId: 102, monto: 5000 },
        ],
      }),
      expect.objectContaining({ alRegistrarEnTx: expect.any(Function) }),
    );
    expect(txMock.comprobanteTransferencia.updateMany).toHaveBeenCalledWith({
      where: { id: 15, estado: EstadoComprobanteTransferencia.PENDIENTE },
      data: expect.objectContaining({
        estado: EstadoComprobanteTransferencia.APROBADO,
        revisadoPorId: tesoreroGlobal.sub,
        pagoId: 300,
      }),
    });
    // Nada se marca fuera de la transacción del cobro.
    expect(prisma.comprobanteTransferencia.updateMany).not.toHaveBeenCalled();
    expect(prisma.comprobanteTransferencia.update).not.toHaveBeenCalled();
    expect(avisos.crearDelSistema).toHaveBeenCalled();

    // Caso 2: si el cobro falla, el comprobante nunca dejó de estar PENDIENTE: no hay nada que deshacer.
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce(compBase);
    prisma.cargoMiembro.findMany.mockResolvedValueOnce([]);
    cuotas.registrarPago.mockRejectedValueOnce(new Error('Cuenta bancaria inactiva'));

    await expect(
      service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 15, { cuentaId: 99 }),
    ).rejects.toThrow('Cuenta bancaria inactiva');
    expect(prisma.comprobanteTransferencia.update).not.toHaveBeenCalled();
    expect(prisma.comprobanteTransferencia.updateMany).not.toHaveBeenCalled();
  });

  it('permite rechazar con motivo y bloquea descarga de archivo a usuarios ajenos', async () => {
    const { prisma, storage, cuotas, avisos } = crearDeps();
    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 22,
      usuarioId: 50,
      montoInformado: 12000,
      usuario: { id: 50, asignaciones: [{ unidadId: 1 }] },
    });
    prisma.comprobanteTransferencia.updateMany.mockResolvedValueOnce({ count: 1 });

    const rej = await service.rechazar(tesoreroGlobal, { tipo: 'GLOBAL' }, 22, {
      motivoRechazo: 'Captura ilegible',
    });
    expect(rej.estado).toBe(EstadoComprobanteTransferencia.RECHAZADO);
    expect(avisos.crearDelSistema).toHaveBeenCalled();

    // Otro protagonista intentando ver el archivo del usuario 50 -> 403
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 22,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      archivoId: 77,
      usuario: { asignaciones: [{ unidadId: 1 }] },
    });
    await expect(
      service.obtenerArchivo(
        { ...familiaActor, sub: 999 },
        { tipo: 'PROPIO', usuarioId: 999 },
        22,
      ),
    ).rejects.toThrow(ForbiddenException);

    const { InformarComprobanteSchema } = await import('./tesoreria-comprobantes.dto.js');
    expect(() =>
      InformarComprobanteSchema.parse({
        montoInformado: 0.001,
        fechaTransferencia: '2026-05-10',
        cargosIds: [],
        archivo: {
          nombreOriginal: 'comp.pdf',
          mimeType: 'application/pdf',
          contenidoBase64: Buffer.from('%PDF-1.4 test').toString('base64'),
        },
      }),
    ).toThrow();
  });
});
