import { describe, expect, it } from 'vitest';
import { CrearActividadCalendarioSchema, EditarActividadCalendarioSchema } from '../src/calendario/calendario.dto.js';
import { CrearPlantillaSchema, EditarPlantillaSchema } from '../src/legajos/legajos.dto.js';
import { EditarMiembroSchema } from '../src/miembros/miembros.dto.js';
import { EditarRamaSchema, EditarUnidadSchema } from '../src/organizacion/organizacion.dto.js';
import { CrearPlanCuotaMensualSchema, EditarConceptoSchema, EditarPlanCuotaMensualSchema } from '../src/tesoreria/tesoreria.dto.js';

describe('Ediciones parciales', () => {
  it.each([
    ['plan mensual', EditarPlanCuotaMensualSchema],
    // `sincronizarCargos` es una opción del pedido, no un dato guardado.
    ['concepto', EditarConceptoSchema.omit({ sincronizarCargos: true })],
    ['plantilla', EditarPlantillaSchema],
    ['actividad', EditarActividadCalendarioSchema],
    ['rama', EditarRamaSchema],
    ['sección', EditarUnidadSchema],
    ['miembro', EditarMiembroSchema],
  ])('editar %s no agrega valores que el pedido no mandó', (_nombre, schema) => {
    const r = schema.safeParse({});
    expect(r.success ? r.data : {}).toEqual({});
  });

  it('el alta sigue completando los valores por defecto', () => {
    expect(CrearPlanCuotaMensualSchema.parse({ nombre: 'Cuota', cicloAnio: 2026, montoMensual: 100 })).toMatchObject({
      diaVencimiento: 10,
      mesesHabilitados: [],
      destinatarioTipo: 'PROTAGONISTAS',
    });
    expect(CrearActividadCalendarioSchema.parse({ titulo: 'Salida', fechaInicio: '2026-12-20' })).toMatchObject({
      tipo: 'REUNION_ESPECIAL',
      todoElDia: false,
      destinatarioTipo: 'TODOS',
    });
    expect(CrearPlantillaSchema.shape.activa.parse(undefined)).toBe(true);
  });
});
