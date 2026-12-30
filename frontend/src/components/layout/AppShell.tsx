import { ErrorBoundary } from '../ErrorBoundary';
import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Home,
  User,
  Users,
  FileText,
  Repeat,
  Ticket,
  Wallet,
  Shield,
  QrCode,
  Search,
  LogOut,
  Menu,
  WifiOff,
  Palette,
  Bell,
  BookOpen,
  Calendar,
  Tent,
  ClipboardCheck,
  Compass,
  Award,
  Package,
  History,
  HelpCircle,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  ChevronDown,
  UserPlus,
  Check,
  X,
} from 'lucide-react';
import { api } from '../../api/client';
import { useAuthStore } from '../../store/authStore';
import { useOfflineStore } from '../../store/offlineStore';
import { useThemeStore } from '../../store/themeStore';
import { useToastStore } from '../../store/toastStore';
import {
  useCapabilities,
  useActiveUnitStore,
  obtenerUnidadesVisibles,
} from '../../core/capabilities';
import { obtenerCiclosDisponibles, useCicloActivo } from '../../store/cicloStore';
import { AvatarMiembro } from '../ui/AvatarMiembro';
import { BrandLogo } from '../ui/BrandLogo';
import { Drawer } from '../ui/Drawer';
import { SkeletonPagina } from '../ui/Skeleton';
import { ThemeToggle } from '../ThemeToggle';
import { BotonInstalarPwa } from '../BotonInstalarPwa';
import { CampanaAvisos } from '../CampanaAvisos';
import { InvitacionAlertasPush } from '../avisos/InvitacionAlertasPush';
import { ModalAgregarCuenta } from '../ModalAgregarCuenta';
import { CommandPaletteModal } from './CommandPaletteModal';
import { QrScannerUniversalModal } from '../qr/QrScannerUniversalModal';
import { useQrModalStore } from '../../core/qrModalStore';
import { useAvisosNoLeidosCount } from '../../hooks/useAvisos';
import { useCampamentosPendientesCount } from '../../hooks/useCampamentos';
import {
  useComprobantesPendientes,
  useProgresionPendientes,
  useSolicitudesPasePendientesCount,
} from '../../hooks/usePendientesGestion';
import { confirmarSalidaSiHayCambios } from '../../store/cambiosSinGuardarStore';
import { useConfirmar } from '../../hooks/useConfirmar';
import { traducirErrorAmigable } from '../../lib/formatters';
import { leerEstadoRetornoLista } from '../../lib/navegacionLista';

export const InsideAppShellContext = React.createContext(false);
export const useInsideAppShell = () => React.useContext(InsideAppShellContext);

export interface AppShellBreadcrumb {
  parentLabel: string;
  parentTo: string;
  currentLabel?: string;
}

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  breadcrumb?: AppShellBreadcrumb;
  /**
   * Espacio de trabajo: ocupa todo el ancho disponible, sin tope de ancho y con menos margen.
   * `'movil'` solo achica los márgenes en celular y deja el ancho y margen habituales desde `md`.
   */
  anchoCompleto?: boolean | 'movil';
}

type NavGroup = 'Personal' | 'Grupo y actividades' | 'Operación scout' | 'Administración';

interface NavItem {
  id: string;
  to: string;
  label: string;
  icon: React.ReactNode;
  group: NavGroup;
  show: boolean;
  badge?: number;
}

const SIDEBAR_COMPACTA_KEY = 'scout_sidebar_compacta';

