import { describe, expect, it } from 'vitest';
import { GuardarEntregaSchema, MAX_BYTES_RESPUESTAS_LEGAJO } from '../legajos/legajos.dto.js';
import { ActualizarMiPerfilSchema, MAX_BYTES_DATOS_FIJOS } from './miembros.dto.js';

describe('tamaño de los JSON de perfil y legajo', () => {
  it('rechaza un datosFijosJson más grande que el tope', () => {
    const chico = ActualizarMiPerfilSchema.safeParse({ datosFijosJson: { alergias: 'ninguna' } });
    const grande = ActualizarMiPerfilSchema.safeParse({
      datosFijosJson: { observaciones: 'x'.repeat(MAX_BYTES_DATOS_FIJOS) },
    });
    expect(chico.success).toBe(true);
    expect(grande.success).toBe(false);
  });

  it('rechaza respuestas de legajo más grandes que el tope', () => {
    const base = { usuarioId: 1, plantillaId: 1, cicloAnio: 2026 };
    expect(GuardarEntregaSchema.safeParse({ ...base, respuestas: { nombre: 'Ana' } }).success).toBe(true);
    expect(
      GuardarEntregaSchema.safeParse({ ...base, respuestas: { texto: 'x'.repeat(MAX_BYTES_RESPUESTAS_LEGAJO) } })
        .success,
    ).toBe(false);
  });
});
