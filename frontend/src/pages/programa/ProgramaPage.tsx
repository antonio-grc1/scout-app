import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  Bell,
  BookOpen,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Compass,
  Copy,
  Eye,
  ExternalLink,
  ListChecks,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useActiveUnitStore } from '../../core/capabilities';
import { useConfirmar } from '../../hooks/useConfirmar';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { formatearFecha, normalizarTextoBusqueda, traducirErrorAmigable } from '../../lib/formatters';
import {
  calcularCronogramaBloques,
  formatearDuracion,
  generarTextoWhatsappReunion,
  horaAMinutos,
  listarSabadosEnRango,
} from '../../lib/programaHorarios';
import {
  ESTADO_ELEMENTO_LABEL,
  PRIORIDAD_NECESIDAD_LABEL,
  TIPO_NECESIDAD_LABEL,
  type PrioridadNecesidadInventario,
  type TipoNecesidadInventario,
} from '../../services/inventario.service';
import {
  COLOR_TIPO_ACTIVIDAD_LABEL,
  COLOR_TIPO_ACTIVIDAD_OPTIONS,
  COLOR_TIPO_BADGE_CLASS,
  DURACION_PRESETS,
  ESTADO_CICLO_LABEL,
  ESTADO_REUNION_LABEL,
  TIPO_BLOQUE_LABEL,
  TIPO_BLOQUE_OPTIONS,
  actualizarBloquePrograma,
  actualizarCicloPrograma,
  actualizarReunionPrograma,
  avisarFamiliasReunion,
  cargarPlantillaBaseReunion,
  copiarBloquesReunion,
  crearBloquePrograma,
  crearCicloPrograma,
  crearReunionPrograma,
  crearTipoActividadPrograma,
  duplicarBloquePrograma,
  duplicarCicloPrograma,
  eliminarBloquePrograma,
  eliminarCicloPrograma,
  eliminarReunionPrograma,
  listarCiclosPrograma,
  listarUnidadesPrograma,
  mandarBloqueAInventario,
  obtenerCicloPrograma,
  obtenerRecursosIntegracionPrograma,
  publicarCicloEnCalendario,
  publicarReunionEnCalendario,
  reordenarBloquesPrograma,
  type BloqueProgramaItem,
  type BloqueProgramaPayload,
  type CicloProgramaDetalle,
  type ColorTipoActividad,
  type EstadoCicloPrograma,
  type EstadoPlanReunion,
  type PlanReunionItem,
  type TipoBloquePrograma,
} from '../../services/programa.service';
import { useCicloActivo } from '../../store/cicloStore';
import { useToastStore } from '../../store/toastStore';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import {
  Badge,
  BotonExportar,
  Button,
  Drawer,
  EmptyState,
  Input,
  KpiCard,
  SegmentedTabs,
  Select,
  Skeleton,
  Textarea,
} from '../../components/ui';
import { imprimirHojaReunion } from './programaImprimir';
import { TabEncargadosCiclo, TabMaterialesCiclo } from './ProgramaResumenTabs';
import { ProgramaTiposDrawer } from './ProgramaTiposDrawer';

function varianteEstadoCiclo(estado: EstadoCicloPrograma): 'success' | 'warning' | 'neutral' {
  if (estado === 'ACTIVO') return 'success';
  if (estado === 'BORRADOR') return 'warning';
  return 'neutral';
}

function varianteEstadoReunion(
  estado: EstadoPlanReunion,
): 'success' | 'warning' | 'danger' | 'brand' | 'neutral' {
  if (estado === 'REALIZADA') return 'success';
  if (estado === 'PLANIFICADA') return 'brand';
  if (estado === 'SUSPENDIDA') return 'danger';
  return 'warning';
}

function varianteTipoBloque(tipo: TipoBloquePrograma): 'brand' | 'success' | 'warning' | 'neutral' {
  if (tipo === 'JUEGO' || tipo === 'TALLER') return 'brand';
  if (tipo === 'TECNICA' || tipo === 'SERVICIO') return 'success';
  if (tipo === 'REFLEXION') return 'warning';
  return 'neutral';
}

type CicloTab = 'sabados' | 'materiales' | 'encargados';

interface FormCicloState {
  id?: number;
  titulo: string;
  objetivo: string;
  marcoSimbolico: string;
  fechaInicio: string;
  fechaFin: string;
  estado: EstadoCicloPrograma;
  generarSabados: boolean;
  horaInicioDefecto: string;
  horaFinDefecto: string;
  lugarDefecto: string;
}

interface FormDuplicarCicloState {
  origenId: number;
  titulo: string;
  cicloAnio: string;
  fechaInicio: string;
  fechaFin: string;
  copiarBloques: boolean;
}

interface FormReunionState {
  id?: number;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  titulo: string;
  estado: EstadoPlanReunion;
  objetivoReunion: string;
  lugar: string;
  materialesTraerFamilias: string;
  evaluacion: string;
}

interface FormBloqueState {
  id?: number;
  planReunionId: number;
  tipo: TipoBloquePrograma;
  tipoPersonalizadoId: string;
  titulo: string;
  descripcion: string;
  duracionMinutos: string;
  responsablesIds: number[];
  encargadosTexto: string;
  materialesTexto: string;
  elementoInventarioId: string;
  recursoBibliotecaId: string;
  hitoProgresionId: string;
}

interface FormInventarioState {
  bloqueId: number;
  ambito: 'GRUPO' | 'SECCION';
  tipo: TipoNecesidadInventario;
  titulo: string;
  cantidad: string;
  prioridad: PrioridadNecesidadInventario;
  notas: string;
}

interface FormAvisoState {
  reunionId: number;
  destinatarioTipo: 'TODOS' | 'PROTAGONISTAS';
  titulo: string;
  mensaje: string;
  enviarPush: boolean;
  enviarEmail: boolean;
}

const COLUMNAS_EXPORT: ColumnaExportacion<Record<string, unknown>>[] = [
  { clave: 'fecha', header: 'Fecha', ancho: 14 },
  { clave: 'estadoReunion', header: 'Estado reunión', ancho: 15 },
  { clave: 'reunion', header: 'Reunión', ancho: 26 },
  { clave: 'horarioBloque', header: 'Horario', ancho: 14 },
  { clave: 'tipo', header: 'Tipo', ancho: 20 },
  { clave: 'actividad', header: 'Actividad', ancho: 28 },
  { clave: 'duracion', header: 'Duración (min)', ancho: 14 },
  { clave: 'encargados', header: 'Organizadores', ancho: 28 },
  { clave: 'materiales', header: 'Materiales', ancho: 28 },
  { clave: 'hitoProgresion', header: 'Progresión', ancho: 24 },
  { clave: 'traerFamilias', header: 'Traer (familias)', ancho: 28 },
];