export const AppShell: React.FC<AppShellProps> = ({
  children,
  title,
  breadcrumb,
  anchoCompleto = false,
}) => {
  const {
    usuario,
    logout,
    cerrarSesionEnTodosLosDispositivos,
    cuentasGuardadas,
    cargarCuentasGuardadas,
    cambiarCuenta,
    quitarCuenta,
    salirDeEstaCuenta,
  } = useAuthStore();
  const isOnline = useOfflineStore((s) => s.isOnline);
  const openCustomizer = useThemeStore((s) => s.openCustomizer);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();
  const caps = useCapabilities();
  const { activeUnitId, setActiveUnitId } = useActiveUnitStore();
  const { data: avisosNoLeidos = 0 } = useAvisosNoLeidosCount();
  const campamentosPendientes = useCampamentosPendientesCount();
  const { count: comprobantesPendientes } = useComprobantesPendientes();
  const { totalPendientes: progresionPendientes } = useProgresionPendientes();
  const solicitudesPasePendientes = useSolicitudesPasePendientesCount();

  const location = useLocation();
  const navigate = useNavigate();

  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [cuentasOpen, setCuentasOpen] = useState(false);
  const [modalAgregarCuentaOpen, setModalAgregarCuentaOpen] = useState(false);
  const [cambiandoCuentaId, setCambiandoCuentaId] = useState<number | null>(null);
  const [saliendoCuenta, setSaliendoCuenta] = useState(false);
  const [sidebarCompacta, setSidebarCompacta] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COMPACTA_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebarCompacta = () => {
    setSidebarCompacta((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COMPACTA_KEY, next ? '1' : '0');
      } catch {
        // localStorage bloqueado (navegación privada)
      }
      return next;
    });
  };

  const { cicloAnio, cicloActual, esHistorico, setCicloAnio, resetCicloAnio } = useCicloActivo();
  const ciclosDisponibles = useMemo(() => obtenerCiclosDisponibles(cicloActual), [cicloActual]);
  const mostrarSelectorCiclo = !caps.esPropio;

  // Perfiles solo propios (protagonistas/familias) operan siempre en el ciclo actual.
  useEffect(() => {
    if (caps.esPropio && esHistorico) {
      resetCicloAnio();
    }
  }, [caps.esPropio, esHistorico, resetCicloAnio]);

  const handleCambiarCiclo = async (nuevoAnio: number) => {
    if (nuevoAnio === cicloAnio) return;
    if (!(await confirmarSalidaSiHayCambios())) return;
    setCicloAnio(nuevoAnio);
  };

  // Unidades disponibles según alcance (si es GLOBAL con organizacion.ver trae todas; sino usa unidades asignadas)
  const { data: unidadesOrg } = useQuery({
    queryKey: ['unidades-org', usuario?.id],
    enabled: Boolean(usuario) && caps.esGlobal && caps.hasAnyPermiso('organizacion.ver', 'organizacion.editar'),
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const res = await api.get('/organizacion/unidades');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const visibleUnits = useMemo(
    () => obtenerUnidadesVisibles(caps, unidadesOrg),
    [caps, unidadesOrg],
  );

  // Agrupa el selector por rama (ramas y secciones se llaman parecido y una lista plana confunde)
  const gruposUnidades = useMemo(() => {
    if (!visibleUnits.some((u) => u.grupo)) return null;
    const mapa = new Map<string, typeof visibleUnits>();
    for (const u of visibleUnits) {
      // En el ciclo actual, una sección sin miembros no muestra nada: se oculta salvo que sea la elegida.
      if (u.miembrosActivos === 0 && !esHistorico && u.id !== activeUnitId) continue;
      const g = u.grupo || 'Otras unidades';
      if (!mapa.has(g)) mapa.set(g, []);
      mapa.get(g)!.push(u);
    }
    return Array.from(mapa.entries());
  }, [visibleUnits, esHistorico, activeUnitId]);

  // Asegurar que activeUnitId sea válido cuando cambia el alcance o las unidades
  useEffect(() => {
    if (visibleUnits.length <= 1 && activeUnitId !== 'ALL') {
      setActiveUnitId('ALL');
    } else if (activeUnitId !== 'ALL' && visibleUnits.length > 0 && !visibleUnits.some((u) => u.id === activeUnitId)) {
      setActiveUnitId('ALL');
    }
  }, [activeUnitId, visibleUnits, setActiveUnitId]);

  // Atajo global Ctrl/Cmd + K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Cerrar sheet "Más" cuando cambia la ruta
  useEffect(() => {
    setMobileMoreOpen(false);
  }, [location.pathname, location.search]);

  // Cargar lista de cuentas guardadas en este navegador (cookies HttpOnly)
  useEffect(() => {
    if (!usuario?.id || !isOnline) return;
    void cargarCuentasGuardadas();
  }, [usuario?.id, isOnline, cargarCuentasGuardadas]);

  if (!usuario) return null;
  const esProtagonista = usuario.tipoMiembro !== 'EDUCADOR';
  const esEducadorConAsistencia = caps.canTomarAsistencia || caps.canVerAsistenciaUnidad;
  const puedeAccederOrganizacion =
    caps.canViewOrganizacion ||
    caps.canViewRoles ||
    caps.canEditCorreo ||
    caps.canViewAuditoria ||
    caps.canManagePlantillas ||
    caps.canGestionarPlanes;
  // Para familias/protagonistas (alcance PROPIO) evitamos la etiqueta técnica "Operación scout"
  // y la duplicación del módulo /eventos (tienen Mis pedidos y vales en Mi espacio y en Inicio).
  const grupoActividades: NavGroup = caps.esPropio ? 'Grupo y actividades' : 'Personal';

  const allNavItems: NavItem[] = [
    {
      id: 'inicio',
      to: '/inicio',
      label: 'Inicio',
      icon: <Home className="w-[18px] h-[18px] shrink-0" />,
      group: 'Personal',
      show: true,
    },
    {
      id: 'mi-progresion',
      to: '/mi-espacio?tab=progresion',
      label: 'Mi progresión',
      icon: <Award className="w-[18px] h-[18px] shrink-0" />,
      group: 'Personal',
      show: esProtagonista,
    },
    {
      id: 'mi-espacio',
      to: '/mi-espacio',
      label: 'Mi espacio',
      icon: <User className="w-[18px] h-[18px] shrink-0" />,
      group: 'Personal',
      show: true,
    },
    {
      id: 'avisos',
      to: '/avisos',
      label: 'Avisos',
      icon: <Bell className="w-[18px] h-[18px] shrink-0" />,
      group: 'Personal',
      show: caps.canViewAvisos,
      badge: avisosNoLeidos > 0 ? avisosNoLeidos : undefined,
    },
    {
      id: 'ayuda',
      to: '/ayuda',
      label: 'Ayuda',
      icon: <HelpCircle className="w-[18px] h-[18px] shrink-0" />,
      group: 'Personal',
      show: true,
    },
    {
      id: 'calendario',
      to: '/calendario',
      label: 'Calendario',
      icon: <Calendar className="w-[18px] h-[18px] shrink-0" />,
      group: grupoActividades,
      show: caps.canViewCalendario,
    },
    {
      id: 'campamentos-personal',
      to: '/campamentos',
      label: 'Campamentos',
      icon: <Tent className="w-[18px] h-[18px] shrink-0" />,
      group: 'Grupo y actividades',
      show: caps.esPropio && caps.canViewCampamentos,
      badge: campamentosPendientes > 0 ? campamentosPendientes : undefined,
    },
    {
      id: 'biblioteca',
      to: '/biblioteca',
      label: 'Biblioteca',
      icon: <BookOpen className="w-[18px] h-[18px] shrink-0" />,
      group: grupoActividades,
      show: caps.canViewBiblioteca,
    },
    {
      id: 'asistencia',
      to: '/asistencia',
      label: 'Asistencia',
      icon: <ClipboardCheck className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: esEducadorConAsistencia,
    },
    {
      id: 'programa',
      to: '/programa',
      label: 'Programa',
      icon: <Compass className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewPrograma,
    },
    {
      id: 'miembros',
      to: '/miembros',
      label: 'Miembros',
      icon: <Users className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewMiembros,
    },
    {
      id: 'progresion',
      to: '/progresion',
      label: 'Progresión',
      icon: <Award className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewProgresionUnidad || caps.canEditProgresion,
      badge: progresionPendientes > 0 ? progresionPendientes : undefined,
    },
    {
      id: 'campamentos',
      to: '/campamentos',
      label: 'Campamentos',
      icon: <Tent className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: !caps.esPropio && caps.canViewCampamentos,
      badge: campamentosPendientes > 0 ? campamentosPendientes : undefined,
    },
    {
      id: 'inventario',
      to: '/inventario',
      label: 'Inventario',
      icon: <Package className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewInventario,
    },
    {
      id: 'legajos',
      to: '/legajos',
      label: 'Legajos',
      icon: <FileText className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewLegajosModule,
    },
    {
      id: 'pases',
      to: '/pases',
      label: 'Pases',
      icon: <Repeat className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewPases,
      badge: solicitudesPasePendientes > 0 ? solicitudesPasePendientes : undefined,
    },
    {
      id: 'eventos',
      to: '/eventos',
      label: 'Eventos',
      icon: <Ticket className="w-[18px] h-[18px] shrink-0" />,
      group: 'Operación scout',
      show: caps.canViewEventos && (!caps.esPropio || caps.canSellEventos),
    },
    {
      id: 'tesoreria',
      to: '/tesoreria',
      label: 'Tesorería',
      icon: <Wallet className="w-[18px] h-[18px] shrink-0" />,
      group: 'Administración',
      show: caps.canSeeTesoreriaGestion,
      badge: comprobantesPendientes > 0 ? comprobantesPendientes : undefined,
    },
    {
      id: 'organizacion',
      to: '/organizacion',
      label: 'Organización',
      icon: <Shield className="w-[18px] h-[18px] shrink-0" />,
      group: 'Administración',
      // Misma condición que /organizacion (Ramas, Roles, Correo/Recordatorios o Historial)
      show: puedeAccederOrganizacion,
    },
  ];
  const navItems = allNavItems.filter((item) => item.show);

  const isRouteActive = (to: string) => {
    if (to.includes('?')) {
      const [path, query] = to.split('?');
      if (location.pathname !== path) return false;
      const expected = new URLSearchParams(query);
      const current = new URLSearchParams(location.search);
      return Array.from(expected.entries()).every(([k, v]) => current.get(k) === v);
    }
    if (
      to === '/mi-espacio' &&
      location.pathname === '/mi-espacio' &&
      new URLSearchParams(location.search).get('tab') === 'progresion'
    ) {
      return false;
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const isSameScreen = (to: string) => {
    if (to.includes('?')) return isRouteActive(to);
    if (
      to === '/mi-espacio' &&
      new URLSearchParams(location.search).get('tab') === 'progresion'
    ) {
      return false;
    }
    return location.pathname === to || location.pathname === `${to}/`;
  };

  const scrollToTop = () => {
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  };

  const handleMobileNavLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (isSameScreen(to)) {
      e.preventDefault();
      scrollToTop();
    }
  };

  const activeNav = navItems.find((it) => isRouteActive(it.to));
  const currentTitle =
    activeNav?.id === 'mi-progresion' ? activeNav.label : title || activeNav?.label || 'Juan XXIII';
  const mostrarSelectorUnidad = !caps.esPropio && visibleUnits.length > 1;

  const handleOpenQr = () => {
    useQrModalStore.getState().abrirQr();
  };

  const handleLogout = async () => {
    if (!(await confirmarSalidaSiHayCambios())) return;
    await logout();
    navigate('/login', { replace: true });
  };

  const handleLogoutTodosLosDispositivos = async () => {
    if (!isOnline) {
      mostrarToast(
        'Necesitás conexión a internet para cerrar la sesión en todos los dispositivos.',
        'advertencia',
      );
      return;
    }
    if (!(await confirmarSalidaSiHayCambios())) return;
    setMobileMoreOpen(false);
    const mensaje = tieneMultiCuentas
      ? `Se cerrará la sesión de ${usuario.nombre} ${usuario.apellido} en todos los celulares y navegadores donde esté abierta, y saldrás de este navegador.`
      : 'Se cerrará tu sesión en este navegador y en todos los demás celulares o computadoras donde hayas ingresado.';
    pedirConfirmacion(
      {
        titulo: 'Cerrar sesión en todos los dispositivos',
        mensaje,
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
    );
  };

  const handleSalirDeEstaCuenta = async () => {
    if (saliendoCuenta) return;
    if (!(await confirmarSalidaSiHayCambios())) return;
    setSaliendoCuenta(true);
    try {
      const { cambioASiguiente } = await salirDeEstaCuenta();
      setCuentasOpen(false);
      setMobileMoreOpen(false);
      if (cambioASiguiente) {
        const u = useAuthStore.getState().usuario;
        mostrarToast(u ? `Cambiaste a ${u.nombre} ${u.apellido}.` : 'Cambiaste de cuenta.');
        navigate('/inicio', { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
    } finally {
      setSaliendoCuenta(false);
    }
  };

  const handleCambiarCuenta = async (idObjetivo: number) => {
    if (idObjetivo === usuario.id || cambiandoCuentaId !== null) return;
    if (!(await confirmarSalidaSiHayCambios())) return;
    setCambiandoCuentaId(idObjetivo);
    try {
      await cambiarCuenta(idObjetivo);
      const u = useAuthStore.getState().usuario;
      mostrarToast(u ? `Cambiaste a ${u.nombre} ${u.apellido}.` : 'Cuenta cambiada.');
      setCuentasOpen(false);
      setMobileMoreOpen(false);
      navigate('/inicio', { replace: true });
    } catch (err) {
      mostrarToast(
        traducirErrorAmigable(err, 'No se pudo cambiar de cuenta. Volvé a iniciar sesión.'),
        'error',
      );
      void cargarCuentasGuardadas();
    } finally {
      setCambiandoCuentaId(null);
    }
  };

  const handleQuitarCuenta = async (idObjetivo: number) => {
    if (idObjetivo === usuario.id && !(await confirmarSalidaSiHayCambios())) return;
    try {
      const res = await quitarCuenta(idObjetivo);
      if (res.sinCuentas) {
        setCuentasOpen(false);
        setMobileMoreOpen(false);
        navigate('/login', { replace: true });
      } else if (res.cambioASiguiente) {
        const u = useAuthStore.getState().usuario;
        mostrarToast(u ? `Cambiaste a ${u.nombre} ${u.apellido}.` : 'Cambiaste de cuenta.');
        setCuentasOpen(false);
        setMobileMoreOpen(false);
        navigate('/inicio', { replace: true });
      } else {
        mostrarToast('Cuenta quitada de este navegador.');
      }
    } catch {
      mostrarToast('No se pudo quitar la cuenta.', 'error');
    }
  };

  const tieneMultiCuentas = cuentasGuardadas.length > 1;
  const limiteCuentasAlcanzado = cuentasGuardadas.length >= 5;

  // La confirmación al salir con cambios sin guardar la hace el router (useBlocker en App.tsx)
  // para links, navigate() y el botón Atrás. Solo "Cerrar sesión" pregunta acá, porque limpia
  // la sesión antes de navegar.

  // Barra inferior móvil priorizada por uso semanal de cada perfil (5 slots sin huecos; FAB central solo QR).
  type SlotLink = { kind: 'link'; to: string; label: string; icon: React.ReactNode; badge?: number };
  const showQrFab = caps.canUseQrScanner && !esHistorico;
  const esPerfilSoloPropio = !caps.canViewMiembros && !esEducadorConAsistencia;
  const mobileLinkCandidates: Array<SlotLink & { show: boolean }> = [
    // Educador en sábado: Miembros + Asistencia (Jefatura con tesorería: Tesorería en lugar de Asistencia)
    {
      kind: 'link',
      to: '/miembros',
      label: 'Miembros',
      icon: <Users className="w-5 h-5" />,
      show: caps.canViewMiembros,
    },
    {
      kind: 'link',
      to: '/asistencia',
      label: 'Asistencia',
      icon: <ClipboardCheck className="w-5 h-5" />,
      show: esEducadorConAsistencia && !(caps.esGlobal && caps.canSeeTesoreriaGestion),
    },
    // Tesorero sin asistencia: Tesorería a mano
    {
      kind: 'link',
      to: '/tesoreria',
      label: 'Tesorería',
      icon: <Wallet className="w-5 h-5" />,
      badge: comprobantesPendientes > 0 ? comprobantesPendientes : undefined,
      show: caps.canSeeTesoreriaGestion,
    },
    // Protagonista / Familia: Mi progresión + Mi espacio + Calendario
    {
      kind: 'link',
      to: '/mi-espacio?tab=progresion',
      label: 'Progresión',
      icon: <Award className="w-5 h-5" />,
      show: esProtagonista && esPerfilSoloPropio,
    },
    {
      kind: 'link',
      to: '/mi-espacio',
      label: 'Mi espacio',
      icon: <User className="w-5 h-5" />,
      show: esPerfilSoloPropio,
    },
    {
      kind: 'link',
      to: '/calendario',
      label: 'Calendario',
      icon: <Calendar className="w-5 h-5" />,
      show: esPerfilSoloPropio && caps.canViewCalendario,
    },
    {
      kind: 'link',
      to: '/campamentos',
      label: 'Campamentos',
      icon: <Tent className="w-5 h-5" />,
      badge: campamentosPendientes > 0 ? campamentosPendientes : undefined,
      show: caps.canViewCampamentos,
    },
    {
      kind: 'link',
      to: '/progresion',
      label: 'Progresión',
      icon: <Award className="w-5 h-5" />,
      badge: progresionPendientes > 0 ? progresionPendientes : undefined,
      show: caps.canViewProgresionUnidad || caps.canEditProgresion,
    },
    {
      kind: 'link',
      to: '/eventos',
      label: 'Eventos',
      icon: <Ticket className="w-5 h-5" />,
      show: caps.canSellEventos,
    },
    {
      kind: 'link',
      to: '/legajos',
      label: 'Legajos',
      icon: <FileText className="w-5 h-5" />,
      show: caps.canViewLegajosModule,
    },
    {
      kind: 'link',
      to: '/avisos',
      label: 'Avisos',
      icon: <Bell className="w-5 h-5" />,
      badge: avisosNoLeidos > 0 ? avisosNoLeidos : undefined,
      show: caps.canViewAvisos,
    },
    {
      kind: 'link',
      to: '/mi-espacio',
      label: 'Mi espacio',
      icon: <User className="w-5 h-5" />,
      show: !esPerfilSoloPropio,
    },
  ];
  const extraMobileLinks: SlotLink[] = mobileLinkCandidates
    .filter((c) => c.show)
    .slice(0, showQrFab ? 2 : 3)
    .map(({ kind, to, label, icon, badge }) => ({ kind, to, label, icon, badge }));

  const mobileBottomRutas = new Set(['/inicio', ...extraMobileLinks.map((s) => s.to)]);
  // Pendientes de módulos dentro de "Más" (excluimos avisos porque ya tienen su badge en la campana superior)
  const morePendingCount = navItems.reduce(
    (acc, it) =>
      it.id !== 'avisos' && !mobileBottomRutas.has(it.to) && it.badge ? acc + it.badge : acc,
    0,
  );

  const inicioSlot: SlotLink = {
    kind: 'link',
    to: '/inicio',
    label: 'Inicio',
    icon: <Home className="w-5 h-5" />,
  };
  const mobileBottomSlots: Array<SlotLink | { kind: 'fab' } | { kind: 'more' }> = showQrFab
    ? [inicioSlot, extraMobileLinks[0], { kind: 'fab' }, extraMobileLinks[1], { kind: 'more' }].filter(
        (s): s is SlotLink | { kind: 'fab' } | { kind: 'more' } => Boolean(s),
      )
    : [inicioSlot, ...extraMobileLinks, { kind: 'more' }];
  const mobileNavGridCols =
    mobileBottomSlots.length <= 2
      ? 'grid-cols-2'
      : mobileBottomSlots.length === 3
        ? 'grid-cols-3'
        : mobileBottomSlots.length === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  const navGroupsVisibles = (
    ['Personal', 'Grupo y actividades', 'Operación scout', 'Administración'] as NavGroup[]
  )
    .map((group) => ({ group, items: navItems.filter((n) => n.group === group) }))
    .filter((g) => g.items.length > 0);

  return (
    <InsideAppShellContext.Provider value={true}>
      <div className="min-h-screen flex bg-paper text-ink">
      {/* Sidebar Desktop (expandible / modo mini-rail comprimido) */}
      <aside
        className={`hidden md:flex shrink-0 border-r border-rule bg-paper-2 flex-col justify-between sticky top-0 h-screen transition-[width] duration-200 ease-out ${
          sidebarCompacta ? 'w-[92px] px-1.5 py-3' : 'w-64 lg:w-[272px] p-3.5'
        }`}
      >
        <div
          className={`${
            sidebarCompacta ? 'space-y-3' : 'space-y-5'
          } overflow-y-auto s-scroll-fino pr-0.5`}
        >
          <div
            className={
              sidebarCompacta
                ? 'flex flex-col items-center gap-2'
                : 'flex items-center justify-between gap-2'
            }
          >
            <Link
              to="/inicio"
              title={sidebarCompacta ? `Juan XXIII N° 196 · Gestión Scout ${cicloAnio}` : undefined}
              className={`flex items-center rounded-xl hover:bg-surface/60 transition-colors min-w-0 ${
                sidebarCompacta ? 'justify-center p-1.5' : 'gap-3 px-2 py-1.5 flex-1'
              }`}
            >
              <BrandLogo variant="icon" size="sm" className="m-0 shrink-0" />
              {!sidebarCompacta && (
                <div className="min-w-0">
                  <div className="text-sm font-extrabold leading-tight tracking-tight truncate">
                    Juan XXIII N° 196
                  </div>
                  <div className="text-xs text-ink-muted truncate">Gestión Scout {cicloAnio}</div>
                </div>
              )}
            </Link>

            <button
              type="button"
              onClick={toggleSidebarCompacta}
              aria-expanded={!sidebarCompacta}
              aria-label={sidebarCompacta ? 'Expandir barra lateral' : 'Comprimir barra lateral'}
              title={sidebarCompacta ? 'Expandir barra lateral' : 'Comprimir barra lateral'}
              className={`s-btn-sec rounded-xl flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer shrink-0 ${
                sidebarCompacta ? 'w-full min-h-[34px]' : 'w-9 h-9'
              }`}
            >
              {sidebarCompacta ? (
                <PanelLeftOpen className="w-4 h-4 shrink-0" />
              ) : (
                <PanelLeftClose className="w-4 h-4 shrink-0" />
              )}
            </button>
          </div>

          {navGroupsVisibles.map(({ group, items }, groupIdx) => (
            <div
              key={group}
              className={
                sidebarCompacta && groupIdx > 0
                  ? 'space-y-1 pt-2 border-t border-rule'
                  : 'space-y-1'
              }
            >
              {!sidebarCompacta && (
                <div className="px-3 pb-0.5 text-xs uppercase font-bold tracking-wider text-ink-muted">
                  {group}
                </div>
              )}
              {items.map((it) => {
                const active = isRouteActive(it.to);
                return (
                  <Link
                    key={it.id}
                    to={it.to}
                    aria-current={active ? 'page' : undefined}
                    title={sidebarCompacta ? it.label : undefined}
                    className={
                      sidebarCompacta
                        ? `relative w-full py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors ${
                            active
                              ? 's-btn-brand is-active'
                              : 'text-ink-2 hover:text-ink hover:bg-brand-soft/45'
                          }`
                        : `s-nav-item w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-semibold flex items-center gap-3 ${
                            active
                              ? 's-btn-brand is-active'
                              : 'text-ink-2 hover:text-ink hover:bg-brand-soft/45'
                          }`
                    }
                  >
                    {it.icon}
                    <span
                      className={
                        sidebarCompacta
                          ? 'text-[10.5px] font-bold leading-tight text-center truncate max-w-full'
                          : 'truncate flex-1'
                      }
                    >
                      {it.label}
                    </span>
                    {it.badge !== undefined && it.badge > 0 && (
                      <span
                        className={
                          sidebarCompacta
                            ? `absolute top-1 right-1 px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold s-tabular leading-none ${
                                active ? 'bg-black/20 text-inherit' : 'bg-rose-600 text-white'
                              }`
                            : `px-1.5 py-0.5 rounded-full text-[11px] font-extrabold s-tabular leading-none ${
                                active ? 'bg-black/15 text-inherit' : 'bg-rose-600 text-white'
                              }`
                        }
                      >
                        {it.badge > 99 ? '99+' : it.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>

        <div
          className={`border-t border-rule shrink-0 ${
            sidebarCompacta ? 'space-y-1.5 pt-2.5' : 'space-y-2 pt-3'
          }`}
        >
          {sidebarCompacta ? (
            <button
              type="button"
              onClick={() => {
                toggleSidebarCompacta();
                setCuentasOpen(true);
              }}
              title={`${usuario.nombre} ${usuario.apellido} · ${caps.rolPrincipalLabel}`}
              className="relative w-full py-2 px-1 rounded-xl text-ink-2 hover:text-ink hover:bg-surface border border-transparent hover:border-rule flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <AvatarMiembro
                miembro={usuario}
                ampliable={false}
                className="w-7 h-7 rounded-lg text-[11px] font-extrabold"
                colorClases="bg-brand/15 text-brand-ink"
              />
              {tieneMultiCuentas && (
                <span className="absolute top-1 right-1 px-1 rounded-full bg-brand text-[9px] font-extrabold text-brand-ink leading-tight">
                  {cuentasGuardadas.length}
                </span>
              )}
              <span className="text-[10.5px] font-bold leading-tight truncate max-w-full">
                Cuenta
              </span>
            </button>
          ) : (
            <div className="space-y-2">
              <div className="s-card rounded-xl p-2.5 text-xs space-y-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarMiembro
                    miembro={usuario}
                    ampliable={false}
                    className="w-9 h-9 rounded-lg text-xs font-extrabold"
                    colorClases="bg-brand/15 text-brand-ink"
                  />
                  <Link
                    to="/mi-espacio?tab=perfil"
                    className="min-w-0 flex-1 hover:opacity-85 transition-opacity"
                  >
                    <div className="text-[13px] font-bold text-ink truncate">
                      {usuario.nombre} {usuario.apellido}
                    </div>
                    <div className="text-ink-muted truncate">{caps.rolPrincipalLabel}</div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setCuentasOpen((v) => !v)}
                    aria-expanded={cuentasOpen}
                    aria-label="Cambiar o agregar cuenta"
                    title="Cambiar o agregar cuenta"
                    className="w-8 h-8 rounded-lg hover:bg-paper-2 text-ink-muted hover:text-ink flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${cuentasOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>

                {cuentasOpen && (
                  <div className="pt-2 border-t border-rule space-y-1.5">
                    <div className="px-1 text-[10.5px] font-extrabold uppercase tracking-wider text-ink-muted flex items-center justify-between">
                      <span>Cuentas en este navegador</span>
                      <span>{Math.max(1, cuentasGuardadas.length)}/5</span>
                    </div>
                    {cuentasGuardadas.map((c) => {
                      const esActiva = c.id === usuario.id;
                      return (
                        <div
                          key={c.id}
                          className={`rounded-lg px-2 py-1.5 flex items-center gap-2 transition-colors ${
                            esActiva ? 'bg-brand/10 border border-brand/25' : 'hover:bg-paper-2'
                          }`}
                        >
                          <button
                            type="button"
                            disabled={esActiva || cambiandoCuentaId !== null}
                            onClick={() => void handleCambiarCuenta(c.id)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                          >
                            <AvatarMiembro
                              miembro={c}
                              ampliable={false}
                              className="w-7 h-7 rounded-md text-[10.5px] font-bold"
                              colorClases="bg-paper-3 text-ink-muted"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-ink truncate">
                                {c.nombre} {c.apellido}
                              </div>
                              <div className="text-[10.5px] text-ink-muted truncate">
                                {c.unidadPrincipal ? `${c.rolPrincipal} · ${c.unidadPrincipal}` : c.rolPrincipal}
                              </div>
                            </div>
                            {esActiva && <Check className="w-3.5 h-3.5 text-brand shrink-0" />}
                          </button>
                          {tieneMultiCuentas && (
                            <button
                              type="button"
                              onClick={() => void handleQuitarCuenta(c.id)}
                              title="Quitar de este dispositivo"
                              aria-label={`Quitar cuenta ${c.nombre} ${c.apellido}`}
                              className="w-6 h-6 rounded-md text-ink-muted hover:text-rose-600 hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      disabled={limiteCuentasAlcanzado || !isOnline}
                      onClick={() => setModalAgregarCuentaOpen(true)}
                      className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg text-xs font-bold text-brand hover:bg-brand/10 flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {limiteCuentasAlcanzado
                          ? 'Límite de 5 cuentas alcanzado'
                          : 'Agregar otra cuenta'}
                      </span>
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-rule/60">
                  <Link
                    to="/mi-espacio?tab=perfil"
                    className="text-[11.5px] font-bold text-brand hover:underline"
                  >
                    Ver mi perfil →
                  </Link>
                  {tieneMultiCuentas && !cuentasOpen && (
                    <button
                      type="button"
                      onClick={() => setCuentasOpen(true)}
                      className="text-[11px] font-bold text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {cuentasGuardadas.length} cuentas
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {!sidebarCompacta && tieneMultiCuentas ? (
            <div className="space-y-1">
              <button
                type="button"
                disabled={saliendoCuenta}
                onClick={() => void handleSalirDeEstaCuenta()}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface border border-transparent hover:border-rule flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Salir de esta cuenta</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[32px] px-3 py-1 rounded-xl text-[11px] font-semibold text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
              >
                Cerrar todas las cuentas ({cuentasGuardadas.length})
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void handleLogoutTodosLosDispositivos()}
                className="w-full min-h-[30px] px-3 py-1 rounded-xl text-[11px] font-semibold text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cerrar en todos los dispositivos
              </button>
            </div>
          ) : !sidebarCompacta ? (
            <div className="space-y-1">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl text-sm font-semibold text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface border border-transparent hover:border-rule flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Cerrar sesión</span>
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void handleLogoutTodosLosDispositivos()}
                className="w-full min-h-[30px] px-3 py-1 rounded-xl text-[11px] font-semibold text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cerrar en todos los dispositivos
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleLogout}
              title="Cerrar sesión"
              className="w-full py-2 px-1 rounded-xl text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 hover:bg-surface border border-transparent hover:border-rule flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="text-[10.5px] font-bold leading-tight">Salir</span>
            </button>
          )}
        </div>
      </aside>

      {/* Columna Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar Desktop & Mobile */}
        <header className="@container/topbar s-glass-bar sticky top-0 z-30 border-b border-rule px-4 sm:px-6 py-3 min-h-[64px] flex items-center justify-between gap-2 sm:gap-3">
          {/* Izquierda: Mobile Branding / Desktop Ctrl+K & Selector Unidad */}
          <div className="flex-1 flex items-center gap-2 sm:gap-2.5 min-w-0">
            <Link
              to="/inicio"
              onClick={(e) => handleMobileNavLinkClick(e, '/inicio')}
              aria-label={mostrarSelectorUnidad ? `Ir a Inicio (${currentTitle})` : undefined}
              className={`md:hidden flex items-center gap-2 min-w-0 ${mostrarSelectorUnidad ? 'shrink-0' : ''}`}
            >
              <BrandLogo variant="icon" size="sm" className="m-0 shrink-0" />
              {!mostrarSelectorUnidad && (
                <span className="text-sm font-extrabold uppercase tracking-wide truncate">
                  {currentTitle}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCmdkOpen(true)}
              className="hidden @3xl/topbar:flex shrink-0 s-input min-h-[44px] px-3.5 py-2 rounded-xl text-sm items-center gap-2.5 w-[240px] @5xl/topbar:w-[280px] @7xl/topbar:w-[320px] text-ink-muted hover:border-brand cursor-pointer"
            >
              <Search className="w-4 h-4 shrink-0 text-brand" />
              <span className="flex-1 text-left truncate">
                {caps.canViewMiembros ? 'Buscar miembro, DNI o acción…' : 'Buscar acción o módulo…'}
              </span>
              <kbd className="hidden @7xl/topbar:inline px-2 py-0.5 rounded text-xs border border-rule bg-paper-2 font-mono">
                Ctrl K
              </kbd>
            </button>

            {mostrarSelectorUnidad && (
              <select
                aria-label="Unidad activa"
                value={String(activeUnitId)}
                onChange={(e) => {
                  const val = e.target.value;
                  setActiveUnitId(val === 'ALL' ? 'ALL' : Number(val));
                }}
                className="s-input min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold flex-1 w-full min-w-[96px] max-w-[240px] @3xl/topbar:flex-initial @3xl/topbar:w-[160px] @5xl/topbar:w-[220px] cursor-pointer"
              >
                <option value="ALL">
                  {caps.esGlobal ? 'Todo el grupo' : 'Todas mis unidades'}
                </option>
                {gruposUnidades
                  ? gruposUnidades.map(([grupo, unidades]) => (
                      <optgroup key={grupo} label={grupo}>
                        {unidades.map((u) => (
                          <option key={u.id} value={String(u.id)}>
                            {u.nombre}
                            {u.miembrosActivos === 0 ? ' (sin miembros)' : ''}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : visibleUnits.map((u) => (
                      <option key={u.id} value={String(u.id)}>
                        {u.nombre}
                      </option>
                    ))}
              </select>
            )}

            {mostrarSelectorCiclo && (
              <select
                aria-label="Ciclo operativo"
                value={String(cicloAnio)}
                onChange={(e) => {
                  void handleCambiarCiclo(Number(e.target.value));
                }}
                className={`hidden md:block min-h-[42px] px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold shrink-0 w-[132px] @6xl/topbar:w-auto cursor-pointer border transition-colors ${
                  esHistorico
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/50'
                    : 's-input'
                }`}
              >
                {ciclosDisponibles.map((y) => (
                  <option key={y} value={String(y)}>
                    Ciclo {y}
                    {y < cicloActual ? ' (histórico)' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Derecha: Offline Pill, Search Mobile, PWA, Tema, QR Universal */}
          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="s-badge-warn px-2.5 py-1 rounded-lg text-xs font-bold hidden sm:inline-flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Sin conexión</span>
              </span>
            )}

            <button
              type="button"
              onClick={() => setCmdkOpen(true)}
              aria-label="Buscador rápido"
              className="@3xl/topbar:hidden s-btn-sec min-w-[42px] min-h-[42px] p-2 rounded-xl flex items-center justify-center cursor-pointer"
            >
              <Search className="w-4 h-4" />
            </button>

            <div className="hidden @xl/topbar:block">
              <BotonInstalarPwa variante="navbar" claseEtiqueta="hidden @7xl/topbar:inline" />
            </div>

            <CampanaAvisos />

            <Link
              to="/ayuda"
              title="Centro de ayuda"
              aria-label="Centro de ayuda"
              className={`hidden sm:inline-flex min-w-[42px] min-h-[42px] p-2 rounded-xl items-center justify-center transition-colors ${
                location.pathname === '/ayuda'
                  ? 's-btn-brand is-active'
                  : 's-btn-sec'
              }`}
            >
              <HelpCircle className="w-[18px] h-[18px] shrink-0" />
            </Link>

            <ThemeToggle variant="dropdown" labelClassName="hidden @7xl/topbar:inline" />

            {caps.canUseQrScanner && !esHistorico && (
              <button
                type="button"
                onClick={handleOpenQr}
                title="Escáner QR"
                aria-label="Escáner QR"
                className="hidden md:inline-flex s-btn-brand min-w-[42px] px-2.5 @4xl/topbar:px-4 min-h-[42px] rounded-xl text-sm items-center justify-center gap-2 cursor-pointer"
              >
                <QrCode className="w-[18px] h-[18px] shrink-0" />
                <span className="hidden @4xl/topbar:inline">Escáner QR</span>
              </button>
            )}
          </div>
        </header>

        {esHistorico && (
          <div
            role="status"
            className="bg-amber-500/15 border-b border-amber-500/40 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-amber-900 dark:text-amber-200"
          >
            <div className="flex items-center gap-2 font-semibold min-w-0">
              <History className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                Estás viendo el <strong>ciclo {cicloAnio}</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => resetCicloAnio()}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Volver a {cicloActual}</span>
            </button>
          </div>
        )}

        {/* Contenido de Vista */}
        <main
          className={`@container/main flex-1 min-w-0 pb-26 md:pb-8 ${
            anchoCompleto === 'movil'
              ? 'px-2.5 pt-2.5 sm:px-4 sm:pt-4 md:p-6'
              : anchoCompleto
                ? 'px-2.5 pt-2.5 sm:px-4 sm:pt-4'
                : 'p-4 sm:p-6'
          }`}
        >
          <div
            key={`${usuario.id}:${location.pathname}`}
            className={`${
              anchoCompleto === true ? 'w-full' : sidebarCompacta ? 'max-w-[1440px]' : 'max-w-7xl'
            } mx-auto s-anim-view`}
          >
            {breadcrumb && (() => {
              const retorno = leerEstadoRetornoLista(location.state);
              const parentTo = retorno?.returnTo ?? breadcrumb.parentTo;
              const parentLabel = retorno?.returnLabel ?? breadcrumb.parentLabel;
              return (
                <nav
                  aria-label="Ruta de navegación"
                  className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-ink-muted"
                >
                  <Link
                    to={parentTo}
                    state={retorno ? { fromDetail: true } : undefined}
                    className="hover:text-brand transition-colors inline-flex items-center gap-1"
                  >
                    {parentLabel}
                  </Link>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
                  <span className="text-ink font-bold truncate">
                    {breadcrumb.currentLabel || currentTitle}
                  </span>
                </nav>
              );
            })()}
            <ErrorBoundary compacto key={`${usuario.id}:${location.pathname}`}>
            <Suspense fallback={<SkeletonPagina />}>
              {children}
            </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Bottom Bar Móvil */}
      <nav
        aria-label="Navegación principal móvil"
        className={`md:hidden s-glass-bar fixed bottom-0 inset-x-0 z-30 border-t border-rule px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] grid ${mobileNavGridCols} items-center`}
      >
        {mobileBottomSlots.map((slot, idx) => {
          if (slot.kind === 'fab') {
            return (
              <div key={`fab-${idx}`} className="flex justify-center -mt-6">
                <button
                  type="button"
                  onClick={handleOpenQr}
                  aria-label="Abrir escáner QR"
                  className="s-btn-brand s-fab-btn w-14 h-14 rounded-full flex items-center justify-center border-4 border-paper cursor-pointer"
                >
                  <QrCode className="w-6 h-6" />
                </button>
              </div>
            );
          }

          if (slot.kind === 'more') {
            return (
              <button
                key="more"
                type="button"
                onClick={() => setMobileMoreOpen(true)}
                aria-label={
                  morePendingCount > 0
                    ? `Más módulos y ajustes (${morePendingCount} pendientes)`
                    : 'Más módulos y ajustes'
                }
                className={`s-mob-tab min-w-0 flex flex-col items-center justify-center py-1 text-xs font-semibold cursor-pointer ${
                  mobileMoreOpen ? 'is-active text-brand' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span className="relative inline-flex">
                  <Menu className="w-5 h-5" />
                  {morePendingCount > 0 && (
                    <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-extrabold s-tabular flex items-center justify-center leading-none">
                      {morePendingCount > 99 ? '99+' : morePendingCount}
                    </span>
                  )}
                </span>
                <span className="mt-0.5 truncate max-w-full px-1">Más</span>
              </button>
            );
          }

          const active = isRouteActive(slot.to);
          return (
            <Link
              key={slot.to}
              to={slot.to}
              onClick={(e) => handleMobileNavLinkClick(e, slot.to)}
              aria-current={active ? 'page' : undefined}
              className={`s-mob-tab min-w-0 flex flex-col items-center justify-center py-1 text-xs font-semibold ${
                active ? 'is-active text-brand font-bold' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span className="relative inline-flex">
                {slot.icon}
                {slot.badge !== undefined && slot.badge > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9.5px] font-extrabold s-tabular flex items-center justify-center leading-none">
                    {slot.badge > 99 ? '99+' : slot.badge}
                  </span>
                )}
              </span>
              <span className="mt-0.5 truncate max-w-full px-1">{slot.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Sheet Móvil "Más" (agrupado por sección y con contadores de pendientes) */}
      <Drawer
        abierto={mobileMoreOpen}
        onCerrar={() => setMobileMoreOpen(false)}
        titulo="Módulos y cuenta"
        subtitulo={`${usuario.nombre} ${usuario.apellido} · ${caps.rolPrincipalLabel}`}
        mode="sheet"
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-4">
          {navGroupsVisibles.map(({ group, items }) => (
            <div key={group} className="space-y-2">
              <div className="px-1 text-[11px] uppercase font-extrabold tracking-wider text-ink-muted">
                {group}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {items.map((it) => {
                  const active = isRouteActive(it.to);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        setMobileMoreOpen(false);
                        if (isSameScreen(it.to)) {
                          requestAnimationFrame(() => requestAnimationFrame(scrollToTop));
                        } else {
                          navigate(it.to);
                        }
                      }}
                      className={`s-touch px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-2 min-w-0 cursor-pointer ${
                        active ? 's-btn-brand' : 's-btn-sec'
                      }`}
                    >
                      {it.icon}
                      <span className="truncate flex-1 text-left">{it.label}</span>
                      {it.badge !== undefined && it.badge > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-extrabold s-tabular leading-none shrink-0 ${
                            active ? 'bg-black/20 text-inherit' : 'bg-rose-600 text-white'
                          }`}
                        >
                          {it.badge > 99 ? '99+' : it.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Multi-cuenta móvil */}
        <div className="pt-3 border-t border-rule space-y-2">
          <div className="px-1 text-[11px] uppercase font-extrabold tracking-wider text-ink-muted flex items-center justify-between">
            <span>Cuentas en este navegador</span>
            <span>{Math.max(1, cuentasGuardadas.length)}/5</span>
          </div>
          <div className="space-y-1.5">
            {cuentasGuardadas.map((c) => {
              const esActiva = c.id === usuario.id;
              return (
                <div
                  key={c.id}
                  className={`rounded-xl px-3 py-2 border flex items-center gap-2.5 ${
                    esActiva ? 'border-brand/40 bg-brand/10' : 'border-rule bg-surface'
                  }`}
                >
                  <button
                    type="button"
                    disabled={esActiva || cambiandoCuentaId !== null}
                    onClick={() => void handleCambiarCuenta(c.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                  >
                    <AvatarMiembro
                      miembro={c}
                      ampliable={false}
                      className="w-8 h-8 rounded-lg text-xs font-bold"
                      colorClases="bg-paper-3 text-ink-muted"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-ink truncate">
                        {c.nombre} {c.apellido}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        {c.unidadPrincipal ? `${c.rolPrincipal} · ${c.unidadPrincipal}` : c.rolPrincipal}
                      </div>
                    </div>
                    {esActiva && <Check className="w-4 h-4 text-brand shrink-0" />}
                  </button>
                  {tieneMultiCuentas && (
                    <button
                      type="button"
                      onClick={() => void handleQuitarCuenta(c.id)}
                      aria-label={`Quitar cuenta ${c.nombre} ${c.apellido}`}
                      className="w-8 h-8 rounded-lg text-ink-muted hover:text-rose-600 hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
            <button
              type="button"
              disabled={limiteCuentasAlcanzado || !isOnline}
              onClick={() => {
                setMobileMoreOpen(false);
                setModalAgregarCuentaOpen(true);
              }}
              className="w-full s-btn-sec min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <UserPlus className="w-4 h-4 text-brand" />
              <span>
                {limiteCuentasAlcanzado ? 'Límite de 5 cuentas alcanzado' : 'Agregar otra cuenta'}
              </span>
            </button>
          </div>
        </div>

        {/* B7-09: "Instalar app" queda en la barra superior y en Mi perfil. */}
        <div className="pt-3 border-t border-rule space-y-2.5">
          {mostrarSelectorCiclo && (
            <div className="w-full bg-surface border border-rule px-4 py-2.5 rounded-xl flex items-center justify-between gap-3">
              <label
                htmlFor="mobile-ciclo-select"
                className="flex items-center gap-2.5 text-sm font-bold text-ink min-w-0"
              >
                <History
                  className={`w-[18px] h-[18px] shrink-0 ${
                    esHistorico ? 'text-amber-600 dark:text-amber-400' : 'text-brand'
                  }`}
                />
                <span className="truncate">Ciclo operativo</span>
              </label>
              <select
                id="mobile-ciclo-select"
                aria-label="Ciclo operativo"
                value={String(cicloAnio)}
                onChange={(e) => {
                  const nuevoAnio = Number(e.target.value);
                  if (nuevoAnio === cicloAnio) return;
                  setMobileMoreOpen(false);
                  void handleCambiarCiclo(nuevoAnio);
                }}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-sm font-bold shrink-0 cursor-pointer border transition-colors ${
                  esHistorico
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/50'
                    : 's-input'
                }`}
              >
                {ciclosDisponibles.map((y) => (
                  <option key={y} value={String(y)}>
                    Ciclo {y}
                    {y < cicloActual ? ' (histórico)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              openCustomizer();
            }}
            className="w-full s-btn-sec s-touch px-4 py-2.5 rounded-[11px] text-sm flex items-center justify-between cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Palette className="w-[18px] h-[18px] text-ink-muted" />
              <span>Apariencia (claro / oscuro)</span>
            </span>
            <span className="text-ink-muted text-xs">Ajustar →</span>
          </button>

          {tieneMultiCuentas ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={saliendoCuenta}
                onClick={() => void handleSalirDeEstaCuenta()}
                className="w-full s-btn-danger-ghost s-touch px-4 py-2.5 rounded-[11px] text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45"
              >
                <LogOut className="w-[18px] h-[18px]" />
                <span>Salir de esta cuenta</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full s-btn-ghost min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] px-4 py-2 rounded-[10px] text-xs text-rose-600 dark:text-rose-400 cursor-pointer"
              >
                Cerrar todas las cuentas ({cuentasGuardadas.length})
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void handleLogoutTodosLosDispositivos()}
                className="w-full s-btn-ghost min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] px-4 py-2 rounded-[10px] text-xs text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Cerrar sesión en todos los dispositivos
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full s-btn-danger-ghost s-touch px-4 py-2.5 rounded-[11px] text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-[18px] h-[18px]" />
                <span>Cerrar sesión</span>
              </button>
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void handleLogoutTodosLosDispositivos()}
                className="w-full s-btn-ghost min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] px-4 py-2 rounded-[10px] text-xs text-ink-muted hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Cerrar sesión en todos los dispositivos
              </button>
            </div>
          )}
        </div>
      </Drawer>

      {/* Modal Agregar Cuenta */}
      <ModalAgregarCuenta
        abierto={modalAgregarCuentaOpen}
        onCerrar={() => setModalAgregarCuentaOpen(false)}
        totalCuentasActuales={Math.max(1, cuentasGuardadas.length)}
      />

      {/* Escáner QR Universal (Legajos + Eventos) */}
      <QrScannerUniversalModal />

      {/* Invitación a activar las alertas push al entrar */}
      <InvitacionAlertasPush />

      {/* Buscador Global Ctrl+K */}
      <CommandPaletteModal
        abierto={cmdkOpen}
        onCerrar={() => setCmdkOpen(false)}
        onAbrirQr={caps.canUseQrScanner && !esHistorico ? handleOpenQr : undefined}
      />

      {dialogoConfirmacion}
      </div>
    </InsideAppShellContext.Provider>
  );
};
