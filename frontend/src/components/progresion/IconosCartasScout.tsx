import React from 'react';
import type { AreaCartaScoutId, TipoDesafioCarta } from '../../data/cartasExploracionScout';

interface IconoAreaProps {
  area: AreaCartaScoutId;
  className?: string;
}

/**
 * Íconos vectoriales livianos inspirados en los 4 símbolos oficiales de las
 * Cartas de Exploración (Scouts de Argentina). Ocupan <2 KB en total.
 */
export const IconoAreaCarta: React.FC<IconoAreaProps> = ({ area, className = 'w-6 h-6' }) => {
  switch (area) {
    case 'salud-bienestar':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          <circle cx="17" cy="12" r="4.5" fill="currentColor" />
          <circle cx="31.5" cy="24.5" r="4" fill="currentColor" />
          <path
            d="M10.5 23.5c0-4.2 3.8-7 8.4-6.4 3.5.5 6.8 2.4 10.6 1.5 3.6-.8 7.5 1.2 8 4.9.2 1.6-.5 3.1-1.6 4.1-2-2.6-5.2-3.5-8.4-2.5-3.2 1-5.8 3.6-6.2 7.2-.2 1.6.1 3.1.8 4.4-5.9-1.1-11.6-6.2-11.6-13.2Z"
            fill="currentColor"
          />
          <path
            d="M24.2 35.8c.5-3.6 3.5-6.1 7.1-6.1 2.2 0 4.3 1 5.6 2.6-2.3 3.7-6.8 5.9-11.6 5.5-.7-.1-1.2-.9-1.1-2Z"
            fill="currentColor"
          />
        </svg>
      );

    case 'paz-desarrollo':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          {/* Mano abierta + paloma / rama de olivo */}
          <path
            d="M27.5 13.5c.8-1 2.2-.8 2.6.4l1.3 4.5 3.7-3.8c.9-.9 2.4-.5 2.7.7l-.9 5.5 4.3-2.2c1.1-.6 2.3.5 1.9 1.7l-3.4 8.7c-1.8 4.6-6.2 7.7-11.1 7.7-5.1 0-9.6-3.2-11.4-8.1l-.9-2.5c-.5-1.4.4-2.9 1.8-3.1 2.1-.3 4.3.7 5.7 2.4l.7-8.7c.1-1.3 1.4-2.1 2.5-1.5l.5-1.7Z"
            fill="currentColor"
          />
          <path
            d="M15.8 21.5c-3.5-.6-6.4-2.8-8-6 2.9-.5 5.8.6 7.8 2.7.7.8 1.2 1.9 1.3 3.1l-1.1.2Z"
            fill="currentColor"
          />
          <path
            d="M14.2 26.8c-3.2.8-6.4-.3-8.5-2.7 2.4-1.5 5.4-1.7 8-.5.9.4 1.7 1.1 2.3 1.9l-1.8 1.3Z"
            fill="currentColor"
          />
          <circle cx="11.2" cy="12.5" r="2.1" fill="currentColor" />
        </svg>
      );

    case 'ambiente':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          {/* Silueta humana con corona de hojas */}
          <circle cx="24" cy="21" r="3.4" fill="currentColor" />
          <path
            d="M16.2 19.6c1.6 3.5 4.4 5.9 7.8 6.4 3.4-.5 6.2-2.9 7.8-6.4 1.1-.4 2.3.4 2.1 1.6-.9 4.2-3.7 7.6-7.4 9.2l1.6 10.6c.2 1.2-.8 2.2-2 2-1.1-.2-1.8-1-2.1-2.1l-1.3-5.2-1.3 5.2c-.3 1.1-1 1.9-2.1 2.1-1.2.2-2.2-.8-2-2l1.6-10.6c-3.7-1.6-6.5-5-7.4-9.2-.2-1.2 1-2 2.1-1.6Z"
            fill="currentColor"
          />
          <path
            d="M24 5.5c2.2 2.4 2.5 5.8.8 8.3-2.5-.8-4.2-3.4-3.7-6.1.3-1 .9-1.8 2.9-2.2Z"
            fill="currentColor"
          />
          <path
            d="M13.5 9.2c3 .6 5.3 3 5.6 6-2.8.8-5.8-.7-6.9-3.4-.4-1-.3-2 1.3-2.6Z"
            fill="currentColor"
          />
          <path
            d="M34.5 9.2c-3 .6-5.3 3-5.6 6 2.8.8 5.8-.7 6.9-3.4.4-1 .3-2-1.3-2.6Z"
            fill="currentColor"
          />
          <path
            d="M7.5 16.5c2.8-.6 5.7.6 7.2 3-2.2 1.8-5.4 1.6-7.4-.4-.6-.6-.7-1.8.2-2.6Z"
            fill="currentColor"
          />
          <path
            d="M40.5 16.5c-2.8-.6-5.7.6-7.2 3 2.2 1.8 5.4 1.6 7.4-.4.6-.6.7-1.8-.2-2.6Z"
            fill="currentColor"
          />
        </svg>
      );

    case 'habilidades-vida':
      return (
        <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden="true">
          {/* Estrella / chispa superior + dos personas celebrando */}
          <path
            d="M24 5l1.7 4.4 4.4-1.7-1.7 4.4 4.4 1.7-4.4 1.7 1.7 4.4-4.4-1.7L24 22.6l-1.7-4.4-4.4 1.7 1.7-4.4-4.4-1.7 4.4-1.7-1.7-4.4 4.4 1.7L24 5Z"
            fill="currentColor"
          />
          <circle cx="16.5" cy="25.5" r="3" fill="currentColor" />
          <circle cx="31.5" cy="24" r="3.4" fill="currentColor" />
          <path
            d="M11.5 23.2c1.6 3.2 4 4.8 6.8 5.3 1.5.3 2.5 1.7 2.2 3.2l-1.5 8.8c-.2 1.2-1.3 2-2.5 1.8-1.1-.2-1.9-1.2-1.8-2.3l.6-6.2c-3.1-1.6-5.2-4.7-5.8-8.7-.2-1.2.9-2.2 2-1.9Z"
            fill="currentColor"
          />
          <path
            d="M37 20.5c1.1-.3 2.2.7 2 1.9-.7 5-3.4 8.9-7.4 10.8l.4 7c.1 1.2-.8 2.2-2 2.3-1.2.1-2.2-.8-2.4-2l-1-9.4c-.2-1.6.9-3.1 2.5-3.3 3.4-.5 6.1-2.8 7.9-7.3Z"
            fill="currentColor"
          />
        </svg>
      );
  }
};

