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
  KpiCard,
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

  return (
    <div className="s-anim-view max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      {/* Cabecera estándar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight">
            Programa de rama
          </h1>
          <p className="text-sm text-ink-muted">
            Planificación de ciclos, sábados, encargados y materiales integrados con la app.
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

      {/* Selector de sección y ciclo */}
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
          <div className="flex items-center gap-2 pb-1">
            <Badge variant="neutral">Ciclo {cicloAnio}</Badge>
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
          {/* Columna izquierda: lista de ciclos */}
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted px-1">
              Ciclos de programa ({ciclos.length})
            </h2>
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
              })
            )}
          </div>

          {/* Columna derecha: detalle del ciclo y sábados */}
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
                  <div className="flex flex-col gap-3">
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
                          <div className="w-36">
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

                {/* Encabezado reuniones */}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <h3 className="text-sm font-extrabold text-ink">
                    Planificación por sábado
                  </h3>
                  {puedeEditar && (
                    <Button size="sm" variant="secondary" onClick={abrirNuevaReunion}>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar fecha</span>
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
                                  {reunion.actividadCalendarioId && (
                                    <Badge size="sm" variant="success" icon={<CheckCircle2 className="w-3 h-3" />}>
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
                              {/* Meta + integraciones */}
                              <div className="flex flex-col gap-3">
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

                                <div className="flex items-center gap-2 flex-wrap">
                                  <Link
                                    to={`/asistencia?unidadId=${cicloDetalle.unidadId}&fecha=${reunion.fecha}`}
                                    className="s-btn-sec inline-flex items-center justify-center min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 rounded-[10px] text-[12.5px] font-semibold gap-1.5 text-ink"
                                  >
                                    <ClipboardCheck className="w-3.5 h-3.5 text-brand" />
                                    <span>Tomar asistencia</span>
                                  </Link>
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
                              </div>

                              {/* Cronograma de bloques */}
                              <div className="space-y-2.5">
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
                                          <Badge size="sm" variant={varianteTipoBloque(b.tipo)}>
                                            {TIPO_BLOQUE_LABEL[b.tipo]}
                                          </Badge>
                                          <span className="font-bold text-sm text-ink">
                                            {b.titulo}
                                          </span>
                                        </div>
                                        {b.descripcion && (
                                          <p className="text-xs text-ink-2 whitespace-pre-line leading-relaxed">
                                            {b.descripcion}
                                          </p>
                                        )}
                                        {(encargados || b.materialesTexto) && (
                                          <div className="flex items-center gap-3 text-xs font-medium text-ink-muted flex-wrap">
                                            {encargados && (
                                              <span className="flex items-center gap-1">
                                                <Users className="w-3.5 h-3.5" />
                                                {encargados}
                                              </span>
                                            )}
                                            {b.materialesTexto && (
                                              <span className="flex items-center gap-1">
                                                <Package className="w-3.5 h-3.5" />
                                                {b.materialesTexto}
                                              </span>
                                            )}
                                          </div>
                                        )}

                                        {/* Chips de integración */}
                                        {(b.elementoInventario || b.recursoBiblioteca || b.hitoProgresion) && (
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
                                            {b.recursoBiblioteca && (
                                              <Link
                                                to="/biblioteca"
                                                className="inline-flex items-center gap-1 rounded-full border border-rule bg-paper-2 px-2.5 py-0.5 text-[11px] font-bold text-ink-2 hover:text-brand transition-colors"
                                              >
                                                <BookOpen className="w-3 h-3" />
                                                <span>{b.recursoBiblioteca.titulo}</span>
                                              </Link>
                                            )}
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
                                        <div className="flex items-center gap-0.5 shrink-0">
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

                              {/* Evaluación post-reunión */}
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
                variant="primary"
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
            <Input
              label="Título"
              required
              value={formReunion.titulo}
              onChange={(e) => setFormReunion({ ...formReunion, titulo: e.target.value })}
              placeholder="Ej. Reunión de patrullas y fogón"
            />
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
            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Tipo"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Educador responsable"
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
              <Input
                label="Otros encargados"
                value={formBloque.encargadosTexto}
                onChange={(e) =>
                  setFormBloque({ ...formBloque, encargadosTexto: e.target.value })
                }
                placeholder="Ej. Patrulla Águila"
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
