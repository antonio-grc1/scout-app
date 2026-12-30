import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Megaphone,
  RefreshCw,
  Repeat,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { api } from '../api/client';
import { useCapabilities } from '../core/capabilities';
import { useAuthStore } from '../store/authStore';
import {
  calcularProgresoApertura,
  obtenerCicloObjetivoApertura,
  obtenerOpcionesCicloApertura,
  type EstadoPasoApertura,
} from '../lib/aperturaCiclo';
import { traducirErrorAmigable } from '../lib/formatters';
import { ModalPrepararDocumentosCiclo } from '../pages/legajos/ModalPrepararDocumentosCiclo';
import { crearAviso } from '../services/avisos.service';
import { listarDocumentosEducador } from '../services/documentosEducador.service';
import { listarPreinscripciones } from '../services/preinscripciones.service';
import { useToastStore } from '../store/toastStore';
import { ModalPrepararPlanesCiclo } from './ModalPrepararPlanesCiclo';
import { Button, Drawer, Input, Textarea } from './ui';

interface PasoAperturaDef {
  id: string;
  titulo: string;
  descripcion: string;
  detalle: string;
  estado: EstadoPasoApertura;
  icono: React.ReactNode;
  cargando: boolean;
  accionLabel?: string;
  onAccion?: () => void;
}

