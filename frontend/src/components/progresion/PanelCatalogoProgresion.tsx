import React, { useEffect, useId, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  Award,
  Check,
  Edit2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import {
  AREAS_CRECIMIENTO_SUGERIDAS,
  crearEtapaProgresion,
  crearHitoProgresion,
  editarEtapaProgresion,
  editarHitoProgresion,
  eliminarEtapaProgresion,
  eliminarHitoProgresion,
  invalidarProgresionQueries,
  listarCatalogoProgresion,
  type EtapaCatalogoProgresion,
  type HitoCatalogoProgresion,
} from '../../services/progresion.service';
import { useConfirmar } from '../../hooks/useConfirmar';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';
import { Button, Drawer, Input, Textarea } from '../ui';

const DATALIST_AREAS_ID = 'progresion-areas-crecimiento-list';

export const PanelCatalogoProgresion: React.FC = () => {
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const [mostrarInactivas, setMostrarInactivas] = useState(false);

  const { data: ramas = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['progresion-catalogo', mostrarInactivas],
    queryFn: () => listarCatalogoProgresion({ incluirInactivas: mostrarInactivas }),
    staleTime: 2 * 60 * 1000,
  });

  const [ramaActivaId, setRamaActivaId] = useState<number | null>(null);

  useEffect(() => {
    if (ramas.length === 0) return;
    if (ramaActivaId !== null && ramas.some((r) => r.id === ramaActivaId)) return;
    const primeraEditable = ramas.find((r) => r.puedeEditar);
    setRamaActivaId(primeraEditable?.id ?? ramas[0].id);
  }, [ramas, ramaActivaId]);

  const ramaActiva = ramas.find((r) => r.id === ramaActivaId) ?? ramas[0] ?? null;
  const puedeEditarRama = Boolean(ramaActiva?.puedeEditar);
  const formNuevoHitoId = useId();

  // Estado para nueva etapa
  const [mostrandoNuevaEtapa, setMostrandoNuevaEtapa] = useState(false);
  const [etapaNombre, setEtapaNombre] = useState('');
  const [etapaDescripcion, setEtapaDescripcion] = useState('');
  const [etapaOrden, setEtapaOrden] = useState('1');
  const [guardandoEtapa, setGuardandoEtapa] = useState(false);

  // Estado para edición inline de etapa
  const [editandoEtapaId, setEditandoEtapaId] = useState<number | null>(null);
  const [editEtapaNombre, setEditEtapaNombre] = useState('');
  const [editEtapaDescripcion, setEditEtapaDescripcion] = useState('');
  const [editEtapaOrden, setEditEtapaOrden] = useState('1');
  const [archivandoEtapaId, setArchivandoEtapaId] = useState<number | null>(null);

  // Estado para nuevo hito (por etapaId)
  const [nuevoHitoEtapaId, setNuevoHitoEtapaId] = useState<number | null>(null);
  const [hitoTitulo, setHitoTitulo] = useState('');
  const [hitoArea, setHitoArea] = useState('');
  const [hitoDescripcion, setHitoDescripcion] = useState('');
  const [hitoOrden, setHitoOrden] = useState('1');
  const [guardandoHito, setGuardandoHito] = useState(false);
  const etapaNuevoHito =
    nuevoHitoEtapaId === null
      ? null
      : (ramaActiva?.etapasProgresion.find((et) => et.id === nuevoHitoEtapaId) ?? null);

  // Estado para edición inline de hito
  const [editandoHitoId, setEditandoHitoId] = useState<number | null>(null);
  const [editHitoTitulo, setEditHitoTitulo] = useState('');
  const [editHitoArea, setEditHitoArea] = useState('');
  const [editHitoDescripcion, setEditHitoDescripcion] = useState('');
  const [editHitoOrden, setEditHitoOrden] = useState('1');
  const [archivandoHitoId, setArchivandoHitoId] = useState<number | null>(null);

  const guardOffline = (accion: string) => {
    if (!isOnline) {
      mostrarToast(`Estás sin conexión. Recuperá señal para ${accion}.`, 'advertencia');
      return true;
    }
    return false;
  };

  const abrirFormNuevaEtapa = () => {
    const siguienteOrden = (ramaActiva?.etapasProgresion.length ?? 0) + 1;
    setEtapaNombre('');
    setEtapaDescripcion('');
    setEtapaOrden(String(siguienteOrden));
    setMostrandoNuevaEtapa(true);
  };

  const handleCrearEtapa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ramaActiva || !puedeEditarRama || guardOffline('crear una etapa')) return;
    const nombreLimpio = etapaNombre.trim();
    if (!nombreLimpio) {
      mostrarToast('Ingresá el nombre de la etapa.', 'advertencia');
      return;
    }
    setGuardandoEtapa(true);
    try {
      await crearEtapaProgresion({
        ramaId: ramaActiva.id,
        nombre: nombreLimpio,
        descripcion: etapaDescripcion.trim() || null,
        orden: Math.max(1, Number(etapaOrden) || 1),
      });
      invalidarProgresionQueries(queryClient);
      setMostrandoNuevaEtapa(false);
      mostrarToast('Etapa creada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo crear la etapa.'), 'error');
    } finally {
      setGuardandoEtapa(false);
    }
  };

  const iniciarEdicionEtapa = (etapa: EtapaCatalogoProgresion) => {
    setEditandoEtapaId(etapa.id);
    setEditEtapaNombre(etapa.nombre);
    setEditEtapaDescripcion(etapa.descripcion ?? '');
    setEditEtapaOrden(String(etapa.orden));
  };

  const handleGuardarEdicionEtapa = async (etapaId: number) => {
    if (!puedeEditarRama || guardOffline('editar la etapa')) return;
    const nombreLimpio = editEtapaNombre.trim();
    if (!nombreLimpio) {
      mostrarToast('El nombre de la etapa es obligatorio.', 'advertencia');
      return;
    }
    setGuardandoEtapa(true);
    try {
      await editarEtapaProgresion(etapaId, {
        nombre: nombreLimpio,
        descripcion: editEtapaDescripcion.trim() || null,
        orden: Math.max(1, Number(editEtapaOrden) || 1),
      });
      invalidarProgresionQueries(queryClient);
      setEditandoEtapaId(null);
      mostrarToast('Etapa actualizada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar la etapa.'), 'error');
    } finally {
      setGuardandoEtapa(false);
    }
  };

  const handleToggleArchivarEtapa = async (etapa: EtapaCatalogoProgresion) => {
    if (!puedeEditarRama || guardOffline('archivar o reactivar la etapa')) return;
    if (archivandoEtapaId === etapa.id) return;
    setArchivandoEtapaId(etapa.id);
    try {
      await editarEtapaProgresion(etapa.id, { activa: !etapa.activa });
      invalidarProgresionQueries(queryClient);
      mostrarToast(etapa.activa ? 'Etapa archivada.' : 'Etapa reactivada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el estado de la etapa.'), 'error');
    } finally {
      setArchivandoEtapaId(null);
    }
  };

  const handleToggleArchivarHito = async (hito: HitoCatalogoProgresion) => {
    if (!puedeEditarRama || guardOffline('archivar o reactivar el hito')) return;
    if (archivandoHitoId === hito.id) return;
    setArchivandoHitoId(hito.id);
    try {
      await editarHitoProgresion(hito.id, { activo: !hito.activo });
      invalidarProgresionQueries(queryClient);
      mostrarToast(hito.activo ? 'Hito archivado.' : 'Hito reactivado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el estado del hito.'), 'error');
    } finally {
      setArchivandoHitoId(null);
    }
  };

  const handleEliminarEtapa = (etapa: EtapaCatalogoProgresion) => {
    if (!puedeEditarRama || guardOffline('eliminar la etapa')) return;
    pedirConfirmacion(
      {
        titulo: `¿Eliminar la etapa "${etapa.nombre}"?`,
        mensaje:
          'Solo se puede eliminar definitivamente si ningún miembro tiene avances cargados. Si ya se usó, usá el botón Archivar.',
        textoConfirmar: 'Eliminar etapa',
        tipoImpacto: 'danger',
      },
      async () => {
        try {
          await eliminarEtapaProgresion(etapa.id);
          invalidarProgresionQueries(queryClient);
          mostrarToast('Etapa eliminada.', 'exito');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar la etapa.'), 'error');
        }
      },
    );
  };

  const abrirFormNuevoHito = (etapa: EtapaCatalogoProgresion) => {
    setNuevoHitoEtapaId(etapa.id);
    setHitoTitulo('');
    setHitoArea('');
    setHitoDescripcion('');
    setHitoOrden(String(etapa.hitos.length + 1));
  };

  const handleCrearHito = async (e: React.FormEvent, etapaId: number) => {
    e.preventDefault();
    if (!puedeEditarRama || guardOffline('crear un hito')) return;
    const tituloLimpio = hitoTitulo.trim();
    if (!tituloLimpio) {
      mostrarToast('Ingresá el título del hito.', 'advertencia');
      return;
    }
    setGuardandoHito(true);
    try {
      await crearHitoProgresion({
        etapaId,
        titulo: tituloLimpio,
        areaCrecimiento: hitoArea.trim() || null,
        descripcion: hitoDescripcion.trim() || null,
        orden: Math.max(1, Number(hitoOrden) || 1),
      });
      invalidarProgresionQueries(queryClient);
      setNuevoHitoEtapaId(null);
      mostrarToast('Hito agregado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo crear el hito.'), 'error');
    } finally {
      setGuardandoHito(false);
    }
  };

  const iniciarEdicionHito = (hito: HitoCatalogoProgresion) => {
    setEditandoHitoId(hito.id);
    setEditHitoTitulo(hito.titulo);
    setEditHitoArea(hito.areaCrecimiento ?? '');
    setEditHitoDescripcion(hito.descripcion ?? '');
    setEditHitoOrden(String(hito.orden));
  };

  const handleGuardarEdicionHito = async (hitoId: number) => {
    if (!puedeEditarRama || guardOffline('editar el hito')) return;
    const tituloLimpio = editHitoTitulo.trim();
    if (!tituloLimpio) {
      mostrarToast('El título del hito es obligatorio.', 'advertencia');
      return;
    }
    setGuardandoHito(true);
    try {
      await editarHitoProgresion(hitoId, {
        titulo: tituloLimpio,
        areaCrecimiento: editHitoArea.trim() || null,
        descripcion: editHitoDescripcion.trim() || null,
        orden: Math.max(1, Number(editHitoOrden) || 1),
      });
      invalidarProgresionQueries(queryClient);
      setEditandoHitoId(null);
      mostrarToast('Hito actualizado.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el hito.'), 'error');
    } finally {
      setGuardandoHito(false);
    }
  };

  const handleEliminarHito = (hito: HitoCatalogoProgresion) => {
    if (!puedeEditarRama || guardOffline('eliminar el hito')) return;
    pedirConfirmacion(
      {
        titulo: `¿Eliminar el hito "${hito.titulo}"?`,
        mensaje:
          'Solo se puede eliminar definitivamente si ningún miembro tiene avances cargados en este hito. Si ya se usó, usá el botón Archivar.',
        textoConfirmar: 'Eliminar hito',
        tipoImpacto: 'danger',
      },
      async () => {
        try {
          await eliminarHitoProgresion(hito.id);
          invalidarProgresionQueries(queryClient);
          mostrarToast('Hito eliminado.', 'exito');
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar el hito.'), 'error');
        }
      },
    );
  };

  if (isLoading) {
    return (
      <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
        <Loader2 className="w-6 h-6 animate-spin text-brand" />
        <span className="text-sm font-bold">Cargando catálogo de progresión…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="s-card rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-ink-2">
          {traducirErrorAmigable(error, 'No se pudo cargar el catálogo de progresión.')}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
          <RefreshCw className="w-4 h-4" />
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {dialogoConfirmacion}

      {/* Alta de hito: hoja inferior en mobile, diálogo centrado en desktop */}
      <Drawer
        abierto={etapaNuevoHito !== null && puedeEditarRama}
        onCerrar={() => setNuevoHitoEtapaId(null)}
        bloqueado={guardandoHito}
        mode="sheet"
        maxWidthClass="sm:max-w-2xl"
        titulo="Nuevo hito"
        subtitulo={etapaNuevoHito ? `Etapa ${etapaNuevoHito.nombre}` : undefined}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={guardandoHito}
              onClick={() => setNuevoHitoEtapaId(null)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              form={formNuevoHitoId}
              loading={guardandoHito}
              disabled={!hitoTitulo.trim()}
            >
              Agregar hito
            </Button>
          </div>
        }
      >
        {etapaNuevoHito && (
          <form
            id={formNuevoHitoId}
            onSubmit={(e) => void handleCrearHito(e, etapaNuevoHito.id)}
            className="space-y-4"
          >
            <Input
              label="Título"
              required
              autoFocus
              maxLength={160}
              value={hitoTitulo}
              onChange={(e) => setHitoTitulo(e.target.value)}
              placeholder="Ej.: Armado de carpa y nudos básicos"
            />
            <div className="grid grid-cols-[1fr_6rem] gap-2.5">
              <Input
                label="Área de crecimiento"
                list={DATALIST_AREAS_ID}
                maxLength={80}
                value={hitoArea}
                onChange={(e) => setHitoArea(e.target.value)}
                placeholder="Ej.: Corporalidad"
              />
              <Input
                label="Orden"
                type="number"
                inputMode="numeric"
                min={1}
                max={999}
                value={hitoOrden}
                onChange={(e) => setHitoOrden(e.target.value)}
              />
            </div>
            <Textarea
              label="Descripción (opcional)"
              rows={3}
              maxLength={1000}
              value={hitoDescripcion}
              onChange={(e) => setHitoDescripcion(e.target.value)}
              placeholder="Criterio o detalle opcional para los educadores"
            />
          </form>
        )}
      </Drawer>

      <datalist id={DATALIST_AREAS_ID}>
        {AREAS_CRECIMIENTO_SUGERIDAS.map((area) => (
          <option key={area} value={area} />
        ))}
      </datalist>

      {/* Cabecera y selector de ramas */}
      <section className="s-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-extrabold text-ink flex items-center gap-2">
              <Award className="w-5 h-5 text-brand shrink-0" />
              <span>Catálogo de etapas e hitos por rama</span>
            </h2>
            <p className="text-[13px] sm:text-sm text-ink-muted">
              Personalizá las etapas e hitos del plan educativo. Los avances se registran en el
              expediente de cada protagonista y se ven en Mi Espacio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rule bg-paper-2 text-xs font-bold text-ink-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mostrarInactivas}
                onChange={(e) => setMostrarInactivas(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Mostrar archivadas</span>
            </label>
            <Button type="button" variant="ghost" size="sm" onClick={() => void refetch()}>
              <RefreshCw className="w-4 h-4" />
              Actualizar
            </Button>
            {puedeEditarRama && (
              <Button type="button" variant="primary" size="sm" onClick={abrirFormNuevaEtapa}>
                <Plus className="w-4 h-4" />
                Nueva etapa
              </Button>
            )}
          </div>
        </div>

        {/* Selector de ramas */}
        <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-rule">
          {ramas.map((rama) => {
            const activa = rama.id === ramaActiva?.id;
            return (
              <button
                key={rama.id}
                type="button"
                onClick={() => {
                  setRamaActivaId(rama.id);
                  setMostrandoNuevaEtapa(false);
                  setEditandoEtapaId(null);
                  setNuevoHitoEtapaId(null);
                  setEditandoHitoId(null);
                }}
                className={`px-3.5 py-2 rounded-xl text-[13px] sm:text-sm font-bold border transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                  activa
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                }`}
              >
                <span>{rama.nombre}</span>
                <span className="opacity-75 s-tabular">({rama.etapasProgresion.length})</span>
                {!rama.puedeEditar && <Lock className="w-3.5 h-3.5 opacity-70" />}
              </button>
            );
          })}
        </div>

        {ramaActiva && !puedeEditarRama && (
          <div className="s-panel rounded-xl px-3.5 py-2.5 text-[13px] text-ink-muted flex items-center gap-2">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Vista de solo lectura para <strong>{ramaActiva.nombre}</strong>: solo podés editar el
              catálogo de tu propia rama.
            </span>
          </div>
        )}
      </section>

      {/* Formulario inline de nueva etapa */}
      {mostrandoNuevaEtapa && ramaActiva && puedeEditarRama && (
        <form onSubmit={handleCrearEtapa} className="s-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-ink">
              Nueva etapa para {ramaActiva.nombre}
            </h3>
            <button
              type="button"
              onClick={() => setMostrandoNuevaEtapa(false)}
              aria-label="Cancelar nueva etapa"
              className="p-1 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-3">
              <Input
                label="Nombre de la etapa"
                required
                maxLength={120}
                value={etapaNombre}
                onChange={(e) => setEtapaNombre(e.target.value)}
                placeholder="Ej.: Pista, Senda, Rumbo, Travesía"
              />
            </div>
            <Input
              label="Orden"
              type="number"
              min={1}
              max={999}
              value={etapaOrden}
              onChange={(e) => setEtapaOrden(e.target.value)}
            />
          </div>
          <Textarea
            label="Descripción (opcional)"
            rows={2}
            maxLength={1000}
            value={etapaDescripcion}
            onChange={(e) => setEtapaDescripcion(e.target.value)}
            placeholder="Breve referencia pedagógica de esta etapa"
          />
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setMostrandoNuevaEtapa(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={guardandoEtapa}>
              Crear etapa
            </Button>
          </div>
        </form>
      )}

      {/* Listado de etapas e hitos de la rama seleccionada */}
      {ramaActiva && ramaActiva.etapasProgresion.length === 0 ? (
        <div className="s-card rounded-2xl p-7 text-center space-y-2">
          <p className="text-sm font-bold text-ink">
            La rama {ramaActiva.nombre} todavía no tiene etapas cargadas.
          </p>
          {puedeEditarRama && (
            <Button type="button" variant="primary" size="sm" onClick={abrirFormNuevaEtapa}>
              <Plus className="w-4 h-4" />
              Crear primera etapa
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {ramaActiva?.etapasProgresion.map((etapa) => {
            const editandoEstaEtapa = editandoEtapaId === etapa.id;

            return (
              <section
                key={etapa.id}
                className={`s-card rounded-2xl p-4 sm:p-5 space-y-3.5 ${etapa.activa ? '' : 'opacity-70'}`}
              >
                {editandoEstaEtapa ? (
                  <div className="space-y-3 pb-3 border-b border-rule">
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                      <div className="sm:col-span-3">
                        <Input
                          label="Nombre de la etapa"
                          maxLength={120}
                          value={editEtapaNombre}
                          onChange={(e) => setEditEtapaNombre(e.target.value)}
                        />
                      </div>
                      <Input
                        label="Orden"
                        type="number"
                        min={1}
                        max={999}
                        value={editEtapaOrden}
                        onChange={(e) => setEditEtapaOrden(e.target.value)}
                      />
                    </div>
                    <Textarea
                      label="Descripción"
                      rows={2}
                      maxLength={1000}
                      value={editEtapaDescripcion}
                      onChange={(e) => setEditEtapaDescripcion(e.target.value)}
                    />
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setEditandoEtapaId(null)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={guardandoEtapa}
                        onClick={() => void handleGuardarEdicionEtapa(etapa.id)}
                      >
                        <Check className="w-4 h-4" />
                        Guardar cambios
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-rule">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-paper-3 text-[13px] font-extrabold text-ink-2 shrink-0">
                          {etapa.orden}
                        </span>
                        <h3 className="text-[15px] font-extrabold text-ink">{etapa.nombre}</h3>
                        {!etapa.activa && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-muted">
                            Archivada
                          </span>
                        )}
                        <span className="text-[13px] font-semibold text-ink-muted s-tabular">
                          {etapa.hitos.length} {etapa.hitos.length === 1 ? 'hito' : 'hitos'}
                        </span>
                      </div>
                      {etapa.descripcion && (
                        <p className="text-[13px] text-ink-muted">{etapa.descripcion}</p>
                      )}
                    </div>

                    {puedeEditarRama && (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => abrirFormNuevoHito(etapa)}
                        >
                          <Plus className="w-4 h-4" />
                          Hito
                        </Button>
                        <button
                          type="button"
                          onClick={() => iniciarEdicionEtapa(etapa)}
                          aria-label={`Editar etapa ${etapa.nombre}`}
                          className="s-btn-sec min-w-10 min-h-10 rounded-xl inline-flex items-center justify-center cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={archivandoEtapaId === etapa.id}
                          onClick={() => void handleToggleArchivarEtapa(etapa)}
                          title={etapa.activa ? 'Archivar etapa' : 'Reactivar etapa'}
                          aria-label={etapa.activa ? `Archivar etapa ${etapa.nombre}` : `Reactivar etapa ${etapa.nombre}`}
                          className="s-btn-sec min-w-10 min-h-10 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          {archivandoEtapaId === etapa.id ? (
                            <Loader2 className="w-4 h-4 animate-spin text-ink-muted" />
                          ) : etapa.activa ? (
                            <Archive className="w-4 h-4 text-ink-muted" />
                          ) : (
                            <ArchiveRestore className="w-4 h-4 text-brand" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEliminarEtapa(etapa)}
                          aria-label={`Eliminar etapa ${etapa.nombre}`}
                          className="s-btn-sec min-w-10 min-h-10 rounded-xl inline-flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Hitos de la etapa */}
                {etapa.hitos.length === 0 ? (
                  <p className="text-[13px] text-ink-muted italic">
                    Esta etapa aún no tiene hitos cargados.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {etapa.hitos.map((hito) => {
                      const editandoEsteHito = editandoHitoId === hito.id;

                      if (editandoEsteHito) {
                        return (
                          <li key={hito.id} className="s-panel rounded-xl p-3 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5">
                              <div className="sm:col-span-3">
                                <Input
                                  label="Título del hito"
                                  maxLength={160}
                                  value={editHitoTitulo}
                                  onChange={(e) => setEditHitoTitulo(e.target.value)}
                                />
                              </div>
                              <div className="sm:col-span-2">
                                <Input
                                  label="Área de crecimiento"
                                  list={DATALIST_AREAS_ID}
                                  maxLength={80}
                                  value={editHitoArea}
                                  onChange={(e) => setEditHitoArea(e.target.value)}
                                  placeholder="Ej.: Carácter"
                                />
                              </div>
                              <Input
                                label="Orden"
                                type="number"
                                min={1}
                                max={999}
                                value={editHitoOrden}
                                onChange={(e) => setEditHitoOrden(e.target.value)}
                              />
                            </div>
                            <Input
                              label="Descripción (opcional)"
                              maxLength={1000}
                              value={editHitoDescripcion}
                              onChange={(e) => setEditHitoDescripcion(e.target.value)}
                            />
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setEditandoHitoId(null)}
                              >
                                Cancelar
                              </Button>
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                loading={guardandoHito}
                                onClick={() => void handleGuardarEdicionHito(hito.id)}
                              >
                                Guardar
                              </Button>
                            </div>
                          </li>
                        );
                      }

                      return (
                        <li
                          key={hito.id}
                          className={`s-panel rounded-xl px-3.5 py-2.5 flex items-start justify-between gap-3 ${hito.activo ? '' : 'opacity-65'}`}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[13px] font-bold text-ink-muted s-tabular">
                                #{hito.orden}
                              </span>
                              <span className="text-sm font-bold text-ink">{hito.titulo}</span>
                              {!hito.activo && (
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-paper-3 text-ink-muted">
                                  Archivado
                                </span>
                              )}
                              {hito.areaCrecimiento && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold s-badge-info">
                                  {hito.areaCrecimiento}
                                </span>
                              )}
                            </div>
                            {hito.descripcion && (
                              <p className="text-[13px] text-ink-muted">{hito.descripcion}</p>
                            )}
                          </div>

                          {puedeEditarRama && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => iniciarEdicionHito(hito)}
                                aria-label={`Editar hito ${hito.titulo}`}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-3 cursor-pointer"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={archivandoHitoId === hito.id}
                                onClick={() => void handleToggleArchivarHito(hito)}
                                title={hito.activo ? 'Archivar hito' : 'Reactivar hito'}
                                aria-label={hito.activo ? `Archivar hito ${hito.titulo}` : `Reactivar hito ${hito.titulo}`}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-brand hover:bg-paper-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {archivandoHitoId === hito.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : hito.activo ? (
                                  <Archive className="w-4 h-4" />
                                ) : (
                                  <ArchiveRestore className="w-4 h-4 text-brand" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEliminarHito(hito)}
                                aria-label={`Eliminar hito ${hito.titulo}`}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-rose-600 hover:bg-paper-3 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}

              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
