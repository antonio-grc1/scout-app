import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlarmClock,
  AlertTriangle,
  GitBranch,
  History,
  Layers,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../../api/client';
import { useCapabilities } from '../../core/capabilities';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import { esErrorOffline, traducirErrorAmigable } from '../../lib/formatters';
import { PanelAdminRamas } from '../../components/PanelAdminRamas';
import { PanelGestorRoles } from '../../components/PanelGestorRoles';
import { PanelConfiguracionCorreo } from '../../components/PanelConfiguracionCorreo';
import { PanelHistorialCambios } from '../../components/PanelHistorialCambios';
import { PanelRecordatorios } from '../../components/PanelRecordatorios';
import { PanelAperturaCiclo } from '../../components/PanelAperturaCiclo';
import {
  Button,
  KpiCard,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../../components/ui';

type TabOrganizacion = 'ramas' | 'roles' | 'apertura' | 'correo' | 'recordatorios' | 'historial';

export const OrganizacionPage: React.FC = () => {
  const caps = useCapabilities();
  const refrescarSesionDesdeServidor = useAuthStore((s) => s.refrescarSesionDesdeServidor);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const tabsDisponibles = useMemo<SegmentedTabItem<TabOrganizacion>[]>(() => {
    const items: SegmentedTabItem<TabOrganizacion>[] = [];
    if (caps.canViewOrganizacion) {
      items.push({
        id: 'ramas',
        label: 'Ramas y unidades',
        icon: <Layers className="w-3.5 h-3.5" />,
      });
    }
    if (caps.canViewRoles) {
      items.push({
        id: 'roles',
        label: 'Roles y permisos',
        icon: <ShieldCheck className="w-3.5 h-3.5" />,
      });
    }
    if (caps.canEditOrganizacion || caps.canManagePlantillas || caps.canGestionarPlanes) {
      items.push({
        id: 'apertura',
        label: 'Apertura de ciclo',
        icon: <Sparkles className="w-3.5 h-3.5" />,
      });
    }
    if (caps.canEditCorreo) {
      items.push({
        id: 'correo',
        label: 'Correo institucional',
        icon: <Mail className="w-3.5 h-3.5" />,
      });
      items.push({
        id: 'recordatorios',
        label: 'Recordatorios',
        icon: <AlarmClock className="w-3.5 h-3.5" />,
      });
    }
    if (caps.canViewAuditoria) {
      items.push({
        id: 'historial',
        label: 'Historial de cambios',
        icon: <History className="w-3.5 h-3.5" />,
      });
    }
    return items;
  }, [
    caps.canViewOrganizacion,
    caps.canEditOrganizacion,
    caps.canManagePlantillas,
    caps.canGestionarPlanes,
    caps.canViewRoles,
    caps.canEditCorreo,
    caps.canViewAuditoria,
  ]);

  const resolverTabUrl = useCallback(
    (rawTab: string | null): TabOrganizacion => {
      const normalizada: string | null =
        rawTab === 'organizacion' ? 'ramas' : rawTab;
      const valida = tabsDisponibles.find((t) => t.id === normalizada);
      return valida ? valida.id : (tabsDisponibles[0]?.id ?? 'ramas');
    },
    [tabsDisponibles],
  );

  const [tab, setTab] = useState<TabOrganizacion>(() =>
    resolverTabUrl(searchParams.get('tab')),
  );

  // Sincroniza solo cuando cambia la URL: el router la actualiza de forma asíncrona y, si dependiera
  // de `tab`, volvería a la pestaña anterior un instante tras cada clic (parpadeo).
  const rawTabUrl = searchParams.get('tab');
  useEffect(() => {
    setTab(resolverTabUrl(rawTabUrl));
  }, [rawTabUrl, resolverTabUrl]);

  // Al cambiar de pestaña la página se acorta un instante (se ocultan los KPI y algunos paneles
  // muestran "cargando"); el navegador recorta el scroll y salta arriba del todo. Fijamos la altura
  // previa del contenido mientras la pestaña nueva termina de cargar.
  const contenidoRef = useRef<HTMLDivElement | null>(null);
  const [alturaMinima, setAlturaMinima] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (alturaMinima === undefined) return;
    const t = window.setTimeout(() => setAlturaMinima(undefined), 2000);
    return () => window.clearTimeout(t);
  }, [alturaMinima]);

  const cambiarTab = (nueva: TabOrganizacion) => {
    if (nueva === tab) return;
    setAlturaMinima(contenidoRef.current?.offsetHeight);
    setTab(nueva);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', nueva);
      return next;
    }, { replace: true }); // cambiar de pestaña no debería llenar el historial del botón Atrás
  };

  const [ramas, setRamas] = useState<any[]>([]);
  const [unidades, setUnidades] = useState<any[]>([]);
  const [mostrarInactivas, setMostrarInactivas] = useState(false);
  const [mostrarRolesInactivos, setMostrarRolesInactivos] = useState(false);
  const [roles, setRoles] = useState<any[]>([]);
  const [permisosCatalogo, setPermisosCatalogo] = useState<any[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (tabsDisponibles.length === 0) {
      setCargando(false);
      return;
    }

    setCargando(true);
    setError(null);
    const fallos: string[] = [];
    const vacioSiFalla = (nombre: string) => () => {
      fallos.push(nombre);
      return { data: [] as any[] };
    };
    try {
      const qInactivas = mostrarInactivas && caps.esGlobal ? '?incluirInactivas=true' : '';
      const qRolesInactivos = mostrarRolesInactivos && caps.esGlobal ? '?incluirInactivos=true' : '';
      const [resRamas, resUnidades, resRoles, resPermisos] = await Promise.all([
        caps.canViewOrganizacion
          ? api.get(`/organizacion/ramas${qInactivas}`)
          : Promise.resolve({ data: [] }),
        caps.canViewOrganizacion
          ? api.get(`/organizacion/unidades${qInactivas}`)
          : Promise.resolve({ data: [] }),
        caps.canViewRoles
          ? api.get(`/organizacion/roles${qRolesInactivos}`).catch(vacioSiFalla('roles'))
          : Promise.resolve({ data: [] }),
        caps.canViewRoles
          ? api.get('/organizacion/permisos').catch(vacioSiFalla('permisos'))
          : Promise.resolve({ data: [] }),
      ]);

      if (fallos.length > 0) {
        setError(`No se pudieron cargar: ${fallos.join(', ')}. Esa pestaña puede verse vacía por este error.`);
      }
      setRamas(Array.isArray(resRamas.data) ? resRamas.data : []);
      setUnidades(Array.isArray(resUnidades.data) ? resUnidades.data : []);
      setRoles(Array.isArray(resRoles.data) ? resRoles.data : []);
      setPermisosCatalogo(Array.isArray(resPermisos.data) ? resPermisos.data : []);
    } catch (err) {
      const msg = traducirErrorAmigable(err, 'No se pudieron cargar los datos de organización.');
      if (esErrorOffline(err)) {
        setError('Sin conexión: mostrando datos almacenados si están disponibles.');
      } else {
        setError(msg);
      }
    } finally {
      setCargando(false);
    }
  }, [
    caps.canViewOrganizacion,
    caps.canViewRoles,
    caps.esGlobal,
    mostrarInactivas,
    mostrarRolesInactivos,
    tabsDisponibles.length,
  ]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  const metricas = useMemo(() => {
    const ramasActivas = ramas.filter((r) => r.activa !== false).length;
    const unidadesActivas = unidades.filter((u) => u.activa !== false).length;
    return {
      ramasActivas,
      unidadesActivas,
      totalRoles: roles.length,
    };
  }, [ramas, unidades, roles]);

  if (tabsDisponibles.length === 0) {
    return (
      <div className="s-card rounded-2xl p-8 text-center text-base text-ink-muted">
        No tenés permisos habilitados para operar el módulo de Organización.
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 s-anim-view">
      {/* Cabecera + Sub-tabs */}
      <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="space-y-1.5 min-w-0">
            <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
              Organización
            </h1>
            <p className="text-sm text-ink-muted">
              Administrá ramas, secciones, roles, correo institucional, recordatorios automáticos e historial de cambios.
            </p>
          </div>

          {(tab === 'ramas' || tab === 'roles') && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={cargando}
              onClick={() => void cargarDatos()}
              className="self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualizar</span>
            </Button>
          )}
        </div>

        <SegmentedTabs
          items={tabsDisponibles}
          activeId={tab}
          onChange={cambiarTab}
          ariaLabel="Subsecciones de organización"
        />
      </section>

      <div
        ref={contenidoRef}
        className="space-y-4 sm:space-y-5"
        style={alturaMinima !== undefined ? { minHeight: alturaMinima } : undefined}
      >
      {/* KPIs compactos (solo en pestañas de estructura y roles) */}
      {(tab === 'ramas' || tab === 'roles') && (caps.canViewOrganizacion || caps.canViewRoles) && (
      <section className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {caps.canViewOrganizacion && (
        <KpiCard
          label="Ramas activas"
          value={cargando && ramas.length === 0 ? '—' : metricas.ramasActivas}
          hint="Progresión por edades"
          icon={<Layers className="w-4 h-4" />}
          tone="brand"
        />
        )}
        {caps.canViewOrganizacion && (
        <KpiCard
          label="Secciones activas"
          value={cargando && unidades.length === 0 ? '—' : metricas.unidadesActivas}
          hint="Unidades del grupo"
          icon={<GitBranch className="w-4 h-4" />}
          tone="info"
        />
        )}
        {/* Cada KPI solo con su permiso: sin él mostraba "0" porque esos datos no se cargan */}
        {caps.canViewRoles && (
        <KpiCard
          label="Roles configurados"
          value={cargando && roles.length === 0 ? '—' : metricas.totalRoles}
          hint={caps.canEditCorreo ? 'Roles y correo institucional' : 'Permisos por rol'}
          icon={<ShieldCheck className="w-4 h-4" />}
          tone="ok"
          className="col-span-2 lg:col-span-1"
        />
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

      <div key={tab} className="s-anim-tab">
        {tab === 'ramas' && caps.canViewOrganizacion && (
          <PanelAdminRamas
            ramas={ramas}
            unidades={unidades}
            mostrarInactivas={mostrarInactivas}
            onToggleMostrarInactivas={setMostrarInactivas}
            onRecargar={async () => {
              await cargarDatos();
              // AppShell, Inicio, Tesorería y el Expediente comparten estas cachés.
              void queryClient.invalidateQueries({ queryKey: ['unidades-org'] });
              void queryClient.invalidateQueries({ queryKey: ['organizacion-ramas'] });
            }}
            onToast={mostrarToast}
          />
        )}

        {tab === 'roles' && caps.canViewRoles && (
          <PanelGestorRoles
            roles={roles}
            permisosCatalogo={permisosCatalogo}
            mostrarInactivos={mostrarRolesInactivos}
            onToggleMostrarInactivos={setMostrarRolesInactivos}
            onRecargar={async () => {
              await cargarDatos();
              await refrescarSesionDesdeServidor();
              void queryClient.invalidateQueries({ queryKey: ['organizacion-roles'] });
            }}
            onToast={mostrarToast}
          />
        )}

        {tab === 'apertura' &&
          (caps.canEditOrganizacion || caps.canManagePlantillas || caps.canGestionarPlanes) && (
            <PanelAperturaCiclo />
          )}

        {tab === 'correo' && caps.canEditCorreo && (
          <PanelConfiguracionCorreo onToast={mostrarToast} />
        )}

        {tab === 'recordatorios' && caps.canEditCorreo && <PanelRecordatorios />}

        {tab === 'historial' && caps.canViewAuditoria && <PanelHistorialCambios />}
      </div>
      </div>
    </div>
  );
};
