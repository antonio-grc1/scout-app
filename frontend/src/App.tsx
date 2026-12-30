import React, { useEffect, lazy, Suspense } from 'react';
import {
  createBrowserRouter,
  RouterProvider,
  Routes,
  Route,
  Navigate,
  useBlocker,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setOnAuthError, setOnRequirePasswordChange } from './api/client';
import { useAuthStore } from './store/authStore';
import { useCapabilities, type Capabilities } from './core/capabilities';
import { obtenerRutaInicialUsuario } from './lib/permisos';
import { Login } from './pages/Login';
import { CambiarClave } from './pages/CambiarClave';
import { RestablecerClave } from './pages/RestablecerClave';
import { InicioPage } from './pages/inicio/InicioPage';
import { AppShell } from './components/layout/AppShell';
import { ToastGlobal } from './components/ui/ToastGlobal';
import { DialogoDescartarCambios } from './components/DialogoDescartarCambios';
import { pedirConfirmacionDescarte, useCambiosSinGuardarStore } from './store/cambiosSinGuardarStore';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import { BannerOffline } from './components/BannerOffline';
import { useEnviarAsistenciaPendiente } from './hooks/useEnviarAsistenciaPendiente';
import { useEnviarBorradoresLegajo } from './hooks/useEnviarBorradoresLegajo';
import { useEnviarColaOffline } from './hooks/useEnviarColaOffline';
import { ErrorBoundary, RutaErrorElement } from './components/ErrorBoundary';

