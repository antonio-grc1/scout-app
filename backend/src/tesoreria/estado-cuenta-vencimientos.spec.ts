import { describe, expect, it, vi } from 'vitest';
import { fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { TesoreriaCuotasService } from './tesoreria-cuotas.service.js';
import { esCuotaVencida } from './tesoreria-shared.js';

const fecha = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('Cuotas vencidas vs. próximas', () => {
  it('vence recién después del día de vencimiento; sin fecha es exigible', () => {
    expect(esCuotaVencida(fecha('2026-11-10'), '2026-11-11')).toBe(true);
    expect(esCuotaVencida(fecha('2026-11-10'), '2026-11-10')).toBe(false);
    expect(esCuotaVencida(fecha('2026-12-10'), '2026-11-30')).toBe(false);
    expect(esCuotaVencida(null, '2026-11-30')).toBe(true);
  });

  it('el estado de cuenta separa la deuda vencida de las cuotas próximas', async () => {
    const hoy = fechaIsoArgentinaHoy();
    const ayer = new Date(Date.parse(`${hoy}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const enUnMes = new Date(Date.parse(`${hoy}T12:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
    const cargo = (id: number, final: number, pagado: number, vto: string | null) => ({
      id,
      estado: pagado >= final ? 'PAGADO' : 'PENDIENTE',
      montoOriginal: final,
      montoDescuento: 0,
      montoFinal: final,
      montoPagado: pagado,
      concepto: { fechaVencimiento: vto ? fecha(vto) : null },
      imputaciones: [],
    });
    const prisma: any = {
      usuario: { findFirst: vi.fn().mockResolvedValue({ id: 7, saldoAFavor: 0 }) },
      cargoMiembro: {
        findMany: vi.fn().mockResolvedValue([
          cargo(1, 1000, 400, ayer), // vencida, resta 600
          cargo(2, 1000, 0, enUnMes), // próxima
          cargo(3, 500, 0, null), // sin vencimiento: exigible
          cargo(4, 800, 800, ayer), // pagada: no suma
        ]),
      },
      pago: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new TesoreriaCuotasService(prisma);
    const res: any = await service.obtenerEstadoCuenta({ tipo: 'GLOBAL' }, 7);

    expect(res.resumen.saldoPendiente).toBe(2100);
    expect(res.resumen.saldoVencido).toBe(1100);
    expect(res.resumen.saldoProximo).toBe(1000);
    expect(res.cargos.map((c: any) => [c.id, c.vencido])).toEqual([
      [1, true],
      [2, false],
      [3, true],
      [4, true],
    ]);
  });
});
