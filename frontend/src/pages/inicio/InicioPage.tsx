import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  CreditCard,
  FileText,
  HeartPulse,
  Package,
  Phone,
  Plus,
  Receipt,
  Repeat,
  Shield,
  Sparkles,
  Ticket,
  TrendingUp,
  User,
  UserPlus,
  Users,
  Wallet,
  WifiOff,
  DownloadCloud,
  UploadCloud,
  Loader2,
  ArrowLeft,
  Bell,
  Tent,
  MapPin,
  Cake,
  Calendar,
  CalendarOff,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useToastStore } from '../../store/toastStore';
import {
  useCapabilities,
  useActiveUnitStore,
  obtenerNombreUnidadActiva,
} from '../../core/capabilities';
import { useQrModalStore } from '../../core/qrModalStore';
import { useConfirmar } from '../../hooks/useConfirmar';
import { invalidarAvisosQueries } from '../../hooks/useAvisos';
import { useMisCampamentos } from '../../hooks/useCampamentos';
import {
  useComprobantesPendientes,
  useProgresionPendientes,
} from '../../hooks/usePendientesGestion';
import { obtenerMiAsistencia } from '../../services/asistencia.service';
import { marcarAvisoLeido, obtenerBandejaAvisos } from '../../services/avisos.service';
import { obtenerCalendario } from '../../services/calendario.service';
import { listarDocumentosEducador } from '../../services/documentosEducador.service';
import { listarEncuestas } from '../../services/encuestas.service';
import { obtenerResumenMiFamilia } from '../../services/familia.service';
import { listarPreinscripciones } from '../../services/preinscripciones.service';
import { PanelMiFamilia } from '../../components/familia/PanelMiFamilia';
import { ModalAvisarInasistencia } from '../../components/asistencia/ModalAvisarInasistencia';
import {
  ModalInformarTransferencia,
  type DatosInicialesTransferencia,
} from '../../components/tesoreria/ModalInformarTransferencia';
import { PRIORIDAD_AVISO_CONFIG } from '../../components/avisos/avisosUi';
import { BannerFotoPerfil } from '../../components/BannerFotoPerfil';
import { limpiarCacheApi } from '../../lib/offlineCache';
import { limpiarCacheBiblioteca } from '../../services/biblioteca.service';
import {
  limpiarSyncCampamento,
  listarBorradoresLegajoLocales,
  venceSyncCampamento,
  obtenerUltimoSyncCampamento,
  sincronizarBorradoresLegajoLocales,
  sincronizarParaCampamento,
  type CampamentoSyncResumen,
} from '../../core/offline/campamentoSync';
import {
  ESTADO_FICHA_CONFIG,
  formatearFechaHora,
  formatearFechaLargaUTC,
  formatearMoneda,
  obtenerHoyLocalISO,
  obtenerRolPrincipal,
  plantillasDelCicloMasReciente,
  seleccionarPlantillaPorMiembro,
  sumarDiasLocalISO,
  traducirErrorAmigable,
  type OpcionTelefonoContacto,
} from '../../lib/formatters';
import { separarDeuda } from '../../lib/cuotas';
import { extraerInfoMedicaMiembro } from '../../lib/alertasMedicas';
import { obtenerConfigRama } from '../../lib/ramaColors';
import { BotonLlamarMiembro } from '../../components/BotonLlamarMiembro';
import { Button, Drawer, KpiCard } from '../../components/ui';

interface ResumenBalance {
  resumen?: {
    totalIngresos?: number;
    totalEgresos?: number;
    resultadoNeto?: number;
    margenOperativoPorcentaje?: number;
  };
  disponibilidadActual?: {
    totalCaja?: number;
    totalBanco?: number;
    totalDisponible?: number;
  };
}

// Solo cuenta lo vencido: las cuotas que todavía no vencieron no son deuda (ver lib/cuotas).
const calcularDeudaMiembro = (m: any): number => separarDeuda(m?.cargos).vencida;

const formatearSyncFecha = (timestamp: number): string => {
  const fecha = new Date(timestamp);
  const ahora = new Date();
  const mismoDia =
    fecha.getDate() === ahora.getDate() &&
    fecha.getMonth() === ahora.getMonth() &&
    fecha.getFullYear() === ahora.getFullYear();
  const hora = fecha.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  if (mismoDia) return `Hoy ${hora} hs`;
  return `${fecha.toLocaleDateString('es-AR')} ${hora} hs`;
};

