import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createServer, type ViteDevServer } from 'vite';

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

const cargarFormatters = () => vite.ssrLoadModule('/src/lib/formatters.ts');
const cargarPermisos = () => vite.ssrLoadModule('/src/lib/permisos.ts');

describe('Bloque 1.1 — Grupo Familiar, Adulto Responsable y Multi-Rama', () => {
  it('esAdultoResponsableEnFamilia y contarProtagonistasActivosFamilia diferencian protagonistas y adultos', async () => {
    const { esAdultoResponsableEnFamilia, contarProtagonistasActivosFamilia } =
      await cargarFormatters();

    assert.equal(
      esAdultoResponsableEnFamilia({ tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: null }),
      false,
    );
    assert.equal(
      esAdultoResponsableEnFamilia({ tipoMiembro: 'EDUCADOR', vinculoFamiliar: null }),
      true,
    );
    assert.equal(
      esAdultoResponsableEnFamilia({
        tipoMiembro: 'PROTAGONISTA',
        vinculoFamiliar: 'ADULTO_RESPONSABLE',
      }),
      true,
    );
    assert.equal(
      esAdultoResponsableEnFamilia({
        tipoMiembro: 'EDUCADOR',
        vinculoFamiliar: 'PROTAGONISTA',
      }),
      false,
    );

    const unHijoYPadre = [
      { id: 1, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA' },
      { id: 2, activo: true, tipoMiembro: 'EDUCADOR', vinculoFamiliar: 'ADULTO_RESPONSABLE' },
    ];
    assert.equal(contarProtagonistasActivosFamilia(unHijoYPadre), 1);

    const dosHijosYPadre = [
      ...unHijoYPadre,
      { id: 3, activo: true, tipoMiembro: 'PROTAGONISTA', vinculoFamiliar: 'PROTAGONISTA' },
    ];
    assert.equal(contarProtagonistasActivosFamilia(dosHijosYPadre), 2);
  });

  it('agruparCandidatosPorFamilia conserva tipoMiembro y vinculoFamiliar en integrantes', async () => {
    const { agruparCandidatosPorFamilia } = await cargarFormatters();
    const res = agruparCandidatosPorFamilia([
      {
        id: 10,
        dni: '20111222',
        nombre: 'Marta',
        apellido: 'Gómez',
        tipoMiembro: 'EDUCADOR',
        vinculoFamiliar: 'ADULTO_RESPONSABLE',
        asignaciones: [{ unidad: { id: 9, nombre: 'Cooperadora' } }],
        grupoFamiliar: {
          id: 5,
          nombreFamilia: 'Familia Gómez',
          miembros: [
            {
              id: 10,
              dni: '20111222',
              nombre: 'Marta',
              apellido: 'Gómez',
              tipoMiembro: 'EDUCADOR',
              vinculoFamiliar: 'ADULTO_RESPONSABLE',
              asignaciones: [{ unidad: { id: 9, nombre: 'Cooperadora' } }],
            },
            {
              id: 11,
              dni: '45111222',
              nombre: 'Tomás',
              apellido: 'Gómez',
              tipoMiembro: 'PROTAGONISTA',
              vinculoFamiliar: 'PROTAGONISTA',
              asignaciones: [{ unidad: { id: 1, nombre: 'Lobatos' } }],
            },
          ],
        },
      },
    ]);

    assert.equal(res.length, 1);
    assert.equal(res[0].integrantes[0].vinculoFamiliar, 'ADULTO_RESPONSABLE');
    assert.equal(res[0].integrantes[1].vinculoFamiliar, 'PROTAGONISTA');
  });

  it('puedeDesvincularIntegrantePorAlcance espeja la regla multi-rama del backend', async () => {
    const { puedeDesvincularIntegrantePorAlcance } = await cargarPermisos();
    const padre = {
      id: 1,
      activo: true,
      tipoMiembro: 'EDUCADOR',
      vinculoFamiliar: 'ADULTO_RESPONSABLE',
      asignaciones: [{ unidadId: 1 }],
    };
    const hijoA = {
      id: 2,
      activo: true,
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: 'PROTAGONISTA',
      asignaciones: [{ unidadId: 1 }],
    };
    const hijoB = {
      id: 3,
      activo: true,
      tipoMiembro: 'PROTAGONISTA',
      vinculoFamiliar: 'PROTAGONISTA',
      asignaciones: [{ unidadId: 99 }],
    };

    const famConDescuento = {
      porcentajeDescuentoHermanos: 20,
      miembros: [padre, hijoA, hijoB],
    };

    // UNIDAD puede quitar adulto responsable en familia multi-rama
    assert.equal(
      puedeDesvincularIntegrantePorAlcance(padre, {
        esGlobal: false,
        unidadesEnAlcanceIds: [1],
        familia: famConDescuento,
      }),
      true,
    );
    // UNIDAD NO puede quitar a hijoA si dejaría solo a hijoB (otra rama) perdiendo descuento
    assert.equal(
      puedeDesvincularIntegrantePorAlcance(hijoA, {
        esGlobal: false,
        unidadesEnAlcanceIds: [1],
        familia: famConDescuento,
      }),
      false,
    );
    // UNIDAD SÍ puede quitar a hijoA si el descuento es 0%
    assert.equal(
      puedeDesvincularIntegrantePorAlcance(hijoA, {
        esGlobal: false,
        unidadesEnAlcanceIds: [1],
        familia: { porcentajeDescuentoHermanos: 0, miembros: [hijoA, hijoB] },
      }),
      true,
    );
    // GLOBAL siempre puede
    assert.equal(
      puedeDesvincularIntegrantePorAlcance(hijoA, {
        esGlobal: true,
        unidadesEnAlcanceIds: [],
        familia: famConDescuento,
      }),
      true,
    );
  });
});
