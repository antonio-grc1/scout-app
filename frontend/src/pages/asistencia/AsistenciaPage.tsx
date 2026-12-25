import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  CloudUpload,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  SlidersHorizontal,
  Table2,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import {
  combinarDia,
  descartarAsistenciaPendiente,
  enviarAsistenciaPendiente,
  fallaPorConexion,
  guardarAsistenciaPendiente,
  normalizarMarcaAsistencia,
  olvidarAsistenciaEnviada,
  useAsistenciaPendienteStore,
  type AsistenciaPendiente,
} from '../../core/offline/asistenciaPendiente';
import { actualizarConsultasAsistencia } from '../../hooks/useEnviarAsistenciaPendiente';
import { useConfirmar } from '../../hooks/useConfirmar';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { traducirErrorAmigable } from '../../lib/formatters';
import { pedirConfirmacionDescarte, useCambiosSinGuardarStore } from '../../store/cambiosSinGuardarStore';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import {
  guardarGrillaAsistencia,
  obtenerGrillaAsistencia,
  obtenerUnidadesAsistencia,
  type EstadoAsistencia,
  type PersonaGrilla,
} from '../../services/asistencia.service';
import {
  AvatarMiembro,
  Badge,
  Button,
  Drawer,
  EmptyState,
  Input,
  SegmentedTabs,
  Select,
  Skeleton,
} from '../../components/ui';

// ---------- Fechas (AAAA-MM-DD, sin depender de la zona horaria del dispositivo) ----------
const DIA_MS = 86_400_000;
const aMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const aIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const diaSemana = (iso: string) => new Date(aMs(iso)).getUTCDay();
const esSabado = (iso: string) => diaSemana(iso) === 6;
const sabadoAnteriorOIgual = (iso: string) => aIso(aMs(iso) - ((diaSemana(iso) + 1) % 7) * DIA_MS);
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const etiquetaCorta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const etiquetaLarga = (iso: string) => `${DIAS[diaSemana(iso)]} ${etiquetaCorta(iso)}/${iso.slice(0, 4)}`;

function sabadosEntre(desde: string, hasta: string): string[] {
  const res: string[] = [];
  for (let ms = aMs(sabadoAnteriorOIgual(hasta)); ms >= aMs(desde); ms -= 7 * DIA_MS) res.unshift(aIso(ms));
  return res;
}

/** Marca de una celda: PRESENTE, AUSENTE, AUSENTE_CON_AVISO, null sin dato (no cuenta). */
type Marca = EstadoAsistencia | null;
type Columna = Record<number, Marca>;

const varianteporcentaje = (p: number | null) =>
  p === null ? 'neutral' : p >= 75 ? 'success' : p >= 50 ? 'warning' : 'danger';

const columnasIguales = (a: Columna, b: Columna) => {
  const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of claves) {
    if (normalizarMarcaAsistencia(a[Number(k)]) !== normalizarMarcaAsistencia(b[Number(k)])) {
      return false;
    }
  }
  return true;
};

// El cliente HTTP ya resuelve la falta de señal (copia guardada o error): sin esto, React Query deja
// la consulta en pausa y la pantalla queda cargando hasta que vuelve la conexión.
const SIN_PAUSA = { networkMode: 'always', refetchOnReconnect: true } as const;

const normalizarTitulo = (t?: string | null) => {
  const limpio = (t ?? '').trim();
  return limpio.length > 0 ? limpio : null;
};

