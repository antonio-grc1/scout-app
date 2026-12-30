import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlobUrl } from '../../hooks/useBlobUrl';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { validarNuevaContrasena } from '../../lib/formValidation';
import { BotonVerContrasena } from '../../components/ui/BotonVerContrasena';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit2,
  Eye,
  FileText,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MonitorSmartphone,
  Camera,
  Phone,
  PlusCircle,
  QrCode,
  Receipt,
  FileDown,
  RotateCcw,
  Save,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Ticket,
  Trash2,
  UploadCloud,
  User,
  Users,
  WifiOff,
  ClipboardCheck,
} from 'lucide-react';
import { PestanaMiAsistencia } from '../../components/PestanaMiAsistencia';
import { VistaProgresionMiembro } from '../../components/progresion/VistaProgresionMiembro';
import {
  ModalInformarTransferencia,
  type DatosInicialesTransferencia,
} from '../../components/tesoreria/ModalInformarTransferencia';
import {
  cancelarComprobanteMio,
  invalidarComprobantesQueries,
  listarMisComprobantes,
  obtenerBlobArchivoComprobante,
  obtenerDatosParaPagar,
  type ComprobanteMioItem,
} from '../../services/comprobantes.service';
import { obtenerResumenMiFamilia } from '../../services/familia.service';
import { PanelMiFamilia } from '../../components/familia/PanelMiFamilia';
import { TarjetaCredencialScout } from '../../components/miembros/TarjetaCredencialScout';
import { api } from '../../api/client';
import {
  eliminarBorradorLegajoLocal,
  guardarBorradorLegajoLocal,
  obtenerBorradorLegajoLocal,
  type BorradorLegajoLocal,
} from '../../core/offline/campamentoSync';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { pedirConfirmacionDescarte, useCambiosSinGuardarStore } from '../../store/cambiosSinGuardarStore';
import { useCapabilities } from '../../core/capabilities';
import { useOfflineStore } from '../../store/offlineStore';
import { useConfirmar } from '../../hooks/useConfirmar';
import { useToastStore } from '../../store/toastStore';
import { DynamicFormRenderer, type EsquemaCampos } from '../../components/DynamicFormRenderer';
import { ModalCargarPedidoEvento } from '../../components/ModalCargarPedidoEvento';
import { ModalTicketQR } from '../../components/ModalTicketQR';
import { agruparValesPorQr, tieneRetiro } from '../../lib/valesQr';
import { descargarReciboPago } from '../../lib/reciboPago';
import { BotonInstalarPwa } from '../../components/BotonInstalarPwa';
import { BannerActivarPush } from '../../components/avisos/BannerActivarPush';
import { AvatarMiembro, Drawer, KpiCard, SegmentedTabs, type SegmentedTabItem, Input } from '../../components/ui';
import { ModalFotoMiembro } from '../../components/ModalFotoMiembro';
import { obtenerConfigRama } from '../../lib/ramaColors';
import {
  ESTADO_CARGO_CONFIG,
  ESTADO_FICHA_CONFIG,
  METODO_PAGO_LABELS,
  calcularEdad,
  esErrorOffline,
  filtrarPlantillasParaMiembro,
  formatearFechaLargaUTC,
  formatearFecha,
  formatearMoneda,
  obtenerRolPrincipal,
  plantillasDelCicloMasReciente,
  seleccionarPlantillaPorMiembro,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  esCargoVencido,
  obtenerCargosVencidosPagablesIds,
  ordenarCargosParaFamilia,
} from '../../lib/cuotas';
import {
  crearUrlPdfBlob,
  descargarPdfBlob,
  generarFichaPdf,
  PREFIJO_HASH_BORRADOR,
  type MapeoPdf,
} from '../../services/pdfGenerator';

const PdfViewerModal = lazy(() =>
  import('../../components/PdfViewerModal').then((m) => ({ default: m.PdfViewerModal })),
);

export type TabMiEspacio = 'cuotas' | 'familia' | 'progresion' | 'pedidos' | 'asistencia' | 'legajo' | 'perfil';
const TABS_VALIDAS: readonly TabMiEspacio[] = [
  'cuotas',
  'familia',
  'progresion',
  'pedidos',
  'asistencia',
  'legajo',
  'perfil',
];
/** Pestaña de entrada: la primera de la franja y visible para todos los perfiles. */
const TAB_INICIAL: TabMiEspacio = 'cuotas';

function resolverTabDesdeParams(searchParams: URLSearchParams): TabMiEspacio {
  const tabParam = searchParams.get('tab') as TabMiEspacio | null;
  if (tabParam && TABS_VALIDAS.includes(tabParam)) return tabParam;

  const vistaParam = searchParams.get('vista');
  if (vistaParam === 'cuotas') return 'cuotas';
  if (vistaParam === 'eventos') return 'pedidos';
  if (vistaParam === 'papeles') return 'legajo';
  return TAB_INICIAL;
}

