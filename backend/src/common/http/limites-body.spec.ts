import { describe, expect, it } from 'vitest';
import { esRutaConArchivos } from './limites-body.js';

describe('esRutaConArchivos', () => {
  it.each([
    '/api/tesoreria/comprobantes',
    '/api/biblioteca',
    '/api/biblioteca/12',
    '/api/tesoreria/pagos/45/recibo/enviar-correo',
    '/api/legajos/plantillas',
    '/api/legajos/plantillas/3',
  ])('admite archivos en %s', (p) => expect(esRutaConArchivos(p)).toBe(true));

  it.each([
    '/api/auth/login',
    '/api/miembros/mi-perfil',
    '/api/legajos/entregas',
    '/api/tesoreria/comprobantes/4/aprobar',
    '/api/bibliotecas',
    '/api/tesoreria/pagos/45',
  ])('deja %s en el límite general', (p) => expect(esRutaConArchivos(p)).toBe(false));
});
