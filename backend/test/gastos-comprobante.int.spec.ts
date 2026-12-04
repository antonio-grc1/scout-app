import 'dotenv/config';
import { Prisma, TipoCuenta, TipoMovimientoFinanciero, TipoRubro } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../src/common/storage/storage.service.js';
import type { AlcanceAcceso, AuthUser } from '../src/common/types/auth.types.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { TesoreriaCajaService } from '../src/tesoreria/tesoreria-caja.service.js';

// PNG 1x1 válido y un PDF mínimo: el storage revisa los magic bytes.
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PDF_MIN = Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64');

describe('Integración PostgreSQL - comprobante adjunto de gastos de caja', () => {
  const prisma = new PrismaService();
  const caja = new TesoreriaCajaService(prisma, new StorageService(prisma));
  const runTag = `INT_GASTO_COMP_${Date.now()}`;
  const alcance: AlcanceAcceso = { tipo: 'GLOBAL' };
  let actor: AuthUser;
  let cuentaId = 0;
  let rubroId = 0;
  const gastoIds: number[] = [];
  const archivoIds: number[] = [];

  beforeAll(async () => {
    await prisma.$connect();
    const admin = await prisma.usuario.findFirst({ where: { activo: true }, orderBy: { id: 'asc' } });
    if (!admin) throw new Error('La base requiere al menos un usuario activo (seed)');
    actor = { sub: admin.id, dni: admin.dni, requiereCambioClave: false, asignaciones: [] } as AuthUser;

    const cuenta = await prisma.cuentaFinanciera.create({
      data: { nombre: `${runTag}_Caja`, tipo: TipoCuenta.CAJA_EFECTIVO, activa: true },
    });
    cuentaId = cuenta.id;
    const rubro = await prisma.rubroContable.create({
      data: { nombre: `${runTag}_Rubro`, tipo: TipoRubro.EGRESO, activo: true },
    });
    rubroId = rubro.id;
    await prisma.movimientoFinanciero.create({
      data: {
        cuentaId,
        tipo: TipoMovimientoFinanciero.INGRESO_OTRO,
        montoIngreso: new Prisma.Decimal('10000.00'),
        montoEgreso: new Prisma.Decimal('0.00'),
        conceptoTexto: 'Saldo inicial test comprobante gasto',
        creadoPorUsuarioId: admin.id,
      },
    });
  });

  afterAll(async () => {
    await prisma.movimientoFinanciero.deleteMany({ where: { cuentaId } });
    await prisma.gasto.deleteMany({ where: { id: { in: gastoIds } } });
    await prisma.archivoAdjunto.deleteMany({ where: { id: { in: archivoIds } } });
    await prisma.rubroContable.deleteMany({ where: { id: rubroId } });
    await prisma.cuentaFinanciera.deleteMany({ where: { id: cuentaId } });
    await prisma.$disconnect();
  });

  it('registra con foto, la reemplaza por PDF, la lista y finalmente la quita', async () => {
    const gasto = await caja.registrarGasto(actor, alcance, {
      cuentaId,
      rubroId,
      monto: 1500,
      descripcion: 'Pintura sede',
      comprobanteArchivo: { nombreOriginal: 'ticket.png', mimeType: 'image/png', contenidoBase64: PNG_1X1 },
    });
    gastoIds.push(gasto.id);
    expect(gasto.comprobanteArchivo?.mimeType).toBe('image/png');
    const fotoId = gasto.comprobanteArchivoId!;
    archivoIds.push(fotoId);

    const foto = await caja.obtenerComprobanteArchivoGasto(alcance, gasto.id);
    expect(foto.contenido.equals(Buffer.from(PNG_1X1, 'base64'))).toBe(true);

    const conPdf = await caja.actualizarGasto(actor, alcance, gasto.id, {
      comprobanteArchivo: { nombreOriginal: 'factura.pdf', mimeType: 'application/pdf', contenidoBase64: PDF_MIN },
    });
    archivoIds.push(conPdf.comprobanteArchivoId!);
    expect(conPdf.comprobanteArchivo?.nombreOriginal).toBe('factura.pdf');
    expect(await prisma.archivoAdjunto.findUnique({ where: { id: fotoId } })).toBeNull();

    const listado = await caja.listarGastos(alcance, { cuentaId });
    expect(listado.find((g) => g.id === gasto.id)?.comprobanteArchivo?.mimeType).toBe('application/pdf');

    const libro = await caja.obtenerLibroDiario(alcance, cuentaId, {} as any);
    const mov = (libro as any).movimientos.find((m: any) => m.gastoId === gasto.id);
    expect(mov?.gasto?.comprobanteArchivo?.nombreOriginal).toBe('factura.pdf');

    const sinArchivo = await caja.actualizarGasto(actor, alcance, gasto.id, { comprobanteArchivo: null });
    expect(sinArchivo.comprobanteArchivoId).toBeNull();
    expect(await prisma.archivoAdjunto.findUnique({ where: { id: conPdf.comprobanteArchivoId! } })).toBeNull();
  });

  it('no deja archivos sueltos si el gasto se rechaza por saldo', async () => {
    const antes = await prisma.archivoAdjunto.count();
    await expect(
      caja.registrarGasto(actor, alcance, {
        cuentaId,
        rubroId,
        monto: 99_999,
        descripcion: 'Excede saldo',
        comprobanteArchivo: { nombreOriginal: 'ticket.png', mimeType: 'image/png', contenidoBase64: PNG_1X1 },
      }),
    ).rejects.toThrow('Saldo insuficiente');
    expect(await prisma.archivoAdjunto.count()).toBe(antes);
  });
});
