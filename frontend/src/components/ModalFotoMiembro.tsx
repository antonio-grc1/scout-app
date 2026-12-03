import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { api } from '../api/client';
import { traducirErrorAmigable } from '../lib/formatters';
import {
  ENCUADRE_INICIAL,
  ZOOM_MAXIMO,
  ZOOM_MINIMO,
  ajustarEncuadre,
  cargarImagenDeArchivo,
  estiloVistaPrevia,
  prepararFotoPerfil,
  type EncuadreFoto,
} from '../lib/fotoPerfil';
import { useToastStore } from '../store/toastStore';
import { AvatarMiembro } from './ui/AvatarMiembro';
import { Button } from './ui/Button';
import { Drawer } from './ui/Drawer';

const LADO_VISTA = 256;

export interface ModalFotoMiembroProps {
  abierto: boolean;
  onCerrar: () => void;
  miembro: { id: number; nombre?: string | null; apellido?: string | null; fotoArchivoId?: number | null };
  /** true = el usuario cambia su propia foto (Mi Espacio). */
  esPropio?: boolean;
  /** Se llama con el id del archivo nuevo, o null si se quitó la foto. */
  onCambio: (fotoArchivoId: number | null) => void;
}

export const ModalFotoMiembro: React.FC<ModalFotoMiembroProps> = ({
  abierto,
  onCerrar,
  miembro,
  esPropio = false,
  onCambio,
}) => {
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const inputCamaraRef = useRef<HTMLInputElement>(null);
  const inputGaleriaRef = useRef<HTMLInputElement>(null);
  const arrastreRef = useRef<{ px: number; py: number; x: number; y: number; id: number } | null>(null);

  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [encuadre, setEncuadre] = useState<EncuadreFoto>(ENCUADRE_INICIAL);
  const [autoriza, setAutoriza] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [confirmandoQuitar, setConfirmandoQuitar] = useState(false);

  // Al cerrar, se descarta la foto elegida y se libera su URL temporal.
  useEffect(() => {
    if (abierto) return;
    setImg((actual) => {
      if (actual?.src.startsWith('blob:')) URL.revokeObjectURL(actual.src);
      return null;
    });
    setEncuadre(ENCUADRE_INICIAL);
    setAutoriza(false);
    setConfirmandoQuitar(false);
  }, [abierto]);

  const ancho = img?.naturalWidth || 1;
  const alto = img?.naturalHeight || 1;
  const actualizarEncuadre = (e: EncuadreFoto) => setEncuadre(ajustarEncuadre(ancho, alto, e));

  const alElegirArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const nueva = await cargarImagenDeArchivo(file);
      if (img?.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
      setImg(nueva);
      setEncuadre(ENCUADRE_INICIAL);
      setConfirmandoQuitar(false);
    } catch (err) {
      mostrarToast(err instanceof Error ? err.message : 'No se pudo abrir la imagen.', 'error');
    }
  };

  const guardar = async () => {
    if (!img || !autoriza) return;
    setGuardando(true);
    try {
      const foto = await prepararFotoPerfil(img, encuadre);
      const { data } = await api.put<{ fotoArchivoId: number }>(
        `/miembros/${miembro.id}/foto`,
        { mimeType: foto.mimeType, contenidoBase64: foto.contenidoBase64, confirmaAutorizacion: true },
        { timeout: 30000 },
      );
      onCambio(data.fotoArchivoId);
      mostrarToast('Foto guardada.', 'exito');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar la foto. Intentá de nuevo.'), 'error');
    } finally {
      setGuardando(false);
    }
  };

  const quitar = async () => {
    setGuardando(true);
    try {
      await api.delete(`/miembros/${miembro.id}/foto`);
      onCambio(null);
      mostrarToast('Foto quitada.', 'exito');
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo quitar la foto. Intentá de nuevo.'), 'error');
    } finally {
      setGuardando(false);
    }
  };

  const vista = img ? estiloVistaPrevia(ancho, alto, encuadre, LADO_VISTA) : null;
  const nombre = `${miembro.nombre ?? ''} ${miembro.apellido ?? ''}`.trim();

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      titulo={esPropio ? 'Mi foto de perfil' : 'Foto de perfil'}
      subtitulo={esPropio ? undefined : nombre}
      mode="sheet"
      maxWidthClass="sm:max-w-md"
      bloqueado={guardando}
      footer={
        <>
          <Button type="button" variant="secondary" size="md" disabled={guardando} onClick={onCerrar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={guardando && Boolean(img)}
            disabled={!img || !autoriza || guardando}
            onClick={() => void guardar()}
          >
            Guardar foto
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <input
          ref={inputCamaraRef}
          type="file"
          accept="image/*"
          capture={esPropio ? 'user' : 'environment'}
          className="hidden"
          onChange={(e) => void alElegirArchivo(e)}
        />
        <input
          ref={inputGaleriaRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => void alElegirArchivo(e)}
        />

        {img && vista ? (
          <div className="flex flex-col items-center gap-3">
            <div
              role="img"
              aria-label="Vista previa del recorte. Arrastrá para mover la foto."
              className="relative overflow-hidden rounded-2xl bg-paper-3 border border-rule cursor-grab active:cursor-grabbing touch-none select-none"
              style={{ width: LADO_VISTA, height: LADO_VISTA }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                arrastreRef.current = { px: e.clientX, py: e.clientY, x: encuadre.x, y: encuadre.y, id: e.pointerId };
              }}
              onPointerMove={(e) => {
                const a = arrastreRef.current;
                if (!a || a.id !== e.pointerId) return;
                actualizarEncuadre({
                  zoom: encuadre.zoom,
                  x: a.x + (e.clientX - a.px) / LADO_VISTA,
                  y: a.y + (e.clientY - a.py) / LADO_VISTA,
                });
              }}
              onPointerUp={() => {
                arrastreRef.current = null;
              }}
              onPointerCancel={() => {
                arrastreRef.current = null;
              }}
            >
              <img
                src={img.src}
                alt=""
                draggable={false}
                className="absolute max-w-none pointer-events-none"
                style={vista}
              />
            </div>
            <div className="flex items-center gap-2.5 w-full max-w-[256px]">
              <ZoomOut className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
              <input
                type="range"
                min={ZOOM_MINIMO}
                max={ZOOM_MAXIMO}
                step={0.01}
                value={encuadre.zoom}
                aria-label="Acercar o alejar"
                onChange={(e) => actualizarEncuadre({ ...encuadre, zoom: Number(e.target.value) })}
                className="w-full accent-brand cursor-pointer"
              />
              <ZoomIn className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
            </div>
            <p className="text-xs text-ink-muted text-center">Arrastrá la foto para centrar la cara.</p>
          </div>
        ) : (
          <div className="flex justify-center">
            <AvatarMiembro
              miembro={miembro}
              className="w-40 h-40 rounded-3xl text-5xl font-black"
              colorClases="bg-paper-3 text-ink-muted"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={guardando}
            onClick={() => inputCamaraRef.current?.click()}
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            Sacar foto
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={guardando}
            onClick={() => inputGaleriaRef.current?.click()}
          >
            <ImagePlus className="w-4 h-4" aria-hidden="true" />
            Elegir imagen
          </Button>
        </div>

        {img && (
          <label className="flex items-start gap-2.5 cursor-pointer s-badge-info rounded-xl p-3.5">
            <input
              type="checkbox"
              checked={autoriza}
              onChange={(e) => setAutoriza(e.target.checked)}
              className="mt-0.5 w-5 h-5 shrink-0 text-brand rounded border-rule cursor-pointer focus:ring-brand/20"
            />
            <span className="text-sm font-medium leading-snug">
              {esPropio
                ? 'Autorizo (o mi familia autoriza) usar esta foto para que los educadores me identifiquen dentro del grupo.'
                : 'La familia autorizó usar esta foto para identificar al miembro dentro del grupo.'}
            </span>
          </label>
        )}

        <p className="text-xs text-ink-muted leading-relaxed">
          La foto solo la ven quienes tienen acceso a este miembro en la app. No se publica en ningún otro lugar.
        </p>

        {!img && miembro.fotoArchivoId ? (
          confirmandoQuitar ? (
            <div className="s-badge-warn rounded-xl p-3.5 space-y-2.5">
              <p className="text-sm font-medium">¿Quitar la foto? Se borra de la app y vuelven a verse las iniciales.</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={guardando}
                  onClick={() => setConfirmandoQuitar(false)}
                >
                  No
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={guardando}
                  disabled={guardando}
                  onClick={() => void quitar()}
                >
                  Sí, quitar
                </Button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmandoQuitar(true)}
              className="s-touch inline-flex items-center gap-2 text-sm font-bold text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Quitar foto
            </button>
          )
        ) : null}
      </div>
    </Drawer>
  );
};
