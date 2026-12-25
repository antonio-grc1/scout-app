import { describe, expect, it, vi } from 'vitest';
import { fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { RecordatoriosService } from './recordatorios.service.js';

describe('RecordatoriosService — Ausente con aviso (Bloque 2.1)', () => {
  it('no cuenta AUSENTE_CON_AVISO en la racha de faltas seguidas', async () => {
    const hoy = fechaIsoArgentinaHoy();
    const hace = (dias: number) =>
      new Date(Date.parse(`${hoy}T00:00:00.000Z`) - dias * 86_400_000);

    const mockPrisma: any = {
      reunionAsistencia: {
        findMany: vi.fn().mockResolvedValue([
          { id: 3, unidadId: 1, fecha: hace(1), registros: [{ usuarioId: 10, presente: false, estado: 'AUSENTE' }] },
          { id: 2, unidadId: 1, fecha: hace(8), registros: [{ usuarioId: 10, presente: false, estado: 'AUSENTE_CON_AVISO' }] },
          { id: 1, unidadId: 1, fecha: hace(15), registros: [{ usuarioId: 10, presente: false, estado: 'AUSENTE' }] },
        ]),
      },
      asignacionMiembro: {
        findMany: vi.fn().mockResolvedValue([
          {
            unidadId: 1,
            unidad: { nombre: 'Lobatos' },
            usuario: { id: 10, nombre: 'Tomás', apellido: 'Scout' },
          },
        ]),
      },
      recordatorioEnviado: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const mockAvisos: any = { crearDelSistema: vi.fn() };
    const service = new RecordatoriosService(mockPrisma, mockAvisos);

    const res = await (service as any).avisarFaltasSeguidas(
      { enviarPush: false, enviarEmail: false },
      3,
    );

    expect(res).toEqual({ miembros: 0, educadores: 0 });
    expect(mockAvisos.crearDelSistema).not.toHaveBeenCalled();
  });
});

describe('RecordatoriosService — Documentación de educadores (Bloque 5.3)', () => {
  it('avisa al educador y a jefatura global con legajos.editar respetando deduplicación', async () => {
    const hoy = fechaIsoArgentinaHoy();
    const enCincoDias = new Date(Date.parse(`${hoy}T00:00:00.000Z`) + 5 * 86_400_000);

    const mockPrisma: any = {
      documentoEducador: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 44,
            usuarioId: 12,
            titulo: 'Apto físico anual',
            fechaVencimiento: enCincoDias,
            enTramite: false,
            usuario: { id: 12, nombre: 'Laura', apellido: 'Gómez' },
          },
        ]),
      },
      asignacionMiembro: {
        findMany: vi.fn().mockResolvedValue([
          {
            usuarioId: 1,
            unidadId: 1,
            alcance: 'GLOBAL',
            rol: {
              permisos: [
                {
                  alcance: 'GLOBAL',
                  permiso: { clave: 'legajos.editar' },
                },
              ],
            },
          },
        ]),
      },
      recordatorioEnviado: {
        findMany: vi.fn().mockResolvedValue([]),
        createManyAndReturn: vi.fn().mockResolvedValue([{ id: 1 }]),
        deleteMany: vi.fn(),
      },
    };
    const mockAvisos: any = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const service = new RecordatoriosService(mockPrisma, mockAvisos);

    const res = await (service as any).recordarDocsEducadoresPorVencer(
      { enviarPush: true, enviarEmail: false },
      30,
    );

    expect(res).toEqual({ documentos: 1, educadores: 1, jefatura: 1 });
    expect(mockAvisos.crearDelSistema).toHaveBeenCalledTimes(2);
    expect(mockAvisos.crearDelSistema).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        usuariosIds: [12],
        enviarPush: true,
        enviarEmail: false,
      }),
    );
    expect(mockAvisos.crearDelSistema).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        usuariosIds: [1],
      }),
    );
  });
});