export const InicioPage: React.FC = () => {
  const usuario = useAuthStore((s) => s.usuario);
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const isOnline = useOfflineStore((s) => s.isOnline);
  const lastValidationAt = useQrModalStore((s) => s.lastValidationAt);
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const { cicloAnio: ciclo, esHistorico } = useCicloActivo();

  const queryClient = useQueryClient();
  const usuarioId = usuario?.id;
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  // Datos de Inicio con react-query: al volver a la pantalla se muestran al instante desde la
  // caché y se refrescan en segundo plano (antes se pedía todo de nuevo en cada visita y foco,
  // y un error se trataba como "sin datos").
  const opcionesInicio = { refetchOnMount: 'always' as const, refetchOnWindowFocus: true };

  // Estado personal
  const personalQuery = useQuery({
    queryKey: ['inicio-personal', usuarioId, ciclo],
    enabled: Boolean(usuarioId),
    ...opcionesInicio,
    queryFn: async () => {
      const [resCuenta, resPlantillasAnio] = await Promise.all([
        api.get(`/tesoreria/estado-cuenta/${usuarioId}`).catch(() => ({ data: null })),
        api.get(`/legajos/plantillas?cicloAnio=${ciclo}`).catch(() => ({ data: [] })),
      ]);
      let plantillas: any[] = Array.isArray(resPlantillasAnio.data) ? resPlantillasAnio.data : [];
      if (plantillas.length === 0) {
        const resTodas = await api.get('/legajos/plantillas').catch(() => ({ data: [] }));
        plantillas = plantillasDelCicloMasReciente(
          Array.isArray(resTodas.data) ? resTodas.data : [],
        );
      }
      const plantillaPropia =
        seleccionarPlantillaPorMiembro(plantillas, usuario, asignaciones) || plantillas[0] || null;
      let ultimaEntrega: any | null = null;
      if (plantillaPropia) {
        const resPrecarga = await api
          .get(
            `/legajos/miembro/${usuarioId}/plantilla/${plantillaPropia.id}/precarga?cicloAnio=${ciclo}`,
          )
          .catch(() => ({ data: null }));
        ultimaEntrega = resPrecarga.data?.ultimaEntrega ?? null;
      }
      return { estadoCuenta: (resCuenta.data ?? null) as any | null, ultimaEntrega };
    },
  });
  const miEstadoCuenta = personalQuery.data?.estadoCuenta ?? null;
  // true si la consulta de cuotas falló: no se puede afirmar "al día".
  const miCuentaError = personalQuery.isError || (personalQuery.isSuccess && miEstadoCuenta == null);
  const miUltimaEntrega = personalQuery.data?.ultimaEntrega ?? null;
  const cargandoPersonal = personalQuery.isPending;

  // Estado operativo de gestión (solo perfiles con alcance de unidad o global)
  const gestionHabilitada = Boolean(usuarioId) && !caps.esPropio;
  const miembrosQuery = useQuery({
    queryKey: ['inicio-miembros-activos', usuarioId, ciclo],
    enabled: gestionHabilitada && caps.canViewMiembros,
    ...opcionesInicio,
    queryFn: async (): Promise<any[]> => {
      const porPagina = 200;
      const sufijoCiclo = esHistorico ? `&cicloAnio=${ciclo}` : '&incluirInactivos=false';
      const primera = await api.get(`/miembros?pagina=1&porPagina=${porPagina}${sufijoCiclo}`);
      const primerosItems: any[] = Array.isArray(primera.data?.items) ? primera.data.items : [];
      const total = Number(primera.data?.total ?? primerosItems.length);
      const totalPaginas = Math.ceil(total / porPagina);
      if (totalPaginas <= 1) return primerosItems;
      const resto = await Promise.all(
        Array.from({ length: totalPaginas - 1 }, (_, i) =>
          api.get(`/miembros?pagina=${i + 2}&porPagina=${porPagina}${sufijoCiclo}`),
        ),
      );
      const acumulados = [...primerosItems];
      for (const r of resto) {
        if (Array.isArray(r.data?.items)) acumulados.push(...r.data.items);
      }
      return acumulados;
    },
  });
  const listaDe = (res: { data: unknown }) => (Array.isArray(res.data) ? (res.data as any[]) : []);
  const miFamiliaQuery = useQuery({
    queryKey: ['mi-familia-resumen', usuarioId, ciclo],
    enabled: Boolean(usuarioId),
    ...opcionesInicio,
    queryFn: () => obtenerResumenMiFamilia(ciclo),
  });
  const [modalTransferenciaFamilia, setModalTransferenciaFamilia] = useState<{
    abierto: boolean;
    datos: DatosInicialesTransferencia | null;
  }>({ abierto: false, datos: null });
  const [modalAvisarFaltaInicio, setModalAvisarFaltaInicio] = useState(false);

  const puedeVerLegajosGestion = useAuthStore((s) =>
    s.tienePermisoUnidadOGlobal(['legajos.ver', 'legajos.editar']),
  );

  const entregasQuery = useQuery({
    queryKey: ['legajos-entregas', usuarioId, ciclo],
    enabled: gestionHabilitada && puedeVerLegajosGestion,
    ...opcionesInicio,
    queryFn: async () => listaDe(await api.get(`/legajos/entregas?cicloAnio=${ciclo}`)),
  });
  const candidatosQuery = useQuery({
    queryKey: ['pases-candidatos', usuarioId],
    enabled: gestionHabilitada && caps.canViewPases,
    ...opcionesInicio,
    queryFn: async () => listaDe(await api.get('/pases/candidatos')),
  });
  const solicitudesQuery = useQuery({
    queryKey: ['pases-solicitudes', usuarioId],
    enabled: gestionHabilitada && caps.canViewPases,
    ...opcionesInicio,
    queryFn: async () => listaDe(await api.get('/pases/solicitudes')),
  });
  const balanceQuery = useQuery({
    queryKey: ['tesoreria-cuadro-resultados', usuarioId, ciclo, activeUnitId],
    enabled: gestionHabilitada && caps.canSeeBalance,
    ...opcionesInicio,
    queryFn: async () => {
      const qs = new URLSearchParams({ anio: String(ciclo) });
      if (activeUnitId !== 'ALL') qs.set('unidadId', String(activeUnitId));
      return ((await api.get(`/tesoreria/cuadro-resultados?${qs.toString()}`)).data ??
        null) as ResumenBalance | null;
    },
  });
  // Misma clave que el selector de unidad del AppShell: comparten la caché.
  const unidadesQuery = useQuery({
    queryKey: ['unidades-org', usuarioId],
    enabled: gestionHabilitada && caps.canViewOrganizacion,
    queryFn: async () => listaDe(await api.get('/organizacion/unidades')),
  });

  const miembros = useMemo(() => miembrosQuery.data ?? [], [miembrosQuery.data]);
  const entregas = useMemo(() => entregasQuery.data ?? [], [entregasQuery.data]);
  const candidatosPase = useMemo(() => candidatosQuery.data ?? [], [candidatosQuery.data]);
  const solicitudesPase = useMemo(() => solicitudesQuery.data ?? [], [solicitudesQuery.data]);
  const unidadesOrg = useMemo(() => unidadesQuery.data ?? [], [unidadesQuery.data]);
  const balanceData = balanceQuery.data ?? null;

  const avisosNoLeidosQuery = useQuery({
    queryKey: ['avisos-bandeja', usuarioId, 'inicio-no-leidos'],
    enabled: Boolean(usuarioId) && caps.canViewAvisos,
    ...opcionesInicio,
    queryFn: () => obtenerBandejaAvisos({ soloNoLeidos: true, porPagina: 3 }),
  });
  const avisosNoLeidosItems = avisosNoLeidosQuery.data?.items ?? [];
  const totalAvisosNoLeidos = avisosNoLeidosQuery.data?.noLeidos ?? avisosNoLeidosItems.length;
  const [marcandoAvisoId, setMarcandoAvisoId] = useState<number | null>(null);

  const misCampamentosQuery = useMisCampamentos();
  const campamentosPendientes = useMemo(
    () =>
      (misCampamentosQuery.data ?? []).filter(
        (c) =>
          c.estadoInscripcion === 'PENDIENTE' &&
          c.campamento.estado === 'PUBLICADO' &&
          !c.limiteVencido,
      ),
    [misCampamentosQuery.data],
  );

  const {
    puedeVer: puedeVerComprobantes,
    count: comprobantesPendientes,
    isLoading: cargandoComprobantes,
  } = useComprobantesPendientes();
  const {
    puedeVer: puedeVerProgresionPend,
    totalPendientes: progresionPendientesTotal,
    conPendientes: progresionConPendientes,
    isLoading: cargandoProgresionPend,
  } = useProgresionPendientes();

  const puedeAbrirCiclo =
    caps.canEditOrganizacion || caps.canManagePlantillas || caps.canGestionarPlanes;

  const encuestasInicioQuery = useQuery({
    queryKey: ['inicio-encuestas-pendientes', usuarioId],
    enabled: Boolean(usuarioId) && caps.canViewAvisos && isOnline && !esHistorico,
    staleTime: 60_000,
    retry: false,
    queryFn: () => listarEncuestas({ estado: 'ABIERTA' }),
  });

  const preinscripcionesInicioQuery = useQuery({
    queryKey: ['inicio-preinscripciones-nuevas', usuarioId],
    enabled:
      Boolean(usuarioId) && caps.canViewMiembros && !caps.esPropio && isOnline && !esHistorico,
    staleTime: 60_000,
    retry: false,
    queryFn: () => listarPreinscripciones({ estado: 'NUEVA' }),
  });

  const docsEducadoresInicioQuery = useQuery({
    queryKey: ['inicio-docs-educadores', usuarioId],
    enabled: Boolean(usuarioId) && puedeVerLegajosGestion && isOnline && !esHistorico,
    staleTime: 60_000,
    retry: false,
    queryFn: () => listarDocumentosEducador(),
  });

  const novedadesSugeridas = useMemo(() => {
    if (esHistorico) return [];
    const items: Array<{
      id: string;
      to: string;
      titulo: string;
      detalle: string;
      icon: React.ReactNode;
      tone: 'brand' | 'warn';
    }> = [];

    const encuestasSinVotar = (encuestasInicioQuery.data ?? []).filter(
      (e) => e.puedeVotar && e.misOpcionesIds.length === 0,
    ).length;
    if (encuestasSinVotar > 0) {
      items.push({
        id: 'encuestas',
        to: '/avisos?tab=encuestas',
        titulo:
          encuestasSinVotar === 1
            ? '1 encuesta abierta sin responder'
            : `${encuestasSinVotar} encuestas abiertas sin responder`,
        detalle: 'Elegí tu opción en Avisos → Encuestas.',
        icon: <BarChart3 className="w-4 h-4 text-brand shrink-0" />,
        tone: 'brand',
      });
    }

    const preNuevas = (preinscripcionesInicioQuery.data ?? []).length;
    if (preNuevas > 0) {
      items.push({
        id: 'preinscripciones',
        to: '/miembros?vista=preinscripciones',
        titulo:
          preNuevas === 1
            ? '1 nueva pre-inscripción recibida'
            : `${preNuevas} nuevas pre-inscripciones recibidas`,
        detalle: 'Revisalas en Miembros → Pre-inscripciones.',
        icon: <UserPlus className="w-4 h-4 text-brand shrink-0" />,
        tone: 'brand',
      });
    }

    const docsAlertas = (docsEducadoresInicioQuery.data ?? []).filter(
      (d) => d.estadoCalculado === 'VENCIDO' || d.estadoCalculado === 'POR_VENCER',
    ).length;
    if (docsAlertas > 0) {
      items.push({
        id: 'docs-educadores',
        to: '/legajos?tab=educadores',
        titulo:
          docsAlertas === 1
            ? '1 documento de educador vencido o por vencer'
            : `${docsAlertas} documentos de educadores vencidos o por vencer`,
        detalle: 'Revisalos en Legajos → Docs. educadores.',
        icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />,
        tone: 'warn',
      });
    }

    const mesActual = new Date().getMonth(); // 0=ene .. 11=dic
    if (puedeAbrirCiclo && (mesActual >= 9 || mesActual <= 2)) {
      items.push({
        id: 'apertura-ciclo',
        to: '/organizacion?tab=apertura',
        titulo: 'Asistente de apertura de ciclo disponible',
        detalle: 'Prepará pases, fichas médicas, cuotas y avisos desde un solo lugar.',
        icon: <Sparkles className="w-4 h-4 text-brand shrink-0" />,
        tone: 'brand',
      });
    }

    return items;
  }, [
    esHistorico,
    encuestasInicioQuery.data,
    preinscripcionesInicioQuery.data,
    docsEducadoresInicioQuery.data,
    puedeAbrirCiclo,
  ]);

  const esProtagonista = usuario?.tipoMiembro !== 'EDUCADOR';
  const miAsistenciaQuery = useQuery({
    queryKey: ['asistencia-mia', usuarioId, ciclo],
    enabled: Boolean(usuarioId) && esProtagonista && (caps.esPropio || !caps.canViewMiembros),
    staleTime: 60_000,
    queryFn: () => obtenerMiAsistencia(ciclo),
  });

  const hoyCalendario = obtenerHoyLocalISO();
  const hastaCalendario = sumarDiasLocalISO(14);
  const calendarioInicioQuery = useQuery({
    queryKey: ['inicio-calendario', usuarioId, hoyCalendario, activeUnitId],
    enabled: Boolean(usuarioId) && caps.canViewCalendario && !esHistorico,
    ...opcionesInicio,
    queryFn: () =>
      obtenerCalendario({
        desde: hoyCalendario,
        hasta: hastaCalendario,
        unidadId: activeUnitId !== 'ALL' ? activeUnitId : undefined,
      }),
  });
  const proximasActividades = useMemo(
    () => (calendarioInicioQuery.data?.items ?? []).slice(0, 4),
    [calendarioInicioQuery.data?.items],
  );

  const handleMarcarAvisoLeidoInicio = async (avisoId: number) => {
    setMarcandoAvisoId(avisoId);
    try {
      await marcarAvisoLeido(avisoId);
      await invalidarAvisosQueries(queryClient);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo marcar el aviso como leído.'), 'error');
    } finally {
      setMarcandoAvisoId(null);
    }
  };

  const consultasGestion = [
    { nombre: 'miembros', q: miembrosQuery },
    { nombre: 'legajos', q: entregasQuery },
    { nombre: 'pases sugeridos', q: candidatosQuery },
    { nombre: 'solicitudes de pase', q: solicitudesQuery },
    { nombre: 'balance', q: balanceQuery },
  ];
  // isLoading = primera carga en curso (las consultas deshabilitadas no cuentan).
  const cargandoGestion = gestionHabilitada && consultasGestion.some(({ q }) => q.isLoading);
  const fallosGestion = consultasGestion.filter(({ q }) => q.isError).map(({ nombre }) => nombre);

  const refrescarInicio = useCallback(() => {
    const prefijos = [
      'inicio-personal',
      'inicio-miembros-activos',
      'inicio-calendario',
      'legajos-entregas',
      'pases-candidatos',
      'pases-solicitudes',
      'tesoreria-cuadro-resultados',
      'comprobantes-gestion',
      'progresion-panel',
      'asistencia-mia',
      'avisos-bandeja',
      'avisos-no-leidos',
      'campamentos-mios',
    ];
    return queryClient.invalidateQueries({
      predicate: (query) => prefijos.includes(String(query.queryKey[0])),
    });
  }, [queryClient]);

  // Campamento offline sync
  const [ultimoSync, setUltimoSync] = useState<CampamentoSyncResumen | null>(() =>
    obtenerUltimoSyncCampamento(usuario?.id),
  );
  const [sincronizando, setSincronizando] = useState(false);
  const [progresoSync, setProgresoSync] = useState<{ mensaje: string; porcentaje: number } | null>(
    null,
  );
  // Con react-query para que el envío automático (useEnviarBorradoresLegajo) actualice el cartel.
  const borradoresQuery = useQuery({
    queryKey: ['borradores-legajo', usuarioId],
    enabled: Boolean(usuarioId),
    networkMode: 'always', // se leen del dispositivo, también sin señal
    staleTime: 0,
    queryFn: async () => (await listarBorradoresLegajoLocales(usuarioId)).length,
  });
  const borradoresPendientesCount = borradoresQuery.data ?? 0;
  const [sincronizandoBorradores, setSincronizandoBorradores] = useState(false);

  // Drawer de Alertas Médicas y sub-vista de teléfonos (máximo 1 overlay)
  const [drawerAlertasAbierto, setDrawerAlertasAbierto] = useState(false);
  const [telefonosEmergencia, setTelefonosEmergencia] = useState<{
    miembro: any;
    telefonos: OpcionTelefonoContacto[];
  } | null>(null);

  useEffect(() => {
    setUltimoSync(obtenerUltimoSyncCampamento(usuario?.id));
  }, [usuario?.id]);

  // Tras validar desde el escáner QR universal cambian legajos y estado personal.
  useEffect(() => {
    if (lastValidationAt > 0) {
      void queryClient.invalidateQueries({
        predicate: (query) => ['legajos-entregas', 'inicio-personal'].includes(String(query.queryKey[0])),
      });
    }
  }, [lastValidationAt, queryClient]);

  const activeUnitLabel = useMemo(
    () => obtenerNombreUnidadActiva(activeUnitId, caps, unidadesOrg),
    [activeUnitId, caps, unidadesOrg],
  );

  const miembrosEnFoco = useMemo(() => {
    const activos = miembros.filter((m) => m.activo !== false);
    if (activeUnitId === 'ALL') return activos;
    return activos.filter((m) =>
      (m.asignaciones || []).some(
        (a: any) => a.activo !== false && Number(a.unidadId ?? a.unidad?.id) === activeUnitId,
      ),
    );
  }, [miembros, activeUnitId]);

  const entregasPorUsuario = useMemo(() => {
    const mapa = new Map<number, any>();
    for (const ent of entregas) {
      if (!mapa.has(ent.usuarioId) || ent.estado === 'VALIDADO_FISICAMENTE') {
        mapa.set(ent.usuarioId, ent);
      }
    }
    return mapa;
  }, [entregas]);

  // Todas las entregas de cada persona: las alertas médicas se consolidan entre documentos,
  // igual que en /miembros?filtro=ALERTA_MEDICA (antes se usaba una sola y los conteos diferían).
  const entregasListaPorUsuario = useMemo(() => {
    const mapa = new Map<number, any[]>();
    for (const ent of entregas) {
      const lista = mapa.get(ent.usuarioId) || [];
      lista.push(ent);
      mapa.set(ent.usuarioId, lista);
    }
    return mapa;
  }, [entregas]);

  const statsGestion = useMemo(() => {
    let legajosPendientes = 0;
    let miembrosConDeuda = 0;
    let deudaAcumulada = 0;

    for (const m of miembrosEnFoco) {
      const entrega = entregasPorUsuario.get(m.id);
      if (entrega?.estado !== 'VALIDADO_FISICAMENTE') {
        legajosPendientes += 1;
      }
      const deuda = calcularDeudaMiembro(m);
      if (deuda > 0) {
        miembrosConDeuda += 1;
        deudaAcumulada += deuda;
      }
    }

    const candidatosFiltrados = candidatosPase.filter((c) => {
      if (!caps.canExecuteEgreso && (c.requiereAlcanceGlobal || c.tipo === 'EGRESO')) return false;
      if (activeUnitId === 'ALL') return true;
      return Number(c.unidadActual?.id ?? c.unidadId) === activeUnitId;
    });

    const solicitudesPendientes = solicitudesPase.filter((s) => {
      if (s.estado && s.estado !== 'PENDIENTE') return false;
      if (activeUnitId === 'ALL') return true;
      return (
        Number(s.unidadDestinoId ?? s.unidadDestino?.id) === activeUnitId ||
        Number(s.unidadOrigenId ?? s.unidadOrigen?.id) === activeUnitId
      );
    });

    return {
      totalActivos: miembrosEnFoco.length,
      legajosPendientes,
      miembrosConDeuda,
      deudaAcumulada: Math.round(deudaAcumulada * 100) / 100,
      pasesSugeridos: candidatosFiltrados.length,
      solicitudesPendientes: solicitudesPendientes.length,
    };
  }, [miembrosEnFoco, entregasPorUsuario, candidatosPase, solicitudesPase, caps.canExecuteEgreso, activeUnitId]);

  const miembrosConAlertaMedica = useMemo(() => {
    const lista: Array<{
      miembro: any;
      entrega: any;
      info: ReturnType<typeof extraerInfoMedicaMiembro>;
      ramaNombre: string;
    }> = [];

    for (const m of miembrosEnFoco) {
      const entrega = entregasPorUsuario.get(m.id);
      const info = extraerInfoMedicaMiembro(m, entregasListaPorUsuario.get(m.id));
      if (!info.tieneAlertas) continue;
      const asig = obtenerRolPrincipal(m) ?? m.asignaciones?.[0];
      const cfg = obtenerConfigRama(m, unidadesOrg);
      lista.push({
        miembro: m,
        entrega,
        info,
        ramaNombre: asig?.unidad?.nombre || cfg.nombre,
      });
    }

    return lista.sort((a, b) => {
      if (b.info.criticasCount !== a.info.criticasCount) {
        return b.info.criticasCount - a.info.criticasCount;
      }
      return `${a.miembro.apellido} ${a.miembro.nombre}`.localeCompare(
        `${b.miembro.apellido} ${b.miembro.nombre}`,
        'es',
      );
    });
  }, [miembrosEnFoco, entregasPorUsuario, entregasListaPorUsuario, unidadesOrg]);

  const criticasMedicasTotal = useMemo(
    () => miembrosConAlertaMedica.filter((x) => x.info.criticasCount > 0).length,
    [miembrosConAlertaMedica],
  );

  const miEstadoFichaKey = miUltimaEntrega?.estado || 'SIN_FICHA';
  const miFichaCfg = ESTADO_FICHA_CONFIG[miEstadoFichaKey] || ESTADO_FICHA_CONFIG.SIN_FICHA;
  // Deuda = solo lo vencido; las cuotas que todavía no vencieron se muestran aparte como próximas.
  const miSaldoPendiente = Number(miEstadoCuenta?.resumen?.saldoVencido ?? miEstadoCuenta?.resumen?.saldoPendiente ?? 0);
  const miSaldoProximo = Number(miEstadoCuenta?.resumen?.saldoProximo ?? 0);
  const miSaldoAFavor = Number(miEstadoCuenta?.resumen?.saldoAFavor || 0);

  const handleSincronizarCampamento = async () => {
    if (!isOnline) {
      mostrarToast(
        'Necesitás conexión a internet para guardar los datos en este dispositivo.',
        'advertencia',
      );
      return;
    }
    if (sincronizando) return;
    setSincronizando(true);
    setProgresoSync({ mensaje: 'Iniciando descarga…', porcentaje: 5 });
    try {
      const resumen = await sincronizarParaCampamento({
        usuarioId: usuario?.id,
        onProgreso: (mensaje, porcentaje) => setProgresoSync({ mensaje, porcentaje }),
      });
      setUltimoSync(resumen);
      mostrarToast(
        `Listo para usar sin conexión: ${resumen.totalMiembros} miembros y ${resumen.totalEntregas} fichas guardadas en este dispositivo.`,
        'exito',
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudieron guardar los datos para usar sin conexión.'), 'error');
    } finally {
      setSincronizando(false);
    }
  };

  const handleSincronizarBorradores = async () => {
    if (!isOnline) {
      mostrarToast('Necesitás conexión a internet para sincronizar tus borradores.', 'advertencia');
      return;
    }
    if (sincronizandoBorradores) return;
    setSincronizandoBorradores(true);
    try {
      const { sincronizados, fallidos } = await sincronizarBorradoresLegajoLocales(usuario?.id);
      await borradoresQuery.refetch();
      if (sincronizados > 0 && fallidos === 0) {
        mostrarToast(
          `${sincronizados} borrador(es) de legajo guardado(s).`,
          'exito',
        );
        void refrescarInicio();
      } else if (fallidos > 0) {
        mostrarToast(
          `Se sincronizaron ${sincronizados} borrador(es), pero ${fallidos} quedaron pendientes.`,
          'advertencia',
        );
      } else {
        // Antes no pasaba nada visible si no había borradores para enviar.
        mostrarToast('No había borradores pendientes: todo está al día.', 'info');
      }
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudieron sincronizar los borradores.'), 'error');
    } finally {
      setSincronizandoBorradores(false);
    }
  };

  const puedeAccederOrganizacion =
    caps.canViewOrganizacion ||
    caps.canViewRoles ||
    caps.canEditCorreo ||
    caps.canViewAuditoria;

  const accesosRapidos = [
    {
      to: '/mi-espacio?tab=progresion',
      title: 'Mi progresión',
      desc: 'Mis etapas, Rastros, Cartas, Fichas, Plan Rover e insignias.',
      icon: <Award className="w-5 h-5 text-brand" />,
      show: esProtagonista,
    },
    {
      to: '/mi-espacio',
      title: 'Mi espacio personal',
      desc: 'Mis cuotas, recibos, vales QR, legajo anual y perfil.',
      icon: <User className="w-5 h-5 text-brand" />,
      show: true,
    },
    {
      to: '/asistencia',
      title: 'Asistencia',
      desc: 'Pase de lista de los sábados, días extra y planilla de rama.',
      icon: <ClipboardCheck className="w-5 h-5 text-brand" />,
      show: caps.canTomarAsistencia || caps.canVerAsistenciaUnidad,
    },
    {
      to: '/miembros',
      title: 'Padrón de miembros',
      desc: 'Listado operativo, filtros, expediente y altas.',
      icon: <Users className="w-5 h-5 text-brand" />,
      show: caps.canViewMiembros,
    },
    {
      to: '/progresion',
      title: 'Progresión de rama',
      desc: 'Seguimiento de rama, validaciones, etapas e insignias.',
      icon: <Award className="w-5 h-5 text-brand" />,
      show: caps.canViewProgresionUnidad || caps.canEditProgresion,
    },
    {
      to: '/calendario',
      title: 'Calendario',
      desc: 'Actividades, campamentos, eventos, cumpleaños y Google Calendar.',
      icon: <Calendar className="w-5 h-5 text-brand" />,
      show: caps.canViewCalendario,
    },
    {
      to: '/campamentos',
      title: 'Campamentos y salidas',
      desc: 'Confirmar asistencia, ver información y gestionar salidas.',
      icon: <Tent className="w-5 h-5 text-brand" />,
      show: caps.canViewCampamentos,
    },
    {
      to: '/avisos',
      title: 'Avisos y comunicados',
      desc: 'Bandeja de avisos recibidos, lecturas y comunicados.',
      icon: <Bell className="w-5 h-5 text-brand" />,
      show: caps.canViewAvisos,
    },
    {
      to: '/biblioteca',
      title: 'Biblioteca de recursos',
      desc: 'Listas de equipo, reglamentos, cancioneros y enlaces útiles.',
      icon: <BookOpen className="w-5 h-5 text-brand" />,
      show: caps.canViewBiblioteca,
    },
    {
      to: '/inventario',
      title: 'Inventario e intendencia',
      desc: 'Materiales en stock y lista de compras, reposiciones y arreglos.',
      icon: <Package className="w-5 h-5 text-brand" />,
      show: caps.canViewInventario,
    },
    {
      to: '/programa',
      title: 'Ciclos de programa',
      desc: 'Planificación de sábados, actividades, encargados y materiales de tu rama.',
      icon: <Compass className="w-5 h-5 text-brand" />,
      show: caps.canViewPrograma,
    },
    {
      to: '/legajos',
      title: 'Legajos y plantillas',
      desc: 'Cumplimiento del ciclo, salud, colaboradores y PDFs.',
      icon: <FileText className="w-5 h-5 text-brand" />,
      show: caps.canViewLegajosModule,
    },
    {
      to: '/pases',
      title: 'Pases de rama',
      desc: 'Pases por camada y bandeja de solicitudes entre secciones.',
      icon: <Repeat className="w-5 h-5 text-brand" />,
      show: caps.canViewPases,
    },
    {
      to: '/eventos',
      title: 'Eventos y vales QR',
      desc: 'Campañas del grupo, ventas POS y control en puerta.',
      icon: <Ticket className="w-5 h-5 text-brand" />,
      show: caps.canViewEventos && (!caps.esPropio || caps.canSellEventos),
    },
    {
      to: '/tesoreria',
      title: 'Tesorería y cobranzas',
      desc: 'Caja, balance, planes, cobranzas familiares y comprobantes.',
      icon: <Wallet className="w-5 h-5 text-brand" />,
      show: caps.canSeeTesoreriaGestion,
    },
    {
      to: '/organizacion',
      title: 'Organización y roles',
      desc: 'Ramas, unidades, roles, correo, recordatorios e historial.',
      icon: <Shield className="w-5 h-5 text-brand" />,
      show: puedeAccederOrganizacion,
    },
  ].filter((a) => a.show);

  // Progreso o estado de sincronización offline (se muestra en barra compacta para no recargar la cabecera)
  const bannerSync = !caps.esPropio && caps.canViewMiembros && (progresoSync || ultimoSync || !esHistorico) && (
        <div className="s-panel rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-sm">
          <div className="flex items-start gap-2.5 min-w-0">
            {!isOnline ? (
              <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            ) : (
              <DownloadCloud className="w-4 h-4 text-brand shrink-0 mt-0.5" />
            )}
            {sincronizando && progresoSync ? (
              <span className="font-bold text-ink truncate">
                {progresoSync.mensaje} ({progresoSync.porcentaje}%)
              </span>
            ) : ultimoSync ? (
              <div className="text-ink-muted min-w-0">
                {Date.now() > venceSyncCampamento(ultimoSync) ? (
                  // Vencieron (15 días): ya no se usan sin conexión aunque el resumen siga guardado.
                  <span className="block font-semibold text-[var(--s-warn-ink)]">
                    Los datos sin conexión vencieron el{' '}
                    {new Date(venceSyncCampamento(ultimoSync)).toLocaleDateString('es-AR')}. Volvé a
                    guardarlos con conexión.
                  </span>
                ) : (
                  <span className="block">
                    <strong className="text-ink">Datos sin conexión listos:</strong>{' '}
                    {ultimoSync.totalMiembros} miembros y {ultimoSync.totalEntregas} fichas guardadas (
                    {formatearSyncFecha(ultimoSync.sincronizadoEn)}), válidos hasta el{' '}
                    {new Date(venceSyncCampamento(ultimoSync)).toLocaleDateString('es-AR')}.
                  </span>
                )}
                {/* B7-15: incluye datos personales y de salud guardados en este dispositivo. */}
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer font-semibold text-ink-2 hover:text-ink select-none">
                    Qué incluye y cuánto dura
                  </summary>
                  <p className="mt-1 leading-relaxed">
                    Incluye padrón, fichas de salud y documentos (datos personales y de salud);
                    Tesorería y Eventos necesitan conexión. Quedan en este dispositivo hasta 15 días y
                    se borran al cerrar sesión: cerrala si el equipo es compartido.
                  </p>
                </details>
              </div>
            ) : (
              <div className="text-ink-muted min-w-0 text-xs sm:text-sm">
                <strong className="text-ink">Modo campamento sin señal:</strong> guardá el padrón y las
                fichas médicas en este dispositivo antes de salir.
              </div>
            )}
          </div>

          {sincronizando && progresoSync ? (
            <div
              role="progressbar"
              aria-label="Progreso de sincronización"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progresoSync.porcentaje)}
              className="w-full sm:w-44 h-2 rounded-full bg-paper-3 overflow-hidden shrink-0"
            >
              <div
                className="s-progress-bar h-full bg-brand rounded-full"
                style={{ width: `${Math.min(100, Math.max(5, progresoSync.porcentaje))}%` }}
              />
            </div>
          ) : (
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleSincronizarCampamento}
                loading={sincronizando}
                disabled={sincronizando}
                leftIcon={
                  !isOnline ? (
                    <WifiOff className="w-3.5 h-3.5" />
                  ) : (
                    <DownloadCloud className="w-3.5 h-3.5 text-brand" />
                  )
                }
              >
                {ultimoSync ? 'Actualizar copia offline' : 'Guardar datos sin conexión'}
              </Button>
              {ultimoSync && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    pedirConfirmacion(
                      {
                        titulo: 'Borrar datos de este dispositivo',
                        mensaje:
                          'Se borran el padrón, las fichas y los documentos guardados para usar sin conexión. Las fichas sin enviar se conservan.',
                        textoConfirmar: 'Borrar datos',
                      },
                      () => {
                        limpiarCacheApi();
                        limpiarSyncCampamento(usuarioId);
                        void limpiarCacheBiblioteca();
                        setUltimoSync(null);
                        void refrescarInicio();
                        mostrarToast('Se borraron los datos guardados en este dispositivo.');
                      },
                    )
                  }
                >
                  Borrar
                </Button>
              )}
            </div>
          )}
        </div>
      );
  // Sincronización en curso o copia vencida: se avisa arriba; si no, el aviso va debajo de los pendientes.
  const syncUrgente =
    sincronizando || Boolean(ultimoSync && Date.now() > venceSyncCampamento(ultimoSync));
  // Tablero operativo del día: Próximas actividades + Campamentos / Avisos (2 columnas en PC cuando coexisten)
  const tableroOperativo = (() => {
        const hayProximas = !esHistorico && proximasActividades.length > 0;
        const hayPendientes = campamentosPendientes.length > 0 || avisosNoLeidosItems.length > 0;
        if (!hayProximas && !hayPendientes) return null;
        const dosColumnas = hayProximas && hayPendientes;

        return (
          <div
            className={
              dosColumnas
                ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start'
                : 'space-y-6'
            }
          >
            {hayProximas && (
              <section className="space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2 px-0.5 pb-2 border-b border-rule">
                  <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-brand" />
                    <span>Próximas actividades</span>
                  </h2>
                  <Link
                    to="/calendario"
                    className="text-sm font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Ver calendario</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>

                <div className={dosColumnas ? 'space-y-2.5' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
                  {proximasActividades.map((item) => {
                    const horaInicio =
                      !item.todoElDia && item.fechaInicio
                        ? new Intl.DateTimeFormat('es-AR', {
                            timeZone: 'America/Argentina/Buenos_Aires',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          }).format(new Date(item.fechaInicio))
                        : null;
                    return (
                      <Link
                        key={item.id}
                        to={item.rutaInterna ?? '/calendario'}
                        className="s-card s-card-hover rounded-2xl p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            {item.origen === 'CUMPLEANOS' && (
                              <Cake className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400 shrink-0" />
                            )}
                            <span className="text-[11px] font-extrabold uppercase tracking-wide text-brand">
                              {item.fechaInicioLocal === hoyCalendario
                                ? 'Hoy'
                                : formatearFechaLargaUTC(item.fechaInicioLocal)}
                              {horaInicio ? ` · ${horaInicio} hs` : ''}
                            </span>
                            <span className="text-[11px] font-semibold text-ink-muted">
                              · {item.unidadNombre ?? 'Todo el grupo'}
                            </span>
                          </div>
                          <p className="text-sm font-extrabold text-ink truncate">{item.titulo}</p>
                          {item.origen === 'CUMPLEANOS' && item.descripcion && (
                            <p className="text-xs text-ink-muted truncate">{item.descripcion}</p>
                          )}
                          {item.lugar && (
                            <p className="text-xs text-ink-muted inline-flex items-center gap-1 truncate max-w-full">
                              <MapPin className="w-3 h-3 text-brand shrink-0" />
                              <span className="truncate">{item.lugar}</span>
                            </p>
                          )}
                        </div>

                        <span
                          aria-hidden="true"
                          className="s-btn-sec w-9 h-9 rounded-xl inline-flex items-center justify-center text-brand shrink-0"
                        >
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {hayPendientes && (
              <div
                className={`space-y-5 min-w-0 ${
                  dosColumnas ? 'lg:border-l lg:border-rule lg:pl-6' : ''
                }`}
              >
                {/* Campamentos pendientes de confirmar */}
                {campamentosPendientes.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2 px-0.5 pb-2 border-b border-rule">
                      <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                        <Tent className="w-4 h-4 text-brand" />
                        <span>Campamentos por confirmar ({campamentosPendientes.length})</span>
                      </h2>
                      <Link
                        to="/campamentos?tab=mios"
                        className="text-sm font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Ver campamentos</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>

                    <div className={dosColumnas ? 'space-y-3' : 'grid grid-cols-1 md:grid-cols-2 gap-3.5'}>
                      {campamentosPendientes.slice(0, 2).map((item) => (
                        <Link
                          key={item.inscripcionId}
                          to="/campamentos?tab=mios"
                          className="s-card s-card-hover rounded-2xl p-4 ring-1 ring-brand/40 flex flex-col justify-between gap-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-warn">
                                Pendiente de confirmar
                              </span>
                              <span className="text-xs font-extrabold s-tabular text-ink">
                                {item.montoEstimado.montoFinal > 0
                                  ? formatearMoneda(item.montoEstimado.montoFinal)
                                  : 'Gratuito'}
                              </span>
                            </div>
                            <h3 className="text-base font-extrabold text-ink">{item.campamento.titulo}</h3>
                            <div className="text-xs text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3.5 h-3.5 text-brand" />
                                <span>{item.campamento.lugar}</span>
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-brand" />
                                <span>
                                  {formatearFechaLargaUTC(item.campamento.fechaInicio)} al{' '}
                                  {formatearFechaLargaUTC(item.campamento.fechaFin)}
                                </span>
                              </span>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-brand inline-flex items-center gap-1">
                            <span>Ver detalle y confirmar</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                {/* Avisos sin leer (solo visible cuando hay pendientes) */}
                {avisosNoLeidosItems.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2 px-0.5 pb-2 border-b border-rule">
                      <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                        <Bell className="w-4 h-4 text-brand" />
                        <span>Avisos sin leer ({totalAvisosNoLeidos})</span>
                      </h2>
                      <Link
                        to="/avisos"
                        className="text-sm font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Ver todos</span>
                        <ArrowRight className="w-4 h-4" />
                      </Link>
                    </div>

                    <div className={dosColumnas ? 'space-y-3' : 'grid grid-cols-1 md:grid-cols-3 gap-3.5'}>
                      {avisosNoLeidosItems.map((aviso) => {
                        const prio = PRIORIDAD_AVISO_CONFIG[aviso.prioridad] ?? PRIORIDAD_AVISO_CONFIG.NORMAL;
                        return (
                          <div
                            key={aviso.id}
                            className={`s-card rounded-2xl p-4 flex flex-col justify-between gap-3 ring-1 ring-brand/35 ${prio.borderClass}`}
                          >
                            <div className="space-y-2 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {aviso.prioridad !== 'NORMAL' && (
                                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${prio.badgeClass}`}>
                                    {prio.label}
                                  </span>
                                )}
                                <span className="text-xs font-semibold text-ink-muted truncate">
                                  {aviso.unidadNombre ?? 'Todo el grupo'}
                                </span>
                              </div>
                              <h3 className="text-base font-extrabold text-ink leading-snug line-clamp-1">
                                {aviso.titulo}
                              </h3>
                              <p className="text-sm text-ink-2 line-clamp-2 whitespace-pre-line">
                                {aviso.mensaje}
                              </p>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-rule text-xs text-ink-muted">
                              <span className="truncate">{formatearFechaHora(aviso.createdAt)}</span>
                              <button
                                type="button"
                                disabled={marcandoAvisoId === aviso.id}
                                onClick={() => void handleMarcarAvisoLeidoInicio(aviso.id)}
                                className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{marcandoAvisoId === aviso.id ? 'Marcando…' : 'Marcar leído'}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        );
      })();
  // Perfiles de gestión: los pendientes van antes que las actividades (en celular quedan a mano).
  const pendientesPrimero = !caps.esPropio;

  return (
    <div className="s-anim-view space-y-6">
      {/* Barra compacta superior "Mi Estado Personal" para perfiles con gestión */}
      {!caps.esPropio && (
        <div className="s-panel rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap min-w-0">
            <span className="text-xs font-extrabold uppercase tracking-wider text-ink-muted shrink-0">
              Mi estado personal:
            </span>
            {cargandoPersonal ? (
              <span className="text-sm text-ink-muted">Consultando…</span>
            ) : (
              <>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 ${miFichaCfg.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${miFichaCfg.dotClass}`} />
                  <span>Legajo {ciclo}: {miFichaCfg.shortLabel}</span>
                </span>

                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 ${
                    miCuentaError ? 's-badge-warn' : miSaldoPendiente > 0 ? 's-badge-err' : 's-badge-ok'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>
                    {miCuentaError
                      ? 'Cuotas: sin datos'
                      : miSaldoPendiente > 0
                        ? `Deuda: ${formatearMoneda(miSaldoPendiente)}`
                        : 'Cuotas al día'}
                  </span>
                </span>

                {miSaldoAFavor > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand whitespace-nowrap shrink-0">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>A favor: {formatearMoneda(miSaldoAFavor)}</span>
                  </span>
                )}
              </>
            )}
          </div>

          <Link
            to="/mi-espacio"
            className="text-sm font-extrabold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <span>Mi espacio</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Cabecera Principal */}
      <section className="s-card rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand whitespace-nowrap shrink-0">
              <Compass className="w-4 h-4" />
              <span>Ciclo operativo {ciclo}</span>
            </span>
            {!caps.esPropio && (
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-info whitespace-nowrap shrink-0">
                {activeUnitLabel}
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-[1.75rem] font-extrabold text-ink tracking-tight break-words">
            Hola, {usuario?.nombre} {usuario?.apellido}
          </h1>

          <p className="text-sm sm:text-[15px] text-ink-muted truncate">{caps.rolPrincipalLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 w-full lg:w-auto">
          {/* Acción principal según el rol del usuario (el escáner QR vive en la barra superior / FAB móvil) */}
          {!caps.esPropio && caps.canTomarAsistencia && !esHistorico ? (
            <Link
              to="/asistencia"
              className="s-btn-brand s-touch px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              <ClipboardCheck className="w-[18px] h-[18px]" />
              <span>Tomar asistencia</span>
            </Link>
          ) : !caps.esPropio && caps.canSeeTesoreriaGestion ? (
            <Link
              to="/tesoreria"
              className="s-btn-brand s-touch px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              <Wallet className="w-[18px] h-[18px]" />
              <span>Ir a Tesorería</span>
            </Link>
          ) : !caps.esPropio && caps.canViewMiembros ? (
            <Link
              to="/miembros"
              className="s-btn-brand s-touch px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              <Users className="w-[18px] h-[18px]" />
              <span>Abrir padrón</span>
            </Link>
          ) : esProtagonista ? (
            <>
              <Link
                to="/mi-espacio?tab=progresion"
                className="s-btn-brand s-touch px-5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
              >
                <Award className="w-[18px] h-[18px]" />
                <span>Mi progresión</span>
              </Link>
              <Link
                to={miEstadoFichaKey !== 'VALIDADO_FISICAMENTE' ? '/mi-espacio?tab=legajo' : '/mi-espacio'}
                className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial"
              >
                <span>
                  {miEstadoFichaKey !== 'VALIDADO_FISICAMENTE' ? 'Completar mi ficha' : 'Ir a mi espacio'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              {!esHistorico && (
                <button
                  type="button"
                  onClick={() => setModalAvisarFaltaInicio(true)}
                  className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial cursor-pointer"
                >
                  <CalendarOff className="w-4 h-4 text-brand" />
                  <span>Avisar falta</span>
                </button>
              )}
            </>
          ) : (
            <Link
              to={miEstadoFichaKey !== 'VALIDADO_FISICAMENTE' ? '/mi-espacio?tab=legajo' : '/mi-espacio'}
              className="s-btn-brand s-touch px-5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              <span>
                {miEstadoFichaKey !== 'VALIDADO_FISICAMENTE' ? 'Completar mi ficha' : 'Ir a mi espacio'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          )}

          {!caps.esPropio && (caps.canViewProgresionUnidad || caps.canEditProgresion) && (
            <Link
              to="/progresion"
              className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial"
            >
              <Award className="w-[18px] h-[18px] text-brand" />
              <span>Progresión</span>
              {progresionPendientesTotal > 0 && !esHistorico && (
                <span className="px-1.5 py-0.5 rounded-full text-[11px] font-extrabold s-tabular bg-amber-500/20 text-amber-800 dark:text-amber-300">
                  {progresionPendientesTotal}
                </span>
              )}
            </Link>
          )}

          {!caps.esPropio && caps.canSendAvisos && !esHistorico && (
            <Link
              to="/avisos?nuevo=1"
              className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 flex-1 sm:flex-initial"
            >
              <Plus className="w-4 h-4 text-brand" />
              <span>Nuevo aviso</span>
            </Link>
          )}
        </div>
      </section>

      {syncUrgente && bannerSync}
      {dialogoConfirmacion}

      {/* Invitación a agregar foto de perfil (quien no tiene, incluidas las cuentas nuevas) */}
      {!esHistorico && <BannerFotoPerfil />}

      {/* Vista Familiar Consolidada (visible para Cooperadora/padres y familias con 2+ hermanos) */}
      {miFamiliaQuery.data && (
        <PanelMiFamilia
          compacto
          resumen={miFamiliaQuery.data}
          esHistorico={esHistorico}
          onPagarVencidos={(cargosIds) => {
            if (!isOnline) {
              mostrarToast(
                'Sin conexión. Conectate para informar una transferencia.',
                'advertencia',
              );
              return;
            }
            setModalTransferenciaFamilia({ abierto: true, datos: { cargosIds } });
          }}
          onActualizado={() => {
            void miFamiliaQuery.refetch();
          }}
        />
      )}

      {/* Borradores locales de legajo pendientes de sincronizar */}
      {borradoresPendientesCount > 0 && (
        <div className="s-badge-warn rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>
              <strong>
                {borradoresPendientesCount}{' '}
                {borradoresPendientesCount === 1
                  ? 'ficha guardada sin conexión'
                  : 'fichas guardadas sin conexión'}
              </strong>{' '}
              (pendiente de enviar).
            </span>
          </div>
          {isOnline && (
            <Button
              type="button"
              variant="tonal"
              size="sm"
              onClick={() =>
                // Lo que se puede enviar sin riesgo ya sale solo (useEnviarBorradoresLegajo): lo que
                // queda acá suele tener otra versión en el servidor.
                pedirConfirmacion(
                  {
                    titulo: 'Enviar fichas guardadas',
                    mensaje: '¿Enviar las fichas guardadas en este dispositivo?',
                    impacto:
                      'Si alguna ya se cargó desde otro lado, se reemplaza por la de este dispositivo. Si ya estaba firmada, hay que volver a imprimirla.',
                    tipoImpacto: 'warn',
                    peligroso: false,
                    textoConfirmar: 'Enviar',
                  },
                  handleSincronizarBorradores,
                )
              }
              loading={sincronizandoBorradores}
              disabled={sincronizandoBorradores}
              leftIcon={<UploadCloud className="w-4 h-4" />}
              className="shrink-0"
            >
              {sincronizandoBorradores ? 'Sincronizando…' : 'Sincronizar ahora'}
            </Button>
          )}
        </div>
      )}

      {novedadesSugeridas.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted px-0.5">
            Novedades y acciones sugeridas
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {novedadesSugeridas.map((n) => (
              <Link
                key={n.id}
                to={n.to}
                className={`s-card rounded-2xl p-3.5 flex items-center justify-between gap-3 border transition hover:border-brand/50 ${
                  n.tone === 'warn' ? 'border-amber-500/30' : 'border-rule'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5">{n.icon}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-ink leading-snug">{n.titulo}</div>
                    <div className="text-xs text-ink-muted leading-snug">{n.detalle}</div>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-ink-muted shrink-0" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {!pendientesPrimero && tableroOperativo}

      {/* Checklist personal destacado para perfiles PROPIO y para quienes no ven el padrón */}
      {(caps.esPropio || !caps.canViewMiembros) && (
        <section className="space-y-3">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted px-0.5">
            Mi checklist del ciclo {ciclo}
          </h2>

          <div
            className={`s-stagger grid grid-cols-1 sm:grid-cols-2 gap-3.5 ${
              esProtagonista && caps.canViewEventos ? 'xl:grid-cols-4' : 'md:grid-cols-3'
            }`}
          >
            {/* 1. Legajo anual */}
            <Link
              to="/mi-espacio?tab=legajo"
              className="s-card s-card-hover rounded-2xl p-5 flex flex-col justify-between gap-3.5 min-w-0"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5 text-brand" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 ${miFichaCfg.badgeClass}`}
                  >
                    {miFichaCfg.shortLabel}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-ink">1. Mi legajo anual</h3>
                  <p className="text-sm text-ink-muted mt-1 leading-snug">
                    {miEstadoFichaKey === 'VALIDADO_FISICAMENTE'
                      ? 'Tu ficha física fue recibida y validada para este ciclo.'
                      : miEstadoFichaKey === 'PENDIENTE_FIRMA_FISICA'
                        ? 'Ya completaste la carga digital. Descargá el PDF, firmalo y entregalo a tu educador.'
                        : 'Completá tu ficha médica y autorizaciones del año para acampar.'}
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-brand inline-flex items-center gap-1.5">
                <span>
                  {miEstadoFichaKey === 'VALIDADO_FISICAMENTE' ? 'Ver ficha PDF' : 'Completar ahora'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </Link>

            {/* 2. Estado de cuotas */}
            <Link
              to="/mi-espacio?tab=cuotas"
              className="s-card s-card-hover rounded-2xl p-5 flex flex-col justify-between gap-3.5 min-w-0"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5 text-brand" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 ${
                      miCuentaError ? 's-badge-warn' : miSaldoPendiente > 0 ? 's-badge-err' : 's-badge-ok'
                    }`}
                  >
                    {miCuentaError ? 'Sin datos' : miSaldoPendiente > 0 ? 'Con deuda' : 'Al día'}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-ink">2. Mis cuotas y recibos</h3>
                  <p className="text-sm text-ink-muted mt-1 leading-snug">
                    {miCuentaError
                      ? 'No pudimos consultar tus cuotas en este momento.'
                      : miSaldoPendiente > 0
                        ? `Deuda vencida: ${formatearMoneda(miSaldoPendiente)}. Podés informar transferencia.`
                        : miSaldoProximo > 0
                          ? `Al día. Próximas cuotas: ${formatearMoneda(miSaldoProximo)}.`
                          : 'No registrás cuotas pendientes.'}
                    {miSaldoAFavor > 0
                      ? miSaldoPendiente > 0 || miSaldoProximo > 0
                        ? ` Tenés ${formatearMoneda(miSaldoAFavor)} a favor, que se descuenta en tu próximo cobro.`
                        : ` Tenés ${formatearMoneda(miSaldoAFavor)} a favor.`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-brand inline-flex items-center gap-1.5">
                <span>{miSaldoPendiente > 0 ? 'Ver cuotas o informar pago' : 'Ver estado de cuenta'}</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </Link>

            {/* 3. Eventos y Vales (requiere eventos.ver) */}
            {caps.canViewEventos && (
            <Link
              to="/mi-espacio?tab=pedidos"
              className="s-card s-card-hover rounded-2xl p-5 flex flex-col justify-between gap-3.5 min-w-0"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                    <Ticket className="w-5 h-5 text-brand" />
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand whitespace-nowrap shrink-0">
                    Vales QR
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-ink">3. Mis eventos y vales</h3>
                  <p className="text-sm text-ink-muted mt-1 leading-snug">
                    Consultá campañas habilitadas, cargá pedidos para sumar a tu saldo y descargá tus QR.
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-brand inline-flex items-center gap-1.5">
                <span>Abrir eventos y vales</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </Link>
            )}

            {/* 4. Mi asistencia (protagonistas y familias) */}
            {esProtagonista && (
            <Link
              to="/mi-espacio?tab=asistencia"
              className="s-card s-card-hover rounded-2xl p-5 flex flex-col justify-between gap-3.5 min-w-0"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-5 h-5 text-brand" />
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 s-tabular ${
                      miAsistenciaQuery.data?.porcentaje == null
                        ? 'bg-paper-2 text-ink-muted border border-rule'
                        : miAsistenciaQuery.data.porcentaje >= 75
                          ? 's-badge-ok'
                          : miAsistenciaQuery.data.porcentaje >= 50
                            ? 's-badge-warn'
                            : 's-badge-err'
                    }`}
                  >
                    {miAsistenciaQuery.data?.porcentaje != null
                      ? `${miAsistenciaQuery.data.porcentaje}%`
                      : `Ciclo ${ciclo}`}
                  </span>
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-ink">
                    {caps.canViewEventos ? '4. Mi asistencia' : '3. Mi asistencia'}
                  </h3>
                  <p className="text-sm text-ink-muted mt-1 leading-snug">
                    {miAsistenciaQuery.data && miAsistenciaQuery.data.total > 0
                      ? `Vino a ${miAsistenciaQuery.data.presentes} de ${miAsistenciaQuery.data.total} reuniones registradas en ${ciclo}.`
                      : `Consultá tu historial y porcentaje de asistencia a los sábados del ciclo ${ciclo}.`}
                  </p>
                </div>
              </div>
              <span className="text-sm font-bold text-brand inline-flex items-center gap-1.5">
                <span>Ver mi asistencia</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </Link>
            )}
          </div>
        </section>
      )}

      {/* Tarjetas de acción directa en campo (para perfiles con alcance UNIDAD o GLOBAL) */}
      {!caps.esPropio &&
        (caps.canViewMiembros ||
          (puedeVerComprobantes && !esHistorico) ||
          (puedeVerProgresionPend && !esHistorico) ||
          caps.canViewPases) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted">
              {caps.canViewMiembros
                ? `Resumen actual (${cargandoGestion ? '…' : statsGestion.totalActivos} activos)`
                : 'Resumen de pendientes'}
            </h2>
            {(cargandoGestion || cargandoComprobantes || cargandoProgresionPend) && (
              <span className="text-xs font-semibold text-ink-muted inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Actualizando…
              </span>
            )}
          </div>

          {fallosGestion.length > 0 && (
            <div role="alert" className="s-badge-warn rounded-2xl p-3.5 flex items-center justify-between gap-3 flex-wrap text-sm font-semibold">
              <span>No se pudo cargar: {fallosGestion.join(', ')}. Los números de abajo pueden estar incompletos.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void refrescarInicio()}
              >
                Reintentar
              </Button>
            </div>
          )}

          <div className="s-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            {puedeVerComprobantes && !esHistorico && (
              <Link
                to="/tesoreria?sub=comprobantes"
                className={`s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 min-w-0 ${
                  comprobantesPendientes > 0 ? 'ring-1 ring-brand/45' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                    Comprobantes
                  </span>
                  <Receipt className="w-[18px] h-[18px] text-brand shrink-0" />
                </div>
                <div className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {cargandoComprobantes ? '—' : comprobantesPendientes}
                </div>
                <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2">
                  <span className="truncate">
                    {comprobantesPendientes > 0
                      ? 'Transferencias por aprobar'
                      : 'Sin transferencias pendientes'}
                  </span>
                  <span className="font-bold text-brand shrink-0">Revisar →</span>
                </div>
              </Link>
            )}

            {puedeVerProgresionPend && !esHistorico && (
              <Link
                to={progresionPendientesTotal > 0 ? '/progresion?filtro=pendientes' : '/progresion'}
                className={`s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 min-w-0 ${
                  progresionPendientesTotal > 0 ? 'ring-1 ring-amber-500/45' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                    Progresión por validar
                  </span>
                  <Award className="w-[18px] h-[18px] text-amber-500 shrink-0" />
                </div>
                <div className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {cargandoProgresionPend ? '—' : progresionPendientesTotal}
                </div>
                <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2">
                  <span className="truncate">
                    {progresionConPendientes > 0
                      ? `En ${progresionConPendientes} protagonista${progresionConPendientes === 1 ? '' : 's'}`
                      : 'Sin desafíos pendientes'}
                  </span>
                  <span className="font-bold text-brand shrink-0">Validar →</span>
                </div>
              </Link>
            )}

            {caps.canViewMiembros && puedeVerLegajosGestion && (
              <Link
                to="/miembros?filtro=FALTA_FICHA"
                className="s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                    Legajos pendientes
                  </span>
                  <Clock className="w-[18px] h-[18px] text-amber-500 shrink-0" />
                </div>
                <div className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {cargandoGestion ? '—' : statsGestion.legajosPendientes}
                </div>
                <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2">
                  <span className="truncate">Sin validación física {ciclo}</span>
                  <span className="font-bold text-brand shrink-0">Revisar →</span>
                </div>
              </Link>
            )}

            {caps.canViewMiembros && caps.canViewCuotas && caps.canSeeTesoreriaGestion && (
              <Link
                to="/tesoreria?sub=cobranzas"
                className="s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                    Cuotas con deuda
                  </span>
                  <CreditCard className="w-[18px] h-[18px] text-rose-500 shrink-0" />
                </div>
                <div className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {cargandoGestion ? '—' : statsGestion.miembrosConDeuda}
                </div>
                <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2">
                  <span className="truncate">
                    {caps.canCobrar
                      ? `Total: ${formatearMoneda(statsGestion.deudaAcumulada)}`
                      : 'Ver estado en Tesorería'}
                  </span>
                  {caps.canCobrar ? (
                    statsGestion.miembrosConDeuda > 0 && (
                      <span className="font-bold text-brand shrink-0">Cobrar →</span>
                    )
                  ) : (
                    <span className="font-bold text-brand shrink-0">Ver →</span>
                  )}
                </div>
              </Link>
            )}

            {caps.canViewPases && (
              <Link
                to={
                  statsGestion.solicitudesPendientes > 0 || !caps.canViewMiembros
                    ? '/pases'
                    : '/miembros?filtro=PASE_SUGERIDO'
                }
                className="s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                    Pases de rama
                  </span>
                  <Repeat className="w-[18px] h-[18px] text-brand shrink-0" />
                </div>
                <div className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {cargandoGestion ? '—' : statsGestion.pasesSugeridos}
                </div>
                <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2">
                  <span className="truncate">
                    {statsGestion.solicitudesPendientes > 0
                      ? `${statsGestion.solicitudesPendientes} solicitud(es) pendiente(s)`
                      : 'Cálculo por camadas'}
                  </span>
                  <span className="font-bold text-brand shrink-0">Gestionar →</span>
                </div>
              </Link>
            )}

            {/* Tarjeta interactiva de Alertas Médicas: solo con acceso a padrón y fichas */}
            {caps.canViewMiembros && caps.canViewLegajosModule && caps.hasAnyPermiso('legajos.ver', 'legajos.editar') && (
            <button
              type="button"
              onClick={() => {
                setTelefonosEmergencia(null);
                setDrawerAlertasAbierto(true);
              }}
              className="s-card s-card-hover rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-2.5 text-left min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-muted truncate">
                  Alertas médicas
                </span>
                <HeartPulse className="w-[18px] h-[18px] text-rose-500 shrink-0" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-[1.75rem] font-extrabold s-tabular text-ink">
                  {miembrosConAlertaMedica.length}
                </span>
                {criticasMedicasTotal > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-err whitespace-nowrap shrink-0">
                    {criticasMedicasTotal} crítica{criticasMedicasTotal === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <div className="text-xs sm:text-[13px] text-ink-muted flex items-center justify-between gap-2 w-full">
                <span className="truncate">Alergias, medicación y emergencias</span>
                <span className="font-bold text-brand shrink-0">Abrir guía →</span>
              </div>
            </button>
            )}
          </div>
        </section>
      )}

      {pendientesPrimero && tableroOperativo}

      {!syncUrgente && bannerSync}

      {/* Resumen Ejecutivo Financiero (si tiene alcance y permiso de Balance) */}
      {!caps.esPropio && caps.canSeeBalance && balanceData?.resumen && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-brand" />
              <span>Resumen ejecutivo financiero {ciclo}</span>
            </h2>
            {caps.canSeeTesoreriaGestion && (
              <Link
                to="/tesoreria?sub=balance"
                className="text-sm font-bold text-brand hover:underline inline-flex items-center gap-1 shrink-0"
              >
                <span>Ver cuadro completo</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
            <KpiCard
              label="Ingresos totales"
              value={formatearMoneda(Number(balanceData.resumen.totalIngresos || 0))}
              tone="ok"
              icon={<TrendingUp className="w-[18px] h-[18px]" />}
              hint={`Ciclo anual ${ciclo}`}
            />
            <KpiCard
              label="Egresos y gastos"
              value={formatearMoneda(Number(balanceData.resumen.totalEgresos || 0))}
              tone="err"
              icon={<Wallet className="w-[18px] h-[18px]" />}
              hint="Comprobantes vigentes"
            />
            <KpiCard
              label="Resultado neto"
              value={formatearMoneda(Number(balanceData.resumen.resultadoNeto || 0))}
              tone={Number(balanceData.resumen.resultadoNeto || 0) >= 0 ? 'brand' : 'err'}
              hint={`Margen operativo ${Number(balanceData.resumen.margenOperativoPorcentaje || 0).toFixed(1)}%`}
            />
            <KpiCard
              label="Disponibilidad actual"
              value={formatearMoneda(Number(balanceData.disponibilidadActual?.totalDisponible || 0))}
              tone="info"
              hint={`Caja: ${formatearMoneda(Number(balanceData.disponibilidadActual?.totalCaja || 0))}`}
            />
          </div>
        </section>
      )}

      {/* Módulos Habilitados: en escritorio ya están en la barra lateral */}
      <section className="space-y-3 md:hidden">
        <h2 className="text-[13px] font-bold uppercase tracking-wider text-ink-muted px-0.5">
          Módulos habilitados en tu perfil
        </h2>

        <div className="s-stagger grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {accesosRapidos.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="s-card s-card-hover rounded-2xl p-4 sm:p-5 flex items-start gap-4 min-w-0"
            >
              <div className="w-11 h-11 rounded-xl bg-brand-soft flex items-center justify-center shrink-0">
                {item.icon}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold text-ink truncate">{item.title}</span>
                  <ArrowRight className="w-4 h-4 text-ink-muted shrink-0" />
                </div>
                <p className="text-sm text-ink-muted leading-snug">{item.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Drawer de Alertas Médicas y Emergencias (máximo 1 overlay, con sub-vista inline de llamada) */}
      <Drawer
        abierto={drawerAlertasAbierto}
        onCerrar={() => {
          setTelefonosEmergencia(null);
          setDrawerAlertasAbierto(false);
        }}
        // En la subvista de teléfonos, Esc vuelve al listado médico en vez de cerrar todo.
        onEscape={telefonosEmergencia ? () => setTelefonosEmergencia(null) : undefined}
        titulo={
          telefonosEmergencia
            ? `Llamar · ${telefonosEmergencia.miembro.nombre} ${telefonosEmergencia.miembro.apellido}`
            : 'Alertas médicas y salud'
        }
        subtitulo={
          telefonosEmergencia
            ? 'Seleccioná un contacto de emergencia para iniciar llamada'
            : `${miembrosConAlertaMedica.length} miembro(s) con alertas registradas · ${activeUnitLabel}`
        }
        mode="sheet"
        maxWidthClass="sm:max-w-xl"
        footer={
          telefonosEmergencia ? (
            <button
              type="button"
              onClick={() => setTelefonosEmergencia(null)}
              className="s-btn-sec s-touch w-full px-4 py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver al listado médico</span>
            </button>
          ) : (
            <div className="flex items-center justify-end gap-2.5 flex-wrap w-full">
              <button
                type="button"
                onClick={() => setDrawerAlertasAbierto(false)}
                className="s-btn-ghost s-touch px-4 py-2 rounded-[11px] text-sm cursor-pointer"
              >
                Cerrar
              </button>
              <Link
                to="/miembros?filtro=ALERTA_MEDICA"
                onClick={() => setDrawerAlertasAbierto(false)}
                className="s-btn-brand s-touch px-4 py-2 rounded-[11px] text-sm inline-flex items-center gap-1.5"
              >
                <span>Ver en padrón</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )
        }
      >
        {telefonosEmergencia ? (
          <div className="space-y-3">
            {telefonosEmergencia.telefonos.map((tel, idx) => (
              <a
                key={`${tel.etiqueta}-${idx}`}
                href={`tel:${tel.telefono}`}
                className="s-card s-card-hover p-4 rounded-2xl flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-info inline-block">
                    {tel.etiqueta}
                  </span>
                  <div className="text-base font-extrabold text-ink truncate">
                    {tel.nombre ||
                      `${telefonosEmergencia.miembro.nombre} ${telefonosEmergencia.miembro.apellido}`}
                  </div>
                  <div className="text-sm font-mono text-ink-muted">{tel.telefono}</div>
                </div>
                <span className="s-btn-brand px-3.5 py-2.5 rounded-xl text-sm inline-flex items-center gap-1.5 shrink-0">
                  <Phone className="w-4 h-4" />
                  <span>Llamar</span>
                </span>
              </a>
            ))}
          </div>
        ) : miembrosConAlertaMedica.length === 0 ? (
          <div className="py-10 text-center space-y-2.5">
            <CheckCircle2 className="w-11 h-11 text-brand mx-auto opacity-80" />
            <p className="text-base font-bold text-ink">Sin alertas médicas declaradas</p>
            <p className="text-sm text-ink-muted max-w-sm mx-auto">
              Ningún miembro activo en {activeUnitLabel} declaró alergias, medicación o condiciones de seguimiento en su ficha.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {miembrosConAlertaMedica.map(({ miembro, entrega, info, ramaNombre }) => (
              <div key={miembro.id} className="s-panel rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-extrabold text-ink truncate">
                        {miembro.apellido}, {miembro.nombre}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand whitespace-nowrap shrink-0">
                        {ramaNombre}
                      </span>
                    </div>
                    <div className="text-xs sm:text-[13px] text-ink-muted mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      {info.grupoSanguineo && (
                        <span>
                          Grupo: <strong className="text-ink">{info.grupoSanguineo}</strong>
                        </span>
                      )}
                      {info.obraSocial && (
                        <span>
                          Obra Social: <strong className="text-ink">{info.obraSocial}</strong>
                          {info.afiliadoObraSocial ? ` (Af. ${info.afiliadoObraSocial})` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <BotonLlamarMiembro
                      miembro={miembro}
                      entrega={entrega}
                      onAbrirCustom={(telefonos) =>
                        setTelefonosEmergencia({ miembro, telefonos })
                      }
                      className="s-btn-sec min-h-[40px] px-3 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    />
                    <Link
                      to={`/miembros/${miembro.id}?tab=ficha`}
                      onClick={() => setDrawerAlertasAbierto(false)}
                      className="s-btn-sec min-h-[40px] px-3 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5"
                    >
                      <span>Ficha</span>
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {info.alertas.map((al) => (
                    <span
                      key={al.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold ${
                        al.critico ? 's-badge-err' : 's-badge-warn'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {al.titulo}
                        {al.detalle && al.detalle !== 'Sí' ? `: ${al.detalle}` : ''}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Drawer>
      <ModalInformarTransferencia
        abierto={modalTransferenciaFamilia.abierto}
        datosIniciales={modalTransferenciaFamilia.datos}
        onCerrar={() => setModalTransferenciaFamilia({ abierto: false, datos: null })}
        onEnviado={() => {
          void miFamiliaQuery.refetch();
        }}
      />
      <ModalAvisarInasistencia
        abierto={modalAvisarFaltaInicio}
        onCerrar={() => setModalAvisarFaltaInicio(false)}
      />
    </div>
  );
};