export const ProgramaPage: React.FC = () => {
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { cicloAnio } = useCicloActivo();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const queryClient = useQueryClient();

  const [unidadId, setUnidadId] = useState<number | null>(null);
  const [cicloSeleccionadoId, setCicloSeleccionadoId] = useState<number | null>(null);
  const [cicloTab, setCicloTab] = useState<CicloTab>('sabados');
  const [reunionesExpandidas, setReunionesExpandidas] = useState<Record<number, boolean>>({});

  // Filtros
  const [busquedaCiclo, setBusquedaCiclo] = useState('');
  const [filtroEstadoCiclo, setFiltroEstadoCiclo] = useState<'TODOS' | EstadoCicloPrograma>('TODOS');
  const [busquedaActividad, setBusquedaActividad] = useState('');

  // Drawers
  const [tiposDrawerAbierto, setTiposDrawerAbierto] = useState(false);
  const [formCiclo, setFormCiclo] = useState<FormCicloState | null>(null);
  const [formDuplicarCiclo, setFormDuplicarCiclo] = useState<FormDuplicarCicloState | null>(null);
  const [formReunion, setFormReunion] = useState<FormReunionState | null>(null);
  const [copiarDestinoId, setCopiarDestinoId] = useState<number | null>(null);
  const [copiarOrigenId, setCopiarOrigenId] = useState<string>('');
  const [formBloque, setFormBloque] = useState<FormBloqueState | null>(null);
  const [formInventario, setFormInventario] = useState<FormInventarioState | null>(null);
  const [formAviso, setFormAviso] = useState<FormAvisoState | null>(null);

  // Mini-form inline para crear un tipo personalizado sin salir del drawer de actividad
  const [nuevoTipoInlineAbierto, setNuevoTipoInlineAbierto] = useState(false);
  const [nuevoTipoInlineNombre, setNuevoTipoInlineNombre] = useState('');
  const [nuevoTipoInlineColor, setNuevoTipoInlineColor] = useState<ColorTipoActividad>('violet');

  const unidadesQ = useQuery({
    queryKey: ['programa-unidades'],
    queryFn: listarUnidadesPrograma,
  });

  useEffect(() => {
    const lista = unidadesQ.data;
    if (!lista?.length) return;
    if (typeof activeUnitId === 'number' && lista.some((u) => u.id === activeUnitId)) {
      if (unidadId === null) {
        setUnidadId(activeUnitId);
        return;
      }
    }
    if (unidadId === null || !lista.some((u) => u.id === unidadId)) {
      const editable = lista.find((u) => u.puedeEditar);
      setUnidadId((editable ?? lista[0]).id);
    }
  }, [unidadesQ.data, activeUnitId, unidadId]);

  const unidadActual = useMemo(
    () => (unidadesQ.data ?? []).find((u) => u.id === unidadId) ?? null,
    [unidadesQ.data, unidadId],
  );

  const ciclosQ = useQuery({
    queryKey: ['programa-ciclos', unidadId, cicloAnio],
    enabled: unidadId !== null,
    queryFn: () => listarCiclosPrograma({ unidadId: unidadId!, cicloAnio }),
  });

  const ciclosFiltrados = useMemo(() => {
    const lista = ciclosQ.data ?? [];
    const q = normalizarTextoBusqueda(busquedaCiclo);
    return lista.filter((c) => {
      if (filtroEstadoCiclo !== 'TODOS' && c.estado !== filtroEstadoCiclo) return false;
      if (q) {
        const txt = `${c.titulo} ${c.objetivo} ${c.marcoSimbolico ?? ''}`;
        if (!normalizarTextoBusqueda(txt).includes(q)) return false;
      }
      return true;
    });
  }, [ciclosQ.data, busquedaCiclo, filtroEstadoCiclo]);

  useEffect(() => {
    const lista = ciclosQ.data;
    if (!lista?.length) {
      setCicloSeleccionadoId(null);
      return;
    }
    if (!cicloSeleccionadoId || !lista.some((c) => c.id === cicloSeleccionadoId)) {
      const activo = lista.find((c) => c.estado === 'ACTIVO');
      setCicloSeleccionadoId((activo ?? lista[0]).id);
    }
  }, [ciclosQ.data, cicloSeleccionadoId]);

  const detalleQ = useQuery({
    queryKey: ['programa-ciclo', cicloSeleccionadoId],
    enabled: cicloSeleccionadoId !== null,
    queryFn: () => obtenerCicloPrograma(cicloSeleccionadoId!),
  });

  const recursosQ = useQuery({
    queryKey: ['programa-recursos', unidadId],
    enabled: unidadId !== null,
    queryFn: () => obtenerRecursosIntegracionPrograma(unidadId!),
  });

  const cicloDetalle: CicloProgramaDetalle | null = detalleQ.data ?? null;
  const puedeEditar = Boolean(cicloDetalle?.puedeEditar ?? unidadActual?.puedeEditar);
  const tiposPersonalizados = recursosQ.data?.tiposActividad ?? [];

  // Auto-expandir el próximo sábado vigente (fecha >= hoyArgentinaIso)
  useEffect(() => {
    if (!cicloDetalle?.reuniones.length) return;
    setReunionesExpandidas((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      const hoy = hoyArgentinaIso();
      const proxima =
        cicloDetalle.reuniones.find((r) => r.fecha >= hoy) ?? cicloDetalle.reuniones[0];
      return { [proxima.id]: true };
    });
  }, [cicloDetalle?.id, cicloDetalle?.reuniones]);

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['programa-ciclos'] });
    void queryClient.invalidateQueries({ queryKey: ['programa-ciclo'] });
  };

  const invalidarRecursos = () => {
    void queryClient.invalidateQueries({ queryKey: ['programa-recursos', unidadId] });
    invalidar();
  };

  const crearTipoInlineMut = useMutation({
    mutationFn: () =>
      crearTipoActividadPrograma(unidadId!, {
        nombre: nuevoTipoInlineNombre.trim(),
        color: nuevoTipoInlineColor,
      }),
    onSuccess: (nuevo) => {
      invalidarRecursos();
      setFormBloque((prev) =>
        prev ? { ...prev, tipoPersonalizadoId: String(nuevo.id) } : prev,
      );
      setNuevoTipoInlineNombre('');
      setNuevoTipoInlineAbierto(false);
      mostrarToast(`Tipo "${nuevo.nombre}" creado y seleccionado.`, 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const guardarCicloMut = useMutation({
    mutationFn: async (f: FormCicloState) => {
      if (f.id) {
        return actualizarCicloPrograma(f.id, {
          titulo: f.titulo,
          objetivo: f.objetivo,
          marcoSimbolico: f.marcoSimbolico.trim() || null,
          fechaInicio: f.fechaInicio,
          fechaFin: f.fechaFin,
          estado: f.estado,
        });
      }
      return crearCicloPrograma({
        unidadId: unidadId!,
        cicloAnio,
        titulo: f.titulo,
        objetivo: f.objetivo,
        marcoSimbolico: f.marcoSimbolico.trim() || null,
        fechaInicio: f.fechaInicio,
        fechaFin: f.fechaFin,
        estado: f.estado,
        generarSabados: f.generarSabados,
        horaInicioDefecto: f.horaInicioDefecto,
        horaFinDefecto: f.horaFinDefecto,
        lugarDefecto: f.lugarDefecto.trim() || null,
      });
    },
    onSuccess: (res: { id?: number; reunionesGeneradas?: number }) => {
      invalidar();
      if (!formCiclo?.id && res?.id) {
        setCicloSeleccionadoId(res.id);
        setReunionesExpandidas({});
        const n = res.reunionesGeneradas ?? 0;
        mostrarToast(
          n > 0
            ? `Ciclo creado con ${n} sábado${n === 1 ? '' : 's'} listo${n === 1 ? '' : 's'} para planificar.`
            : 'Ciclo creado.',
          'exito',
        );
      } else {
        mostrarToast('Ciclo actualizado.', 'exito');
      }
      setFormCiclo(null);
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const duplicarCicloMut = useMutation({
    mutationFn: (f: FormDuplicarCicloState) =>
      duplicarCicloPrograma(f.origenId, {
        titulo: f.titulo.trim(),
        cicloAnio: Number(f.cicloAnio) || cicloAnio,
        fechaInicio: f.fechaInicio,
        fechaFin: f.fechaFin,
        copiarBloques: f.copiarBloques,
      }),
    onSuccess: (res) => {
      invalidar();
      setCicloSeleccionadoId(res.id);
      setReunionesExpandidas({});
      setFormDuplicarCiclo(null);
      mostrarToast(
        `Ciclo duplicado con ${res.reunionesGeneradas} reunión${res.reunionesGeneradas === 1 ? '' : 'es'}.`,
        'exito',
      );
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const eliminarCicloMut = useMutation({
    mutationFn: (id: number) => eliminarCicloPrograma(id),
    onSuccess: () => {
      setCicloSeleccionadoId(null);
      invalidar();
      mostrarToast('Ciclo eliminado.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const cambiarEstadoCicloMut = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: EstadoCicloPrograma }) =>
      actualizarCicloPrograma(id, { estado }),
    onSuccess: () => {
      invalidar();
      mostrarToast('Estado del ciclo actualizado.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const publicarCicloMut = useMutation({
    mutationFn: (id: number) => publicarCicloEnCalendario(id),
    onSuccess: (res) => {
      invalidar();
      void queryClient.invalidateQueries({ queryKey: ['calendario'] });
      mostrarToast(
        `Calendario sincronizado: ${res.publicadas} publicada${res.publicadas === 1 ? '' : 's'}, ${res.actualizadas} actualizada${res.actualizadas === 1 ? '' : 's'}.`,
        'exito',
      );
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const guardarReunionMut = useMutation({
    mutationFn: async (f: FormReunionState) => {
      const payload = {
        fecha: f.fecha,
        horaInicio: f.horaInicio,
        horaFin: f.horaFin,
        titulo: f.titulo,
        estado: f.estado,
        objetivoReunion: f.objetivoReunion.trim() || null,
        lugar: f.lugar.trim() || null,
        materialesTraerFamilias: f.materialesTraerFamilias.trim() || null,
        evaluacion: f.evaluacion.trim() || null,
      };
      if (f.id) return actualizarReunionPrograma(f.id, payload);
      return crearReunionPrograma(cicloSeleccionadoId!, payload);
    },
    onSuccess: (res) => {
      invalidar();
      if (res?.id) setReunionesExpandidas((p) => ({ ...p, [res.id]: true }));
      mostrarToast(formReunion?.id ? 'Reunión actualizada.' : 'Reunión agregada.', 'exito');
      setFormReunion(null);
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const eliminarReunionMut = useMutation({
    mutationFn: (id: number) => eliminarReunionPrograma(id),
    onSuccess: () => {
      invalidar();
      mostrarToast('Reunión eliminada.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const plantillaBaseMut = useMutation({
    mutationFn: (reunionId: number) => cargarPlantillaBaseReunion(reunionId),
    onSuccess: (res) => {
      invalidar();
      mostrarToast(`Se cargaron ${res.agregadas} actividades base editables.`, 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const copiarBloquesMut = useMutation({
    mutationFn: ({ destinoId, origenId }: { destinoId: number; origenId: number }) =>
      copiarBloquesReunion(destinoId, origenId),
    onSuccess: (res) => {
      invalidar();
      setCopiarDestinoId(null);
      setCopiarOrigenId('');
      mostrarToast(`Se copiaron ${res.copiadas} actividades.`, 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const publicarReunionMut = useMutation({
    mutationFn: (id: number) => publicarReunionEnCalendario(id),
    onSuccess: (res) => {
      invalidar();
      void queryClient.invalidateQueries({ queryKey: ['calendario'] });
      mostrarToast(
        res.accion === 'CREADA'
          ? 'Reunión publicada en el Calendario.'
          : 'Actividad del Calendario actualizada.',
        'exito',
      );
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const guardarBloqueMut = useMutation({
    mutationFn: async (f: FormBloqueState) => {
      const payload: BloqueProgramaPayload = {
        tipo: f.tipo,
        tipoPersonalizadoId: f.tipoPersonalizadoId ? Number(f.tipoPersonalizadoId) : null,
        titulo: f.titulo,
        descripcion: f.descripcion.trim() || null,
        duracionMinutos: Number(f.duracionMinutos) || 30,
        responsablesIds: f.responsablesIds,
        encargadosTexto: f.encargadosTexto.trim() || null,
        materialesTexto: f.materialesTexto.trim() || null,
        elementoInventarioId: f.elementoInventarioId ? Number(f.elementoInventarioId) : null,
        recursoBibliotecaId: f.recursoBibliotecaId ? Number(f.recursoBibliotecaId) : null,
        hitoProgresionId: f.hitoProgresionId ? Number(f.hitoProgresionId) : null,
      };
      if (f.id) return actualizarBloquePrograma(f.id, payload);
      return crearBloquePrograma(f.planReunionId, payload);
    },
    onSuccess: () => {
      invalidar();
      mostrarToast(formBloque?.id ? 'Actividad actualizada.' : 'Actividad agregada.', 'exito');
      setFormBloque(null);
      setNuevoTipoInlineAbierto(false);
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const duplicarBloqueMut = useMutation({
    mutationFn: (bloqueId: number) => duplicarBloquePrograma(bloqueId),
    onSuccess: () => {
      invalidar();
      mostrarToast('Actividad duplicada.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const eliminarBloqueMut = useMutation({
    mutationFn: (id: number) => eliminarBloquePrograma(id),
    onSuccess: () => {
      invalidar();
      mostrarToast('Actividad eliminada.', 'exito');
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const reordenarMut = useMutation({
    mutationFn: ({ reunionId, ordenIds }: { reunionId: number; ordenIds: number[] }) =>
      reordenarBloquesPrograma(reunionId, ordenIds),
    onSuccess: () => invalidar(),
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const mandarInventarioMut = useMutation({
    mutationFn: (f: FormInventarioState) =>
      mandarBloqueAInventario(f.bloqueId, {
        ambito: f.ambito,
        tipo: f.tipo,
        titulo: f.titulo,
        cantidad: Number(f.cantidad) || 1,
        prioridad: f.prioridad,
        notas: f.notas.trim() || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['inventario-necesidades'] });
      mostrarToast('Agregado a la lista de Inventario (compras / arreglos).', 'exito');
      setFormInventario(null);
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const avisarFamiliasMut = useMutation({
    mutationFn: (f: FormAvisoState) =>
      avisarFamiliasReunion(f.reunionId, {
        destinatarioTipo: f.destinatarioTipo,
        titulo: f.titulo,
        mensaje: f.mensaje,
        enviarPush: f.enviarPush,
        enviarEmail: f.enviarEmail,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['avisos'] });
      mostrarToast(`Aviso enviado a ${res.totalDestinatarios} destinatarios.`, 'exito');
      setFormAviso(null);
    },
    onError: (err) => mostrarToast(traducirErrorAmigable(err), 'error'),
  });

  const abrirNuevoCiclo = () => {
    const hoy = hoyArgentinaIso();
    const fin = new Date(Date.parse(`${hoy}T00:00:00Z`) + 28 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    setFormCiclo({
      titulo: '',
      objetivo: '',
      marcoSimbolico: '',
      fechaInicio: hoy,
      fechaFin: fin,
      estado: 'BORRADOR',
      generarSabados: true,
      horaInicioDefecto: '14:30',
      horaFinDefecto: '18:00',
      lugarDefecto: '',
    });
  };

  const abrirEditarCiclo = (c: CicloProgramaDetalle) => {
    setFormCiclo({
      id: c.id,
      titulo: c.titulo,
      objetivo: c.objetivo,
      marcoSimbolico: c.marcoSimbolico ?? '',
      fechaInicio: c.fechaInicio,
      fechaFin: c.fechaFin,
      estado: c.estado,
      generarSabados: false,
      horaInicioDefecto: '14:30',
      horaFinDefecto: '18:00',
      lugarDefecto: '',
    });
  };

  const abrirDuplicarCiclo = (c: CicloProgramaDetalle) => {
    const hoy = hoyArgentinaIso();
    const fin = new Date(Date.parse(`${hoy}T00:00:00Z`) + 28 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    setFormDuplicarCiclo({
      origenId: c.id,
      titulo: `${c.titulo} (copia)`.slice(0, 160),
      cicloAnio: String(cicloAnio),
      fechaInicio: hoy,
      fechaFin: fin,
      copiarBloques: true,
    });
  };

  const abrirNuevaReunion = () => {
    if (!cicloDetalle) return;
    setFormReunion({
      fecha: cicloDetalle.fechaInicio,
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: '',
      estado: 'PLANIFICADA',
      objetivoReunion: '',
      lugar: '',
      materialesTraerFamilias: '',
      evaluacion: '',
    });
  };

  const abrirEditarReunion = (r: PlanReunionItem) => {
    setFormReunion({
      id: r.id,
      fecha: r.fecha,
      horaInicio: r.horaInicio,
      horaFin: r.horaFin,
      titulo: r.titulo,
      estado: r.estado ?? 'PLANIFICADA',
      objetivoReunion: r.objetivoReunion ?? '',
      lugar: r.lugar ?? '',
      materialesTraerFamilias: r.materialesTraerFamilias ?? '',
      evaluacion: r.evaluacion ?? '',
    });
  };

  const abrirNuevoBloque = (reunionId: number) => {
    setNuevoTipoInlineAbierto(false);
    setNuevoTipoInlineNombre('');
    setFormBloque({
      planReunionId: reunionId,
      tipo: 'JUEGO',
      tipoPersonalizadoId: '',
      titulo: '',
      descripcion: '',
      duracionMinutos: '30',
      responsablesIds: [],
      encargadosTexto: '',
      materialesTexto: '',
      elementoInventarioId: '',
      recursoBibliotecaId: '',
      hitoProgresionId: '',
    });
  };

  const abrirEditarBloque = (b: BloqueProgramaItem) => {
    setNuevoTipoInlineAbierto(false);
    setNuevoTipoInlineNombre('');
    const ids = b.responsables?.length
      ? b.responsables.map((r) => r.id)
      : b.responsableId
        ? [b.responsableId]
        : [];
    setFormBloque({
      id: b.id,
      planReunionId: b.planReunionId,
      tipo: b.tipo,
      tipoPersonalizadoId: b.tipoPersonalizadoId ? String(b.tipoPersonalizadoId) : '',
      titulo: b.titulo,
      descripcion: b.descripcion ?? '',
      duracionMinutos: String(b.duracionMinutos),
      responsablesIds: ids,
      encargadosTexto: b.encargadosTexto ?? '',
      materialesTexto: b.materialesTexto ?? '',
      elementoInventarioId: b.elementoInventarioId ? String(b.elementoInventarioId) : '',
      recursoBibliotecaId: b.recursoBibliotecaId ? String(b.recursoBibliotecaId) : '',
      hitoProgresionId: b.hitoProgresionId ? String(b.hitoProgresionId) : '',
    });
  };

  const abrirMandarInventario = (b: BloqueProgramaItem) => {
    const sugerido = b.elementoInventario?.nombre ?? b.materialesTexto ?? b.titulo;
    const tipoSugerido: TipoNecesidadInventario =
      b.elementoInventario?.estado === 'EN_REPARACION'
        ? 'ARREGLAR'
        : b.elementoInventario
          ? 'REPONER'
          : 'COMPRAR';
    setFormInventario({
      bloqueId: b.id,
      ambito: b.elementoInventario?.unidadId === null ? 'GRUPO' : 'SECCION',
      tipo: tipoSugerido,
      titulo: sugerido.slice(0, 180),
      cantidad: '1',
      prioridad: 'MEDIA',
      notas: '',
    });
  };

  const abrirAvisarFamilias = (r: PlanReunionItem) => {
    const partes = [
      `Hola familias! Recordamos la reunión "${r.titulo}" el ${formatearFecha(r.fecha)} de ${r.horaInicio} a ${r.horaFin} hs.`,
    ];
    if (r.lugar) partes.push(`Lugar: ${r.lugar}.`);
    if (r.materialesTraerFamilias) partes.push(`Por favor traer: ${r.materialesTraerFamilias}.`);
    setFormAviso({
      reunionId: r.id,
      destinatarioTipo: 'TODOS',
      titulo: `${r.titulo} (${formatearFecha(r.fecha)})`.slice(0, 120),
      mensaje: partes.join('\n'),
      enviarPush: true,
      enviarEmail: false,
    });
  };

  const handleCopiarWhatsapp = async (reunion: PlanReunionItem) => {
    if (!cicloDetalle) return;
    const texto = generarTextoWhatsappReunion({
      unidadNombre: cicloDetalle.unidad.nombre,
      titulo: reunion.titulo,
      fechaLabel: formatearFecha(reunion.fecha),
      horaInicio: reunion.horaInicio,
      horaFin: reunion.horaFin,
      lugar: reunion.lugar,
      objetivoReunion: reunion.objetivoReunion,
      materialesTraerFamilias: reunion.materialesTraerFamilias,
      bloques: reunion.bloques.map((b) => ({
        id: b.id,
        titulo: b.titulo,
        duracionMinutos: b.duracionMinutos,
        etiquetaTipo: b.tipoPersonalizado?.nombre ?? TIPO_BLOQUE_LABEL[b.tipo],
        encargados: [
          ...b.responsables.map((r) => `${r.nombre} ${r.apellido}`.trim()),
          ...(b.encargadosTexto ? [b.encargadosTexto] : []),
        ],
        materiales: [
          ...(b.elementoInventario ? [b.elementoInventario.nombre] : []),
          ...(b.materialesTexto ? [b.materialesTexto] : []),
        ],
      })),
    });
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast('Cronograma copiado para WhatsApp.', 'exito');
    } catch {
      mostrarToast('No pudimos copiar al portapapeles.', 'error');
    }
  };

  const moverBloque = (reunion: PlanReunionItem, idx: number, dir: -1 | 1) => {
    const destino = idx + dir;
    if (destino < 0 || destino >= reunion.bloques.length) return;
    const copia = [...reunion.bloques];
    const [movido] = copia.splice(idx, 1);
    copia.splice(destino, 0, movido);
    reordenarMut.mutate({ reunionId: reunion.id, ordenIds: copia.map((b) => b.id) });
  };

  const toggleResponsable = (educadorId: number) => {
    setFormBloque((prev) => {
      if (!prev) return prev;
      const existe = prev.responsablesIds.includes(educadorId);
      return {
        ...prev,
        responsablesIds: existe
          ? prev.responsablesIds.filter((id) => id !== educadorId)
          : [...prev.responsablesIds, educadorId],
      };
    });
  };

  const expandirTodasReuniones = () => {
    if (!cicloDetalle) return;
    const next: Record<number, boolean> = {};
    for (const r of cicloDetalle.reuniones) next[r.id] = true;
    setReunionesExpandidas(next);
  };

  const contraerTodasReuniones = () => setReunionesExpandidas({});

  const reunionesFiltradas = useMemo(() => {
    const lista = cicloDetalle?.reuniones ?? [];
    const q = normalizarTextoBusqueda(busquedaActividad);
    if (!q) return lista;
    return lista.filter((r) => {
      if (normalizarTextoBusqueda(`${r.titulo} ${r.objetivoReunion ?? ''} ${r.lugar ?? ''}`).includes(q)) {
        return true;
      }
      return r.bloques.some((b) => {
        const tipoLbl = b.tipoPersonalizado?.nombre ?? TIPO_BLOQUE_LABEL[b.tipo];
        const resps = b.responsables.map((u) => `${u.nombre} ${u.apellido}`).join(' ');
        return normalizarTextoBusqueda(
          `${b.titulo} ${b.descripcion ?? ''} ${tipoLbl} ${resps} ${b.encargadosTexto ?? ''} ${b.materialesTexto ?? ''}`,
        ).includes(q);
      });
    });
  }, [cicloDetalle?.reuniones, busquedaActividad]);

  const filasExport = useMemo(() => {
    if (!cicloDetalle) return [];
    const out: Record<string, unknown>[] = [];
    for (const r of cicloDetalle.reuniones) {
      const cron = calcularCronogramaBloques(r.horaInicio, r.bloques);
      if (r.bloques.length === 0) {
        out.push({
          fecha: r.fecha,
          estadoReunion: ESTADO_REUNION_LABEL[r.estado ?? 'PLANIFICADA'],
          reunion: r.titulo,
          horarioBloque: `${r.horaInicio}-${r.horaFin}`,
          tipo: '',
          actividad: '(Sin actividades cargadas)',
          duracion: '',
          encargados: '',
          materiales: '',
          hitoProgresion: '',
          traerFamilias: r.materialesTraerFamilias ?? '',
        });
      } else {
        for (const b of r.bloques) {
          const calc = cron.porBloque.get(b.id);
          const enc = [
            ...b.responsables.map((u) => `${u.nombre} ${u.apellido}`.trim()),
            b.encargadosTexto ?? '',
          ]
            .filter(Boolean)
            .join(' · ');
          out.push({
            fecha: r.fecha,
            estadoReunion: ESTADO_REUNION_LABEL[r.estado ?? 'PLANIFICADA'],
            reunion: r.titulo,
            horarioBloque: calc ? `${calc.horaInicio}-${calc.horaFin}` : '',
            tipo: b.tipoPersonalizado?.nombre ?? TIPO_BLOQUE_LABEL[b.tipo],
            actividad: b.titulo,
            duracion: b.duracionMinutos,
            encargados: enc,
            materiales: [b.elementoInventario?.nombre ?? '', b.materialesTexto ?? '']
              .filter(Boolean)
              .join(' · '),
            hitoProgresion: b.hitoProgresion?.titulo ?? '',
            traerFamilias: r.materialesTraerFamilias ?? '',
          });
        }
      }
    }
    return out;
  }, [cicloDetalle]);

  const sabadosPreview = useMemo(() => {
    if (!formCiclo || formCiclo.id || !formCiclo.generarSabados) return [];
    return listarSabadosEnRango(formCiclo.fechaInicio, formCiclo.fechaFin);
  }, [formCiclo]);

  if (unidadesQ.isLoading) {
    return (
      <div className="s-anim-view max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
        <Skeleton className="h-12 w-full rounded-2xl" />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
          <Skeleton className="h-24 rounded-2xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  const unidades = unidadesQ.data ?? [];
  const ciclos = ciclosQ.data ?? [];
  const reunionesDelCiclo = cicloDetalle?.reuniones.length ?? 0;
  const enCalendarioDelCiclo =
    cicloDetalle?.reuniones.filter((r) => r.actividadCalendarioId != null).length ?? 0;
  const actividadesDelCiclo =
    cicloDetalle?.reuniones.reduce((acc, r) => acc + r.bloques.length, 0) ?? 0;
  const reunionesConBloquesParaCopiar = (cicloDetalle?.reuniones ?? []).filter(
    (r) => r.id !== copiarDestinoId && r.bloques.length > 0,
  );
  const educadoresSeccion = recursosQ.data?.educadores ?? [];

  return (
    <div className="s-anim-view max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Cabecera estándar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight">
            Programa de rama
          </h1>
          <p className="text-sm text-ink-muted">
            Planificación de ciclos, sábados, tipos de actividad, organizadores y materiales integrados con la app.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {cicloDetalle && (
            <BotonExportar
              size="md"
              tituloSeccionPrincipal="Cronograma del ciclo"
              tituloTooltip="Exportar cronograma del ciclo"
              onExportarExcel={() =>
                exportarAExcel({
                  nombreArchivo: `programa-${cicloDetalle.unidad.nombre}-${cicloDetalle.titulo}`,
                  nombreHoja: 'Programa',
                  columnas: COLUMNAS_EXPORT,
                  filas: filasExport,
                })
              }
              onExportarCSV={() =>
                exportarACSV({
                  nombreArchivo: `programa-${cicloDetalle.unidad.nombre}-${cicloDetalle.titulo}`,
                  columnas: COLUMNAS_EXPORT,
                  filas: filasExport,
                })
              }
            />
          )}
          {unidadActual?.puedeEditar && (
            <Button variant="primary" size="md" onClick={abrirNuevoCiclo}>
              <Plus className="w-4 h-4" />
              <span>Nuevo ciclo</span>
            </Button>
          )}
        </div>
      </div>

      {/* Selector de sección y gestión de tipos */}
      {unidades.length > 0 && (
        <div className="s-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="w-full sm:w-80">
            <Select
              label="Sección"
              value={unidadId ?? ''}
              onChange={(e) => {
                setUnidadId(Number(e.target.value));
                setCicloSeleccionadoId(null);
                setReunionesExpandidas({});
              }}
            >
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.nombre} {u.puedeEditar ? '' : '(Solo lectura)'}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex items-center gap-2 flex-wrap pb-0.5">
            <Badge variant="neutral">Ciclo {cicloAnio}</Badge>
            {unidadActual?.puedeEditar && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setTiposDrawerAbierto(true)}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Tipos de actividad ({tiposPersonalizados.length})</span>
              </Button>
            )}
            {unidadActual && !unidadActual.puedeEditar && (
              <Badge variant="warning" icon={<Eye className="w-3 h-3" />}>
                Solo lectura
              </Badge>
            )}
          </div>
        </div>
      )}

      {/* Resumen KPI */}
      {unidades.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KpiCard
            label="Ciclos"
            value={ciclosQ.isLoading ? '—' : String(ciclos.length)}
            hint={`Año ${cicloAnio}`}
            tone="neutral"
          />
          <KpiCard
            label="Reuniones"
            value={detalleQ.isLoading ? '—' : String(reunionesDelCiclo)}
            hint={cicloDetalle ? 'En este ciclo' : 'Elegí un ciclo'}
            tone="brand"
          />
          <KpiCard
            label="En Calendario"
            value={detalleQ.isLoading ? '—' : String(enCalendarioDelCiclo)}
            hint={reunionesDelCiclo > 0 ? `de ${reunionesDelCiclo} fechas` : 'Sin publicar'}
            tone={enCalendarioDelCiclo > 0 ? 'ok' : 'neutral'}
          />
          <KpiCard
            label="Actividades"
            value={detalleQ.isLoading ? '—' : String(actividadesDelCiclo)}
            hint="Bloques planificados"
            tone="neutral"
          />
        </div>
      )}

      {/* Banner de solo lectura (Jefatura / otra sección) */}
      {unidadActual && !unidadActual.puedeEditar && (
        <div className="s-panel rounded-2xl px-4 py-3.5 flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-brand-soft text-brand-soft-ink flex items-center justify-center shrink-0">
            <Eye className="w-4 h-4" />
          </div>
          <div className="text-sm text-ink-2 leading-snug">
            <p className="font-bold text-ink">Vista de solo lectura (Jefatura / consulta)</p>
            <p className="mt-0.5">
              Solo los educadores asignados a{' '}
              <strong className="text-ink">{unidadActual.nombre}</strong> pueden planificar o
              modificar su programa.
            </p>
          </div>
        </div>
      )}

      {unidades.length === 0 ? (
        <EmptyState
          icon={<Compass className="w-8 h-8" />}
          title="Sin secciones disponibles"
          description="No tenés secciones asignadas para consultar su programa."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Columna izquierda: lista de ciclos con búsqueda y filtro */}
          <div className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between px-1">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
                Ciclos de programa ({ciclosFiltrados.length})
              </h2>
            </div>

            {ciclos.length > 0 && (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={busquedaCiclo}
                    onChange={(e) => setBusquedaCiclo(e.target.value)}
                    placeholder="Buscar ciclo..."
                    className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl border border-rule bg-surface text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
                  />
                  {busquedaCiclo && (
                    <button
                      type="button"
                      onClick={() => setBusquedaCiclo('')}
                      aria-label="Limpiar búsqueda de ciclo"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'TODOS', label: 'Todos' },
                      { id: 'ACTIVO', label: 'Activos' },
                      { id: 'BORRADOR', label: 'Borrador' },
                      { id: 'FINALIZADO', label: 'Finalizados' },
                    ] as const
                  ).map((op) => (
                    <button
                      key={op.id}
                      type="button"
                      onClick={() => setFiltroEstadoCiclo(op.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border cursor-pointer transition ${
                        filtroEstadoCiclo === op.id
                          ? 'bg-brand text-brand-contrast border-brand'
                          : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                      }`}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {ciclosQ.isLoading ? (
              <Skeleton className="h-40 w-full rounded-2xl" />
            ) : ciclos.length === 0 ? (
              <div className="s-panel rounded-2xl border-dashed p-6 text-center space-y-3">
                <Compass className="w-7 h-7 mx-auto text-ink-muted opacity-60" />
                <p className="text-sm text-ink-2">
                  Todavía no hay ciclos cargados para <strong className="text-ink">{unidadActual?.nombre}</strong> en {cicloAnio}.
                </p>
                {unidadActual?.puedeEditar && (
                  <Button size="sm" variant="primary" onClick={abrirNuevoCiclo}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear primer ciclo</span>
                  </Button>
                )}
              </div>
            ) : ciclosFiltrados.length === 0 ? (
              <div className="s-panel rounded-2xl p-4 text-center text-xs text-ink-muted">
                No hay ciclos que coincidan con el filtro.
              </div>
            ) : (
              <div className="space-y-2.5">
                {ciclosFiltrados.map((c) => {
                  const activo = c.id === cicloSeleccionadoId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setCicloSeleccionadoId(c.id);
                        setReunionesExpandidas({});
                        setCicloTab('sabados');
                      }}
                      className={`s-card s-card-hover w-full text-left rounded-2xl p-4 space-y-2 ${
                        activo ? 'border-brand ring-1 ring-brand/25 bg-brand-soft/40' : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-extrabold text-sm text-ink line-clamp-2 leading-snug">
                          {c.titulo}
                        </span>
                        <Badge size="sm" variant={varianteEstadoCiclo(c.estado)}>
                          {ESTADO_CICLO_LABEL[c.estado]}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-ink-muted">
                        {formatearFecha(c.fechaInicio)} – {formatearFecha(c.fechaFin)}
                      </p>
                      {c.marcoSimbolico && (
                        <p className="text-xs font-semibold text-brand-ink dark:text-brand flex items-center gap-1 truncate">
                          <Sparkles className="w-3.5 h-3.5 shrink-0" />
                          <span>{c.marcoSimbolico}</span>
                        </p>
                      )}
                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <span className="px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-[11px] font-bold text-ink-2">
                          {c.totalReuniones} sáb.
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-[11px] font-bold text-ink-2">
                          {c.totalBloques} bloques
                        </span>
                        {c.publicadasCalendario > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-200 dark:border-emerald-700 text-[11px] font-bold">
                            {c.publicadasCalendario} en cal.
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Columna derecha: detalle del ciclo */}
          <div className="lg:col-span-8 space-y-4 min-w-0">
            {detalleQ.isLoading ? (
              <Skeleton className="h-80 w-full rounded-2xl" />
            ) : !cicloDetalle ? (
              <EmptyState
                icon={<Compass className="w-8 h-8" />}
                title="Elegí o creá un ciclo"
                description="Definí el objetivo, marco simbólico y duración para planificar cada sábado."
              />
            ) : (
              <>
                {/* Cabecera del ciclo */}
                <div className="s-card rounded-2xl p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg sm:text-xl font-extrabold text-ink tracking-tight">
                          {cicloDetalle.titulo}
                        </h2>
                        <Badge variant={varianteEstadoCiclo(cicloDetalle.estado)}>
                          {ESTADO_CICLO_LABEL[cicloDetalle.estado]}
                        </Badge>
                      </div>
                      <p className="text-xs font-medium text-ink-muted">
                        {formatearFecha(cicloDetalle.fechaInicio)} al{' '}
                        {formatearFecha(cicloDetalle.fechaFin)} · {cicloDetalle.reuniones.length}{' '}
                        reunión{cicloDetalle.reuniones.length === 1 ? '' : 'es'}
                      </p>
                    </div>

                    {puedeEditar && (
                      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                        <div className="w-32">
                          <Select
                            aria-label="Estado del ciclo"
                            className="min-h-[36px] py-1.5 text-xs font-bold"
                            value={cicloDetalle.estado}
                            onChange={(e) =>
                              cambiarEstadoCicloMut.mutate({
                                id: cicloDetalle.id,
                                estado: e.target.value as EstadoCicloPrograma,
                              })
                            }
                          >
                            <option value="BORRADOR">Borrador</option>
                            <option value="ACTIVO">Activo</option>
                            <option value="FINALIZADO">Finalizado</option>
                          </Select>
                        </div>
                        <Button
                          size="sm"
                          variant="tonal"
                          onClick={() => publicarCicloMut.mutate(cicloDetalle.id)}
                          disabled={publicarCicloMut.isPending || cicloDetalle.reuniones.length === 0}
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          <span>Publicar ciclo</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Duplicar ciclo"
                          title="Duplicar ciclo"
                          onClick={() => abrirDuplicarCiclo(cicloDetalle)}
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Editar ciclo"
                          onClick={() => abrirEditarCiclo(cicloDetalle)}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-ghost"
                          aria-label="Eliminar ciclo"
                          onClick={() => {
                            pedirConfirmacion(
                              {
                                titulo: 'Eliminar ciclo de programa',
                                mensaje: `Se eliminará "${cicloDetalle.titulo}" junto con todas sus reuniones y actividades planificadas.`,
                                textoConfirmar: 'Eliminar ciclo',
                                peligroso: true,
                                tipoImpacto: 'danger',
                              },
                              () => eliminarCicloMut.mutate(cicloDetalle.id),
                            );
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className={`grid grid-cols-1 ${cicloDetalle.marcoSimbolico ? 'md:grid-cols-2' : ''} gap-3`}>
                    <div className="s-panel rounded-xl p-3.5">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted mb-1">
                        Objetivo del ciclo
                      </p>
                      <p className="text-sm text-ink whitespace-pre-line leading-relaxed">
                        {cicloDetalle.objetivo}
                      </p>
                    </div>
                    {cicloDetalle.marcoSimbolico && (
                      <div className="rounded-xl bg-brand-soft border border-brand/25 p-3.5">
                        <p className="text-[11px] font-extrabold uppercase tracking-wider text-brand-soft-ink mb-1 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Marco simbólico</span>
                        </p>
                        <p className="text-sm font-medium text-ink">{cicloDetalle.marcoSimbolico}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Pestañas internas del ciclo */}
                <SegmentedTabs<CicloTab>
                  variant="underline"
                  activeId={cicloTab}
                  onChange={setCicloTab}
                  ariaLabel="Vistas del ciclo"
                  items={[
                    {
                      id: 'sabados',
                      label: 'Sábados y cronograma',
                      icon: <Calendar className="w-4 h-4" />,
                    },
                    {
                      id: 'materiales',
                      label: 'Materiales e inventario',
                      icon: <Package className="w-4 h-4" />,
                    },
                    {
                      id: 'encargados',
                      label: 'Encargados del ciclo',
                      icon: <Users className="w-4 h-4" />,
                    },
                  ]}
                />

                {cicloTab === 'materiales' ? (
                  <TabMaterialesCiclo
                    reuniones={cicloDetalle.reuniones}
                    puedeEditar={puedeEditar}
                    onMandarInventario={abrirMandarInventario}
                  />
                ) : cicloTab === 'encargados' ? (
                  <TabEncargadosCiclo reuniones={cicloDetalle.reuniones} />
                ) : (
                  <div className="space-y-3 s-anim-tab">
                    {/* Barra herramientas de sábados */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="relative flex-1 max-w-sm">
                        <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={busquedaActividad}
                          onChange={(e) => setBusquedaActividad(e.target.value)}
                          placeholder="Filtrar sábado, actividad o educador..."
                          className="w-full min-h-[38px] pl-9 pr-8 py-1.5 rounded-xl border border-rule bg-surface text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
                        />
                        {busquedaActividad && (
                          <button
                            type="button"
                            onClick={() => setBusquedaActividad('')}
                            aria-label="Limpiar filtro"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {cicloDetalle.reuniones.length > 1 && (
                          <>
                            <Button size="sm" variant="ghost" onClick={expandirTodasReuniones}>
                              Expandir
                            </Button>
                            <Button size="sm" variant="ghost" onClick={contraerTodasReuniones}>
                              Contraer
                            </Button>
                          </>
                        )}
                        {puedeEditar && (
                          <Button size="sm" variant="secondary" onClick={abrirNuevaReunion}>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Agregar fecha</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {reunionesFiltradas.length === 0 ? (
                      <EmptyState
                        icon={<Calendar className="w-7 h-7" />}
                        title={
                          busquedaActividad
                            ? 'Sin coincidencias'
                            : 'Sin reuniones todavía'
                        }
                        description={
                          busquedaActividad
                            ? 'Probá con otra palabra clave o limpiá el filtro.'
                            : 'Agregá los sábados o fechas especiales que forman parte de este ciclo.'
                        }
                      />
                    ) : (
                      <div className="space-y-3">
                        {reunionesFiltradas.map((reunion) => {
                          const expandida =
                            Boolean(reunionesExpandidas[reunion.id]) || Boolean(busquedaActividad);
                          const cronograma = calcularCronogramaBloques(
                            reunion.horaInicio,
                            reunion.bloques,
                          );
                          const duracionVentana = Math.max(
                            0,
                            horaAMinutos(reunion.horaFin) - horaAMinutos(reunion.horaInicio),
                          );
                          const excedeHorario =
                            reunion.bloques.length > 0 && cronograma.totalMinutos > duracionVentana;
                          const estadoReunion = reunion.estado ?? 'PLANIFICADA';

                          return (
                            <div
                              key={reunion.id}
                              className="s-card rounded-2xl overflow-hidden"
                            >
                              {/* Cabecera reunión */}
                              <button
                                type="button"
                                onClick={() =>
                                  setReunionesExpandidas((p) => ({
                                    ...p,
                                    [reunion.id]: !p[reunion.id],
                                  }))
                                }
                                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left bg-surface hover:bg-paper-2/70 transition-colors cursor-pointer"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="w-8 h-8 rounded-xl bg-paper-2 border border-rule flex items-center justify-center shrink-0 text-ink-muted">
                                    {expandida ? (
                                      <ChevronDown className="w-4 h-4" />
                                    ) : (
                                      <ChevronRight className="w-4 h-4" />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-extrabold text-sm text-ink">
                                        {formatearFecha(reunion.fecha)} · {reunion.titulo}
                                      </span>
                                      <Badge size="sm" variant={varianteEstadoReunion(estadoReunion)}>
                                        {ESTADO_REUNION_LABEL[estadoReunion]}
                                      </Badge>
                                      {reunion.actividadCalendarioId && (
                                        <Badge
                                          size="sm"
                                          variant="success"
                                          icon={<CheckCircle2 className="w-3 h-3" />}
                                        >
                                          En Calendario
                                        </Badge>
                                      )}
                                      {excedeHorario && (
                                        <Badge size="sm" variant="warning">
                                          +{cronograma.totalMinutos - duracionVentana} min
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-3 text-xs font-medium text-ink-muted mt-0.5 flex-wrap">
                                      <span className="flex items-center gap-1 tabular-nums">
                                        <Clock className="w-3.5 h-3.5" />
                                        {reunion.horaInicio}–{reunion.horaFin} hs
                                      </span>
                                      {reunion.lugar && (
                                        <span className="flex items-center gap-1">
                                          <MapPin className="w-3.5 h-3.5" />
                                          {reunion.lugar}
                                        </span>
                                      )}
                                      <span>
                                        {reunion.bloques.length} actividad
                                        {reunion.bloques.length === 1 ? '' : 'es'}
                                        {cronograma.totalMinutos > 0
                                          ? ` (${formatearDuracion(cronograma.totalMinutos)})`
                                          : ''}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </button>

                              {/* Contenido expandido */}
                              {expandida && (
                                <div className="border-t border-rule bg-paper-2/50 p-4 space-y-4">
                                  {(reunion.objetivoReunion || reunion.materialesTraerFamilias) && (
                                    <div className="s-card rounded-xl p-3 space-y-1.5 text-xs text-ink-2">
                                      {reunion.objetivoReunion && (
                                        <p>
                                          <strong className="text-ink">Objetivo:</strong>{' '}
                                          {reunion.objetivoReunion}
                                        </p>
                                      )}
                                      {reunion.materialesTraerFamilias && (
                                        <p>
                                          <strong className="text-ink">Traen los chicos:</strong>{' '}
                                          {reunion.materialesTraerFamilias}
                                        </p>
                                      )}
                                    </div>
                                  )}

                                  {/* Barra de acciones integradas */}
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Link
                                      to={`/asistencia?unidadId=${cicloDetalle.unidadId}&fecha=${reunion.fecha}`}
                                      className="s-btn-sec inline-flex items-center justify-center min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 rounded-[10px] text-[12.5px] font-semibold gap-1.5 text-ink"
                                    >
                                      <ClipboardCheck className="w-3.5 h-3.5 text-brand" />
                                      <span>Tomar asistencia</span>
                                    </Link>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => void handleCopiarWhatsapp(reunion)}
                                    >
                                      <MessageCircle className="w-3.5 h-3.5" />
                                      <span>WhatsApp</span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() =>
                                        imprimirHojaReunion({
                                          unidadNombre: cicloDetalle.unidad.nombre,
                                          cicloTitulo: cicloDetalle.titulo,
                                          reunion,
                                        })
                                      }
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      <span>Imprimir</span>
                                    </Button>
                                    {puedeEditar && (
                                      <>
                                        <Button
                                          size="sm"
                                          variant="tonal"
                                          onClick={() => publicarReunionMut.mutate(reunion.id)}
                                          disabled={publicarReunionMut.isPending}
                                        >
                                          <CalendarPlus className="w-3.5 h-3.5" />
                                          <span>
                                            {reunion.actividadCalendarioId
                                              ? 'Actualizar Calendario'
                                              : 'Publicar en Calendario'}
                                          </span>
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          onClick={() => abrirAvisarFamilias(reunion)}
                                        >
                                          <Bell className="w-3.5 h-3.5" />
                                          <span>Avisar a familias</span>
                                        </Button>
                                        {cicloDetalle.reuniones.some(
                                          (o) => o.id !== reunion.id && o.bloques.length > 0,
                                        ) && (
                                          <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() => {
                                              setCopiarDestinoId(reunion.id);
                                              setCopiarOrigenId('');
                                            }}
                                          >
                                            <Copy className="w-3.5 h-3.5" />
                                            <span>Copiar de otro sábado</span>
                                          </Button>
                                        )}
                                        <div className="flex items-center gap-1 ml-auto">
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Editar reunión"
                                            onClick={() => abrirEditarReunion(reunion)}
                                          >
                                            <Pencil className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="danger-ghost"
                                            aria-label="Eliminar reunión"
                                            onClick={() => {
                                              pedirConfirmacion(
                                                {
                                                  titulo: 'Eliminar reunión',
                                                  mensaje: `Se eliminará "${reunion.titulo}" (${formatearFecha(reunion.fecha)}) y sus actividades.`,
                                                  textoConfirmar: 'Eliminar',
                                                  peligroso: true,
                                                  tipoImpacto: 'danger',
                                                },
                                                () => eliminarReunionMut.mutate(reunion.id),
                                              );
                                            }}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  {/* Cronograma de bloques */}
                                  <div className="space-y-2.5">
                                    {reunion.bloques.length === 0 && puedeEditar && (
                                      <div className="s-card rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                          <p className="text-sm font-bold text-ink">
                                            Este sábado todavía no tiene actividades
                                          </p>
                                          <p className="text-xs text-ink-muted">
                                            Empezá desde cero o cargá una estructura base (apertura, juego, central, merienda, taller y cierre).
                                          </p>
                                        </div>
                                        <Button
                                          size="sm"
                                          variant="tonal"
                                          disabled={plantillaBaseMut.isPending}
                                          onClick={() => plantillaBaseMut.mutate(reunion.id)}
                                          className="shrink-0"
                                        >
                                          <ListChecks className="w-3.5 h-3.5" />
                                          <span>Cargar estructura base</span>
                                        </Button>
                                      </div>
                                    )}

                                    {reunion.bloques.map((b, idx) => {
                                      const horario = cronograma.porBloque.get(b.id);
                                      const alertaStock =
                                        b.elementoInventario &&
                                        b.elementoInventario.estado !== 'DISPONIBLE';

                                      return (
                                        <div
                                          key={b.id}
                                          className="s-card rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-start gap-3"
                                        >
                                          {/* Horario auto-calculado */}
                                          <div className="sm:w-28 shrink-0 rounded-xl bg-paper-2 border border-rule px-2.5 py-2 text-center">
                                            <div className="text-xs font-extrabold text-ink tabular-nums">
                                              {horario
                                                ? `${horario.horaInicio}–${horario.horaFin}`
                                                : ''}
                                            </div>
                                            <div className="text-[11px] font-semibold text-ink-muted">
                                              {b.duracionMinutos} min
                                            </div>
                                          </div>

                                          {/* Contenido */}
                                          <div className="flex-1 min-w-0 space-y-1.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              {b.tipoPersonalizado ? (
                                                <span
                                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold ${COLOR_TIPO_BADGE_CLASS[b.tipoPersonalizado.color]}`}
                                                >
                                                  <Tag className="w-3 h-3" />
                                                  <span>{b.tipoPersonalizado.nombre}</span>
                                                </span>
                                              ) : (
                                                <Badge size="sm" variant={varianteTipoBloque(b.tipo)}>
                                                  {TIPO_BLOQUE_LABEL[b.tipo]}
                                                </Badge>
                                              )}
                                              <span className="font-bold text-sm text-ink">
                                                {b.titulo}
                                              </span>
                                            </div>
                                            {b.descripcion && (
                                              <p className="text-xs text-ink-2 whitespace-pre-line leading-relaxed">
                                                {b.descripcion}
                                              </p>
                                            )}

                                            {/* Múltiples educadores organizadores */}
                                            {(b.responsables.length > 0 || b.encargadosTexto) && (
                                              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                                <Users className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                                                {b.responsables.map((r) => (
                                                  <span
                                                    key={r.id}
                                                    className="px-2 py-0.5 rounded-full bg-paper-2 border border-rule text-[11px] font-semibold text-ink"
                                                  >
                                                    {r.nombre} {r.apellido}
                                                  </span>
                                                ))}
                                                {b.encargadosTexto && (
                                                  <span className="text-xs font-medium text-ink-muted">
                                                    {b.encargadosTexto}
                                                  </span>
                                                )}
                                              </div>
                                            )}

                                            {b.materialesTexto && (
                                              <p className="flex items-center gap-1 text-xs font-medium text-ink-muted">
                                                <Package className="w-3.5 h-3.5 shrink-0" />
                                                <span>{b.materialesTexto}</span>
                                              </p>
                                            )}

                                            {/* Chips de integración */}
                                            {(b.elementoInventario ||
                                              b.recursoBiblioteca ||
                                              b.hitoProgresion) && (
                                              <div className="flex items-center gap-1.5 flex-wrap pt-1">
                                                {b.elementoInventario && (
                                                  <Link
                                                    to="/inventario"
                                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                                                      alertaStock
                                                        ? 's-badge-warn'
                                                        : 'border border-rule bg-paper-2 text-ink-2 hover:text-ink'
                                                    }`}
                                                  >
                                                    {alertaStock ? (
                                                      <AlertTriangle className="w-3 h-3" />
                                                    ) : (
                                                      <Package className="w-3 h-3" />
                                                    )}
                                                    <span>
                                                      {b.elementoInventario.nombre} (
                                                      {ESTADO_ELEMENTO_LABEL[b.elementoInventario.estado]})
                                                    </span>
                                                  </Link>
                                                )}
                                                {b.recursoBiblioteca &&
                                                  (b.recursoBiblioteca.urlExterna ? (
                                                    <a
                                                      href={b.recursoBiblioteca.urlExterna}
                                                      target="_blank"
                                                      rel="noopener noreferrer"
                                                      className="inline-flex items-center gap-1 rounded-full border border-rule bg-paper-2 px-2.5 py-0.5 text-[11px] font-bold text-ink-2 hover:text-brand transition-colors"
                                                    >
                                                      <BookOpen className="w-3 h-3" />
                                                      <span>{b.recursoBiblioteca.titulo}</span>
                                                      <ExternalLink className="w-2.5 h-2.5" />
                                                    </a>
                                                  ) : (
                                                    <Link
                                                      to="/biblioteca"
                                                      className="inline-flex items-center gap-1 rounded-full border border-rule bg-paper-2 px-2.5 py-0.5 text-[11px] font-bold text-ink-2 hover:text-brand transition-colors"
                                                    >
                                                      <BookOpen className="w-3 h-3" />
                                                      <span>{b.recursoBiblioteca.titulo}</span>
                                                    </Link>
                                                  ))}
                                                {b.hitoProgresion && (
                                                  <Link
                                                    to="/progresion"
                                                    className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-soft-ink"
                                                  >
                                                    <Award className="w-3 h-3" />
                                                    <span>
                                                      {b.hitoProgresion.etapa.nombre}:{' '}
                                                      {b.hitoProgresion.titulo}
                                                    </span>
                                                  </Link>
                                                )}
                                              </div>
                                            )}
                                          </div>

                                          {/* Acciones bloque */}
                                          {puedeEditar && (
                                            <div className="flex items-center gap-0.5 flex-wrap shrink-0">
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label="Mandar a lista de compras o arreglos"
                                                title="Mandar material a lista de compras/arreglos"
                                                onClick={() => abrirMandarInventario(b)}
                                                className="px-2"
                                              >
                                                <ShoppingCart className="w-3.5 h-3.5" />
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label="Duplicar actividad"
                                                title="Duplicar actividad"
                                                onClick={() => duplicarBloqueMut.mutate(b.id)}
                                                className="px-2"
                                              >
                                                <Copy className="w-3.5 h-3.5" />
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label="Subir"
                                                disabled={idx === 0}
                                                onClick={() => moverBloque(reunion, idx, -1)}
                                                className="px-1.5"
                                              >
                                                <ArrowUp className="w-3.5 h-3.5" />
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label="Bajar"
                                                disabled={idx === reunion.bloques.length - 1}
                                                onClick={() => moverBloque(reunion, idx, 1)}
                                                className="px-1.5"
                                              >
                                                <ArrowDown className="w-3.5 h-3.5" />
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="ghost"
                                                aria-label="Editar actividad"
                                                onClick={() => abrirEditarBloque(b)}
                                                className="px-2"
                                              >
                                                <Pencil className="w-3.5 h-3.5" />
                                              </Button>
                                              <Button
                                                size="sm"
                                                variant="danger-ghost"
                                                aria-label="Eliminar actividad"
                                                className="px-2"
                                                onClick={() => {
                                                  pedirConfirmacion(
                                                    {
                                                      titulo: 'Eliminar actividad',
                                                      mensaje: `Se quitará "${b.titulo}" de esta reunión.`,
                                                      textoConfirmar: 'Eliminar',
                                                      peligroso: true,
                                                      tipoImpacto: 'danger',
                                                    },
                                                    () => eliminarBloqueMut.mutate(b.id),
                                                  );
                                                }}
                                              >
                                                <Trash2 className="w-3.5 h-3.5" />
                                              </Button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}

                                    {puedeEditar && (
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => abrirNuevoBloque(reunion.id)}
                                        className="w-full border-dashed"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Agregar actividad al cronograma</span>
                                      </Button>
                                    )}
                                  </div>

                                  {reunion.evaluacion && (
                                    <div className="s-card rounded-xl p-3.5">
                                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted mb-1">
                                        Evaluación post-reunión
                                      </p>
                                      <p className="text-xs text-ink whitespace-pre-line leading-relaxed">
                                        {reunion.evaluacion}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Drawer: Tipos de actividad personalizados */}
      <ProgramaTiposDrawer
        abierto={tiposDrawerAbierto}
        onCerrar={() => setTiposDrawerAbierto(false)}
        unidadId={unidadId}
        unidadNombre={unidadActual?.nombre ?? 'la sección'}
        tipos={tiposPersonalizados}
        onActualizado={invalidarRecursos}
      />

      {/* Drawer: Ciclo de programa */}
      <Drawer
        abierto={Boolean(formCiclo)}
        onCerrar={() => setFormCiclo(null)}
        titulo={formCiclo?.id ? 'Editar ciclo de programa' : 'Nuevo ciclo de programa'}
        footer={
          formCiclo && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormCiclo(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={
                  guardarCicloMut.isPending ||
                  !formCiclo.titulo.trim() ||
                  !formCiclo.objetivo.trim()
                }
                onClick={() => guardarCicloMut.mutate(formCiclo)}
              >
                {guardarCicloMut.isPending
                  ? 'Guardando...'
                  : formCiclo.id
                    ? 'Guardar'
                    : 'Crear ciclo'}
              </Button>
            </div>
          )
        }
      >
        {formCiclo && (
          <div className="space-y-4">
            <Input
              label="Título"
              required
              value={formCiclo.titulo}
              onChange={(e) => setFormCiclo({ ...formCiclo, titulo: e.target.value })}
              placeholder="Ej. Ciclo de Otoño · Exploradores del bosque"
            />
            <Textarea
              label="Objetivo"
              required
              rows={3}
              value={formCiclo.objetivo}
              onChange={(e) => setFormCiclo({ ...formCiclo, objetivo: e.target.value })}
              placeholder="Qué buscamos trabajar durante este ciclo..."
            />
            <Input
              label="Marco simbólico (opcional)"
              value={formCiclo.marcoSimbolico}
              onChange={(e) => setFormCiclo({ ...formCiclo, marcoSimbolico: e.target.value })}
              placeholder="Ej. La expedición perdida"
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Desde"
                required
                type="date"
                value={formCiclo.fechaInicio}
                onChange={(e) => setFormCiclo({ ...formCiclo, fechaInicio: e.target.value })}
              />
              <Input
                label="Hasta"
                required
                type="date"
                value={formCiclo.fechaFin}
                onChange={(e) => setFormCiclo({ ...formCiclo, fechaFin: e.target.value })}
              />
            </div>
            {!formCiclo.id && (
              <div className="s-panel rounded-xl p-3.5 space-y-3">
                <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-rule text-brand cursor-pointer"
                    checked={formCiclo.generarSabados}
                    onChange={(e) =>
                      setFormCiclo({ ...formCiclo, generarSabados: e.target.checked })
                    }
                  />
                  <span>Generar automáticamente los sábados ({sabadosPreview.length})</span>
                </label>
                {formCiclo.generarSabados && (
                  <div className="grid grid-cols-2 gap-3">
                    <Input
                      label="Hora inicio"
                      type="time"
                      value={formCiclo.horaInicioDefecto}
                      onChange={(e) =>
                        setFormCiclo({ ...formCiclo, horaInicioDefecto: e.target.value })
                      }
                    />
                    <Input
                      label="Hora fin"
                      type="time"
                      value={formCiclo.horaFinDefecto}
                      onChange={(e) =>
                        setFormCiclo({ ...formCiclo, horaFinDefecto: e.target.value })
                      }
                    />
                    <div className="col-span-2">
                      <Input
                        label="Lugar habitual"
                        value={formCiclo.lugarDefecto}
                        onChange={(e) =>
                          setFormCiclo({ ...formCiclo, lugarDefecto: e.target.value })
                        }
                        placeholder="Ej. Sede del grupo"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Drawer: Duplicar ciclo */}
      <Drawer
        abierto={Boolean(formDuplicarCiclo)}
        onCerrar={() => setFormDuplicarCiclo(null)}
        titulo="Duplicar ciclo de programa"
        subtitulo="Conserva objetivo, marco simbólico y opcionalmente las actividades de cada sábado"
        footer={
          formDuplicarCiclo && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormDuplicarCiclo(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={duplicarCicloMut.isPending || !formDuplicarCiclo.titulo.trim()}
                onClick={() => duplicarCicloMut.mutate(formDuplicarCiclo)}
              >
                {duplicarCicloMut.isPending ? 'Duplicando...' : 'Duplicar ciclo'}
              </Button>
            </div>
          )
        }
      >
        {formDuplicarCiclo && (
          <div className="space-y-4">
            <Input
              label="Título del nuevo ciclo"
              required
              value={formDuplicarCiclo.titulo}
              onChange={(e) =>
                setFormDuplicarCiclo({ ...formDuplicarCiclo, titulo: e.target.value })
              }
            />
            <Input
              label="Año del ciclo"
              type="number"
              min={2020}
              max={2100}
              value={formDuplicarCiclo.cicloAnio}
              onChange={(e) =>
                setFormDuplicarCiclo({ ...formDuplicarCiclo, cicloAnio: e.target.value })
              }
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Desde"
                required
                type="date"
                value={formDuplicarCiclo.fechaInicio}
                onChange={(e) =>
                  setFormDuplicarCiclo({ ...formDuplicarCiclo, fechaInicio: e.target.value })
                }
              />
              <Input
                label="Hasta"
                required
                type="date"
                value={formDuplicarCiclo.fechaFin}
                onChange={(e) =>
                  setFormDuplicarCiclo({ ...formDuplicarCiclo, fechaFin: e.target.value })
                }
              />
            </div>
            <label className="s-panel rounded-xl p-3.5 flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                className="w-4 h-4 rounded border-rule text-brand cursor-pointer"
                checked={formDuplicarCiclo.copiarBloques}
                onChange={(e) =>
                  setFormDuplicarCiclo({ ...formDuplicarCiclo, copiarBloques: e.target.checked })
                }
              />
              <span>Copiar también las actividades y organizadores de cada sábado</span>
            </label>
          </div>
        )}
      </Drawer>

      {/* Drawer: Copiar bloques desde otra reunión */}
      <Drawer
        abierto={copiarDestinoId !== null}
        onCerrar={() => setCopiarDestinoId(null)}
        titulo="Copiar actividades de otro sábado"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCopiarDestinoId(null)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              disabled={!copiarOrigenId || copiarBloquesMut.isPending}
              onClick={() => {
                if (copiarDestinoId && copiarOrigenId) {
                  copiarBloquesMut.mutate({
                    destinoId: copiarDestinoId,
                    origenId: Number(copiarOrigenId),
                  });
                }
              }}
            >
              {copiarBloquesMut.isPending ? 'Copiando...' : 'Copiar actividades'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Select
            label="Reunión de origen"
            value={copiarOrigenId}
            onChange={(e) => setCopiarOrigenId(e.target.value)}
          >
            <option value="">Elegí un sábado con actividades...</option>
            {reunionesConBloquesParaCopiar.map((r) => (
              <option key={r.id} value={r.id}>
                {formatearFecha(r.fecha)} · {r.titulo} ({r.bloques.length} act.)
              </option>
            ))}
          </Select>
          <p className="text-xs text-ink-muted">
            Se copiarán todas las actividades, sus tipos, duraciones, organizadores, materiales y vínculos al final de este sábado.
          </p>
        </div>
      </Drawer>

      {/* Drawer: Reunión */}
      <Drawer
        abierto={Boolean(formReunion)}
        onCerrar={() => setFormReunion(null)}
        titulo={formReunion?.id ? 'Editar reunión' : 'Agregar fecha / reunión'}
        footer={
          formReunion && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormReunion(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={
                  guardarReunionMut.isPending || !formReunion.titulo.trim() || !formReunion.fecha
                }
                onClick={() => guardarReunionMut.mutate(formReunion)}
              >
                {guardarReunionMut.isPending ? 'Guardando...' : 'Guardar'}
              </Button>
            </div>
          )
        }
      >
        {formReunion && (
          <div className="space-y-4">
            <Input
              label="Título"
              required
              value={formReunion.titulo}
              onChange={(e) => setFormReunion({ ...formReunion, titulo: e.target.value })}
              placeholder="Ej. Reunión de patrullas y fogón"
            />
            <Select
              label="Estado de la reunión"
              value={formReunion.estado}
              onChange={(e) =>
                setFormReunion({ ...formReunion, estado: e.target.value as EstadoPlanReunion })
              }
            >
              {(Object.keys(ESTADO_REUNION_LABEL) as EstadoPlanReunion[]).map((est) => (
                <option key={est} value={est}>
                  {ESTADO_REUNION_LABEL[est]}
                </option>
              ))}
            </Select>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Fecha"
                required
                type="date"
                value={formReunion.fecha}
                onChange={(e) => setFormReunion({ ...formReunion, fecha: e.target.value })}
              />
              <Input
                label="Inicio"
                type="time"
                value={formReunion.horaInicio}
                onChange={(e) => setFormReunion({ ...formReunion, horaInicio: e.target.value })}
              />
              <Input
                label="Fin"
                type="time"
                value={formReunion.horaFin}
                onChange={(e) => setFormReunion({ ...formReunion, horaFin: e.target.value })}
              />
            </div>
            <Input
              label="Lugar"
              value={formReunion.lugar}
              onChange={(e) => setFormReunion({ ...formReunion, lugar: e.target.value })}
              placeholder="Ej. Patio del grupo / Parque"
            />
            <Textarea
              label="Objetivo de la reunión"
              rows={2}
              value={formReunion.objetivoReunion}
              onChange={(e) =>
                setFormReunion({ ...formReunion, objetivoReunion: e.target.value })
              }
            />
            <Textarea
              label="Qué deben traer los chicos / familias"
              helperText="Se usa automáticamente al publicar en Calendario o enviar avisos."
              rows={2}
              value={formReunion.materialesTraerFamilias}
              onChange={(e) =>
                setFormReunion({ ...formReunion, materialesTraerFamilias: e.target.value })
              }
              placeholder="Ej. Botella de agua, gorra, pañuelo, mate"
            />
            <Textarea
              label="Evaluación post-reunión"
              rows={3}
              value={formReunion.evaluacion}
              onChange={(e) => setFormReunion({ ...formReunion, evaluacion: e.target.value })}
              placeholder="¿Qué salió bien? ¿Qué ajustar para el próximo sábado?"
            />
          </div>
        )}
      </Drawer>

      {/* Drawer: Bloque / Actividad (tipos personalizados + múltiples organizadores + presets) */}
      <Drawer
        abierto={Boolean(formBloque)}
        onCerrar={() => setFormBloque(null)}
        titulo={formBloque?.id ? 'Editar actividad' : 'Nueva actividad'}
        footer={
          formBloque && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormBloque(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={guardarBloqueMut.isPending || !formBloque.titulo.trim()}
                onClick={() => guardarBloqueMut.mutate(formBloque)}
              >
                {guardarBloqueMut.isPending ? 'Guardando...' : 'Guardar'}
              </Button>
            </div>
          )
        }
      >
        {formBloque && (
          <div className="space-y-4">
            {/* Tipo base o personalizado + creación inline */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">Tipo de actividad</span>
                <button
                  type="button"
                  onClick={() => setNuevoTipoInlineAbierto((v) => !v)}
                  className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{nuevoTipoInlineAbierto ? 'Cerrar' : 'Nuevo tipo propio'}</span>
                </button>
              </div>

              <Select
                aria-label="Tipo de actividad"
                value={
                  formBloque.tipoPersonalizadoId
                    ? `CUSTOM:${formBloque.tipoPersonalizadoId}`
                    : `BASE:${formBloque.tipo}`
                }
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith('CUSTOM:')) {
                    setFormBloque({
                      ...formBloque,
                      tipo: 'OTRO',
                      tipoPersonalizadoId: v.slice(7),
                    });
                  } else {
                    setFormBloque({
                      ...formBloque,
                      tipo: v.slice(5) as TipoBloquePrograma,
                      tipoPersonalizadoId: '',
                    });
                  }
                }}
              >
                <optgroup label="Tipos de la app">
                  {TIPO_BLOQUE_OPTIONS.map((t) => (
                    <option key={t} value={`BASE:${t}`}>
                      {TIPO_BLOQUE_LABEL[t]}
                    </option>
                  ))}
                </optgroup>
                {tiposPersonalizados.length > 0 && (
                  <optgroup label={`Personalizados de ${unidadActual?.nombre ?? 'la sección'}`}>
                    {tiposPersonalizados.map((tp) => (
                      <option key={tp.id} value={`CUSTOM:${tp.id}`}>
                        {tp.nombre}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>

              {nuevoTipoInlineAbierto && (
                <div className="s-panel rounded-xl p-3 space-y-2.5">
                  <Input
                    value={nuevoTipoInlineNombre}
                    onChange={(e) => setNuevoTipoInlineNombre(e.target.value)}
                    placeholder="Ej: Fogón, Velada, Campismo..."
                    maxLength={60}
                    aria-label="Nombre del nuevo tipo"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {COLOR_TIPO_ACTIVIDAD_OPTIONS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setNuevoTipoInlineColor(col)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${COLOR_TIPO_BADGE_CLASS[col]} ${
                          nuevoTipoInlineColor === col ? 'ring-2 ring-brand' : 'opacity-70'
                        }`}
                      >
                        {COLOR_TIPO_ACTIVIDAD_LABEL[col]}
                      </button>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    variant="tonal"
                    disabled={nuevoTipoInlineNombre.trim().length < 2 || crearTipoInlineMut.isPending}
                    onClick={() => crearTipoInlineMut.mutate()}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{crearTipoInlineMut.isPending ? 'Creando…' : 'Crear y usar'}</span>
                  </Button>
                </div>
              )}
            </div>

            {/* Duración + presets */}
            <div className="space-y-2">
              <Input
                label="Duración (min)"
                type="number"
                min={1}
                max={600}
                value={formBloque.duracionMinutos}
                onChange={(e) =>
                  setFormBloque({ ...formBloque, duracionMinutos: e.target.value })
                }
              />
              <div className="flex flex-wrap gap-1.5">
                {DURACION_PRESETS.map((m) => {
                  const activo = Number(formBloque.duracionMinutos) === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setFormBloque({ ...formBloque, duracionMinutos: String(m) })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                        activo
                          ? 'bg-brand text-brand-contrast border-brand'
                          : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                      }`}
                    >
                      {m} min
                    </button>
                  );
                })}
              </div>
            </div>

            <Input
              label="Actividad"
              required
              value={formBloque.titulo}
              onChange={(e) => setFormBloque({ ...formBloque, titulo: e.target.value })}
              placeholder="Ej. Juego de acecho"
            />
            <Textarea
              label="Descripción / desarrollo"
              rows={3}
              value={formBloque.descripcion}
              onChange={(e) => setFormBloque({ ...formBloque, descripcion: e.target.value })}
            />

            {/* Múltiples educadores organizadores */}
            <div className="s-panel rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>
                    Educadores organizadores ({formBloque.responsablesIds.length})
                  </span>
                </span>
                {educadoresSeccion.length > 0 && (
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() =>
                        setFormBloque({
                          ...formBloque,
                          responsablesIds: educadoresSeccion.map((e) => e.id),
                        })
                      }
                      className="text-brand hover:underline cursor-pointer"
                    >
                      Todos
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormBloque({ ...formBloque, responsablesIds: [] })}
                      className="text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                )}
              </div>

              {educadoresSeccion.length === 0 ? (
                <p className="text-xs text-ink-muted">No hay educadores activos en esta sección.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {educadoresSeccion.map((ed) => {
                    const sel = formBloque.responsablesIds.includes(ed.id);
                    return (
                      <button
                        key={ed.id}
                        type="button"
                        aria-pressed={sel}
                        onClick={() => toggleResponsable(ed.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer transition ${
                          sel
                            ? 'bg-brand text-brand-contrast border-brand'
                            : 'bg-surface text-ink-2 border-rule hover:border-brand/40'
                        }`}
                      >
                        {sel && <Check className="w-3 h-3" />}
                        <span>
                          {ed.nombre} {ed.apellido}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <Input
                label="Otros encargados (opcional)"
                value={formBloque.encargadosTexto}
                onChange={(e) =>
                  setFormBloque({ ...formBloque, encargadosTexto: e.target.value })
                }
                placeholder="Ej. Patrulla Águila, invitados, padres"
              />
            </div>

            <Input
              label="Materiales necesarios (texto libre)"
              value={formBloque.materialesTexto}
              onChange={(e) => setFormBloque({ ...formBloque, materialesTexto: e.target.value })}
              placeholder="Ej. 2 pelotas, conos, pañuelos"
            />

            <div className="s-panel rounded-xl p-3.5 space-y-3">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
                Vínculos con la app (opcional)
              </p>
              <Select
                label="Material de Inventario"
                value={formBloque.elementoInventarioId}
                onChange={(e) =>
                  setFormBloque({ ...formBloque, elementoInventarioId: e.target.value })
                }
              >
                <option value="">Ninguno</option>
                {(recursosQ.data?.elementosInventario ?? []).map((el) => (
                  <option key={el.id} value={el.id}>
                    [{el.unidadId === null ? 'Grupo' : 'Sección'}] {el.nombre} (
                    {ESTADO_ELEMENTO_LABEL[el.estado]})
                  </option>
                ))}
              </Select>
              <Select
                label="Recurso de Biblioteca"
                value={formBloque.recursoBibliotecaId}
                onChange={(e) =>
                  setFormBloque({ ...formBloque, recursoBibliotecaId: e.target.value })
                }
              >
                <option value="">Ninguno</option>
                {(recursosQ.data?.recursosBiblioteca ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.titulo}
                  </option>
                ))}
              </Select>
              {(recursosQ.data?.hitosProgresion?.length ?? 0) > 0 && (
                <Select
                  label="Hito de Progresión"
                  value={formBloque.hitoProgresionId}
                  onChange={(e) =>
                    setFormBloque({ ...formBloque, hitoProgresionId: e.target.value })
                  }
                >
                  <option value="">Ninguno</option>
                  {(recursosQ.data?.hitosProgresion ?? []).map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.etapa.nombre} · {h.titulo}
                    </option>
                  ))}
                </Select>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Drawer: Mandar a Inventario */}
      <Drawer
        abierto={Boolean(formInventario)}
        onCerrar={() => setFormInventario(null)}
        titulo="Mandar a lista de compras / arreglos"
        footer={
          formInventario && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormInventario(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={mandarInventarioMut.isPending || !formInventario.titulo.trim()}
                onClick={() => mandarInventarioMut.mutate(formInventario)}
              >
                {mandarInventarioMut.isPending ? 'Agregando...' : 'Agregar a Inventario'}
              </Button>
            </div>
          )
        }
      >
        {formInventario && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Lista"
                value={formInventario.ambito}
                onChange={(e) =>
                  setFormInventario({
                    ...formInventario,
                    ambito: e.target.value as 'GRUPO' | 'SECCION',
                  })
                }
              >
                <option value="SECCION">De mi sección</option>
                <option value="GRUPO">Del grupo</option>
              </Select>
              <Select
                label="Acción"
                value={formInventario.tipo}
                onChange={(e) =>
                  setFormInventario({
                    ...formInventario,
                    tipo: e.target.value as TipoNecesidadInventario,
                  })
                }
              >
                {Object.entries(TIPO_NECESIDAD_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
            <Input
              label="Qué se necesita"
              required
              value={formInventario.titulo}
              onChange={(e) => setFormInventario({ ...formInventario, titulo: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Cantidad"
                type="number"
                min={1}
                value={formInventario.cantidad}
                onChange={(e) =>
                  setFormInventario({ ...formInventario, cantidad: e.target.value })
                }
              />
              <Select
                label="Prioridad"
                value={formInventario.prioridad}
                onChange={(e) =>
                  setFormInventario({
                    ...formInventario,
                    prioridad: e.target.value as PrioridadNecesidadInventario,
                  })
                }
              >
                {Object.entries(PRIORIDAD_NECESIDAD_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </div>
            <Textarea
              label="Notas (opcional)"
              rows={2}
              value={formInventario.notas}
              onChange={(e) => setFormInventario({ ...formInventario, notas: e.target.value })}
            />
          </div>
        )}
      </Drawer>

      {/* Drawer: Avisar a familias */}
      <Drawer
        abierto={Boolean(formAviso)}
        onCerrar={() => setFormAviso(null)}
        titulo="Avisar a familias sobre esta reunión"
        footer={
          formAviso && (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setFormAviso(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                disabled={
                  avisarFamiliasMut.isPending ||
                  !formAviso.titulo.trim() ||
                  !formAviso.mensaje.trim()
                }
                onClick={() => avisarFamiliasMut.mutate(formAviso)}
              >
                {avisarFamiliasMut.isPending ? 'Enviando...' : 'Enviar aviso'}
              </Button>
            </div>
          )
        }
      >
        {formAviso && (
          <div className="space-y-4">
            <Select
              label="Destinatarios"
              value={formAviso.destinatarioTipo}
              onChange={(e) =>
                setFormAviso({
                  ...formAviso,
                  destinatarioTipo: e.target.value as 'TODOS' | 'PROTAGONISTAS',
                })
              }
            >
              <option value="TODOS">Toda la sección (protagonistas y educadores)</option>
              <option value="PROTAGONISTAS">Solo protagonistas / familias</option>
            </Select>
            <Input
              label="Título"
              required
              value={formAviso.titulo}
              onChange={(e) => setFormAviso({ ...formAviso, titulo: e.target.value })}
            />
            <Textarea
              label="Mensaje"
              required
              rows={4}
              value={formAviso.mensaje}
              onChange={(e) => setFormAviso({ ...formAviso, mensaje: e.target.value })}
            />
            <div className="s-panel rounded-xl p-3.5 flex items-center gap-5 text-sm font-semibold text-ink">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-rule text-brand cursor-pointer"
                  checked={formAviso.enviarPush}
                  onChange={(e) => setFormAviso({ ...formAviso, enviarPush: e.target.checked })}
                />
                <span>Notificación push</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4 rounded border-rule text-brand cursor-pointer"
                  checked={formAviso.enviarEmail}
                  onChange={(e) => setFormAviso({ ...formAviso, enviarEmail: e.target.checked })}
                />
                <span>Correo electrónico</span>
              </label>
            </div>
          </div>
        )}
      </Drawer>

      {dialogoConfirmacion}
    </div>
  );
};
