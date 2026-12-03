import React, { useState } from 'react';
import { urlFotoMiembro } from '../../lib/fotoPerfil';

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
}

/** Foto de perfil del miembro; si no tiene, o no se puede cargar, muestra sus iniciales. */
export const AvatarMiembro: React.FC<AvatarMiembroProps> = ({
  miembro,
  className = 'w-10 h-10 rounded-xl text-sm font-bold',
  colorClases = 'bg-paper-3 text-ink-muted',
  atenuada = false,
}) => {
  const url = miembro ? urlFotoMiembro(miembro.id, miembro.fotoArchivoId) : null;
  const [urlFallida, setUrlFallida] = useState<string | null>(null);
  const iniciales = miembro ? `${miembro.nombre?.[0] ?? ''}${miembro.apellido?.[0] ?? ''}` : '…';

  if (url && urlFallida !== url) {
    return (
      <img
        src={url}
        // El nombre siempre está escrito al lado: la foto es decorativa para el lector de pantalla.
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setUrlFallida(url)}
        className={`${className} shrink-0 object-cover bg-paper-3 ${atenuada ? 'grayscale opacity-70' : ''}`}
      />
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
