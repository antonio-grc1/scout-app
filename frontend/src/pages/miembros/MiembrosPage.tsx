import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  ArrowUpDown,
  Award,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  CloudOff,
  CreditCard,
  Ellipsis,
  FileCheck2,
  Filter,
  GitBranch,
  HeartHandshake,
  HeartPulse,
  Loader2,
  Phone,
  RotateCcw,
  Search,
  Shield,
  ShoppingBag,
  Sparkles,
  Truck,
  Upload,
  UserPlus,
  UserX,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import {
  obtenerNombreUnidadActiva,
  useActiveUnitStore,
  useCapabilities,
} from '../../core/capabilities';
import { useMenuKeyboard } from '../../hooks/useMenuKeyboard';
import { useConfirmar } from '../../hooks/useConfirmar';
import { useTextoFiltroUrl } from '../../hooks/useTextoFiltroUrl';
import { invalidarPendientesPases } from '../../hooks/usePendientesGestion';
import {
  actualizarSearchParams,
  construirUrlLista,
  crearEstadoRetornoLista,
  parsearEnteroPositivoParam,
  parsearEnumParam,
  parsearIdsParam,
  serializarIdsParam,
} from '../../lib/navegacionLista';
import { useQrModalStore } from '../../core/qrModalStore';
import { extraerInfoMedicaMiembro } from '../../lib/alertasMedicas';
import { obtenerConfigRama, obtenerOrdenRama } from '../../lib/ramaColors';
import { filtrarUnidadesPorAlcance, puedeVerDatosDeMiembro } from '../../lib/permisos';
import {
  ESTADO_FICHA_CONFIG,
  calcularCamada,
  calcularEdad,
  esErrorOffline,
  esRolAlcanceGlobal,
  esRolDeEducador,
  formatearFecha,
  formatearNombreFamilia,
  normalizarTextoBusqueda,
  obtenerHoyLocalISO,
  obtenerRolPrincipal,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { separarDeuda } from '../../lib/cuotas';
import { BotonLlamarMiembro } from '../../components/BotonLlamarMiembro';
import { MiembroCard } from '../../components/MiembroCard';
import { ModalAltaMiembro } from '../../components/ModalAltaMiembro';
import { ModalImportarMiembros } from '../../components/ModalImportarMiembros';
import { PanelSolicitudesPase } from '../../components/PanelSolicitudesPase';
import { AvatarMiembro, BotonExportar, Button, Drawer } from '../../components/ui';
import { exportarACSV, exportarAExcel, type ColumnaExportacion } from '../../utils/exportadorPlanillas';
import { DrawerMiembro } from './DrawerMiembro';
import type { TabExpediente } from './ExpedienteMiembro';

type CampoOrden = 'miembro' | 'edad' | 'seccion' | 'ficha';
type DireccionOrden = 'asc' | 'desc';
export type ChipFiltroMiembros =
  | 'TODOS'
  | 'FALTA_FICHA'
  | 'CON_DEUDA'
  | 'PASE_SUGERIDO'
  | 'ALERTA_MEDICA'
  | 'BAJAS';

export type SubFiltroAlertaMedica = 'TODAS' | 'DIETA' | 'ALERGIA' | 'MEDICACION' | 'RESTRICCION';

const FILTROS_VALIDOS: readonly ChipFiltroMiembros[] = [
  'TODOS',
  'FALTA_FICHA',
  'CON_DEUDA',
  'PASE_SUGERIDO',
  'ALERTA_MEDICA',
  'BAJAS',
];

const SUBFILTROS_MEDICOS_VALIDOS: readonly SubFiltroAlertaMedica[] = [
  'TODAS',
  'DIETA',
  'ALERGIA',
  'MEDICACION',
  'RESTRICCION',
];

const CAMPOS_ORDEN_VALIDOS: readonly CampoOrden[] = ['miembro', 'edad', 'seccion', 'ficha'];
const DIRECCIONES_ORDEN_VALIDAS: readonly DireccionOrden[] = ['asc', 'desc'];
const TABS_EXPEDIENTE_VALIDAS: readonly TabExpediente[] = [
  'datos',
  'cuotas',
  'ficha',
  'progresion',
  'asistencia',
  'pase',
  'seguridad',
];
const SECCIONES_TODAS_TOKEN = 'todas';

const parseFiltroParam = (valor: string | null): ChipFiltroMiembros =>
  parsearEnumParam(valor, FILTROS_VALIDOS, 'TODOS');

// Solo cuenta lo vencido: las cuotas que todavía no vencieron no son deuda (ver lib/cuotas).
const calcularDeudaMiembro = (m: any): number => separarDeuda(m?.cargos).vencida;

const obtenerTextoDireccion = (campo: CampoOrden, dir: DireccionOrden): string => {
  switch (campo) {
    case 'seccion':
      return dir === 'asc' ? 'Menor a mayor edad' : 'Mayor a menor edad';
    case 'miembro':
      return dir === 'asc' ? 'A → Z (Apellido)' : 'Z → A (Apellido)';
    case 'edad':
      return dir === 'asc' ? 'Menor a mayor edad' : 'Mayor a menor edad';
    case 'ficha':
      return dir === 'asc' ? 'Pendientes primero' : 'Validadas primero';
  }
};

// Última carga del padrón (por usuario) y scroll: al volver desde /miembros/:id
// se pinta al instante en la misma posición y se refresca en segundo plano.
type DatosPadron = {
  miembros: any[];
  candidatosPase: any[];
  solicitudesPase: any[];
  entregas: any[];
  unidadesRaw: any[];
  rolesRaw: any[];
  ramas: any[];
};
let cachePadron: {
  usuarioId: number;
  cicloAnio: number;
  datos: DatosPadron;
  scrollY: number;
} | null = null;

// El padrón en memoria (con fichas médicas) no sobrevive a un cierre de sesión ni a un cambio de
// permisos: la próxima visita lo vuelve a pedir con lo que la sesión actual puede ver.
useAuthStore.subscribe((estado, previo) => {
  if (estado.usuario?.id !== previo.usuario?.id || estado.asignaciones !== previo.asignaciones) {
    cachePadron = null;
  }
});

export const MiembrosPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const { usuario: usuarioActual, asignaciones, tienePermisoGlobal } = useAuthStore();
  const { cicloAnio, esHistorico } = useCicloActivo();
  const usuarioId = usuarioActual?.id;
  const [cacheInicial] = useState(() =>
    cachePadron && cachePadron.usuarioId === usuarioId && cachePadron.cicloAnio === cicloAnio
      ? cachePadron
      : null,
  );
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const lastValidationAt = useQrModalStore((s) => s.lastValidationAt);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const esGlobal = tienePermisoGlobal(['padron.ver', 'padron.editar']);
  const puedeEjecutarEgreso = caps.canExecuteEgreso;
  const puedeVerPases = caps.canViewPases;
  const puedeEjecutarPases = caps.canExecutePases;
  // Una sola fuente para ver deudas (antes desktop sumaba canSeeTesoreriaGestion, que incluye padrón).
  const puedeVerCuotas = caps.canViewCuotas;
  const puedeVerFichas = caps.hasPermiso('legajos.ver');
  const puedeVerProgresion = caps.canViewProgresionUnidad || caps.canEditProgresion;
  const puedeValidarFisico = caps.canValidateQr && !esHistorico;
  // ?filtro= de la URL no debe filtrar por datos que el usuario no puede ver
  // (p. ej. CON_DEUDA sin cuotas permitiría inferir quién debe).
  const normalizarChip = (chip: ChipFiltroMiembros): ChipFiltroMiembros => {
    if (chip === 'CON_DEUDA' && !puedeVerCuotas) return 'TODOS';
    if ((chip === 'ALERTA_MEDICA' || chip === 'FALTA_FICHA') && !puedeVerFichas) return 'TODOS';
    if (chip === 'PASE_SUGERIDO' && !puedeVerPases) return 'TODOS';
    return chip;
  };

  const [miembros, setMiembros] = useState<any[]>(() => cacheInicial?.datos.miembros ?? []);
  const [candidatosPase, setCandidatosPase] = useState<any[]>(
    () => cacheInicial?.datos.candidatosPase ?? [],
  );
  const [solicitudesPase, setSolicitudesPase] = useState<any[]>(
    () => cacheInicial?.datos.solicitudesPase ?? [],
  );
  const [entregas, setEntregas] = useState<any[]>(() => cacheInicial?.datos.entregas ?? []);
  const [unidadesRaw, setUnidadesRaw] = useState<any[]>(() => cacheInicial?.datos.unidadesRaw ?? []);
  const [rolesRaw, setRolesRaw] = useState<any[]>(() => cacheInicial?.datos.rolesRaw ?? []);
  const [ramas, setRamas] = useState<any[]>(() => cacheInicial?.datos.ramas ?? []);
  const [cargando, setCargando] = useState(false);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [validandoId, setValidandoId] = useState<number | null>(null);

  // Modales / Drawers
  const [modalAltaAbierto, setModalAltaAbierto] = useState(false);
  const [modalImportarAbierto, setModalImportarAbierto] = useState(false);
  const [importacionEnCurso, setImportacionEnCurso] = useState(false);
  const [drawerFamiliasAbierto, setDrawerFamiliasAbierto] = useState(false);
  const [familiasVoluntarias, setFamiliasVoluntarias] = useState<any[]>([]);
  const [errorVoluntarias, setErrorVoluntarias] = useState<string | null>(null);
  const [cargandoVoluntarias, setCargandoVoluntarias] = useState(false);

  // Selección de miembro en drawer y filtros persistidos en la URL
  const miembroDrawerId = useMemo<number | null>(
    () => parsearEnteroPositivoParam(searchParams.get('miembro')),
    [searchParams],
  );
  const tabInicialDrawer = useMemo<TabExpediente>(
    () => parsearEnumParam(searchParams.get('tab'), TABS_EXPEDIENTE_VALIDAS, 'datos'),
    [searchParams],
  );

  const [
    busqueda,
    setBusqueda,
    { onBlur: onBlurBusqueda, sincronizarLocal: sincronizarBusquedaLocal },
  ] = useTextoFiltroUrl('q');

  const seccionesFiltro = useMemo<number[]>(() => {
    const raw = searchParams.get('secciones');
    if (raw === SECCIONES_TODAS_TOKEN) return [];
    if (raw !== null) return parsearIdsParam(raw);
    return typeof activeUnitId === 'number' ? [activeUnitId] : [];
  }, [searchParams, activeUnitId]);

  const rolesFiltro = useMemo<number[]>(
    () => parsearIdsParam(searchParams.get('roles')),
    [searchParams],
  );
  const camadasFiltro = useMemo<number[]>(
    () => parsearIdsParam(searchParams.get('camadas')),
    [searchParams],
  );
  const chipActivo = useMemo<ChipFiltroMiembros>(
    () => normalizarChip(parseFiltroParam(searchParams.get('filtro'))),
    [searchParams, puedeVerCuotas, puedeVerFichas, puedeVerPases],
  );
  const subFiltroMedico = useMemo<SubFiltroAlertaMedica>(
    () =>
      chipActivo === 'ALERTA_MEDICA'
        ? parsearEnumParam(searchParams.get('medico'), SUBFILTROS_MEDICOS_VALIDOS, 'TODAS')
        : 'TODAS',
    [searchParams, chipActivo],
  );
  const campoOrden = useMemo<CampoOrden>(
    () => parsearEnumParam(searchParams.get('orden'), CAMPOS_ORDEN_VALIDOS, 'seccion'),
    [searchParams],
  );
  const direccionOrden = useMemo<DireccionOrden>(
    () => parsearEnumParam(searchParams.get('dir'), DIRECCIONES_ORDEN_VALIDAS, 'asc'),
    [searchParams],
  );

  const [menuSeccionesAbierto, setMenuSeccionesAbierto] = useState(false);
  const [menuRolesAbierto, setMenuRolesAbierto] = useState(false);
  const [menuCamadasAbierto, setMenuCamadasAbierto] = useState(false);
  const [menuAccionesAbierto, setMenuAccionesAbierto] = useState(false);
  const { menuRef: menuAccionesRef, onKeyDown: onKeyDownMenuAcciones } = useMenuKeyboard(
    menuAccionesAbierto,
    () => setMenuAccionesAbierto(false),
  );
  const [mostrarFiltrosMovil, setMostrarFiltrosMovil] = useState(false);
  const [destinoPorCamada, setDestinoPorCamada] = useState<Record<string, number>>({});
  const [ejecutandoCamadaKey, setEjecutandoCamadaKey] = useState<string | null>(null);

  const totalFiltrosAvanzados =
    seccionesFiltro.length + rolesFiltro.length + camadasFiltro.length;

  const setSeccionesFiltro = useCallback(
    (updater: number[] | ((prev: number[]) => number[])) => {
      const next = typeof updater === 'function' ? updater(seccionesFiltro) : updater;
      const serializado = serializarIdsParam(next);
      const valorParam =
        serializado ?? (typeof activeUnitId === 'number' ? SECCIONES_TODAS_TOKEN : null);
      actualizarSearchParams(
        setSearchParams,
        { secciones: valorParam },
        { replace: true, state: location.state },
      );
    },
    [seccionesFiltro, activeUnitId, setSearchParams, location.state],
  );

  const setRolesFiltro = useCallback(
    (updater: number[] | ((prev: number[]) => number[])) => {
      const next = typeof updater === 'function' ? updater(rolesFiltro) : updater;
      actualizarSearchParams(
        setSearchParams,
        { roles: serializarIdsParam(next) },
        { replace: true, state: location.state },
      );
    },
    [rolesFiltro, setSearchParams, location.state],
  );

  const setCamadasFiltro = useCallback(
    (updater: number[] | ((prev: number[]) => number[])) => {
      const next = typeof updater === 'function' ? updater(camadasFiltro) : updater;
      actualizarSearchParams(
        setSearchParams,
        { camadas: serializarIdsParam(next) },
        { replace: true, state: location.state },
      );
    },
    [camadasFiltro, setSearchParams, location.state],
  );

  const setSubFiltroMedico = useCallback(
    (nuevoSub: SubFiltroAlertaMedica) => {
      actualizarSearchParams(
        setSearchParams,
        { medico: nuevoSub === 'TODAS' ? null : nuevoSub },
        { replace: true, state: location.state },
      );
    },
    [setSearchParams, location.state],
  );

  const limpiarFiltrosAvanzados = useCallback(() => {
    actualizarSearchParams(
      setSearchParams,
      {
        secciones: typeof activeUnitId === 'number' ? SECCIONES_TODAS_TOKEN : null,
        roles: null,
        camadas: null,
      },
      { replace: true, state: location.state },
    );
  }, [activeUnitId, setSearchParams, location.state]);

  const limpiarTodosLosFiltros = useCallback(() => {
    sincronizarBusquedaLocal('');
    actualizarSearchParams(
      setSearchParams,
      {
        q: null,
        filtro: null,
        medico: null,
        secciones: typeof activeUnitId === 'number' ? SECCIONES_TODAS_TOKEN : null,
        roles: null,
        camadas: null,
      },
      { replace: true, state: location.state },
    );
  }, [sincronizarBusquedaLocal, activeUnitId, setSearchParams, location.state]);

  const notificarToastChild = useCallback(
    (texto: string, tipo: 'exito' | 'error' = 'exito') => {
      mostrarToast(texto, tipo);
    },
    [mostrarToast],
  );

  // Sincronización con activeUnitId del TopBar solo cuando cambia explícitamente tras montar
  // (así no pisa `?secciones=...` al volver desde un expediente o recargar la página).
  const prevActiveUnitIdRef = useRef(activeUnitId);
  useEffect(() => {
    if (prevActiveUnitIdRef.current === activeUnitId) return;
    prevActiveUnitIdRef.current = activeUnitId;
    actualizarSearchParams(
      setSearchParams,
      { secciones: typeof activeUnitId === 'number' ? String(activeUnitId) : null },
      { replace: true, state: location.state },
    );
  }, [activeUnitId, setSearchParams, location.state]);

  const seleccionarChip = useCallback(
    (nuevoChip: ChipFiltroMiembros) => {
      actualizarSearchParams(
        setSearchParams,
        {
          filtro: nuevoChip === 'TODOS' ? null : nuevoChip,
          ...(nuevoChip !== 'ALERTA_MEDICA' ? { medico: null } : {}),
        },
        { replace: true, state: location.state },
      );
    },
    [setSearchParams, location.state],
  );

  const hayMenuDesplegableAbierto =
    menuSeccionesAbierto || menuRolesAbierto || menuCamadasAbierto || menuAccionesAbierto;

  useEffect(() => {
    if (!hayMenuDesplegableAbierto) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuSeccionesAbierto(false);
        setMenuRolesAbierto(false);
        setMenuCamadasAbierto(false);
        setMenuAccionesAbierto(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hayMenuDesplegableAbierto]);

  const cargarTodosLosMiembrosPaginados = useCallback(async (): Promise<any[]> => {
    const porPagina = 200;
    const queryCiclo = esHistorico ? `&cicloAnio=${cicloAnio}` : '&incluirInactivos=true';
    const primera = await api.get(`/miembros?pagina=1&porPagina=${porPagina}${queryCiclo}`);
    const primerosItems: any[] = primera.data?.items || [];
    const total: number = Number(primera.data?.total ?? primerosItems.length);
    const totalPaginas = Math.ceil(total / porPagina);
    if (totalPaginas <= 1) return primerosItems;

    const resto = await Promise.all(
      Array.from({ length: totalPaginas - 1 }, (_, i) =>
        api.get(`/miembros?pagina=${i + 2}&porPagina=${porPagina}${queryCiclo}`),
      ),
    );
    const acumulados = [...primerosItems];
    for (const r of resto) {
      if (Array.isArray(r.data?.items)) acumulados.push(...r.data.items);
    }
    return acumulados;
  }, [esHistorico, cicloAnio]);

  const cargarDatos = useCallback(
    async (silencioso = false) => {
      if (!silencioso) setCargando(true);
      try {
        const [
          miembrosLista,
          resCandidatos,
          resSolicitudes,
          resEntregas,
          resUnidades,
          resRoles,
          resRamas,
        ] = await Promise.all([
          cargarTodosLosMiembrosPaginados(),
          puedeVerPases
            ? api.get('/pases/candidatos').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          puedeVerPases
            ? api.get('/pases/solicitudes').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          puedeVerFichas
            ? api.get(`/legajos/entregas?cicloAnio=${cicloAnio}`).catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          // Catálogos de organización: solo con permiso (si no, 403); hay respaldo derivado del padrón.
          caps.canViewOrganizacion
            ? api.get('/organizacion/unidades').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          caps.canViewRoles
            ? api.get('/organizacion/roles').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
          caps.canViewOrganizacion
            ? api.get('/organizacion/ramas').catch(() => ({ data: [] }))
            : Promise.resolve({ data: [] }),
        ]);

        setMiembros(miembrosLista);
        setCandidatosPase(resCandidatos.data || []);
        setSolicitudesPase(resSolicitudes.data || []);
        setEntregas(resEntregas.data || []);
        setUnidadesRaw(resUnidades.data || []);
        setRolesRaw(resRoles.data || []);
        setRamas(resRamas.data || []);
        setErrorCarga(null);
        if (usuarioId !== undefined) {
          const previo = cachePadron?.usuarioId === usuarioId ? cachePadron : null;
          cachePadron = {
            usuarioId: usuarioId,
            cicloAnio,
            datos: {
              miembros: miembrosLista,
              candidatosPase: resCandidatos.data || [],
              solicitudesPase: resSolicitudes.data || [],
              entregas: resEntregas.data || [],
              unidadesRaw: resUnidades.data || [],
              rolesRaw: resRoles.data || [],
              ramas: resRamas.data || [],
            },
            scrollY: previo?.scrollY ?? 0,
          };
        }
      } catch (err) {
        const mensaje = traducirErrorAmigable(err, 'No se pudo cargar el padrón.');
        const offline =
          (typeof navigator !== 'undefined' && !navigator.onLine) || esErrorOffline(err);

        if (offline) {
          setMiembros((prev) => {
            if (prev.length === 0) {
              setErrorCarga('Estás sin conexión y aún no hay datos sincronizados en este dispositivo.');
            } else {
              setErrorCarga(null);
            }
            return prev;
          });
        } else {
          setErrorCarga(mensaje);
          if (!silencioso) mostrarToast(mensaje, 'error');
        }
      } finally {
        if (!silencioso) setCargando(false);
      }
    },
    [
      cargarTodosLosMiembrosPaginados,
      puedeVerPases,
      puedeVerFichas,
      cicloAnio,
      mostrarToast,
      caps.canViewOrganizacion,
      caps.canViewRoles,
      usuarioId,
    ],
  );

  useEffect(() => {
    // Con datos en caché se refresca sin esqueleto, para no perder la posición.
    void cargarDatos(cacheInicial !== null);
  }, [cargarDatos, cacheInicial]);

  // Al volver atrás (POP) o desde "Volver a miembros", se restaura el scroll guardado.
  useLayoutEffect(() => {
    const desdeDetalle = Boolean((location.state as { fromDetail?: boolean } | null)?.fromDetail);
    if (cacheInicial && (navigationType === 'POP' || desdeDetalle)) {
      window.scrollTo(0, cacheInicial.scrollY);
    }
    // Solo al montar.
  }, []);

  useEffect(() => {
    const guardarScroll = () => {
      // Solo el scroll del padrón: el de /miembros/:id (misma ventana) no debe pisarlo.
      if (cachePadron && window.location.pathname === '/miembros') {
        cachePadron.scrollY = window.scrollY;
      }
    };
    window.addEventListener('scroll', guardarScroll, { passive: true });
    return () => window.removeEventListener('scroll', guardarScroll);
  }, []);

  // Refresco automático tras validar QR desde el modal universal
  useEffect(() => {
    if (lastValidationAt > 0) {
      void cargarDatos(true);
    }
  }, [lastValidationAt, cargarDatos]);

  // Catálogos sintéticos cuando un rol de unidad recibe [] desde /organizacion/*
  const unidades = useMemo(() => {
    if (unidadesRaw.length > 0) return unidadesRaw;
    const mapa = new Map<number, any>();
    for (const a of asignaciones) {
      if (typeof a.unidadId === 'number' && !mapa.has(a.unidadId)) {
        mapa.set(a.unidadId, {
          id: a.unidadId,
          nombre: a.unidadNombre || `Sección #${a.unidadId}`,
        });
      }
    }
    for (const m of miembros) {
      for (const a of m.asignaciones || []) {
        const u = a.unidad;
        const uId = u?.id ?? a.unidadId;
        if (typeof uId === 'number' && !mapa.has(uId)) {
          mapa.set(uId, u || { id: uId, nombre: `Sección #${uId}` });
        }
      }
    }
    return Array.from(mapa.values());
  }, [unidadesRaw, asignaciones, miembros]);

  const roles = useMemo(() => {
    if (rolesRaw.length > 0) return rolesRaw;
    const mapa = new Map<number, any>();
    for (const m of miembros) {
      for (const a of m.asignaciones || []) {
        const r = a.rol;
        const rId = r?.id ?? a.rolId;
        if (typeof rId === 'number' && r && typeof r === 'object' && !mapa.has(rId)) {
          mapa.set(rId, r);
        }
      }
    }
    return Array.from(mapa.values());
  }, [rolesRaw, miembros]);

  // Diccionario rápido de entregas por usuarioId
  const entregasPorUsuario = useMemo(() => {
    const mapa = new Map<number, any>();
    for (const ent of entregas) {
      if (!mapa.has(ent.usuarioId) || ent.estado === 'VALIDADO_FISICAMENTE') {
        mapa.set(ent.usuarioId, ent);
      }
    }
    return mapa;
  }, [entregas]);

  const entregasPorUsuarioLista = useMemo(() => {
    const mapa = new Map<number, any[]>();
    for (const ent of entregas) {
      const lista = mapa.get(ent.usuarioId) || [];
      lista.push(ent);
      mapa.set(ent.usuarioId, lista);
    }
    return mapa;
  }, [entregas]);

  // Alertas médicas precalculadas por usuario (consolida todos los documentos del ciclo)
  const alertasPorUsuario = useMemo(() => {
    const mapa = new Map<number, ReturnType<typeof extraerInfoMedicaMiembro>>();
    for (const m of miembros) {
      mapa.set(m.id, extraerInfoMedicaMiembro(m, entregasPorUsuarioLista.get(m.id)));
    }
    return mapa;
  }, [miembros, entregasPorUsuarioLista]);

  const candidatosIds = useMemo(() => {
    return new Set(
      candidatosPase
        .filter((c) => puedeEjecutarEgreso || (!c.requiereAlcanceGlobal && c.tipo !== 'EGRESO'))
        .map((c) => c.usuario?.id),
    );
  }, [candidatosPase, puedeEjecutarEgreso]);

  const handleAbrirFamiliasVoluntarias = async () => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para ver familias voluntarias.', 'advertencia');
      return;
    }
    setDrawerFamiliasAbierto(true);
    setCargandoVoluntarias(true);
    setErrorVoluntarias(null);
    try {
      const res = await api.get(`/legajos/colaboradores-adultos?cicloAnio=${cicloAnio}`);
      setFamiliasVoluntarias(res.data || []);
    } catch (err) {
      if (esErrorOffline(err)) return;
      setErrorVoluntarias(traducirErrorAmigable(err, 'No se pudieron cargar las familias voluntarias.'));
    } finally {
      setCargandoVoluntarias(false);
    }
  };

  // Acción rápida 1-Tap: Recibir y validar ficha física
  const handleValidarFichaDirecto = async (entrega: any) => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para validar la ficha física.', 'advertencia');
      return;
    }
    if (!entrega?.hashVerificacion || validandoId) return;
    setValidandoId(entrega.id);
    try {
      await api.post(`/legajos/qr/validar/${entrega.hashVerificacion}`);
      mostrarToast('Ficha validada como entregada en papel.', 'exito');
      await cargarDatos(true);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo validar la ficha.'), 'error');
    } finally {
      setValidandoId(null);
    }
  };

  const actualizarOrden = useCallback(
    (nuevoCampo: CampoOrden, nuevaDir: DireccionOrden) => {
      actualizarSearchParams(
        setSearchParams,
        {
          orden: nuevoCampo === 'seccion' ? null : nuevoCampo,
          dir: nuevaDir === 'asc' ? null : nuevaDir,
        },
        { replace: true, state: location.state },
      );
    },
    [setSearchParams, location.state],
  );

  const handleOrdenar = (campo: CampoOrden) => {
    if (campoOrden === campo) {
      actualizarOrden(campo, direccionOrden === 'asc' ? 'desc' : 'asc');
    } else {
      actualizarOrden(campo, 'asc');
    }
  };

  const renderIconoOrden = (campo: CampoOrden) => {
    if (campoOrden !== campo) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-ink-muted opacity-40 ml-1 shrink-0" />;
    }
    return direccionOrden === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-brand ml-1 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-brand ml-1 shrink-0" />
    );
  };

  const conteoPorUnidad = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const m of miembros) {
      if (!m.activo) continue;
      for (const a of m.asignaciones || []) {
        if (a.activo !== false) {
          const uId = a.unidadId || a.unidad?.id;
          if (uId) mapa.set(uId, (mapa.get(uId) || 0) + 1);
        }
      }
    }
    return mapa;
  }, [miembros]);

  const conteoPorRol = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const m of miembros) {
      if (!m.activo) continue;
      for (const a of m.asignaciones || []) {
        if (a.activo !== false) {
          const rId = a.rolId || a.rol?.id;
          if (rId) mapa.set(rId, (mapa.get(rId) || 0) + 1);
        }
      }
    }
    return mapa;
  }, [miembros]);

  const unidadesVisibles = useMemo(
    () => filtrarUnidadesPorAlcance(unidades, { esGlobal, asignaciones }),
    [unidades, esGlobal, asignaciones],
  );

  const rolesVisibles = useMemo(
    () =>
      esGlobal
        ? roles
        : roles.filter((r) => !esRolAlcanceGlobal(r) || (conteoPorRol.get(r.id) || 0) > 0),
    [roles, esGlobal, conteoPorRol],
  );

  const toggleSeccion = (id: number) => {
    setSeccionesFiltro((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleRol = (id: number) => {
    setRolesFiltro((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleCamada = (anio: number) => {
    setCamadasFiltro((prev) =>
      prev.includes(anio) ? prev.filter((x) => x !== anio) : [...prev, anio],
    );
  };

  const textoBotonSecciones = useMemo(() => {
    if (seccionesFiltro.length === 0) return 'Todas las secciones';
    if (seccionesFiltro.length === 1) {
      const u = unidades.find((item) => item.id === seccionesFiltro[0]);
      return u?.nombre || '1 sección';
    }
    return `${seccionesFiltro.length} secciones seleccionadas`;
  }, [seccionesFiltro, unidades]);

  const textoBotonRoles = useMemo(() => {
    if (rolesFiltro.length === 0) return 'Todos los roles';
    if (rolesFiltro.length === 1) {
      const r = roles.find((item) => item.id === rolesFiltro[0]);
      return r?.nombre || '1 rol';
    }
    return `${rolesFiltro.length} roles seleccionados`;
  }, [rolesFiltro, roles]);

  const textoBotonCamadas = useMemo(() => {
    if (camadasFiltro.length === 0) return 'Todas las camadas';
    if (camadasFiltro.length === 1) {
      return `Camada ${camadasFiltro[0]}`;
    }
    return `${camadasFiltro.length} camadas seleccionadas`;
  }, [camadasFiltro]);

  // Filtrado y ordenamiento reactivo (sin .s-stagger para no re-animar al tipear)
  const miembrosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);

    const filtrados = miembros.filter((m) => {
      if (chipActivo === 'BAJAS') {
        if (m.activo) return false;
      } else {
        if (!m.activo) return false;
      }

      const asig = obtenerRolPrincipal(m) ?? m.asignaciones?.[0];
      const esEdu = esRolDeEducador(asig?.rol);
      const entrega = entregasPorUsuario.get(m.id);

      if (seccionesFiltro.length > 0) {
        const enSeccion = m.asignaciones?.some(
          (a: any) =>
            a.activo !== false &&
            (seccionesFiltro.includes(a.unidadId) || seccionesFiltro.includes(a.unidad?.id)),
        );
        if (!enSeccion) return false;
      }

      if (rolesFiltro.length > 0) {
        const conRol = m.asignaciones?.some(
          (a: any) =>
            a.activo !== false &&
            (rolesFiltro.includes(a.rolId) || rolesFiltro.includes(a.rol?.id)),
        );
        if (!conRol) return false;
      }

      if (chipActivo === 'FALTA_FICHA' && entrega?.estado === 'VALIDADO_FISICAMENTE') {
        return false;
      }
      if (chipActivo === 'CON_DEUDA' && calcularDeudaMiembro(m) <= 0) {
        return false;
      }
      if (chipActivo === 'PASE_SUGERIDO' && !candidatosIds.has(m.id)) {
        return false;
      }
      if (chipActivo === 'ALERTA_MEDICA') {
        const infoMed = alertasPorUsuario.get(m.id);
        if (!infoMed?.tieneAlertas) return false;
        if (subFiltroMedico === 'DIETA' && !infoMed.tieneDieta) return false;
        if (subFiltroMedico === 'ALERGIA' && !infoMed.tieneAlergia) return false;
        if (
          subFiltroMedico === 'MEDICACION' &&
          !infoMed.tomaMedicacion &&
          !infoMed.tieneCondicionCronica
        ) {
          return false;
        }
        if (
          subFiltroMedico === 'RESTRICCION' &&
          !infoMed.tieneRestriccionFisica &&
          !infoMed.tieneCud
        ) {
          return false;
        }
      }

      const camadaMiembro = calcularCamada(m.fechaNacimiento);
      if (
        camadasFiltro.length > 0 &&
        (esEdu || camadaMiembro === null || !camadasFiltro.includes(camadaMiembro))
      ) {
        return false;
      }

      if (q) {
        const cfg = obtenerConfigRama(m, unidades);
        const coincide =
          normalizarTextoBusqueda(m.nombre).includes(q) ||
          normalizarTextoBusqueda(m.apellido).includes(q) ||
          normalizarTextoBusqueda(`${m.nombre} ${m.apellido}`).includes(q) ||
          normalizarTextoBusqueda(`${m.apellido} ${m.nombre}`).includes(q) ||
          normalizarTextoBusqueda(m.dni).includes(q) ||
          normalizarTextoBusqueda(m.telefonoContacto).includes(q) ||
          normalizarTextoBusqueda(m.grupoFamiliar?.nombreFamilia).includes(q) ||
          normalizarTextoBusqueda(cfg.nombre).includes(q) ||
          m.asignaciones?.some(
            (a: any) =>
              normalizarTextoBusqueda(a.unidad?.nombre).includes(q) ||
              normalizarTextoBusqueda(a.rol?.nombre || (typeof a.rol === 'string' ? a.rol : '')).includes(q),
          ) ||
          (camadaMiembro !== null && normalizarTextoBusqueda(`camada ${camadaMiembro}`).includes(q));
        if (!coincide) return false;
      }

      return true;
    });

    return filtrados.sort((a, b) => {
      let comp = 0;
      switch (campoOrden) {
        case 'miembro': {
          comp = `${a.apellido} ${a.nombre}`
            .toLowerCase()
            .localeCompare(`${b.apellido} ${b.nombre}`.toLowerCase(), 'es');
          break;
        }
        case 'seccion': {
          const ordenRamaA = obtenerOrdenRama(a, unidades, ramas);
          const ordenRamaB = obtenerOrdenRama(b, unidades, ramas);
          if (ordenRamaA !== ordenRamaB) {
            comp = ordenRamaA - ordenRamaB;
            break;
          }

          const asigA = obtenerRolPrincipal(a) ?? a.asignaciones?.[0];
          const asigB = obtenerRolPrincipal(b) ?? b.asignaciones?.[0];
          const seccionA = asigA?.unidad?.nombre || '';
          const seccionB = asigB?.unidad?.nombre || '';
          const compSeccion = seccionA.localeCompare(seccionB, 'es');
          if (compSeccion !== 0) {
            comp = compSeccion;
            break;
          }

          const esEduA = esRolDeEducador(asigA?.rol) ? 1 : 0;
          const esEduB = esRolDeEducador(asigB?.rol) ? 1 : 0;
          if (esEduA !== esEduB) {
            comp = esEduA - esEduB;
            break;
          }

          const timeA = a.fechaNacimiento ? new Date(a.fechaNacimiento).getTime() : 0;
          const timeB = b.fechaNacimiento ? new Date(b.fechaNacimiento).getTime() : 0;
          if (timeA && timeB && timeA !== timeB) {
            comp = timeB - timeA;
            break;
          }
          if (timeA && !timeB) {
            comp = -1;
            break;
          }
          if (!timeA && timeB) {
            comp = 1;
            break;
          }

          comp = `${a.apellido} ${a.nombre}`
            .toLowerCase()
            .localeCompare(`${b.apellido} ${b.nombre}`.toLowerCase(), 'es');
          break;
        }
        case 'edad': {
          const tsA = a.fechaNacimiento ? new Date(a.fechaNacimiento).getTime() : NaN;
          const tsB = b.fechaNacimiento ? new Date(b.fechaNacimiento).getTime() : NaN;
          const validA = Number.isFinite(tsA);
          const validB = Number.isFinite(tsB);
          if (validA && validB) {
            comp = tsB - tsA;
          } else if (validA) {
            comp = -1;
          } else if (validB) {
            comp = 1;
          } else {
            comp = 0;
          }
          break;
        }
        case 'ficha': {
          const peso = (ent: any) => {
            if (!ent) return 3;
            if (ent.estado === 'PENDIENTE_FIRMA_FISICA') return 1;
            if (ent.estado === 'VALIDADO_FISICAMENTE') return 2;
            return 3;
          };
          comp = peso(entregasPorUsuario.get(a.id)) - peso(entregasPorUsuario.get(b.id));
          break;
        }
      }
      return direccionOrden === 'asc' ? comp : -comp;
    });
  }, [
    miembros,
    seccionesFiltro,
    rolesFiltro,
    chipActivo,
    subFiltroMedico,
    camadasFiltro,
    busqueda,
    entregasPorUsuario,
    alertasPorUsuario,
    candidatosIds,
    campoOrden,
    direccionOrden,
    unidades,
    ramas,
  ]);

  const camadasDisponibles = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const m of miembros) {
      if (!m.activo) continue;
      const asig = obtenerRolPrincipal(m) ?? m.asignaciones?.[0];
      const esEdu = esRolDeEducador(asig?.rol);
      if (esEdu) continue;
      if (seccionesFiltro.length > 0) {
        const enSeccion = m.asignaciones?.some(
          (a: any) =>
            a.activo !== false &&
            (seccionesFiltro.includes(a.unidadId) || seccionesFiltro.includes(a.unidad?.id)),
        );
        if (!enSeccion) continue;
      }
      if (rolesFiltro.length > 0) {
        const conRol = m.asignaciones?.some(
          (a: any) =>
            a.activo !== false &&
            (rolesFiltro.includes(a.rolId) || rolesFiltro.includes(a.rol?.id)),
        );
        if (!conRol) continue;
      }
      if (chipActivo === 'PASE_SUGERIDO' && !candidatosIds.has(m.id)) continue;
      const cam = calcularCamada(m.fechaNacimiento);
      if (cam !== null) {
        mapa.set(cam, (mapa.get(cam) || 0) + 1);
      }
    }
    return Array.from(mapa.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([anio, total]) => ({ anio, total }));
  }, [miembros, seccionesFiltro, rolesFiltro, chipActivo, candidatosIds]);

  const gruposCamadaPase = useMemo(() => {
    const grupos = new Map<
      string,
      {
        key: string;
        camada: number;
        edadAlCorte: number;
        unidadActual: string;
        ramaSugeridaNombre: string;
        tipo: string;
        requiereAlcanceGlobal: boolean;
        unidadesDestino: Array<{ id: number; nombre: string }>;
        miembros: any[];
      }
    >();

    for (const c of candidatosPase) {
      const cam = c.camada ?? calcularCamada(c.usuario?.fechaNacimiento) ?? 0;
      const key = `${c.unidadActual?.id || 0}-${cam}`;
      if (!grupos.has(key)) {
        grupos.set(key, {
          key,
          camada: cam,
          edadAlCorte: c.edad,
          unidadActual: c.unidadActual?.nombre || 'Rama',
          ramaSugeridaNombre:
            c.tipo === 'PROGRESION' ? c.ramaSugerida?.nombre || 'Siguiente Rama' : 'Educador / apoyo',
          tipo: c.tipo,
          requiereAlcanceGlobal: Boolean(c.requiereAlcanceGlobal),
          unidadesDestino: c.unidadesDestino || [],
          miembros: [],
        });
      }
      grupos.get(key)!.miembros.push(c);
    }

    return Array.from(grupos.values()).sort((a, b) => a.camada - b.camada);
  }, [candidatosPase]);

  const handleEjecutarPaseCamada = async (grupo: {
    key: string;
    camada: number;
    ramaSugeridaNombre: string;
    tipo: string;
    requiereAlcanceGlobal: boolean;
    unidadesDestino: Array<{ id: number; nombre: string }>;
    miembros: any[];
  }) => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para ejecutar el pase por camada.', 'advertencia');
      return;
    }
    if (ejecutandoCamadaKey) return;
    if (!puedeEjecutarEgreso && (grupo.tipo === 'EGRESO' || grupo.requiereAlcanceGlobal)) {
      mostrarToast('El pase a Educador solo puede realizarlo un usuario con alcance global.', 'error');
      return;
    }
    const elegibles = grupo.miembros.filter((m) => !m.solicitudPendiente);
    if (elegibles.length === 0) {
      mostrarToast(
        'Todos los integrantes de esta camada ya tienen una solicitud pendiente.',
        'error',
      );
      return;
    }
    const destinoId =
      destinoPorCamada[grupo.key] ||
      grupo.unidadesDestino?.[0]?.id ||
      (puedeEjecutarEgreso
        ? unidades.find(
            (u) =>
              u.tipo === 'SIN_RAMA_APOYO' ||
              u.nombre?.toLowerCase().includes('sin rama') ||
              u.nombre?.toLowerCase().includes('apoyo'),
          )?.id
        : undefined);

    if (!destinoId) {
      mostrarToast('Seleccioná una sección de destino para ejecutar el pase.', 'error');
      return;
    }

    setEjecutandoCamadaKey(grupo.key);
    try {
      const res = await api.post('/pases/lote', {
        pases: elegibles.map((c) => ({
          asignacionOrigenId: c.asignacionId,
          unidadDestinoId: Number(destinoId),
        })),
      });
      const destNombre =
        grupo.unidadesDestino.find((u) => u.id === Number(destinoId))?.nombre ||
        grupo.ramaSugeridaNombre;
      const pendientes = res.data?.pendientesAprobacion ?? 0;
      const directos = res.data?.ejecutadosDirectos ?? elegibles.length;
      if (pendientes > 0 && directos === 0) {
        mostrarToast(
          `Se enviaron ${pendientes} solicitud(es) de pase hacia ${destNombre} para confirmación de la sección receptora.`,
        );
      } else {
        mostrarToast(
          `Camada ${grupo.camada} (${elegibles.length} miembro${elegibles.length === 1 ? '' : 's'}) pasó a ${destNombre}.`,
        );
      }
      invalidarPendientesPases(queryClient);
      await cargarDatos(true);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo ejecutar el pase de la camada.'), 'error');
    } finally {
      setEjecutandoCamadaKey(null);
    }
  };

  const conteos = useMemo(() => {
    const activos = miembros.filter((m) => m.activo);
    return {
      todos: activos.length,
      faltaFicha: activos.filter(
        (m) => entregasPorUsuario.get(m.id)?.estado !== 'VALIDADO_FISICAMENTE',
      ).length,
      conDeuda: activos.filter((m) => calcularDeudaMiembro(m) > 0).length,
      conAlertaMedica: activos.filter((m) => alertasPorUsuario.get(m.id)?.tieneAlertas).length,
      bajas: miembros.filter((m) => !m.activo).length,
    };
  }, [miembros, entregasPorUsuario, alertasPorUsuario]);

  const obtenerUrlListaLimpia = useCallback(
    () =>
      construirUrlLista(
        '/miembros',
        searchParams,
        { q: busqueda.trim() || null },
        ['miembro', 'tab'],
      ),
    [searchParams, busqueda],
  );

  // Mantener visible en escritorio la fila del miembro seleccionado (p. ej. tras recargar la página).
  useEffect(() => {
    if (miembroDrawerId === null || typeof document === 'undefined') return;
    const fila = document.querySelector<HTMLElement>(`tr[data-miembro-id="${miembroDrawerId}"]`);
    fila?.scrollIntoView({ block: 'nearest' });
  }, [miembroDrawerId, miembrosFiltrados.length]);

  // En escritorio (md+) abre Drawer (persistido en ?miembro=); en móvil (< md) navega a /miembros/:id
  const abrirMiembro = useCallback(
    (id: number, tab: TabExpediente = 'datos') => {
      const esEscritorio =
        typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches;
      if (esEscritorio) {
        const yaAbierto = miembroDrawerId !== null;
        actualizarSearchParams(
          setSearchParams,
          {
            q: busqueda.trim() || null,
            miembro: String(id),
            tab: tab === 'datos' ? null : tab,
          },
          {
            replace: yaAbierto,
            state: yaAbierto ? location.state : { fromMiembrosList: true },
          },
        );
      } else {
        navigate(`/miembros/${id}?tab=${tab}`, {
          state: crearEstadoRetornoLista(obtenerUrlListaLimpia(), 'Miembros'),
        });
      }
    },
    [
      miembroDrawerId,
      setSearchParams,
      busqueda,
      location.state,
      navigate,
      obtenerUrlListaLimpia,
    ],
  );

  const seleccionarMiembroEnDrawer = useCallback(
    (id: number) => {
      actualizarSearchParams(
        setSearchParams,
        { miembro: String(id) },
        { replace: true, state: location.state },
      );
    },
    [setSearchParams, location.state],
  );

  const cambiarTabDrawer = useCallback(
    (tab: TabExpediente) => {
      actualizarSearchParams(
        setSearchParams,
        { tab: tab === 'datos' ? null : tab },
        { replace: true, state: location.state },
      );
    },
    [setSearchParams, location.state],
  );

  const cerrarDrawerMiembro = useCallback(() => {
    if ((location.state as { fromMiembrosList?: boolean } | null)?.fromMiembrosList) {
      navigate(-1);
      return;
    }
    actualizarSearchParams(
      setSearchParams,
      { miembro: null, tab: null },
      { replace: true },
    );
  }, [location.state, navigate, setSearchParams]);

  const abrirMiembroCompleto = useCallback(
    (id: number, tab: TabExpediente) => {
      navigate(`/miembros/${id}?tab=${tab}`, {
        state: crearEstadoRetornoLista(obtenerUrlListaLimpia(), 'Miembros'),
      });
    },
    [navigate, obtenerUrlListaLimpia],
  );

  // Las columnas de salud y finanzas solo se exportan con el permiso correspondiente:
  // el archivo sale de la app y no puede llevar datos que el usuario no ve en pantalla.
  const prepararColumnasPadron = (): ColumnaExportacion<any>[] => [
    { header: 'Apellido', formatear: (m) => m.apellido || '' },
    { header: 'Nombre', formatear: (m) => m.nombre || '' },
    { header: 'DNI', formatear: (m) => m.dni || '' },
    {
      header: 'Fecha nacimiento',
      formatear: (m) => (m.fechaNacimiento ? formatearFecha(m.fechaNacimiento) : ''),
    },
    { header: 'Edad', formatear: (m) => calcularEdad(m.fechaNacimiento) ?? '' },
    { header: 'Camada', formatear: (m) => calcularCamada(m.fechaNacimiento) ?? '' },
    {
      header: 'Rama / sección',
      formatear: (m) => obtenerConfigRama(m, unidades).nombre || '',
    },
    {
      header: 'Rol / función',
      formatear: (m) => {
        const asig = obtenerRolPrincipal(m) ?? m.asignaciones?.[0];
        return asig?.rol?.nombre || (typeof asig?.rol === 'string' ? asig.rol : '') || '';
      },
    },
    { header: 'Estado', formatear: (m) => (m.activo ? 'Activo' : 'Baja') },
    {
      header: 'Teléfono',
      formatear: (m) => m.telefonoContacto || m.datosFijosJson?.protagonista_telefono || '',
    },
    { header: 'Email', formatear: (m) => m.emailContacto || '' },
    { header: 'Domicilio', formatear: (m) => m.datosFijosJson?.domicilio || '' },
    {
      header: 'Familia',
      formatear: (m) => formatearNombreFamilia(m.grupoFamiliar?.nombreFamilia) || '',
    },
    ...(puedeVerFichas ? columnasFichaPadron() : []),
    ...(puedeVerCuotas ? columnasCuotasPadron() : []),
  ];

  const columnasFichaPadron = (): ColumnaExportacion<any>[] => [
    {
      header: 'Ficha médica',
      formatear: (m) => {
        const entrega = entregasPorUsuario.get(m.id);
        if (entrega?.estado === 'VALIDADO_FISICAMENTE') return 'Validada Físicamente';
        if (entrega) return 'Completada / Pendiente';
        return 'Sin Entregar';
      },
    },
    {
      header: 'Régimen alimentario',
      formatear: (m) => {
        const info = alertasPorUsuario.get(m.id);
        if (!info) return '';
        return [...info.dietasLabels, info.dietaDetalle].filter(Boolean).join(' — ');
      },
    },
    {
      header: 'Alertas médicas',
      formatear: (m) => alertasPorUsuario.get(m.id)?.resumenAlertas || '',
    },
  ];

  const columnasCuotasPadron = (): ColumnaExportacion<any>[] => [
    { header: 'Saldo a Favor ($)', formatear: (m) => Number(m.saldoAFavor || 0) },
    { header: 'Deuda Cuotas ($)', formatear: (m) => calcularDeudaMiembro(m) },
  ];

  const handleExportarPadronExcel = async () => {
    if (miembrosFiltrados.length === 0) {
      mostrarToast('No hay miembros para exportar con los filtros seleccionados.', 'error');
      return;
    }
    const fechaHoy = obtenerHoyLocalISO();
    await exportarAExcel({
      nombreArchivo: `Padron_Grupo_Juan_XXIII_${fechaHoy}`,
      nombreHoja: 'Padrón',
      columnas: prepararColumnasPadron(),
      filas: miembrosFiltrados,
      resumenSuperior: [
        { etiqueta: 'Grupo', valor: 'Grupo Scout Juan XXIII' },
        { etiqueta: 'Reporte', valor: 'Padrón de miembros' },
        { etiqueta: 'Ciclo', valor: String(cicloAnio) },
        { etiqueta: 'Fecha de emisión', valor: formatearFecha(new Date().toISOString()) },
        { etiqueta: 'Total de registros', valor: miembrosFiltrados.length },
      ],
    });
    mostrarToast('Padrón exportado exitosamente a Excel.');
  };

  const handleExportarPadronCSV = () => {
    if (miembrosFiltrados.length === 0) {
      mostrarToast('No hay miembros para exportar con los filtros seleccionados.', 'error');
      return;
    }
    const fechaHoy = obtenerHoyLocalISO();
    exportarACSV({
      nombreArchivo: `Padron_Grupo_Juan_XXIII_${fechaHoy}`,
      columnas: prepararColumnasPadron(),
      filas: miembrosFiltrados,
      resumenSuperior: [
        { etiqueta: 'Grupo', valor: 'Grupo Scout Juan XXIII' },
        { etiqueta: 'Reporte', valor: 'Padrón de miembros' },
        { etiqueta: 'Ciclo', valor: String(cicloAnio) },
        { etiqueta: 'Fecha de emisión', valor: formatearFecha(new Date().toISOString()) },
        { etiqueta: 'Total de registros', valor: miembrosFiltrados.length },
      ],
    });
    mostrarToast('Padrón exportado exitosamente a CSV.');
  };

  interface FilaAfiliacionCruzDelSur {
    id: number;
    dni: string;
    apellido: string;
    nombre: string;
    fechaNacimiento: string;
    fechaIngreso: string;
    tipoMiembro: string;
    activo: boolean;
    rama: string;
    unidad: string;
    rol: string;
    familia: string;
    email: string;
    telefono: string;
    domicilio: string;
    estadoLegajo: string | null;
    obraSocial: string;
    obraSocialAfiliado: string;
    telEmergencia1: string;
    telEmergencia2: string;
    escolaridadInstitucion: string;
    escolaridadGrado: string;
    religion: string;
    madreNombre: string;
    madreDni: string;
    madreTelefono: string;
    madreEmail: string;
    padreNombre: string;
    padreDni: string;
    padreTelefono: string;
    padreEmail: string;
    tutorNombre: string;
    tutorDni: string;
    tutorTelefono: string;
    tutorEmail: string;
  }

  const formatearEstadoLegajoAfiliacion = (estado: string | null): string => {
    switch (estado) {
      case 'VALIDADO_FISICAMENTE':
        return 'Validado físicamente';
      case 'PENDIENTE_FIRMA_FISICA':
        return 'Pendiente firma física';
      case 'DESACTUALIZADO_REQUIERE_REIMPRESION':
        return 'Requiere reimpresión';
      case 'BORRADOR':
        return 'Borrador';
      case 'SIN_ENTREGAR':
        return 'Sin entregar';
      default:
        return '';
    }
  };

  const handleExportarCruzDelSur = async (formato: 'excel' | 'csv') => {
    if (!isOnline) {
      mostrarToast(
        'Sin conexión. Conectate para descargar la planilla de afiliación Cruz del Sur.',
        'advertencia',
      );
      return;
    }
    if (miembrosFiltrados.length === 0) {
      mostrarToast('No hay miembros para exportar con los filtros seleccionados.', 'error');
      return;
    }

    let data: {
      cicloAnio: number;
      incluyeDatosLegajo: boolean;
      items: FilaAfiliacionCruzDelSur[];
    };
    try {
      const res = await api.get('/miembros/exportar-afiliacion', {
        params: {
          cicloAnio,
          unidadId: seccionesFiltro.length === 1 ? seccionesFiltro[0] : undefined,
          incluirInactivos: chipActivo === 'BAJAS' ? true : undefined,
        },
      });
      data = res.data;
    } catch (err) {
      mostrarToast(
        esErrorOffline(err)
          ? 'Sin conexión. Conectate para descargar la planilla de afiliación Cruz del Sur.'
          : traducirErrorAmigable(err),
        'error',
      );
      return;
    }

    const hayFiltrosActivos =
      busqueda.trim().length > 0 || totalFiltrosAvanzados > 0 || chipActivo !== 'TODOS';
    const idsVisibles = hayFiltrosActivos
      ? new Set(miembrosFiltrados.map((m) => m.id))
      : null;
    const filas = idsVisibles
      ? data.items.filter((item) => idsVisibles.has(item.id))
      : data.items;

    if (filas.length === 0) {
      mostrarToast('No hay miembros para exportar con los filtros seleccionados.', 'error');
      return;
    }

    const columnas: ColumnaExportacion<FilaAfiliacionCruzDelSur>[] = [
      { header: 'Rama', clave: 'rama', ancho: 14 },
      { header: 'Sección / Unidad', clave: 'unidad', ancho: 24 },
      { header: 'Rol', clave: 'rol', ancho: 18 },
      {
        header: 'Tipo',
        formatear: (f) => (f.tipoMiembro === 'EDUCADOR' ? 'Educador / Adulto' : 'Protagonista'),
        ancho: 18,
      },
      { header: 'Estado', formatear: (f) => (f.activo ? 'Activo' : 'Baja'), ancho: 10 },
      { header: 'Apellido', clave: 'apellido', ancho: 18 },
      { header: 'Nombre', clave: 'nombre', ancho: 18 },
      { header: 'DNI', clave: 'dni', ancho: 14 },
      {
        header: 'Fecha de nacimiento',
        formatear: (f) => (f.fechaNacimiento ? formatearFecha(f.fechaNacimiento) : ''),
        ancho: 18,
      },
      {
        header: 'Edad',
        formatear: (f) => (f.fechaNacimiento ? (calcularEdad(f.fechaNacimiento) ?? '') : ''),
        ancho: 8,
      },
      {
        header: 'Fecha de ingreso',
        formatear: (f) => (f.fechaIngreso ? formatearFecha(f.fechaIngreso) : ''),
        ancho: 16,
      },
      {
        header: 'Familia',
        formatear: (f) => formatearNombreFamilia(f.familia) || '',
        ancho: 20,
      },
      { header: 'Teléfono', clave: 'telefono', ancho: 18 },
      { header: 'Email', clave: 'email', ancho: 26 },
      { header: 'Domicilio', clave: 'domicilio', ancho: 30 },
      ...(data.incluyeDatosLegajo
        ? ([
            {
              header: 'Estado legajo',
              formatear: (f) => formatearEstadoLegajoAfiliacion(f.estadoLegajo),
              ancho: 22,
            },
            { header: 'Obra social', clave: 'obraSocial', ancho: 22 },
            { header: 'N° afiliado obra social', clave: 'obraSocialAfiliado', ancho: 22 },
            { header: 'Tel. emergencia 1', clave: 'telEmergencia1', ancho: 18 },
            { header: 'Tel. emergencia 2', clave: 'telEmergencia2', ancho: 18 },
            { header: 'Escolaridad / Ocupación', clave: 'escolaridadInstitucion', ancho: 26 },
            { header: 'Grado / Año', clave: 'escolaridadGrado', ancho: 14 },
            { header: 'Religión', clave: 'religion', ancho: 14 },
            { header: 'Madre — Apellido y Nombre', clave: 'madreNombre', ancho: 26 },
            { header: 'Madre — DNI', clave: 'madreDni', ancho: 14 },
            { header: 'Madre — Teléfono', clave: 'madreTelefono', ancho: 18 },
            { header: 'Madre — Email', clave: 'madreEmail', ancho: 26 },
            { header: 'Padre — Apellido y Nombre', clave: 'padreNombre', ancho: 26 },
            { header: 'Padre — DNI', clave: 'padreDni', ancho: 14 },
            { header: 'Padre — Teléfono', clave: 'padreTelefono', ancho: 18 },
            { header: 'Padre — Email', clave: 'padreEmail', ancho: 26 },
            { header: 'Tutor — Apellido y Nombre', clave: 'tutorNombre', ancho: 26 },
            { header: 'Tutor — DNI', clave: 'tutorDni', ancho: 14 },
            { header: 'Tutor — Teléfono', clave: 'tutorTelefono', ancho: 18 },
            { header: 'Tutor — Email', clave: 'tutorEmail', ancho: 26 },
          ] as ColumnaExportacion<FilaAfiliacionCruzDelSur>[])
        : []),
    ];

    const fechaHoy = obtenerHoyLocalISO();
    const opciones = {
      nombreArchivo: `Afiliacion_Cruz_del_Sur_${data.cicloAnio}_${fechaHoy}`,
      nombreHoja: `Cruz del Sur ${data.cicloAnio}`,
      columnas,
      filas,
      resumenSuperior: [
        { etiqueta: 'Grupo', valor: 'Grupo Scout Juan XXIII' },
        { etiqueta: 'Reporte', valor: 'Planilla de afiliación (Cruz del Sur)' },
        { etiqueta: 'Ciclo', valor: String(data.cicloAnio) },
        { etiqueta: 'Fecha de emisión', valor: formatearFecha(new Date().toISOString()) },
        { etiqueta: 'Total de registros', valor: filas.length },
      ],
    };

    if (formato === 'excel') {
      await exportarAExcel(opciones);
      mostrarToast('Planilla Cruz del Sur exportada a Excel.');
    } else {
      exportarACSV(opciones);
      mostrarToast('Planilla Cruz del Sur exportada a CSV.');
    }
  };

  const accionesSecundarias = [
    (caps.canViewEventos || caps.canSellEventos || caps.canCobrar) && {
      key: 'eventos',
      texto: 'Eventos',
      titulo: 'Ver eventos económicos y ventas de recaudación de la rama',
      icono: <ShoppingBag className="w-4 h-4 text-brand shrink-0" />,
      onClick: () => navigate('/eventos'),
    },
    // B7-09: el escáner QR queda en la barra superior y en el botón central del celular.
    puedeVerFichas && {
      key: 'familias',
      texto: 'Familias',
      titulo: 'Ver familias voluntarias y oficios',
      icono: <HeartHandshake className="w-4 h-4 text-rose-500 shrink-0" />,
      onClick: () => void handleAbrirFamiliasVoluntarias(),
    },
  ].filter(Boolean) as {
    key: string;
    texto: string;
    titulo: string;
    icono: React.ReactNode;
    onClick: () => void;
  }[];

  const abrirImportar = () => {
    if (!isOnline) {
      mostrarToast('Sin conexión. Conectate para importar miembros.', 'advertencia');
      return;
    }
    setModalImportarAbierto(true);
  };

  // Celular: las acciones secundarias e Importar van al menú "Más" para que la cabecera entre en una fila.
  const accionesMenuMovil = [
    ...accionesSecundarias,
    ...(caps.canCreateMiembros && !esHistorico
      ? [
          {
            key: 'importar',
            texto: 'Importar miembros',
            titulo: 'Importar miembros desde hoja de cálculo Excel o CSV',
            icono: <Upload className="w-4 h-4 text-brand shrink-0" />,
            onClick: abrirImportar,
          },
        ]
      : []),
  ];
  const agruparAccionesEnMovil = accionesMenuMovil.length > 0;

  // El título refleja el alcance real: un Jefe de Rama o una unidad elegida no es "todo el grupo".
  const tituloPadron =
    caps.esGlobal && activeUnitId === 'ALL'
      ? 'Padrón del grupo'
      : `Padrón · ${obtenerNombreUnidadActiva(activeUnitId, caps, unidades, 'Tus unidades')}`;

  return (
    <div className="s-zona-tactil s-anim-view space-y-3 sm:space-y-4">
      {dialogoConfirmacion}
      {/* Cabecera Compacta */}
      <div className="flex flex-col @5xl/main:flex-row @5xl/main:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-ink tracking-tight min-w-0">
            {tituloPadron}
          </h1>
          <span className="px-3 py-0.5 rounded-full text-[13px] font-extrabold bg-brand/10 text-brand border border-brand/30 shrink-0">
            {miembrosFiltrados.length}
          </span>
        </div>

        {/* Acciones principales */}
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-2">
          {accionesSecundarias.map((accion) => (
            <button
              key={accion.key}
              type="button"
              onClick={accion.onClick}
              title={accion.titulo}
              className={`${
                agruparAccionesEnMovil ? 'hidden sm:inline-flex' : 'inline-flex'
              } s-btn-sec min-h-[44px] px-3.5 rounded-xl text-[13px] sm:text-sm items-center justify-center gap-2 whitespace-nowrap`}
            >
              {accion.icono}
              <span>{accion.texto}</span>
            </button>
          ))}

          {agruparAccionesEnMovil && (
            <div className="relative sm:hidden">
              <button
                type="button"
                onClick={() => {
                  setMenuAccionesAbierto(!menuAccionesAbierto);
                  setMenuSeccionesAbierto(false);
                  setMenuRolesAbierto(false);
                  setMenuCamadasAbierto(false);
                }}
                aria-expanded={menuAccionesAbierto}
                aria-haspopup="menu"
                aria-label="Más acciones"
                title="Más acciones"
                className="s-btn-sec min-w-11 min-h-11 px-2.5 rounded-xl flex items-center justify-center"
              >
                <Ellipsis className="w-5 h-5 shrink-0" />
              </button>

              {menuAccionesAbierto && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setMenuAccionesAbierto(false)} />
                  <div
                    role="menu"
                    ref={menuAccionesRef}
                    onKeyDown={onKeyDownMenuAcciones}
                    className="absolute left-0 top-full mt-1.5 z-30 w-64 max-w-[calc(100vw-2rem)] bg-surface border border-rule rounded-2xl shadow-md p-1.5 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
                  >
                    {accionesMenuMovil.map((accion) => (
                      <button
                        key={accion.key}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMenuAccionesAbierto(false);
                          accion.onClick();
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-ink hover:bg-paper-2 text-left cursor-pointer"
                      >
                        {accion.icono}
                        <span>{accion.texto}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <BotonExportar
            size="md"
            disabled={miembrosFiltrados.length === 0}
            tituloSeccionPrincipal="Padrón filtrado"
            onExportarExcel={handleExportarPadronExcel}
            onExportarCSV={handleExportarPadronCSV}
            seccionesExtra={[
              {
                titulo: 'Afiliación Cruz del Sur',
                items: [
                  {
                    id: 'cruz-del-sur-excel',
                    etiqueta: 'Cruz del Sur (.xlsx)',
                    descripcion: 'Padrón + datos de legajo por rama',
                    formato: 'excel',
                    onClick: () => handleExportarCruzDelSur('excel'),
                  },
                  {
                    id: 'cruz-del-sur-csv',
                    etiqueta: 'Cruz del Sur (.csv)',
                    descripcion: 'Formato plano UTF-8 por rama',
                    formato: 'csv',
                    onClick: () => handleExportarCruzDelSur('csv'),
                  },
                ],
              },
            ]}
            tituloTooltip="Exportar padrón o planilla de afiliación Cruz del Sur"
          />

          {caps.canCreateMiembros && !esHistorico && (
            <button
              type="button"
              onClick={abrirImportar}
              className="s-btn-sec hidden sm:inline-flex min-h-[44px] px-3.5 rounded-xl text-sm items-center justify-center gap-2 whitespace-nowrap"
              title="Importar miembros desde hoja de cálculo Excel o CSV"
            >
              <Upload className="w-4 h-4 text-brand shrink-0" />
              <span>Importar</span>
            </button>
          )}

          {caps.canCreateMiembros && !esHistorico && (
            <button
              type="button"
              onClick={() => {
                if (!isOnline) {
                  mostrarToast('Sin conexión. Conectate para registrar un miembro.', 'advertencia');
                  return;
                }
                setModalAltaAbierto(true);
              }}
              className="s-btn-brand flex-1 sm:flex-initial min-h-[44px] px-4 rounded-xl text-[13px] sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>
                Nuevo<span className="hidden min-[400px]:inline sm:inline"> miembro</span>
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Buscador Único en Vivo y Botón de Filtros Móvil */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search className="w-[18px] h-[18px] text-ink-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            aria-label="Buscar por nombre, apellido, DNI, familia, sección o rol" placeholder="Buscar miembro..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            onBlur={onBlurBusqueda}
            className="s-input w-full min-h-[46px] pl-11 pr-10 py-2.5 rounded-2xl text-base sm:text-[15px] [&::-webkit-search-cancel-button]:hidden"
          />
          {busqueda && (
            <button
              type="button"
              onClick={() => setBusqueda('')}
              aria-label="Limpiar búsqueda"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (mostrarFiltrosMovil) {
              setMenuSeccionesAbierto(false);
              setMenuRolesAbierto(false);
              setMenuCamadasAbierto(false);
            }
            setMostrarFiltrosMovil(!mostrarFiltrosMovil);
          }}
          aria-expanded={mostrarFiltrosMovil}
          aria-controls="panel-filtros-avanzados"
          aria-label={mostrarFiltrosMovil ? 'Ocultar filtros' : 'Desplegar filtros'}
          className={`sm:hidden min-h-[46px] px-4 rounded-2xl border flex items-center gap-2 text-sm font-bold transition cursor-pointer shrink-0 ${
            totalFiltrosAvanzados > 0 || mostrarFiltrosMovil
              ? 'border-brand bg-brand/10 text-brand'
              : 'border-rule bg-surface text-ink hover:bg-paper-2'
          }`}
        >
          <Filter className="w-4 h-4 shrink-0" />
          <span>Filtros</span>
          {totalFiltrosAvanzados > 0 && (
            <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-brand text-brand-contrast text-xs font-extrabold flex items-center justify-center">
              {totalFiltrosAvanzados}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform ${
              mostrarFiltrosMovil ? 'rotate-180 text-brand' : 'text-ink-muted'
            }`}
          />
        </button>
      </div>

      {/* Filtros Primarios: Sección, Rol y Camada */}
      <div
        id="panel-filtros-avanzados"
        className={`${
          mostrarFiltrosMovil ? 'block' : 'hidden'
        } sm:block bg-surface sm:bg-transparent p-3 sm:p-0 rounded-2xl border border-rule sm:border-0 space-y-2.5`}
      >
        <div className="flex sm:hidden items-center justify-between pb-2 border-b border-rule">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-brand" />
            <span className="text-sm font-extrabold text-ink">Filtros y orden</span>
          </div>
          <div className="flex items-center gap-3">
            {totalFiltrosAvanzados > 0 && (
              <button
                type="button"
                onClick={limpiarFiltrosAvanzados}
                className="text-[13px] font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Limpiar
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuSeccionesAbierto(false);
                setMenuRolesAbierto(false);
                setMenuCamadasAbierto(false);
                setMostrarFiltrosMovil(false);
              }}
              className="text-[13px] font-bold text-brand hover:underline cursor-pointer"
            >
              Listo
            </button>
          </div>
        </div>

        <div className={`grid grid-cols-1 sm:grid-cols-2 ${unidadesVisibles.length > 1 ? 'lg:grid-cols-3' : ''} gap-2.5`}>
          {/* Selector de Sección (solo si tiene más de 1 unidad visible) */}
          {unidadesVisibles.length > 1 && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuSeccionesAbierto(!menuSeccionesAbierto);
                setMenuRolesAbierto(false);
                setMenuCamadasAbierto(false);
                setMenuAccionesAbierto(false);
              }}
              aria-expanded={menuSeccionesAbierto}
              aria-label="Filtrar por secciones operativas"
              className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-sm font-semibold transition cursor-pointer ${
                seccionesFiltro.length > 0
                  ? 'border-brand/50 bg-brand/10 text-brand'
                  : 'border-rule bg-surface text-ink hover:border-brand'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <GitBranch className="w-4 h-4 text-brand shrink-0" />
                <span className="truncate">{textoBotonSecciones}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {seccionesFiltro.length > 0 && (
                  <span className="min-w-[22px] h-5.5 px-1.5 rounded-full bg-brand text-brand-contrast text-xs font-extrabold flex items-center justify-center">
                    {seccionesFiltro.length}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-ink-muted transition-transform ${
                    menuSeccionesAbierto ? 'rotate-180 text-brand' : ''
                  }`}
                />
              </div>
            </button>

            {menuSeccionesAbierto && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuSeccionesAbierto(false)} />
                <div className="absolute left-0 right-0 sm:right-auto sm:w-80 top-full mt-1.5 z-30 bg-surface border border-rule rounded-2xl shadow-md p-3.5 space-y-2 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
                    <span className="font-bold text-[13px] text-ink">
                      Secciones ({unidadesVisibles.length})
                    </span>
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setSeccionesFiltro(unidadesVisibles.map((u) => u.id))}
                        className="text-brand hover:underline cursor-pointer"
                      >
                        Marcar todas
                      </button>
                      <span className="text-ink-muted opacity-40">•</span>
                      <button
                        type="button"
                        onClick={() => setSeccionesFiltro([])}
                        className="text-ink-muted hover:underline cursor-pointer"
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>

                  <label className="min-h-[42px] px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 hover:bg-paper-2 cursor-pointer select-none transition">
                    <input
                      type="checkbox"
                      checked={seccionesFiltro.length === 0}
                      onChange={() => setSeccionesFiltro([])}
                      className="w-4 h-4 rounded accent-[var(--color-brand)] cursor-pointer shrink-0"
                    />
                    <span className="text-[13px] font-bold text-ink">Todas las secciones</span>
                  </label>

                  <div className="max-h-56 overflow-y-auto space-y-0.5 divide-y divide-rule pr-1">
                    {unidadesVisibles.map((u) => {
                      const estaMarcada = seccionesFiltro.includes(u.id);
                      const cant = conteoPorUnidad.get(u.id) || 0;
                      return (
                        <label
                          key={u.id}
                          className="min-h-[42px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-paper-2 cursor-pointer select-none transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={estaMarcada}
                              onChange={() => toggleSeccion(u.id)}
                              className="w-4 h-4 rounded accent-[var(--color-brand)] cursor-pointer shrink-0"
                            />
                            <span className="text-[13px] font-medium text-ink truncate">
                              {u.nombre}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-ink-muted shrink-0">
                            {cant}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setMenuSeccionesAbierto(false)}
                    className="s-btn-brand w-full min-h-[40px] py-2 rounded-xl text-[13px]"
                  >
                    Listo
                  </button>
                </div>
              </>
            )}
          </div>
          )}

          {/* Selector de Rol */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setMenuRolesAbierto(!menuRolesAbierto);
                setMenuSeccionesAbierto(false);
                setMenuCamadasAbierto(false);
                setMenuAccionesAbierto(false);
              }}
              aria-expanded={menuRolesAbierto}
              aria-label="Filtrar por roles"
              className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-sm font-semibold transition cursor-pointer ${
                rolesFiltro.length > 0
                  ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200'
                  : 'border-rule bg-surface text-ink hover:border-brand'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate">{textoBotonRoles}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {rolesFiltro.length > 0 && (
                  <span className="min-w-[22px] h-5.5 px-1.5 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                    {rolesFiltro.length}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-ink-muted transition-transform ${
                    menuRolesAbierto ? 'rotate-180 text-indigo-600' : ''
                  }`}
                />
              </div>
            </button>

            {menuRolesAbierto && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuRolesAbierto(false)} />
                <div className="absolute left-0 right-0 sm:right-auto sm:w-80 top-full mt-1.5 z-30 bg-surface border border-rule rounded-2xl shadow-md p-3.5 space-y-2 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
                    <span className="font-bold text-[13px] text-ink">
                      Roles ({rolesVisibles.length})
                    </span>
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setRolesFiltro(rolesVisibles.map((r) => r.id))}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                      >
                        Marcar todos
                      </button>
                      <span className="text-ink-muted opacity-40">•</span>
                      <button
                        type="button"
                        onClick={() => setRolesFiltro([])}
                        className="text-ink-muted hover:underline cursor-pointer"
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>

                  <label className="min-h-[42px] px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 hover:bg-paper-2 cursor-pointer select-none transition">
                    <input
                      type="checkbox"
                      checked={rolesFiltro.length === 0}
                      onChange={() => setRolesFiltro([])}
                      className="w-4 h-4 rounded accent-indigo-600 cursor-pointer shrink-0"
                    />
                    <span className="text-[13px] font-bold text-ink">Todos los roles</span>
                  </label>

                  <div className="max-h-56 overflow-y-auto space-y-0.5 divide-y divide-rule pr-1">
                    {rolesVisibles.map((r) => {
                      const estaMarcado = rolesFiltro.includes(r.id);
                      const cant = conteoPorRol.get(r.id) || 0;
                      return (
                        <label
                          key={r.id}
                          className="min-h-[42px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-paper-2 cursor-pointer select-none transition"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={estaMarcado}
                              onChange={() => toggleRol(r.id)}
                              className="w-4 h-4 rounded accent-indigo-600 cursor-pointer shrink-0"
                            />
                            <span className="text-[13px] font-medium text-ink truncate">
                              {r.nombre}
                            </span>
                          </div>
                          <span className="text-xs font-bold text-ink-muted shrink-0">
                            {cant}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => setMenuRolesAbierto(false)}
                    className="w-full min-h-[40px] py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[13px] transition cursor-pointer"
                  >
                    Listo
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Selector de Camada */}
          <div className="relative sm:col-span-2 lg:col-span-1">
            <button
              type="button"
              onClick={() => {
                setMenuCamadasAbierto(!menuCamadasAbierto);
                setMenuSeccionesAbierto(false);
                setMenuRolesAbierto(false);
                setMenuAccionesAbierto(false);
              }}
              aria-expanded={menuCamadasAbierto}
              aria-label="Filtrar por camadas"
              className={`w-full min-h-[46px] px-3.5 py-2 rounded-xl border flex items-center justify-between gap-2 text-sm font-semibold transition cursor-pointer ${
                camadasFiltro.length > 0
                  ? 'border-brand/50 bg-brand/10 text-brand'
                  : 'border-rule bg-surface text-ink hover:border-brand'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <Calendar className="w-4 h-4 text-brand shrink-0" />
                <span className="truncate">{textoBotonCamadas}</span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {camadasFiltro.length > 0 && (
                  <span className="min-w-[22px] h-5.5 px-1.5 rounded-full bg-brand text-brand-contrast text-xs font-bold flex items-center justify-center">
                    {camadasFiltro.length}
                  </span>
                )}
                <ChevronDown
                  className={`w-4 h-4 text-ink-muted transition-transform ${
                    menuCamadasAbierto ? 'rotate-180 text-brand' : ''
                  }`}
                />
              </div>
            </button>

            {menuCamadasAbierto && (
              <>
                <div className="fixed inset-0 z-20" onClick={() => setMenuCamadasAbierto(false)} />
                <div className="absolute left-0 right-0 sm:right-auto sm:w-80 top-full mt-1.5 z-30 bg-surface border border-rule rounded-2xl shadow-md p-3.5 space-y-2 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-rule">
                    <span className="font-bold text-[13px] text-ink">
                      Camadas ({camadasDisponibles.length})
                    </span>
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setCamadasFiltro(camadasDisponibles.map((c) => c.anio))}
                        className="text-brand hover:underline cursor-pointer"
                      >
                        Marcar todas
                      </button>
                      <span className="text-ink-muted opacity-40">•</span>
                      <button
                        type="button"
                        onClick={() => setCamadasFiltro([])}
                        className="text-ink-muted hover:underline cursor-pointer"
                      >
                        Desmarcar
                      </button>
                    </div>
                  </div>

                  <label className="min-h-[42px] px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 hover:bg-paper-2 cursor-pointer select-none transition">
                    <input
                      type="checkbox"
                      checked={camadasFiltro.length === 0}
                      onChange={() => setCamadasFiltro([])}
                      className="w-4 h-4 rounded accent-[var(--color-brand)] cursor-pointer shrink-0"
                    />
                    <span className="text-[13px] font-bold text-ink">Todas las camadas</span>
                  </label>

                  <div className="max-h-56 overflow-y-auto space-y-0.5 divide-y divide-rule pr-1">
                    {camadasDisponibles.length === 0 ? (
                      <p className="text-[13px] text-ink-muted py-3 text-center">
                        No hay camadas para los filtros seleccionados
                      </p>
                    ) : (
                      camadasDisponibles.map((c) => {
                        const estaMarcada = camadasFiltro.includes(c.anio);
                        return (
                          <label
                            key={c.anio}
                            className="min-h-[42px] px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 hover:bg-paper-2 cursor-pointer select-none transition"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={estaMarcada}
                                onChange={() => toggleCamada(c.anio)}
                                className="w-4 h-4 rounded accent-[var(--color-brand)] cursor-pointer shrink-0"
                              />
                              <span className="text-[13px] font-medium text-ink truncate">
                                Camada {c.anio}
                              </span>
                            </div>
                            <span className="text-xs font-bold text-ink-muted shrink-0">
                              {c.total}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setMenuCamadasAbierto(false)}
                    className="s-btn-brand w-full min-h-[40px] py-2 rounded-xl text-[13px]"
                  >
                    Listo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Ordenamiento móvil */}
        <div className="pt-2.5 border-t border-rule space-y-2 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
              <ArrowUpDown className="w-4 h-4 text-brand shrink-0" />
              <span>Ordenar miembros por</span>
            </div>
            <span className="text-xs font-semibold text-ink-muted truncate">
              {obtenerTextoDireccion(campoOrden, direccionOrden)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <select
                value={campoOrden}
                onChange={(e) => actualizarOrden(e.target.value as CampoOrden, 'asc')}
                aria-label="Criterio de ordenamiento"
                className="s-input w-full min-h-[46px] px-3.5 py-2 rounded-xl text-sm font-semibold cursor-pointer"
              >
                <option value="seccion">Sección y rol (orden de edades)</option>
                <option value="miembro">Nombre y apellido</option>
                <option value="edad">Edad / fecha de nacimiento</option>
                <option value="ficha">Estado de ficha médica</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() =>
                actualizarOrden(campoOrden, direccionOrden === 'asc' ? 'desc' : 'asc')
              }
              title={
                direccionOrden === 'asc'
                  ? 'Cambiar a orden descendente'
                  : 'Cambiar a orden ascendente'
              }
              aria-label={`Sentido actual: ${obtenerTextoDireccion(campoOrden, direccionOrden)}. Tocar para alternar.`}
              className="s-btn-sec min-h-[46px] px-3.5 rounded-xl text-[13px] flex items-center gap-1.5 shrink-0"
            >
              {direccionOrden === 'asc' ? (
                <ArrowUp className="w-4 h-4 text-brand shrink-0" />
              ) : (
                <ArrowDown className="w-4 h-4 text-brand shrink-0" />
              )}
              <span>{direccionOrden === 'asc' ? 'Asc' : 'Desc'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Pills de Filtros Activos */}
      {(seccionesFiltro.length > 0 || rolesFiltro.length > 0 || camadasFiltro.length > 0) && (
        <div className="flex items-center gap-2 flex-wrap pt-0.5">
          <span className="text-[13px] font-semibold text-ink-muted mr-1">Filtros activos:</span>
          {seccionesFiltro.map((id) => {
            const u = unidades.find((item) => item.id === id);
            if (!u) return null;
            return (
              <span
                key={`sec-tag-${id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-brand/10 text-brand border border-brand/30"
              >
                <GitBranch className="w-3.5 h-3.5 text-brand shrink-0" />
                <span>{u.nombre}</span>
                <button
                  type="button"
                  onClick={() => setSeccionesFiltro((prev) => prev.filter((x) => x !== id))}
                  className="hover:bg-brand/20 min-w-[32px] min-h-[32px] -my-1.5 -mr-2 inline-flex items-center justify-center rounded-lg cursor-pointer"
                  aria-label={`Quitar filtro ${u.nombre}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            );
          })}
          {rolesFiltro.map((id) => {
            const r = roles.find((item) => item.id === id);
            if (!r) return null;
            return (
              <span
                key={`rol-tag-${id}`}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-indigo-100 dark:bg-indigo-950/70 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800"
              >
                <Shield className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>{r.nombre}</span>
                <button
                  type="button"
                  onClick={() => setRolesFiltro((prev) => prev.filter((x) => x !== id))}
                  className="hover:bg-indigo-200 dark:hover:bg-indigo-900 min-w-[32px] min-h-[32px] -my-1.5 -mr-2 inline-flex items-center justify-center rounded-lg cursor-pointer"
                  aria-label={`Quitar filtro ${r.nombre}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            );
          })}
          {camadasFiltro.map((anio) => (
            <span
              key={`camada-tag-${anio}`}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-brand/10 text-brand border border-brand/30"
            >
              <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
              <span>Camada {anio}</span>
              <button
                type="button"
                onClick={() => setCamadasFiltro((prev) => prev.filter((x) => x !== anio))}
                className="hover:bg-brand/20 min-w-[32px] min-h-[32px] -my-1.5 -mr-2 inline-flex items-center justify-center rounded-lg cursor-pointer"
                aria-label={`Quitar filtro Camada ${anio}`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={limpiarFiltrosAvanzados}
            className="text-[13px] font-bold text-rose-600 dark:text-rose-400 hover:underline px-1.5 py-0.5 cursor-pointer ml-0.5"
          >
            Limpiar
          </button>
        </div>
      )}

      {/* Barra de Chips Táctiles de Estado Operativo */}
      <div
        role="group"
        aria-label="Filtros rápidos del padrón"
        className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar s-fade-edge -mx-3 px-3 sm:mx-0 sm:px-0 sm:flex-wrap"
      >
        <button
          type="button"
          onClick={() => seleccionarChip('TODOS')}
          aria-pressed={chipActivo === 'TODOS'}
          className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap transition cursor-pointer border ${
            chipActivo === 'TODOS'
              ? 'bg-brand text-brand-contrast border-brand font-extrabold'
              : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
          }`}
        >
          Todos ({conteos.todos})
        </button>

        {puedeVerFichas && (
          <button
            type="button"
            onClick={() => seleccionarChip(chipActivo === 'FALTA_FICHA' ? 'TODOS' : 'FALTA_FICHA')}
            aria-pressed={chipActivo === 'FALTA_FICHA'}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer border ${
              chipActivo === 'FALTA_FICHA'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-surface text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 hover:bg-paper-2'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            <span>Falta ficha ({conteos.faltaFicha})</span>
          </button>
        )}

        {puedeVerCuotas && conteos.conDeuda > 0 && (
          <button
            type="button"
            onClick={() => seleccionarChip(chipActivo === 'CON_DEUDA' ? 'TODOS' : 'CON_DEUDA')}
            aria-pressed={chipActivo === 'CON_DEUDA'}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer border ${
              chipActivo === 'CON_DEUDA'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-surface text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 hover:bg-paper-2'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>Con deuda ({conteos.conDeuda})</span>
          </button>
        )}

        {puedeVerFichas && (conteos.conAlertaMedica > 0 || chipActivo === 'ALERTA_MEDICA') && (
          <button
            type="button"
            onClick={() =>
              seleccionarChip(chipActivo === 'ALERTA_MEDICA' ? 'TODOS' : 'ALERTA_MEDICA')
            }
            aria-pressed={chipActivo === 'ALERTA_MEDICA'}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer border ${
              chipActivo === 'ALERTA_MEDICA'
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-surface text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 hover:bg-paper-2'
            }`}
          >
            <HeartPulse className="w-4 h-4" />
            <span>Alerta médica ({conteos.conAlertaMedica})</span>
          </button>
        )}

        {puedeVerPases && (candidatosPase.length > 0 || chipActivo === 'PASE_SUGERIDO') && (
          <button
            type="button"
            onClick={() =>
              seleccionarChip(chipActivo === 'PASE_SUGERIDO' ? 'TODOS' : 'PASE_SUGERIDO')
            }
            aria-pressed={chipActivo === 'PASE_SUGERIDO'}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer border ${
              chipActivo === 'PASE_SUGERIDO'
                ? 'bg-brand text-brand-contrast border-brand font-extrabold'
                : 'bg-brand/10 text-brand border-brand/30 hover:bg-brand/15'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Pases por camada ({candidatosPase.length})</span>
          </button>
        )}

        {(conteos.bajas > 0 || chipActivo === 'BAJAS') && (
          <button
            type="button"
            onClick={() => seleccionarChip(chipActivo === 'BAJAS' ? 'TODOS' : 'BAJAS')}
            aria-pressed={chipActivo === 'BAJAS'}
            className={`min-h-[42px] px-4 py-1.5 rounded-full text-[13px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer border ${
              chipActivo === 'BAJAS'
                ? 'bg-ink text-surface border-ink'
                : 'bg-surface text-ink-muted border-rule hover:bg-paper-2'
            }`}
          >
            <UserX className="w-4 h-4" />
            <span>Bajas ({conteos.bajas})</span>
          </button>
        )}
      </div>

      {/* Sub-filtros de alerta médica / alimentación */}
      {chipActivo === 'ALERTA_MEDICA' && (
        <div className="flex flex-wrap items-center gap-2 s-card rounded-2xl px-4 py-2.5">
          <span className="text-xs font-black uppercase tracking-wider text-ink-muted mr-1">
            Categoría médica:
          </span>
          {(
            [
              { id: 'TODAS', label: 'Todas las alertas' },
              { id: 'DIETA', label: 'Régimen / dieta' },
              { id: 'ALERGIA', label: 'Alergias' },
              { id: 'MEDICACION', label: 'Medicación / crónicas' },
              { id: 'RESTRICCION', label: 'Restricciones / CUD' },
            ] as const
          ).map((sf) => (
            <button
              key={sf.id}
              type="button"
              onClick={() => setSubFiltroMedico(sf.id)}
              aria-pressed={subFiltroMedico === sf.id}
              className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition cursor-pointer ${
                subFiltroMedico === sf.id
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-paper-2 text-ink-2 border-rule hover:bg-paper-3'
              }`}
            >
              {sf.label}
            </button>
          ))}
        </div>
      )}

      {/* Solicitudes de pase pendientes entre secciones */}
      {puedeVerPases &&
        solicitudesPase.length > 0 &&
        (chipActivo === 'PASE_SUGERIDO' || solicitudesPase.some((s) => s.puedeAprobar)) && (
          <PanelSolicitudesPase
            solicitudes={solicitudesPase}
            puedeEjecutar={puedeEjecutarPases}
            onResuelto={() => cargarDatos(true)}
            onToast={notificarToastChild}
            onAbrirMiembro={(id) => abrirMiembro(id, 'datos')}
          />
        )}

      {/* Panel de Pase en Lote por Camada */}
      {puedeVerPases && chipActivo === 'PASE_SUGERIDO' && gruposCamadaPase.length > 0 && (
        <div className="bg-brand/10 border border-brand/30 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-extrabold text-brand flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-brand" />
                <span>Sugerencias de pase por camada</span>
              </h2>
              <p className="text-[13px] text-ink-muted mt-0.5">
                Podés pasar a toda una camada junta eligiendo la sección de destino, o revisar
                miembro por miembro abajo.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {gruposCamadaPase.map((g) => {
              const destinoActual =
                destinoPorCamada[g.key] ?? g.unidadesDestino?.[0]?.id ?? '';
              const ejecutando = ejecutandoCamadaKey === g.key;
              return (
                <div
                  key={g.key}
                  className="s-card rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-lg bg-brand/15 text-brand font-black text-xs">
                          Camada {g.camada}
                        </span>
                        <span className="text-sm font-bold text-ink">
                          {g.unidadActual} → {g.ramaSugeridaNombre}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted mt-1">
                        {g.miembros.length}{' '}
                        {g.miembros.length === 1 ? 'integrante' : 'integrantes'} • Cumplen{' '}
                        {g.edadAlCorte} años
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    {g.unidadesDestino.length > 1 && (
                      <select
                        value={destinoActual}
                        onChange={(e) =>
                          setDestinoPorCamada((prev) => ({
                            ...prev,
                            [g.key]: Number(e.target.value),
                          }))
                        }
                        className="s-input min-h-[42px] px-3 py-1.5 rounded-xl text-[13px] font-bold flex-1"
                      >
                        {g.unidadesDestino.map((u) => (
                          <option key={u.id} value={u.id}>
                            Destino: {u.nombre}
                          </option>
                        ))}
                      </select>
                    )}

                    {puedeEjecutarPases ? (
                      !puedeEjecutarEgreso && (g.tipo === 'EGRESO' || g.requiereAlcanceGlobal) ? (
                        <span className="text-[13px] font-bold text-amber-700 dark:text-amber-300 px-2">
                          Requiere alcance global
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            Boolean(ejecutandoCamadaKey) ||
                            g.miembros.every((m) => Boolean(m.solicitudPendiente))
                          }
                          onClick={() => {
                            const n = g.miembros.filter((m) => !m.solicitudPendiente).length;
                            pedirConfirmacion(
                              {
                                titulo: 'Ejecutar pase de camada',
                                mensaje: (
                                  <>
                                    ¿Pasar la camada {g.camada} de <strong>{g.unidadActual}</strong> a la sección elegida?
                                  </>
                                ),
                                impacto: `Se moverán ${n} ${n === 1 ? 'integrante' : 'integrantes'}. Cada pase queda registrado en el historial; para revertirlo hay que hacer otro pase.`,
                                textoConfirmar: 'Ejecutar pase',
                                peligroso: false,
                              },
                              () => handleEjecutarPaseCamada(g),
                            );
                          }}
                          className="s-btn-brand min-h-[42px] px-4 py-2 rounded-xl text-[13px] flex items-center justify-center gap-1.5 disabled:opacity-50"
                        >
                          {ejecutando ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <ArrowRightLeft className="w-4 h-4" />
                          )}
                          <span>
                            {g.miembros.every((m) => Boolean(m.solicitudPendiente))
                              ? `Camada ${g.camada} con solicitud pendiente`
                              : `Pasar Camada ${g.camada} (${
                                  g.miembros.filter((m) => !m.solicitudPendiente).length
                                })`}
                          </span>
                        </button>
                      )
                    ) : (
                      <span className="text-[13px] text-brand font-semibold px-2">
                        Sugerencia de pase por edad
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Listado Principal */}
      {cargando ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-surface border border-rule animate-pulse p-4 flex items-center gap-3"
            >
              <div className="w-12 h-12 rounded-2xl bg-paper-3 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-44 bg-paper-3 rounded" />
                <div className="h-3.5 w-32 bg-paper-2 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : errorCarga && miembros.length === 0 ? (
        <div
          role="alert"
          className="s-card rounded-2xl border-rose-200 dark:border-rose-900/60 p-10 text-center space-y-3"
        >
          <CloudOff className="w-10 h-10 text-rose-500 opacity-70 mx-auto" />
          <p className="text-base font-bold text-ink">{errorCarga}</p>
          <p className="text-sm text-ink-muted">Revisá tu conexión e intentá de nuevo.</p>
          <button
            type="button"
            onClick={() => void cargarDatos(false)}
            className="s-btn-brand min-h-[44px] px-5 py-2.5 rounded-xl text-sm inline-flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reintentar</span>
          </button>
        </div>
      ) : miembrosFiltrados.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-ink-muted opacity-40 mx-auto" />
          {(() => {
            const hayFiltros = Boolean(
              busqueda ||
                chipActivo !== 'TODOS' ||
                seccionesFiltro.length > 0 ||
                rolesFiltro.length > 0 ||
                camadasFiltro.length > 0,
            );
            if (hayFiltros || miembros.length > 0) {
              return <p className="text-base font-bold text-ink">No encontramos personas con este filtro</p>;
            }
            // Padrón vacío (sin filtros): ofrecer el alta directamente.
            return (
              <>
                <p className="text-base font-bold text-ink">Todavía no hay miembros en el padrón</p>
                {caps.canCreateMiembros && !esHistorico && (
                  <Button
                    type="button"
                    onClick={() => {
                      if (!isOnline) {
                        mostrarToast('Sin conexión. Conectate para registrar un miembro.', 'advertencia');
                        return;
                      }
                      setModalAltaAbierto(true);
                    }}
                    leftIcon={<UserPlus className="w-4 h-4" />}
                  >
                    Nuevo miembro
                  </Button>
                )}
              </>
            );
          })()}
          {(busqueda ||
            chipActivo !== 'TODOS' ||
            seccionesFiltro.length > 0 ||
            rolesFiltro.length > 0 ||
            camadasFiltro.length > 0) && (
            <Button
              type="button"
              variant="secondary"
              onClick={limpiarTodosLosFiltros}
            >
              Mostrar todos
            </Button>
          )}
        </div>
      ) : (
        <>
          {(busqueda || chipActivo !== 'TODOS' || totalFiltrosAvanzados > 0) && (
            <div className="flex items-center justify-between gap-2 px-1 text-xs font-semibold text-ink-muted">
              <span className="s-tabular">
                Mostrando <strong className="text-ink">{miembrosFiltrados.length}</strong> de{' '}
                <strong className="text-ink">
                  {chipActivo === 'BAJAS' ? conteos.bajas : conteos.todos}
                </strong>{' '}
                miembros
              </span>
              <button
                type="button"
                onClick={limpiarTodosLosFiltros}
                className="text-xs font-bold text-brand hover:underline cursor-pointer"
              >
                Ver todos
              </button>
            </div>
          )}

          {/* Contenido angosto (< @min-[64rem]/main, mide el área de contenido y no la pantalla): tarjetas */}
          <div className="grid grid-cols-1 @2xl/main:grid-cols-2 gap-2.5 sm:gap-3 @min-[64rem]/main:hidden">
            {miembrosFiltrados.map((m) => (
              <MiembroCard
                key={m.id}
                miembro={m}
                unidades={unidades}
                entrega={entregasPorUsuario.get(m.id)}
                tienePaseSugerido={puedeVerPases && candidatosIds.has(m.id)}
                validandoDirecto={validandoId === entregasPorUsuario.get(m.id)?.id}
                onAbrirDetalle={(tab) => abrirMiembroCompleto(m.id, tab)}
                onValidarFichaDirecto={handleValidarFichaDirecto}
              />
            ))}
          </div>

          {/* Contenido ancho (@min-[64rem]/main+): Tabla limpia que abre DrawerMiembro. Columnas fijas para que
              todas las filas midan lo mismo: los textos largos se cortan con "…" y se leen al pasar el mouse. */}
          <div className="@container/padron hidden @min-[64rem]/main:block s-card rounded-2xl overflow-x-clip">
            <table className="w-full table-fixed text-left text-sm text-ink-2">
              <colgroup>
                <col />
                <col className="w-[22%] @6xl/padron:w-[23%]" />
                <col className="w-[112px]" />
                <col className="w-[124px]" />
                <col className="w-[316px] @6xl/padron:w-[412px]" />
              </colgroup>
              <thead className="bg-paper-2 border-b border-rule text-ink font-semibold text-xs uppercase tracking-wide sticky top-[64px] z-20">
                <tr>
                  <th
                    aria-sort={campoOrden === 'miembro' ? (direccionOrden === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className="py-0 px-0 hover:bg-surface transition select-none rounded-tl-2xl"
                  >
                    <button
                      type="button"
                      onClick={() => handleOrdenar('miembro')}
                      className="flex items-center w-full py-4 px-4 text-left uppercase tracking-wide font-semibold cursor-pointer"
                    >
                      <span>Nombre y familia</span>
                      {renderIconoOrden('miembro')}
                    </button>
                  </th>
                  <th
                    aria-sort={campoOrden === 'seccion' ? (direccionOrden === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className="py-0 px-0 hover:bg-surface transition select-none"
                  >
                    <button
                      type="button"
                      onClick={() => handleOrdenar('seccion')}
                      className="flex items-center w-full py-4 px-4 text-left uppercase tracking-wide font-semibold cursor-pointer"
                    >
                      <span>Sección y rol</span>
                      {renderIconoOrden('seccion')}
                    </button>
                  </th>
                  <th
                    aria-sort={campoOrden === 'edad' ? (direccionOrden === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className="py-0 px-0 hover:bg-surface transition select-none"
                  >
                    <button
                      type="button"
                      onClick={() => handleOrdenar('edad')}
                      className="flex items-center w-full py-4 px-4 text-left uppercase tracking-wide font-semibold cursor-pointer"
                    >
                      <span>Edad / camada</span>
                      {renderIconoOrden('edad')}
                    </button>
                  </th>
                  <th
                    aria-sort={campoOrden === 'ficha' ? (direccionOrden === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className="py-0 px-0 hover:bg-surface transition select-none"
                  >
                    <button
                      type="button"
                      onClick={() => handleOrdenar('ficha')}
                      className="flex items-center w-full py-4 px-4 text-left uppercase tracking-wide font-semibold cursor-pointer"
                    >
                      <span>Ficha {cicloAnio}</span>
                      {renderIconoOrden('ficha')}
                    </button>
                  </th>
                  <th className="py-4 px-4 text-right rounded-tr-2xl">Acciones rápidas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {miembrosFiltrados.map((m) => {
                  const asig = obtenerRolPrincipal(m) ?? m.asignaciones?.[0];
                  const entrega = entregasPorUsuario.get(m.id);
                  const infoMed = alertasPorUsuario.get(m.id);
                  const tienePase = candidatosIds.has(m.id);
                  const cfg = obtenerConfigRama(m, unidades);
                  const edad = calcularEdad(m.fechaNacimiento);
                  const estadoKey = entrega?.estado || 'SIN_FICHA';
                  const cfgFicha = ESTADO_FICHA_CONFIG[estadoKey] || ESTADO_FICHA_CONFIG.SIN_FICHA;
                  const esPendienteFirma = entrega?.estado === 'PENDIENTE_FIRMA_FISICA';
                  const deudaMiembro = calcularDeudaMiembro(m);
                  const estaSeleccionado = miembroDrawerId === m.id;

                  return (
                    <tr
                      key={m.id}
                      data-miembro-id={m.id}
                      tabIndex={0}
                      aria-current={estaSeleccionado ? 'true' : undefined}
                      onClick={() => abrirMiembro(m.id, 'datos')}
                      onKeyDown={(e) => {
                        // Teclado: Enter/Espacio abre el expediente (solo si el foco está en la fila)
                        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          abrirMiembro(m.id, 'datos');
                        }
                      }}
                      className={`hover:bg-paper-2 transition border-l-4 cursor-pointer ${
                        !m.activo ? 'border-l-rule opacity-60' : cfg.borderClases
                      } ${estaSeleccionado ? 'bg-brand-soft/35 ring-1 ring-inset ring-brand/40' : ''}`}
                    >
                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <AvatarMiembro
                            miembro={m}
                            atenuada={!m.activo}
                            className="w-10 h-10 rounded-xl text-sm font-bold"
                            colorClases={!m.activo ? 'bg-paper-3 text-ink-muted' : cfg.avatarClases}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="font-bold text-ink text-[15px] truncate" title={`${m.apellido}, ${m.nombre}`}>
                                {m.apellido}, {m.nombre}
                              </span>
                              {!m.activo && (
                                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-paper-2 text-ink-muted border border-rule shrink-0">
                                  Baja
                                </span>
                              )}
                              {puedeVerFichas && infoMed?.tieneAlertas && (
                                <span
                                  title={infoMed.resumenAlertas || 'Posee alertas médicas'}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 shrink-0"
                                >
                                  <HeartPulse className="w-3.5 h-3.5" />
                                  <span>{infoMed.alertas.length}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-ink-muted flex items-center gap-2 min-w-0 mt-0.5">
                              <span className="whitespace-nowrap shrink-0">DNI {m.dni}</span>
                              {m.grupoFamiliar && (
                                <span className="truncate" title={formatearNombreFamilia(m.grupoFamiliar.nombreFamilia)}>
                                  • {formatearNombreFamilia(m.grupoFamiliar.nombreFamilia)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        {/* Unidad arriba y rol abajo siempre: todas las filas miden lo mismo aunque el nombre de la unidad sea largo. */}
                        <div className="flex flex-col items-start gap-1 min-w-0">
                          <span
                            title={asig?.unidad?.nombre || cfg.nombre}
                            className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full font-bold text-xs border whitespace-nowrap ${cfg.badgeClases}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dotColor}`} />
                            <span className="truncate">{asig?.unidad?.nombre || cfg.nombre}</span>
                          </span>
                          {asig?.rol?.nombre && (
                            <span
                              title={asig.rol.nombre}
                              className="max-w-full truncate text-xs font-semibold text-ink-2 bg-paper-2 px-2.5 py-0.5 rounded-full border border-rule whitespace-nowrap"
                            >
                              {asig.rol.nombre}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex flex-col gap-0.5 whitespace-nowrap">
                          <span className="font-semibold text-ink text-sm">
                            {edad !== null ? `${edad} años` : '—'}
                          </span>
                          {cfg.key !== 'adultos' && calcularCamada(m.fechaNacimiento) !== null && (
                            <span className="text-xs font-bold text-ink-muted">
                              Camada {calcularCamada(m.fechaNacimiento)}
                            </span>
                          )}
                        </div>
                      </td>

                      <td
                        className="py-4 px-4"
                        onClick={(e) => {
                          if (!puedeVerFichas) return;
                          e.stopPropagation();
                          abrirMiembro(m.id, 'ficha');
                        }}
                      >
                        {/* Sin permiso de legajos las entregas no se cargan: mostrar "Sin ficha"
                            para todos sería información falsa. */}
                        {!puedeVerFichas ? (
                          <span className="text-xs text-ink-muted" title="Sin acceso a legajos">
                            —
                          </span>
                        ) : (
                        <button
                          type="button"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer ${cfgFicha.badgeClass}`}
                        >
                          {entrega?.estado === 'VALIDADO_FISICAMENTE' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : esPendienteFirma ? (
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{cfgFicha.shortLabel}</span>
                        </button>
                        )}
                      </td>

                      <td className="py-4 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {/* Las acciones secundarias quedan en ícono si la tabla es angosta. La columna entra las acciones
                            habituales en una línea; el wrap solo actúa en el caso raro de cinco botones juntos. */}
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {esPendienteFirma &&
                            puedeValidarFisico &&
                            m.id !== usuarioActual?.id && (
                            <button
                              type="button"
                              disabled={Boolean(validandoId)}
                              onClick={() => void handleValidarFichaDirecto(entrega)}
                              className="s-btn-brand min-h-[38px] min-w-[38px] px-2.5 @6xl/padron:px-3 rounded-xl text-[13px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
                              title="Confirmar que entregó la ficha en papel firmada"
                              aria-label="Recibir ficha"
                            >
                              {validandoId === entrega.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                              ) : (
                                <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="hidden @6xl/padron:inline">Recibir ficha</span>
                            </button>
                          )}

                          {tienePase && puedeEjecutarPases && !esHistorico && (
                            <button
                              type="button"
                              onClick={() => abrirMiembro(m.id, 'pase')}
                              title="Pasar de rama"
                              aria-label="Pasar de rama"
                              className="s-btn-brand min-h-[38px] min-w-[38px] px-2.5 @6xl/padron:px-3 rounded-xl text-[13px] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Sparkles className="w-3.5 h-3.5 shrink-0" />
                              <span className="hidden @6xl/padron:inline">Pasar de rama</span>
                            </button>
                          )}

                          {puedeVerProgresion &&
                            puedeVerDatosDeMiembro(asignaciones, ['progresion.ver', 'progresion.editar'], m) &&
                            m.tipoMiembro !== 'EDUCADOR' &&
                            !esRolDeEducador(asig?.rol) &&
                            cfg.key !== 'adultos' && (
                            <button
                              type="button"
                              onClick={() => abrirMiembro(m.id, 'progresion')}
                              title="Ver o validar progresión"
                              aria-label="Ver o validar progresión"
                              className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-paper-2 hover:bg-surface text-ink inline-flex items-center justify-center transition cursor-pointer border border-rule shrink-0"
                            >
                              <Award className="w-4 h-4 text-brand shrink-0" />
                            </button>
                          )}

                          {puedeVerCuotas && (
                            <button
                              type="button"
                              onClick={() => abrirMiembro(m.id, 'cuotas')}
                              className={`min-h-[38px] px-3 rounded-xl font-bold text-[13px] inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                                deudaMiembro > 0
                                  ? 'bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950/80 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60'
                                  : 'bg-paper-2 hover:bg-surface text-ink border border-rule'
                              }`}
                            >
                              <CreditCard
                                className={`w-4 h-4 shrink-0 ${
                                  deudaMiembro > 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-brand'
                                }`}
                              />
                              <span>
                                {deudaMiembro > 0
                                  ? `Debe $${deudaMiembro.toLocaleString('es-AR')}`
                                  : 'Cuotas al día'}
                              </span>
                            </button>
                          )}

                          <BotonLlamarMiembro
                            miembro={m}
                            entrega={entrega}
                            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-paper-2 hover:bg-brand/10 text-ink-muted hover:text-brand inline-flex items-center justify-center gap-1 transition-colors cursor-pointer border border-rule"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Drawer en escritorio (con navegación Anterior/Siguiente sobre la lista filtrada) */}
      {(() => {
        const idxActual =
          miembroDrawerId !== null
            ? miembrosFiltrados.findIndex((m) => m.id === miembroDrawerId)
            : -1;
        return (
          <DrawerMiembro
            usuarioId={miembroDrawerId}
            tabInicial={tabInicialDrawer}
            posicionActual={idxActual >= 0 ? idxActual + 1 : undefined}
            totalLista={idxActual >= 0 ? miembrosFiltrados.length : undefined}
            manejarHistorial={false}
            onAnterior={
              idxActual > 0
                ? () => seleccionarMiembroEnDrawer(miembrosFiltrados[idxActual - 1].id)
                : undefined
            }
            onSiguiente={
              idxActual >= 0 && idxActual < miembrosFiltrados.length - 1
                ? () => seleccionarMiembroEnDrawer(miembrosFiltrados[idxActual + 1].id)
                : undefined
            }
            onTabChange={cambiarTabDrawer}
            onAbrirCompleto={abrirMiembroCompleto}
            onCerrar={cerrarDrawerMiembro}
            // El expediente ya confirma cada acción con su propio aviso: acá solo se refresca la lista.
            onActualizado={() => void cargarDatos(true)}
            onEliminado={(msg) => {
              void cargarDatos(true);
              mostrarToast(msg, 'exito');
            }}
            onClaveReseteada={(msg) => mostrarToast(msg, 'exito')}
          />
        );
      })()}

      {/* Alta de Miembro */}
      <Drawer
        abierto={modalAltaAbierto}
        onCerrar={() => setModalAltaAbierto(false)}
        titulo="Registrar nuevo miembro"
        subtitulo="Alta rápida e integración a grupo de hermanos"
        mode="sheet"
        maxWidthClass="sm:max-w-2xl"
      >
        <ModalAltaMiembro
          abierto={modalAltaAbierto}
          embedded={true}
          onCerrar={() => setModalAltaAbierto(false)}
          onCreado={() => {
            void cargarDatos(true);
            mostrarToast('Nueva persona registrada en el padrón.', 'exito');
          }}
          unidadesDisponibles={unidades}
          rolesDisponibles={roles}
        />
      </Drawer>

      {/* Importar Miembros desde Hoja de Cálculo */}
      <Drawer
        abierto={modalImportarAbierto}
        bloqueado={importacionEnCurso}
        onCerrar={() => setModalImportarAbierto(false)}
        titulo="Importar padrón desde hoja de cálculo"
        subtitulo="Soporta Excel (.xlsx) y CSV con vista previa"
        mode="sheet"
        maxWidthClass="sm:max-w-3xl"
      >
        <ModalImportarMiembros
          abierto={modalImportarAbierto}
          embedded={true}
          onOcupadoChange={setImportacionEnCurso}
          onCerrar={() => setModalImportarAbierto(false)}
          // El modal ya muestra el resumen (creados, actualizados, errores): sin toast que
          // diga "actualizado" aunque no se haya creado nada.
          onImportado={() => void cargarDatos(true)}
          unidadesDisponibles={unidades}
          rolesDisponibles={roles}
          miembrosExistentes={miembros}
        />
      </Drawer>

      {/* Drawer Familias Voluntarias */}
      <Drawer
        abierto={drawerFamiliasAbierto}
        onCerrar={() => setDrawerFamiliasAbierto(false)}
        titulo="Familias voluntarias y oficios"
        subtitulo={`Ofrecimientos declarados en fichas médicas del ciclo ${cicloAnio}`}
        mode="sheet"
        maxWidthClass="sm:max-w-2xl"
      >
        {cargandoVoluntarias ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-ink-muted">
            <Loader2 className="w-6 h-6 animate-spin text-brand" />
            <span className="text-sm font-semibold">Cargando familias voluntarias...</span>
          </div>
        ) : errorVoluntarias ? (
          <div role="alert" className="py-12 text-center space-y-3">
            <p className="text-sm sm:text-base font-semibold text-ink">{errorVoluntarias}</p>
            <button
              type="button"
              onClick={() => void handleAbrirFamiliasVoluntarias()}
              className="s-btn-sec min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : familiasVoluntarias.length === 0 ? (
          <div className="py-12 text-center text-ink-muted space-y-2">
            <HeartHandshake className="w-10 h-10 mx-auto opacity-40 text-rose-500" />
            <p className="text-sm sm:text-base font-semibold text-ink-2">
              Aún no hay familias voluntarias registradas este ciclo.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {familiasVoluntarias.map((col, idx) => (
              <div
                key={col.entregaId || idx}
                className="bg-paper-2 rounded-2xl p-4 sm:p-5 border border-rule space-y-3"
              >
                <div className="flex justify-between items-start gap-2.5">
                  <div className="min-w-0">
                    <h4 className="font-bold text-base text-ink truncate">{col.adulto?.nombre}</h4>
                    <p className="text-[13px] text-ink-muted mt-0.5">
                      {col.adulto?.profesion || 'Familiar'} • Familia de{' '}
                      <strong className="text-brand">
                        {col.protagonista?.nombre} {col.protagonista?.apellido}
                      </strong>{' '}
                      ({col.protagonista?.unidad})
                    </p>
                  </div>
                  {col.adulto?.telefono && col.adulto.telefono !== '-' && (
                    <a
                      href={`tel:${col.adulto.telefono}`}
                      className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-brand/10 text-brand border border-brand/30 font-bold text-[13px] flex items-center gap-1.5 shrink-0 hover:bg-brand/20 transition-colors"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Llamar</span>
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {col.areas?.cocinaCampamento && (
                    <span className="text-xs bg-brand/10 text-brand border border-brand/30 px-2.5 py-0.5 rounded-md flex items-center gap-1 font-medium">
                      <Utensils className="w-3.5 h-3.5" /> Cocina
                    </span>
                  )}
                  {col.areas?.campamento && (
                    <span className="text-xs bg-paper text-ink border border-rule px-2.5 py-0.5 rounded-md font-medium">
                      Apoyo en campamento
                    </span>
                  )}
                  {(col.areas?.transporte ||
                    col.areas?.camion ||
                    col.areas?.camioneta ||
                    col.areas?.colectivo) && (
                    <span className="text-xs bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 px-2.5 py-0.5 rounded-md flex items-center gap-1 font-medium">
                      <Truck className="w-3.5 h-3.5" /> Transporte
                    </span>
                  )}
                  {col.areas?.manoObra && (
                    <span className="text-xs bg-paper text-ink border border-rule px-2.5 py-0.5 rounded-md font-medium">
                      Mano de obra
                    </span>
                  )}
                  {col.areas?.donaciones && (
                    <span className="text-xs bg-paper text-ink border border-rule px-2.5 py-0.5 rounded-md font-medium">
                      Donaciones / materiales
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
    </div>
  );
};
