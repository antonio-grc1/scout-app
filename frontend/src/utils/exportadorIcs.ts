export interface EventoIcs {
  uid: string;
  titulo: string;
  descripcion?: string | null;
  lugar?: string | null;
  /** Fecha/hora ISO de inicio (para eventos con hora) o YYYY-MM-DD (para todo el día). */
  fechaInicio: string;
  /** Fecha/hora ISO de fin (opcional). Para todo el día es inclusiva (YYYY-MM-DD). */
  fechaFin?: string | null;
  todoElDia?: boolean;
}

function escaparTextoIcs(texto: string): string {
  return texto
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

const UTF8_ENCODER = new TextEncoder();

/** Parte líneas largas en bloques <= 75 octetos UTF-8 sin cortar caracteres multibyte (RFC 5545 §3.1). */
function doblarLineaIcs(linea: string): string {
  if (UTF8_ENCODER.encode(linea).length <= 75) return linea;
  const partes: string[] = [];
  let actual = '';
  let bytesActual = 0;
  let limite = 75;

  for (const ch of linea) {
    const chBytes = UTF8_ENCODER.encode(ch).length;
    if (bytesActual > 0 && bytesActual + chBytes > limite) {
      partes.push(partes.length === 0 ? actual : ` ${actual}`);
      actual = ch;
      bytesActual = chBytes;
      limite = 74;
    } else {
      actual += ch;
      bytesActual += chBytes;
    }
  }
  if (actual.length > 0) {
    partes.push(partes.length === 0 ? actual : ` ${actual}`);
  }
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

function sanitizarNombreArchivo(texto: string): string {
  return (
    texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'evento_scout'
  );
}

export function construirContenidoIcs(
  eventos: readonly EventoIcs[],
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
  ];

  for (const ev of eventos) {
    lineas.push('BEGIN:VEVENT');
    lineas.push(`UID:${escaparTextoIcs(ev.uid)}@juanxxiii.scout`);
    lineas.push(`DTSTAMP:${dtstamp}`);

    if (ev.todoElDia) {
      const inicioDia = ev.fechaInicio.slice(0, 10);
      const finInclusivo = (ev.fechaFin || inicioDia).slice(0, 10);
      const finExclusivo = sumarUnDiaIso(finInclusivo);
      lineas.push(`DTSTART;VALUE=DATE:${formatearSoloFechaIcs(inicioDia)}`);
      lineas.push(`DTEND;VALUE=DATE:${formatearSoloFechaIcs(finExclusivo)}`);
    } else {
      const inicioDate = new Date(ev.fechaInicio);
      const finDate = ev.fechaFin
        ? new Date(ev.fechaFin)
        : new Date(inicioDate.getTime() + 60 * 60 * 1000);
      if (!Number.isNaN(inicioDate.getTime())) {
        lineas.push(`DTSTART:${formatearFechaUtcIcs(inicioDate)}`);
        const finValido =
          !Number.isNaN(finDate.getTime()) && finDate.getTime() > inicioDate.getTime()
            ? finDate
            : new Date(inicioDate.getTime() + 60 * 60 * 1000);
        lineas.push(`DTEND:${formatearFechaUtcIcs(finValido)}`);
      }
    }

    lineas.push(`SUMMARY:${escaparTextoIcs(ev.titulo)}`);
    if (ev.descripcion?.trim()) {
      lineas.push(`DESCRIPTION:${escaparTextoIcs(ev.descripcion.trim())}`);
    }
    if (ev.lugar?.trim()) {
      lineas.push(`LOCATION:${escaparTextoIcs(ev.lugar.trim())}`);
    }
    lineas.push('END:VEVENT');
  }

  lineas.push('END:VCALENDAR');
  return `${lineas.map(doblarLineaIcs).join('\r\n')}\r\n`;
}

function dispararDescargaIcs(contenido: string, nombreBase: string): void {
  const blob = new Blob([contenido], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.setAttribute('download', `${sanitizarNombreArchivo(nombreBase)}.ics`);
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export function descargarCalendarioIcs(
  eventos: readonly EventoIcs[],
  nombreArchivo: string,
): void {
  const contenido = construirContenidoIcs(eventos);
  dispararDescargaIcs(contenido, nombreArchivo);
}

/**
 * Genera el enlace directo para agendar un evento puntual al instante en Google Calendar.
 * Usa el formato oficial `action=TEMPLATE` (fechas exclusivas para todo el día o UTC para con hora).
 */
export function construirUrlGoogleCalendar(evento: EventoIcs): string {
  const params = new URLSearchParams();
  params.set('action', 'TEMPLATE');
  params.set('text', evento.titulo);
  params.set('ctz', 'America/Argentina/Buenos_Aires');

  if (evento.todoElDia) {
    const inicioDia = evento.fechaInicio.slice(0, 10);
    const finInclusivo = (evento.fechaFin || inicioDia).slice(0, 10);
    const finExclusivo = sumarUnDiaIso(finInclusivo);
    params.set('dates', `${formatearSoloFechaIcs(inicioDia)}/${formatearSoloFechaIcs(finExclusivo)}`);
  } else {
    const inicioDate = new Date(evento.fechaInicio);
    if (!Number.isNaN(inicioDate.getTime())) {
      const finDate = evento.fechaFin
        ? new Date(evento.fechaFin)
        : new Date(inicioDate.getTime() + 60 * 60 * 1000);
      const finValido =
        !Number.isNaN(finDate.getTime()) && finDate.getTime() > inicioDate.getTime()
          ? finDate
          : new Date(inicioDate.getTime() + 60 * 60 * 1000);
      params.set('dates', `${formatearFechaUtcIcs(inicioDate)}/${formatearFechaUtcIcs(finValido)}`);
    }
  }

  if (evento.descripcion?.trim()) {
    params.set('details', evento.descripcion.trim().slice(0, 1500));
  }
  if (evento.lugar?.trim()) {
    params.set('location', evento.lugar.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