/**
 * Medallón oficial con rosa de los vientos, estrellas y símbolo del área
 * (esquina superior izquierda de cada Carta de Exploración).
 */
export const EmblemaBrujulaArea: React.FC<{
  area: AreaCartaScoutId;
  className?: string;
}> = ({ area, className = 'w-16 h-16' }) => (
  <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
    <svg
      viewBox="0 0 88 88"
      fill="none"
      className="absolute inset-0 w-full h-full text-white"
      aria-hidden="true"
    >
      {/* Aro de brújula */}
      <circle cx="44" cy="44" r="26" stroke="currentColor" strokeWidth="3.2" opacity="0.95" />
      {/* 4 puntas cardinales */}
      <path d="M44 6 L48 18 L40 18 Z" fill="currentColor" />
      <path d="M44 82 L48 70 L40 70 Z" fill="currentColor" />
      <path d="M6 44 L18 40 L18 48 Z" fill="currentColor" />
      <path d="M82 44 L70 40 L70 48 Z" fill="currentColor" />
      {/* 4 puntas diagonales menores */}
      <path d="M18 18 L27 23 L23 27 Z" fill="currentColor" opacity="0.85" />
      <path d="M70 18 L65 27 L61 23 Z" fill="currentColor" opacity="0.85" />
      <path d="M18 70 L23 61 L27 65 Z" fill="currentColor" opacity="0.85" />
      <path d="M70 70 L61 65 L65 61 Z" fill="currentColor" opacity="0.85" />
      {/* Estrellitas decorativas */}
      <path d="M13 10 l1.5 3.5 3.5 1.5 -3.5 1.5 -1.5 3.5 -1.5 -3.5 -3.5 -1.5 3.5 -1.5 Z" fill="currentColor" opacity="0.9" />
      <path d="M77 12 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 Z" fill="currentColor" opacity="0.85" />
      <path d="M75 74 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 Z" fill="currentColor" opacity="0.85" />
    </svg>
    <IconoAreaCarta area={area} className="w-[46%] h-[46%] text-white relative z-10" />
  </div>
);

export const EmblemaHuellaArea: React.FC<{
  area: AreaCartaScoutId;
  className?: string;
}> = ({ area, className = 'w-16 h-16' }) => (
  <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
    <svg
      viewBox="0 0 88 88"
      fill="none"
      className="absolute inset-0 w-full h-full text-white"
      aria-hidden="true"
    >
      {/* Cuatro dedos de huella de lobo */}
      <ellipse cx="22" cy="30" rx="7.5" ry="10.5" transform="rotate(-18 22 30)" fill="currentColor" opacity="0.28" />
      <ellipse cx="37" cy="19" rx="7.5" ry="11" transform="rotate(-6 37 19)" fill="currentColor" opacity="0.28" />
      <ellipse cx="53" cy="19" rx="7.5" ry="11" transform="rotate(6 53 19)" fill="currentColor" opacity="0.28" />
      <ellipse cx="67" cy="30" rx="7.5" ry="10.5" transform="rotate(18 67 30)" fill="currentColor" opacity="0.28" />
      {/* Almohadilla central */}
      <circle cx="44" cy="54" r="22" stroke="currentColor" strokeWidth="3" fill="currentColor" fillOpacity="0.16" />
    </svg>
    <IconoAreaCarta area={area} className="w-[40%] h-[40%] text-white relative z-10 mt-3" />
  </div>
);

