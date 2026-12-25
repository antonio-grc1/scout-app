import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';
import type { CampamentoDetalleResponse } from '../src/services/campamentos.service.ts';

let vite: ViteDevServer;

before(async () => {
  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true },
    logLevel: 'silent',
  });
});

after(async () => {
  await vite?.close();
});

describe('Campamentos — autorizados a retirar y carpeta PDF de emergencia', () => {
  it('extraerAutorizadosRetiro combina autorizados y progenitores deduplicando por nombre/DNI', async () => {
    const { extraerAutorizadosRetiro } = await vite.ssrLoadModule('/src/lib/autorizadosRetiro.ts');
    const lista = extraerAutorizadosRetiro(
      {
        madre_nombres: 'María Gómez',
        madre_dni: '28.111.222',
        madre_telefono: '11-1111-1111',
      },
      {
        ret_persona1_nombre: 'Maria Gomez',
        ret_persona1_dni: '28111222',
        ret_persona1_caracter: 'Madre',
        ret_persona2_nombre: 'Carlos Pérez',
        ret_persona2_dni: '25333444',
        ret_persona2_caracter: 'Tío',
        padre_nombres: 'José López',
        padre_dni: '27444555',
      },
    );

    assert.equal(lista.length, 3);
    assert.equal(lista[0].nombre, 'Maria Gomez');
    assert.equal(lista[0].esProgenitorTutor, false);
    assert.equal(lista[1].nombre, 'Carlos Pérez');
    assert.equal(lista[1].vinculo, 'Tío');
    assert.equal(lista[2].nombre, 'José López');
    assert.equal(lista[2].esProgenitorTutor, true);
  });

  it('sanitizarTextoPdf limpia caracteres no WinAnsi sin perder legibilidad', async () => {
    const { sanitizarTextoPdf } = await vite.ssrLoadModule('/src/utils/carpetaEmergenciaPdf.ts');
    assert.equal(sanitizarTextoPdf('Dieta — Sin TACC • 100% 🏕️ “OK”'), 'Dieta - Sin TACC * 100%  "OK"');
  });

  it('generarCarpetaEmergenciaPdfBytes genera un PDF válido incluso con emojis y acentos', async () => {
    const { generarCarpetaEmergenciaPdfBytes } = await vite.ssrLoadModule(
      '/src/utils/carpetaEmergenciaPdf.ts',
    );
    const detalle: CampamentoDetalleResponse = {
      campamento: {
        id: 1,
        titulo: 'Campamento de Verano — Sierra 🏕️',
        descripcion: null,
        lugar: 'Córdoba',
        fechaInicio: '2027-01-10',
        fechaFin: '2027-01-15',
        fechaLimiteConfirmacion: null,
        estado: 'PUBLICADO',
        destinatarioTipo: 'PROTAGONISTAS',
        unidadId: 2,
        unidadNombre: 'Unidad Scout',
        unidades: [{ id: 2, nombre: 'Unidad Scout' }],
        unidadesIds: [2],
        cicloAnio: 2027,
        costoBase: 50000,
        permiteDescuentoHermanos: true,
        porcentajeDescuentoHermanos: 20,
        rubroId: null,
        rubroNombre: null,
        creadoPor: { id: 1, nombre: 'Jefe', apellido: 'Grupo' },
      },
      resumen: {
        totalInvitados: 1,
        confirmados: 1,
        pendientes: 0,
        noAsisten: 0,
        cancelados: 0,
        totalFacturado: 50000,
        totalRecaudado: 50000,
      },
      inscripciones: [
        {
          id: 1,
          usuarioId: 10,
          estado: 'CONFIRMADO',
          observaciones: null,
          confirmadoAt: '2026-12-20T10:00:00.000Z',
          fichaValidada: true,
          estadoFicha: 'VALIDADO_FISICAMENTE',
          usuario: {
            id: 10,
            nombre: 'Sofía',
            apellido: 'Álvarez',
            dni: '50111222',
            telefonoContacto: '11-5555-6666',
            datosFijosJson: { grupo_sanguineo: 'O+', obra_social: 'OSDE' },
            snapshotLegajo: {
              dieta_especial: true,
              dietas: ['CELIACO'],
              dieta_detalle: 'Sin TACC estricto',
              alergias: true,
              alergias_detalle: 'Penicilina',
              ret_persona1_nombre: 'Ana Álvarez',
              ret_persona1_dni: '28111222',
              ret_persona1_caracter: 'Madre',
            },
            tipoMiembro: 'PROTAGONISTA',
            unidadNombre: 'Unidad Scout',
          },
          cargo: null,
        },
      ],
    };

    const bytes = await generarCarpetaEmergenciaPdfBytes(detalle);
    assert.ok(bytes.length > 500);
    const cabecera = new TextDecoder().decode(bytes.slice(0, 5));
    assert.equal(cabecera, '%PDF-');
  });
});
