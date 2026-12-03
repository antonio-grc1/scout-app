import React, { useState } from 'react';
import { urlFotoMiembro } from '../../lib/fotoPerfil';
import { VisorFotoMiembro, type VisorFotoMiembroProps } from './VisorFotoMiembro';

export interface AvatarMiembroProps {
  miembro: {
    id: number;
    nombre?: string | null;
    apellido?: string | null;
    fotoArchivoId?: number | null;
  } | null | undefined;
  /** Tamaño, redondeo y tipografía (p. ej. `w-12 h-12 rounded-2xl text-base font-bold`). */
  className?: string;
  /** Colores del recuadro con iniciales cuando no hay foto. */
  colorClases?: string;
  /** Atenúa la foto (miembro dado de baja). */
  atenuada?: boolean;
  /** Con foto, un toque la muestra ampliada (como en WhatsApp). Por defecto, sí. */
  ampliable?: boolean;
  /** Acción que se ofrece debajo de la foto ampliada (p. ej. "Cambiar foto"). */
  accionVisor?: VisorFotoMiembroProps['accion'];
}

/** Foto de perfil del miembro; si no tiene, o no se puede cargar, muestra sus iniciales. */
export const AvatarMiembro: React.FC<AvatarMiembroProps> = ({
  miembro,
  className = 'w-10 h-10 rounded-xl text-sm font-bold',
  colorClases = 'bg-paper-3 text-ink-muted',
  atenuada = false,
  ampliable = true,
  accionVisor,
}) => {
  const url = miembro ? urlFotoMiembro(miembro.id, miembro.fotoArchivoId) : null;
  const [urlFallida, setUrlFallida] = useState<string | null>(null);
  const [visorAbierto, setVisorAbierto] = useState(false);
  const iniciales = miembro ? `${miembro.nombre?.[0] ?? ''}${miembro.apellido?.[0] ?? ''}` : '…';

  if (url && urlFallida !== url) {
    const imagen = (
      <img
        src={url}
        // El nombre siempre está escrito al lado: la foto es decorativa para el lector de pantalla.
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setUrlFallida(url)}
        className={`${ampliable ? 'w-full h-full rounded-[inherit]' : className} shrink-0 object-cover bg-paper-3 ${atenuada ? 'grayscale opacity-70' : ''}`}
      />
    );
    if (!ampliable) return imagen;

    const nombre = `${miembro?.nombre ?? ''} ${miembro?.apellido ?? ''}`.trim();
    return (
      <>
        <button
          type="button"
          onClick={(e) => {
            // Dentro de filas o tarjetas clicables: el toque amplía la foto, no abre el expediente.
            e.stopPropagation();
            e.preventDefault();
            setVisorAbierto(true);
          }}
          aria-label={`Ver foto de ${nombre}`}
          title="Ver foto"
          className={`${className} shrink-0 p-0 overflow-hidden cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2`}
        >
          {imagen}
        </button>
        <VisorFotoMiembro
          abierto={visorAbierto}
          onCerrar={() => setVisorAbierto(false)}
          url={url}
          nombre={nombre}
          accion={accionVisor}
        />
      </>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${className} shrink-0 flex items-center justify-center select-none ${colorClases}`}
    >
      {iniciales}
    </div>
  );
};
