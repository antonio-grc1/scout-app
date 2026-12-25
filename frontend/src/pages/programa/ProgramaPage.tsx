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
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Compass,
  Eye,
  MapPin,
  Package,
  Pencil,
  Plus,
  ShoppingCart,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useActiveUnitStore } from '../../core/capabilities';
import { useConfirmar } from '../../hooks/useConfirmar';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { formatearFecha, traducirErrorAmigable } from '../../lib/formatters';
import {
  calcularCronogramaBloques,
  formatearDuracion,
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
  ESTADO_CICLO_LABEL,
  TIPO_BLOQUE_LABEL,
  TIPO_BLOQUE_OPTIONS,
  actualizarBloquePrograma,
  actualizarCicloPrograma,
  actualizarReunionPrograma,
  avisarFamiliasReunion,
  crearBloquePrograma,
  crearCicloPrograma,
  crearReunionPrograma,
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
  type EstadoCicloPrograma,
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
  Select,
  Skeleton,
  Textarea,
} from '../../components/ui';

function varianteEstadoCiclo(estado: EstadoCicloPrograma): 'success' | 'warning' | 'neutral' {
  if (estado === 'ACTIVO') return 'success';
  if (estado === 'BORRADOR') return 'warning';
  return 'neutral';
}

function varianteTipoBloque(tipo: TipoBloquePrograma): 'brand' | 'success' | 'warning' | 'neutral' {
  if (tipo === 'JUEGO' || tipo === 'TALLER') return 'brand';
  if (tipo === 'TECNICA' || tipo === 'SERVICIO') return 'success';
  if (tipo === 'REFLEXION') return 'warning';
  return 'neutral';
}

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

interface FormReunionState {
  id?: number;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  titulo: string;
  objetivoReunion: string;
  lugar: string;
  materialesTraerFamilias: string;
  evaluacion: string;
}

interface FormBloqueState {
  id?: number;
  planReunionId: number;
  tipo: TipoBloquePrograma;
  titulo: string;
  descripcion: string;
  duracionMinutos: string;
  responsableId: string;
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
  { clave: 'reunion', header: 'Reunión', ancho: 26 },
  { clave: 'horarioBloque', header: 'Horario', ancho: 14 },
  { clave: 'tipo', header: 'Tipo', ancho: 18 },
  { clave: 'actividad', header: 'Actividad', ancho: 28 },
  { clave: 'duracion', header: 'Duración (min)', ancho: 14 },
  { clave: 'encargados', header: 'Encargados', ancho: 24 },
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
  const [reunionesExpandidas, setReunionesExpandidas] = useState<Record<number, boolean>>({});

  const [formCiclo, setFormCiclo] = useState<FormCicloState | null>(null);
  const [formReunion, setFormReunion] = useState<FormReunionState | null>(null);
  const [formBloque, setFormBloque] = useState<FormBloqueState | null>(null);
  const [formInventario, setFormInventario] = useState<FormInventarioState | null>(null);
  const [formAviso, setFormAviso] = useState<FormAvisoState | null>(null);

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

