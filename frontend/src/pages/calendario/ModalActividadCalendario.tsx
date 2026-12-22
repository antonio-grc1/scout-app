import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Calendar, Loader2 } from 'lucide-react';
import { Drawer } from '../../components/ui/Drawer';
import { Input, Select, Textarea } from '../../components/ui/Input';
import { useCapabilities } from '../../core/capabilities';
import { obtenerHoyLocalISO, traducirErrorAmigable } from '../../lib/formatters';
import { filtrarUnidadesPorAlcance } from '../../lib/permisos';
import {
  TIPO_ACTIVIDAD_LABELS,
  crearActividadCalendario,
  editarActividadCalendario,
  invalidarCalendarioQueries,
  type DestinatarioCalendarioTipo,
  type ItemCalendario,
  type TipoActividadCalendario,
} from '../../services/calendario.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';

interface ModalActividadCalendarioProps {
  abierto: boolean;
  actividadAEditar?: ItemCalendario | null;
  fechaPreseleccionada?: string | null;
  unidades: Array<{ id: number; nombre: string }>;
  onCerrar: () => void;
}

function extraerHoraArgentina(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return fallback;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Argentina/Buenos_Aires',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export const ModalActividadCalendario: React.FC<ModalActividadCalendarioProps> = ({
  abierto,
  actividadAEditar = null,
  fechaPreseleccionada = null,
  unidades,
  onCerrar,
}) => {
  const queryClient = useQueryClient();
  const caps = useCapabilities();
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoGlobal = useAuthStore((s) => s.tienePermisoGlobal);
  const obtenerUnidadesConPermiso = useAuthStore((s) => s.obtenerUnidadesConPermiso);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const esGlobal = tienePermisoGlobal('calendario.editar');
  const unidadesCalIds = useMemo(
    () => obtenerUnidadesConPermiso('calendario.editar'),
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
            asignaciones: unidadesCalIds.map((id) => ({
              alcance: 'UNIDAD' as const,
              unidadId: id,
            })),
          }),
    [esGlobal, unidadesBase, unidadesCalIds],
  );

  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tipo, setTipo] = useState<TipoActividadCalendario>('REUNION_ESPECIAL');
  const [todoElDia, setTodoElDia] = useState(false);
  const [fechaInicio, setFechaInicio] = useState(obtenerHoyLocalISO());
  const [horaInicio, setHoraInicio] = useState('14:30');
  const [fechaFin, setFechaFin] = useState('');
  const [horaFin, setHoraFin] = useState('18:00');
  const [lugar, setLugar] = useState('');
  const [unidadId, setUnidadId] = useState<string>('');
  // Avisar a los destinatarios es mandar un aviso: el backend exige `avisos.editar` sobre la sección.
  const unidadEfectiva = unidadId ? Number(unidadId) : unidadesPermitidas.length === 1 ? unidadesPermitidas[0].id : null;
  const puedeAvisar =
    tienePermisoGlobal('avisos.editar') ||
    (unidadEfectiva !== null && obtenerUnidadesConPermiso('avisos.editar').includes(unidadEfectiva));
  const [destinatarioTipo, setDestinatarioTipo] = useState<DestinatarioCalendarioTipo>('TODOS');
  const [notificarAviso, setNotificarAviso] = useState(false);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!abierto) return;
    if (actividadAEditar && actividadAEditar.origen === 'ACTIVIDAD') {
      setTitulo(actividadAEditar.titulo);
      setDescripcion(actividadAEditar.descripcion ?? '');
      setTipo((actividadAEditar.subtipo as TipoActividadCalendario) || 'REUNION_ESPECIAL');
      setTodoElDia(actividadAEditar.todoElDia);
      setFechaInicio(actividadAEditar.fechaInicioLocal);
      setHoraInicio(extraerHoraArgentina(actividadAEditar.fechaInicio, '14:30'));
      setFechaFin(
        actividadAEditar.fechaFin ? actividadAEditar.fechaFinLocal : '',
      );
      setHoraFin(
        actividadAEditar.fechaFin
          ? extraerHoraArgentina(actividadAEditar.fechaFin, '18:00')
          : '',
      );
      setLugar(actividadAEditar.lugar ?? '');
      setUnidadId(actividadAEditar.unidadId ? String(actividadAEditar.unidadId) : '');
      setDestinatarioTipo(actividadAEditar.destinatarioTipo ?? 'TODOS');
    } else {
      const baseDate = fechaPreseleccionada || obtenerHoyLocalISO();
      setTitulo('');
      setDescripcion('');
      setTipo('REUNION_ESPECIAL');
      setTodoElDia(false);
      setFechaInicio(baseDate);
      setHoraInicio('14:30');
      setFechaFin(baseDate);
      setHoraFin('18:00');
      setLugar('');
      setUnidadId(
        !esGlobal && unidadesPermitidas.length > 0 ? String(unidadesPermitidas[0].id) : '',
      );
      setDestinatarioTipo('TODOS');
    }
    setNotificarAviso(false);
  }, [abierto, actividadAEditar, fechaPreseleccionada, esGlobal, unidadesPermitidas]);

  const handleGuardar = async (e: React.FormEvent) => {
    e.preventDefault();
    const tituloLimpio = titulo.trim();
    if (!tituloLimpio) {
      mostrarToast('Ingresá un título para la actividad.', 'error');
      return;
    }
    if (!fechaInicio) {
      mostrarToast('Elegí la fecha de inicio.', 'error');
      return;
    }
    if (!esGlobal && !unidadId) {
      mostrarToast('Elegí la sección o unidad para esta actividad.', 'error');
      return;
    }

    const inicioPayload = todoElDia
      ? fechaInicio
      : `${fechaInicio}T${horaInicio || '09:00'}`;
    let finPayload: string | null = null;
    if (todoElDia) {
      finPayload = fechaFin && fechaFin >= fechaInicio ? fechaFin : fechaInicio;
    } else if (fechaFin || horaFin) {
      const diaFin = fechaFin || fechaInicio;
      finPayload = `${diaFin}T${horaFin || horaInicio || '18:00'}`;
    }

    setGuardando(true);
    try {
      const payload = {
        titulo: tituloLimpio,
        descripcion: descripcion.trim() || null,
        tipo,
        fechaInicio: inicioPayload,
        fechaFin: finPayload,
        todoElDia,
        lugar: lugar.trim() || null,
        unidadId: unidadId ? Number(unidadId) : null,
        destinatarioTipo,
      };
      if (actividadAEditar && actividadAEditar.origen === 'ACTIVIDAD') {
        await editarActividadCalendario(actividadAEditar.entidadId, payload);
        mostrarToast('Actividad actualizada.');
      } else {
        await crearActividadCalendario({ ...payload, notificarAviso: notificarAviso && puedeAvisar });
        mostrarToast('Actividad agregada al calendario.');
      }
      invalidarCalendarioQueries(queryClient);
      onCerrar();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setGuardando(false);
    }
  };

  const esEdicion = Boolean(actividadAEditar && actividadAEditar.origen === 'ACTIVIDAD');

  return (
    <Drawer
      abierto={abierto}
      onCerrar={onCerrar}
      bloqueado={guardando}
      titulo={
        <span className="inline-flex items-center gap-2">
          <Calendar className="w-5 h-5 text-brand" />
          <span>{esEdicion ? 'Editar actividad' : 'Nueva actividad'}</span>
        </span>
      }
      subtitulo="Aparecerá en el calendario unificado y se podrá agregar a Google o Apple Calendar."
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
            form="form-actividad-calendario"
            disabled={guardando}
            className="s-btn-brand min-h-[44px] px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {guardando && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{esEdicion ? 'Guardar cambios' : 'Crear actividad'}</span>
          </button>
        </div>
      }
    >
      <form id="form-actividad-calendario" onSubmit={(e) => void handleGuardar(e)} className="space-y-4">
        <Input
          label="Título *"
          placeholder="Ej. Reunión de padres, Ceremonia de pases, Salida al parque"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          maxLength={150}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Select
            label="Tipo de actividad"
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoActividadCalendario)}
          >
            {(Object.keys(TIPO_ACTIVIDAD_LABELS) as TipoActividadCalendario[]).map((k) => (
              <option key={k} value={k}>
                {TIPO_ACTIVIDAD_LABELS[k]}
              </option>
            ))}
          </Select>

          <Select
            label="Destinatarios"
            value={destinatarioTipo}
            onChange={(e) => setDestinatarioTipo(e.target.value as DestinatarioCalendarioTipo)}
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

        <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={todoElDia}
            onChange={(e) => setTodoElDia(e.target.checked)}
            className="w-4 h-4 rounded accent-brand"
          />
          <span>Actividad de todo el día</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Fecha inicio *"
            type="date"
            value={fechaInicio}
            onChange={(e) => {
              const nueva = e.target.value;
              setFechaInicio(nueva);
              if (!fechaFin || fechaFin < nueva) setFechaFin(nueva);
            }}
            required
          />
          {!todoElDia && (
            <Input
              label="Hora inicio"
              type="time"
              value={horaInicio}
              onChange={(e) => setHoraInicio(e.target.value)}
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Fecha fin (opcional)"
            type="date"
            value={fechaFin}
            min={fechaInicio}
            onChange={(e) => setFechaFin(e.target.value)}
          />
          {!todoElDia && (
            <Input
              label="Hora fin (opcional)"
              type="time"
              value={horaFin}
              onChange={(e) => setHoraFin(e.target.value)}
            />
          )}
        </div>

        <Input
          label="Lugar (opcional)"
          placeholder="Ej. Sede parroquial, Parque Sarmiento"
          value={lugar}
          onChange={(e) => setLugar(e.target.value)}
          maxLength={200}
        />

        <Textarea
          label="Descripción / indicaciones (opcional)"
          placeholder="Qué traer, horario de llegada, uniforme, etc."
          value={descripcion}
          onChange={(e) => setDescripcion(e.target.value)}
          rows={3}
          maxLength={2000}
        />

        {!esEdicion && puedeAvisar && (
          <label className="flex items-start gap-2.5 text-sm select-none cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={notificarAviso}
              onChange={(e) => setNotificarAviso(e.target.checked)}
              className="mt-0.5 w-4 h-4 rounded accent-brand shrink-0"
            />
            <span>
              <span className="font-semibold text-ink">Avisar a los destinatarios</span>
              <span className="block text-xs text-ink-muted mt-0.5">
                Les llega un aviso en la app (y al celular si activaron las alertas) con la fecha y el lugar.
              </span>
            </span>
          </label>
        )}
      </form>
    </Drawer>
  );
};
