import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Link as LinkIcon,
  Loader2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Drawer } from '../../components/ui/Drawer';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { useCapabilities } from '../../core/capabilities';
import { traducirErrorAmigable } from '../../lib/formatters';
import { filtrarUnidadesPorAlcance } from '../../lib/permisos';
import {
  CATEGORIA_RECURSO_LABELS,
  crearRecursoBiblioteca,
  editarRecursoBiblioteca,
  invalidarBibliotecaQueries,
  obtenerConfigBiblioteca,
  subirArchivoBiblioteca,
  type CategoriaRecurso,
  type DestinatarioRecurso,
  type RecursoBibliotecaItem,
  type TipoRecurso,
} from '../../services/biblioteca.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import {
  formatearTamanoArchivo,
  MAX_BYTES_PDF,
  prepararArchivoBinario,
  type ArchivoBinarioPreparado,
} from '../../utils/prepararArchivoAdjunto';

interface ModalRecursoBibliotecaProps {
  abierto: boolean;
  recursoAEditar?: RecursoBibliotecaItem | null;
  unidades: Array<{ id: number; nombre: string }>;
  onCerrar: () => void;
}

export const ModalRecursoBiblioteca: React.FC<ModalRecursoBibliotecaProps> = ({
  abierto,
  recursoAEditar = null,
  unidades,
  onCerrar,
}) => {
  const queryClient = useQueryClient();
  const caps = useCapabilities();
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoGlobal = useAuthStore((s) => s.tienePermisoGlobal);
  const obtenerUnidadesConPermiso = useAuthStore((s) => s.obtenerUnidadesConPermiso);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const esGlobal = tienePermisoGlobal('biblioteca.editar');
  const unidadesBibIds = useMemo(
    () => obtenerUnidadesConPermiso('biblioteca.editar'),
    [asignaciones, obtenerUnidadesConPermiso],
  );
  const unidadesBase = useMemo(() => {
    if (unidades.length > 0) return unidades;
    return caps.unidadesAsignadas.map((u) => ({ id: u.id, nombre: u.nombre }));
  }, [unidades, caps.unidadesAsignadas]);

  const unidadesPermitidas = useMemo(
    () =>
      esGlobal
        ? unidadesBase
        : filtrarUnidadesPorAlcance(unidadesBase, {
            esGlobal: false,
            asignaciones: unidadesBibIds.map((id) => ({
              alcance: 'UNIDAD' as const,
              unidadId: id,
            })),
          }),
    [esGlobal, unidadesBase, unidadesBibIds],
  );

  const configQuery = useQuery({
    queryKey: ['biblioteca-config'],
    enabled: abierto,
    staleTime: 1000 * 60 * 5,
    queryFn: obtenerConfigBiblioteca,
  });
  const limitePdfBytes = configQuery.data?.limitePdfBytes ?? MAX_BYTES_PDF;
  const limitePdfMb = Math.max(1, Math.round(limitePdfBytes / (1024 * 1024)));

  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [categoria, setCategoria] = useState<CategoriaRecurso>('EQUIPO_CAMPAMENTO');
  const [tipo, setTipo] = useState<TipoRecurso>('ARCHIVO');
  const [urlExterna, setUrlExterna] = useState('');
  const [archivo, setArchivo] = useState<ArchivoBinarioPreparado | null>(null);
  const [unidadId, setUnidadId] = useState('');
  const [destinatarioTipo, setDestinatarioTipo] = useState<DestinatarioRecurso>('TODOS');
  const [destacadoOffline, setDestacadoOffline] = useState(false);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const esEdicion = Boolean(recursoAEditar);

  useEffect(() => {
    if (!abierto) return;
    if (recursoAEditar) {
      setTitulo(recursoAEditar.titulo);
      setDescripcion(recursoAEditar.descripcion ?? '');
      setCategoria(recursoAEditar.categoria);
      setTipo(recursoAEditar.tipo);
      setUrlExterna(recursoAEditar.urlExterna ?? '');
      setArchivo(null);
      setUnidadId(recursoAEditar.unidadId ? String(recursoAEditar.unidadId) : '');
      setDestinatarioTipo(recursoAEditar.destinatarioTipo);
      setDestacadoOffline(recursoAEditar.destacadoOffline);
    } else {
      setTitulo('');
      setDescripcion('');
      setCategoria('EQUIPO_CAMPAMENTO');
      setTipo('ARCHIVO');
      setUrlExterna('');
      setArchivo(null);
      setUnidadId(
        !esGlobal && unidadesPermitidas.length > 0 ? String(unidadesPermitidas[0].id) : '',
      );
      setDestinatarioTipo('TODOS');
      setDestacadoOffline(false);
    }
  }, [abierto, recursoAEditar, esGlobal, unidadesPermitidas]);

  const handleSeleccionArchivo = async (file: File | undefined | null) => {
    if (!file) return;
    setProcesandoArchivo(true);
    try {
      const preparado = await prepararArchivoBinario(file, { maxBytesPdf: limitePdfBytes });
      setArchivo(preparado);
      if (!titulo.trim()) {
        setTitulo(preparado.nombreOriginal.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
      }
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'No se pudo procesar el archivo.',
        'error',
      );
    } finally {
      setProcesandoArchivo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const tituloLimpio = titulo.trim();
    if (!tituloLimpio) {
      mostrarToast('Ingresá un título para el recurso.', 'error');
      return;
    }
    if (!esGlobal && !unidadId) {
      mostrarToast('Elegí la sección o unidad para este recurso.', 'error');
      return;
    }
    if (tipo === 'ENLACE' && !urlExterna.trim().startsWith('https://')) {
      mostrarToast('El enlace externo debe comenzar con https://', 'error');
      return;
    }
    if (!esEdicion && tipo === 'ARCHIVO' && !archivo) {
      mostrarToast('Adjuntá un archivo PDF o imagen.', 'error');
      return;
    }

    setGuardando(true);
    try {
      let archivoIdSubido: number | undefined;
      if (tipo === 'ARCHIVO' && archivo) {
        const subido = await subirArchivoBiblioteca(archivo);
        archivoIdSubido = subido.id;
      }

      if (esEdicion && recursoAEditar) {
        await editarRecursoBiblioteca(recursoAEditar.id, {
          titulo: tituloLimpio,
          descripcion: descripcion.trim() || null,
          categoria,
          unidadId: unidadId ? Number(unidadId) : null,
          destinatarioTipo,
          destacadoOffline,
          ...(tipo === 'ENLACE' ? { urlExterna: urlExterna.trim() } : {}),
          ...(archivoIdSubido !== undefined ? { archivoId: archivoIdSubido } : {}),
        });
        mostrarToast('Recurso actualizado.');
      } else {
        await crearRecursoBiblioteca({
          titulo: tituloLimpio,
          descripcion: descripcion.trim() || null,
          categoria,
          tipo,
          urlExterna: tipo === 'ENLACE' ? urlExterna.trim() : null,
          archivoId: tipo === 'ARCHIVO' ? (archivoIdSubido ?? null) : null,
          unidadId: unidadId ? Number(unidadId) : null,
          destinatarioTipo,
          destacadoOffline,
        });
        mostrarToast('Recurso publicado en la biblioteca.');
      }
      invalidarBibliotecaQueries(queryClient);
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      bloqueado={guardando || procesandoArchivo}
      titulo={
        <span className="inline-flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-brand" />
          <span>{esEdicion ? 'Editar recurso' : 'Nuevo recurso'}</span>
        </span>
      }
      subtitulo={`Subí un PDF/imagen (hasta ${limitePdfMb} MB) o compartí un enlace https:// (Drive, manual oficial, video).`}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={guardando}
            onClick={onCerrar}
            className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 rounded-[11px] text-sm cursor-pointer disabled:opacity-45"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="form-recurso-biblioteca"
            disabled={guardando || procesandoArchivo}
            className="s-btn-brand min-h-[44px] px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{esEdicion ? 'Guardar cambios' : 'Publicar recurso'}</span>
          </button>
        </div>
      }
    >
      <form
        id="form-recurso-biblioteca"
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-4"
      >
        {!esEdicion && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTipo('ARCHIVO')}
              className={`min-h-[44px] px-3 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                tipo === 'ARCHIVO'
                  ? 'border-brand bg-brand/10 text-brand'
                  : 'border-rule bg-paper text-ink-2 hover:bg-paper-2'
              }`}
            >
              <UploadCloud className="w-4 h-4" />
              <span>Archivo (PDF / Foto)</span>
            </button>
            <button
              type="button"
              onClick={() => setTipo('ENLACE')}
              className={`min-h-[44px] px-3 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                tipo === 'ENLACE'
                  ? 'border-brand bg-brand/10 text-brand'
                  : 'border-rule bg-paper text-ink-2 hover:bg-paper-2'
              }`}
            >
              <LinkIcon className="w-4 h-4" />
              <span>Enlace externo</span>
            </button>
          </div>
        )}

        <Input
          label="Título *"
          placeholder="Ej. Lista de equipo campamento, Cancionero de Manada"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={150}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Select
            label="Categoría"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value as CategoriaRecurso)}
          >
            {(Object.keys(CATEGORIA_RECURSO_LABELS) as CategoriaRecurso[]).map((k) => (
              <option key={k} value={k}>
                {CATEGORIA_RECURSO_LABELS[k]}
              </option>
            ))}
          </Select>

          <Select
            label="Quién puede verlo"
            value={destinatarioTipo}
            onChange={(e) => setDestinatarioTipo(e.target.value as DestinatarioRecurso)}
          >
            <option value="TODOS">Todos (protagonistas y educadores)</option>
            <option value="PROTAGONISTAS">Solo protagonistas / familias</option>
            <option value="EDUCADORES">Solo educadores</option>
          </Select>
        </div>

        <Select
          label={esGlobal ? 'Sección / Alcance' : 'Sección / Unidad *'}
          value={unidadId}
          onChange={(e) => setUnidadId(e.target.value)}
        >
          {esGlobal && <option value="">Todo el grupo</option>}
          {unidadesPermitidas.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nombre}
            </option>
          ))}
        </Select>

        {tipo === 'ENLACE' ? (
          <Input
            label="URL externa (https://) *"
            type="url"
            placeholder="https://drive.google.com/... o https://scouts.org.ar/..."
            value={urlExterna}
            onChange={(e) => setUrlExterna(e.target.value)}
            maxLength={1000}
            required
          />
        ) : (
          <div className="space-y-2">
            <label className="text-xs font-extrabold uppercase tracking-wider text-ink-muted block">
              {esEdicion ? 'Reemplazar archivo (opcional)' : 'Archivo adjunto (PDF o imagen) *'}
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => void handleSeleccionArchivo(e.target.files?.[0])}
            />

            {!archivo ? (
              <button
                type="button"
                disabled={procesandoArchivo}
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-2xl border-2 border-dashed border-rule hover:border-brand/60 bg-paper/60 hover:bg-paper-2 p-5 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer transition"
              >
                {procesandoArchivo ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin text-brand" />
                    <span className="text-sm font-bold text-ink">Procesando archivo…</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-6 h-6 text-brand" />
                    <span className="text-sm font-bold text-ink">
                      {esEdicion && recursoAEditar?.archivo
                        ? `Actual: ${recursoAEditar.archivo.nombreOriginal} · Tocá para cambiar`
                        : 'Tocá para elegir PDF o imagen'}
                    </span>
                    <span className="text-xs text-ink-muted">
                      PDF hasta {limitePdfMb} MB · Fotos optimizadas automáticamente. Para archivos más pesados, usá "Enlace externo".
                    </span>
                  </>
                )}
              </button>
            ) : (
              <div className="s-panel rounded-xl p-3 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-brand/10 text-brand flex items-center justify-center shrink-0">
                    {archivo.mimeType === 'application/pdf' ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <ImageIcon className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-ink truncate">{archivo.nombreOriginal}</p>
                    <p className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                      <span>{formatearTamanoArchivo(archivo.tamanoBytes)}</span>
                      {archivo.fueComprimida && (
                        <span className="text-emerald-700 dark:text-emerald-300 font-semibold inline-flex items-center gap-0.5">
                          <CheckCircle2 className="w-3 h-3" />
                          Optimizada
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setArchivo(null)}
                  aria-label="Quitar archivo"
                  className="w-9 h-9 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 inline-flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        )}

        <Textarea
          label="Descripción (opcional)"
          placeholder="Breve explicación de cuándo usar este documento o recurso."
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={3}
          maxLength={2000}
        />

        <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer select-none">
          <input
            type="checkbox"
            checked={destacadoOffline}
            onChange={(e) => setDestacadoOffline(e.target.checked)}
            className="w-4 h-4 rounded accent-brand"
          />
          <span>Destacar arriba (recomendado para llevar sin conexión al campamento)</span>
        </label>
      </form>
    </Drawer>
  );
};
