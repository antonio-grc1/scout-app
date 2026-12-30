import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRightLeft,
  Calendar,
  Clock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../../api/client';
import {
  useActiveUnitStore,
  useCapabilities,
  obtenerNombreUnidadActiva,
} from '../../core/capabilities';
import { useAuthStore } from '../../store/authStore';
import { useCicloActivo } from '../../store/cicloStore';
import { useToastStore } from '../../store/toastStore';
import {
  calcularCamada,
  esErrorOffline,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { PanelPasesPorCamada } from '../../components/PanelPasesPorCamada';
import { Button, KpiCard } from '../../components/ui';
import {
  actualizarSearchParams,
  construirUrlLista,
  crearEstadoRetornoLista,
} from '../../lib/navegacionLista';

export const PasesPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { cicloAnio, esHistorico } = useCicloActivo();
  const mostrarToast = useToastStore((s) => s.mostrarToast);

  const fechaCorteDefault = `${cicloAnio}-06-30`;

  const fechaReferencia = useMemo(() => {
    const raw = searchParams.get('corte');
    return raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : fechaCorteDefault;
  }, [searchParams, fechaCorteDefault]);

  const setFechaReferencia = useCallback(
    (nueva: string) => {
      const normalizada = /^\d{4}-\d{2}-\d{2}$/.test(nueva) ? nueva : fechaCorteDefault;
      actualizarSearchParams(
        setSearchParams,
        { corte: normalizada === fechaCorteDefault ? null : normalizada },
        { replace: true },
      );
    },
    [fechaCorteDefault, setSearchParams],
  );
  const [candidatos, setCandidatos] = useState<any[]>([]);
  const [solicitudes, setSolicitudes] = useState<any[]>([]);
  const solicitudesCount = solicitudes.length;
  const [unidades, setUnidades] = useState<any[]>([]);
  const [cargando, setCargando] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const params: Record<string, string | number> = {};
      if (fechaReferencia && /^\d{4}-\d{2}-\d{2}$/.test(fechaReferencia)) {
        params.fechaReferencia = fechaReferencia;
      }
      const unidadesPases = useAuthStore.getState().obtenerUnidadesConPermiso('pases.ver');
      if (
        activeUnitId !== 'ALL' &&
        (caps.esGlobal || unidadesPases.includes(activeUnitId))
      ) {
        params.unidadId = activeUnitId;
      }

      const [resCandidatos, resSolicitudes, resUnidades] = await Promise.all([
        api.get('/pases/candidatos', { params }),
        api.get('/pases/solicitudes').catch(() => ({ data: [] })),
        // El catálogo de unidades solo enriquece nombres de destino; los usuarios de UNIDAD
        // no tienen organizacion.ver (403), así que no debe bloquear la carga de candidatos.
        caps.canViewOrganizacion
          ? api.get('/organizacion/unidades').catch(() => ({ data: [] }))
          : Promise.resolve({ data: [] }),
      ]);

      setCandidatos(Array.isArray(resCandidatos.data) ? resCandidatos.data : []);
      setSolicitudes(Array.isArray(resSolicitudes.data) ? resSolicitudes.data : []);
      setUnidades(Array.isArray(resUnidades.data) ? resUnidades.data : []);
    } catch (err) {
      const msg = traducirErrorAmigable(err, 'No se pudieron cargar los candidatos de pase.');
      if (esErrorOffline(err)) {
        setError('Sin conexión: no pudimos actualizar el padrón de pases.');
      } else {
        setError(msg);
      }
    } finally {
      setCargando(false);
    }
  }, [activeUnitId, fechaReferencia, caps.canViewOrganizacion]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  const metricas = useMemo(() => {
    const camadasSet = new Set<string>();
    let egresos = 0;
    for (const c of candidatos) {
      const camada = c.camada ?? calcularCamada(c.usuario?.fechaNacimiento) ?? 0;
      camadasSet.add(`${c.unidadActual?.id || 0}-${camada}`);
      if (c.tipo === 'EGRESO') egresos += 1;
    }
    return {
      totalCandidatos: candidatos.length,
      totalCamadas: camadasSet.size,
      egresos,
    };
  }, [candidatos]);

  const unidadActivaNombre = useMemo(
    () => obtenerNombreUnidadActiva(activeUnitId, caps, unidades, 'Todas tus secciones'),
    [activeUnitId, caps, unidades],
  );

  return (
    <div className="space-y-4 sm:space-y-5 s-anim-view">
      {/* Cabecera de módulo + selector de fecha de corte */}
      <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
                Pases de rama
              </h1>
              <span className="s-badge-brand px-3 py-0.5 rounded-full text-xs font-bold">
                {unidadActivaNombre}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="min-h-[38px] flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-paper-2 border border-rule text-[13px] font-semibold text-ink-2">
              <Calendar className="w-4 h-4 text-brand shrink-0" />
              <span className="whitespace-nowrap">Corte:</span>
              <input
                type="date"
                aria-label="Fecha de corte para cálculo de camada"
                value={fechaReferencia}
                onChange={(e) => setFechaReferencia(e.target.value || fechaCorteDefault)}
                className="bg-transparent text-ink font-bold text-[13px] outline-none cursor-pointer"
              />
            </label>

            {fechaReferencia !== fechaCorteDefault && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setFechaReferencia(fechaCorteDefault)}
                title="Restablecer fecha por defecto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer</span>
              </Button>
            )}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={cargando}
              onClick={() => void cargarDatos()}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Actualizar</span>
            </Button>
          </div>
        </div>
      </section>

      {/* KPIs de Pases */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard
          label="Candidatos al corte"
          value={cargando ? '—' : metricas.totalCandidatos}
          hint={`Al ${fechaReferencia.split('-').reverse().join('/')}`}
          icon={<Users className="w-4 h-4" />}
          tone="brand"
        />
        <KpiCard
          label="Camadas activas"
          value={cargando ? '—' : metricas.totalCamadas}
          hint="Grupos por sección y año"
          icon={<Sparkles className="w-4 h-4" />}
          tone="info"
        />
        <KpiCard
          label="Solicitudes pendientes"
          value={cargando ? '—' : solicitudesCount}
          hint="Confirmación entre secciones"
          icon={<Clock className="w-4 h-4" />}
          tone={solicitudesCount > 0 ? 'warn' : 'ok'}
        />
        <KpiCard
          label="Egresos a educador"
          value={cargando ? '—' : metricas.egresos}
          hint={caps.canExecuteEgreso ? 'Habilitado (global)' : 'Requiere alcance global'}
          icon={<ArrowRightLeft className="w-4 h-4" />}
          tone={metricas.egresos > 0 ? 'warn' : 'neutral'}
        />
      </section>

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

      {cargando && candidatos.length === 0 ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="s-card rounded-2xl p-5 space-y-3 animate-pulse">
              <div className="h-5 w-52 bg-paper-3 rounded" />
              <div className="h-3.5 w-80 bg-paper-2 rounded" />
              <div className="h-24 w-full bg-paper-2 rounded-xl" />
            </div>
          ))}
        </div>
      ) : error && candidatos.length === 0 ? null : (
        <PanelPasesPorCamada
          candidatos={candidatos}
          solicitudes={solicitudes}
          unidades={unidades}
          esHistorico={esHistorico}
          onRecargar={cargarDatos}
          onToast={mostrarToast}
          onAbrirMiembro={(id) =>
            navigate(`/miembros/${id}?tab=pase`, {
              state: crearEstadoRetornoLista(construirUrlLista('/pases', searchParams), 'Pases'),
            })
          }
        />
      )}
    </div>
  );
};