export const MiEspacioPage: React.FC = () => {
  const { usuario, asignaciones, setSesion, cerrarSesionEnTodosLosDispositivos } = useAuthStore();
  const queryClient = useQueryClient();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const [modalFotoAbierto, setModalFotoAbierto] = useState(false);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const { cicloAnio: cicloActual, esHistorico } = useCicloActivo();
  const caps = useCapabilities();
  // "Mis Pedidos y Vales" consulta /tesoreria/eventos, que exige eventos.ver: sin permiso no se muestra.
  const puedeVerPedidos = caps.canViewEventos;
  // La asistencia y progresión personal son para protagonistas y sus familias.
  const puedeVerAsistencia = usuario?.tipoMiembro !== 'EDUCADOR';
  const puedeVerProgresion = usuario?.tipoMiembro !== 'EDUCADOR';
  const resolverTabPermitida = (sp: URLSearchParams): TabMiEspacio => {
    const t = resolverTabDesdeParams(sp);
    if (t === 'pedidos' && !puedeVerPedidos) return TAB_INICIAL;
    if (t === 'asistencia' && !puedeVerAsistencia) return TAB_INICIAL;
    if (t === 'progresion' && !puedeVerProgresion) return TAB_INICIAL;
    return t;
  };

  const [tabActiva, setTabActiva] = useState<TabMiEspacio>(() =>
    resolverTabPermitida(searchParams),
  );

  // Sincroniza solo cuando cambia la URL: el router la actualiza de forma asíncrona y, si dependiera
  // de tabActiva, volvería a la pestaña anterior un instante tras cada clic (parpadeo).
  useEffect(() => {
    const tab = resolverTabPermitida(searchParams);
    setTabActiva(tab);
    // Se llegó por un enlace o el botón Atrás (ya confirmado por el router): el formulario se desmontó.
    if (tab !== 'legajo') setFormDirty(false);
  }, [searchParams, puedeVerPedidos, puedeVerAsistencia, puedeVerProgresion]);

  const cambiarTab = async (nuevoTab: TabMiEspacio) => {
    if (nuevoTab === tabActiva) return;
    if (tabActiva === 'legajo' && formDirty && !(await confirmarDescartarCambios())) return;
    // Al salir del legajo (ya confirmado) los cambios se descartan: no seguir marcándolo sucio.
    if (tabActiva === 'legajo') {
      setFormDirty(false);
      // Sincrónico: si no, el bloqueo del router volvería a preguntar al cambiar ?tab=.
      setCambiosPendientes(false);
    }
    setTabActiva(nuevoTab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nuevoTab);
      next.delete('vista');
      if (nuevoTab !== 'pedidos') {
        next.delete('evento');
      }
      return next;
    });
  };

  // Estados de Legajo + Cuotas
  const [plantillasDisponibles, setPlantillasDisponibles] = useState<any[]>([]);
  const [entregasMiembro, setEntregasMiembro] = useState<any[]>([]);
  const [plantillaSeleccionada, setPlantillaSeleccionada] = useState<any | null>(null);
  const plantillaSeleccionadaIdRef = useRef<number | null>(null);
  const [precarga, setPrecarga] = useState<any | null>(null);
  const [borradorLocal, setBorradorLocal] = useState<BorradorLegajoLocal | null>(null);
  const [sincronizandoBorrador, setSincronizandoBorrador] = useState(false);
  const [estadoCuenta, setEstadoCuenta] = useState<any | null>(null);
  const [estadoCuentaEstado, setEstadoCuentaEstado] = useState<'cargando' | 'ok' | 'error'>(
    'cargando',
  );
  const [modalComprobanteAbierto, setModalComprobanteAbierto] = useState(false);
  const [datosReenvioComprobante, setDatosReenvioComprobante] =
    useState<DatosInicialesTransferencia | null>(null);
  const [cancelandoCompId, setCancelandoCompId] = useState<number | null>(null);
  const [misComprobantes, setMisComprobantes] = useState<ComprobanteMioItem[]>([]);
  const [abriendoArchivoCompId, setAbriendoArchivoCompId] = useState<number | null>(null);

  const miFamiliaQuery = useQuery({
    queryKey: ['mi-familia-resumen', usuario?.id, cicloActual],
    enabled: Boolean(usuario?.id),
    staleTime: 60_000,
    queryFn: () => obtenerResumenMiFamilia(cicloActual),
  });

  const datosParaPagarQuery = useQuery({
    queryKey: ['datos-para-pagar', usuario?.id],
    enabled:
      Boolean(usuario?.id) &&
      !esHistorico &&
      (tabActiva === 'cuotas' || tabActiva === 'familia'),
    staleTime: 60_000,
    queryFn: obtenerDatosParaPagar,
  });

  const cuentasParaPagar = datosParaPagarQuery.data?.cuentas ?? [];
  const cargosVencidosPropiosIds = useMemo(
    () => obtenerCargosVencidosPagablesIds(datosParaPagarQuery.data?.cargos ?? []),
    [datosParaPagarQuery.data?.cargos],
  );

  const copiarDatoBancario = async (texto: string, etiqueta: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      mostrarToast(`${etiqueta} copiado.`);
    } catch {
      mostrarToast(`No se pudo copiar. Anotá el ${etiqueta}: ${texto}`, 'error');
    }
  };

  const recargarMisComprobantes = useCallback(async () => {
    if (!usuario?.id) return;
    try {
      const lista = await listarMisComprobantes();
      setMisComprobantes(lista);
    } catch {
      // Sin conexión o error silencioso: no bloquea la vista de cuotas
    }
  }, [usuario?.id]);

  useEffect(() => {
    if (tabActiva === 'cuotas' && usuario?.id) {
      void recargarMisComprobantes();
    }
  }, [tabActiva, usuario?.id, recargarMisComprobantes]);

  const handleVerArchivoComprobanteMio = async (comp: ComprobanteMioItem) => {
    setAbriendoArchivoCompId(comp.id);
    try {
      const blob = await obtenerBlobArchivoComprobante(comp.id);
      const url = URL.createObjectURL(blob);
      const nueva = window.open(url, '_blank');
      if (nueva) {
        nueva.opener = null;
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = comp.archivo.nombreOriginal;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    } finally {
      setAbriendoArchivoCompId(null);
    }
  };
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [guardandoLegajo, setGuardandoLegajo] = useState(false);
  // Estado propio de la descarga: antes reutilizaba guardandoLegajo y bloqueaba el envío del formulario.
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [generandoVistaPrevia, setGenerandoVistaPrevia] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useBlobUrl();
  const [formDirty, setFormDirty] = useState(false);
  const setCambiosPendientes = useCambiosSinGuardarStore((s) => s.setPendiente);
  // Publica los cambios sin guardar del legajo para que la navegación del AppShell confirme antes de salir.
  useEffect(() => {
    setCambiosPendientes(formDirty && tabActiva === 'legajo');
    return () => setCambiosPendientes(false);
  }, [formDirty, tabActiva, setCambiosPendientes]);
  const [formResetNonce, setFormResetNonce] = useState(0);
  const [cambiandoDocumentoId, setCambiandoDocumentoId] = useState<number | null>(null);
  const obtenerValoresRef = useRef<(() => Record<string, unknown>) | null>(null);
  const datosPreviewVivoRef = useRef<Record<string, unknown> | undefined>(undefined);

  const confirmarDescartarCambios = async () => {
    if (!formDirty) return true;
    return pedirConfirmacionDescarte(
      'Tenés cambios sin guardar en tu legajo. ¿Querés continuar y descartarlos?',
    );
  };

  useEffect(() => {
    if (!formDirty || tabActiva !== 'legajo') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [formDirty, tabActiva]);

  // Estados de Eventos y Pedidos (SIN auto-selección; sincronizado con ?evento= para soportar botón Atrás)
  const [misPedidos, setMisPedidos] = useState<any[]>([]);
  const [eventosActivos, setEventosActivos] = useState<any[]>([]);
  const [cargandoEventos, setCargandoEventos] = useState(true);
  const [modalCargarPedidoAbierto, setModalCargarPedidoAbierto] = useState(false);
  const [pedidoAEditar, setPedidoAEditar] = useState<any | null>(null);
  const [modalTicketQR, setModalTicketQR] = useState<{ abierto: boolean; ticket: any | null }>({
    abierto: false,
    ticket: null,
  });

  const eventoIdUrl = useMemo(() => {
    const raw = searchParams.get('evento');
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [searchParams]);

  const eventoSeleccionado = useMemo(() => {
    if (tabActiva !== 'pedidos' || eventoIdUrl === null) return null;
    return eventosActivos.find((e) => Number(e.id) === eventoIdUrl) ?? null;
  }, [tabActiva, eventoIdUrl, eventosActivos]);

  useEffect(() => {
    if (!eventoSeleccionado) {
      setModalCargarPedidoAbierto(false);
      setPedidoAEditar(null);
      setModalTicketQR({ abierto: false, ticket: null });
    }
  }, [eventoSeleccionado]);

  const seleccionarEvento = (ev: any) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'pedidos');
        next.set('evento', String(ev.id));
        next.delete('vista');
        return next;
      },
      { state: { fromEventosSelector: true } },
    );
  };

  const volverASeleccionEventos = () => {
    setModalCargarPedidoAbierto(false);
    setPedidoAEditar(null);
    setModalTicketQR({ abierto: false, ticket: null });
    if ((location.state as { fromEventosSelector?: boolean } | null)?.fromEventosSelector) {
      navigate(-1);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('evento');
        return next;
      },
      { replace: true },
    );
  };

  // Estados de Mi Perfil
  const [perfil, setPerfil] = useState<any | null>(null);
  const [cargandoPerfil, setCargandoPerfil] = useState(false);
  const [guardandoContacto, setGuardandoContacto] = useState(false);
  const [guardandoClave, setGuardandoClave] = useState(false);
  const [alertaContacto, setAlertaContacto] = useState<{
    tipo: 'exito' | 'error';
    texto: string;
  } | null>(null);
  const [alertaClave, setAlertaClave] = useState<{
    tipo: 'exito' | 'error';
    texto: string;
  } | null>(null);

  const [formContacto, setFormContacto] = useState({
    emailContacto: '',
    telefonoContacto: '',
    madreNombres: '',
    madreTelefono: '',
    padreNombres: '',
    padreTelefono: '',
    tutorNombres: '',
    tutorTelefono: '',
    telefonoUrgencias: '',
    domicilio: '',
    obraSocial: '',
  });

  const [formClave, setFormClave] = useState({
    passwordActual: '',
    passwordNueva: '',
    confirmar: '',
  });
  const [verActual, setVerActual] = useState(false);
  const [verNueva, setVerNueva] = useState(false);
  const edadPerfil = calcularEdad(perfil?.fechaNacimiento);
  const [verConfirmar, setVerConfirmar] = useState(false);

  const inicializarMiEspacio = useCallback(async (opts?: { silencioso?: boolean }) => {
    const usuarioActual = useAuthStore.getState().usuario;
    const asignacionesActuales = useAuthStore.getState().asignaciones;
    const targetUserId = usuarioActual?.id;

    if (!targetUserId) {
      setErrorCarga('No se pudo identificar tu usuario. Volvé a iniciar sesión.');
      setCargandoInicial(false);
      return;
    }

    if (!opts?.silencioso) {
      setCargandoInicial(true);
    }
    setErrorCarga(null);

    try {
      // Estado propio para la cuenta: si falla, no se puede mostrar "Cuotas al día".
      setEstadoCuentaEstado('cargando');
      api
        .get(`/tesoreria/estado-cuenta/${targetUserId}`)
        .then((res) => {
          setEstadoCuenta(res.data);
          setEstadoCuentaEstado('ok');
        })
        .catch(() => setEstadoCuentaEstado('error'));

      const [resPlantillas, resMiembro, resEntregas] = await Promise.all([
        api.get(`/legajos/plantillas?cicloAnio=${cicloActual}`).catch(() => ({
          data: [],
        })),
        api.get(`/miembros/${targetUserId}`).catch(() => ({ data: null })),
        api
          .get(`/legajos/entregas?usuarioId=${targetUserId}&cicloAnio=${cicloActual}`)
          .catch(() => ({ data: [] })),
      ]);

      let listaPlantillas: any[] = Array.isArray(resPlantillas.data) ? resPlantillas.data : [];
      if (listaPlantillas.length === 0) {
        const resTodas = await api.get('/legajos/plantillas').catch(() => ({ data: [] }));
        listaPlantillas = plantillasDelCicloMasReciente(
          Array.isArray(resTodas.data) ? resTodas.data : [],
        );
      }

      setEntregasMiembro(Array.isArray(resEntregas.data) ? resEntregas.data : []);
      const perfilMiembro = resMiembro.data || usuarioActual;

      if (listaPlantillas.length === 0) {
        setPlantillasDisponibles([]);
        setBorradorLocal(null);
        if (!useOfflineStore.getState().isOnline) {
          setErrorCarga(
            'Estás sin conexión y aún no se guardaron los formularios en este dispositivo.',
          );
        } else {
          setErrorCarga('No hay formularios activos en este momento.');
        }
        setCargandoInicial(false);
        return;
      }

      const aplicables = filtrarPlantillasParaMiembro(
        listaPlantillas,
        perfilMiembro,
        asignacionesActuales,
      );
      // Antes, si ninguno aplicaba se ofrecían todos (p. ej. el legajo de educadores a una familia).
      if (aplicables.length === 0) {
        setPlantillasDisponibles([]);
        setBorradorLocal(null);
        setErrorCarga(
          'No hay formularios asignados a tu perfil en este ciclo. Si creés que falta alguno, consultá con tus educadores.',
        );
        setCargandoInicial(false);
        return;
      }
      const disponibles = aplicables;
      setPlantillasDisponibles(disponibles);

      const idPrevio = plantillaSeleccionadaIdRef.current;
      const plantilla =
        (idPrevio ? disponibles.find((p) => p.id === idPrevio) : null) ||
        seleccionarPlantillaPorMiembro(disponibles, perfilMiembro, asignacionesActuales) ||
        disponibles[0];
      plantillaSeleccionadaIdRef.current = plantilla.id;
      setPlantillaSeleccionada(plantilla);

      const ciclo = cicloActual;
      let datosPrecarga: any = null;
      try {
        const resPrecarga = await api.get(
          `/legajos/miembro/${targetUserId}/plantilla/${plantilla.id}/precarga?cicloAnio=${ciclo}`,
        );
        datosPrecarga = resPrecarga.data;
      } catch {
        datosPrecarga = {
          usuario: perfilMiembro,
          plantilla,
          ultimaEntrega: null,
          datosFamiliaresSugeridos: {},
        };
      }
      const borradorGuardado = await obtenerBorradorLegajoLocal({
        ownerUserId: usuarioActual.id,
        usuarioId: targetUserId,
        plantillaId: plantilla.id,
        cicloAnio: ciclo,
      });
      setPrecarga(datosPrecarga);
      setBorradorLocal(borradorGuardado);
      if (!opts?.silencioso) {
        setFormDirty(false);
      }
    } catch (err) {
      if (esErrorOffline(err)) {
        if (usuarioActual) {
          setPrecarga(
            (prev: any) =>
              prev || {
                usuario: usuarioActual,
                plantilla: null,
                ultimaEntrega: null,
                datosFamiliaresSugeridos: {},
              },
          );
          setErrorCarga(null);
          return;
        }
      }
      const msg = traducirErrorAmigable(err, 'No se pudo cargar tu ficha.');
      if (!esErrorOffline(err)) {
        setErrorCarga(msg);
        mostrarToast(msg, 'error');
      }
    } finally {
      setCargandoInicial(false);
    }
  }, [cicloActual, mostrarToast]);

  const cargarMisPedidosYEventos = useCallback(async () => {
    setCargandoEventos(true);
    try {
      const [resPedidos, resEventos] = await Promise.all([
        api.get('/tesoreria/mis-pedidos').catch(() => ({ data: [] })),
        api.get('/tesoreria/eventos').catch(() => ({ data: [] })),
      ]);
      const pedList = Array.isArray(resPedidos.data) ? resPedidos.data : [];
      const evList = Array.isArray(resEventos.data) ? resEventos.data : [];
      setMisPedidos(pedList);
      setEventosActivos(evList);
    } finally {
      setCargandoEventos(false);
    }
  }, []);

  const recargarEstadoCuenta = async () => {
    const id = precarga?.usuario?.id || usuario?.id;
    if (!id) return;
    setEstadoCuentaEstado('cargando');
    try {
      const res = await api.get(`/tesoreria/estado-cuenta/${id}`);
      setEstadoCuenta(res.data);
      setEstadoCuentaEstado('ok');
    } catch {
      setEstadoCuentaEstado('error');
    }
  };

  const cargarPerfil = useCallback(async () => {
    setCargandoPerfil(true);
    try {
      const res = await api.get('/miembros/mi-perfil');
      const m = res.data;
      setPerfil(m);
      setFormContacto({
        emailContacto: m.emailContacto || '',
        telefonoContacto: m.telefonoContacto || m.datosFijosJson?.protagonista_telefono || '',
        madreNombres: m.datosFijosJson?.madre_nombres || '',
        madreTelefono: m.datosFijosJson?.madre_telefono || '',
        padreNombres: m.datosFijosJson?.padre_nombres || '',
        padreTelefono: m.datosFijosJson?.padre_telefono || '',
        tutorNombres: m.datosFijosJson?.tutor_nombres || '',
        tutorTelefono: m.datosFijosJson?.tutor_telefono || '',
        telefonoUrgencias:
          m.datosFijosJson?.telefono_urgencias || m.datosFijosJson?.tel_emergencia_1 || '',
        domicilio:
          m.datosFijosJson?.domicilio || m.datosFijosJson?.protagonista_domicilio || '',
        obraSocial: m.datosFijosJson?.obra_social || '',
      });
    } catch (err) {
      if (!esErrorOffline(err)) {
        setAlertaContacto({
          tipo: 'error',
          texto: traducirErrorAmigable(err, 'No se pudo cargar tu perfil.'),
        });
      }
    } finally {
      setCargandoPerfil(false);
    }
  }, []);

  useEffect(() => {
    void inicializarMiEspacio();
  }, [inicializarMiEspacio, usuario?.id]);

  useEffect(() => {
    if (tabActiva === 'pedidos') {
      void cargarMisPedidosYEventos();
    } else if (tabActiva === 'perfil' && !perfil) {
      void cargarPerfil();
    }
  }, [tabActiva, cargarMisPedidosYEventos, cargarPerfil, perfil]);

  // Limpieza ObjectURL PDF
  useEffect(() => {
    return () => {
      if (pdfPreviewUrl) {
        URL.revokeObjectURL(pdfPreviewUrl);
      }
    };
  }, [pdfPreviewUrl]);

  const cerrarVistaPreviaPdf = () => {
    if (pdfPreviewUrl) {
      URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(null);
    }
    datosPreviewVivoRef.current = undefined;
  };

  const obtenerDatosUsuarioPdf = () => ({
    nombre: precarga?.usuario?.nombre || usuario?.nombre || '',
    apellido: precarga?.usuario?.apellido || usuario?.apellido || '',
    dni: precarga?.usuario?.dni || usuario?.dni || '',
    fechaNacimiento: precarga?.usuario?.fechaNacimiento,
    ramaNombre:
      obtenerRolPrincipal(precarga?.usuario)?.unidad?.nombre ||
      asignaciones?.[0]?.unidadNombre ||
      '',
    telefonoContacto: precarga?.usuario?.telefonoContacto,
  });

  const valoresFormularioIniciales = useMemo(() => {
    const fijos = (precarga?.usuario?.datosFijosJson || {}) as Record<string, unknown>;
    const domResuelto = String(fijos.protagonista_domicilio || fijos.domicilio || '').trim();
    const urgResuelto = String(fijos.tel_emergencia_1 || fijos.telefono_urgencias || '').trim();
    return {
      protagonista_telefono: precarga?.usuario?.telefonoContacto || '',
      ...(precarga?.datosFamiliaresSugeridos || {}),
      ...fijos,
      ...(domResuelto ? { protagonista_domicilio: domResuelto, domicilio: domResuelto } : {}),
      ...(urgResuelto ? { tel_emergencia_1: urgResuelto, telefono_urgencias: urgResuelto } : {}),
      ...(precarga?.ultimaEntrega?.respuestasSnapshotJson || {}),
      ...(borradorLocal?.respuestas || {}),
    };
  }, [precarga, borradorLocal]);

  const generarBytesPdfPropio = async (
    respuestasCustom?: Record<string, unknown>,
  ): Promise<Uint8Array> => {
    const entrega = precarga?.ultimaEntrega;
    const mapeo: MapeoPdf = plantillaSeleccionada?.mapeoPdfJson || { pdfBaseUrl: '', campos: {} };
    const usuarioParaPdf = obtenerDatosUsuarioPdf();
    const respuestas =
      respuestasCustom ||
      obtenerValoresRef.current?.() ||
      borradorLocal?.respuestas ||
      entrega?.respuestasSnapshotJson ||
      valoresFormularioIniciales;

    // El QR oficial solo va en un PDF idéntico a la entrega guardada; con cambios sin guardar
    // o sin entrega finalizada se usa un hash BORRADOR (marca de agua, QR no válido).
    const usarHashOficial =
      Boolean(entrega?.hashVerificacion) && entrega?.estado !== 'BORRADOR' && !formDirty;
    return await generarFichaPdf(
      mapeo,
      respuestas,
      usarHashOficial
        ? entrega.hashVerificacion
        : `${PREFIJO_HASH_BORRADOR}${usuarioParaPdf.dni}-${cicloActual}`,
      usuarioParaPdf,
      entrega?.versionImpresion || 1,
      plantillaSeleccionada?.esquemaCamposJson,
    );
  };

  const handleVerCopiaPdf = async (datosActuales?: Record<string, unknown>) => {
    if (!plantillaSeleccionada) return;
    setGenerandoVistaPrevia(true);
    try {
      datosPreviewVivoRef.current = datosActuales;
      const pdfBytes = await generarBytesPdfPropio(datosActuales);
      if (pdfPreviewUrl) URL.revokeObjectURL(pdfPreviewUrl);
      setPdfPreviewUrl(crearUrlPdfBlob(pdfBytes));
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo visualizar el PDF.'), 'error');
    } finally {
      setGenerandoVistaPrevia(false);
    }
  };

  const handleDescargarCopiaPdf = async (datosCustom?: Record<string, unknown>) => {
    if (!plantillaSeleccionada) return;
    setDescargandoPdf(true);
    try {
      const usuarioParaPdf = obtenerDatosUsuarioPdf();
      const vivos = datosCustom || obtenerValoresRef.current?.();
      const pdfBytes = await generarBytesPdfPropio(vivos);
      descargarPdfBlob(pdfBytes, `Ficha_${usuarioParaPdf.apellido}_${usuarioParaPdf.nombre}.pdf`);
      mostrarToast('PDF descargado listo para imprimir.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo generar el PDF.'), 'error');
    } finally {
      setDescargandoPdf(false);
    }
  };

  const handleCambiarDocumento = async (p: any) => {
    const targetUserId = precarga?.usuario?.id || usuario?.id;
    if (!targetUserId || !p) return;
    if (p.id === plantillaSeleccionada?.id) {
      // Volver al documento actual cancela un cambio en curso.
      plantillaSeleccionadaIdRef.current = p.id;
      setCambiandoDocumentoId(null);
      return;
    }
    if (!(await confirmarDescartarCambios())) return;
    // Primero se traen precarga y borrador del documento nuevo; recién después se cambia la
    // plantilla, así el formulario se monta con sus propios valores y no con los del anterior.
    plantillaSeleccionadaIdRef.current = p.id;
    setCambiandoDocumentoId(p.id);
    const ciclo = cicloActual;
    let nuevaPrecarga: any;
    try {
      const resPrecarga = await api.get(
        `/legajos/miembro/${targetUserId}/plantilla/${p.id}/precarga?cicloAnio=${ciclo}`,
      );
      nuevaPrecarga = resPrecarga.data;
    } catch {
      const ent = entregasMiembro.find((e) => e.plantillaId === p.id) || null;
      nuevaPrecarga = {
        usuario: precarga?.usuario || usuario,
        datosFamiliaresSugeridos: precarga?.datosFamiliaresSugeridos || {},
        plantilla: p,
        ultimaEntrega: ent,
      };
    }
    const borradorGuardado = await obtenerBorradorLegajoLocal({
      ownerUserId: usuario?.id,
      usuarioId: targetUserId,
      plantillaId: p.id,
      cicloAnio: ciclo,
    });
    // Si mientras tanto el usuario eligió otro documento, descartar esta respuesta.
    if (plantillaSeleccionadaIdRef.current !== p.id) return;
    setPrecarga(nuevaPrecarga);
    setBorradorLocal(borradorGuardado);
    setPlantillaSeleccionada(p);
    setFormDirty(false);
    setCambiandoDocumentoId(null);
  };

  const handleSincronizarBorradorLocal = async () => {
    if (!borradorLocal || !plantillaSeleccionada) return;
    if (!isOnline) {
      mostrarToast(
        'Seguís sin conexión a internet. Apenas recuperes señal vas a poder sincronizar el borrador.',
        'advertencia',
      );
      return;
    }
    setSincronizandoBorrador(true);
    try {
      await api.post('/legajos/entregas', {
        usuarioId: borradorLocal.usuarioId,
        plantillaId: borradorLocal.plantillaId,
        cicloAnio: borradorLocal.cicloAnio,
        respuestas: borradorLocal.respuestas,
        finalizarParaFirma: false,
        actualizarDatosFijos: true,
      });
      await eliminarBorradorLegajoLocal({
        ownerUserId: usuario?.id,
        usuarioId: borradorLocal.usuarioId,
        plantillaId: borradorLocal.plantillaId,
        cicloAnio: borradorLocal.cicloAnio,
      });
      setBorradorLocal(null);
      setFormDirty(false);
      mostrarToast('Borrador local sincronizado con el servidor.', 'exito');
      await inicializarMiEspacio({ silencioso: true });
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo sincronizar el borrador local.'), 'error');
    } finally {
      setSincronizandoBorrador(false);
    }
  };

  const handleDescartarBorradorLocal = async () => {
    if (!borradorLocal) return;
    await eliminarBorradorLegajoLocal({
      ownerUserId: usuario?.id,
      usuarioId: borradorLocal.usuarioId,
      plantillaId: borradorLocal.plantillaId,
      cicloAnio: borradorLocal.cicloAnio,
    });
    setBorradorLocal(null);
    setFormDirty(false);
    setFormResetNonce((k) => k + 1);
    mostrarToast('Borrador local descartado.', 'info');
  };

  const handleSubmitFormulario = async (
    datos: Record<string, unknown>,
    finalizarParaFirma: boolean,
  ) => {
    const targetUserId = precarga?.usuario?.id || usuario?.id;
    if (!targetUserId || !plantillaSeleccionada || esHistorico) return;

    if (!isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      setGuardandoLegajo(true);
      try {
        const guardado = await guardarBorradorLegajoLocal({
          ownerUserId: usuario?.id,
          usuarioId: targetUserId,
          plantillaId: plantillaSeleccionada.id,
          cicloAnio: cicloActual,
          respuestas: datos,
        });
        setBorradorLocal(guardado);
        setFormDirty(false);
        if (finalizarParaFirma) {
          mostrarToast(
            'Avance guardado en este dispositivo (pendiente de sincronizar). Necesitás señal para emitir el PDF oficial con QR.',
            'advertencia',
            6000,
          );
        } else {
          mostrarToast(
            'Sin conexión: borrador guardado localmente (pendiente de sincronizar).',
            'info',
            5000,
          );
        }
      } finally {
        setGuardandoLegajo(false);
      }
      return;
    }

    setGuardandoLegajo(true);
    try {
      const res = await api.post('/legajos/entregas', {
        usuarioId: targetUserId,
        plantillaId: plantillaSeleccionada.id,
        cicloAnio: cicloActual,
        respuestas: datos,
        finalizarParaFirma,
        actualizarDatosFijos: true,
      });

      await eliminarBorradorLegajoLocal({
        ownerUserId: usuario?.id,
        usuarioId: targetUserId,
        plantillaId: plantillaSeleccionada.id,
        cicloAnio: cicloActual,
      });
      setBorradorLocal(null);
      setFormDirty(false);

      const entrega = res.data;

      if (finalizarParaFirma && entrega.hashVerificacion) {
        // La ficha ya quedó guardada: un fallo del PDF no debe informarse como fallo de guardado.
        try {
          const mapeo: MapeoPdf = plantillaSeleccionada.mapeoPdfJson || { pdfBaseUrl: '', campos: {} };
          const usuarioParaPdf = obtenerDatosUsuarioPdf();
          const pdfBytes = await generarFichaPdf(
            mapeo,
            datos,
            entrega.hashVerificacion,
            usuarioParaPdf,
            entrega.versionImpresion,
            plantillaSeleccionada.esquemaCamposJson,
          );
          descargarPdfBlob(pdfBytes, `Ficha_${usuarioParaPdf.apellido}_${usuarioParaPdf.nombre}.pdf`);
          mostrarToast('¡Listo! Imprimí y entregá el papel firmado a tu educador.', 'exito');
        } catch {
          mostrarToast(
            'Tu ficha se guardó, pero no se pudo generar el PDF. Reintentá con "Descargar PDF".',
            'advertencia',
          );
        }
      } else {
        mostrarToast('Avance guardado.', 'exito');
      }

      // Guardar el legajo puede actualizar datos fijos (teléfonos, domicilio): invalidar el perfil
      // cacheado para que "Guardar contacto" no pise los datos nuevos con los viejos.
      setPerfil(null);
      await inicializarMiEspacio({ silencioso: true });
    } catch (err) {
      if (esErrorOffline(err)) {
        const guardado = await guardarBorradorLegajoLocal({
          ownerUserId: usuario?.id,
          usuarioId: targetUserId,
          plantillaId: plantillaSeleccionada.id,
          cicloAnio: cicloActual,
          respuestas: datos,
        });
        setBorradorLocal(guardado);
        setFormDirty(false);
        mostrarToast(
          'Sin señal: tu avance quedó guardado localmente (pendiente de sincronizar).',
          'advertencia',
          5000,
        );
      } else {
        mostrarToast(traducirErrorAmigable(err, 'No se pudo guardar el formulario.'), 'error');
        throw err;
      }
    } finally {
      setGuardandoLegajo(false);
    }
  };

  const handleGuardarContacto = async (e: React.FormEvent) => {
    e.preventDefault();
    // Si el perfil no cargó, el formulario está vacío: guardar borraría los teléfonos reales.
    if (!perfil) {
      setAlertaContacto({
        tipo: 'error',
        texto: 'No pudimos cargar tus datos actuales. Reintentá antes de guardar.',
      });
      return;
    }
    if (!isOnline) {
      mostrarToast(
        'Sin conexión. Recuperá señal para actualizar tus datos de contacto.',
        'advertencia',
      );
      return;
    }
    setGuardandoContacto(true);
    setAlertaContacto(null);
    try {
      const res = await api.patch('/miembros/mi-perfil', {
        emailContacto: formContacto.emailContacto.trim() || null,
        telefonoContacto: formContacto.telefonoContacto.trim() || null,
        datosFijosJson: {
          protagonista_telefono: formContacto.telefonoContacto.trim(),
          madre_nombres: formContacto.madreNombres.trim(),
          madre_telefono: formContacto.madreTelefono.trim(),
          padre_nombres: formContacto.padreNombres.trim(),
          padre_telefono: formContacto.padreTelefono.trim(),
          tutor_nombres: formContacto.tutorNombres.trim(),
          tutor_telefono: formContacto.tutorTelefono.trim(),
          telefono_urgencias: formContacto.telefonoUrgencias.trim(),
          tel_emergencia_1: formContacto.telefonoUrgencias.trim(),
          domicilio: formContacto.domicilio.trim(),
          protagonista_domicilio: formContacto.domicilio.trim(),
          obra_social: formContacto.obraSocial.trim(),
        },
      });
      setPerfil(res.data);
      setAlertaContacto({
        tipo: 'exito',
        texto: 'Tus datos de contacto y teléfonos fueron actualizados.',
      });
      mostrarToast('Datos de contacto guardados.', 'exito');
      // Refrescar la precarga del legajo, que se arma con estos mismos datos fijos.
      void inicializarMiEspacio({ silencioso: true });
    } catch (err) {
      setAlertaContacto({
        tipo: 'error',
        texto: traducirErrorAmigable(err, 'No se pudieron actualizar tus datos.'),
      });
    } finally {
      setGuardandoContacto(false);
    }
  };

  const handleCambiarClave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      mostrarToast('Sin conexión. Necesitás internet para cambiar tu contraseña.', 'advertencia');
      return;
    }
    setAlertaClave(null);

    const actual = formClave.passwordActual.trim();
    const nueva = formClave.passwordNueva.trim();
    const confirmar = formClave.confirmar.trim();

    const errorClave = validarNuevaContrasena({
      nueva,
      repetir: confirmar,
      actual,
      dni: usuario?.dni,
    });
    if (errorClave) {
      setAlertaClave({ tipo: 'error', texto: errorClave });
      return;
    }

    setGuardandoClave(true);
    try {
      const res = await api.post('/auth/cambiar-clave', {
        claveActual: actual,
        claveNueva: nueva,
      });
      if (res.data?.accessToken && res.data?.usuario && Array.isArray(res.data?.asignaciones)) {
        setSesion(res.data);
      }
      setFormClave({ passwordActual: '', passwordNueva: '', confirmar: '' });
      setAlertaClave({
        tipo: 'exito',
        texto: 'Tu contraseña se actualizó correctamente.',
      });
      mostrarToast('Contraseña actualizada.', 'exito');
    } catch (err) {
      setAlertaClave({
        tipo: 'error',
        texto: traducirErrorAmigable(err, 'No se pudo cambiar la contraseña.'),
      });
    } finally {
      setGuardandoClave(false);
    }
  };

  // Eventos derivados
  const eventosHabilitados = useMemo(
    () => eventosActivos.filter((e) => e.estado === 'PUBLICADO'),
    [eventosActivos],
  );
  const eventosFinalizados = useMemo(
    // Solo FINALIZADO: a UNIDAD/GLOBAL el backend también envía BORRADOR y CANCELADO.
    () => eventosActivos.filter((e) => e.estado === 'FINALIZADO'),
    [eventosActivos],
  );

  const conteoPedidosPorEvento = useMemo(() => {
    const mapa = new Map<number, number>();
    for (const p of misPedidos) {
      const evId = Number(p.eventoId ?? p.evento?.id);
      if (evId) mapa.set(evId, (mapa.get(evId) || 0) + 1);
    }
    return mapa;
  }, [misPedidos]);

  const pedidosEventoSeleccionado = useMemo(() => {
    if (!eventoSeleccionado) return [];
    return misPedidos.filter(
      (p) => p.eventoId === eventoSeleccionado.id || p.evento?.id === eventoSeleccionado.id,
    );
  }, [misPedidos, eventoSeleccionado]);

  const estadoActual = precarga?.ultimaEntrega?.estado || 'SIN_FICHA';
  const fichaConfig = ESTADO_FICHA_CONFIG[estadoActual] || ESTADO_FICHA_CONFIG.SIN_FICHA;
  const nombreVisible = precarga?.usuario?.nombre || usuario?.nombre || '';
  const apellidoVisible = precarga?.usuario?.apellido || usuario?.apellido || '';
  const dniVisible = precarga?.usuario?.dni || usuario?.dni || '';
  // Deuda = solo lo vencido; las cuotas que todavía no vencieron se muestran aparte como próximas.
  const saldoVencido = Number(estadoCuenta?.resumen?.saldoVencido ?? estadoCuenta?.resumen?.saldoPendiente ?? 0);
  const saldoProximo = Number(estadoCuenta?.resumen?.saldoProximo ?? 0);
  const saldoAFavor = Number(estadoCuenta?.resumen?.saldoAFavor || 0);
  const cargosOrdenados = useMemo(
    () => ordenarCargosParaFamilia<any>(estadoCuenta?.cargos),
    [estadoCuenta],
  );
  const unidadPrincipalNombre =
    obtenerRolPrincipal(precarga?.usuario)?.unidad?.nombre || asignaciones?.[0]?.unidadNombre || '';

  const tieneMiFamilia = Boolean(miFamiliaQuery.data);
  useEffect(() => {
    if (!miFamiliaQuery.isLoading && !miFamiliaQuery.isFetching && !tieneMiFamilia && tabActiva === 'familia') {
      cambiarTab('cuotas');
    }
  }, [miFamiliaQuery.isLoading, miFamiliaQuery.isFetching, tieneMiFamilia, tabActiva, cambiarTab]);
  const pendientesFamiliaBadge = miFamiliaQuery.data
    ? (miFamiliaQuery.data.totales.saldoVencido > 0
        ? formatearMoneda(miFamiliaQuery.data.totales.saldoVencido)
        : miFamiliaQuery.data.totales.campamentosSinConfirmar + miFamiliaQuery.data.totales.legajosPendientes > 0
          ? miFamiliaQuery.data.totales.campamentosSinConfirmar + miFamiliaQuery.data.totales.legajosPendientes
          : undefined)
    : undefined;

  const tabsItemsTodos: readonly SegmentedTabItem<TabMiEspacio>[] = [
    {
      id: 'cuotas',
      label: 'Mis cuotas',
      icon: <CreditCard className="w-4 h-4" />,
      badge: saldoVencido > 0 ? formatearMoneda(saldoVencido) : undefined,
    },
    {
      id: 'familia',
      label: 'Mi familia',
      icon: <Users className="w-4 h-4" />,
      badge: pendientesFamiliaBadge,
    },
    {
      id: 'progresion',
      label: 'Mi progresión',
      icon: <Award className="w-4 h-4" />,
    },
    {
      id: 'pedidos',
      label: 'Mis pedidos y vales',
      icon: <ShoppingBag className="w-4 h-4" />,
      badge: misPedidos.length > 0 ? misPedidos.length : undefined,
    },
    {
      id: 'asistencia',
      label: 'Mi asistencia',
      icon: <ClipboardCheck className="w-4 h-4" />,
    },
    {
      id: 'legajo',
      label: 'Mi legajo',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'perfil',
      label: 'Mi perfil',
      icon: <User className="w-4 h-4" />,
    },
  ];
  const tabsItems = tabsItemsTodos.filter(
    (t) =>
      (t.id !== 'familia' || tieneMiFamilia) &&
      (t.id !== 'pedidos' || puedeVerPedidos) &&
      (t.id !== 'asistencia' || puedeVerAsistencia) &&
      (t.id !== 'progresion' || puedeVerProgresion),
  );

  // Datos de perfil
  const asigPrincipal = obtenerRolPrincipal(perfil) ?? perfil?.asignaciones?.[0];
  const cfgRamaPerfil = obtenerConfigRama(asigPrincipal ? { asignaciones: [asigPrincipal] } : null);
  const hermanos = (perfil?.grupoFamiliar?.miembros || []).filter((h: any) => h.id !== perfil?.id);
  const asignacionesActivasPerfil = (perfil?.asignaciones || []).filter((a: any) => a.activo);

  return (
    <div className="s-anim-view max-w-5xl mx-auto space-y-5">
      {dialogoConfirmacion}
      {/* Cabecera Compacta + Navegación por pestañas (ordenadas por frecuencia de uso) */}
      <section className="s-card rounded-2xl p-5 sm:p-6 space-y-4 min-w-0">
        <div className="flex flex-col @2xl/main:flex-row @2xl/main:items-center justify-between gap-3.5 min-w-0">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink truncate">
                {nombreVisible} {apellidoVisible}
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap shrink-0 ${fichaConfig.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${fichaConfig.dotClass}`} />
                <span>{fichaConfig.label}</span>
              </span>
            </div>
            <p className="text-sm text-ink-muted truncate">
              DNI {dniVisible}
              {unidadPrincipalNombre ? ` · ${unidadPrincipalNombre}` : ''}
              {` · Ciclo ${cicloActual}`}
            </p>
          </div>

          {tabActiva === 'legajo' && plantillaSeleccionada && (
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => void handleVerCopiaPdf()}
                disabled={generandoVistaPrevia}
                className="s-btn-sec s-touch flex-1 @2xl/main:flex-initial whitespace-nowrap px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {generandoVistaPrevia ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Eye className="w-4 h-4 text-brand-ink" />
                )}
                <span>Ver ficha</span>
              </button>

              <button
                type="button"
                onClick={() => void handleDescargarCopiaPdf()}
                disabled={descargandoPdf || guardandoLegajo}
                className="s-btn-brand s-touch flex-1 @2xl/main:flex-initial whitespace-nowrap px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {descargandoPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Descargar PDF</span>
              </button>
            </div>
          )}
        </div>

        <div className="pt-2.5 border-t border-rule">
          <SegmentedTabs
            items={tabsItems}
            activeId={tabActiva}
            onChange={cambiarTab}
            ariaLabel="Secciones de Mi Espacio"
          />
        </div>
      </section>

      {/* ================================================================= */}
      {/* MI FAMILIA                                                        */}
      {/* ================================================================= */}
      {tabActiva === 'familia' && miFamiliaQuery.data && (
        <div className="s-anim-tab">
          <PanelMiFamilia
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
              setDatosReenvioComprobante({ cargosIds });
              setModalComprobanteAbierto(true);
            }}
            onActualizado={() => {
              void miFamiliaQuery.refetch();
              void recargarEstadoCuenta();
            }}
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* MI LEGAJO                                                         */}
      {/* ================================================================= */}
      {tabActiva === 'legajo' && (
        <div className="s-anim-tab">
          {cargandoInicial ? (
            <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-3 text-ink-muted">
              <Loader2 className="w-6 h-6 animate-spin text-brand" />
              <span className="text-sm font-bold">Cargando formulario…</span>
            </div>
          ) : errorCarga ? (
            <div className="s-card rounded-2xl p-6 border-rose-300 dark:border-rose-900 flex flex-col items-center text-center gap-3">
              <AlertCircle className="w-8 h-8 text-rose-500" />
              <p className="text-base font-bold text-ink">{errorCarga}</p>
              <button
                type="button"
                onClick={() => void inicializarMiEspacio()}
                className="s-btn-brand s-touch px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reintentar</span>
              </button>
            </div>
          ) : plantillaSeleccionada && precarga ? (
            <div className="space-y-4">
              {borradorLocal && (
                <div className="s-badge-warn rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-[13px] leading-relaxed">
                    <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block">Borrador local pendiente de sincronizar</strong>
                      <span>
                        {isOnline
                          ? 'Tenés cambios guardados en este dispositivo sin conexión. Sincronizalos para enviarlos.'
                          : 'Guardado en este dispositivo sin señal. Apenas recuperes conexión vas a poder sincronizarlo.'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {isOnline && (
                      <button
                        type="button"
                        disabled={sincronizandoBorrador}
                        onClick={() => void handleSincronizarBorradorLocal()}
                        className="s-btn-tonal min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-[13px] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <UploadCloud className="w-4 h-4" />
                        <span>Sincronizar ahora</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={sincronizandoBorrador}
                      onClick={() =>
                        pedirConfirmacion(
                          {
                            titulo: 'Descartar borrador',
                            mensaje: '¿Descartar el borrador guardado en este dispositivo?',
                            impacto: 'Se perderán las respuestas que no se hayan sincronizado. No se puede deshacer.',
                            textoConfirmar: 'Descartar borrador',
                          },
                          handleDescartarBorradorLocal,
                        )
                      }
                      className="s-btn-sec min-h-[38px] px-3.5 py-2 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Descartar</span>
                    </button>
                  </div>
                </div>
              )}

              {plantillasDisponibles.length > 1 && (
                <div className="s-card rounded-2xl p-4 space-y-2.5">
                  <span className="text-xs font-bold uppercase tracking-wide text-ink-muted block">
                    Documentos asignados ({plantillasDisponibles.length})
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {plantillasDisponibles.map((p) => {
                      const activa = p.id === plantillaSeleccionada.id;
                      const ent = entregasMiembro.find((e) => e.plantillaId === p.id);
                      const est = ent?.estado || 'SIN_FICHA';
                      const estCfg = ESTADO_FICHA_CONFIG[est] || ESTADO_FICHA_CONFIG.SIN_FICHA;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => void handleCambiarDocumento(p)}
                          aria-pressed={activa}
                          aria-busy={cambiandoDocumentoId === p.id}
                          className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                            activa
                              ? 'bg-brand text-brand-contrast border-brand font-bold'
                              : 'bg-paper-2 text-ink border-rule hover:border-brand/50 font-semibold'
                          }`}
                        >
                          {cambiandoDocumentoId === p.id && (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                          )}
                          <span className="text-[13px] truncate max-w-[220px]">{p.titulo}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                              activa ? 'bg-surface text-ink border-transparent' : estCfg.badgeClass
                            }`}
                          >
                            {estCfg.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {esHistorico ? (
                <div className="s-panel rounded-2xl p-5 space-y-3">
                  <p className="text-sm text-ink-2">
                    {precarga?.ultimaEntrega
                      ? `Estás viendo el ciclo ${cicloActual}.`
                      : `No registraste una entrega de este documento en el ciclo ${cicloActual}.`}
                  </p>
                  {precarga?.ultimaEntrega && (
                    <button
                      type="button"
                      onClick={() => void handleVerCopiaPdf()}
                      disabled={generandoVistaPrevia}
                      className="s-btn-brand s-touch px-4 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {generandoVistaPrevia ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                      <span>Ver / descargar PDF del ciclo {cicloActual}</span>
                    </button>
                  )}
                </div>
              ) : (
                <DynamicFormRenderer
                  key={`${plantillaSeleccionada.id}-${formResetNonce}`}
                  esquema={plantillaSeleccionada.esquemaCamposJson as EsquemaCampos}
                  valoresIniciales={valoresFormularioIniciales}
                  onSubmit={handleSubmitFormulario}
                  onPreviewPdf={(datos) => void handleVerCopiaPdf(datos)}
                  onDirtyChange={setFormDirty}
                  obtenerValoresRef={obtenerValoresRef}
                  cargando={guardandoLegajo || generandoVistaPrevia}
                />
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* ================================================================= */}
      {/* MIS CUOTAS Y RECIBOS                                              */}
      {/* ================================================================= */}
      {tabActiva === 'cuotas' && (
        <div className="s-anim-tab s-card rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-rule pb-3.5">
            <span className="text-base font-extrabold text-ink">Estado de cuenta personal</span>
            <div className="flex items-center gap-2 flex-wrap">
              {estadoCuentaEstado === 'error' ? (
                <span className="px-3 py-1 rounded-xl text-[13px] font-extrabold s-badge-warn whitespace-nowrap shrink-0">
                  Sin datos de cuotas
                </span>
              ) : cargandoInicial || estadoCuentaEstado === 'cargando' ? (
                <div className="h-6 w-28 rounded-lg bg-paper-3 animate-pulse" />
              ) : (
                <>
                  {saldoAFavor > 0 && (
                    <span className="px-3 py-1 rounded-xl text-[13px] font-extrabold s-badge-brand whitespace-nowrap shrink-0">
                      Saldo a favor: {formatearMoneda(saldoAFavor)}
                    </span>
                  )}
                  {saldoProximo > 0 && (
                    <span className="px-3 py-1 rounded-xl text-[13px] font-extrabold whitespace-nowrap shrink-0 bg-paper-2 text-ink-muted border border-rule">
                      Próximas: {formatearMoneda(saldoProximo)}
                    </span>
                  )}
                  <span
                    className={`px-3 py-1 rounded-xl text-[13px] font-extrabold whitespace-nowrap shrink-0 ${
                      saldoVencido > 0 ? 's-badge-err' : 's-badge-ok'
                    }`}
                  >
                    {saldoVencido > 0
                      ? `Deuda vencida: ${formatearMoneda(saldoVencido)}`
                      : 'Cuotas al día'}
                  </span>
                </>
              )}
              {!esHistorico && (
                <div className="flex items-center gap-2 flex-wrap">
                  {cargosVencidosPropiosIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!isOnline) {
                          mostrarToast(
                            'Sin conexión. Conectate para informar una transferencia.',
                            'advertencia',
                          );
                          return;
                        }
                        setDatosReenvioComprobante({ cargosIds: cargosVencidosPropiosIds });
                        setModalComprobanteAbierto(true);
                      }}
                      className="s-btn-brand min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs sm:text-[13px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <UploadCloud className="w-4 h-4 shrink-0" />
                      <span>Pagar todo lo vencido</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!isOnline) {
                        mostrarToast(
                          'Sin conexión. Conectate para informar una transferencia.',
                          'advertencia',
                        );
                        return;
                      }
                      setDatosReenvioComprobante(null);
                      setModalComprobanteAbierto(true);
                    }}
                    className="s-btn-tonal min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 rounded-[10px] text-xs sm:text-[13px] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <UploadCloud className="w-4 h-4 shrink-0" />
                    <span>Informar transferencia</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {!esHistorico && cuentasParaPagar.length > 0 && (
            <div className="rounded-xl bg-brand/5 border border-brand/25 p-3.5 sm:p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-brand shrink-0" />
                <h2 className="text-xs sm:text-[13px] font-extrabold text-ink uppercase tracking-wider">
                  Datos para transferir
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {cuentasParaPagar.map((cta) => (
                  <div
                    key={cta.id}
                    className="p-3 rounded-xl bg-surface border border-rule space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-ink truncate">{cta.nombre}</span>
                      <span className="text-[11px] font-semibold text-ink-muted shrink-0">
                        {cta.unidadNombre || 'Cuenta del grupo'}
                      </span>
                    </div>
                    {cta.titular && (
                      <p className="text-ink-muted truncate">Titular: {cta.titular}</p>
                    )}
                    {cta.alias && (
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <span className="text-ink-2 truncate">
                          Alias: <strong className="text-ink font-mono">{cta.alias}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void copiarDatoBancario(cta.alias!, 'Alias')}
                          className="min-h-[28px] px-2 rounded-lg bg-paper-2 hover:bg-paper-3 border border-rule text-ink font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copiar</span>
                        </button>
                      </div>
                    )}
                    {cta.cbu && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-ink-2 truncate">
                          CBU/CVU: <strong className="text-ink font-mono">{cta.cbu}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => void copiarDatoBancario(cta.cbu!, 'CBU/CVU')}
                          className="min-h-[28px] px-2 rounded-lg bg-paper-2 hover:bg-paper-3 border border-rule text-ink font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copiar</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {estadoCuentaEstado !== 'error' && saldoAFavor > 0 && saldoVencido + saldoProximo > 0 && (
            <p className="text-[13px] text-ink-muted -mt-2">
              Tu saldo a favor todavía no está descontado de la deuda: tesorería lo aplica a tus cuotas
              cuando registra tu próximo cobro.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {estadoCuentaEstado === 'error' ? (
              <div
                role="alert"
                className="col-span-full s-badge-warn rounded-xl p-4 flex items-center justify-between gap-3 flex-wrap"
              >
                <span className="text-sm font-semibold">
                  No pudimos consultar tus cuotas. No es que estés al día: reintentá en un momento.
                </span>
                <button
                  type="button"
                  onClick={() => void recargarEstadoCuenta()}
                  className="s-btn-sec s-touch px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Reintentar
                </button>
              </div>
            ) : cargandoInicial || estadoCuentaEstado === 'cargando' ? (
              Array.from({ length: 2 }).map((_, idx) => (
                <div
                  key={`skel-cuota-${idx}`}
                  className="p-4 rounded-xl border border-rule bg-paper-2 animate-pulse space-y-2"
                >
                  <div className="h-4 w-36 rounded bg-paper-3" />
                  <div className="h-3 w-24 rounded bg-paper-3" />
                  <div className="h-5 w-20 rounded bg-paper-3" />
                </div>
              ))
            ) : (
              <>
                {cargosOrdenados.map((cargo: any) => {
                  const cConf = ESTADO_CARGO_CONFIG[cargo.estado] || ESTADO_CARGO_CONFIG.PENDIENTE;
                  const impago = cargo.estado === 'PENDIENTE' || cargo.estado === 'PARCIAL';
                  const fechaVto = cargo.concepto?.fechaVencimiento as string | undefined;
                  const vencida = impago && esCargoVencido(cargo);
                  const etiqueta = !impago
                    ? { label: cConf.label, badgeClass: cConf.badgeClass }
                    : vencida
                      ? {
                          label: cargo.estado === 'PARCIAL' ? 'Parcial · vencida' : 'Vencida',
                          badgeClass: 's-badge-err',
                        }
                      : {
                          label: `Vence ${formatearFecha(String(fechaVto).slice(0, 10))}`,
                          badgeClass: 'bg-paper-2 text-ink-muted border-rule',
                        };
                  return (
                    <div
                      key={cargo.id}
                      className="s-panel p-4 rounded-xl space-y-2 min-w-0"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <span className="font-bold text-sm text-ink truncate">
                          {cargo.concepto?.nombre}
                        </span>
                        <span
                          className={`text-xs px-2.5 py-0.5 rounded-md font-bold border whitespace-nowrap shrink-0 ${etiqueta.badgeClass}`}
                        >
                          {etiqueta.label}
                        </span>
                      </div>
                      <div className="text-[13px] text-ink-muted flex justify-between s-tabular">
                        <span>Total: {formatearMoneda(cargo.montoFinal)}</span>
                        <span className="font-bold text-ink">
                          Pagado: {formatearMoneda(cargo.montoPagado)}
                        </span>
                      </div>
                    </div>
                  );
                })}

                {(!estadoCuenta?.cargos || estadoCuenta.cargos.length === 0) && (
                  <div className="col-span-full py-6 text-center text-sm text-ink-muted">
                    No tenés cuotas pendientes este año.
                  </div>
                )}
              </>
            )}
          </div>

          {misComprobantes.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-rule">
              <div className="flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-brand" />
                <h2 className="text-xs sm:text-[13px] font-bold text-ink-muted uppercase tracking-wider">
                  Comprobantes de transferencia enviados
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {misComprobantes.map((comp) => {
                  const badgeCls =
                    comp.estado === 'APROBADO'
                      ? 's-badge-ok'
                      : comp.estado === 'RECHAZADO'
                        ? 's-badge-err'
                        : 's-badge-warn';
                  const badgeTexto =
                    comp.estado === 'APROBADO'
                      ? 'Aprobado'
                      : comp.estado === 'RECHAZADO'
                        ? 'Rechazado'
                        : 'En revisión';

                  return (
                    <div
                      key={comp.id}
                      className="s-panel p-3.5 rounded-xl space-y-2 text-sm min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-extrabold text-ink s-tabular block">
                            {formatearMoneda(comp.montoInformado)}
                          </span>
                          <span className="text-xs text-ink-muted block">
                            Transferencia del {formatearFecha(comp.fechaTransferencia)}
                            {comp.referencia ? ` · Ref: ${comp.referencia}` : ''}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${badgeCls}`}
                        >
                          {badgeTexto}
                        </span>
                      </div>

                      {comp.estado === 'RECHAZADO' && comp.motivoRechazo && (
                        <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                          Motivo: {comp.motivoRechazo}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={abriendoArchivoCompId === comp.id}
                          onClick={() => void handleVerArchivoComprobanteMio(comp)}
                          className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {abriendoArchivoCompId === comp.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                          <span>Ver adjunto</span>
                        </button>

                        {comp.pagoId && (
                          <button
                            type="button"
                            onClick={() => void descargarReciboPago(comp.pagoId!)}
                            className="text-xs font-bold text-brand hover:underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                            <span>Recibo PDF</span>
                          </button>
                        )}

                        {comp.estado === 'PENDIENTE' && !esHistorico && (
                          <button
                            type="button"
                            disabled={cancelandoCompId === comp.id}
                            onClick={() =>
                              pedirConfirmacion(
                                {
                                  titulo: 'Cancelar comprobante enviado',
                                  mensaje: 'El comprobante dejará de estar en revisión y podrás subir otro si te equivocaste de archivo o monto.',
                                  textoConfirmar: 'Cancelar envío',
                                  peligroso: true,
                                },
                                async () => {
                                  setCancelandoCompId(comp.id);
                                  try {
                                    await cancelarComprobanteMio(comp.id);
                                    await recargarMisComprobantes();
                                    invalidarComprobantesQueries(queryClient);
                                    mostrarToast('Comprobante cancelado.');
                                  } catch (err) {
                                    mostrarToast(traducirErrorAmigable(err, 'No se pudo cancelar el comprobante.'), 'error');
                                  } finally {
                                    setCancelandoCompId(null);
                                  }
                                },
                              )
                            }
                            className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {cancelandoCompId === comp.id ? 'Cancelando…' : 'Cancelar envío'}
                          </button>
                        )}

                        {comp.estado === 'RECHAZADO' && !esHistorico && (
                          <button
                            type="button"
                            onClick={() => {
                              setDatosReenvioComprobante({
                                montoInformado: Number(comp.montoInformado),
                                fechaTransferencia: comp.fechaTransferencia,
                                referencia: comp.referencia,
                                observaciones: comp.observaciones,
                                cargosIds: Array.isArray(comp.cargosSugeridosIds)
                                  ? comp.cargosSugeridosIds
                                  : undefined,
                              });
                              setModalComprobanteAbierto(true);
                            }}
                            className="text-xs font-bold text-brand hover:underline cursor-pointer"
                          >
                            Corregir y reenviar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {estadoCuenta?.pagos?.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-rule">
              <div className="flex items-center gap-2">
                <Receipt className="w-4 h-4 text-brand" />
                <h2 className="text-xs sm:text-[13px] font-bold text-ink-muted uppercase tracking-wider">
                  Pagos y recibos realizados
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {estadoCuenta.pagos.map((pago: any) => {
                  const conceptosTexto =
                    pago.imputaciones
                      ?.map((imp: any) => imp.cargo?.concepto?.nombre)
                      .filter(Boolean)
                      .join(', ') ||
                    pago.concepto?.trim() ||
                    'Adelanto';

                  return (
                    <div
                      key={pago.id}
                      className="s-panel p-3.5 rounded-xl flex items-center justify-between gap-2.5 text-sm min-w-0"
                    >
                      <div className="min-w-0">
                        <span className="font-bold text-ink block truncate">{conceptosTexto}</span>
                        <span className="text-xs text-ink-muted">
                          {formatearFecha(pago.fechaPago)} ·{' '}
                          {METODO_PAGO_LABELS[pago.metodoPago] || pago.metodoPago || 'Sin especificar'}
                        </span>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className="font-extrabold text-ink s-tabular">
                          {formatearMoneda(pago.montoTotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void descargarReciboPago(pago.id)}
                          aria-label={`Descargar el recibo del pago del ${formatearFecha(pago.fechaPago)}`}
                          className="min-h-[32px] px-2 rounded-lg text-brand hover:bg-paper-2 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          Recibo PDF
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MIS PEDIDOS Y VALES (Tarjetas de Evento SIN auto-select)          */}
      {/* ================================================================= */}
      {tabActiva === 'asistencia' && puedeVerAsistencia && (
        <div className="s-anim-tab">
          <PestanaMiAsistencia />
        </div>
      )}

      {tabActiva === 'progresion' && puedeVerProgresion && usuario && (
        <div className="s-anim-tab">
          <VistaProgresionMiembro
            usuarioId={usuario.id}
            modoSoloLectura={true}
            esHistorico={esHistorico}
          />
        </div>
      )}

      {tabActiva === 'pedidos' && (
        <div className="s-anim-tab space-y-5">
          {cargandoEventos ? (
            <div className="s-card rounded-2xl p-8 flex flex-col items-center justify-center gap-2.5 text-ink-muted">
              <Loader2 className="w-6 h-6 animate-spin text-brand" />
              <span className="text-sm font-bold">Cargando campañas y pedidos…</span>
            </div>
          ) : !eventoSeleccionado ? (
            /* NIVEL 1: Catálogo de Tarjetas Tocables de Eventos */
            <div className="s-card rounded-2xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-rule pb-3.5">
                <div>
                  <h2 className="text-base font-extrabold text-ink flex items-center gap-2">
                    <Ticket className="w-[18px] h-[18px] text-brand" />
                    <span>Elegí un Evento para ver tus Pedidos y Vales QR</span>
                  </h2>
                  <p className="text-sm text-ink-muted mt-0.5">
                    Tocá una tarjeta para cargar nuevas ventas a tu saldo o descargar tus vales QR.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-xl text-[13px] font-bold s-badge-brand whitespace-nowrap shrink-0">
                  Saldo a favor: {formatearMoneda(saldoAFavor)}
                </span>
              </div>

              {eventosActivos.length === 0 ? (
                <div className="py-10 text-center space-y-2.5 text-ink-muted">
                  <ShoppingBag className="w-10 h-10 mx-auto opacity-50" />
                  <p className="text-sm font-semibold">
                    No hay eventos publicados en este momento.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {eventosHabilitados.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Habilitados para venta ({eventosHabilitados.length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {eventosHabilitados.map((ev) => {
                          const cantPedidos = conteoPedidosPorEvento.get(ev.id) || 0;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => seleccionarEvento(ev)}
                              className="s-card s-card-hover s-event-card rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer min-w-0"
                            >
                              <div className="space-y-2 min-w-0 w-full">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-ok whitespace-nowrap shrink-0">
                                    Habilitado
                                  </span>
                                  {cantPedidos > 0 && (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand whitespace-nowrap shrink-0">
                                      {cantPedidos} pedido{cantPedidos === 1 ? '' : 's'}
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-base font-extrabold text-ink truncate">
                                  {ev.titulo}
                                </h4>
                                <div className="text-xs sm:text-[13px] text-ink-muted flex flex-wrap items-center gap-x-3 gap-y-1">
                                  {ev.fechaEvento && (
                                    <span className="inline-flex items-center gap-1.5">
                                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                                      {formatearFechaLargaUTC(ev.fechaEvento)}
                                    </span>
                                  )}
                                  {ev.lugarEntrega && (
                                    <span className="inline-flex items-center gap-1.5 truncate">
                                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">{ev.lugarEntrega}</span>
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="pt-2.5 border-t border-rule w-full flex items-center justify-between text-sm font-bold text-brand">
                                <span>Ingresar al evento</span>
                                <span>→</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {eventosFinalizados.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Finalizados ({eventosFinalizados.length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {eventosFinalizados.map((ev) => {
                          const cantPedidos = conteoPedidosPorEvento.get(ev.id) || 0;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => seleccionarEvento(ev)}
                              className="s-card s-card-hover s-event-card rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between gap-3 cursor-pointer opacity-90 min-w-0"
                            >
                              <div className="space-y-2 min-w-0 w-full">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-info whitespace-nowrap shrink-0">
                                    Finalizado
                                  </span>
                                  {cantPedidos > 0 && (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-brand whitespace-nowrap shrink-0">
                                      {cantPedidos} pedido{cantPedidos === 1 ? '' : 's'}
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-base font-extrabold text-ink truncate">
                                  {ev.titulo}
                                </h4>
                                {ev.fechaEvento && (
                                  <div className="text-xs sm:text-[13px] text-ink-muted inline-flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                                    {formatearFechaLargaUTC(ev.fechaEvento)}
                                  </div>
                                )}
                              </div>
                              <div className="pt-2.5 border-t border-rule w-full flex items-center justify-between text-sm font-bold text-ink-2">
                                <span>Ver historial y vales</span>
                                <span>→</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* NIVEL 2: Evento Seleccionado Inequívoco */
            <div className="s-card rounded-2xl p-5 sm:p-6 space-y-5">
              {/* Banner "Evento seleccionado" + Cambiar */}
              <div className="s-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={volverASeleccionEventos}
                      className="s-btn-sec min-h-[38px] px-3 py-1.5 rounded-xl text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      <span>Cambiar evento</span>
                    </button>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 ${
                        eventoSeleccionado.estado === 'PUBLICADO' ? 's-badge-ok' : 's-badge-info'
                      }`}
                    >
                      {eventoSeleccionado.estado === 'PUBLICADO' ? 'Habilitado' : 'Finalizado'}
                    </span>
                  </div>
                  <div className="text-xs font-bold uppercase tracking-wider text-brand">
                    Evento seleccionado
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-ink truncate">
                    {eventoSeleccionado.titulo}
                  </h2>
                </div>

                {eventoSeleccionado.estado === 'PUBLICADO' ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!isOnline) {
                        mostrarToast(
                          'Sin conexión. Conectate a internet para cargar una nueva venta.',
                          'advertencia',
                        );
                        return;
                      }
                      setModalTicketQR({ abierto: false, ticket: null });
                      setPedidoAEditar(null);
                      setModalCargarPedidoAbierto(true);
                    }}
                    className="s-btn-brand s-touch px-4.5 py-2.5 rounded-xl text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Cargar nueva venta</span>
                  </button>
                ) : (
                  <span className="px-3 py-1.5 rounded-xl s-badge-info text-[13px] font-bold inline-flex items-center gap-1.5 shrink-0">
                    <Clock className="w-4 h-4" />
                    <span>Cerrado a nuevas ventas</span>
                  </span>
                )}
              </div>

              {/* Resumen KPI del Evento */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <KpiCard
                  label="Pedidos en evento"
                  value={pedidosEventoSeleccionado.length}
                  tone="neutral"
                />
                <KpiCard
                  label="Ganancia acumulada"
                  value={`+${formatearMoneda(
                    pedidosEventoSeleccionado.reduce(
                      (acc, p) => acc + Number(p.totalGanancia || 0),
                      0,
                    ),
                  )}`}
                  tone="ok"
                  icon={<Sparkles className="w-[18px] h-[18px]" />}
                />
                <KpiCard
                  label="Saldo a favor en grupo"
                  value={formatearMoneda(saldoAFavor)}
                  tone="brand"
                />
              </div>

              {/* Lista de pedidos del evento seleccionado */}
              {pedidosEventoSeleccionado.length === 0 ? (
                <div className="s-panel rounded-2xl p-8 text-center space-y-3">
                  <ShoppingBag className="w-9 h-9 text-ink-muted mx-auto" />
                  <p className="text-sm font-medium text-ink-muted max-w-sm mx-auto">
                    {eventoSeleccionado.estado === 'PUBLICADO'
                      ? 'Aún no registraste ventas para este evento. Tocá "Cargar Nueva Venta" para sumar ganancia a tu saldo.'
                      : 'No tenés pedidos registrados en este evento finalizado.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {pedidosEventoSeleccionado.map((p: any) => {
                    const algunoRetirado = p.tickets?.some(tieneRetiro);
                    return (
                      <div
                        key={p.id}
                        className="s-panel rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-extrabold text-ink">Pedido #{p.id}</span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 ${
                                p.estado === 'PAGADO' ? 's-badge-ok' : 's-badge-warn'
                              }`}
                            >
                              {p.estado === 'PAGADO' ? 'Pagado' : 'Pendiente de cobro'}
                            </span>
                          </div>

                          <p className="text-sm font-bold text-ink">
                            Cliente: {p.compradorNombre}
                            {p.compradorContacto && (
                              <span className="text-ink-muted font-normal ml-1">
                                ({p.compradorContacto})
                              </span>
                            )}
                          </p>

                          <div className="text-[13px] text-ink-muted flex flex-wrap gap-x-2.5 gap-y-0.5">
                            {p.detalles?.map((d: any) => (
                              <span key={d.id}>
                                <strong className="text-ink">{d.cantidad}x</strong> {d.item?.nombre}
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-3.5 flex-wrap pt-1 text-sm s-tabular">
                            <span className="font-extrabold text-ink">
                              Total: {formatearMoneda(Number(p.total))}
                            </span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              Tu ganancia: +{formatearMoneda(Number(p.totalGanancia))}
                              {p.gananciaAcreditada && ' (Acreditada ✓)'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-start sm:items-end gap-2 shrink-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {agruparValesPorQr(p.tickets).map((t: any, idx: number) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setModalCargarPedidoAbierto(false);
                                  setModalTicketQR({
                                    abierto: true,
                                    ticket: {
                                      id: t.id,
                                      tokenQr: t.tokenQr,
                                      estado: t.estado,
                                      fechaUso: t.fechaUso,
                                      items: t.items,
                                      pedido: {
                                        id: p.id,
                                        compradorNombre: p.compradorNombre,
                                        compradorContacto: p.compradorContacto,
                                        evento: p.evento || eventoSeleccionado,
                                        vendedorUsuario: p.vendedorUsuario,
                                      },
                                    },
                                  });
                                }}
                                className={`min-h-[34px] [@media(pointer:coarse)]:min-h-[44px] px-3 py-1.5 rounded-[10px] text-[13px] inline-flex items-center gap-1.5 cursor-pointer ${
                                  t.estado === 'UTILIZADO'
                                    ? 's-btn-sec line-through opacity-70'
                                    : 's-btn-tonal'
                                }`}
                              >
                                <QrCode className="w-4 h-4" />
                                <span>
                                  {t.estado === 'UTILIZADO'
                                    ? `Retirado #${idx + 1}`
                                    : `Vale QR #${idx + 1}`}
                                </span>
                              </button>
                            ))}
                          </div>

                          {!algunoRetirado && !p.gananciaAcreditada && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!isOnline) {
                                  mostrarToast(
                                    'Sin conexión. Conectate para modificar un pedido.',
                                    'advertencia',
                                  );
                                  return;
                                }
                                setModalTicketQR({ abierto: false, ticket: null });
                                setPedidoAEditar(p);
                                setModalCargarPedidoAbierto(true);
                              }}
                              className="s-btn-sec px-3 py-1.5 rounded-lg text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span>Editar pedido</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Modales de Eventos mutuamente excluyentes */}
          {eventoSeleccionado && modalCargarPedidoAbierto && !modalTicketQR.abierto && (
            <ModalCargarPedidoEvento
              abierto={true}
              onCerrar={() => {
                setModalCargarPedidoAbierto(false);
                setPedidoAEditar(null);
              }}
              onGuardado={() => {
                void cargarMisPedidosYEventos();
                void inicializarMiEspacio();
              }}
              eventoId={eventoSeleccionado.id}
              eventoTitulo={eventoSeleccionado.titulo}
              itemsEvento={eventoSeleccionado.items || []}
              pedidoAEditar={pedidoAEditar}
              bloquearVendedor={true}
              vendedorFijoId={usuario?.id}
              vendedorFijoNombre={usuario ? `${usuario.nombre} ${usuario.apellido}` : ''}
              onToast={(texto, tipo = 'exito') => mostrarToast(texto, tipo)}
            />
          )}

          {modalTicketQR.abierto && !modalCargarPedidoAbierto && (
            <ModalTicketQR
              abierto={true}
              onCerrar={() => setModalTicketQR({ abierto: false, ticket: null })}
              ticket={modalTicketQR.ticket}
            />
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MI PERFIL                                                         */}
      {/* ================================================================= */}
      {tabActiva === 'perfil' && (
        <div className="s-anim-tab space-y-5">
          {cargandoPerfil ? (
            <div className="s-card rounded-2xl p-6 flex items-center justify-center gap-2.5 text-ink-muted">
              <Loader2 className="w-5 h-5 animate-spin text-brand" />
              <span className="text-sm font-bold">Cargando tu perfil…</span>
            </div>
          ) : (
            <>
              {!perfil && (
                <div
                  role="alert"
                  className="s-badge-err rounded-2xl p-4 flex items-center justify-between gap-3 flex-wrap"
                >
                  <span className="text-sm font-semibold">
                    No pudimos cargar tu perfil. Tus datos no se muestran ni se pueden guardar hasta reintentar.
                  </span>
                  <button
                    type="button"
                    onClick={() => void cargarPerfil()}
                    className="s-btn-sec s-touch px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
                  >
                    Reintentar
                  </button>
                </div>
              )}
              {/* Identidad y asignaciones activas */}
              <div className="s-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    {(() => {
                      const datosAvatar = {
                        id: perfil?.id ?? usuario?.id ?? 0,
                        nombre: perfil?.nombre || usuario?.nombre,
                        apellido: perfil?.apellido || usuario?.apellido,
                        fotoArchivoId: perfil?.fotoArchivoId ?? null,
                      };
                      const puedeCambiar = Boolean(perfil && isOnline);
                      const avatar = (
                        <AvatarMiembro
                          miembro={datosAvatar}
                          className="w-14 h-14 rounded-2xl font-black text-xl"
                          colorClases={cfgRamaPerfil?.avatarClases || 'bg-brand text-brand-contrast'}
                          accionVisor={
                            puedeCambiar
                              ? { etiqueta: 'Cambiar foto', onClick: () => setModalFotoAbierto(true) }
                              : undefined
                          }
                        />
                      );
                      if (!puedeCambiar) return avatar;
                      // Con foto: un toque la amplía y la cámara abre el editor. Sin foto: el toque la agrega.
                      if (perfil.fotoArchivoId) {
                        return (
                          <div className="relative shrink-0">
                            {avatar}
                            <button
                              type="button"
                              onClick={() => setModalFotoAbierto(true)}
                              title="Cambiar mi foto"
                              aria-label="Cambiar mi foto de perfil"
                              className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-paper border border-rule flex items-center justify-center shadow-sm cursor-pointer hover:bg-paper-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                            >
                              <Camera className="w-3.5 h-3.5 text-ink-2" aria-hidden="true" />
                            </button>
                          </div>
                        );
                      }
                      return (
                        <button
                          type="button"
                          onClick={() => setModalFotoAbierto(true)}
                          title={perfil.fotoArchivoId ? 'Cambiar mi foto' : 'Agregar mi foto'}
                          aria-label={perfil.fotoArchivoId ? 'Cambiar mi foto de perfil' : 'Agregar mi foto de perfil'}
                          className="relative shrink-0 rounded-2xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
                        >
                          {avatar}
                          <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-paper border border-rule flex items-center justify-center shadow-sm">
                            <Camera className="w-3.5 h-3.5 text-ink-2" aria-hidden="true" />
                          </span>
                        </button>
                      );
                    })()}
                    <div className="min-w-0">
                      <h2 className="text-xl font-extrabold text-ink truncate">
                        {perfil?.nombre || usuario?.nombre}{' '}
                        {perfil?.apellido || usuario?.apellido}
                      </h2>
                      <p className="text-sm text-ink-muted">
                        DNI {perfil?.dni || usuario?.dni} ·{' '}
                        {calcularEdad(perfil?.fechaNacimiento) ?? '—'} años
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {asignacionesActivasPerfil.map((a: any) => {
                      const c = obtenerConfigRama({ asignaciones: [a] });
                      return (
                        <span
                          key={a.id}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-bold border max-w-full min-w-0 ${
                            c?.badgeClases || 's-badge-brand'
                          }`}
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {a.rol?.nombre} · {a.unidad?.nombre}
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </div>

                {hermanos.length > 0 && (
                  <div className="pt-3.5 border-t border-rule flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-muted">
                      <Users className="w-4 h-4 text-brand" />
                      Grupo familiar:
                    </span>
                    {hermanos.map((h: any) => (
                      <span
                        key={h.id}
                        className="px-3 py-1 rounded-lg bg-paper-2 text-[13px] font-bold text-ink"
                      >
                        {h.nombre} {h.apellido} (DNI {h.dni})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <BotonInstalarPwa variante="card" />

              <BannerActivarPush permitirDesactivar />

              {/* Formulario de Contacto y Teléfonos (11 campos) */}
              <TarjetaCredencialScout />

              <form onSubmit={handleGuardarContacto} className="s-card rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center gap-2.5 border-b border-rule pb-3.5">
                  <Phone className="w-5 h-5 text-brand" />
                  <div>
                    <h2 className="text-base font-extrabold text-ink">
                      Datos de contacto y teléfonos
                    </h2>
                    <p className="text-xs sm:text-[13px] text-ink-muted">
                      Información vital ante emergencias y salidas de grupo.
                    </p>
                  </div>
                </div>

                {alertaContacto && (
                  <div
                    role={alertaContacto.tipo === 'error' ? 'alert' : 'status'}
                    className={`p-3.5 rounded-xl text-sm font-bold flex items-center gap-2 ${
                      alertaContacto.tipo === 'exito' ? 's-badge-ok' : 's-badge-err'
                    }`}
                  >
                    {alertaContacto.tipo === 'exito' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{alertaContacto.texto}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                  <div>
                    <label className="block text-ink font-bold mb-1.5">Email de contacto</label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        placeholder="correo@ejemplo.com"
                        value={formContacto.emailContacto}
                        onChange={(e) =>
                          setFormContacto({ ...formContacto, emailContacto: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-ink font-bold mb-1.5">Teléfono del miembro</label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="tel"
                        placeholder="Ej: 3511234567"
                        value={formContacto.telefonoContacto}
                        onChange={(e) =>
                          setFormContacto({ ...formContacto, telefonoContacto: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                    </div>
                  </div>

                  {(edadPerfil === null || edadPerfil < 18) && (
                  <>
                  <Input
                    label="Madre: nombre completo"
                    type="text"
                    value={formContacto.madreNombres}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, madreNombres: e.target.value })
                    }
                  />

                  <Input
                    label="Madre: teléfono"
                    type="tel"
                    value={formContacto.madreTelefono}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, madreTelefono: e.target.value })
                    }
                  />

                  <Input
                    label="Padre: nombre completo"
                    type="text"
                    value={formContacto.padreNombres}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, padreNombres: e.target.value })
                    }
                  />

                  <Input
                    label="Padre: teléfono"
                    type="tel"
                    value={formContacto.padreTelefono}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, padreTelefono: e.target.value })
                    }
                  />

                  <Input
                    label="Tutor/a legal: nombre"
                    type="text"
                    value={formContacto.tutorNombres}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, tutorNombres: e.target.value })
                    }
                  />

                  <Input
                    label="Tutor/a legal: teléfono"
                    type="tel"
                    value={formContacto.tutorTelefono}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, tutorTelefono: e.target.value })
                    }
                  />
                  </>
                  )}

                  <Input
                    label="Teléfono de urgencias"
                    type="tel"
                    placeholder="Teléfono fijo o pariente cercano"
                    value={formContacto.telefonoUrgencias}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, telefonoUrgencias: e.target.value })
                    }
                  />

                  <Input
                    label="Obra social / prepaga"
                    type="text"
                    value={formContacto.obraSocial}
                    onChange={(e) =>
                    setFormContacto({ ...formContacto, obraSocial: e.target.value })
                    }
                  />

                  <div className="sm:col-span-2">
                    <label className="block text-ink font-bold mb-1.5">Domicilio</label>
                    <div className="relative">
                      <MapPin className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={formContacto.domicilio}
                        onChange={(e) =>
                          setFormContacto({ ...formContacto, domicilio: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={guardandoContacto || !perfil}
                    className="s-btn-brand s-touch px-5 py-2.5 rounded-xl text-sm inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {guardandoContacto ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    <span>Guardar contacto</span>
                  </button>
                </div>
              </form>

              {/* Cambio Voluntario de Clave */}
              <form onSubmit={handleCambiarClave} className="s-card rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center gap-2.5 border-b border-rule pb-3.5">
                  <KeyRound className="w-5 h-5 text-brand" />
                  <div>
                    <h2 className="text-base font-extrabold text-ink">Cambiar contraseña</h2>
                    <p className="text-xs sm:text-[13px] text-ink-muted">
                      Mínimo 8 caracteres. Tu sesión actual seguirá activa al actualizarla.
                    </p>
                  </div>
                </div>

                {alertaClave && (
                  <div
                    role={alertaClave.tipo === 'error' ? 'alert' : 'status'}
                    className={`p-3.5 rounded-xl text-sm font-bold flex items-center gap-2 ${
                      alertaClave.tipo === 'exito' ? 's-badge-ok' : 's-badge-err'
                    }`}
                  >
                    {alertaClave.tipo === 'exito' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{alertaClave.texto}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-sm">
                  <div>
                    <label className="block text-ink font-bold mb-1.5">Contraseña actual</label>
                    <div className="relative">
                      <input
                        type={verActual ? 'text' : 'password'}
                        required
                        value={formClave.passwordActual}
                        onChange={(e) =>
                          setFormClave({ ...formClave, passwordActual: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                      <BotonVerContrasena visible={verActual} onToggle={() => setVerActual((x) => !x)} etiqueta="contraseña actual" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-ink font-bold mb-1.5">Nueva contraseña</label>
                    <div className="relative">
                      <input
                        type={verNueva ? 'text' : 'password'}
                        required
                        value={formClave.passwordNueva}
                        onChange={(e) =>
                          setFormClave({ ...formClave, passwordNueva: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                      <BotonVerContrasena visible={verNueva} onToggle={() => setVerNueva((x) => !x)} etiqueta="nueva contraseña" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-ink font-bold mb-1.5">Confirmar nueva</label>
                    <div className="relative">
                      <input
                        type={verConfirmar ? 'text' : 'password'}
                        required
                        value={formClave.confirmar}
                        onChange={(e) =>
                          setFormClave({ ...formClave, confirmar: e.target.value })
                        }
                        className="s-input w-full min-h-[46px] pl-3.5 pr-12 py-2.5 rounded-xl text-base sm:text-[15px]"
                      />
                      <BotonVerContrasena visible={verConfirmar} onToggle={() => setVerConfirmar((x) => !x)} etiqueta="repetición de contraseña" />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={guardandoClave}
                    className="s-btn-sec s-touch px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {guardandoClave ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4 text-brand" />
                    )}
                    <span>Actualizar contraseña</span>
                  </button>
                </div>
              </form>

              {/* Sesiones y dispositivos */}
              <div className="s-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center gap-2.5 border-b border-rule pb-3.5">
                  <MonitorSmartphone className="w-5 h-5 text-brand shrink-0" />
                  <div>
                    <h2 className="text-base font-extrabold text-ink">Sesiones y dispositivos</h2>
                    <p className="text-xs sm:text-[13px] text-ink-muted">
                      Cerrar sesión desde el menú solo cierra este navegador. Si perdiste un
                      celular o dejaste la sesión abierta en otro equipo, podés cerrarla en todos
                      los dispositivos a la vez.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <p className="text-xs sm:text-[13px] text-ink-2">
                    Tendrás que volver a ingresar tu DNI y contraseña en cada dispositivo.
                  </p>
                  <button
                    type="button"
                    disabled={!isOnline}
                    onClick={() =>
                      pedirConfirmacion(
                        {
                          titulo: 'Cerrar sesión en todos los dispositivos',
                          mensaje:
                            'Se cerrará tu sesión en este navegador y en todos los demás celulares o computadoras donde hayas ingresado.',
                          impacto:
                            'Tendrás que volver a ingresar tu DNI y contraseña en cada dispositivo para volver a entrar.',
                          tipoImpacto: 'warn',
                          textoConfirmar: 'Cerrar en todos',
                          peligroso: true,
                        },
                        async () => {
                          try {
                            await cerrarSesionEnTodosLosDispositivos();
                            navigate('/login', { replace: true });
                          } catch (err) {
                            mostrarToast(
                              traducirErrorAmigable(
                                err,
                                'No se pudo cerrar la sesión en los demás dispositivos. Verificá tu conexión e intentá de nuevo.',
                              ),
                              'error',
                            );
                          }
                        },
                      )
                    }
                    className="s-btn-danger-ghost s-touch px-4 py-2 rounded-[11px] text-sm inline-flex items-center justify-center gap-2 cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Cerrar sesión en todos los dispositivos</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Drawer con PdfViewerModal embedded (cero portales apilados) */}
      <Drawer
        abierto={Boolean(pdfPreviewUrl)}
        onCerrar={cerrarVistaPreviaPdf}
        titulo={`Vista Previa: ${apellidoVisible}, ${nombreVisible}`}
        subtitulo={
          plantillaSeleccionada?.titulo ||
          plantillaSeleccionada?.nombre ||
          `Planilla Oficial ${cicloActual}`
        }
        mode="sheet"
        allowFullscreen={true}
        maxWidthClass="sm:max-w-4xl"
      >
        {pdfPreviewUrl && (
          <Suspense
            fallback={
              <div className="py-12 flex items-center justify-center gap-2.5 text-ink-muted">
                <Loader2 className="w-5 h-5 animate-spin text-brand" />
                <span className="text-sm font-bold">Preparando visor PDF…</span>
              </div>
            }
          >
            <PdfViewerModal
              url={pdfPreviewUrl}
              titulo={`Vista Previa: ${apellidoVisible}, ${nombreVisible}`}
              subtitulo={
                plantillaSeleccionada?.titulo ||
                plantillaSeleccionada?.nombre ||
                `Planilla Oficial ${cicloActual}`
              }
              embedded={true}
              onCerrar={cerrarVistaPreviaPdf}
              onDescargar={() => void handleDescargarCopiaPdf(datosPreviewVivoRef.current)}
            />
          </Suspense>
        )}
      </Drawer>
      <ModalInformarTransferencia
        abierto={modalComprobanteAbierto}
        datosIniciales={datosReenvioComprobante}
        onCerrar={() => {
          setModalComprobanteAbierto(false);
          setDatosReenvioComprobante(null);
        }}
        onEnviado={() => {
          void recargarMisComprobantes();
          void datosParaPagarQuery.refetch();
          void miFamiliaQuery.refetch();
        }}
      />
      {perfil && (
        <ModalFotoMiembro
          abierto={modalFotoAbierto}
          onCerrar={() => setModalFotoAbierto(false)}
          miembro={perfil}
          esPropio
          onCambio={(fotoArchivoId) => {
            setPerfil((prev: any) => (prev ? { ...prev, fotoArchivoId } : prev));
            // El cartel de Inicio que invita a sumar la foto lee esta consulta.
            void queryClient.invalidateQueries({ queryKey: ['mi-perfil-foto'] });
            void useAuthStore.getState().refrescarSesionDesdeServidor();
          }}
        />
      )}
    </div>
  );
};
