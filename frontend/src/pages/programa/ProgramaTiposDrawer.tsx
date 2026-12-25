import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Pencil, Plus, Tag, Trash2, X } from 'lucide-react';
import { traducirErrorAmigable } from '../../lib/formatters';
import {
  COLOR_TIPO_ACTIVIDAD_LABEL,
  COLOR_TIPO_ACTIVIDAD_OPTIONS,
  COLOR_TIPO_BADGE_CLASS,
  TIPO_BLOQUE_LABEL,
  TIPO_BLOQUE_OPTIONS,
  actualizarTipoActividadPrograma,
  crearTipoActividadPrograma,
  eliminarTipoActividadPrograma,
  type ColorTipoActividad,
  type TipoActividadProgramaItem,
} from '../../services/programa.service';
import { useToastStore } from '../../store/toastStore';
import { Badge, Button, Drawer, Input } from '../../components/ui';

interface ProgramaTiposDrawerProps {
  abierto: boolean;
  onCerrar: () => void;
  unidadId: number | null;
  unidadNombre: string;
  tipos: TipoActividadProgramaItem[];
  onActualizado: () => void;
}

export const ProgramaTiposDrawer: React.FC<ProgramaTiposDrawerProps> = ({
  abierto,
  onCerrar,
  unidadId,
  unidadNombre,
  tipos,
  onActualizado,
}) => {
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const [nuevoNombre, setNuevoNombre] = useState('');
  const [nuevoColor, setNuevoColor] = useState<ColorTipoActividad>('violet');

  const [editId, setEditId] = useState<number | null>(null);
  const [editNombre, setEditNombre] = useState('');
  const [editColor, setEditColor] = useState<ColorTipoActividad>('brand');

  const crearMut = useMutation({
    mutationFn: () => crearTipoActividadPrograma(unidadId!, { nombre: nuevoNombre.trim(), color: nuevoColor }),
    onSuccess: () => {
      setNuevoNombre('');
      onActualizado();
      mostrarToast('Tipo de actividad creado.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const actualizarMut = useMutation({
    mutationFn: () =>
      actualizarTipoActividadPrograma(editId!, { nombre: editNombre.trim(), color: editColor }),
    onSuccess: () => {
      setEditId(null);
      onActualizado();
      mostrarToast('Tipo de actividad actualizado.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const eliminarMut = useMutation({
    mutationFn: (id: number) => eliminarTipoActividadPrograma(id),
    onSuccess: () => {
      onActualizado();
      mostrarToast('Tipo de actividad eliminado.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      titulo="Tipos de actividad"
      subtitulo={`Personalizá las etiquetas de ${unidadNombre}`}
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onCerrar}>
            Listo
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Crear nuevo */}
        <div className="s-panel rounded-2xl p-4 space-y-3">
          <p className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" />
            <span>Agregar tipo propio de la sección</span>
          </p>
          <Input
            label="Nombre"
            value={nuevoNombre}
            onChange={(e) => setNuevoNombre(e.target.value)}
            placeholder="Ej: Fogón, Velada, Campismo, Salida comunitaria..."
            maxLength={60}
          />
          <div className="space-y-1.5">
            <span className="block text-sm font-bold text-ink">Color</span>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_TIPO_ACTIVIDAD_OPTIONS.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setNuevoColor(col)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition ${COLOR_TIPO_BADGE_CLASS[col]} ${
                    nuevoColor === col ? 'ring-2 ring-offset-1 ring-brand' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  {COLOR_TIPO_ACTIVIDAD_LABEL[col]}
                </button>
              ))}
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={!unidadId || nuevoNombre.trim().length < 2 || crearMut.isPending}
            onClick={() => crearMut.mutate()}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{crearMut.isPending ? 'Agregando…' : 'Agregar tipo'}</span>
          </Button>
        </div>

        {/* Lista personalizados */}
        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
            Tipos personalizados ({tipos.length})
          </p>
          {tipos.length === 0 ? (
            <div className="s-panel rounded-xl p-4 text-center text-xs text-ink-muted">
              <Tag className="w-5 h-5 mx-auto mb-1.5 opacity-50" />
              Todavía no creaste tipos propios. Podés sumar los que use tu rama.
            </div>
          ) : (
            <div className="space-y-2">
              {tipos.map((t) =>
                editId === t.id ? (
                  <div key={t.id} className="s-card rounded-xl p-3 space-y-2.5">
                    <Input
                      value={editNombre}
                      onChange={(e) => setEditNombre(e.target.value)}
                      maxLength={60}
                      aria-label="Nombre del tipo"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {COLOR_TIPO_ACTIVIDAD_OPTIONS.map((col) => (
                        <button
                          key={col}
                          type="button"
                          onClick={() => setEditColor(col)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${COLOR_TIPO_BADGE_CLASS[col]} ${
                            editColor === col ? 'ring-2 ring-brand' : 'opacity-70'
                          }`}
                        >
                          {COLOR_TIPO_ACTIVIDAD_LABEL[col]}
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setEditId(null)}>
                        <X className="w-3.5 h-3.5" />
                        <span>Cancelar</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={editNombre.trim().length < 2 || actualizarMut.isPending}
                        onClick={() => actualizarMut.mutate()}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Guardar</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    key={t.id}
                    className="s-card rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${COLOR_TIPO_BADGE_CLASS[t.color]}`}
                    >
                      <Tag className="w-3 h-3" />
                      <span>{t.nombre}</span>
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Editar tipo"
                        onClick={() => {
                          setEditId(t.id);
                          setEditNombre(t.nombre);
                          setEditColor(t.color);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="danger-ghost"
                        aria-label="Eliminar tipo"
                        disabled={eliminarMut.isPending}
                        onClick={() => eliminarMut.mutate(t.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
        </div>

        {/* Tipos base incluidos */}
        <div className="space-y-2 pt-2 border-t border-rule">
          <p className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
            Tipos base de la app (siempre disponibles)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {TIPO_BLOQUE_OPTIONS.map((tb) => (
              <Badge key={tb} size="sm" variant="neutral">
                {TIPO_BLOQUE_LABEL[tb]}
              </Badge>
            ))}
          </div>
        </div>
      </div>
    </Drawer>
  );
};
