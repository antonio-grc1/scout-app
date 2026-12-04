import { describe, expect, it } from 'vitest';
import { doblarLineaIcs } from './ics.util.js';

describe('doblarLineaIcs', () => {
  it('deja intactas las líneas de hasta 75 octetos', () => {
    const linea = `SUMMARY:${'a'.repeat(67)}`;
    expect(doblarLineaIcs(linea)).toBe(linea);
  });

  it('corta por octetos UTF-8 sin partir emojis ni tildes', () => {
    const linea = `DESCRIPTION:${'Campamento ñandú 🏕️ '.repeat(12)}`;
    const doblada = doblarLineaIcs(linea);
    const partes = doblada.split('\r\n');
    expect(partes.length).toBeGreaterThan(1);
    for (const [i, parte] of partes.entries()) {
      expect(Buffer.byteLength(parte, 'utf8')).toBeLessThanOrEqual(75);
      if (i > 0) expect(parte.startsWith(' ')).toBe(true);
      expect(parte).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    }
    const desplegada = partes.map((p, i) => (i === 0 ? p : p.slice(1))).join('');
    expect(desplegada).toBe(linea);
  });
});
