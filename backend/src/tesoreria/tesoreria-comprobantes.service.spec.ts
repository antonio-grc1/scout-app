import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { EstadoCargo, EstadoComprobanteTransferencia, MetodoPago } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { ActualizarCuentaFinancieraSchema, CrearCuentaFinancieraSchema, esCbuValido } from './tesoreria.dto.js';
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
    expect(res.pago?.id).toBe(300);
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

describe('Datos para transferir y cuotas de la familia', () => {
  it('valida los dígitos verificadores del CBU o CVU y limpia separadores', () => {
    expect(esCbuValido('2850590940090418135201')).toBe(true);
    expect(esCbuValido('2850590940090418135202')).toBe(false);
    expect(esCbuValido('2850590840090418135201')).toBe(false);
    expect(esCbuValido('285059094009041813520')).toBe(false);

    const base = { nombre: 'Banco', tipo: 'BANCO' };
    const ok = CrearCuentaFinancieraSchema.parse({
      ...base,
      alias: ' scouts.juan ',
      cbu: '28505909 4009-0418135201',
      titular: '',
      mostrarEnMisCuotas: false,
    });
    expect(ok).toMatchObject({
      alias: 'scouts.juan',
      cbu: '2850590940090418135201',
      titular: null,
      mostrarEnMisCuotas: false,
    });
    expect(CrearCuentaFinancieraSchema.parse({ ...base, alias: '', cbu: '' })).toMatchObject({ alias: null, cbu: null });
    expect(CrearCuentaFinancieraSchema.safeParse({ ...base, alias: 'corto' }).success).toBe(false);
    expect(CrearCuentaFinancieraSchema.safeParse({ ...base, cbu: '123' }).success).toBe(false);
    // Sin mandar los campos, la edición no los toca.
    expect(ActualizarCuentaFinancieraSchema.parse({ nombre: 'Otro' })).toEqual({ nombre: 'Otro' });
    expect(ActualizarCuentaFinancieraSchema.parse({ mostrarEnMisCuotas: false })).toEqual({
      mostrarEnMisCuotas: false,
    });
  });

  const armar = (grupoFamiliarId: number | null) => {
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({ id: 50, activo: true, grupoFamiliarId }),
        findMany: vi.fn().mockResolvedValue([
          { id: 50, asignaciones: [{ unidadId: 1 }] },
          ...(grupoFamiliarId ? [{ id: 51, asignaciones: [{ unidadId: 2 }] }] : []),
        ]),
      },
      cuentaFinanciera: {
        findMany: vi.fn().mockResolvedValue([
          { id: 1, nombre: 'Banco', alias: 'scouts.juan', cbu: null, titular: null, unidad: null },
        ]),
      },
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 100,
            usuarioId: 50,
            montoFinal: '1000',
            montoPagado: '400',
            usuario: { nombre: 'Ana', apellido: 'Scout' },
            concepto: { nombre: 'Cuota', fechaVencimiento: new Date('2020-01-10') },
          },
          {
            id: 101,
            usuarioId: 51,
            montoFinal: '1000',
            montoPagado: '0',
            usuario: { nombre: 'Beto', apellido: 'Scout' },
            concepto: { nombre: 'Cuota', fechaVencimiento: new Date('2099-01-10') },
          },
        ]),
      },
      comprobanteTransferencia: { findMany: vi.fn().mockResolvedValue([{ cargosSugeridosJson: [101] }]) },
    };
    return { prisma, servicio: new TesoreriaComprobantesService(prisma, {} as any, {} as any) };
  };

  it('junta las cuotas propias y de los hermanos, y marca las que ya están en revisión', async () => {
    const { prisma, servicio } = armar(7);
    const r = await servicio.datosParaPagar(50);
    expect(r.cuentas).toEqual([
      { id: 1, nombre: 'Banco', alias: 'scouts.juan', cbu: null, titular: null, unidadNombre: null },
    ]);
    expect(r.cargos.map((c) => [c.id, c.esPropio, c.saldoPendiente, c.vencido, c.enRevision])).toEqual([
      [100, true, 600, true, false],
      [101, false, 1000, false, true],
    ]);
    expect(prisma.usuario.findMany.mock.calls[0][0].where).toEqual({ activo: true, grupoFamiliarId: 7 });
    expect(prisma.cuentaFinanciera.findMany.mock.calls[0][0].where).toMatchObject({
      activa: true,
      tipo: 'BANCO',
      mostrarEnMisCuotas: true,
    });
  });

  it('sin grupo familiar consulta solo a la propia persona', async () => {
    const { prisma, servicio } = armar(null);
    await servicio.datosParaPagar(50);
    expect(prisma.usuario.findMany.mock.calls[0][0].where).toEqual({ activo: true, id: 50 });
    expect(prisma.cargoMiembro.findMany.mock.calls[0][0].where.usuarioId).toEqual({ in: [50] });
  });

  it('aprobar propaga fechaTransferencia/fechaPago a registrarPago y cancelarMio valida propiedad y estado PENDIENTE', async () => {
    const prisma: any = {
      comprobanteTransferencia: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: 30,
          usuarioId: 50,
          enviadoPorUsuarioId: 50,
          montoInformado: 5000,
          fechaTransferencia: new Date('2026-06-05T00:00:00.000Z'),
          referencia: 'OP-1',
          observaciones: null,
          cargosSugeridosJson: [],
          estado: EstadoComprobanteTransferencia.PENDIENTE,
          archivoId: 9,
          usuario: { id: 50, asignaciones: [{ unidadId: 1 }] },
        }),
        findUniqueOrThrow: vi.fn().mockResolvedValue({
          id: 30,
          estado: EstadoComprobanteTransferencia.APROBADO,
          archivo: { id: 9, nombreOriginal: 'c.pdf', mimeType: 'application/pdf', tamanoBytes: 10 },
          pago: { id: 99, fechaPago: new Date('2026-06-05T15:00:00.000Z'), montoTotal: 5000 },
        }),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      archivoAdjunto: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      $transaction: vi.fn(async (cb: any) => cb(prisma)),
    };
    const storage = { eliminar: vi.fn().mockResolvedValue(undefined) };
    const cuotas = { registrarPago: vi.fn().mockResolvedValue({ id: 99 }) };
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const service = new TesoreriaComprobantesService(prisma, storage as any, cuotas as any, avisos as any);

    await service.aprobar(tesoreroGlobal, { tipo: 'GLOBAL' }, 30, {});
    expect(cuotas.registrarPago).toHaveBeenCalledWith(
      tesoreroGlobal,
      { tipo: 'GLOBAL' },
      expect.objectContaining({ fechaPago: '2026-06-05' }),
      expect.anything(),
    );

    // cancelarMio: rechaza ajeno
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 31,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      archivoId: 10,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
    });
    await expect(service.cancelarMio({ ...familiaActor, sub: 999 }, 31)).rejects.toThrow(
      ForbiddenException,
    );

    // cancelarMio: rechaza si no está PENDIENTE
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 32,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      archivoId: 11,
      estado: EstadoComprobanteTransferencia.APROBADO,
    });
    await expect(service.cancelarMio({ ...familiaActor, sub: 50 }, 32)).rejects.toThrow(
      BadRequestException,
    );

    // cancelarMio: elimina PENDIENTE propio y su archivo
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 33,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      archivoId: 12,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
    });
    await expect(service.cancelarMio({ ...familiaActor, sub: 50 }, 33)).resolves.toEqual({
      ok: true,
      id: 33,
    });
    expect(storage.eliminar).toHaveBeenCalledWith(12);
  });

  it('informar y aprobar comprobante de pedidoEventoId acredita INGRESO_COBRANZA en rama propia', async () => {
    const prisma: any = {
      usuario: { findUnique: vi.fn() },
      cargoMiembro: { findMany: vi.fn() },
      comprobanteTransferencia: {
        create: vi.fn(),
        count: vi.fn(),
        findFirst: vi.fn(),
        findUnique: vi.fn(),
        findUniqueOrThrow: vi.fn(),
        updateMany: vi.fn(),
      },
      pedidoEvento: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: 77,
          eventoId: 10,
          vendedorUsuarioId: 50,
          registradoPorUsuarioId: 50,
          estado: 'PENDIENTE',
          total: 8000,
          compradorNombre: 'Juan',
          evento: { id: 10, titulo: 'Venta Pizzas', estado: 'PUBLICADO', unidadId: 2, cuentaId: 9 },
          vendedorUsuario: { id: 50, grupoFamiliarId: 5 },
        }),
      },
    };
    const storage: any = {
      guardarBase64: vi.fn().mockResolvedValue({ id: 44 }),
      eliminar: vi.fn().mockResolvedValue(undefined),
    };
    const cuotas: any = { registrarPago: vi.fn() };
    const avisos: any = { crearDelSistema: vi.fn().mockResolvedValue(undefined) };
    const archivoMock = {
      nombreOriginal: 'comp.jpg',
      mimeType: 'image/jpeg' as const,
      contenidoBase64: 'aG9sYWFhYWFhYQ==',
    };
    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, activo: true, grupoFamiliarId: 5 });
    prisma.comprobanteTransferencia.findFirst.mockResolvedValueOnce(null);
    prisma.comprobanteTransferencia.count.mockResolvedValueOnce(0);
    prisma.comprobanteTransferencia.create.mockResolvedValueOnce({
      id: 90,
      pedidoEventoId: 77,
      usuarioId: 50,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
    });

    const service = new TesoreriaComprobantesService(prisma, storage, cuotas, avisos);

    // No se pueden mezclar cargosIds y pedidoEventoId
    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, activo: true, grupoFamiliarId: 5 });
    await expect(
      service.informar(familiaActor, {
        pedidoEventoId: 77,
        cargosIds: [1],
        montoInformado: 8000,
        fechaTransferencia: '2026-12-20',
        archivo: archivoMock,
      }),
    ).rejects.toThrow(BadRequestException);

    // Reponer usuario.findUnique para el caso válido
    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, activo: true, grupoFamiliarId: 5 });
    const creado = await service.informar(familiaActor, {
      pedidoEventoId: 77,
      cargosIds: [],
      montoInformado: 8000,
      fechaTransferencia: '2026-12-20',
      archivo: archivoMock,
    });
    expect(creado.pedidoEventoId).toBe(77);

    // Aprobación por educador de la misma rama (unidadId = 2) sin tesorería central
    const txMock: any = {
      $queryRaw: vi.fn().mockResolvedValue([]),
      pedidoEvento: {
        findUnique: vi.fn().mockResolvedValueOnce({
          id: 77,
          estado: 'PENDIENTE',
          total: 8000,
          compradorNombre: 'Juan',
        }),
        update: vi.fn().mockResolvedValueOnce({ id: 77, estado: 'PAGADO', cuentaId: 9 }),
      },
      cuentaFinanciera: {
        findUnique: vi.fn().mockResolvedValueOnce({ id: 9, tipo: 'BANCO', activa: true, unidadId: 2 }),
      },
      comprobanteTransferencia: {
        updateMany: vi.fn().mockResolvedValueOnce({ count: 1 }),
      },
      movimientoFinanciero: {
        create: vi.fn().mockResolvedValueOnce({ id: 501 }),
      },
    };
    prisma.$transaction = vi.fn().mockImplementation((cb: any) => cb(txMock));
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 90,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      pedidoEventoId: 77,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      montoInformado: 8000,
      fechaTransferencia: new Date('2026-12-20T00:00:00.000Z'),
      pedidoEvento: {
        id: 77,
        total: 8000,
        evento: { id: 10, titulo: 'Venta Pizzas', estado: 'PUBLICADO', unidadId: 2, rubroId: 3, cuentaId: 9 },
      },
      usuario: { id: 50, nombre: 'Ana', apellido: 'P', grupoFamiliarId: 5, asignaciones: [{ unidadId: 2 }] },
    });
    prisma.comprobanteTransferencia.findUniqueOrThrow.mockResolvedValueOnce({
      id: 90,
      estado: EstadoComprobanteTransferencia.APROBADO,
      montoInformado: 8000,
      pedidoEventoId: 77,
      archivo: { id: 44, nombreOriginal: 'comp.jpg', mimeType: 'image/jpeg', tamanoBytes: 1000 },
      pedidoEvento: { id: 77, compradorNombre: 'Juan', total: 8000, estado: 'PAGADO', evento: { id: 10, titulo: 'Venta Pizzas', unidadId: 2 } },
    });

    const eduRama: any = {
      sub: 99,
      dni: '20999888',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 2,
          unidadNombre: 'Scout',
          rol: 'Educador',
          tipoMiembro: 'EDUCADOR',
          alcance: 'UNIDAD',
          permisos: ['eventos.ver', 'eventos.editar'],
        },
      ],
    };
    const res = await service.aprobar(eduRama, { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 99 }, 90, {});
    expect(res.pedidoEvento?.estado).toBe('PAGADO');
    expect(txMock.movimientoFinanciero.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          cuentaId: 9,
          tipo: 'INGRESO_COBRANZA',
          pedidoEventoId: 77,
        }),
      }),
    );
    expect(cuotas.registrarPago).not.toHaveBeenCalled();

    // Un actor con solo eventos.editar NO puede aprobar comprobantes de cuotas
    prisma.comprobanteTransferencia.findUnique.mockResolvedValueOnce({
      id: 91,
      usuarioId: 50,
      enviadoPorUsuarioId: 50,
      pedidoEventoId: null,
      pedidoEvento: null,
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      montoInformado: 5000,
      usuario: { id: 50, nombre: 'Ana', apellido: 'P', grupoFamiliarId: 5, asignaciones: [{ unidadId: 2 }] },
    });
    await expect(
      service.aprobar(eduRama, { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 99 }, 91, { cuentaId: 9 }),
    ).rejects.toThrow(ForbiddenException);
  });
});
