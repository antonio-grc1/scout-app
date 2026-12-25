import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const leer = (rutaRelativa: string) =>
  fs.readFileSync(path.join(process.cwd(), rutaRelativa), 'utf8');

describe('Scroll móvil en Drawer y modales', () => {
  it('base.css acota overscroll-behavior a hijos directos y no afecta overflow-x-auto ni listas anidadas', () => {
    const css = leer('src/base.css');

    // No debe aplicar overscroll-behavior: contain a descendientes arbitrarios ni a overflow-x-auto
    assert.equal(css.includes('[role="dialog"] [class*="overflow-'), false);
    assert.equal(css.includes('.fixed.inset-0 [class*="overflow-'), false);
    assert.equal(css.includes('[aria-modal="true"] [class*="overflow-'), false);
    assert.equal(css.includes('overflow-x-auto'), false);

    // Sí debe proteger los hijos scrolleables verticales directos
    assert.ok(css.includes('.fixed.inset-0 > [class*="overflow-y-auto"]'));
    assert.ok(css.includes('[role="dialog"] > [class*="overflow-y-auto"]'));
    assert.ok(css.includes('[aria-modal="true"] > [class*="overflow-y-auto"]'));
    assert.ok(css.includes('overscroll-behavior: contain;'));
  });

  it('Drawer usa flex-auto, min-h-0, overflow-y-auto y overscroll-contain en su cuerpo', () => {
    const src = leer('src/components/ui/Drawer.tsx');

    assert.ok(src.includes('flex-auto min-h-0 overflow-y-auto overscroll-contain'));
    assert.ok(src.includes("env(safe-area-inset-bottom)"));
  });

  it('modales con modo embedded no atrapan el scroll ni duplican cabecera cuando están embebidos', () => {
    const casos: Array<{ archivo: string; sinScrollEnEmbebido: string[] }> = [
      {
        archivo: 'src/components/ModalEditarFamilia.tsx',
        sinScrollEnEmbebido: ["? 'p-4 sm:p-6 space-y-5'", "max-h-44 overflow-y-auto"],
      },
      {
        archivo: 'src/components/ModalVincularHermano.tsx',
        sinScrollEnEmbebido: ["? 'p-4 sm:p-6 space-y-4'"],
      },
      {
        archivo: 'src/components/ModalGenerarDeudaManual.tsx',
        sinScrollEnEmbebido: ["? 'p-4 sm:p-6 space-y-4'"],
      },
    ];

    for (const { archivo } of casos) {
      const src = leer(archivo);
      assert.ok(
        src.includes('overflow-y-auto flex-1 min-h-0 overscroll-contain'),
        `${archivo} debe habilitar scroll con min-h-0 y overscroll-contain en modo standalone`,
      );
      assert.ok(
        src.includes('max-h-[9'),
        `${archivo} debe acotar altura en modo standalone con max-h-[9*dvh]`,
      );
      assert.ok(
        src.includes('{!embedded && ('),
        `${archivo} debe ocultar su cabecera duplicada cuando embedded={true}`,
      );
    }

    const editarFamilia = leer('src/components/ModalEditarFamilia.tsx');
    assert.equal(
      editarFamilia.includes('max-h-44 overflow-y-auto'),
      false,
      'ModalEditarFamilia no debe tener una lista vertical con scroll anidado innecesario',
    );
    assert.ok(editarFamilia.includes("? 'bg-surface border border-rule rounded-2xl w-full overflow-clip'"));

    const vincularHermano = leer('src/components/ModalVincularHermano.tsx');
    assert.ok(
      vincularHermano.includes("embedded ? 'space-y-2' : 'max-h-60 overflow-y-auto space-y-2 pr-1'"),
      'ModalVincularHermano no debe anidar scroll en su lista cuando está embebido',
    );

    const cobrar = leer('src/components/ModalCobrarDeuda.tsx');
    assert.ok(cobrar.includes("${embedded ? '' : 'min-h-0 overflow-y-auto overscroll-contain'}"));

    const alta = leer('src/components/ModalAltaMiembro.tsx');
    assert.ok(
      alta.includes(
        "embedded ? 'space-y-4 text-sm' : 'p-5 sm:p-6 space-y-4 text-sm overflow-y-auto flex-1 min-h-0 overscroll-contain'",
      ),
    );
    assert.ok(
      alta.includes(
        "embedded ? 'space-y-4 text-[13px]' : 'p-4 sm:p-6 space-y-4 text-[13px] overflow-y-auto flex-1 min-h-0 overscroll-contain'",
      ),
    );

    const importar = leer('src/components/ModalImportarMiembros.tsx');
    assert.equal(
      /fixed inset-0[^"]*overflow-y-auto/.test(importar),
      false,
      'ModalImportarMiembros no debe tener overflow-y-auto en el backdrop',
    );
    assert.ok(importar.includes('max-h-[92dvh]'));
    assert.ok(importar.includes('overflow-y-auto flex-1 min-h-0 overscroll-contain'));
  });

  it('modales standalone acotan altura con max-h- y tienen cuerpo scrolleable con min-h-0 y overscroll-contain', () => {
    const modalesStandalone = [
      'src/components/ModalCrearRubro.tsx',
      'src/components/ModalAgregarCuenta.tsx',
      'src/components/BotonInstalarPwa.tsx',
      'src/components/BotonLlamarMiembro.tsx',
      'src/components/ModalTraspasoCuentas.tsx',
      'src/components/ModalConfirmacion.tsx',
      'src/components/ThemeCustomizerModal.tsx',
      'src/components/progresion/CartaExploracionModal.tsx',
      'src/components/layout/CommandPaletteModal.tsx',
      'src/components/ModalCobroCampamento.tsx',
      'src/components/ModalPlanCuotaMensual.tsx',
      'src/components/ModalCargarPedidoEvento.tsx',
      'src/components/ModalCrearEventoEconomico.tsx',
      'src/components/ModalRegistrarGasto.tsx',
      'src/components/ModalRegistrarIngreso.tsx',
      'src/components/ModalGestionRubros.tsx',
      'src/components/ModalHistorialSeccion.tsx',
      'src/components/ModalTicketQR.tsx',
      'src/components/PanelAdminRamas.tsx',
      'src/components/PanelGestorRoles.tsx',
    ];

    for (const archivo of modalesStandalone) {
      const src = leer(archivo);

      assert.ok(
        /max-h-\[/.test(src),
        `${archivo} debe definir una altura máxima (max-h-[...]) para poder scrollear en móvil`,
      );
      assert.ok(
        src.includes('overflow-y-auto'),
        `${archivo} debe habilitar overflow-y-auto en su cuerpo`,
      );
      assert.ok(
        src.includes('min-h-0'),
        `${archivo} debe incluir min-h-0 en su contenedor flex scrolleable`,
      );
      assert.ok(
        src.includes('overscroll-contain'),
        `${archivo} debe incluir overscroll-contain en su contenedor scrolleable`,
      );
      assert.equal(
        /fixed inset-0[^"]*items-center[^"]*overflow-y-auto/.test(src),
        false,
        `${archivo} no debe combinar fixed inset-0 + items-center + overflow-y-auto en el backdrop`,
      );
    }

    const traspaso = leer('src/components/ModalTraspasoCuentas.tsx');
    assert.ok(
      traspaso.includes('id="modal-traspaso-title"'),
      'ModalTraspasoCuentas debe conservar id="modal-traspaso-title"',
    );

    const carta = leer('src/components/progresion/CartaExploracionModal.tsx');
    assert.equal(carta.includes('max-h-[94vh]'), false);
    assert.ok(carta.includes('max-h-[94dvh]'));
  });
});
