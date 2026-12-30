import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Secciones de la app que los avisos mencionan en el texto ("Mi espacio > Mis cuotas",
 * "Mi espacio → Mis cuotas", "la sección Campamentos"…). Se convierten en enlaces.
 * `texto` es la parte que queda como enlace; el resto de la coincidencia queda como texto.
 */
const SECCIONES: Array<{ patron: RegExp; ruta: string }> = [
  { patron: /Mi espacio\s*[>→]\s*Mis cuotas/, ruta: '/mi-espacio?tab=cuotas' },
  { patron: /Mi espacio\s*[>→]\s*Mi legajo/, ruta: '/mi-espacio?tab=legajo' },
  { patron: /Mi espacio\s*[>→]\s*Mi progresión/, ruta: '/mi-espacio?tab=progresion' },
  { patron: /Mi espacio\s*[>→]\s*Mi asistencia/, ruta: '/mi-espacio?tab=asistencia' },
  { patron: /Tesorería\s*[>→]\s*Comprobantes/, ruta: '/tesoreria?sub=comprobantes' },
  { patron: /Avisos\s*[>→]\s*Encuestas/, ruta: '/avisos?tab=encuestas' },
  { patron: /Organización\s*[>→]\s*Recordatorios/, ruta: '/organizacion?tab=recordatorios' },
  { patron: /Organización\s*[>→]\s*Correo institucional/, ruta: '/organizacion?tab=correo' },
  { patron: /(?<=sección )Campamentos\b/, ruta: '/campamentos' },
  { patron: /Calendario(?= de la app)/, ruta: '/calendario' },
  { patron: /(?<=\ben )Pases\b/, ruta: '/pases' },
  { patron: /(?<=\ben )Asistencia\b/, ruta: '/asistencia' },
];

const PATRON_TOTAL = new RegExp(SECCIONES.map((s) => `(${s.patron.source})`).join('|'), 'g');

/** Texto de un aviso con las secciones mencionadas como enlaces a la app. */
export const TextoAviso: React.FC<{ texto: string; onNavegar?: () => void }> = ({ texto, onNavegar }) => {
  const partes: React.ReactNode[] = [];
  let desde = 0;
  for (const m of texto.matchAll(PATRON_TOTAL)) {
    const indice = m.slice(1).findIndex((g) => g !== undefined);
    if (indice < 0 || m.index === undefined) continue;
    if (m.index > desde) partes.push(texto.slice(desde, m.index));
    partes.push(
      <Link
        key={m.index}
        to={SECCIONES[indice].ruta}
        onClick={(e) => {
          // Dentro de una tarjeta clickeable: no expandir/colapsar, solo navegar.
          e.stopPropagation();
          onNavegar?.();
        }}
        className="font-semibold text-brand underline underline-offset-2 hover:opacity-80"
      >
        {m[0]}
      </Link>,
    );
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) partes.push(texto.slice(desde));
  return <>{partes}</>;
};