export const EmblemaElementosArea: React.FC<{
  area: AreaCartaScoutId;
  className?: string;
}> = ({ area, className = 'w-16 h-16' }) => (
  <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
    <svg
      viewBox="0 0 88 88"
      fill="none"
      className="absolute inset-0 w-full h-full text-white"
      aria-hidden="true"
    >
      {/* Rombo de los 4 Elementos (Tierra, Agua, Fuego, Aire) */}
      <rect
        x="44"
        y="8"
        width="50.9"
        height="50.9"
        rx="8"
        transform="rotate(45 44 8)"
        stroke="currentColor"
        strokeWidth="3"
        fill="currentColor"
        fillOpacity="0.16"
      />
      <circle cx="44" cy="44" r="21" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4" opacity="0.7" />
    </svg>
    <IconoAreaCarta area={area} className="w-[42%] h-[42%] text-white relative z-10" />
  </div>
);

interface FormaCheckDesafioProps {
  tipo: TipoDesafioCarta | 'sugerida';
  marcado: boolean;
  validado: boolean;
  color: string;
  invertido?: boolean;
  size?: number;
}

/**
 * Checkbox geométrico fiel al documento oficial:
 * - Requerido: cuadrado redondeado (squircle)
 * - Opcional: círculo
 * - Especialidad o rol: triángulo
 */
export const FormaCheckDesafio: React.FC<FormaCheckDesafioProps> = ({
  tipo,
  marcado,
  validado,
  color,
  invertido = false,
  size = 30,
}) => {
  const strokeColor = validado ? '#10b981' : invertido ? '#ffffff' : color;
  const fillColor = validado
    ? '#10b981'
    : marcado
      ? invertido
        ? '#ffffff'
        : color
      : 'transparent';
  const checkColor = validado ? '#ffffff' : invertido ? color : '#ffffff';

  if (tipo === 'requerido' || tipo === 'sugerida') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className="shrink-0 transition-transform duration-150"
        aria-hidden="true"
      >
        <rect
          x="3"
          y="3"
          width="26"
          height="26"
          rx="9"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="2.6"
        />
        {(marcado || validado) && (
          <path
            d="M10 16.5 L14.2 20.6 L22.4 11.8"
            stroke={checkColor}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    );
  }

  if (tipo === 'opcional') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className="shrink-0 transition-transform duration-150"
        aria-hidden="true"
      >
        <circle
          cx="16"
          cy="16"
          r="12.5"
          fill={fillColor}
          stroke={strokeColor}
          strokeWidth="2.6"
        />
        {(marcado || validado) && (
          <path
            d="M10.2 16.4 L14.2 20.4 L22.2 11.8"
            stroke={checkColor}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
    );
  }

  // especialidad_rol -> Triángulo
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      className="shrink-0 transition-transform duration-150"
      aria-hidden="true"
    >
      <path
        d="M16 4.2 L28.2 26.8 H3.8 Z"
        fill={fillColor}
        stroke={strokeColor}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      {(marcado || validado) && (
        <path
          d="M11.6 19.6 L14.8 22.8 L20.8 15.8"
          stroke={checkColor}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
};

/**
 * Curva punteada de sendero scout para separar secciones dentro de la carta.
 */
export const SenderoPunteadoSvg: React.FC<{ color: string; className?: string }> = ({
  color,
  className = 'w-full h-7',
}) => (
  <svg
    viewBox="0 0 400 28"
    fill="none"
    preserveAspectRatio="none"
    className={`pointer-events-none select-none ${className}`}
    aria-hidden="true"
  >
    <path
      d="M4 18 C 56 4, 108 26, 168 13 C 228 0, 276 26, 336 12 C 362 6, 382 14, 396 10"
      stroke={color}
      strokeWidth="2.4"
      strokeDasharray="8 7"
      strokeLinecap="round"
      opacity="0.7"
    />
  </svg>
);

/**
 * Trama topográfica sutil en SVG inline para dar textura de carta sin usar imágenes.
 */
export const TramaTopograficaFondo: React.FC<{ color?: string }> = ({ color = 'currentColor' }) => (
  <svg
    viewBox="0 0 400 260"
    fill="none"
    preserveAspectRatio="xMidYMid slice"
    className="absolute inset-0 w-full h-full pointer-events-none select-none opacity-[0.07] dark:opacity-[0.06]"
    aria-hidden="true"
  >
    <path
      d="M-20 40 C 60 10, 140 80, 230 45 C 310 15, 360 55, 420 30"
      stroke={color}
      strokeWidth="1.4"
    />
    <path
      d="M-20 95 C 70 65, 160 135, 250 95 C 325 60, 365 110, 420 85"
      stroke={color}
      strokeWidth="1.2"
    />
    <path
      d="M-20 165 C 90 120, 175 195, 270 155 C 340 125, 375 170, 420 145"
      stroke={color}
      strokeWidth="1.2"
    />
    <path
      d="M-20 225 C 80 190, 190 250, 290 215 C 350 192, 385 225, 420 210"
      stroke={color}
      strokeWidth="1.4"
    />
    <ellipse cx="320" cy="70" rx="46" ry="20" stroke={color} strokeWidth="1" />
    <ellipse cx="95" cy="185" rx="58" ry="24" stroke={color} strokeWidth="1" />
  </svg>
);