export const AsistenciaPage: React.FC = () => {
  const caps = useCapabilities();
  const [searchParams] = useSearchParams();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { cicloAnio, esHistorico } = useCicloActivo();
  const queryUnidadParam = useMemo(() => {
    const raw = searchParams.get('unidadId');
    const n = raw ? Number(raw) : NaN;
    return Number.isInteger(n) && n > 0 ? n : null;
  }, [searchParams]);
  const queryFechaParam = useMemo(() => {
    const raw = searchParams.get('fecha');
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
  }, [searchParams]);
  const editable = caps.canTomarAsistencia && !esHistorico;
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const setPendiente = useCambiosSinGuardarStore((s) => s.setPendiente);
  const queryClient = useQueryClient();

  const hoy = hoyArgentinaIso();
  const ultimoSabado = sabadoAnteriorOIgual(hoy);
  // Opciones de sábados: en ciclo actual, el último año + 8 semanas; en ciclo histórico, todo ese año.
  const opcionesSabados = useMemo(() => {
    if (esHistorico) {
      return sabadosEntre(`${cicloAnio}-01-01`, `${cicloAnio}-12-31`).reverse();
    }
    return sabadosEntre(
      aIso(aMs(ultimoSabado) - 52 * 7 * DIA_MS),
      aIso(aMs(ultimoSabado) + 8 * 7 * DIA_MS),
    ).reverse();
  }, [esHistorico, cicloAnio, ultimoSabado]);

  const [unidadId, setUnidadId] = useState<number | null>(null);
  const [desde, setDesde] = useState(() =>
    esHistorico
      ? (sabadosEntre(`${cicloAnio}-01-01`, `${cicloAnio}-12-31`)[0] ?? `${cicloAnio}-01-01`)
      : aIso(aMs(ultimoSabado) - 7 * 7 * DIA_MS),
  );
  const [hasta, setHasta] = useState(() =>
    esHistorico
      ? sabadoAnteriorOIgual(`${cicloAnio}-12-31`)
      : ultimoSabado,
  );
  const [editado, setEditado] = useState<Record<string, Columna>>({});
  const [editadoTitulos, setEditadoTitulos] = useState<Record<string, string>>({});
  const [extras, setExtras] = useState<string[]>([]);
  const [agregandoExtra, setAgregandoExtra] = useState(false);
  const [fechaExtra, setFechaExtra] = useState('');
  const [tituloExtra, setTituloExtra] = useState('');
  const [fechaEditandoTitulo, setFechaEditandoTitulo] = useState<string | null>(null);
  const [vista, setVista] = useState<'lista' | 'planilla'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'lista' : 'planilla',
  );
  const [fechaLista, setFechaLista] = useState<string>('');
  // Celular: la sección y el período se eligen en una hoja para que la lista quede a la vista.
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const formDiaExtraId = useId();

  useEffect(() => {
    setEditado({});
    setEditadoTitulos({});
    setExtras([]);
    setAgregandoExtra(false);
    setFechaExtra('');
    setTituloExtra('');
    setFechaEditandoTitulo(null);
    if (esHistorico) {
      const delAnio = sabadosEntre(`${cicloAnio}-01-01`, `${cicloAnio}-12-31`);
      setDesde(delAnio[0] ?? `${cicloAnio}-01-01`);
      setHasta(delAnio[delAnio.length - 1] ?? `${cicloAnio}-12-31`);
    } else {
      setDesde(aIso(aMs(ultimoSabado) - 7 * 7 * DIA_MS));
      setHasta(ultimoSabado);
    }
  }, [cicloAnio, esHistorico, ultimoSabado]);

  const unidadesQ = useQuery({
    ...SIN_PAUSA,
    queryKey: ['asistencia-unidades'],
    queryFn: obtenerUnidadesAsistencia,
  });
  const tablaRef = useRef<HTMLDivElement>(null);
  const hayCambiosRef = useRef(false);
  const unidadGlobalAplicadaRef = useRef<typeof activeUnitId | null>(null);
  const queryParamsAplicadosRef = useRef(false);
  useEffect(() => {
    if (queryParamsAplicadosRef.current || !queryFechaParam) return;
    setFechaLista(queryFechaParam);
    setVista('lista');
    if (!esSabado(queryFechaParam)) {
      setExtras((prev) => (prev.includes(queryFechaParam) ? prev : [...prev, queryFechaParam]));
    }
    setDesde((prev) => (queryFechaParam < prev ? queryFechaParam : prev));
    setHasta((prev) => (queryFechaParam > prev ? queryFechaParam : prev));
    if (queryUnidadParam === null) {
      queryParamsAplicadosRef.current = true;
    }
  }, [queryFechaParam, queryUnidadParam]);
  useEffect(() => {
    const lista = unidadesQ.data;
    if (!lista?.length) return;
    if (!queryParamsAplicadosRef.current && queryUnidadParam !== null) {
      queryParamsAplicadosRef.current = true;
      if (lista.some((u) => u.id === queryUnidadParam)) {
        unidadGlobalAplicadaRef.current = activeUnitId;
        setUnidadId(queryUnidadParam);
        return;
      }
    }
    // La unidad de la barra superior se aplica solo cuando cambia: después se puede elegir otra sección acá.
    if (unidadGlobalAplicadaRef.current !== activeUnitId && !hayCambiosRef.current) {
      unidadGlobalAplicadaRef.current = activeUnitId;
      if (typeof activeUnitId === 'number' && lista.some((u) => u.id === activeUnitId)) {
        setUnidadId(activeUnitId);
        return;
      }
    }
    if (unidadId === null) {
      setUnidadId((lista.find((u) => u.miembros !== 0) ?? lista[0]).id);
    }
  }, [unidadesQ.data, activeUnitId, unidadId, queryUnidadParam]);

  const grillaQ = useQuery({
    ...SIN_PAUSA,
    queryKey: ['asistencia-grilla', unidadId, desde, hasta],
    enabled: unidadId !== null && desde <= hasta,
    placeholderData: keepPreviousData,
    queryFn: () => obtenerGrillaAsistencia(unidadId!, desde, hasta),
  });

  // Lo tomado sin señal en este dispositivo, que todavía no llegó al servidor.
  const usuarioId = useAuthStore((s) => s.usuario?.id ?? null);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const itemsPendientes = useAsistenciaPendienteStore((s) => s.items);
  const pendientes = useMemo(
    () =>
      itemsPendientes
        .filter((p) => p.ownerUserId === usuarioId)
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.unidadId - b.unidadId),
    [itemsPendientes, usuarioId],
  );

  // Lo último que se sabe del servidor: fecha -> (usuarioId -> EstadoAsistencia), título y motivos.
  const baseServidor = useMemo(() => {
    const m: Record<string, Columna> = {};
    for (const r of grillaQ.data?.reuniones ?? []) {
      const fuente = r.estados ?? r.registros;
      m[r.fecha] = Object.fromEntries(
        Object.entries(fuente).map(([id, v]) => [Number(id), normalizarMarcaAsistencia(v)]),
      );
    }
    return m;
  }, [grillaQ.data]);

  const motivosServidor = useMemo(() => {
    const m: Record<string, Record<number, string>> = {};
    for (const r of grillaQ.data?.reuniones ?? []) {
      if (r.motivos) {
        m[r.fecha] = Object.fromEntries(
          Object.entries(r.motivos).map(([id, v]) => [Number(id), String(v)]),
        );
      }
    }
    return m;
  }, [grillaQ.data]);

  const titulosServidor = useMemo(() => {
    const m: Record<string, string> = {};
    for (const r of grillaQ.data?.reuniones ?? []) {
      if (r.titulo) m[r.fecha] = r.titulo;
    }
    return m;
  }, [grillaQ.data]);

  // La planilla muestra lo guardado en este dispositivo como guardado, encima de lo del servidor.
  const unidadGrillaId = grillaQ.data?.unidad.id;
  const { base, baseTitulos } = useMemo(() => {
    const marcas = { ...baseServidor };
    const titulos = { ...titulosServidor };
    for (const p of pendientes) {
      if (p.unidadId !== unidadGrillaId) continue;
      const dia = combinarDia(p.base, p.local, {
        marcas: baseServidor[p.fecha] ?? {},
        titulo: titulosServidor[p.fecha] ?? null,
      });
      marcas[p.fecha] = Object.fromEntries(
        Object.entries(dia.marcas).map(([id, v]) => [Number(id), normalizarMarcaAsistencia(v)]),
      );
      if (dia.titulo) titulos[p.fecha] = dia.titulo;
      else delete titulos[p.fecha];
    }
    return { base: marcas, baseTitulos: titulos };
  }, [baseServidor, titulosServidor, pendientes, unidadGrillaId]);

  const columnas = useMemo(() => {
    const set = new Set([...sabadosEntre(desde, hasta), ...Object.keys(base), ...extras]);
    return [...set].filter((f) => f >= desde && f <= hasta).sort();
  }, [desde, hasta, base, extras]);

  const columnaDe = (fecha: string): Columna => editado[fecha] ?? base[fecha] ?? {};

  const valor = (fecha: string, usuarioId: number): Marca =>
    (editado[fecha] ? editado[fecha][usuarioId] : base[fecha]?.[usuarioId]) ?? null;

  const tituloDe = (fecha: string): string =>
    fecha in editadoTitulos ? editadoTitulos[fecha] : (baseTitulos[fecha] ?? '');

  const editarTitulo = (fecha: string, valorTitulo: string) =>
    setEditadoTitulos((prev) => ({ ...prev, [fecha]: valorTitulo }));

  const fechasModificadas = useMemo(() => {
    const candidatas = new Set([...Object.keys(editado), ...Object.keys(editadoTitulos)]);
    return [...candidatas].filter((f) => {
      const cambioMarcas = f in editado && !columnasIguales(editado[f], base[f] ?? {});
      const cambioTitulo =
        f in editadoTitulos &&
        normalizarTitulo(editadoTitulos[f]) !== normalizarTitulo(baseTitulos[f]);
      return cambioMarcas || cambioTitulo;
    });
  }, [editado, base, editadoTitulos, baseTitulos]);
  const hayCambios = fechasModificadas.length > 0;
  hayCambiosRef.current = hayCambios;
  useEffect(() => {
    setPendiente(hayCambios);
  }, [hayCambios, setPendiente]);
  useEffect(() => () => setPendiente(false), [setPendiente]);

  // En pantallas angostas la planilla arranca mostrando los sábados más recientes (a la derecha).
  useEffect(() => {
    const el = tablaRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [grillaQ.data?.unidad.id, desde, hasta]);

  const personas = grillaQ.data?.personas ?? [];
  const grupos: Array<{ titulo: string; lista: PersonaGrilla[] }> = [
    { titulo: 'Protagonistas', lista: personas.filter((p) => p.tipo === 'PROTAGONISTA') },
    { titulo: 'Educadores', lista: personas.filter((p) => p.tipo === 'EDUCADOR') },
  ].filter((g) => g.lista.length > 0);

  const editarColumna = (fecha: string, cambiar: (col: Columna) => Columna) =>
    setEditado((prev) => ({ ...prev, [fecha]: cambiar({ ...(prev[fecha] ?? base[fecha] ?? {}) }) }));

  const alternar = (fecha: string, usuarioId: number) =>
    editarColumna(fecha, (col) => {
      const actual = normalizarMarcaAsistencia(col[usuarioId]);
      col[usuarioId] =
        actual === null
          ? 'PRESENTE'
          : actual === 'PRESENTE'
            ? 'AUSENTE'
            : actual === 'AUSENTE'
              ? 'AUSENTE_CON_AVISO'
              : null;
      return col;
    });

  const marcarValor = (fecha: string, usuarioId: number, destino: EstadoAsistencia) =>
    editarColumna(fecha, (col) => {
      const actual = normalizarMarcaAsistencia(col[usuarioId]);
      col[usuarioId] = actual === destino ? null : destino;
      return col;
    });

  const fechaListaActiva = useMemo(() => {
    if (fechaLista && columnas.includes(fechaLista)) return fechaLista;
    const pasadasOHoy = columnas.filter((f) => f <= hoy);
    return pasadasOHoy[pasadasOHoy.length - 1] ?? columnas[columnas.length - 1] ?? '';
  }, [fechaLista, columnas, hoy]);

  const idxFechaLista = fechaListaActiva ? columnas.indexOf(fechaListaActiva) : -1;

  const marcarTodos = (fecha: string, estado: EstadoAsistencia) =>
    editarColumna(fecha, (col) => {
      for (const p of personas.filter((x) => x.actual)) col[p.id] = estado;
      return col;
    });

  const descartar = () => {
    setEditado({});
    setEditadoTitulos({});
    setExtras([]);
    setFechaEditandoTitulo(null);
  };

  /** Cambiar de sección o de rango con cambios sin guardar pide confirmación. */
  const conConfirmacion = async (accion: () => void) => {
    if (hayCambios && !(await pedirConfirmacionDescarte())) return;
    descartar();
    accion();
  };

  /** Sin señal, los días quedan en este dispositivo y salen solos cuando vuelve. */
  const guardarSinSenal = async () => {
    const grabado = await guardarAsistenciaPendiente(
      fechasModificadas.map((fecha) => ({
        unidadId: unidadId!,
        unidadNombre: grillaQ.data?.unidad.nombre ?? '',
        fecha,
        base: { marcas: baseServidor[fecha] ?? {}, titulo: normalizarTitulo(titulosServidor[fecha]) },
        local: { marcas: columnaDe(fecha), titulo: normalizarTitulo(tituloDe(fecha)) },
      })),
    );
    descartar();
    if (grabado) {
      mostrarToast('Sin señal: guardada en el dispositivo. Se envía sola.', 'exito');
    } else {
      mostrarToast('Sin señal y sin lugar para guardar: no cierres la app.', 'advertencia');
    }
  };

  const guardarM = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (!isOnline) {
        await guardarSinSenal();
        return null;
      }
      try {
        return await guardarGrillaAsistencia(
          unidadId!,
          fechasModificadas.map((fecha) => ({
            fecha,
            titulo: normalizarTitulo(tituloDe(fecha)),
            registros: Object.entries(columnaDe(fecha))
              .map(([id, v]) => [Number(id), normalizarMarcaAsistencia(v)] as const)
              .filter(([, estado]) => estado !== null)
              .map(([id, estado]) => ({
                usuarioId: id,
                presente: estado === 'PRESENTE',
                estado: estado!,
              })),
          })),
        );
      } catch (e) {
        if (!fallaPorConexion(e)) throw e;
        await guardarSinSenal();
        return null;
      }
    },
    onSuccess: async (r) => {
      if (!r) return;
      await actualizarConsultasAsistencia(queryClient);
      await olvidarAsistenciaEnviada(unidadId!, fechasModificadas);
      descartar();
      const partes = [`${r.guardados} día(s) guardado(s)`];
      if (r.borrados) partes.push(`${r.borrados} día(s) vaciado(s)`);
      mostrarToast(`Asistencia actualizada: ${partes.join(', ')}.`, 'exito');
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudo guardar la asistencia.'), 'error'),
  });

  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const enviarPendienteM = useMutation({
    networkMode: 'always',
    mutationFn: (p: AsistenciaPendiente) =>
      enviarAsistenciaPendiente({ soloClave: p.clave, alEnviar: () => actualizarConsultasAsistencia(queryClient) }),
    onSuccess: (r) => {
      if (r.enviados > 0) mostrarToast('Asistencia enviada.', 'exito');
      else if (r.conProblema > 0) mostrarToast('El servidor no aceptó esta asistencia.', 'error');
    },
    onError: (e) => mostrarToast(traducirErrorAmigable(e, 'No se pudo enviar. Sigue guardada acá.'), 'error'),
  });

  const agregarExtra = () => {
    if (!fechaExtra) return;
    const maxFecha = hasta < hoy ? hasta : hoy;
    if (fechaExtra < desde || fechaExtra > maxFecha) return;
    if (!columnas.includes(fechaExtra)) setExtras((prev) => [...prev, fechaExtra]);
    const tituloLimpio = tituloExtra.trim();
    if (tituloLimpio) editarTitulo(fechaExtra, tituloLimpio);
    setFechaLista(fechaExtra);
    setFechaExtra('');
    setTituloExtra('');
    setAgregandoExtra(false);
    mostrarToast(`Día ${etiquetaCorta(fechaExtra)} agregado: marcá la asistencia y guardá.`, 'exito');
  };

  const totalFila = (p: PersonaGrilla) => {
    let presentes = 0;
    let total = 0;
    for (const f of columnas) {
      if (f > hoy) continue;
      const v = valor(f, p.id);
      if (v === null) continue;
      total += 1;
      if (v === 'PRESENTE') presentes += 1;
    }
    return { presentes, total, porcentaje: total > 0 ? Math.round((presentes / total) * 100) : null };
  };

  // En el ciclo actual se ocultan las secciones sin miembros (salvo la propia o la elegida): no hay a quién tomarle lista.
  const unidades = (unidadesQ.data ?? []).filter(
    (u) => esHistorico || u.miembros !== 0 || u.propia || u.id === unidadId,
  );
  if (unidadesQ.isPending) {
    return (
      <div role="status" aria-label="Cargando asistencia…" className="space-y-4">
        <div className="s-card rounded-2xl p-5 sm:p-6 space-y-4">
          <Skeleton className="h-7 w-44" />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <div className="s-card rounded-2xl p-5 space-y-2.5">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-4/5" />
        </div>
      </div>
    );
  }
  if (unidadesQ.isError) {
    return (
      <div role="alert" className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        {traducirErrorAmigable(unidadesQ.error, 'No se pudieron cargar las secciones.')}
      </div>
    );
  }
  if (unidades.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardCheck className="w-6 h-6" />}
        title="Sin secciones habilitadas para asistencia"
        description="No tenés secciones de rama asignadas para tomar o consultar asistencia."
        className="s-card bg-surface"
      />
    );
  }

  const unidadActual = unidades.find((u) => u.id === unidadId) ?? null;

  const cerrarDiaExtra = () => {
    setAgregandoExtra(false);
    setFechaExtra('');
    setTituloExtra('');
  };

  // Sección y período: en línea desde tablet, dentro de una hoja en celular.
  const filtrosPeriodo = (
    <>
      <Select
        label="Sección"
        value={unidadId ?? ''}
        disabled={unidades.length === 1}
        onChange={(e) => {
          const id = Number(e.target.value);
          void conConfirmacion(() => setUnidadId(id));
        }}
      >
        {unidades.map((u) => (
          <option key={u.id} value={u.id}>
            {u.nombre}
            {u.propia && unidades.some((x) => !x.propia) ? ' (mi sección)' : ''}
          </option>
        ))}
      </Select>
      <Select
        label="Desde el sábado"
        value={desde}
        onChange={(e) => {
          const v = e.target.value;
          void conConfirmacion(() => {
            setDesde(v);
            if (v > hasta) setHasta(v);
          });
        }}
      >
        {opcionesSabados.map((sab) => (
          <option key={sab} value={sab}>
            {etiquetaLarga(sab)}
          </option>
        ))}
      </Select>
      <Select
        label="Hasta el sábado"
        value={hasta}
        onChange={(e) => {
          const v = e.target.value;
          void conConfirmacion(() => {
            setHasta(v);
            if (v < desde) setDesde(v);
          });
        }}
      >
        {opcionesSabados.map((sab) => (
          <option key={sab} value={sab}>
            {etiquetaLarga(sab)}
          </option>
        ))}
      </Select>
    </>
  );

  return (
    <div className="s-zona-tactil space-y-3 sm:space-y-4 s-anim-view pb-24">
      <section className="s-card rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight flex items-center gap-2">
              <ClipboardCheck className="w-6 h-6 text-brand shrink-0" />
              Asistencia
            </h1>
            <p className="hidden sm:block text-sm text-ink-muted">
              {editable
                ? vista === 'lista'
                  ? 'Marcá presente o ausente por reunión en un toque. Volvé a tocar el botón activo para dejarlo sin marcar.'
                  : 'Tocá cada casillero para marcar presente, ausente o dejarlo vacío. Los días vacíos no cuentan en el porcentaje.'
                : 'Asistencia de los sábados y días extra de la sección.'}
            </p>
          </div>

          <SegmentedTabs
            items={[
              { id: 'lista', label: 'Pase de lista', icon: <ListChecks className="w-4 h-4" /> },
              { id: 'planilla', label: 'Planilla', icon: <Table2 className="w-4 h-4" /> },
            ]}
            activeId={vista}
            onChange={setVista}
            ariaLabel="Modo de vista de asistencia"
          />
        </div>

        {/* Celular: resumen de una línea; la sección y el período se cambian en una hoja. */}
        <div className="sm:hidden flex items-stretch gap-2">
          <button
            type="button"
            onClick={() => setFiltrosAbiertos(true)}
            className="flex-1 min-w-0 min-h-12 px-3 py-2 rounded-xl bg-paper-2 border border-rule flex items-center gap-3 text-left cursor-pointer"
          >
            <SlidersHorizontal className="w-5 h-5 text-brand shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-ink truncate">
                {unidadActual?.nombre ?? 'Elegí una sección'}
              </span>
              <span className="block text-[13px] text-ink-muted s-tabular truncate">
                {etiquetaCorta(desde)} al {etiquetaCorta(hasta)} · {columnas.length}{' '}
                {columnas.length === 1 ? 'reunión' : 'reuniones'}
              </span>
            </span>
            <span className="text-[13px] font-bold text-brand shrink-0">Cambiar</span>
          </button>
          {editable && (
            <button
              type="button"
              onClick={() => setAgregandoExtra(true)}
              aria-label="Agregar día extra"
              title="Agregar día extra"
              className="s-btn-sec min-w-12 rounded-xl inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <Plus className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Tablet y escritorio: filtros en línea */}
        <div className="hidden sm:grid sm:grid-cols-3 @5xl/main:grid-cols-[repeat(3,minmax(0,18rem))_1fr] gap-3 items-end">
          {filtrosPeriodo}
          {editable && (
            <Button
              type="button"
              variant="secondary"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={() => setAgregandoExtra(true)}
              className="justify-self-start @5xl/main:justify-self-end"
            >
              Agregar día extra
            </Button>
          )}
        </div>
      </section>

      <Drawer
        abierto={filtrosAbiertos}
        onCerrar={() => setFiltrosAbiertos(false)}
        mode="sheet"
        titulo="Sección y período"
        subtitulo="Elegí qué sección y qué sábados ver."
        footer={
          <div className="flex justify-end">
            <Button type="button" variant="primary" onClick={() => setFiltrosAbiertos(false)}>
              Listo
            </Button>
          </div>
        }
      >
        <div className="space-y-4">{filtrosPeriodo}</div>
      </Drawer>

      <Drawer
        abierto={editable && agregandoExtra}
        onCerrar={cerrarDiaExtra}
        mode="sheet"
        maxWidthClass="sm:max-w-lg"
        titulo="Agregar día extra"
        subtitulo="Una salida, un campamento o una reunión fuera del sábado."
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={cerrarDiaExtra}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" form={formDiaExtraId} disabled={!fechaExtra}>
              Agregar
            </Button>
          </div>
        }
      >
        <form
          id={formDiaExtraId}
          onSubmit={(e) => {
            e.preventDefault();
            agregarExtra();
          }}
          className="space-y-4"
        >
          <Input
            label="Fecha"
            type="date"
            required
            min={desde}
            max={hasta < hoy ? hasta : hoy}
            value={fechaExtra}
            onChange={(e) => setFechaExtra(e.target.value)}
            helperText={`Entre el ${etiquetaCorta(desde)} y el ${etiquetaCorta(hasta < hoy ? hasta : hoy)}.`}
          />
          <Input
            label="Título del día (opcional)"
            type="text"
            maxLength={150}
            placeholder="Ej. Día de nudos, Salida…"
            value={tituloExtra}
            onChange={(e) => setTituloExtra(e.target.value)}
          />
        </form>
      </Drawer>

      {pendientes.length > 0 && (
        <section aria-label="Asistencia por enviar" className="s-card rounded-2xl p-3 sm:p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <CloudUpload className="w-5 h-5 text-brand shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-ink">Asistencia guardada en este dispositivo</h2>
              <p className="text-[13px] text-ink-muted">
                {isOnline
                  ? 'Todavía no llegó al servidor.'
                  : 'Se envía sola cuando vuelva la señal, con la app abierta.'}
              </p>
            </div>
          </div>
          <ul className="space-y-2">
            {pendientes.map((p) => {
              const botonDescartar = (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={enviarPendienteM.isPending}
                  onClick={() =>
                    pedirConfirmacion(
                      {
                        titulo: 'Descartar asistencia sin enviar',
                        mensaje: `Se borra de este dispositivo lo que marcaste el ${etiquetaLarga(p.fecha)} y queda lo que figure en el servidor.`,
                        textoConfirmar: 'Descartar',
                      },
                      () => descartarAsistenciaPendiente(p.clave),
                    )
                  }
                >
                  {p.problema?.tipo === 'CONFLICTO' ? 'Quedarme con la del servidor' : 'Descartar'}
                </Button>
              );
              return (
              <li key={p.clave} className="rounded-xl border border-rule px-3 py-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-ink min-w-0">
                    {etiquetaLarga(p.fecha)}
                    <span className="font-semibold text-ink-muted"> · {p.unidadNombre}</span>
                  </span>
                  {p.problema ? (
                    <Badge variant="warning" size="sm">
                      Para revisar
                    </Badge>
                  ) : (
                    botonDescartar
                  )}
                </div>
                {p.problema?.tipo === 'CONFLICTO' && (
                  <div className="text-[13px] text-ink-2 space-y-1">
                    <p>Otra persona cargó este día con diferencias:</p>
                    <ul className="list-disc pl-5">
                      {p.problema.diferencias.map((d, i) => (
                        <li key={i}>
                          <strong>{d.nombre ?? 'Título'}</strong>: acá {d.local}, en el servidor {d.servidor}.
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {p.problema?.tipo === 'RECHAZADA' && (
                  <p className="text-[13px] text-ink-2">El servidor no la aceptó: {p.problema.mensaje}</p>
                )}
                {p.problema && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="tonal"
                      size="sm"
                      disabled={!isOnline || enviarPendienteM.isPending}
                      onClick={() => enviarPendienteM.mutate(p)}
                    >
                      {p.problema.tipo === 'CONFLICTO' ? 'Enviar lo de acá' : 'Reintentar'}
                    </Button>
                    {botonDescartar}
                  </div>
                )}
              </li>
              );
            })}
          </ul>
        </section>
      )}
      {dialogoConfirmacion}

      <section className="s-card rounded-2xl p-2 sm:p-4">
        {grillaQ.isError ? (
          <p role="alert" className="s-badge-warn rounded-xl p-3 m-2 text-sm font-semibold">
            {traducirErrorAmigable(grillaQ.error, 'No se pudo cargar la planilla.')}
          </p>
        ) : grillaQ.isPending ? (
          <div role="status" aria-label="Cargando planilla de asistencia…" className="space-y-2.5 p-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-4/5" />
          </div>
        ) : personas.length === 0 ? (
          <EmptyState
            compact
            icon={<Users className="w-5 h-5" />}
            title="Sin integrantes activos"
            description="Esta sección no tiene integrantes activos registrados en el período seleccionado."
          />
        ) : vista === 'lista' && fechaListaActiva ? (
          (() => {
            const futura = fechaListaActiva > hoy;
            const habilitada = editable && !futura;
            const tituloActual = tituloDe(fechaListaActiva);
            const protagonistas = personas.filter((p) => p.tipo === 'PROTAGONISTA');
            const educadores = personas.filter((p) => p.tipo === 'EDUCADOR');
            const baseConteo = protagonistas.length > 0 ? protagonistas : personas;
            const presentesCount = baseConteo.filter((p) => valor(fechaListaActiva, p.id) === 'PRESENTE').length;
            const ausentesCount = baseConteo.filter((p) => valor(fechaListaActiva, p.id) === 'AUSENTE').length;
            const conAvisoCount = baseConteo.filter((p) => valor(fechaListaActiva, p.id) === 'AUSENTE_CON_AVISO').length;
            const sinMarcarCount = baseConteo.length - presentesCount - ausentesCount - conAvisoCount;
            const educadoresPresentes = educadores.filter((p) => valor(fechaListaActiva, p.id) === 'PRESENTE').length;
            const educadoresAusentes = educadores.filter((p) => valor(fechaListaActiva, p.id) === 'AUSENTE').length;
            const educadoresConAviso = educadores.filter((p) => valor(fechaListaActiva, p.id) === 'AUSENTE_CON_AVISO').length;
            const educadoresSinMarcar = educadores.length - educadoresPresentes - educadoresAusentes - educadoresConAviso;
            const sinMarcarActivosCount = personas.filter(
              (p) => p.actual && valor(fechaListaActiva, p.id) === null,
            ).length;

            return (
              <div className="space-y-3 sm:space-y-4 s-anim-tab">
                {/* Reunión + conteo en vivo: fija arriba para cambiar de fecha y ver los totales sin volver a subir. */}
                <div className="sticky top-16 z-20 s-card bg-surface shadow-md rounded-2xl p-2.5 sm:p-3 flex flex-col @4xl/main:flex-row @4xl/main:items-center gap-2.5 @4xl/main:gap-4">
                  <div className="flex items-center gap-2 @4xl/main:w-[24rem] @4xl/main:shrink-0">
                    <button
                      type="button"
                      disabled={idxFechaLista <= 0}
                      onClick={() => setFechaLista(columnas[idxFechaLista - 1])}
                      aria-label="Fecha anterior"
                      className="s-btn-sec min-w-11 min-h-11 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <div className="flex-1 text-center min-w-0">
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        <span className="text-base sm:text-lg font-extrabold text-ink capitalize s-tabular">
                          {etiquetaLarga(fechaListaActiva)}
                        </span>
                        {fechaListaActiva === hoy && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold s-badge-brand">Hoy</span>
                        )}
                        {!esSabado(fechaListaActiva) && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold s-badge-info">
                            Día extra
                          </span>
                        )}
                        {futura && (
                          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-paper-3 text-ink-muted">
                            Fecha futura
                          </span>
                        )}
                      </div>
                      <span className="text-[13px] text-ink-muted s-tabular">
                        Reunión {idxFechaLista + 1} de {columnas.length}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={idxFechaLista < 0 || idxFechaLista >= columnas.length - 1}
                      onClick={() => setFechaLista(columnas[idxFechaLista + 1])}
                      aria-label="Fecha siguiente"
                      className="s-btn-sec min-w-11 min-h-11 rounded-xl inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5 @4xl/main:flex-1 @4xl/main:max-w-2xl @4xl/main:ml-auto">
                    <div className="flex items-center gap-2">
                      <div
                        className="flex-1 min-w-0 grid grid-cols-4 gap-1.5 text-center s-tabular"
                        aria-live="polite"
                      >
                        <span className="rounded-xl s-badge-ok px-1 py-1.5">
                          <span className="block text-lg font-extrabold leading-none">{presentesCount}</span>
                          <span className="block text-[11px] font-bold mt-0.5">
                            {protagonistas.length > 0 && educadores.length > 0 ? 'Pres.' : 'Presentes'}
                          </span>
                        </span>
                        <span className="rounded-xl s-badge-err px-1 py-1.5">
                          <span className="block text-lg font-extrabold leading-none">{ausentesCount}</span>
                          <span className="block text-[11px] font-bold mt-0.5">
                            {protagonistas.length > 0 && educadores.length > 0 ? 'Aus.' : 'Ausentes'}
                          </span>
                        </span>
                        <span className="rounded-xl s-badge-warn px-1 py-1.5">
                          <span className="block text-lg font-extrabold leading-none">{conAvisoCount}</span>
                          <span className="block text-[11px] font-bold mt-0.5">Con aviso</span>
                        </span>
                        <span className="rounded-xl bg-paper-2 border border-rule text-ink-muted px-1 py-1.5">
                          <span className="block text-lg font-extrabold leading-none text-ink">{sinMarcarCount}</span>
                          <span className="block text-[11px] font-bold mt-0.5">Sin marcar</span>
                        </span>
                      </div>
                      {habilitada && sinMarcarActivosCount > 0 && (
                        <button
                          type="button"
                          onClick={() => marcarTodos(fechaListaActiva, 'PRESENTE')}
                          className="s-btn-sec shrink-0 self-stretch min-w-12 px-3 rounded-xl text-sm font-bold inline-flex flex-col @xl/main:flex-row items-center justify-center gap-0.5 @xl/main:gap-1.5 cursor-pointer"
                          title="Marcar a todos los integrantes actuales presentes"
                        >
                          <Check className="w-5 h-5 text-brand shrink-0" />
                          <span className="text-xs @xl/main:text-sm leading-tight">Todos</span>
                        </button>
                      )}
                    </div>
                    {protagonistas.length > 0 && educadores.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center @4xl/main:justify-end gap-x-3 gap-y-1 text-xs font-bold text-ink-muted s-tabular px-1">
                        <span>Educadores:</span>
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {educadoresPresentes} pres.
                        </span>
                        <span className="text-rose-700 dark:text-rose-400">
                          {educadoresAusentes} aus.
                        </span>
                        {educadoresConAviso > 0 && (
                          <span className="text-amber-700 dark:text-amber-400">
                            {educadoresConAviso} con aviso
                          </span>
                        )}
                        {educadoresSinMarcar > 0 && (
                          <span>{educadoresSinMarcar} sin marcar</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {(habilitada || tituloActual.trim()) && (
                  <div className="px-0.5">
                    {habilitada ? (
                      <div className="relative @3xl/main:max-w-md">
                        <label htmlFor="asistencia-titulo-lista" className="sr-only">
                          Título opcional del día
                        </label>
                        <Tag
                          className="w-4 h-4 text-ink-muted pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                        <input
                          id="asistencia-titulo-lista"
                          type="text"
                          maxLength={150}
                          value={tituloActual}
                          onChange={(e) => editarTitulo(fechaListaActiva, e.target.value)}
                          placeholder="Título del día (opcional, ej. Día de nudos)"
                          className="w-full min-h-11 pl-9 pr-11 py-2 rounded-xl border border-rule bg-surface text-base sm:text-sm text-ink placeholder:text-ink-muted focus:border-[var(--color-focus)] focus:ring-2 focus:ring-[var(--color-focus)]/25 outline-none transition-colors"
                        />
                        {tituloActual && (
                          <button
                            type="button"
                            onClick={() => editarTitulo(fechaListaActiva, '')}
                            aria-label="Quitar título del día"
                            title="Quitar título"
                            className="absolute right-0.5 top-1/2 -translate-y-1/2 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                        <Tag className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                        <span>{tituloActual}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Lista vertical ergonómica para toma de lista con una mano */}
                <div className="space-y-4">
                  {grupos.map((g) => (
                    <div key={g.titulo} className="space-y-2">
                      <div className="px-1 text-[13px] font-extrabold uppercase tracking-wider text-ink-muted">
                        {g.titulo} ({g.lista.length})
                      </div>
                      <div className="grid grid-cols-1 @3xl/main:grid-cols-2 @6xl/main:grid-cols-3 @[110rem]/main:grid-cols-4 gap-2">
                        {g.lista.map((p) => {
                          const v = valor(fechaListaActiva, p.id);
                          const motivo = motivosServidor[fechaListaActiva]?.[p.id];
                          return (
                            <div
                              key={p.id}
                              className={`p-2.5 sm:p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                                v === 'PRESENTE'
                                  ? 'bg-emerald-500/5 border-emerald-500/30'
                                  : v === 'AUSENTE'
                                    ? 'bg-rose-500/5 border-rose-500/30'
                                    : v === 'AUSENTE_CON_AVISO'
                                      ? 'bg-amber-500/5 border-amber-500/30'
                                      : 'bg-surface border-rule'
                              }`}
                            >
                              <div className="min-w-0 flex items-center gap-2 flex-1">
                                {/* Solo con foto: las iniciales no ayudan a reconocer y le quitan lugar al nombre. */}
                                {p.fotoArchivoId ? (
                                  <AvatarMiembro
                                    miembro={p}
                                    atenuada={!p.actual}
                                    className="w-9 h-9 rounded-lg text-xs font-bold"
                                    colorClases="bg-paper-3 text-ink-2"
                                  />
                                ) : null}
                                <div className="min-w-0">
                                  <span className={`text-[15px] font-bold block truncate ${p.actual ? 'text-ink' : 'text-ink-muted'}`}>
                                    {p.apellido}, {p.nombre}
                                  </span>
                                  {v === 'AUSENTE_CON_AVISO' && motivo && (
                                    <span className="block text-xs font-medium text-amber-800 dark:text-amber-300 truncate" title={motivo}>
                                      Aviso: {motivo}
                                    </span>
                                  )}
                                  {!p.actual && (
                                    <span className="block text-xs text-ink-muted">
                                      Ya no está en la sección
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={!habilitada}
                                  aria-pressed={v === 'PRESENTE'}
                                  aria-label={`Marcar presente a ${p.nombre} ${p.apellido}`}
                                  onClick={() => marcarValor(fechaListaActiva, p.id, 'PRESENTE')}
                                  className={`min-h-11 min-w-11 px-2.5 min-[480px]:px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1 transition-colors ${
                                    v === 'PRESENTE'
                                      ? 's-badge-ok border-transparent'
                                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                                  } ${habilitada ? 'cursor-pointer' : 'cursor-default opacity-60'}`}
                                >
                                  <Check className="w-4 h-4 shrink-0" />
                                  <span className="hidden min-[480px]:inline">Presente</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!habilitada}
                                  aria-pressed={v === 'AUSENTE'}
                                  aria-label={`Marcar ausente a ${p.nombre} ${p.apellido}`}
                                  onClick={() => marcarValor(fechaListaActiva, p.id, 'AUSENTE')}
                                  className={`min-h-11 min-w-11 px-2.5 min-[480px]:px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1 transition-colors ${
                                    v === 'AUSENTE'
                                      ? 's-badge-err border-transparent'
                                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                                  } ${habilitada ? 'cursor-pointer' : 'cursor-default opacity-60'}`}
                                >
                                  <X className="w-4 h-4 shrink-0" />
                                  <span className="hidden min-[480px]:inline">Ausente</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={!habilitada}
                                  aria-pressed={v === 'AUSENTE_CON_AVISO'}
                                  aria-label={`Marcar ausente con aviso a ${p.nombre} ${p.apellido}`}
                                  title="Ausente con aviso"
                                  onClick={() => marcarValor(fechaListaActiva, p.id, 'AUSENTE_CON_AVISO')}
                                  className={`min-h-11 min-w-11 px-2.5 min-[480px]:px-3 rounded-xl text-xs font-extrabold border inline-flex items-center justify-center gap-1 transition-colors ${
                                    v === 'AUSENTE_CON_AVISO'
                                      ? 's-badge-warn border-transparent'
                                      : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
                                  } ${habilitada ? 'cursor-pointer' : 'cursor-default opacity-60'}`}
                                >
                                  <Clock className="w-4 h-4 shrink-0" />
                                  <span className="hidden min-[480px]:inline">Aviso</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()
        ) : (
          <div className="s-anim-tab">
            {editable &&
              fechaEditandoTitulo &&
              columnas.includes(fechaEditandoTitulo) &&
              fechaEditandoTitulo <= hoy && (
                <div className="mb-3 p-3 rounded-xl bg-paper-2 border border-rule flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink shrink-0">
                    <Tag className="w-4 h-4 text-brand shrink-0" aria-hidden="true" />
                    <span className="capitalize">Título · {etiquetaLarga(fechaEditandoTitulo)}</span>
                  </div>
                  <div className="relative flex-1 min-w-0">
                    <label htmlFor="asistencia-titulo-planilla" className="sr-only">
                      Título opcional del día {etiquetaLarga(fechaEditandoTitulo)}
                    </label>
                    <input
                      id="asistencia-titulo-planilla"
                      key={fechaEditandoTitulo}
                      autoFocus
                      type="text"
                      maxLength={150}
                      value={tituloDe(fechaEditandoTitulo)}
                      onChange={(e) => editarTitulo(fechaEditandoTitulo, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') {
                          e.preventDefault();
                          setFechaEditandoTitulo(null);
                        }
                      }}
                      placeholder="Ej. Día de nudos, Salida al parque…"
                      className="w-full min-h-[38px] px-3 pr-8 py-1.5 rounded-xl border border-rule bg-surface text-sm text-ink placeholder:text-ink-muted focus:border-[var(--color-focus)] focus:ring-2 focus:ring-[var(--color-focus)]/25 outline-none transition-colors"
                    />
                    {tituloDe(fechaEditandoTitulo) && (
                      <button
                        type="button"
                        onClick={() => editarTitulo(fechaEditandoTitulo, '')}
                        aria-label="Quitar título del día"
                        title="Quitar título"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink hover:bg-paper-2 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setFechaEditandoTitulo(null)}>
                    Listo
                  </Button>
                </div>
              )}
            <div ref={tablaRef} className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-0 text-sm">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-10 bg-surface text-left px-2 py-2 min-w-[120px] sm:min-w-[200px] align-bottom">
                      <span className="text-xs font-bold text-ink-muted">{columnas.length} día(s)</span>
                    </th>
                    {columnas.map((f) => {
                      const futura = f > hoy;
                      const tituloDia = tituloDe(f).trim();
                      const editandoEste = fechaEditandoTitulo === f;
                      return (
                        <th key={f} className="px-1 py-2 text-center align-bottom min-w-[68px]">
                          <div className={`text-[11px] font-bold ${esSabado(f) ? 'text-ink-muted' : 'text-brand'}`}>
                            {esSabado(f) ? DIAS[6] : `${DIAS[diaSemana(f)]} · extra`}
                          </div>
                          <div className={`font-extrabold s-tabular ${futura ? 'text-ink-muted' : 'text-ink'}`}>
                            {etiquetaCorta(f)}
                          </div>
                          {editable && !futura ? (
                            <button
                              type="button"
                              onClick={() => setFechaEditandoTitulo(editandoEste ? null : f)}
                              title={
                                tituloDia
                                  ? `${tituloDia} (clic para editar)`
                                  : `Agregar título al ${etiquetaCorta(f)}`
                              }
                              aria-label={
                                tituloDia
                                  ? `Editar título del ${etiquetaLarga(f)}: ${tituloDia}`
                                  : `Agregar título al ${etiquetaLarga(f)}`
                              }
                              aria-pressed={editandoEste}
                              className={`mt-1 mx-auto max-w-[92px] min-h-[24px] px-1.5 py-0.5 rounded-md text-[11px] inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                                editandoEste
                                  ? 's-badge-brand font-bold'
                                  : tituloDia
                                    ? 'bg-paper-2 text-ink font-semibold hover:bg-paper-3'
                                    : 'text-ink-muted/80 font-medium hover:text-ink hover:bg-paper-2'
                              }`}
                            >
                              {tituloDia ? (
                                <span className="truncate">{tituloDia}</span>
                              ) : (
                                <>
                                  <Pencil className="w-3 h-3 shrink-0" aria-hidden="true" />
                                  <span>Título</span>
                                </>
                              )}
                            </button>
                          ) : (
                            tituloDia && (
                              <div
                                title={tituloDia}
                                className="mt-1 mx-auto max-w-[92px] px-1.5 py-0.5 rounded-md bg-paper-2 text-[11px] font-semibold text-ink truncate"
                              >
                                {tituloDia}
                              </div>
                            )
                          )}
                          {editable && !futura && (
                            <button
                              type="button"
                              onClick={() => marcarTodos(f, 'PRESENTE')}
                              className="mt-0.5 block mx-auto min-h-[28px] px-1.5 rounded-md text-[11px] font-bold text-brand hover:bg-paper-2 cursor-pointer whitespace-nowrap"
                              title={`Marcar a todos presentes el ${etiquetaCorta(f)}`}
                            >
                              Todos ✓
                            </button>
                          )}
                        </th>
                      );
                    })}
                    <th className="px-2 py-2 text-right align-bottom text-xs font-bold text-ink-muted whitespace-nowrap">
                      Total
                    </th>
                  </tr>
                </thead>
              <tbody>
                {grupos.map((g) => (
                  <React.Fragment key={g.titulo}>
                    <tr>
                      {/* El título va en su propia celda fija: con colSpan, al desplazar la tabla se cortaba. */}
                      <td className="sticky left-0 z-10 bg-paper-2 px-2 py-1.5 text-xs font-extrabold uppercase tracking-wide text-ink-muted whitespace-nowrap">
                        {g.titulo} ({g.lista.length})
                      </td>
                      <td colSpan={columnas.length + 1} className="bg-paper-2" />
                    </tr>
                    {g.lista.map((p) => {
                      const t = totalFila(p);
                      return (
                        <tr key={p.id} className="group">
                          <td className="sticky left-0 z-10 bg-surface group-hover:bg-paper-2 px-2 py-1 border-b border-rule">
                            <span className={`font-semibold ${p.actual ? 'text-ink' : 'text-ink-muted'}`}>
                              {p.apellido}, {p.nombre}
                            </span>
                            {!p.actual && <span className="block text-[11px] text-ink-muted">Ya no está en la sección</span>}
                          </td>
                          {columnas.map((f) => {
                            const v = valor(f, p.id);
                            const motivo = motivosServidor[f]?.[p.id];
                            const habilitada = editable && f <= hoy;
                            const etiqueta =
                              v === 'PRESENTE'
                                ? 'Presente'
                                : v === 'AUSENTE'
                                  ? 'Ausente'
                                  : v === 'AUSENTE_CON_AVISO'
                                    ? motivo
                                      ? `Ausente con aviso: ${motivo}`
                                      : 'Ausente con aviso'
                                    : 'Sin marcar';
                            return (
                              <td key={f} className="px-1 py-1 text-center border-b border-rule">
                                <button
                                  type="button"
                                  disabled={!habilitada}
                                  onClick={() => alternar(f, p.id)}
                                  aria-label={`${p.nombre} ${p.apellido}, ${etiquetaLarga(f)}: ${etiqueta}`}
                                  title={etiqueta}
                                  className={`w-11 h-11 rounded-lg inline-flex items-center justify-center border transition-colors ${
                                    v === 'PRESENTE'
                                      ? 's-badge-ok border-transparent'
                                      : v === 'AUSENTE'
                                        ? 's-badge-err border-transparent'
                                        : v === 'AUSENTE_CON_AVISO'
                                          ? 's-badge-warn border-transparent'
                                          : 'border-rule text-ink-muted/50'
                                  } ${habilitada ? 'cursor-pointer hover:brightness-95' : v === 'AUSENTE_CON_AVISO' ? 'cursor-default' : 'cursor-default opacity-60'}`}
                                >
                                  {v === 'PRESENTE' ? (
                                    <Check className="w-5 h-5" />
                                  ) : v === 'AUSENTE' ? (
                                    <X className="w-5 h-5" />
                                  ) : v === 'AUSENTE_CON_AVISO' ? (
                                    <Clock className="w-5 h-5" />
                                  ) : (
                                    <Minus className="w-4 h-4" />
                                  )}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-2 py-1 text-right border-b border-rule whitespace-nowrap">
                            <span className="s-tabular text-ink-muted mr-1.5">
                              {t.presentes}/{t.total}
                            </span>
                            <Badge variant={varianteporcentaje(t.porcentaje)} size="sm">
                              {t.porcentaje === null ? '—' : `${t.porcentaje}%`}
                            </Badge>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                ))}
                {grupos.map((g) => (
                  <tr key={`subtotal-${g.titulo}`}>
                    <td className="sticky left-0 z-10 bg-surface px-2 py-1.5 text-xs font-bold text-ink-muted border-b border-rule">
                      {g.titulo}
                    </td>
                    {columnas.map((f) => {
                      const marcados = g.lista.filter((p) => valor(f, p.id) !== null);
                      return (
                        <td
                          key={f}
                          className="px-1 py-1.5 text-center text-xs font-bold s-tabular text-ink-muted border-b border-rule"
                        >
                          {marcados.length > 0
                            ? `${marcados.filter((p) => valor(f, p.id) === 'PRESENTE').length}/${marcados.length}`
                            : '—'}
                        </td>
                      );
                    })}
                    <td className="border-b border-rule" />
                  </tr>
                ))}
                {grupos.length > 1 && (
                  <tr>
                    <td className="sticky left-0 z-10 bg-surface px-2 py-2 text-xs font-extrabold text-ink">
                      Total
                    </td>
                    {columnas.map((f) => {
                      const marcados = personas.filter((p) => valor(f, p.id) !== null);
                      return (
                        <td
                          key={f}
                          className="px-1 py-2 text-center text-xs font-extrabold s-tabular text-ink"
                        >
                          {marcados.length > 0
                            ? `${marcados.filter((p) => valor(f, p.id) === 'PRESENTE').length}/${marcados.length}`
                            : '—'}
                        </td>
                      );
                    })}
                    <td />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </section>

      {editable && hayCambios && (
        <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 inset-x-3 md:inset-x-auto md:right-6 z-30 s-card rounded-2xl shadow-lg p-3 flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-ink min-w-0">
            {fechasModificadas.length} {fechasModificadas.length === 1 ? 'día' : 'días'}
            <span className="hidden min-[420px]:inline"> con cambios</span> sin guardar
          </span>
          <span className="flex gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={descartar} disabled={guardarM.isPending}>
              Descartar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={guardarM.isPending}
              disabled={guardarM.isPending}
              onClick={() => guardarM.mutate()}
            >
              Guardar
            </Button>
          </span>
        </div>
      )}
    </div>
  );
};
