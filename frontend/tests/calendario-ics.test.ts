import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { construirContenidoIcs, construirUrlGoogleCalendar } from '../src/utils/exportadorIcs.ts';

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

  it('construirUrlGoogleCalendar genera enlaces TEMPLATE válidos para todo el día y con horario', () => {
    const urlTodoElDia = new URL(
      construirUrlGoogleCalendar({
        uid: 'camp-1',
        titulo: 'Campamento de Invierno',
        descripcion: 'Llevar abrigo',
        lugar: 'Córdoba',
        fechaInicio: '2026-07-10',
        fechaFin: '2026-07-12',
        todoElDia: true,
      }),
    );
    assert.equal(urlTodoElDia.origin + urlTodoElDia.pathname, 'https://calendar.google.com/calendar/render');
    assert.equal(urlTodoElDia.searchParams.get('action'), 'TEMPLATE');
    assert.equal(urlTodoElDia.searchParams.get('text'), 'Campamento de Invierno');
    assert.equal(urlTodoElDia.searchParams.get('dates'), '20260710/20260713');
    assert.equal(urlTodoElDia.searchParams.get('location'), 'Córdoba');
    assert.equal(urlTodoElDia.searchParams.get('details'), 'Llevar abrigo');

    const urlConHora = new URL(
      construirUrlGoogleCalendar({
        uid: 'act-2',
        titulo: 'Reunión de Familias',
        fechaInicio: '2026-06-13T14:30:00.000-03:00',
        fechaFin: null,
        todoElDia: false,
      }),
    );
    assert.equal(urlConHora.searchParams.get('dates'), '20260613T173000Z/20260613T183000Z');
  });

  it('dobla líneas largas respetando el límite de 75 octetos UTF-8 con tildes y emojis', () => {
    const encoder = new TextEncoder();
    const ics = construirContenidoIcs(
      [
        {
          uid: 'utf8-fold',
          titulo: 'Reunión de campamento — acción, unión y celebración 🏕️⛺🔥',
          descripcion: 'Información importante: llevar carpa, bolsa de dormir, abrigo, linterna y documentación actualizada 🧭🎒'.repeat(2),
          fechaInicio: '2026-08-15',
          todoElDia: true,
        },
      ],
      'Grupo Scout Juan XXIII',
      new Date('2026-08-01T00:00:00.000Z'),
    );

    const lineas = ics.split('\r\n');
    for (const linea of lineas) {
      assert.ok(
        encoder.encode(linea).length <= 75,
        `Línea excede 75 bytes UTF-8 (${encoder.encode(linea).length}): ${linea}`,
      );
      assert.equal(/[\uD800-\uDBFF]$/.test(linea), false, 'Línea corta un par sustituto alto');
      assert.equal(/^[\uDC00-\uDFFF]/.test(linea.trimStart()), false, 'Línea empieza con par sustituto bajo');
    }
  });
});