  useEffect(() => {
    if (!cicloDetalle?.reuniones.length) return;
    setReunionesExpandidas((prev) => {
      if (Object.keys(prev).length > 0) return prev;
      return { [cicloDetalle.reuniones[0].id]: true };
    });
  }, [cicloDetalle?.id, cicloDetalle?.reuniones]);

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['programa-ciclos'] });
    void queryClient.invalidateQueries({ queryKey: ['programa-ciclo'] });
  };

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
          n > 0 ? `Ciclo creado con ${n} sábado${n === 1 ? '' : 's'} listo${n === 1 ? '' : 's'} para planificar.` : 'Ciclo creado.',
          'exito',
        );
      } else {
        mostrarToast('Ciclo actualizado.', 'exito');
      }
      setFormCiclo(null);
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
        titulo: f.titulo,
        descripcion: f.descripcion.trim() || null,
        duracionMinutos: Number(f.duracionMinutos) || 30,
        responsableId: f.responsableId ? Number(f.responsableId) : null,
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

  const abrirNuevaReunion = () => {
    if (!cicloDetalle) return;
    setFormReunion({
      fecha: cicloDetalle.fechaInicio,
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: '',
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
      objetivoReunion: r.objetivoReunion ?? '',
      lugar: r.lugar ?? '',
      materialesTraerFamilias: r.materialesTraerFamilias ?? '',
      evaluacion: r.evaluacion ?? '',
    });
  };

  const abrirNuevoBloque = (reunionId: number) => {
    setFormBloque({
      planReunionId: reunionId,
      tipo: 'JUEGO',
      titulo: '',
      descripcion: '',
      duracionMinutos: '30',
      responsableId: '',
      encargadosTexto: '',
      materialesTexto: '',
      elementoInventarioId: '',
      recursoBibliotecaId: '',
      hitoProgresionId: '',
    });
  };

  const abrirEditarBloque = (b: BloqueProgramaItem) => {
    setFormBloque({
      id: b.id,
      planReunionId: b.planReunionId,
      tipo: b.tipo,
      titulo: b.titulo,
      descripcion: b.descripcion ?? '',
      duracionMinutos: String(b.duracionMinutos),
      responsableId: b.responsableId ? String(b.responsableId) : '',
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
    const partes = [`Hola familias! Recordamos la reunión "${r.titulo}" el ${formatearFecha(r.fecha)} de ${r.horaInicio} a ${r.horaFin} hs.`];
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

  const moverBloque = (reunion: PlanReunionItem, idx: number, dir: -1 | 1) => {
    const destino = idx + dir;
    if (destino < 0 || destino >= reunion.bloques.length) return;
    const copia = [...reunion.bloques];
    const [movido] = copia.splice(idx, 1);
    copia.splice(destino, 0, movido);
    reordenarMut.mutate({ reunionId: reunion.id, ordenIds: copia.map((b) => b.id) });
  };

  const filasExport = useMemo(() => {
    if (!cicloDetalle) return [];
    const out: Record<string, unknown>[] = [];
    for (const r of cicloDetalle.reuniones) {
      const cron = calcularCronogramaBloques(r.horaInicio, r.bloques);
      if (r.bloques.length === 0) {
        out.push({
          fecha: r.fecha,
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
            b.responsable ? `${b.responsable.nombre} ${b.responsable.apellido}` : '',
            b.encargadosTexto ?? '',
          ]
            .filter(Boolean)
            .join(' · ');
          out.push({
            fecha: r.fecha,
            reunion: r.titulo,
            horarioBloque: calc ? `${calc.horaInicio}-${calc.horaFin}` : '',
            tipo: TIPO_BLOQUE_LABEL[b.tipo],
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
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const unidades = unidadesQ.data ?? [];
  const ciclos = ciclosQ.data ?? [];

  return (
    <div className="space-y-5">
      {/* Barra superior: sección + acciones */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="w-full sm:w-72">
            <Select
              aria-label="Sección"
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
          <Badge variant="neutral">Ciclo {cicloAnio}</Badge>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {cicloDetalle && (
            <BotonExportar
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
            <Button onClick={abrirNuevoCiclo} className="gap-1.5">
              <Plus className="w-4 h-4" />
              Nuevo ciclo
            </Button>
          )}
        </div>
      </div>

      {/* Banner de solo lectura (Jefatura / otra sección) */}
      {unidadActual && !unidadActual.puedeEditar && (
        <div className="flex items-start gap-2.5 rounded-xl border border-line bg-surface-muted/60 px-4 py-3 text-sm text-ink-secondary">
          <Eye className="w-4 h-4 mt-0.5 shrink-0 text-brand" />
          <span>
            Vista de solo lectura (Jefatura / consulta). Solo los educadores asignados a{' '}
            <strong className="text-ink-primary">{unidadActual.nombre}</strong> pueden planificar o
            modificar su programa.
          </span>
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
          {/* Columna izquierda: lista de ciclos */}
          <div className="lg:col-span-4 xl:col-span-3 space-y-2.5">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-ink-muted px-1">
              Ciclos de programa ({ciclos.length})
            </h2>
            {ciclosQ.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : ciclos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line p-5 text-center space-y-2">
                <p className="text-sm text-ink-secondary">
                  Todavía no hay ciclos cargados para {unidadActual?.nombre} en {cicloAnio}.
                </p>
                {unidadActual?.puedeEditar && (
                  <Button size="sm" variant="secondary" onClick={abrirNuevoCiclo} className="gap-1">
                    <Plus className="w-3.5 h-3.5" />
                    Crear primer ciclo
                  </Button>
                )}
              </div>
            ) : (
              ciclos.map((c) => {
                const activo = c.id === cicloSeleccionadoId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCicloSeleccionadoId(c.id);
                      setReunionesExpandidas({});
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition-colors space-y-1.5 ${
                      activo
                        ? 'border-brand bg-brand/5 ring-1 ring-brand/20'
                        : 'border-line bg-surface hover:bg-surface-muted/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-sm text-ink-primary line-clamp-2">
                        {c.titulo}
                      </span>
                      <Badge variant={varianteEstadoCiclo(c.estado)}>
                        {ESTADO_CICLO_LABEL[c.estado]}
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {formatearFecha(c.fechaInicio)} – {formatearFecha(c.fechaFin)}
                    </p>
                    {c.marcoSimbolico && (
                      <p className="text-xs text-brand flex items-center gap-1 truncate">
                        <Sparkles className="w-3 h-3 shrink-0" />
                        {c.marcoSimbolico}
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-ink-muted pt-1">
                      <span>{c.totalReuniones} sáb.</span>
                      <span>{c.totalBloques} bloques</span>
                      {c.publicadasCalendario > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {c.publicadasCalendario} en cal.
                        </span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Columna derecha: detalle del ciclo y sábados */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-4">
            {detalleQ.isLoading ? (
              <Skeleton className="h-80 w-full" />
            ) : !cicloDetalle ? (
              <EmptyState
                icon={<Compass className="w-8 h-8" />}
                title="Elegí o creá un ciclo"
                description="Definí el objetivo, marco simbólico y duración para planificar cada sábado."
              />
            ) : (
              <>
                {/* Cabecera del ciclo */}
                <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-lg font-bold text-ink-primary">
                          {cicloDetalle.titulo}
                        </h1>
                        <Badge variant={varianteEstadoCiclo(cicloDetalle.estado)}>
                          {ESTADO_CICLO_LABEL[cicloDetalle.estado]}
                        </Badge>
                      </div>
                      <p className="text-xs text-ink-muted">
                        {formatearFecha(cicloDetalle.fechaInicio)} al{' '}
                        {formatearFecha(cicloDetalle.fechaFin)} · {cicloDetalle.reuniones.length}{' '}
                        reunión{cicloDetalle.reuniones.length === 1 ? '' : 'es'}
                      </p>
                    </div>

                    {puedeEditar && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Select
                          aria-label="Estado del ciclo"
                          className="h-8 text-xs w-32"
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
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => publicarCicloMut.mutate(cicloDetalle.id)}
                          disabled={publicarCicloMut.isPending || cicloDetalle.reuniones.length === 0}
                          className="gap-1"
                        >
                          <CalendarPlus className="w-3.5 h-3.5" />
                          Publicar ciclo en Calendario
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
                          variant="ghost"
                          aria-label="Eliminar ciclo"
                          className="text-danger hover:text-danger"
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

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl bg-surface-muted/50 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted mb-1">
                        Objetivo del ciclo
                      </p>
                      <p className="text-sm text-ink-primary whitespace-pre-line">
                        {cicloDetalle.objetivo}
                      </p>
                    </div>
                    {cicloDetalle.marcoSimbolico && (
                      <div className="rounded-xl bg-brand/5 border border-brand/15 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand mb-1 flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Marco simbólico
                        </p>
                        <p className="text-sm text-ink-primary">{cicloDetalle.marcoSimbolico}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Encabezado reuniones */}
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-ink-primary">
                    Planificación por sábado
                  </h2>
                  {puedeEditar && (
                    <Button size="sm" variant="secondary" onClick={abrirNuevaReunion} className="gap-1">
                      <Plus className="w-3.5 h-3.5" />
                      Agregar fecha
                    </Button>
                  )}
                </div>

                {/* Lista de reuniones */}
                {cicloDetalle.reuniones.length === 0 ? (
                  <EmptyState
                    icon={<Calendar className="w-7 h-7" />}
                    title="Sin reuniones todavía"
                    description="Agregá los sábados o fechas especiales que forman parte de este ciclo."
                  />
                ) : (
                  <div className="space-y-3">
                    {cicloDetalle.reuniones.map((reunion) => {
                      const expandida = Boolean(reunionesExpandidas[reunion.id]);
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

                      return (
                        <div
                          key={reunion.id}
                          className="rounded-2xl border border-line bg-surface overflow-hidden"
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
                            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-surface-muted/40 transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {expandida ? (
                                <ChevronDown className="w-4 h-4 text-ink-muted shrink-0" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-semibold text-sm text-ink-primary">
                                    {formatearFecha(reunion.fecha)} · {reunion.titulo}
                                  </span>
                                  {reunion.actividadCalendarioId && (
                                    <Badge variant="success" className="gap-1">
                                      <CheckCircle2 className="w-3 h-3" />
                                      En Calendario
                                    </Badge>
                                  )}
                                  {excedeHorario && (
                                    <Badge variant="warning">
                                      +{cronograma.totalMinutos - duracionVentana} min
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-3 text-xs text-ink-muted mt-0.5 flex-wrap">
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {reunion.horaInicio}–{reunion.horaFin}
                                  </span>
                                  {reunion.lugar && (
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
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
                            <div className="border-t border-line px-4 py-3.5 space-y-3.5 bg-surface-muted/20">
                              {/* Meta + integraciones */}
                              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
                                <div className="space-y-1 text-xs text-ink-secondary">
                                  {reunion.objetivoReunion && (
                                    <p>
                                      <strong className="text-ink-primary">Objetivo:</strong>{' '}
                                      {reunion.objetivoReunion}
                                    </p>
                                  )}
                                  {reunion.materialesTraerFamilias && (
                                    <p>
                                      <strong className="text-ink-primary">
                                        Traen los chicos:
                                      </strong>{' '}
                                      {reunion.materialesTraerFamilias}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <Link
                                    to={`/asistencia?unidadId=${cicloDetalle.unidadId}&fecha=${reunion.fecha}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-muted transition-colors"
                                  >
                                    <ClipboardCheck className="w-3.5 h-3.5 text-brand" />
                                    Tomar asistencia
                                  </Link>
                                  {puedeEditar && (
                                    <>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => publicarReunionMut.mutate(reunion.id)}
                                        disabled={publicarReunionMut.isPending}
                                        className="gap-1 text-xs h-7"
                                      >
                                        <CalendarPlus className="w-3.5 h-3.5" />
                                        {reunion.actividadCalendarioId
                                          ? 'Actualizar Calendario'
                                          : 'Publicar en Calendario'}
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="secondary"
                                        onClick={() => abrirAvisarFamilias(reunion)}
                                        className="gap-1 text-xs h-7"
                                      >
                                        <Bell className="w-3.5 h-3.5" />
                                        Avisar a familias
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        aria-label="Editar reunión"
                                        onClick={() => abrirEditarReunion(reunion)}
                                        className="h-7 px-2"
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        aria-label="Eliminar reunión"
                                        className="h-7 px-2 text-danger hover:text-danger"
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
                                    </>
                                  )}
                                </div>
                              </div>

                              {/* Cronograma de bloques */}
                              <div className="space-y-2">
                                {reunion.bloques.map((b, idx) => {
                                  const horario = cronograma.porBloque.get(b.id);
                                  const alertaStock =
                                    b.elementoInventario &&
                                    b.elementoInventario.estado !== 'DISPONIBLE';
                                  const encargados = [
                                    b.responsable
                                      ? `${b.responsable.nombre} ${b.responsable.apellido}`
                                      : '',
                                    b.encargadosTexto ?? '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ');

                                  return (
                                    <div
                                      key={b.id}
                                      className="rounded-xl border border-line bg-surface p-3 flex flex-col sm:flex-row sm:items-start gap-3"
                                    >
                                      {/* Horario auto-calculado */}
                                      <div className="sm:w-28 shrink-0">
                                        <div className="text-xs font-bold text-ink-primary tabular-nums">
                                          {horario
                                            ? `${horario.horaInicio}–${horario.horaFin}`
                                            : ''}
                                        </div>
                                        <div className="text-[11px] text-ink-muted">
                                          {b.duracionMinutos} min
                                        </div>
                                      </div>

                                      {/* Contenido */}
                                      <div className="flex-1 min-w-0 space-y-1.5">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <Badge variant={varianteTipoBloque(b.tipo)}>
                                            {TIPO_BLOQUE_LABEL[b.tipo]}
                                          </Badge>
                                          <span className="font-semibold text-sm text-ink-primary">
                                            {b.titulo}
                                          </span>
                                        </div>
                                        {b.descripcion && (
                                          <p className="text-xs text-ink-secondary whitespace-pre-line">
                                            {b.descripcion}
                                          </p>
                                        )}
                                        <div className="flex items-center gap-3 text-xs text-ink-muted flex-wrap">
                                          {encargados && (
                                            <span className="flex items-center gap-1">
                                              <Users className="w-3 h-3" />
                                              {encargados}
                                            </span>
                                          )}
                                          {b.materialesTexto && (
                                            <span className="flex items-center gap-1">
                                              <Package className="w-3 h-3" />
                                              {b.materialesTexto}
                                            </span>
                                          )}
                                        </div>

                                        {/* Chips de integración */}
                                        <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                          {b.elementoInventario && (
                                            <Link
                                              to="/inventario"
                                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium border ${
                                                alertaStock
                                                  ? 'border-amber-400/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                                  : 'border-line bg-surface-muted/60 text-ink-secondary'
                                              }`}
                                            >
                                              {alertaStock ? (
                                                <AlertTriangle className="w-3 h-3" />
                                              ) : (
                                                <Package className="w-3 h-3" />
                                              )}
                                              {b.elementoInventario.nombre} (
                                              {ESTADO_ELEMENTO_LABEL[b.elementoInventario.estado]})
                                            </Link>
                                          )}
                                          {b.recursoBiblioteca && (
                                            <Link
                                              to="/biblioteca"
                                              className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-muted/60 px-2 py-0.5 text-[11px] font-medium text-ink-secondary hover:text-brand"
                                            >
                                              <BookOpen className="w-3 h-3" />
                                              {b.recursoBiblioteca.titulo}
                                            </Link>
                                          )}
                                          {b.hitoProgresion && (
                                            <Link
                                              to="/progresion"
                                              className="inline-flex items-center gap-1 rounded-full border border-brand/30 bg-brand/5 px-2 py-0.5 text-[11px] font-medium text-brand"
                                            >
                                              <Award className="w-3 h-3" />
                                              {b.hitoProgresion.etapa.nombre}:{' '}
                                              {b.hitoProgresion.titulo}
                                            </Link>
                                          )}
                                        </div>
                                      </div>

                                      {/* Acciones bloque */}
                                      {puedeEditar && (
                                        <div className="flex items-center gap-0.5 shrink-0">
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Mandar a lista de compras o arreglos"
                                            title="Mandar material a lista de compras/arreglos"
                                            onClick={() => abrirMandarInventario(b)}
                                            className="h-7 px-1.5"
                                          >
                                            <ShoppingCart className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Subir"
                                            disabled={idx === 0}
                                            onClick={() => moverBloque(reunion, idx, -1)}
                                            className="h-7 px-1"
                                          >
                                            <ArrowUp className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Bajar"
                                            disabled={idx === reunion.bloques.length - 1}
                                            onClick={() => moverBloque(reunion, idx, 1)}
                                            className="h-7 px-1"
                                          >
                                            <ArrowDown className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Editar actividad"
                                            onClick={() => abrirEditarBloque(b)}
                                            className="h-7 px-1.5"
                                          >
                                            <Pencil className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            aria-label="Eliminar actividad"
                                            className="h-7 px-1.5 text-danger hover:text-danger"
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
                                    className="w-full gap-1.5 border-dashed"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Agregar actividad al cronograma
                                  </Button>
                                )}
                              </div>

                              {/* Evaluación post-reunión */}
                              {reunion.evaluacion && (
                                <div className="rounded-xl border border-line bg-surface p-3">
                                  <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted mb-1">
                                    Evaluación post-reunión
                                  </p>
                                  <p className="text-xs text-ink-primary whitespace-pre-line">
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
              </>
            )}
          </div>
        </div>
      )}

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
                disabled={guardarCicloMut.isPending || !formCiclo.titulo.trim() || !formCiclo.objetivo.trim()}
                onClick={() => guardarCicloMut.mutate(formCiclo)}
              >
                {guardarCicloMut.isPending ? 'Guardando...' : formCiclo.id ? 'Guardar' : 'Crear ciclo'}
              </Button>
            </div>
          )
        }
      >
        {formCiclo && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Título *</label>
              <Input
                value={formCiclo.titulo}
                onChange={(e) => setFormCiclo({ ...formCiclo, titulo: e.target.value })}
                placeholder="Ej. Ciclo de Otoño · Exploradores del bosque"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Objetivo *</label>
              <Textarea
                rows={3}
                value={formCiclo.objetivo}
                onChange={(e) => setFormCiclo({ ...formCiclo, objetivo: e.target.value })}
                placeholder="Qué buscamos trabajar durante este ciclo..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Marco simbólico (opcional)
              </label>
              <Input
                value={formCiclo.marcoSimbolico}
                onChange={(e) => setFormCiclo({ ...formCiclo, marcoSimbolico: e.target.value })}
                placeholder="Ej. La expedición perdida"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Desde *</label>
                <Input
                  type="date"
                  value={formCiclo.fechaInicio}
                  onChange={(e) => setFormCiclo({ ...formCiclo, fechaInicio: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Hasta *</label>
                <Input
                  type="date"
                  value={formCiclo.fechaFin}
                  onChange={(e) => setFormCiclo({ ...formCiclo, fechaFin: e.target.value })}
                />
              </div>
            </div>
            {!formCiclo.id && (
              <div className="rounded-xl border border-line bg-surface-muted/40 p-3 space-y-3">
                <label className="flex items-center gap-2 text-sm text-ink-primary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formCiclo.generarSabados}
                    onChange={(e) =>
                      setFormCiclo({ ...formCiclo, generarSabados: e.target.checked })
                    }
                  />
                  Generar automáticamente los sábados ({sabadosPreview.length})
                </label>
                {formCiclo.generarSabados && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-ink-muted mb-1">Hora inicio</label>
                      <Input
                        type="time"
                        value={formCiclo.horaInicioDefecto}
                        onChange={(e) =>
                          setFormCiclo({ ...formCiclo, horaInicioDefecto: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-ink-muted mb-1">Hora fin</label>
                      <Input
                        type="time"
                        value={formCiclo.horaFinDefecto}
                        onChange={(e) =>
                          setFormCiclo({ ...formCiclo, horaFinDefecto: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs text-ink-muted mb-1">Lugar habitual</label>
                      <Input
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
                disabled={guardarReunionMut.isPending || !formReunion.titulo.trim() || !formReunion.fecha}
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
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Título *</label>
              <Input
                value={formReunion.titulo}
                onChange={(e) => setFormReunion({ ...formReunion, titulo: e.target.value })}
                placeholder="Ej. Reunión de patrullas y fogón"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Fecha *</label>
                <Input
                  type="date"
                  value={formReunion.fecha}
                  onChange={(e) => setFormReunion({ ...formReunion, fecha: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Inicio</label>
                <Input
                  type="time"
                  value={formReunion.horaInicio}
                  onChange={(e) => setFormReunion({ ...formReunion, horaInicio: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Fin</label>
                <Input
                  type="time"
                  value={formReunion.horaFin}
                  onChange={(e) => setFormReunion({ ...formReunion, horaFin: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Lugar</label>
              <Input
                value={formReunion.lugar}
                onChange={(e) => setFormReunion({ ...formReunion, lugar: e.target.value })}
                placeholder="Ej. Patio del grupo / Parque"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Objetivo de la reunión
              </label>
              <Textarea
                rows={2}
                value={formReunion.objetivoReunion}
                onChange={(e) =>
                  setFormReunion({ ...formReunion, objetivoReunion: e.target.value })
                }
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Qué deben traer los chicos / familias (se usa al avisar)
              </label>
              <Textarea
                rows={2}
                value={formReunion.materialesTraerFamilias}
                onChange={(e) =>
                  setFormReunion({ ...formReunion, materialesTraerFamilias: e.target.value })
                }
                placeholder="Ej. Botella de agua, gorra, pañuelo, mate"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Evaluación post-reunión
              </label>
              <Textarea
                rows={3}
                value={formReunion.evaluacion}
                onChange={(e) => setFormReunion({ ...formReunion, evaluacion: e.target.value })}
                placeholder="¿Qué salió bien? ¿Qué ajustar para el próximo sábado?"
              />
            </div>
          </div>
        )}
      </Drawer>

      {/* Drawer: Bloque / Actividad */}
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
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Tipo</label>
                <Select
                  value={formBloque.tipo}
                  onChange={(e) =>
                    setFormBloque({ ...formBloque, tipo: e.target.value as TipoBloquePrograma })
                  }
                >
                  {TIPO_BLOQUE_OPTIONS.map((t) => (
                    <option key={t} value={t}>
                      {TIPO_BLOQUE_LABEL[t]}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Duración (min)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={600}
                  value={formBloque.duracionMinutos}
                  onChange={(e) =>
                    setFormBloque({ ...formBloque, duracionMinutos: e.target.value })
                  }
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Actividad *
              </label>
              <Input
                value={formBloque.titulo}
                onChange={(e) => setFormBloque({ ...formBloque, titulo: e.target.value })}
                placeholder="Ej. Juego de acecho"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Descripción / desarrollo
              </label>
              <Textarea
                rows={3}
                value={formBloque.descripcion}
                onChange={(e) => setFormBloque({ ...formBloque, descripcion: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Educador responsable
                </label>
                <Select
                  value={formBloque.responsableId}
                  onChange={(e) => setFormBloque({ ...formBloque, responsableId: e.target.value })}
                >
                  <option value="">Sin asignar</option>
                  {(recursosQ.data?.educadores ?? []).map((ed) => (
                    <option key={ed.id} value={ed.id}>
                      {ed.nombre} {ed.apellido}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Otros encargados
                </label>
                <Input
                  value={formBloque.encargadosTexto}
                  onChange={(e) =>
                    setFormBloque({ ...formBloque, encargadosTexto: e.target.value })
                  }
                  placeholder="Ej. Patrulla Águila"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Materiales necesarios (texto libre)
              </label>
              <Input
                value={formBloque.materialesTexto}
                onChange={(e) => setFormBloque({ ...formBloque, materialesTexto: e.target.value })}
                placeholder="Ej. 2 pelotas, conos, pañuelos"
              />
            </div>

            <div className="border-t border-line pt-3 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Vínculos con la app (opcional)
              </p>
              <div>
                <label className="block text-xs text-ink-secondary mb-1">
                  Material de Inventario
                </label>
                <Select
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
              </div>
              <div>
                <label className="block text-xs text-ink-secondary mb-1">
                  Recurso de Biblioteca
                </label>
                <Select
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
              </div>
              {(recursosQ.data?.hitosProgresion?.length ?? 0) > 0 && (
                <div>
                  <label className="block text-xs text-ink-secondary mb-1">
                    Hito de Progresión
                  </label>
                  <Select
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
                </div>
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
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Lista</label>
                <Select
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
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">Acción</label>
                <Select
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
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Qué se necesita *
              </label>
              <Input
                value={formInventario.titulo}
                onChange={(e) => setFormInventario({ ...formInventario, titulo: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Cantidad
                </label>
                <Input
                  type="number"
                  min={1}
                  value={formInventario.cantidad}
                  onChange={(e) =>
                    setFormInventario({ ...formInventario, cantidad: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1">
                  Prioridad
                </label>
                <Select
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
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Notas (opcional)
              </label>
              <Textarea
                rows={2}
                value={formInventario.notas}
                onChange={(e) => setFormInventario({ ...formInventario, notas: e.target.value })}
              />
            </div>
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
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Destinatarios
              </label>
              <Select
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
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">Título *</label>
              <Input
                value={formAviso.titulo}
                onChange={(e) => setFormAviso({ ...formAviso, titulo: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Mensaje *
              </label>
              <Textarea
                rows={4}
                value={formAviso.mensaje}
                onChange={(e) => setFormAviso({ ...formAviso, mensaje: e.target.value })}
              />
            </div>
            <div className="flex items-center gap-4 text-sm text-ink-primary">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAviso.enviarPush}
                  onChange={(e) => setFormAviso({ ...formAviso, enviarPush: e.target.checked })}
                />
                Notificación push
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formAviso.enviarEmail}
                  onChange={(e) => setFormAviso({ ...formAviso, enviarEmail: e.target.checked })}
                />
                Correo electrónico
              </label>
            </div>
          </div>
        )}
      </Drawer>

      {dialogoConfirmacion}
    </div>
  );
};