const BADGE_CONFIG: Record<EstadoPasoApertura, { label: string; clase: string; icon: React.ReactNode }> = {
  LISTO: {
    label: 'Listo',
    clase: 's-badge-ok',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
  PENDIENTE: {
    label: 'Pendiente',
    clase: 's-badge-warn',
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  ATENCION: {
    label: 'Requiere atención',
    clase: 's-badge-err',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  SIN_PERMISO: {
    label: 'Sin permiso',
    clase: 'bg-paper-2 border border-rule text-ink-muted',
    icon: <Lock className="w-3.5 h-3.5" />,
  },
};

export const PanelAperturaCiclo: React.FC = () => {
  const caps = useCapabilities();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const opcionesCiclo = useMemo(() => obtenerOpcionesCicloApertura(), []);
  const [cicloDestino, setCicloDestino] = useState<number>(() => obtenerCicloObjetivoApertura());

  const [modalDocsAbierto, setModalDocsAbierto] = useState(false);
  const [modalPlanesAbierto, setModalPlanesAbierto] = useState(false);
  const [avisoEnviadoCiclos, setAvisoEnviadoCiclos] = useState<number[]>([]);

  // Drawer de aviso de inicio de ciclo
  const [drawerAvisoAbierto, setDrawerAvisoAbierto] = useState(false);
  const [avisoTitulo, setAvisoTitulo] = useState('');
  const [avisoMensaje, setAvisoMensaje] = useState('');
  const [avisoPush, setAvisoPush] = useState(true);
  const [avisoEmail, setAvisoEmail] = useState(false);

  // 1. Pases de rama
  const pasesQuery = useQuery({
    queryKey: ['apertura-pases', cicloDestino],
    enabled: caps.canViewPases,
    staleTime: 30_000,
    queryFn: async () => {
      const [candRes, solRes] = await Promise.all([
        api.get('/pases/candidatos'),
        api.get('/pases/solicitudes').catch(() => ({ data: [] })),
      ]);
      const candidatos = Array.isArray(candRes.data) ? candRes.data : [];
      const solicitudes = Array.isArray(solRes.data) ? solRes.data : [];
      const pendientesSol = solicitudes.filter((s: any) => s?.estado === 'PENDIENTE').length;
      return { candidatos: candidatos.length, solicitudesPendientes: pendientesSol };
    },
  });

  // 2. Documentos y fichas médicas
  const docsCicloQuery = useQuery({
    queryKey: ['legajos-preparacion', cicloDestino],
    enabled: caps.canManagePlantillas,
    staleTime: 30_000,
    queryFn: async () => {
      const [{ data }, resDestino] = await Promise.all([
        api.get<{ items: Array<{ yaPreparada: boolean }> }>(
          `/legajos/plantillas/preparacion?cicloAnio=${cicloDestino}`,
        ),
        api.get<Array<{ activa?: boolean }>>(`/legajos/plantillas?cicloAnio=${cicloDestino}`).catch(() => ({ data: [] })),
      ]);
      const activasEnDestino = Array.isArray(resDestino.data)
        ? resDestino.data.filter((p) => p?.activa !== false).length
        : 0;
      return { ...data, activasEnDestino };
    },
  });

  // 3. Planes de cuotas mensuales
  const planesCicloQuery = useQuery({
    queryKey: ['tesoreria-preparacion', cicloDestino],
    enabled: caps.canGestionarPlanes,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await api.get<{
        items: Array<{ yaPreparado: boolean }>;
      }>(`/tesoreria/planes-mensuales/preparacion?cicloAnio=${cicloDestino}`);
      return data;
    },
  });

  const puedeVerLegajosGestion = useAuthStore((s) =>
    s.tienePermisoUnidadOGlobal(['legajos.ver', 'legajos.editar']),
  );

  // 4. Documentación de educadores
  const docsEducadoresQuery = useQuery({
    queryKey: ['apertura-docs-educadores'],
    enabled: puedeVerLegajosGestion,
    staleTime: 30_000,
    queryFn: () => listarDocumentosEducador(),
  });

  // 5. Pre-inscripciones y lista de espera
  const preinscripcionesQuery = useQuery({
    queryKey: ['apertura-preinscripciones'],
    enabled: caps.canViewMiembros && !caps.esPropio,
    staleTime: 30_000,
    queryFn: () => listarPreinscripciones(),
  });

  const enviarAvisoMutation = useMutation({
    mutationFn: () =>
      crearAviso({
        titulo: avisoTitulo.trim(),
        mensaje: avisoMensaje.trim(),
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'TODOS',
        enviarPush: avisoPush,
        enviarEmail: avisoEmail,
      }),
    onSuccess: () => {
      mostrarToast(`Comunicado de inicio del ciclo ${cicloDestino} enviado.`);
      setAvisoEnviadoCiclos((prev) =>
        prev.includes(cicloDestino) ? prev : [...prev, cicloDestino],
      );
      setDrawerAvisoAbierto(false);
      void queryClient.invalidateQueries({ queryKey: ['avisos-enviados'] });
      void queryClient.invalidateQueries({ queryKey: ['avisos-bandeja'] });
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos enviar el comunicado.'), 'error');
    },
  });

  const refrescarTodo = () => {
    if (caps.canViewPases) void pasesQuery.refetch();
    if (caps.canManagePlantillas) void docsCicloQuery.refetch();
    if (caps.canGestionarPlanes) void planesCicloQuery.refetch();
    if (puedeVerLegajosGestion) void docsEducadoresQuery.refetch();
    if (caps.canViewMiembros && !caps.esPropio) void preinscripcionesQuery.refetch();
  };

  const abrirDrawerAviso = () => {
    setAvisoTitulo(`Inicio del ciclo scout ${cicloDestino}`);
    setAvisoMensaje(
      `¡Bienvenidos al ciclo ${cicloDestino}! Ya estamos preparando actividades, fichas médicas y cuotas del año.\n\nPor favor ingresen a la app para revisar sus datos y mantenerse al tanto de las novedades.`,
    );
    setAvisoPush(true);
    setAvisoEmail(false);
    setDrawerAvisoAbierto(true);
  };

  const pasos = useMemo<PasoAperturaDef[]>(() => {
    // 1. Pases
    let estadoPases: EstadoPasoApertura = 'SIN_PERMISO';
    let detallePases = '';
    if (caps.canViewPases) {
      const c = pasesQuery.data?.candidatos ?? 0;
      const s = pasesQuery.data?.solicitudesPendientes ?? 0;
      estadoPases = c === 0 && s === 0 ? 'LISTO' : 'PENDIENTE';
      detallePases =
        c === 0 && s === 0
          ? 'No hay candidatos ni solicitudes de pase pendientes.'
          : `${c} ${c === 1 ? 'candidato sugerido' : 'candidatos sugeridos'} · ${s} ${s === 1 ? 'solicitud pendiente' : 'solicitudes pendientes'}.`;
    }

    // 2. Documentos del ciclo
    let estadoDocs: EstadoPasoApertura = 'SIN_PERMISO';
    let detalleDocs = '';
    let restantesDocs = 0;
    if (caps.canManagePlantillas) {
      const items = docsCicloQuery.data?.items ?? [];
      const preparadas = items.filter((i) => i.yaPreparada).length;
      restantesDocs = items.length - preparadas;
      if (items.length === 0) {
        const activasEnDestino = docsCicloQuery.data?.activasEnDestino ?? 0;
        if (activasEnDestino > 0) {
          estadoDocs = 'LISTO';
          detalleDocs = `Ya hay ${activasEnDestino} ${activasEnDestino === 1 ? 'plantilla activa' : 'plantillas activas'} en ${cicloDestino}.`;
        } else {
          estadoDocs = 'PENDIENTE';
          detalleDocs = `No se encontraron plantillas activas en ${cicloDestino - 1} para copiar.`;
        }
      } else if (restantesDocs === 0) {
        estadoDocs = 'LISTO';
        detalleDocs = `Las ${items.length} plantillas de ${cicloDestino - 1} ya están copiadas para ${cicloDestino}.`;
      } else {
        estadoDocs = 'PENDIENTE';
        detalleDocs = `${preparadas} de ${items.length} plantillas listas. Faltan ${restantesDocs} por copiar a ${cicloDestino}.`;
      }
    }

    // 3. Planes de cuotas mensuales
    let estadoPlanes: EstadoPasoApertura = 'SIN_PERMISO';
    let detallePlanes = '';
    let restantesPlanes = 0;
    if (caps.canGestionarPlanes) {
      const items = planesCicloQuery.data?.items ?? [];
      const preparados = items.filter((i) => i.yaPreparado).length;
      restantesPlanes = items.length - preparados;
      if (items.length === 0) {
        estadoPlanes = 'PENDIENTE';
        detallePlanes = `No hay planes mensuales en ${cicloDestino - 1} para duplicar.`;
      } else if (restantesPlanes === 0) {
        estadoPlanes = 'LISTO';
        detallePlanes = `Los ${items.length} planes mensuales ya están preparados para ${cicloDestino}.`;
      } else {
        estadoPlanes = 'PENDIENTE';
        detallePlanes = `${preparados} de ${items.length} planes listos. Faltan ${restantesPlanes} por preparar para ${cicloDestino}.`;
      }
    }

    // 4. Documentación de educadores
    let estadoDocsEd: EstadoPasoApertura = 'SIN_PERMISO';
    let detalleDocsEd = '';
    if (puedeVerLegajosGestion) {
      const docs = docsEducadoresQuery.data ?? [];
      const vencidos = docs.filter((d) => d.estadoCalculado === 'VENCIDO').length;
      const porVencer = docs.filter((d) => d.estadoCalculado === 'POR_VENCER').length;
      if (vencidos > 0 || porVencer > 0) {
        estadoDocsEd = 'ATENCION';
        detalleDocsEd = `${vencidos} ${vencidos === 1 ? 'documento vencido' : 'documentos vencidos'} · ${porVencer} por vencer en los próximos 30 días.`;
      } else {
        estadoDocsEd = 'LISTO';
        detalleDocsEd =
          docs.length > 0
            ? `Los ${docs.length} documentos registrados están vigentes o en trámite.`
            : 'Sin alertas de vencimientos registradas.';
      }
    }

    // 5. Pre-inscripciones
    let estadoPre: EstadoPasoApertura = 'SIN_PERMISO';
    let detallePre = '';
    if (caps.canViewMiembros && !caps.esPropio) {
      const lista = preinscripcionesQuery.data ?? [];
      const nuevas = lista.filter((p) => p.estado === 'NUEVA').length;
      const espera = lista.filter((p) => p.estado === 'EN_LISTA_ESPERA').length;
      if (nuevas > 0 || espera > 0) {
        estadoPre = 'PENDIENTE';
        detallePre = `${nuevas} ${nuevas === 1 ? 'solicitud nueva' : 'solicitudes nuevas'} · ${espera} en lista de espera.`;
      } else {
        estadoPre = 'LISTO';
        detallePre = 'No hay pre-inscripciones ni lista de espera pendientes.';
      }
    }

    // 6. Comunicado institucional
    const avisoEnviado = avisoEnviadoCiclos.includes(cicloDestino);
    const estadoAviso: EstadoPasoApertura = caps.canSendAvisosGlobales
      ? avisoEnviado
        ? 'LISTO'
        : 'PENDIENTE'
      : 'SIN_PERMISO';
    const detalleAviso = avisoEnviado
      ? `Aviso de inicio del ciclo ${cicloDestino} enviado en esta sesión.`
      : `Enviá un comunicado a todo el grupo con la bienvenida y novedades de ${cicloDestino}.`;

    return [
      {
        id: 'pases',
        titulo: '1. Pases de rama por edad',
        descripcion: 'Revisá quiénes cambian de rama o egresan antes de copiar cuotas y fichas.',
        detalle: detallePases,
        estado: estadoPases,
        icono: <Repeat className="w-4 h-4 text-brand" />,
        cargando: pasesQuery.isLoading,
        accionLabel: caps.canViewPases ? 'Ir a Pases' : undefined,
        onAccion: caps.canViewPases ? () => navigate('/pases') : undefined,
      },
      {
        id: 'documentos',
        titulo: `2. Documentos y fichas médicas ${cicloDestino}`,
        descripcion: `Copiá las plantillas activas de ${cicloDestino - 1} para que las familias completen el nuevo año.`,
        detalle: detalleDocs,
        estado: estadoDocs,
        icono: <FileText className="w-4 h-4 text-brand" />,
        cargando: docsCicloQuery.isLoading,
        accionLabel: caps.canManagePlantillas
          ? restantesDocs > 0
            ? `Preparar documentos ${cicloDestino}`
            : 'Ver en Legajos'
          : undefined,
        onAccion: caps.canManagePlantillas
          ? restantesDocs > 0
            ? () => setModalDocsAbierto(true)
            : () => navigate('/legajos?tab=plantillas')
          : undefined,
      },
      {
        id: 'planes',
        titulo: `3. Planes de cuotas mensuales ${cicloDestino}`,
        descripcion: `Duplicá los planes mensuales de ${cicloDestino - 1} actualizando los nuevos valores.`,
        detalle: detallePlanes,
        estado: estadoPlanes,
        icono: <Wallet className="w-4 h-4 text-brand" />,
        cargando: planesCicloQuery.isLoading,
        accionLabel: caps.canGestionarPlanes
          ? restantesPlanes > 0
            ? `Preparar cuotas ${cicloDestino}`
            : 'Ir a Tesorería'
          : undefined,
        onAccion: caps.canGestionarPlanes
          ? restantesPlanes > 0
            ? () => setModalPlanesAbierto(true)
            : () => navigate('/tesoreria')
          : undefined,
      },
      {
        id: 'docs-educadores',
        titulo: '4. Documentación de educadores',
        descripcion: 'Verificá antecedentes, apto físico y RCP del equipo antes de iniciar actividades.',
        detalle: detalleDocsEd,
        estado: estadoDocsEd,
        icono: <ShieldCheck className="w-4 h-4 text-brand" />,
        cargando: docsEducadoresQuery.isLoading,
        accionLabel: caps.canViewLegajosModule ? 'Revisar documentación' : undefined,
        onAccion: caps.canViewLegajosModule
          ? () => navigate('/legajos?tab=educadores')
          : undefined,
      },
      {
        id: 'preinscripciones',
        titulo: '5. Pre-inscripciones y lista de espera',
        descripcion: 'Gestioná vacantes y dá de alta a las familias anotadas desde el formulario público.',
        detalle: detallePre,
        estado: estadoPre,
        icono: <UserPlus className="w-4 h-4 text-brand" />,
        cargando: preinscripcionesQuery.isLoading,
        accionLabel: caps.canViewMiembros && !caps.esPropio ? 'Ir a Pre-inscripciones' : undefined,
        onAccion:
          caps.canViewMiembros && !caps.esPropio
            ? () => navigate('/miembros?vista=preinscripciones')
            : undefined,
      },
      {
        id: 'aviso-inicio',
        titulo: `6. Comunicado de inicio ${cicloDestino}`,
        descripcion: 'Anunciá la apertura del ciclo a familias y educadores con notificación directa.',
        detalle: detalleAviso,
        estado: estadoAviso,
        icono: <Megaphone className="w-4 h-4 text-brand" />,
        cargando: false,
        accionLabel: caps.canSendAvisos ? 'Redactar aviso de inicio' : undefined,
        onAccion: caps.canSendAvisos ? abrirDrawerAviso : undefined,
      },
    ];
  }, [
    caps,
    cicloDestino,
    pasesQuery.data,
    pasesQuery.isLoading,
    docsCicloQuery.data,
    docsCicloQuery.isLoading,
    planesCicloQuery.data,
    planesCicloQuery.isLoading,
    docsEducadoresQuery.data,
    docsEducadoresQuery.isLoading,
    preinscripcionesQuery.data,
    preinscripcionesQuery.isLoading,
    avisoEnviadoCiclos,
    navigate,
  ]);

  const progreso = useMemo(
    () => calcularProgresoApertura(pasos.map((p) => p.estado)),
    [pasos],
  );

  return (
    <div className="space-y-4">
      <section className="s-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
              <Sparkles className="w-4 h-4" />
              <span>Asistente guiado</span>
            </div>
            <h2 className="text-xl font-extrabold text-ink tracking-tight">
              Apertura de ciclo anual {cicloDestino}
            </h2>
            <p className="text-sm text-ink-muted">
              Centralizá los pasos clave para arrancar el año sin olvidarte nada.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {opcionesCiclo.map((anio) => (
              <button
                key={anio}
                type="button"
                onClick={() => setCicloDestino(anio)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  cicloDestino === anio
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                }`}
              >
                Ciclo {anio}
              </button>
            ))}
            <Button type="button" variant="secondary" size="sm" onClick={refrescarTodo}>
              <RefreshCw className="w-4 h-4" />
              <span>Actualizar</span>
            </Button>
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-ink-2">
              {progreso.completados} de {progreso.totalHabilitados} pasos listos para {cicloDestino}
            </span>
            <span className="text-brand s-tabular">{progreso.porcentaje}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-paper-2 border border-rule overflow-hidden">
            <div
              className="h-full bg-brand transition-all duration-300 rounded-full"
              style={{ width: `${progreso.porcentaje}%` }}
            />
          </div>
        </div>
      </section>

      <div className="space-y-2.5">
        {pasos
          .filter((p) => p.estado !== 'SIN_PERMISO')
          .map((paso) => {
          const badge = BADGE_CONFIG[paso.estado];
          return (
            <article
              key={paso.id}
              className="s-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-brand/10 flex items-center justify-center shrink-0">
                    {paso.icono}
                  </span>
                  <h3 className="font-extrabold text-ink text-base">{paso.titulo}</h3>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.clase}`}
                  >
                    {badge.icon}
                    {badge.label}
                  </span>
                </div>
                <p className="text-xs text-ink-muted">{paso.descripcion}</p>
                <p className="text-sm font-semibold text-ink-2">
                  {paso.cargando ? 'Consultando estado…' : paso.detalle}
                </p>
              </div>

              {paso.accionLabel && paso.onAccion && (
                <div className="shrink-0">
                  <Button
                    type="button"
                    variant={paso.estado === 'PENDIENTE' || paso.estado === 'ATENCION' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={paso.onAccion}
                  >
                    <span>{paso.accionLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Modales reutilizados inline */}
      <ModalPrepararDocumentosCiclo
        abierto={modalDocsAbierto}
        ciclo={cicloDestino}
        onCerrar={() => setModalDocsAbierto(false)}
        onPreparado={(msg) => {
          mostrarToast(msg);
          void queryClient.invalidateQueries({ queryKey: ['legajos-preparacion'] });
        }}
      />

      <ModalPrepararPlanesCiclo
        abierto={modalPlanesAbierto}
        ciclo={cicloDestino}
        onCerrar={() => setModalPlanesAbierto(false)}
        onPreparado={(msg) => {
          mostrarToast(msg);
          void queryClient.invalidateQueries({ queryKey: ['tesoreria-preparacion'] });
        }}
      />

      {/* Drawer Aviso de inicio de ciclo */}
      <Drawer
        abierto={drawerAvisoAbierto}
        onCerrar={() => {
          if (!enviarAvisoMutation.isPending) setDrawerAvisoAbierto(false);
        }}
        titulo={`Comunicado de inicio ${cicloDestino}`}
        subtitulo="Se enviará a todo el grupo"
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDrawerAvisoAbierto(false)}
              disabled={enviarAvisoMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => enviarAvisoMutation.mutate()}
              disabled={
                enviarAvisoMutation.isPending ||
                avisoTitulo.trim().length < 3 ||
                avisoMensaje.trim().length < 5
              }
            >
              {enviarAvisoMutation.isPending ? 'Enviando…' : 'Enviar comunicado'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="Título"
            value={avisoTitulo}
            onChange={(e) => setAvisoTitulo(e.target.value)}
          />
          <Textarea
            label="Mensaje"
            rows={6}
            value={avisoMensaje}
            onChange={(e) => setAvisoMensaje(e.target.value)}
          />
          <div className="space-y-2 rounded-xl border border-rule bg-paper-2 p-3">
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={avisoPush}
                onChange={(e) => setAvisoPush(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Enviar notificación push al celular</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={avisoEmail}
                onChange={(e) => setAvisoEmail(e.target.checked)}
                className="w-4 h-4 rounded accent-brand"
              />
              <span>Enviar también por correo institucional</span>
            </label>
          </div>
        </div>
      </Drawer>
    </div>
  );
};