const MiEspacioPage = lazy(() =>
  import('./pages/mi-espacio/MiEspacioPage').then((m) => ({ default: m.MiEspacioPage })),
);
const MiembrosPage = lazy(() =>
  import('./pages/miembros/MiembrosPage').then((m) => ({ default: m.MiembrosPage })),
);
const MiembroDetallePage = lazy(() =>
  import('./pages/miembros/MiembroDetallePage').then((m) => ({ default: m.MiembroDetallePage })),
);
const EventosCatalogoPage = lazy(() =>
  import('./pages/eventos/EventosCatalogoPage').then((m) => ({ default: m.EventosCatalogoPage })),
);
const EventoWorkspacePage = lazy(() =>
  import('./pages/eventos/EventoWorkspacePage').then((m) => ({ default: m.EventoWorkspacePage })),
);
const LegajosPage = lazy(() =>
  import('./pages/legajos/LegajosPage').then((m) => ({ default: m.LegajosPage })),
);
const CompletarLegajoPage = lazy(() =>
  import('./pages/legajos/CompletarLegajoPage').then((m) => ({ default: m.CompletarLegajoPage })),
);
const PasesPage = lazy(() =>
  import('./pages/pases/PasesPage').then((m) => ({ default: m.PasesPage })),
);
const TesoreriaPage = lazy(() =>
  import('./pages/tesoreria/TesoreriaPage').then((m) => ({ default: m.TesoreriaPage })),
);
const OrganizacionPage = lazy(() =>
  import('./pages/organizacion/OrganizacionPage').then((m) => ({ default: m.OrganizacionPage })),
);
const AvisosPage = lazy(() =>
  import('./pages/avisos/AvisosPage').then((m) => ({ default: m.AvisosPage })),
);
const AsistenciaPage = lazy(() =>
  import('./pages/asistencia/AsistenciaPage').then((m) => ({ default: m.AsistenciaPage })),
);
const ProgresionPage = lazy(() =>
  import('./pages/progresion/ProgresionPage').then((m) => ({ default: m.ProgresionPage })),
);
const CampamentosPage = lazy(() =>
  import('./pages/campamentos/CampamentosPage').then((m) => ({ default: m.CampamentosPage })),
);
const CalendarioPage = lazy(() =>
  import('./pages/calendario/CalendarioPage').then((m) => ({ default: m.CalendarioPage })),
);
const BibliotecaPage = lazy(() =>
  import('./pages/biblioteca/BibliotecaPage').then((m) => ({ default: m.BibliotecaPage })),
);
const InventarioPage = lazy(() =>
  import('./pages/inventario/InventarioPage').then((m) => ({ default: m.InventarioPage })),
);
const ProgramaPage = lazy(() =>
  import('./pages/programa/ProgramaPage').then((m) => ({ default: m.ProgramaPage })),
);
const PreinscripcionPublicaPage = lazy(() =>
  import('./pages/PreinscripcionPublicaPage').then((m) => ({
    default: m.PreinscripcionPublicaPage,
  })),
);
const AyudaPage = lazy(() =>
  import('./pages/ayuda/AyudaPage').then((m) => ({ default: m.AyudaPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 3,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

// La caché de consultas no distingue usuarios: al cerrar sesión o entrar con otra cuenta se
// vacía, para que no queden a la vista datos (p. ej. tarjetas de progresión) de la cuenta anterior.
let ultimoUsuarioCache = useAuthStore.getState().usuario?.id ?? null;
useAuthStore.subscribe((state) => {
  const nextId = state.usuario?.id ?? null;
  if (nextId !== ultimoUsuarioCache) {
    ultimoUsuarioCache = nextId;
    queryClient.clear();
  }
});

const RutaProtegida: React.FC<{
  children: React.ReactNode;
  allow?: (caps: Capabilities) => boolean;
  permitirCambioClave?: boolean;
}> = ({ children, allow, permitirCambioClave }) => {
  const autenticado = useAuthStore((s) => s.autenticado);
  const requiereCambioClave = useAuthStore((s) => s.requiereCambioClave);
  const caps = useCapabilities();

  if (!autenticado) {
    return <Navigate to="/login" replace />;
  }

  if (requiereCambioClave && !permitirCambioClave) {
    return <Navigate to="/cambiar-clave" replace />;
  }

  if (allow && !allow(caps)) {
    return <Navigate to="/inicio" replace />;
  }

  return <>{children}</>;
};

/**
 * Expediente de miembro: la pestaña Progresión es un espacio de trabajo y usa todo el ancho,
 * igual que la pantalla /progresion; el resto de las pestañas conserva el ancho de lectura.
 */
// Todas las pestañas del expediente comparten el mismo ancho, así cambiar de pestaña no
// agranda ni achica la página: márgenes chicos en celular y ancho habitual en computadora.
const ShellExpedienteMiembro: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <AppShell
      title="Miembro"
      breadcrumb={{ parentLabel: 'Miembros', parentTo: '/miembros', currentLabel: 'Expediente' }}
      anchoCompleto="movil"
    >
      {children}
    </AppShell>
  );
};

const GlobalLegacyRedirect: React.FC = () => {
  const [searchParams] = useSearchParams();
  const caps = useCapabilities();
  const tab = searchParams.get('tab');
  const sub = searchParams.get('sub');

  if (tab === 'pases' && caps.canViewPases) {
    return <Navigate to="/pases" replace />;
  }
  if ((tab === 'plantillas' || tab === 'colaboradores') && caps.canViewLegajosModule) {
    return <Navigate to={`/legajos?tab=${tab}`} replace />;
  }
  if (
    (tab === 'organizacion' || tab === 'roles' || tab === 'correo') &&
    (caps.canViewOrganizacion || caps.canViewRoles || caps.canEditCorreo)
  ) {
    return <Navigate to={`/organizacion?tab=${tab}`} replace />;
  }
  if (sub === 'eventos-qr' && caps.canViewEventos) {
    return <Navigate to="/eventos" replace />;
  }
  if (caps.canSeeTesoreriaGestion) {
    return <Navigate to={sub ? `/tesoreria?sub=${sub}` : '/tesoreria'} replace />;
  }
  return <Navigate to="/inicio" replace />;
};

const OrganizacionRuta: React.FC = () => {
  const [searchParams] = useSearchParams();
  const caps = useCapabilities();
  // Compatibilidad con enlaces viejos a /organizacion?tab=progresion → ahora vive en /progresion?tab=catalogo
  if (searchParams.get('tab') === 'progresion') {
    if (caps.canViewProgresionUnidad || caps.canEditProgresion) {
      return <Navigate to="/progresion?tab=catalogo" replace />;
    }
    return <Navigate to="/inicio" replace />;
  }
  const tieneAccesoOrg =
    caps.canViewOrganizacion ||
    caps.canViewRoles ||
    caps.canEditCorreo ||
    caps.canViewAuditoria ||
    caps.canManagePlantillas ||
    caps.canGestionarPlanes;
  if (!tieneAccesoOrg) {
    return <Navigate to="/inicio" replace />;
  }
  return <OrganizacionPage />;
};

const AuthNavigatorBridge: React.FC = () => {
  const navigate = useNavigate();

  useEffect(() => {
    setOnAuthError(() => {
      useAuthStore.getState().limpiarSesionLocal();
      useCambiosSinGuardarStore.getState().setPendiente(false);
      if (window.location.pathname !== '/login') {
        navigate('/login', { replace: true });
      }
    });
    setOnRequirePasswordChange(() => {
      useAuthStore.getState().setRequiereCambioClave(true);
      if (window.location.pathname !== '/cambiar-clave') {
        navigate('/cambiar-clave', { replace: true });
      }
    });
  }, [navigate]);

  return null;
};

/**
 * B2-21: con el router de datos, `useBlocker` frena cualquier navegación a otra página
 * (links, navigate(), botón Atrás del navegador o del celular) mientras la vista marcó cambios
 * sin guardar, y pregunta con el diálogo estándar. Los cambios de query (?tab=) no se frenan:
 * cada vista los confirma por su cuenta. Excepción: Mi espacio, donde Atrás o el menú pueden pasar
 * del legajo a otra pestaña sin salir de la página y se perdería lo escrito.
 */
const BloqueoCambiosSinGuardar: React.FC = () => {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      // Se lee del store en el momento: la vista puede haberlo limpiado justo antes de navegar.
      useCambiosSinGuardarStore.getState().pendiente &&
      (currentLocation.pathname !== nextLocation.pathname ||
        (currentLocation.pathname === '/mi-espacio' &&
          currentLocation.search !== nextLocation.search)),
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    let vigente = true;
    void pedirConfirmacionDescarte().then((ok) => {
      if (!vigente) return;
      if (ok) {
        useCambiosSinGuardarStore.getState().setPendiente(false);
        blocker.proceed();
      } else {
        blocker.reset();
      }
    });
    return () => {
      vigente = false;
    };
  }, [blocker]);

  return null;
};

