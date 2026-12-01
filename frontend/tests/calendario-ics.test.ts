import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { construirContenidoIcs } from '../src/utils/exportadorIcs.ts';

describe('exportadorIcs — RFC 5545', () => {
  it('genera eventos de todo el día con DTEND exclusivo (día siguiente) y escapa caracteres especiales', () => {
    const ics = construirContenidoIcs(
      [
        {
          uid: 'campamento-7',
          titulo: 'Campamento de Otoño, Rama Scout; 2026',
          descripcion: 'Llevar bolsa de dormir\nLinterna y abrigo',
          lugar: 'Alta Gracia, Córdoba',
          fechaInicio: '2026-05-23',
          fechaFin: '2026-05-25',
          todoElDia: true,
        },
      ],
      'Grupo Scout Juan XXIII',
      new Date('2026-05-01T12:00:00.000Z'),
    );

    assert.ok(ics.includes('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.includes('X-WR-TIMEZONE:America/Argentina/Buenos_Aires\r\n'));
    assert.ok(ics.includes('DTSTART;VALUE=DATE:20260523\r\n'));
    // RFC 5545: DTEND en eventos VALUE=DATE es exclusivo (25 -> 26)
    assert.ok(ics.includes('DTEND;VALUE=DATE:20260526\r\n'));
    assert.ok(ics.includes('SUMMARY:Campamento de Otoño\\, Rama Scout\\; 2026\r\n'));
    assert.ok(ics.includes('DESCRIPTION:Llevar bolsa de dormir\\nLinterna y abrigo\r\n'));
    assert.ok(ics.includes('LOCATION:Alta Gracia\\, Córdoba\r\n'));
    assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  });

  it('convierte horarios de Argentina GMT-3 a UTC y usa +1h cuando falta fechaFin', () => {
    const ics = construirContenidoIcs(
      [
        {
          uid: 'actividad-12',
          titulo: 'Reunión de Padres',
          fechaInicio: '2026-06-13T14:30:00.000-03:00',
          fechaFin: null,
          todoElDia: false,
        },
      ],
      'Grupo Scout Juan XXIII',
      new Date('2026-06-01T00:00:00.000Z'),
    );

    // 14:30 GMT-3 = 17:30Z, duración por defecto 1h -> 18:30Z
    assert.ok(ics.includes('DTSTART:20260613T173000Z\r\n'));
    assert.ok(ics.includes('DTEND:20260613T183000Z\r\n'));
  });
});
