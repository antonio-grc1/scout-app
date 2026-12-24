import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  Check,
  CreditCard,
  Landmark,
  Layers,
  Loader2,
  Pencil,
  PlusCircle,
  Receipt,
  RefreshCw,
  Scale,
  Tag,
  Tent,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import { useAuthStore } from '../../store/authStore';
import { obtenerCicloAPreparar, useCicloActivo } from '../../store/cicloStore';
import { mostrarToastConDeshacer, useToastStore } from '../../store/toastStore';
import { avisarCobroConRecibo } from '../../lib/reciboPago';
import {
  filtrarUnidadesPorAlcance,
  puedeModificarPorAlcanceUnidad,
  tienePermisoConAlcance,
  tienePermisoSobreMiembro,
} from '../../lib/permisos';
import {
  NOMBRES_MESES_CORTOS,
  NOMBRES_MESES_LARGOS,
  esErrorOffline,
  formatearFecha,
  formatearMoneda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import type { RespuestaMostrador } from '../../lib/mostradorCobranzas';
import { ModalCobrarDeuda } from '../../components/ModalCobrarDeuda';
import { ModalEditarFamilia } from '../../components/ModalEditarFamilia';
import { ModalPlanCuotaMensual } from '../../components/ModalPlanCuotaMensual';
import { ModalPrepararPlanesCiclo } from '../../components/ModalPrepararPlanesCiclo';
import { ModalCobroCampamento } from '../../components/ModalCobroCampamento';
import { ModalGestionRubros } from '../../components/ModalGestionRubros';
import { PanelTesoreriaCajaBanco } from '../../components/PanelTesoreriaCajaBanco';
import { PanelGastosTesoreria } from '../../components/PanelGastosTesoreria';
import { PanelCuadroResultados } from '../../components/PanelCuadroResultados';
import { PanelComprobantesTesoreria } from '../../components/tesoreria/PanelComprobantesTesoreria';
import { PanelMorosidadTesoreria } from '../../components/tesoreria/PanelMorosidadTesoreria';
import { PanelMostradorCobranzas } from '../../components/tesoreria/PanelMostradorCobranzas';
import {
  DrawerDetalleCobro,
  type CobroDetalleTarget,
} from '../../components/tesoreria/DrawerDetalleCobro';
import { listarComprobantesGestion } from '../../services/comprobantes.service';
import {
  Button,
  ConfirmImpactDialog,
  Drawer,
  KpiCard,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../../components/ui';
import { useTextoFiltroUrl } from '../../hooks/useTextoFiltroUrl';
import { construirUrlLista, crearEstadoRetornoLista } from '../../lib/navegacionLista';

type SubTabTesoreria = 'cobranzas' | 'comprobantes' | 'planes' | 'caja-gastos' | 'balance';

function obtenerUnidadesConcepto(con: any): {
  unidades: Array<{ id: number; nombre: string }>;
  unidadesIds: number[];
} {
  if (Array.isArray(con?.unidades) && con.unidades.length > 0) {
    const unidades = con.unidades
      .map((u: any) =>
        u?.id && u?.nombre
          ? { id: Number(u.id), nombre: String(u.nombre) }
          : u?.unidad?.id && u?.unidad?.nombre
            ? { id: Number(u.unidad.id), nombre: String(u.unidad.nombre) }
            : null,
      )
      .filter((x: any): x is { id: number; nombre: string } => Boolean(x));
    const unidadesIds = Array.isArray(con?.unidadesIds) && con.unidadesIds.length > 0
      ? (con.unidadesIds as number[])
      : unidades.map((u: { id: number }) => u.id);
    return { unidades, unidadesIds };
  }
  if (Array.isArray(con?.unidadesIds) && con.unidadesIds.length > 0) {
    return { unidades: [], unidadesIds: con.unidadesIds as number[] };
  }
  if (con?.unidad?.id) {
    return {
      unidades: [{ id: Number(con.unidad.id), nombre: String(con.unidad.nombre) }],
      unidadesIds: [Number(con.unidad.id)],
    };
  }
  if (typeof con?.unidadId === 'number') {
    return { unidades: [], unidadesIds: [con.unidadId] };
  }
  return { unidades: [], unidadesIds: [] };
}

interface ImpactoDialogState {
  titulo: string;
  mensaje: React.ReactNode;
  impacto?: React.ReactNode;
  tipoImpacto?: 'warn' | 'info' | 'danger';
  textoConfirmar: string;
  peligroso?: boolean;
  onConfirmar: () => Promise<void>;
}

export const TesoreriaPage: React.FC = () => {
  const navigate = useNavigate();
  const caps = useCapabilities();
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const tienePermisoGlobal = useAuthStore((s) => s.tienePermisoGlobal);
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { cicloAnio, cicloActual, esHistorico } = useCicloActivo();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const [searchParams, setSearchParams] = useSearchParams();

  const esGlobalCobranzas = tienePermisoGlobal(['cobranzas.editar', 'caja.editar']);
  const esGlobalPlanes = tienePermisoGlobal(['planes.editar', 'caja.editar']);
  const esGlobalFamilias = tienePermisoGlobal(['cobranzas.editar', 'padron.editar', 'caja.editar']);

  const puedeVerDatosCobranzas = tienePermisoConAlcance(
    asignaciones,
    ['cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar'],
    'UNIDAD',
  );
  const puedeVerMorosidad = puedeVerDatosCobranzas;
  const puedeVerCobranzas =
    caps.canViewFamiliasTesoreria || caps.canViewCuotas || caps.canCobrar;
  const puedeBuscarMiembros = caps.canViewMiembros || caps.canCobrar;
  const puedeVerPlanesYConceptos =
    caps.canGestionarPlanes || caps.hasAnyPermiso('planes.ver', 'planes.editar', 'cobranzas.ver', 'caja.editar');
  const puedeVerCajaOGastos = caps.canSeeCajaContabilidad || caps.canRegistrarGastos;
  const puedeVerBalance = caps.canSeeBalance;

  const puedeCrearConceptosYPlanes =
    !esHistorico &&
    caps.canGestionarPlanes &&
    (caps.esGlobal || caps.unidadesAsignadasIds.length > 0);
  const puedeEditarDescuentoFamilia =
    !esHistorico &&
    (caps.canAjustarCuotas || caps.canGestionarPlanes || caps.hasPermiso('caja.editar'));
  const puedeCobrarEnCiclo = caps.canCobrar && !esHistorico;
  const unidadFiltroComprobantes = activeUnitId !== 'ALL' ? activeUnitId : undefined;
  const comprobantesBadgeQuery = useQuery({
    queryKey: ['comprobantes-gestion', 'PENDIENTE', unidadFiltroComprobantes ?? 'ALL'],
    enabled: puedeVerDatosCobranzas && !esHistorico,
    staleTime: 20_000,
    queryFn: () =>
      listarComprobantesGestion({
        estado: 'PENDIENTE',
        unidadId: unidadFiltroComprobantes,
      }),
  });
  const comprobantesPendientesCount = comprobantesBadgeQuery.data?.pendientesCount ?? 0;

  const tabsDisponibles = useMemo<SegmentedTabItem<SubTabTesoreria>[]>(() => {
    const items: SegmentedTabItem<SubTabTesoreria>[] = [];
    if (puedeVerCobranzas) {
      items.push({
        id: 'cobranzas',
        label: 'Cobranzas',
        icon: <CreditCard className="w-3.5 h-3.5" />,
      });
    }
    if (puedeVerDatosCobranzas) {
      items.push({
        id: 'comprobantes',
        label: 'Comprobantes',
        icon: <Receipt className="w-3.5 h-3.5" />,
        badge: comprobantesPendientesCount > 0 ? comprobantesPendientesCount : undefined,
      });
    }
    if (puedeVerPlanesYConceptos) {
      items.push({
        id: 'planes',
        label: 'Planes y conceptos',
        icon: <Layers className="w-3.5 h-3.5" />,
      });
    }
    if (puedeVerCajaOGastos) {
      items.push({
        id: 'caja-gastos',
        label: 'Caja, bancos y gastos',
        icon: <Landmark className="w-3.5 h-3.5" />,
      });
    }
    if (puedeVerBalance) {
      items.push({
        id: 'balance',
        label: 'Cuadro de resultados',
        icon: <Scale className="w-3.5 h-3.5" />,
      });
    }
    return items;
  }, [
    puedeVerCobranzas,
    puedeVerDatosCobranzas,
    puedeVerPlanesYConceptos,
    puedeVerCajaOGastos,
    puedeVerBalance,
    comprobantesPendientesCount,
  ]);

  const resolverSubTab = useCallback(
    (rawSub: string | null): SubTabTesoreria => {
      let mapeado = rawSub;
      if (rawSub === 'familias') mapeado = 'cobranzas';
      else if (rawSub === 'campamentos') mapeado = 'planes';
      else if (rawSub === 'caja-banco' || rawSub === 'gastos') mapeado = 'caja-gastos';

      const valido = tabsDisponibles.find((t) => t.id === mapeado);
      return valido ? valido.id : (tabsDisponibles[0]?.id ?? 'cobranzas');
    },
    [tabsDisponibles],
  );

  const [subTab, setSubTab] = useState<SubTabTesoreria>(() =>
    resolverSubTab(searchParams.get('sub')),
  );
  const [vistaCajaGastos, setVistaCajaGastos] = useState<'caja' | 'gastos'>(() => {
    if (searchParams.get('sub') === 'gastos' && caps.canRegistrarGastos) return 'gastos';
    return caps.canSeeCajaContabilidad ? 'caja' : 'gastos';
  });

  // Sincroniza solo cuando cambia la URL (atrás/adelante, enlaces). No depende de subTab: el router
  // actualiza la URL de forma asíncrona y, si lo hiciera, volvería a la pestaña anterior un instante
  // tras cada clic (parpadeo).
  const rawSubUrl = searchParams.get('sub');
  useEffect(() => {
    if (rawSubUrl === 'gastos' && caps.canRegistrarGastos) {
      setVistaCajaGastos('gastos');
    } else if (rawSubUrl === 'caja-banco' && caps.canSeeCajaContabilidad) {
      setVistaCajaGastos('caja');
    }
    setSubTab(resolverSubTab(rawSubUrl));
  }, [rawSubUrl, resolverSubTab, caps.canRegistrarGastos, caps.canSeeCajaContabilidad]);

  const cambiarSubTab = (nueva: SubTabTesoreria) => {
    setSubTab(nueva);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('sub', nueva);
      return next;
    });
  };

  // "Cobrar a…": lleva a Cobranzas desde cualquier pestaña y deja el cursor en el buscador.
  const busquedaCobranzasRef = useRef<HTMLInputElement>(null);
  const pagoRealizadoEnDrawerRef = useRef(false);
  const [enfocarBusquedaCobro, setEnfocarBusquedaCobro] = useState(false);
  const [busquedaComprobantesState, setBusquedaComprobantesState] = useState<{
    query: string;
    nonce: number;
  }>({ query: '', nonce: 0 });

  const enfocarBuscadorMostradorSiCorresponde = useCallback(() => {
    const esPunteroFino =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: fine)').matches;
    if (!esPunteroFino) return;
    window.requestAnimationFrame(() => {
      busquedaCobranzasRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    if (!enfocarBusquedaCobro || subTab !== 'cobranzas') return;
    busquedaCobranzasRef.current?.focus();
    setEnfocarBusquedaCobro(false);
  }, [enfocarBusquedaCobro, subTab]);

  // Datos principales con react-query: al volver a Tesorería se muestran al instante desde la
  // caché y se refrescan en segundo plano; las acciones invalidan las consultas.
  const queryClient = useQueryClient();
  const usuarioId = useAuthStore((s) => s.usuario?.id);
  const hayTabs = tabsDisponibles.length > 0;
  const listaDe = (res: { data: unknown }) => (Array.isArray(res.data) ? (res.data as any[]) : []);
  const opcionesTesoreria = { refetchOnMount: 'always' as const };

  // Desde octubre, "Planes y conceptos" deja ver y preparar también el ciclo que viene.
  const proximoCiclo =
    !esHistorico && obtenerCicloAPreparar(false) !== null ? cicloActual + 1 : null;
  const [verProximoCiclo, setVerProximoCiclo] = useState(false);
  const cicloPlanes =
    verProximoCiclo && proximoCiclo !== null && subTab === 'planes' ? proximoCiclo : cicloAnio;

  const planesQuery = useQuery({
    queryKey: ['tesoreria-planes', usuarioId, cicloPlanes],
    enabled: hayTabs && puedeVerPlanesYConceptos,
    ...opcionesTesoreria,
    queryFn: async () =>
      listaDe(await api.get(`/tesoreria/planes-mensuales?cicloAnio=${cicloPlanes}`)),
  });
  const conceptosQuery = useQuery({
    queryKey: ['tesoreria-conceptos', usuarioId, cicloPlanes],
    enabled: hayTabs && puedeVerPlanesYConceptos,
    ...opcionesTesoreria,
    queryFn: async () => listaDe(await api.get(`/tesoreria/conceptos?cicloAnio=${cicloPlanes}`)),
  });
  const familiasQuery = useQuery({
    queryKey: ['tesoreria-familias', usuarioId],
    enabled: hayTabs && puedeVerCobranzas,
    ...opcionesTesoreria,
    queryFn: async () => listaDe(await api.get('/tesoreria/familias')),
  });
  const mostradorQuery = useQuery({
    queryKey: ['tesoreria-mostrador', usuarioId, activeUnitId],
    enabled: hayTabs && puedeVerDatosCobranzas,
    ...opcionesTesoreria,
    queryFn: async () =>
      (
        await api.get('/tesoreria/mostrador', {
          params: activeUnitId !== 'ALL' ? { unidadId: activeUnitId } : {},
        })
      ).data as RespuestaMostrador,
  });
  // Misma clave que el selector de unidad del AppShell e Inicio.
  const unidadesQuery = useQuery({
    queryKey: ['unidades-org', usuarioId],
    enabled: hayTabs && caps.canViewOrganizacion,
    queryFn: async () => listaDe(await api.get('/organizacion/unidades')),
  });
  const cuentasQuery = useQuery({
    queryKey: ['tesoreria-cuentas-precarga', usuarioId],
    enabled: hayTabs && caps.canSeeCajaContabilidad,
    ...opcionesTesoreria,
    queryFn: async () => listaDe(await api.get('/tesoreria/cuentas?ambito=caja')),
  });

  const planesMensuales = useMemo(() => planesQuery.data ?? [], [planesQuery.data]);
  const conceptos = useMemo(() => conceptosQuery.data ?? [], [conceptosQuery.data]);
  const cicloAPreparar = esHistorico
    ? null
    : obtenerCicloAPreparar(cicloPlanes === cicloActual && planesQuery.data?.length === 0);
  const familias = useMemo(() => familiasQuery.data ?? [], [familiasQuery.data]);
  const unidades = useMemo(() => unidadesQuery.data ?? [], [unidadesQuery.data]);

  const consultasPrincipales = [
    { nombre: 'planes', q: planesQuery },
    { nombre: 'conceptos', q: conceptosQuery },
    { nombre: 'familias', q: familiasQuery },
    { nombre: 'mostrador', q: mostradorQuery },
    { nombre: 'unidades', q: unidadesQuery },
    { nombre: 'cuentas', q: cuentasQuery },
  ];
  const cargando = consultasPrincipales.some(({ q }) => q.isFetching);
  const fallos = consultasPrincipales.filter(({ q }) => q.isError);
  const hayDatosGuardados = planesMensuales.length > 0 || conceptos.length > 0 || familias.length > 0;
  const error =
    fallos.length === 0
      ? null
      : fallos.some(({ q }) => esErrorOffline(q.error))
        ? // Tesorería no se descarga para el modo campamento (datos financieros; cobrar requiere conexión).
          hayDatosGuardados
          ? 'Sin conexión: mostrando lo último que se vio en este dispositivo. Para cobrar o registrar movimientos necesitás conexión.'
          : 'Sin conexión: Tesorería no se descarga para usar sin internet. Conectate para ver cobranzas, planes y caja.'
        : `No se pudieron cargar: ${fallos.map(({ nombre }) => nombre).join(', ')}. Los datos que ves pueden estar incompletos.`;

  // Pre-cachear libro diario de las cuentas para resiliencia offline (el interceptor guarda la respuesta).
  useEffect(() => {
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (!online || !cuentasQuery.data) return;
    for (const c of cuentasQuery.data.slice(0, 10)) {
      if (c?.id) api.get(`/tesoreria/cuentas/${c.id}/libro-diario`).catch(() => {});
    }
  }, [cuentasQuery.data]);

  /** Refresca los datos de Tesorería; la promesa termina cuando se recargaron las consultas activas. */
  const cargarDatos = useCallback(
    () =>
      queryClient.invalidateQueries({
        predicate: (query) =>
          [
            'tesoreria-planes',
            'tesoreria-conceptos',
            'tesoreria-familias',
            'tesoreria-mostrador',
            'tesoreria-cuentas-precarga',
            'tesoreria-morosidad',
            'tesoreria-detalle-cobro',
          ].includes(String(query.queryKey[0])),
      }),
    [queryClient],
  );

  // Buscador de Cobranzas y Miembros (persistido en URL ?q=)
  const [busquedaCobranzas, setBusquedaCobranzas, { onBlur: onBlurBusquedaCobranzas }] =
    useTextoFiltroUrl('q');

  // Drawer de Cobro
  const [cobroDrawerAbierto, setCobroDrawerAbierto] = useState(false);
  const [cobroEnCurso, setCobroEnCurso] = useState(false);
  const [cargandoEstadoCuenta, setCargandoEstadoCuenta] = useState(false);
  const [vistaCobranzas, setVistaCobranzas] = useState<'familias' | 'morosidad'>('familias');

  // Foco automático en el buscador al entrar al mostrador en escritorio
  useEffect(() => {
    if (subTab !== 'cobranzas' || vistaCobranzas !== 'familias') return;
    enfocarBuscadorMostradorSiCorresponde();
  }, [subTab, vistaCobranzas, enfocarBuscadorMostradorSiCorresponde]);
  const [estadoCuentaCobro, setEstadoCuentaCobro] = useState<{
    miembro: any;
    cargos: any[];
    subtituloCabecera?: string;
  } | null>(null);

  // Drawer Editar Familia
  const [familiaDrawerAbierta, setFamiliaDrawerAbierta] = useState(false);
  const [familiaAEditar, setFamiliaAEditar] = useState<any | null>(null);

  // Drawer de detalle / pendientes de un cobro mensual o puntual
  const [detalleCobroTarget, setDetalleCobroTarget] = useState<CobroDetalleTarget | null>(null);

  // Modales de Planes, Campamentos y Rubros
  const [modalPlanAbierto, setModalPlanAbierto] = useState(false);
  const [modalPrepararAbierto, setModalPrepararAbierto] = useState(false);
  const [planAEditar, setPlanAEditar] = useState<any | null>(null);
  const [modalCampamentoAbierto, setModalCampamentoAbierto] = useState(false);
  const [conceptoAEditar, setConceptoAEditar] = useState<any | null>(null);
  const [modalGestionRubrosAbierto, setModalGestionRubrosAbierto] = useState(false);
  const [sincronizandoPlanKey, setSincronizandoPlanKey] = useState<string | null>(null);

  // Diálogo de impacto
  const [impactoDialog, setImpactoDialog] = useState<ImpactoDialogState | null>(null);
  const [ejecutandoImpacto, setEjecutandoImpacto] = useState(false);


  const unidadesEnAlcance = useMemo(
    () => filtrarUnidadesPorAlcance(unidades, { esGlobal: caps.esGlobal, asignaciones }),
    [unidades, caps.esGlobal, asignaciones],
  );

  // Abrir Drawer de Cobro cargando estado de cuenta actualizado
  const abrirCobroMiembro = async (miembro: {
    id: number;
    nombre: string;
    apellido: string;
    dni: string;
  }) => {
    setCobroDrawerAbierto(true);
    setCargandoEstadoCuenta(true);
    setEstadoCuentaCobro({ miembro, cargos: [] });
    try {
      const res = await api.get(`/tesoreria/estado-cuenta/${miembro.id}`);
      const saldoAFavor = Number(
        res.data?.resumen?.saldoAFavor ?? res.data?.usuario?.saldoAFavor ?? 0,
      );
      setEstadoCuentaCobro({
        miembro: {
          ...(res.data?.usuario ?? miembro),
          id: miembro.id,
          nombre: res.data?.usuario?.nombre ?? miembro.nombre,
          apellido: res.data?.usuario?.apellido ?? miembro.apellido,
          dni: res.data?.usuario?.dni ?? miembro.dni,
          saldoAFavor,
        },
        cargos: Array.isArray(res.data?.cargos) ? res.data.cargos : [],
      });
    } catch (err) {
      mostrarToast(
        traducirErrorAmigable(err, 'No se pudo obtener el estado de cuenta del miembro.'),
        'error',
      );
      setCobroDrawerAbierto(false);
      setEstadoCuentaCobro(null);
    } finally {
      setCargandoEstadoCuenta(false);
    }
  };

  const abrirCobroFamilia = async (fam: { nombreFamilia?: string; miembros?: any[] }) => {
    const miembrosActivos = (Array.isArray(fam.miembros) ? fam.miembros : []).filter(
      (m) =>
        m &&
        m.activo !== false &&
        tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m),
    );
    if (miembrosActivos.length === 0) return;

    const totalActivosFamilia = (Array.isArray(fam.miembros) ? fam.miembros : []).filter(
      (m) => m && m.activo !== false,
    ).length;

    setCobroDrawerAbierto(true);
    setCargandoEstadoCuenta(true);
    setEstadoCuentaCobro({
      miembro: miembrosActivos[0],
      cargos: [],
      subtituloCabecera: fam.nombreFamilia,
    });
    try {
      const respuestas = await Promise.allSettled(
        miembrosActivos.map(async (m) => {
          const res = await api.get(`/tesoreria/estado-cuenta/${m.id}`);
          const saldoAFavor = Number(
            res.data?.resumen?.saldoAFavor ?? res.data?.usuario?.saldoAFavor ?? 0,
          );
          const cargos = (Array.isArray(res.data?.cargos) ? res.data.cargos : [])
            .filter((c: any) => c.estado === 'PENDIENTE' || c.estado === 'PARCIAL')
            .map((c: any) => ({ ...c, titularNombre: m.nombre }));
          return {
            miembro: {
              ...(res.data?.usuario ?? m),
              id: m.id,
              nombre: res.data?.usuario?.nombre ?? m.nombre,
              apellido: res.data?.usuario?.apellido ?? m.apellido,
              dni: res.data?.usuario?.dni ?? m.dni,
              saldoAFavor,
            },
            cargos,
          };
        }),
      );

      const exitosas = respuestas
        .filter((r): r is PromiseFulfilledResult<{ miembro: any; cargos: any[] }> => r.status === 'fulfilled')
        .map((r) => r.value);
      const fallidas = respuestas.length - exitosas.length;

      if (exitosas.length === 0) {
        throw new Error('No se pudo consultar ningún integrante de la familia.');
      }
      if (fallidas > 0) {
        mostrarToast(
          `No se pudieron cargar las cuotas de ${fallidas} integrante${fallidas === 1 ? '' : 's'}. Verificá los montos antes de cobrar.`,
          'advertencia',
        );
      }

      const todosCargos = exitosas.flatMap((e) => e.cargos);
      const titular =
        exitosas.find((e) => Number(e.miembro.saldoAFavor ?? 0) > 0)?.miembro ??
        exitosas.find((e) => e.cargos.length > 0)?.miembro ??
        exitosas[0].miembro;

      const otrosConSaldo = exitosas
        .filter((e) => e.miembro.id !== titular.id && Number(e.miembro.saldoAFavor ?? 0) > 0)
        .map((e) => `${e.miembro.nombre}: ${formatearMoneda(Number(e.miembro.saldoAFavor))}`);

      const detallesSubtitulo = [fam.nombreFamilia].filter(Boolean);
      if (totalActivosFamilia > miembrosActivos.length) {
        detallesSubtitulo.push(
          `Incluye ${miembrosActivos.length} de ${totalActivosFamilia} integrantes en tu alcance`,
        );
      }
      if (otrosConSaldo.length > 0) {
        detallesSubtitulo.push(`Saldo a favor adicional (${otrosConSaldo.join(', ')})`);
      }

      setEstadoCuentaCobro({
        miembro: titular,
        cargos: todosCargos,
        subtituloCabecera: detallesSubtitulo.join(' · '),
      });
    } catch (err) {
      mostrarToast(
        traducirErrorAmigable(err, 'No se pudo obtener el estado de cuenta de la familia.'),
        'error',
      );
      setCobroDrawerAbierto(false);
      setEstadoCuentaCobro(null);
    } finally {
      setCargandoEstadoCuenta(false);
    }
  };

  const familiasEnUnidadCount = useMemo(() => {
    if (activeUnitId === 'ALL') return familias.length;
    return familias.filter((fam) => {
      const miembros: any[] = Array.isArray(fam.miembros) ? fam.miembros : [];
      return miembros.some((m) =>
        (m.asignaciones || []).some(
          (a: any) =>
            a.activo !== false &&
            (a.unidadId === activeUnitId || a.unidad?.id === activeUnitId),
        ),
      );
    }).length;
  }, [familias, activeUnitId]);

  // Filtrado de planes y conceptos por activeUnitId
  const planesFiltrados = useMemo(() => {
    if (activeUnitId === 'ALL') return planesMensuales;
    return planesMensuales.filter(
      (p) => p.unidadId == null || p.unidadId === activeUnitId,
    );
  }, [planesMensuales, activeUnitId]);

  const conceptosPuntuales = useMemo(() => {
    const soloPuntuales = conceptos.filter((c) => !c.planCuotaMensualId);
    if (activeUnitId === 'ALL') return soloPuntuales;
    return soloPuntuales.filter((c) => {
      const { unidadesIds } = obtenerUnidadesConcepto(c);
      return unidadesIds.length === 0 || unidadesIds.includes(activeUnitId);
    });
  }, [conceptos, activeUnitId]);

  // 1-Tap sincronización de mes en plan anual (con diálogo de impacto si desactiva un mes con pagos)
  const ejecutarSyncMesPlan = async (plan: any, mesNum: number, desactivando: boolean) => {
    const mesesActuales: number[] = Array.isArray(plan.mesesHabilitadosJson)
      ? plan.mesesHabilitadosJson
      : [];
    const nuevosMeses = desactivando
      ? mesesActuales.filter((m) => m !== mesNum)
      : [...mesesActuales, mesNum].sort((a, b) => a - b);

    setSincronizandoPlanKey(`${plan.id}-${mesNum}`);
    try {
      await api.post(`/tesoreria/planes-mensuales/${plan.id}/sincronizar-meses`, {
        mesesHabilitados: nuevosMeses,
      });
      mostrarToast(
        desactivando
          ? `${NOMBRES_MESES_LARGOS[mesNum]} desmarcado (los pagos realizados pasaron a Saldo a Favor).`
          : `Cuota de ${NOMBRES_MESES_LARGOS[mesNum]} habilitada.`,
      );
      await cargarDatos();
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo actualizar el mes del plan.'), 'error');
    } finally {
      setSincronizandoPlanKey(null);
    }
  };

  const handleToggleMesPlan = (plan: any, mesNum: number) => {
    if (sincronizandoPlanKey?.startsWith(`${plan.id}-`)) return;
    const mesesActuales: number[] = Array.isArray(plan.mesesHabilitadosJson)
      ? plan.mesesHabilitadosJson
      : [];
    const estaHabilitado = mesesActuales.includes(mesNum);
    const cobradoPlan = Number(
      plan.recaudacion?.totalRecaudado ?? plan.resumenRecaudacion?.totalRecaudado ?? 0,
    );

    if (estaHabilitado) {
      setImpactoDialog({
        titulo: `Desactivar ${NOMBRES_MESES_LARGOS[mesNum]}`,
        mensaje: `Vas a deshabilitar el cobro de ${NOMBRES_MESES_LARGOS[mesNum]} en "${plan.nombre}".`,
        impacto:
          cobradoPlan > 0
            ? `El plan registra ${formatearMoneda(cobradoPlan)} recaudados. Si este mes tenía pagos aplicados, esos importes pasarán automáticamente al Saldo a Favor de cada integrante.`
            : 'Se anularán las cuotas de este mes de todos los integrantes del plan que aún no tengan pagos.',
        tipoImpacto: 'warn',
        textoConfirmar: `Sí, desactivar ${NOMBRES_MESES_CORTOS[mesNum]}`,
        peligroso: true,
        onConfirmar: async () => {
          setEjecutandoImpacto(true);
          try {
            await ejecutarSyncMesPlan(plan, mesNum, true);
            setImpactoDialog(null);
          } finally {
            setEjecutandoImpacto(false);
          }
        },
      });
      return;
    }

    void ejecutarSyncMesPlan(plan, mesNum, estaHabilitado);
  };

  // Eliminar Plan Mensual con ConfirmImpactDialog + Toast Deshacer si cobrado === 0
  const solicitarEliminarPlan = (plan: any) => {
    const cobrado = Number(
      plan.recaudacion?.totalRecaudado ?? plan.resumenRecaudacion?.totalRecaudado ?? 0,
    );
    setImpactoDialog({
      titulo: 'Eliminar cobro mensual',
      mensaje: `¿Confirmás eliminar "${plan.nombre}"?`,
      impacto:
        cobrado > 0
          ? `Se liberarán ${formatearMoneda(cobrado)} ya abonados hacia el Saldo a Favor de las familias y se anularán las cuotas pendientes.`
          : 'Se eliminarán todas las cuotas pendientes generadas por este plan (0 pagos registrados).',
      tipoImpacto: cobrado > 0 ? 'warn' : 'danger',
      textoConfirmar: 'Sí, eliminar plan',
      peligroso: true,
      onConfirmar: async () => {
        const planBackup = { ...plan };
        setEjecutandoImpacto(true);
        try {
          await api.delete(`/tesoreria/planes-mensuales/${plan.id}`);
          setImpactoDialog(null);
          await cargarDatos();

          if (cobrado === 0) {
            mostrarToastConDeshacer(
              `Plan "${planBackup.nombre}" eliminado.`,
              async () => {
                try {
                  const meses = Array.isArray(planBackup.mesesHabilitadosJson)
                    ? planBackup.mesesHabilitadosJson
                    : Array.isArray(planBackup.mesesHabilitados)
                      ? planBackup.mesesHabilitados
                      : [];
                  await api.post('/tesoreria/planes-mensuales', {
                    nombre: planBackup.nombre,
                    montoMensual: Number(planBackup.montoMensual || planBackup.montoBase || 0),
                    cicloAnio: planBackup.cicloAnio,
                    diaVencimiento: planBackup.diaVencimiento || 10,
                    mesesHabilitados: meses,
                    destinatarioTipo: planBackup.destinatarioTipo || 'PROTAGONISTAS',
                    unidadId: planBackup.unidadId || undefined,
                    rubroId: planBackup.rubroId || undefined,
                    permiteDescuentoHermanos: planBackup.permiteDescuentoHermanos ?? true,
                    porcentajeDescuentoHermanos: planBackup.porcentajeDescuentoHermanos
                      ? Number(planBackup.porcentajeDescuentoHermanos)
                      : undefined,
                    excepcionesIds: Array.isArray(planBackup.excepcionesJson)
                      ? planBackup.excepcionesJson
                      : [],
                  });
                  await cargarDatos();
                  mostrarToast(`Plan "${planBackup.nombre}" restaurado.`);
                } catch (err) {
                  mostrarToast(
                    traducirErrorAmigable(err, 'No se pudo restaurar el plan.'),
                    'error',
                  );
                }
              },
            );
          } else {
            mostrarToast(`Plan "${planBackup.nombre}" eliminado.`);
          }
        } catch (err) {
          mostrarToast(
            traducirErrorAmigable(err, 'No se pudo eliminar el plan mensual.'),
            'error',
          );
        } finally {
          setEjecutandoImpacto(false);
        }
      },
    });
  };

  // Eliminar Concepto / Campamento con ConfirmImpactDialog + Toast Deshacer si cobrado === 0
  const solicitarEliminarConcepto = (con: any) => {
    const cobrado = Number(
      con.recaudacion?.totalRecaudado ?? con.resumenRecaudacion?.totalRecaudado ?? 0,
    );
    setImpactoDialog({
      titulo: 'Eliminar cobro puntual',
      mensaje: `¿Seguro que querés eliminar "${con.nombre}"?`,
      impacto:
        cobrado > 0
          ? `Los ${formatearMoneda(cobrado)} abonados por los miembros pasarán automáticamente a su Saldo a Favor.`
          : 'Se anularán las deudas pendientes de este concepto (0 pagos registrados).',
      tipoImpacto: cobrado > 0 ? 'warn' : 'danger',
      textoConfirmar: 'Sí, eliminar concepto',
      peligroso: true,
      onConfirmar: async () => {
        const conBackup = { ...con };
        setEjecutandoImpacto(true);
        try {
          await api.delete(`/tesoreria/conceptos/${con.id}`);
          setImpactoDialog(null);
          await cargarDatos();

          if (cobrado === 0) {
            mostrarToastConDeshacer(
              `"${conBackup.nombre}" eliminado.`,
              async () => {
                try {
                  await api.post('/tesoreria/conceptos', {
                    nombre: conBackup.nombre,
                    tipo: conBackup.tipo,
                    montoBase: Number(conBackup.montoBase),
                    cicloAnio: conBackup.cicloAnio,
                    fechaVencimiento: conBackup.fechaVencimiento
                      ? String(conBackup.fechaVencimiento).slice(0, 10)
                      : undefined,
                    permiteDescuentoHermanos: conBackup.permiteDescuentoHermanos ?? true,
                    porcentajeDescuentoHermanos: conBackup.porcentajeDescuentoHermanos
                      ? Number(conBackup.porcentajeDescuentoHermanos)
                      : undefined,
                    esParaEducadores: conBackup.esParaEducadores ?? false,
                    destinatarioTipo: conBackup.destinatarioTipo || 'TODOS',
                    excepcionesIds: Array.isArray(conBackup.excepcionesJson)
                      ? conBackup.excepcionesJson
                      : [],
                    rubroId: conBackup.rubroId || undefined,
                    unidadesIds: obtenerUnidadesConcepto(conBackup).unidadesIds,
                    generarCargosInmediatos: true,
                  });
                  await cargarDatos();
                  mostrarToast(`"${conBackup.nombre}" restaurado.`);
                } catch (err) {
                  mostrarToast(
                    traducirErrorAmigable(err, 'No se pudo restaurar el concepto.'),
                    'error',
                  );
                }
              },
            );
          } else {
            mostrarToast(`"${conBackup.nombre}" eliminado.`);
          }
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err, 'No se pudo eliminar el concepto.'), 'error');
        } finally {
          setEjecutandoImpacto(false);
        }
      },
    });
  };

  if (tabsDisponibles.length === 0) {
    return (
      <div className="s-card rounded-2xl p-8 text-center text-sm text-ink-muted">
        No tenés permisos habilitados para operar el módulo de Tesorería.
      </div>
    );
  }

  return (
    <div className="s-zona-tactil space-y-3 sm:space-y-4 s-anim-view">
      {/* Cabecera de módulo + SegmentedTabs por capacidades (compacta en celular) */}
      <section className="s-card rounded-2xl p-3 sm:p-5 space-y-3 sm:space-y-4">
        <div className="flex flex-col @3xl/main:flex-row @3xl/main:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
                Tesorería y finanzas
              </h1>
            </div>
            <p className="hidden sm:block text-sm text-ink-muted">
              Cobranzas familiares, cobros mensuales, cobros puntuales, libro diario y balance del grupo.
            </p>
          </div>

          <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              loading={cargando}
              onClick={() => void cargarDatos()}
              aria-label="Actualizar"
              title="Actualizar"
              className="min-w-9 [@media(pointer:coarse)]:min-w-11 sm:min-w-0 order-3 sm:order-1"
            >
              <RefreshCw className="w-4 h-4" />
              <span className="hidden sm:inline">Actualizar</span>
            </Button>
            {caps.canGestionarRubros && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setModalGestionRubrosAbierto(true)}
                aria-label="Rubros contables"
                title="Rubros contables"
                className="min-w-9 [@media(pointer:coarse)]:min-w-11 sm:min-w-0 order-2"
              >
                <Tag className="w-4 h-4" />
                <span className="hidden sm:inline">Rubros contables</span>
              </Button>
            )}
            {puedeCobrarEnCiclo &&
              puedeBuscarMiembros &&
              !(subTab === 'cobranzas' && vistaCobranzas === 'familias') && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="flex-1 sm:flex-initial order-1 sm:order-3"
                onClick={() => {
                  if (subTab !== 'cobranzas') cambiarSubTab('cobranzas');
                  if (vistaCobranzas !== 'familias') setVistaCobranzas('familias');
                  setEnfocarBusquedaCobro(true);
                }}
              >
                <CreditCard className="w-4 h-4" />
                <span>Cobrar a…</span>
              </Button>
            )}
          </div>
        </div>

        <SegmentedTabs
          items={tabsDisponibles}
          activeId={subTab}
          onChange={cambiarSubTab}
          ariaLabel="Subsecciones de tesorería"
        />
      </section>

      {/* Resumen compacto de indicadores (solo en Planes y conceptos) */}
      {(puedeVerCobranzas || puedeVerPlanesYConceptos) && subTab === 'planes' && (
        <section className="grid grid-cols-2 @4xl/main:grid-cols-4 gap-2.5 sm:gap-3">
          {puedeVerCobranzas && (
          <KpiCard
            label="Grupos familiares"
            value={cargando && familias.length === 0 ? '—' : familiasEnUnidadCount}
            hint="Con descuento por hermanos"
            icon={<Users className="w-4 h-4" />}
            tone="brand"
          />
          )}
          {puedeVerPlanesYConceptos && (
            <>
          <KpiCard
            label="Cobros mensuales"
            value={cargando && planesMensuales.length === 0 ? '—' : planesFiltrados.length}
            hint="Planes activos del ciclo"
            icon={<Layers className="w-4 h-4" />}
            tone="info"
          />
          <KpiCard
            label="Cobros puntuales"
            value={cargando && conceptos.length === 0 ? '—' : conceptosPuntuales.length}
            hint="Conceptos y eventos"
            icon={<Tent className="w-4 h-4" />}
            tone="warn"
          />
          <KpiCard
            label="Recaudado (planes)"
            value={
              cargando && planesMensuales.length === 0
                ? '—'
                : formatearMoneda(
                    planesFiltrados.reduce(
                      (acc, p) =>
                        acc + Number((p.resumenRecaudacion ?? p.recaudacion)?.totalRecaudado ?? 0),
                      0,
                    ),
                  )
            }
            hint="Sobre planes visibles"
            icon={<CreditCard className="w-4 h-4" />}
            tone="ok"
          />
            </>
          )}
        </section>
      )}

      {error && (
        <div role="alert" className="s-badge-warn rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => void cargarDatos()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* SUB-TAB 1: COBRANZAS Y FAMILIAS */}
      {subTab === 'cobranzas' && puedeVerCobranzas && (
        <div key="cobranzas" className="space-y-4 s-anim-tab">
          {puedeVerMorosidad && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SegmentedTabs
                variant="underline"
                items={[
                  { id: 'familias', label: 'Mostrador de cobros' },
                  { id: 'morosidad', label: 'Estado de morosidad' },
                ]}
                activeId={vistaCobranzas}
                onChange={(id) => setVistaCobranzas(id as 'familias' | 'morosidad')}
                ariaLabel="Vistas de cobranzas"
              />
            </div>
          )}

          {puedeVerMorosidad && vistaCobranzas === 'morosidad' ? (
            <PanelMorosidadTesoreria
              cicloAnio={cicloAnio}
              unidadIdFiltro={activeUnitId !== 'ALL' ? activeUnitId : undefined}
              puedeCobrar={puedeCobrarEnCiclo}
              puedeCobrarFila={(m) =>
                tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m)
              }
              onCobrarMiembro={(m) => void abrirCobroMiembro(m)}
            />
          ) : (
            <PanelMostradorCobranzas
              mostrador={mostradorQuery.data}
              cargandoMostrador={mostradorQuery.isLoading || familiasQuery.isLoading}
              errorMostrador={mostradorQuery.isError}
              familias={familias}
              activeUnitId={activeUnitId}
              esHistorico={esHistorico}
              busqueda={busquedaCobranzas}
              onBusquedaChange={setBusquedaCobranzas}
              onBusquedaBlur={onBlurBusquedaCobranzas}
              busquedaInputRef={busquedaCobranzasRef}
              puedeCobrar={puedeCobrarEnCiclo}
              puedeVerMontos={puedeVerDatosCobranzas}
              puedeEditarDescuentoFamilia={puedeEditarDescuentoFamilia}
              esGlobalCobranzas={esGlobalCobranzas}
              esGlobalFamilias={esGlobalFamilias}
              puedeVerMiembros={caps.canViewMiembros}
              asignaciones={asignaciones}
              unidadesAsignadasIds={caps.unidadesAsignadasIds}
              esUnidad={caps.esUnidad}
              onCobrarMiembro={(m) => void abrirCobroMiembro(m)}
              onCobrarFamilia={(fam) => void abrirCobroFamilia(fam)}
              onAbrirFichaCuotas={(miembroId) =>
                navigate(`/miembros/${miembroId}?tab=cuotas`, {
                  state: crearEstadoRetornoLista(
                    construirUrlLista('/tesoreria', searchParams, {
                      sub: subTab,
                      q: busquedaCobranzas.trim() || null,
                    }),
                    'Tesorería',
                  ),
                })
              }
              onEditarFamilia={(fam) => {
                setFamiliaAEditar(fam);
                setFamiliaDrawerAbierta(true);
              }}
              onVerComprobantesDe={(criterio) => {
                setBusquedaComprobantesState((prev) => ({
                  query: criterio,
                  nonce: prev.nonce + 1,
                }));
                cambiarSubTab('comprobantes');
              }}
            />
          )}
        </div>
      )}

      {/* SUB-TAB 2: PLANES Y CONCEPTOS */}
      {subTab === 'planes' && puedeVerPlanesYConceptos && (
        <div key="planes" className="space-y-6 s-anim-tab">
          {(proximoCiclo !== null || cicloAPreparar !== null) && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {proximoCiclo !== null ? (
                <SegmentedTabs
                  variant="underline"
                  items={[
                    { id: 'actual', label: `Ciclo ${cicloActual}` },
                    { id: 'proximo', label: `Ciclo ${proximoCiclo}` },
                  ]}
                  activeId={cicloPlanes === proximoCiclo ? 'proximo' : 'actual'}
                  onChange={(id) => setVerProximoCiclo(id === 'proximo')}
                  ariaLabel="Ciclo de los cobros"
                />
              ) : (
                <span />
              )}
              {puedeCrearConceptosYPlanes && cicloAPreparar !== null && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setModalPrepararAbierto(true)}
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>Preparar {cicloAPreparar}</span>
                </Button>
              )}
            </div>
          )}

          {/* Bloque A: Cobros Mensuales */}
          <section className="s-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
                  <Layers className="w-5 h-5 text-brand" />
                  <span>Cobros mensuales</span>
                </h2>
                <p className="text-[13px] text-ink-muted mt-0.5">
                  Tocá cualquier mes para habilitar o desactivar su cobro en el ciclo.
                </p>
              </div>
              {puedeCrearConceptosYPlanes && (
                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  onClick={() => {
                    setPlanAEditar(null);
                    setModalPlanAbierto(true);
                  }}
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Nuevo cobro mensual</span>
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 @4xl/main:grid-cols-2 gap-4">
              {planesFiltrados.map((plan) => {
                const mesesHabilitados: number[] = Array.isArray(plan.mesesHabilitadosJson)
                  ? plan.mesesHabilitadosJson
                  : [];
                const excepciones: number[] = Array.isArray(plan.excepcionesJson)
                  ? plan.excepcionesJson
                  : [];
                const rec = plan.resumenRecaudacion ?? plan.recaudacion;
                const puedeEditarPlan =
                  puedeCrearConceptosYPlanes &&
                  puedeModificarPorAlcanceUnidad(plan.unidadId, {
                    esGlobal: esGlobalPlanes,
                    unidadesEnAlcanceIds: caps.unidadesAsignadasIds,
                  });

                return (
                  <div
                    key={plan.id}
                    className="@container p-5 rounded-2xl border border-rule bg-paper-2 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <h3 className="font-extrabold text-ink text-base leading-snug truncate">
                            {plan.nombre}
                          </h3>
                          <p className="text-[13px] text-ink-muted mt-0.5">
                            {plan.unidad ? plan.unidad.nombre : 'Todo el grupo scout'} •{' '}
                            {plan.destinatarioTipo === 'EDUCADORES'
                              ? 'Educadores'
                              : plan.destinatarioTipo === 'PROTAGONISTAS'
                                ? 'Protagonistas'
                                : 'Todos'}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xl font-black text-ink s-tabular block">
                            {formatearMoneda(plan.montoMensual)}
                          </span>
                          <span className="text-xs text-ink-muted font-medium">por mes</span>
                        </div>
                      </div>

                      {/* Matriz 12 meses 1-tap */}
                      <div className="grid grid-cols-6 @lg:grid-cols-12 gap-1.5">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => {
                          const activo = mesesHabilitados.includes(num);
                          const cargandoMes = sincronizandoPlanKey === `${plan.id}-${num}`;
                          // Bloquear todo el plan mientras sincroniza: dos toques seguidos partirían
                          // del mismo mesesHabilitadosJson y el segundo pisaría al primero.
                          const planSincronizando = Boolean(
                            sincronizandoPlanKey?.startsWith(`${plan.id}-`),
                          );
                          return (
                            <button
                              aria-pressed={activo}
                              key={num}
                              type="button"
                              aria-label={`${NOMBRES_MESES_LARGOS[num]}: ${activo ? 'habilitado' : 'deshabilitado'}`}
                              disabled={!puedeEditarPlan || planSincronizando}
                              onClick={() => puedeEditarPlan && handleToggleMesPlan(plan, num)}
                              className={`min-h-[42px] py-1 px-0.5 rounded-xl text-center font-bold text-xs transition flex flex-col items-center justify-center gap-0.5 border ${
                                !puedeEditarPlan ? 'cursor-default' : 'cursor-pointer'
                              } ${
                                activo
                                  ? 'bg-brand text-brand-contrast border-brand font-extrabold hover:opacity-90'
                                  : 'bg-surface text-ink-muted border-rule hover:border-brand'
                              }`}
                            >
                              <span>{NOMBRES_MESES_CORTOS[num]}</span>
                              {cargandoMes ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : activo ? (
                                <Check className="w-3.5 h-3.5 stroke-[3]" />
                              ) : (
                                <span className="text-xs opacity-40">·</span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {rec && rec.totalCargos > 0 && (() => {
                        const pendientesCount =
                          (rec.cargosPendientes ?? 0) + (rec.cargosParciales ?? 0);
                        return (
                          <div className="p-3.5 rounded-xl bg-surface border border-rule space-y-2 text-[13px]">
                            <div className="flex items-center justify-between">
                              <span className="text-ink-muted">
                                Cobrado:{' '}
                                <strong className="text-ink s-tabular">
                                  {formatearMoneda(rec.totalRecaudado)}
                                </strong>
                              </span>
                              <span className="text-ink-muted">
                                Pendiente:{' '}
                                <strong className="text-rose-600 dark:text-rose-400 s-tabular">
                                  {formatearMoneda(rec.totalPendiente)}
                                </strong>
                              </span>
                            </div>
                            <div className="w-full h-1.5 bg-paper-3 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-brand rounded-full"
                                style={{ width: `${Math.min(100, rec.porcentajeCobrado || 0)}%` }}
                              />
                            </div>
                            <div className="flex items-center justify-between text-xs text-ink-muted">
                              <span>
                                {rec.cargosPagados} de {rec.totalCargos} cobros al día
                                {pendientesCount > 0 ? ` · ${pendientesCount} pend.` : ''}
                              </span>
                              <span className="font-bold text-ink">{rec.porcentajeCobrado}%</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setDetalleCobroTarget({
                                  tipo: 'PLAN',
                                  id: plan.id,
                                  nombre: plan.nombre,
                                  cicloAnio: plan.cicloAnio,
                                  montoReferencia: Number(plan.montoMensual),
                                  subtitulo: plan.unidad ? plan.unidad.nombre : 'Todo el grupo scout',
                                })
                              }
                              className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 hover:border-brand/40 text-xs font-bold text-ink flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 text-brand" />
                              <span>
                                {pendientesCount > 0
                                  ? `Ver pendientes (${pendientesCount})`
                                  : `Ver pagados (${rec.totalCargos})`}
                              </span>
                            </button>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="pt-3 border-t border-rule flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink-muted">
                        {mesesHabilitados.length} de 12 meses activos
                        {excepciones.length > 0 && ` • ${excepciones.length} becados`}
                      </span>

                      {puedeEditarPlan && (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setPlanAEditar(plan);
                              setModalPlanAbierto(true);
                            }}
                          >
                            <Pencil className="w-4 h-4" />
                            <span>Editar</span>
                          </Button>
                          <Button
                            type="button"
                            variant="danger-ghost"
                            size="sm"
                            aria-label={`Eliminar plan ${plan.nombre}`}
                            onClick={() => solicitarEliminarPlan(plan)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {planesFiltrados.length === 0 && !cargando && (
                <div className="col-span-full py-8 text-center text-sm text-ink-muted">
                  No hay cobros mensuales creados en el ciclo {cicloPlanes}.
                </div>
              )}
            </div>
          </section>

          {/* Bloque B: Cobros Puntuales */}
          <section className="s-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
                  <Tent className="w-5 h-5 text-brand" />
                  <span>Cobros puntuales</span>
                </h2>
                <p className="text-[13px] text-ink-muted mt-0.5">
                  Cobros especiales con destinatarios configurables y exenciones individuales.
                </p>
              </div>
              {puedeCrearConceptosYPlanes && (
                <Button
                  type="button"
                  variant="tonal"
                  size="sm"
                  onClick={() => {
                    setConceptoAEditar(null);
                    setModalCampamentoAbierto(true);
                  }}
                >
                  <Tent className="w-4 h-4" />
                  <span>Nuevo cobro puntual</span>
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 @3xl/main:grid-cols-2 @6xl/main:grid-cols-3 @[100rem]/main:grid-cols-4 gap-3 sm:gap-4">
              {conceptosPuntuales.map((con) => {
                const rec = con.resumenRecaudacion ?? con.recaudacion;
                const excepciones: number[] = Array.isArray(con.excepcionesJson)
                  ? con.excepcionesJson
                  : [];
                const { unidades: unidadesCon, unidadesIds: unidadesIdsCon } =
                  obtenerUnidadesConcepto(con);
                const etiquetasUnidades =
                  unidadesCon.length > 0
                    ? unidadesCon.map((u) => u.nombre)
                    : unidadesIdsCon
                        .map((id) => unidades.find((u: any) => u.id === id)?.nombre)
                        .filter(Boolean) as string[];
                const textoUnidades =
                  unidadesIdsCon.length === 0
                    ? 'Todo el grupo'
                    : etiquetasUnidades.length <= 2
                      ? etiquetasUnidades.join(', ') || `${unidadesIdsCon.length} ramas`
                      : `${etiquetasUnidades.slice(0, 2).join(', ')} +${etiquetasUnidades.length - 2}`;
                const tituloUnidades =
                  etiquetasUnidades.length > 0 ? etiquetasUnidades.join(', ') : textoUnidades;
                const esDeCampamento = con.destinatarioTipo === 'POR_CONFIRMACION';
                const puedeEditarConcepto =
                  !esDeCampamento &&
                  puedeCrearConceptosYPlanes &&
                  (esGlobalPlanes ||
                    (unidadesIdsCon.length > 0 &&
                      unidadesIdsCon.every((id) => caps.unidadesAsignadasIds.includes(id))));
                const pendientesCount = rec
                  ? (rec.cargosPendientes ?? 0) + (rec.cargosParciales ?? 0)
                  : 0;

                return (
                  <div
                    key={con.id}
                    className="p-5 rounded-2xl border border-rule bg-paper-2 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="min-w-0">
                          <h3 className="font-bold text-ink text-base truncate">{con.nombre}</h3>
                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted mt-1">
                            <span
                              className="font-semibold text-ink-2"
                              title={tituloUnidades}
                            >
                              {textoUnidades}
                            </span>
                            <span>•</span>
                            <span>
                              {esDeCampamento
                                ? 'Por confirmación de asistencia'
                                : con.destinatarioTipo === 'EDUCADORES'
                                  ? 'Educadores'
                                  : con.destinatarioTipo === 'PROTAGONISTAS'
                                    ? 'Protagonistas'
                                    : 'Todos'}
                            </span>
                            {excepciones.length > 0 && (
                              <>
                                <span>•</span>
                                <span>{excepciones.length} exentos</span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className="text-[17px] font-extrabold text-brand s-tabular shrink-0">
                          {formatearMoneda(con.montoBase)}
                        </span>
                      </div>

                      {con.fechaVencimiento && (
                        <div className="flex items-center gap-1.5 text-xs text-brand font-semibold">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>
                            Vence: {formatearFecha(con.fechaVencimiento)}
                          </span>
                        </div>
                      )}

                      {rec && (
                        <div className="p-3.5 rounded-xl bg-surface border border-rule space-y-2 text-[13px]">
                          <div className="flex items-center justify-between">
                            <span className="text-ink-muted">
                              Cobrado:{' '}
                              <strong className="text-ink s-tabular">
                                {formatearMoneda(rec.totalRecaudado)}
                              </strong>
                            </span>
                            <span className="text-ink-muted">
                              Falta:{' '}
                              <strong className="text-rose-600 dark:text-rose-400 s-tabular">
                                {formatearMoneda(rec.totalPendiente)}
                              </strong>
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-paper-3 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-brand rounded-full"
                              style={{ width: `${Math.min(100, rec.porcentajeCobrado || 0)}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs text-ink-muted">
                            <span>
                              {rec.cargosPagados} de {rec.totalCargos} pagados
                              {pendientesCount > 0 ? ` · ${pendientesCount} pend.` : ''}
                            </span>
                            <span className="font-bold text-ink">{rec.porcentajeCobrado}%</span>
                          </div>
                          {rec.totalCargos > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDetalleCobroTarget({
                                  tipo: 'CONCEPTO',
                                  id: con.id,
                                  nombre: con.nombre,
                                  cicloAnio: con.cicloAnio,
                                  montoReferencia: Number(con.montoBase),
                                  subtitulo: tituloUnidades,
                                })
                              }
                              className="w-full min-h-[34px] px-3 py-1.5 rounded-lg border border-rule bg-paper-2 hover:bg-paper-3 hover:border-brand/40 text-xs font-bold text-ink flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 text-brand" />
                              <span>
                                {pendientesCount > 0
                                  ? `Ver pendientes (${pendientesCount})`
                                  : `Ver pagados (${rec.totalCargos})`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {esDeCampamento && (
                      <p className="pt-3 border-t border-rule text-xs text-ink-muted">
                        Cobro de campamento: se edita o elimina desde la sección Campamentos.
                      </p>
                    )}

                    {puedeEditarConcepto && (
                      <div className="pt-3 border-t border-rule flex items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          className="flex-1"
                          onClick={() => {
                            setConceptoAEditar(con);
                            setModalCampamentoAbierto(true);
                          }}
                        >
                          <Pencil className="w-4 h-4" />
                          <span>Editar / exentos</span>
                        </Button>

                        <Button
                          type="button"
                          variant="danger-ghost"
                          size="sm"
                          aria-label={`Eliminar concepto ${con.nombre}`}
                          onClick={() => solicitarEliminarConcepto(con)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}

              {conceptosPuntuales.length === 0 && !cargando && (
                <div className="col-span-full py-8 text-center text-sm text-ink-muted">
                  No hay cobros puntuales creados en el ciclo {cicloPlanes}.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: CAJA, BANCOS Y GASTOS (Solo GLOBAL) */}
      {activeUnitId !== 'ALL' && (subTab === 'caja-gastos' || subTab === 'balance') && (
        <p className="text-[13px] text-ink-muted px-0.5" role="note">
          Esta vista muestra todo tu alcance: no se filtra por la sección elegida arriba.
        </p>
      )}
      {subTab === 'caja-gastos' && puedeVerCajaOGastos && (
        <div key="caja-gastos" className="space-y-4 s-anim-tab">
          {caps.canSeeCajaContabilidad && caps.canRegistrarGastos && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedTabs
                variant="underline"
                items={[
                  {
                    id: 'caja',
                    label: 'Libro diario',
                    icon: <Landmark className="w-4 h-4" />,
                  },
                  {
                    id: 'gastos',
                    label: 'Gastos',
                    icon: <Receipt className="w-4 h-4" />,
                  },
                ]}
                activeId={vistaCajaGastos}
                onChange={setVistaCajaGastos}
                ariaLabel="Vista de caja o gastos"
              />
            </div>
          )}

          {/* En celular el panel va sin tarjeta envolvente: ya trae sus propias tarjetas y el doble margen
              le quitaba ancho. Desde tablet vuelve el marco (equivalente a s-card). */}
          <div className="sm:rounded-2xl sm:p-5 sm:bg-surface sm:border sm:border-rule sm:shadow-[var(--shadow-card)]">
            {vistaCajaGastos === 'caja' && caps.canSeeCajaContabilidad ? (
              <PanelTesoreriaCajaBanco onToast={mostrarToast} />
            ) : (
              caps.canRegistrarGastos && <PanelGastosTesoreria onToast={mostrarToast} />
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: CUADRO DE RESULTADOS (Solo GLOBAL) */}
      {subTab === 'balance' && puedeVerBalance && (
        <div key="balance" className="s-card rounded-2xl p-3 sm:p-5 s-anim-tab">
          <PanelCuadroResultados onToast={mostrarToast} />
        </div>
      )}

      {/* SUB-TAB 5: COMPROBANTES DE TRANSFERENCIA */}
      {subTab === 'comprobantes' && puedeVerDatosCobranzas && (
        <div key="comprobantes" className="s-anim-tab">
          <PanelComprobantesTesoreria
            key={busquedaComprobantesState.nonce > 0 ? `comp-${busquedaComprobantesState.nonce}` : 'comp-default'}
            unidadIdFiltro={unidadFiltroComprobantes}
            puedeCobrar={puedeCobrarEnCiclo}
            busquedaInicial={busquedaComprobantesState.query || undefined}
            onPagoAprobado={() => void cargarDatos()}
          />
        </div>
      )}

      {/* Drawer de Cobro Parcial / Saldo a Favor */}
      <Drawer
        abierto={cobroDrawerAbierto}
        bloqueado={cobroEnCurso}
        onCerrar={() => {
          setCobroDrawerAbierto(false);
          setEstadoCuentaCobro(null);
          if (pagoRealizadoEnDrawerRef.current) {
            pagoRealizadoEnDrawerRef.current = false;
            if (subTab === 'cobranzas' && vistaCobranzas === 'familias') {
              setBusquedaCobranzas('');
              enfocarBuscadorMostradorSiCorresponde();
            }
          }
        }}
        titulo="Registrar pago / cobrar cuotas"
        subtitulo={
          estadoCuentaCobro?.subtituloCabecera
            ? `${estadoCuentaCobro.subtituloCabecera} • Titular: ${estadoCuentaCobro.miembro?.nombre ?? ''} ${estadoCuentaCobro.miembro?.apellido ?? ''}`
            : estadoCuentaCobro?.miembro
              ? `${estadoCuentaCobro.miembro.nombre} ${estadoCuentaCobro.miembro.apellido} • DNI ${estadoCuentaCobro.miembro.dni}`
              : 'Cargando cuenta corriente…'
        }
        mode="drawer"
        maxWidthClass="sm:max-w-2xl"
      >
        {cargandoEstadoCuenta ? (
          <div className="py-12 flex flex-col items-center justify-center gap-3 text-ink-muted text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-brand" />
            <span>Cargando cuotas pendientes y saldo a favor…</span>
          </div>
        ) : (
          estadoCuentaCobro && (
            <ModalCobrarDeuda
              abierto={true}
              embedded={true}
              onOcupadoChange={setCobroEnCurso}
              miembro={estadoCuentaCobro.miembro}
              subtituloCabecera={estadoCuentaCobro.subtituloCabecera}
              cargosPendientes={estadoCuentaCobro.cargos}
              onCerrar={() => {
                setCobroDrawerAbierto(false);
                setEstadoCuentaCobro(null);
                if (pagoRealizadoEnDrawerRef.current) {
                  pagoRealizadoEnDrawerRef.current = false;
                  if (subTab === 'cobranzas' && vistaCobranzas === 'familias') {
                    setBusquedaCobranzas('');
                    enfocarBuscadorMostradorSiCorresponde();
                  }
                }
              }}
              onPagoExitoso={(mensaje, pagoId) => {
                pagoRealizadoEnDrawerRef.current = true;
                avisarCobroConRecibo(mensaje, pagoId);
                void queryClient.invalidateQueries({ queryKey: ['tesoreria-morosidad'] });
                void queryClient.invalidateQueries({ queryKey: ['tesoreria-detalle-cobro'] });
                void queryClient.invalidateQueries({ queryKey: ['tesoreria-mostrador'] });
                void cargarDatos();
              }}
            />
          )
        )}
      </Drawer>

      {/* Drawer de detalle / pendientes de un cobro */}
      <DrawerDetalleCobro
        target={detalleCobroTarget}
        unidadIdFiltro={activeUnitId !== 'ALL' ? activeUnitId : undefined}
        puedeCobrar={puedeCobrarEnCiclo}
        puedeCobrarFila={(m) =>
          tienePermisoSobreMiembro(asignaciones, ['cobranzas.editar', 'caja.editar'], m)
        }
        onCerrar={() => setDetalleCobroTarget(null)}
        onCobrarMiembro={(m) => {
          void abrirCobroMiembro(m);
        }}
      />

      {/* Drawer Editar Familia y % Descuento */}
      <Drawer
        abierto={familiaDrawerAbierta && familiaAEditar !== null}
        onCerrar={() => {
          setFamiliaDrawerAbierta(false);
          setFamiliaAEditar(null);
        }}
        titulo="Grupo familiar y descuento"
        subtitulo={familiaAEditar?.nombreFamilia}
        mode="drawer"
        maxWidthClass="sm:max-w-lg"
      >
        {familiaAEditar && (
          <ModalEditarFamilia
            abierto={true}
            embedded={true}
            familia={familiaAEditar}
            onCerrar={() => {
              setFamiliaDrawerAbierta(false);
              setFamiliaAEditar(null);
            }}
            onGuardado={(mensaje) => {
              mostrarToast(mensaje);
              void cargarDatos();
            }}
          />
        )}
      </Drawer>

      {/* Modales de Planes, Campamentos y Rubros */}
      <ModalPlanCuotaMensual
        abierto={modalPlanAbierto}
        planAEditar={planAEditar}
        cicloInicial={cicloPlanes}
        unidades={unidadesEnAlcance}
        onCerrar={() => {
          setModalPlanAbierto(false);
          setPlanAEditar(null);
        }}
        onGuardado={() => {
          mostrarToast('Cobro mensual guardado.');
          void cargarDatos();
        }}
      />

      {cicloAPreparar !== null && (
        <ModalPrepararPlanesCiclo
          abierto={modalPrepararAbierto}
          ciclo={cicloAPreparar}
          onCerrar={() => setModalPrepararAbierto(false)}
          onPreparado={(mensaje) => {
            mostrarToast(mensaje);
            setVerProximoCiclo(cicloAPreparar > cicloActual);
            void cargarDatos();
          }}
        />
      )}

      <ModalCobroCampamento
        abierto={modalCampamentoAbierto}
        conceptoAEditar={conceptoAEditar}
        cicloInicial={cicloPlanes}
        unidades={unidadesEnAlcance}
        onCerrar={() => {
          setModalCampamentoAbierto(false);
          setConceptoAEditar(null);
        }}
        onGenerado={(mensaje) => {
          mostrarToast(mensaje);
          void cargarDatos();
        }}
      />

      <ModalGestionRubros
        abierto={modalGestionRubrosAbierto}
        onCerrar={() => setModalGestionRubrosAbierto(false)}
        onRubrosCambiados={cargarDatos}
      />

      {impactoDialog && (
        <ConfirmImpactDialog
          abierto={true}
          onCerrar={() => {
            if (!ejecutandoImpacto) setImpactoDialog(null);
          }}
          onConfirmar={impactoDialog.onConfirmar}
          titulo={impactoDialog.titulo}
          mensaje={impactoDialog.mensaje}
          impacto={impactoDialog.impacto}
          tipoImpacto={impactoDialog.tipoImpacto}
          textoConfirmar={impactoDialog.textoConfirmar}
          peligroso={impactoDialog.peligroso}
          cargando={ejecutandoImpacto}
        />
      )}
    </div>
  );
};
