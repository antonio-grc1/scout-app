import { describe, expect, it } from 'vitest';
import { cookiesSeguras, crearVerificadorOrigen, esPedidoCruzadoRechazado, origenesConfigurados } from './origenes.js';

describe('orígenes permitidos', () => {
  it('sin CORS_ORIGIN en producción solo acepta APP_URL (antes aceptaba cualquiera fuera de producción)', () => {
    const prod = crearVerificadorOrigen({ appUrl: 'https://app.juanxxiii.org/', produccion: true });
    expect(prod('https://app.juanxxiii.org')).toBe(true);
    expect(prod('https://evil.com')).toBe(false);
    expect(prod('http://localhost:5173')).toBe(false);

    const dev = crearVerificadorOrigen({ appUrl: 'http://localhost:5173', produccion: false });
    expect(dev('http://192.168.0.20:5173')).toBe(true);
    expect(dev('https://evil.com')).toBe(false);
  });

  it('une CORS_ORIGIN y APP_URL, ignora "*" y un APP_URL localhost en producción', () => {
    expect(
      origenesConfigurados({ corsOrigin: '*, https://a.com/ ,https://b.com', appUrl: 'http://localhost:5173', produccion: true }),
    ).toEqual(['https://a.com', 'https://b.com']);
  });

  it('rechaza pedidos que modifican datos desde otro origen, salvo que coincida con el host del pedido', () => {
    const permitido = crearVerificadorOrigen({ appUrl: 'https://app.juanxxiii.org', produccion: true });
    const pedido = (method: string, headers: Record<string, string>) => ({ method, headers });
    expect(esPedidoCruzadoRechazado(pedido('POST', { origin: 'https://evil.com', host: 'api.onrender.com' }), permitido)).toBe(true);
    expect(esPedidoCruzadoRechazado(pedido('GET', { origin: 'https://evil.com' }), permitido)).toBe(false);
    expect(esPedidoCruzadoRechazado(pedido('POST', {}), permitido)).toBe(false);
    expect(esPedidoCruzadoRechazado(pedido('DELETE', { origin: 'https://app.juanxxiii.org' }), permitido)).toBe(false);
    expect(
      esPedidoCruzadoRechazado(
        pedido('POST', { origin: 'https://otro-dominio.vercel.app', 'x-forwarded-host': 'otro-dominio.vercel.app', host: 'api.onrender.com' }),
        permitido,
      ),
    ).toBe(false);
  });

  it('cookies seguras en producción o con APP_URL https', () => {
    expect(cookiesSeguras('production', 'http://localhost:5173')).toBe(true);
    expect(cookiesSeguras(undefined, 'https://app.juanxxiii.org')).toBe(true);
    expect(cookiesSeguras('development', 'http://localhost:5173')).toBe(false);
  });
});
