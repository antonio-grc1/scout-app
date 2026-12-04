import type { ItemCalendario } from './calendario.service.js';

function escaparTextoIcs(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Parte líneas largas en bloques de a lo sumo 75 octetos UTF-8 (RFC 5545 §3.1), contando el espacio
 * inicial de cada continuación. Corta entre puntos de código: antes se contaban unidades UTF-16 y una
 * línea con tildes o emojis superaba los 75 octetos o partía un emoji al medio.
 */
export function doblarLineaIcs(linea: string): string {
  if (Buffer.byteLength(linea, 'utf8') <= 75) return linea;
  const partes: string[] = [];
  let actual = '';
  let bytes = 0;
  for (const ch of linea) {
    const n = Buffer.byteLength(ch, 'utf8');
    if (bytes + n > 75) {
      partes.push(actual);
      actual = ' ';
      bytes = 1;
    }
    actual += ch;
    bytes += n;
  }
  partes.push(actual);
  return partes.join('\r\n');
}

function formatearFechaUtcIcs(fecha: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${fecha.getUTCFullYear()}` +
    `${pad(fecha.getUTCMonth() + 1)}` +
    `${pad(fecha.getUTCDate())}T` +
    `${pad(fecha.getUTCHours())}` +
    `${pad(fecha.getUTCMinutes())}` +
    `${pad(fecha.getUTCSeconds())}Z`
  );
}

function formatearSoloFechaIcs(fechaIso: string): string {
  return fechaIso.slice(0, 10).replace(/-/g, '');
}

function sumarUnDiaIso(fechaIso: string): string {
  const [y, m, d] = fechaIso.slice(0, 10).split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

export function construirFeedIcs(
  items: readonly ItemCalendario[],
  nombreCalendario = 'Grupo Scout Juan XXIII',
  ahora: Date = new Date(),
): string {
  const dtstamp = formatearFechaUtcIcs(ahora);
  const lineas: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Grupo Scout Juan XXIII//Scout App//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escaparTextoIcs(nombreCalendario)}`,
    'X-WR-TIMEZONE:America/Argentina/Buenos_Aires',
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
    'X-PUBLISHED-TTL:PT12H',
  ];

  for (const item of items) {
    lineas.push('BEGIN:VEVENT');
    lineas.push(`UID:${escaparTextoIcs(item.id)}@juanxxiii.scout`);
    lineas.push(`DTSTAMP:${dtstamp}`);
    lineas.push('STATUS:CONFIRMED');

    if (item.todoElDia) {
      const inicioDia = item.fechaInicioLocal.slice(0, 10);
      const finInclusivo = (item.fechaFinLocal || inicioDia).slice(0, 10);
      const finExclusivo = sumarUnDiaIso(finInclusivo);
      lineas.push(`DTSTART;VALUE=DATE:${formatearSoloFechaIcs(inicioDia)}`);
      lineas.push(`DTEND;VALUE=DATE:${formatearSoloFechaIcs(finExclusivo)}`);
    } else {
      const inicioDate = new Date(item.fechaInicio);
      if (!Number.isNaN(inicioDate.getTime())) {
        const finDate = item.fechaFin
          ? new Date(item.fechaFin)
          : new Date(inicioDate.getTime() + 60 * 60 * 1000);
        const finValido =
          !Number.isNaN(finDate.getTime()) && finDate.getTime() > inicioDate.getTime()
            ? finDate
            : new Date(inicioDate.getTime() + 60 * 60 * 1000);
        lineas.push(`DTSTART:${formatearFechaUtcIcs(inicioDate)}`);
        lineas.push(`DTEND:${formatearFechaUtcIcs(finValido)}`);
      }
    }

    lineas.push(`SUMMARY:${escaparTextoIcs(item.titulo)}`);

    const partesDesc: string[] = [];
    if (item.unidadNombre) {
      partesDesc.push(`Sección: ${item.unidadNombre}`);
    } else {
      partesDesc.push('Todo el grupo');
    }
    if (item.descripcion?.trim()) {
      partesDesc.push(item.descripcion.trim());
    }
    if (partesDesc.length > 0) {
      lineas.push(`DESCRIPTION:${escaparTextoIcs(partesDesc.join('\n'))}`);
    }
    if (item.lugar?.trim()) {
      lineas.push(`LOCATION:${escaparTextoIcs(item.lugar.trim())}`);
    }

    lineas.push('END:VEVENT');
  }

  lineas.push('END:VCALENDAR');
  return `${lineas.map(doblarLineaIcs).join('\r\n')}\r\n`;
}