/** Árbol de rutas de la app (igual que antes con BrowserRouter), montado bajo el router de datos. */
const RaizApp: React.FC = () => {
  useEnviarBorradoresLegajo();
  useEnviarAsistenciaPendiente();
  useEnviarColaOffline();
  const autenticado = useAuthStore((s) => s.autenticado);
  const requiereCambioClave = useAuthStore((s) => s.requiereCambioClave);
  const rutaDefault = () =>
    obtenerRutaInicialUsuario({
      autenticado,
      requiereCambioClave,
    });

  return (
    <>
      <BloqueoCambiosSinGuardar />
      <AuthNavigatorBridge />
      <BannerOffline />
      <ThemeCustomizerModal />
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center bg-paper text-ink-muted text-sm font-semibold">
            Cargando…
          </div>
        }
      >
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/restablecer-clave" element={<RestablecerClave />} />
          <Route path="/preinscripcion" element={<PreinscripcionPublicaPage />} />
          <Route
            path="/cambiar-clave"
            element={
              <RutaProtegida permitirCambioClave={true}>
                <CambiarClave />
              </RutaProtegida>
            }
          />

          {/* Rutas unificadas por dominio dentro de AppShell */}
          <Route
            path="/inicio"
            element={
              <RutaProtegida>
                <AppShell title="Inicio">
                  <InicioPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/mi-espacio"
            element={
              <RutaProtegida>
                <AppShell title="Mi espacio">
                  <MiEspacioPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/avisos"
            element={
              <RutaProtegida allow={(c) => c.canViewAvisos}>
                <AppShell title="Avisos">
                  <AvisosPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/asistencia"
            element={
              <RutaProtegida allow={(c) => c.canTomarAsistencia || c.canVerAsistenciaUnidad}>
                <AppShell title="Asistencia" anchoCompleto>
                  <AsistenciaPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/progresion"
            element={
              <RutaProtegida allow={(c) => c.canViewProgresionUnidad || c.canEditProgresion}>
                <AppShell title="Progresión" anchoCompleto>
                  <ProgresionPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/campamentos"
            element={
              <RutaProtegida allow={(c) => c.canViewCampamentos}>
                <AppShell title="Campamentos">
                  <CampamentosPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/calendario"
            element={
              <RutaProtegida allow={(c) => c.canViewCalendario}>
                <AppShell title="Calendario">
                  <CalendarioPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/biblioteca"
            element={
              <RutaProtegida allow={(c) => c.canViewBiblioteca}>
                <AppShell title="Biblioteca">
                  <BibliotecaPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/inventario"
            element={
              <RutaProtegida allow={(c) => c.canViewInventario}>
                <AppShell title="Inventario">
                  <InventarioPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/programa"
            element={
              <RutaProtegida allow={(c) => c.canViewPrograma}>
                <AppShell title="Programa">
                  <ProgramaPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/miembros"
            element={
              <RutaProtegida allow={(c) => c.canViewMiembros}>
                <AppShell title="Miembros" anchoCompleto>
                  <MiembrosPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/miembros/:id"
            element={
              <RutaProtegida allow={(c) => c.canViewMiembros}>
                <ShellExpedienteMiembro>
                  <MiembroDetallePage />
                </ShellExpedienteMiembro>
              </RutaProtegida>
            }
          />
          <Route
            path="/legajos"
            element={
              <RutaProtegida allow={(c) => c.canViewLegajosModule}>
                <AppShell title="Legajos">
                  <LegajosPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/legajos/completar"
            element={
              <RutaProtegida>
                <AppShell
                  title="Completar legajo"
                  breadcrumb={{ parentLabel: 'Legajos', parentTo: '/legajos', currentLabel: 'Completar legajo' }}
                >
                  <CompletarLegajoPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/pases"
            element={
              <RutaProtegida allow={(c) => c.canViewPases}>
                <AppShell title="Pases">
                  <PasesPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/tesoreria"
            element={
              <RutaProtegida allow={(c) => c.canSeeTesoreriaGestion}>
                <AppShell title="Tesorería" anchoCompleto>
                  <TesoreriaPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/eventos"
            element={
              <RutaProtegida allow={(c) => c.canViewEventos}>
                <AppShell title="Eventos">
                  <EventosCatalogoPage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/eventos/:id"
            element={
              <RutaProtegida allow={(c) => c.canViewEventos}>
                <AppShell
                  title="Evento"
                  breadcrumb={{ parentLabel: 'Eventos', parentTo: '/eventos', currentLabel: 'Panel del evento' }}
                  anchoCompleto
                >
                  <EventoWorkspacePage />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/organizacion"
            element={
              <RutaProtegida>
                {/* AppShell en la misma posición que en las demás rutas: así no se vuelve a montar (ni pierde el scroll de la barra lateral) */}
                <AppShell title="Organización">
                  <OrganizacionRuta />
                </AppShell>
              </RutaProtegida>
            }
          />
          <Route
            path="/ayuda"
            element={
              <RutaProtegida>
                <AppShell title="Ayuda">
                  <AyudaPage />
                </AppShell>
              </RutaProtegida>
            }
          />

          {/* Redirecciones temporales desde rutas legacy */}
          <Route path="/autogestion" element={<Navigate to="/mi-espacio" replace />} />
          <Route path="/perfil" element={<Navigate to="/mi-espacio?tab=perfil" replace />} />
          <Route path="/rama" element={<Navigate to="/miembros" replace />} />
          <Route path="/unidad" element={<Navigate to="/miembros" replace />} />
          <Route path="/padron" element={<Navigate to="/miembros" replace />} />
          <Route
            path="/global"
            element={
              <RutaProtegida>
                <GlobalLegacyRedirect />
              </RutaProtegida>
            }
          />

          <Route path="*" element={<Navigate to={rutaDefault()} replace />} />
        </Routes>
      </Suspense>
      <ToastGlobal />
      <DialogoDescartarCambios />
    </>
  );
};

// Router de datos (necesario para useBlocker). Una sola ruta comodín conserva el <Routes> existente.
const router = createBrowserRouter([
  {
    path: '*',
    element: <RaizApp />,
    errorElement: <RutaErrorElement />,
  },
]);

export function App() {
  const { autenticado, refrescarSesionDesdeServidor } = useAuthStore();

  useEffect(() => {
    if (!autenticado) return;
    void refrescarSesionDesdeServidor();
    const onFocus = () => {
      void refrescarSesionDesdeServidor();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [autenticado, refrescarSesionDesdeServidor]);

  useEffect(() => {
    const onOnline = () => {
      void queryClient.invalidateQueries();
      if (autenticado) {
        void refrescarSesionDesdeServidor();
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [autenticado, refrescarSesionDesdeServidor]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
