import { useMemo } from 'react';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import { useActiveUnitStore, useCapabilities } from '../core/capabilities';
import { tienePermisoConAlcance, tienePermisoSobreUnidades } from '../lib/permisos';
import { listarComprobantesGestion } from '../services/comprobantes.service';
import { obtenerPanelProgresion } from '../services/progresion.service';
import { useAuthStore } from '../store/authStore';
import { useCicloActivo } from '../store/cicloStore';

const PERMISOS_COMPROBANTES = [
  'cobranzas.ver',
  'cobranzas.editar',
  'caja.ver',
  'caja.editar',
] as const;

const PERMISOS_PROGRESION = ['progresion.ver', 'progresion.editar'] as const;

/** Refresca los contadores de pases (badge del menú y tarjeta de Inicio) después de crear o resolver un pase. */
export function invalidarPendientesPases(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['pases-solicitudes'] });
  void queryClient.invalidateQueries({ queryKey: ['pases-candidatos'] });
}

/** Comprobantes de transferencia pendientes de revisión en el alcance/unidad activa. */
export function useComprobantesPendientes() {
  const autenticado = useAuthStore((s) => s.autenticado);
  const requiereCambioClave = useAuthStore((s) => s.requiereCambioClave);
  const usuarioId = useAuthStore((s) => s.usuario?.id);
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { esHistorico } = useCicloActivo();

  const puedeVerComprobantes = tienePermisoConAlcance(
    asignaciones,
    PERMISOS_COMPROBANTES,
    'UNIDAD',
  );
  const unidadValida =
    activeUnitId === 'ALL' ||
    tienePermisoSobreUnidades(asignaciones, PERMISOS_COMPROBANTES, [activeUnitId]);
  const unidadFiltro = typeof activeUnitId === 'number' ? activeUnitId : undefined;
  const enabled = Boolean(
    autenticado &&
      !requiereCambioClave &&
      usuarioId &&
      !esHistorico &&
      puedeVerComprobantes &&
      unidadValida,
  );

  // Misma clave de caché que TesoreriaPage para evitar llamadas duplicadas.
  const query = useQuery({
    queryKey: ['comprobantes-gestion', 'PENDIENTE', unidadFiltro ?? 'ALL'],
    enabled,
    staleTime: 30_000,
    queryFn: () =>
      listarComprobantesGestion({
        estado: 'PENDIENTE',
        unidadId: unidadFiltro,
      }),
  });

  return {
    puedeVer: puedeVerComprobantes,
    count: enabled ? (query.data?.pendientesCount ?? 0) : 0,
    isLoading: enabled && query.isLoading,
  };
}

/** Validaciones de progresión pendientes (Cartas, Rastros, Fichas, Plan Rover) en el alcance/unidad activa. */
export function useProgresionPendientes() {
  const autenticado = useAuthStore((s) => s.autenticado);
  const requiereCambioClave = useAuthStore((s) => s.requiereCambioClave);
  const usuarioId = useAuthStore((s) => s.usuario?.id);
  const asignaciones = useAuthStore((s) => s.asignaciones);
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { esHistorico } = useCicloActivo();

  const puedeVerPanel = caps.canViewProgresionUnidad || caps.canEditProgresion;
  const unidadValida =
    activeUnitId === 'ALL' ||
    tienePermisoSobreUnidades(asignaciones, PERMISOS_PROGRESION, [activeUnitId]);
  const unidadFiltro = typeof activeUnitId === 'number' ? activeUnitId : undefined;
  const enabled = Boolean(
    autenticado &&
      !requiereCambioClave &&
      usuarioId &&
      !esHistorico &&
      puedeVerPanel &&
      unidadValida,
  );

  // Misma clave de caché que ProgresionPage para compartir datos sin recargar.
  const query = useQuery({
    queryKey: ['progresion-panel', unidadFiltro ?? 'ALL'],
    enabled,
    staleTime: 45_000,
    queryFn: () => obtenerPanelProgresion(unidadFiltro),
  });

  const resumen = useMemo(() => {
    if (!enabled || !query.data?.miembros) {
      return { totalPendientes: 0, conPendientes: 0 };
    }
    let totalPendientes = 0;
    let conPendientes = 0;
    for (const m of query.data.miembros) {
      if (m.pendientesValidar > 0) {
        totalPendientes += m.pendientesValidar;
        conPendientes += 1;
      }
    }
    return { totalPendientes, conPendientes };
  }, [enabled, query.data]);

  return {
    puedeVer: puedeVerPanel,
    totalPendientes: resumen.totalPendientes,
    conPendientes: resumen.conPendientes,
    isLoading: enabled && query.isLoading,
  };
}

/** Solicitudes de pase entre secciones pendientes de confirmación en el alcance/unidad activa. */
export function useSolicitudesPasePendientesCount(): number {
  const autenticado = useAuthStore((s) => s.autenticado);
  const requiereCambioClave = useAuthStore((s) => s.requiereCambioClave);
  const usuarioId = useAuthStore((s) => s.usuario?.id);
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const { esHistorico } = useCicloActivo();

  const enabled = Boolean(
    autenticado && !requiereCambioClave && usuarioId && !esHistorico && caps.canViewPases,
  );

  // Misma clave de caché que InicioPage para compartir datos sin duplicar consultas.
  const query = useQuery({
    queryKey: ['pases-solicitudes', usuarioId],
    enabled,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await api.get('/pases/solicitudes');
      return Array.isArray(res.data) ? (res.data as any[]) : [];
    },
  });

  return useMemo(() => {
    if (!enabled || !query.data) return 0;
    return query.data.filter((s) => {
      if (s.estado && s.estado !== 'PENDIENTE') return false;
      if (activeUnitId === 'ALL') return true;
      return (
        Number(s.unidadDestinoId ?? s.unidadDestino?.id) === activeUnitId ||
        Number(s.unidadOrigenId ?? s.unidadOrigen?.id) === activeUnitId
      );
    }).length;
  }, [enabled, query.data, activeUnitId]);
}
