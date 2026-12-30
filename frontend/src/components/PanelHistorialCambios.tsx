import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertTriangle, ChevronLeft, ChevronRight, History } from 'lucide-react';
import { api } from '../api/client';
import { formatearFechaHora, formatearMoneda, traducirErrorAmigable } from '../lib/formatters';
import { describirCambios, type DetalleAuditoria } from '../lib/historialCambios';
import { Badge, Button, Input, Select } from './ui';

interface RegistroAuditoria {
  id: number;
  fecha: string;
  accion: string;
  entidad: string;
  entidadId: number | null;
  ruta: string;
  detalleJson: DetalleAuditoria;
  usuario: { id: number; nombre: string; apellido: string } | null;
}

interface RespuestaAuditoria {
  total: number;
  pagina: number;
  porPagina: number;
  entidades: string[];
  registros: RegistroAuditoria[];
}

const NOMBRE_ENTIDAD: Record<string, string> = {
  Pago: 'Cobro',
  Cargo: 'Cargo / cuota',
  Gasto: 'Gasto',
  Ingreso: 'Ingreso',
  Cuenta: 'Cuenta',
  Transferencia: 'Transferencia',
  SaldoAFavor: 'Saldo a favor',
  Evento: 'Evento',
  PedidoEvento: 'Pedido de evento',
  ConceptoCuota: 'Concepto de cobro',
  PlanCuotaMensual: 'Plan de cuotas',
  PlantillaFormulario: 'Documento',
  GrupoFamiliar: 'Grupo familiar',
  RubroContable: 'Rubro',
  Rol: 'Rol',
  AsignacionRol: 'Asignación de rol',
  Miembro: 'Miembro',
  Usuario: 'Contraseña',
  FotoMiembro: 'Foto de perfil',
  ConfiguracionCorreo: 'Configuración de correo',
  ConfiguracionRecordatorios: 'Recordatorios automáticos',
  Recordatorios: 'Ejecución de recordatorios',
  ConfiguracionCalendario: 'Configuración de calendario',
  NotaMiembro: 'Nota de miembro',
  RecursoBiblioteca: 'Recurso de biblioteca',
  ActividadCalendario: 'Actividad de calendario',
  Campamento: 'Campamento',
  CampamentoInscripcion: 'Inscripción a campamento',
  Aviso: 'Aviso',
  ComprobanteTransferencia: 'Comprobante de transferencia',
  ReunionAsistencia: 'Reunión de asistencia',
  Pase: 'Pase de rama',
  SolicitudPase: 'Solicitud de pase',
  UnidadOrganizativa: 'Unidad / Sección',
  Rama: 'Rama',
  EtapaProgresion: 'Etapa de progresión',
  HitoProgresion: 'Hito de progresión',
  ProgresoMiembro: 'Progreso de miembro',
  CartaExploracion: 'Carta de exploración',
  CartaExploracionMiembro: 'Carta de exploración',
  ProgresoDesafioCarta: 'Desafío de carta',
  AccionPropiaCarta: 'Acción propia de carta',
  MetaProgresion: 'Meta de progresión',
  MetaPlanPersonal: 'Meta de plan personal',
  PlanPersonalRover: 'Plan personal Rover',
  ExperienciaRamaMiembro: 'Experiencia de rama',
  InsigniaProgresion: 'Insignia de progresión',
  InsigniaMiembro: 'Insignia de miembro',
  EntregaFormulario: 'Entrega de legajo',
  BecaMiembro: 'Beca',
  SeguimientoMorosidad: 'Seguimiento de morosidad',
  ElementoInventario: 'Elemento de inventario',
  NecesidadInventario: 'Lista de compras / arreglos',
  Encuesta: 'Encuesta rápida',
  DocumentoEducador: 'Documento de educador',
  Preinscripcion: 'Pre-inscripción',
  CicloPrograma: 'Ciclo de programa',
  PlanReunion: 'Plan de reunión',
  ActividadPlanReunion: 'Bloque de actividad',
  TipoActividadPrograma: 'Tipo de actividad de programa',
};

const ACCION: Record<string, { texto: string; variante: 'success' | 'warning' | 'danger' | 'brand' | 'neutral' }> = {
  CREAR: { texto: 'Creó', variante: 'success' },
  GENERAR_MASIVO: { texto: 'Generó en lote', variante: 'success' },
  EDITAR: { texto: 'Editó', variante: 'brand' },
  GUARDAR: { texto: 'Guardó', variante: 'brand' },
  ANULAR: { texto: 'Anuló', variante: 'warning' },
  DESACTIVAR: { texto: 'Desactivó', variante: 'warning' },
  REACTIVAR: { texto: 'Reactivó', variante: 'brand' },
  RESTAURAR: { texto: 'Restauró', variante: 'brand' },
  APROBAR: { texto: 'Aprobó', variante: 'success' },
  RECHAZAR: { texto: 'Rechazó', variante: 'danger' },
  CONVERTIR: { texto: 'Convirtió', variante: 'success' },
  EJECUTAR: { texto: 'Ejecutó', variante: 'brand' },
  APLICAR: { texto: 'Aplicó', variante: 'brand' },
  AJUSTAR: { texto: 'Ajustó', variante: 'warning' },
  ACREDITAR_GANANCIAS: { texto: 'Acreditó ganancias', variante: 'success' },
  RESETEAR_CLAVE: { texto: 'Restableció', variante: 'warning' },
  ELIMINAR: { texto: 'Eliminó', variante: 'danger' },
  VINCULAR_HERMANO: { texto: 'Vinculó hermano', variante: 'brand' },
  DESVINCULAR_HERMANO: { texto: 'Desvinculó hermano', variante: 'warning' },
  ENVIAR_RECIBO: { texto: 'Envió recibo', variante: 'neutral' },
  COPIAR_CICLO: { texto: 'Copió al ciclo siguiente', variante: 'success' },
  SINCRONIZAR_MESES: { texto: 'Sincronizó meses', variante: 'brand' },
  VALIDAR_QR: { texto: 'Validó QR', variante: 'success' },
};

/** Monto más representativo del cambio, si lo hay. */
function montoDelRegistro(r: RegistroAuditoria): string | null {
  const fuentes = [r.detalleJson?.resultado, r.detalleJson?.datos];
  for (const f of fuentes) {
    for (const campo of ['montoTotal', 'monto', 'montoFinal']) {
      const v = f?.[campo];
      if (v !== undefined && v !== null && v !== '' && !Number.isNaN(Number(v))) return formatearMoneda(Number(v));
    }
  }
  return null;
}

const DetalleCambios: React.FC<{ detalle: DetalleAuditoria }> = ({ detalle }) => {
  const lineas = describirCambios(detalle);
  if (lineas.length === 0) {
    return <p className="mt-2 s-panel rounded-lg p-3 text-sm text-ink-muted">Sin datos para mostrar.</p>;
  }
  return (
    <dl className="mt-2 s-panel rounded-lg p-3 text-sm space-y-1.5">
      {lineas.map((l, i) => (
        <div key={`${l.campo}-${i}`}className="flex flex-wrap gap-x-2 gap-y-0.5">
          <dt className="font-semibold text-ink-muted">{l.campo}:</dt>
          <dd className="text-ink break-words min-w-0">
            {l.antes !== undefined && (
              <>
                <span className="line-through text-ink-muted">{l.antes}</span>
                <span aria-label="cambió a" className="mx-1.5 text-ink-muted">→</span>
              </>
            )}
            <span className="font-semibold">{l.valor}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
};

export const PanelHistorialCambios: React.FC = () => {
  const [entidad, setEntidad] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [pagina, setPagina] = useState(1);
  const [abierto, setAbierto] = useState<number | null>(null);

  const consulta = useQuery({
    queryKey: ['auditoria', { entidad, desde, hasta, pagina }],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const params: Record<string, string | number> = { pagina, porPagina: 30 };
      if (entidad) params.entidad = entidad;
      if (desde) params.desde = desde;
      if (hasta) params.hasta = hasta;
      const res = await api.get<RespuestaAuditoria>('/auditoria', { params });
      return res.data;
    },
  });

  const datos = consulta.data;
  const totalPaginas = datos ? Math.max(1, Math.ceil(datos.total / datos.porPagina)) : 1;
  const cambiarFiltro = (aplicar: () => void) => {
    aplicar();
    setPagina(1);
  };

  return (
    <section className="s-card rounded-2xl p-4 sm:p-6 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
          <History className="w-5 h-5 text-brand shrink-0" />
          Historial de cambios
        </h2>
        <p className="text-sm text-ink-muted">
          Quién creó, editó o eliminó cobros, cargos, movimientos de caja, roles y contraseñas. No se puede modificar.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Select
          label="Qué se cambió"
          value={entidad}
          onChange={(e) => cambiarFiltro(() => setEntidad(e.target.value))}
        >
          <option value="">Todo</option>
          {(datos?.entidades ?? []).map((e) => (
            <option key={e} value={e}>
              {NOMBRE_ENTIDAD[e] ?? e}
            </option>
          ))}
        </Select>
        <Input label="Desde" type="date" value={desde} onChange={(e) => cambiarFiltro(() => setDesde(e.target.value))} />
        <Input label="Hasta" type="date" value={hasta} onChange={(e) => cambiarFiltro(() => setHasta(e.target.value))} />
      </div>

      {consulta.isError && (
        <div role="alert" className="s-badge-warn rounded-xl p-3.5 text-sm font-semibold flex items-center justify-between gap-3 flex-wrap">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            {traducirErrorAmigable(consulta.error, 'No se pudo cargar el historial.')}
          </span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void consulta.refetch()}>
            Reintentar
          </Button>
        </div>
      )}

      {consulta.isPending ? (
        <p className="text-sm text-ink-muted py-6 text-center">Cargando…</p>
      ) : datos && datos.registros.length === 0 ? (
        <p className="text-sm text-ink-muted py-6 text-center">No hay cambios registrados con estos filtros.</p>
      ) : (
        <ul className="divide-y divide-rule border border-rule rounded-xl overflow-hidden">
          {datos?.registros.map((r) => {
            const accion = ACCION[r.accion] ?? { texto: r.accion, variante: 'neutral' as const };
            const monto = montoDelRegistro(r);
            const verDetalle = abierto === r.id;
            return (
              <li key={r.id} className="p-3.5 bg-surface">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-sm">
                  <Badge variant={accion.variante} size="sm">
                    {accion.texto}
                  </Badge>
                  <span className="font-bold text-ink">
                    {NOMBRE_ENTIDAD[r.entidad] ?? r.entidad}
                    {r.entidadId ? ` #${r.entidadId}` : ''}
                  </span>
                  {monto && <span className="font-semibold text-ink s-tabular">{monto}</span>}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-ink-muted">
                  <span>
                    {r.usuario ? `${r.usuario.nombre} ${r.usuario.apellido}` : 'Usuario eliminado'} ·{' '}
                    {formatearFechaHora(r.fecha)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAbierto(verDetalle ? null : r.id)}
                    aria-expanded={verDetalle}
                    className="min-h-[44px] px-1 font-semibold text-brand hover:underline cursor-pointer"
                  >
                    {verDetalle ? 'Ocultar detalle' : 'Ver detalle'}
                  </button>
                </div>
                {verDetalle && <DetalleCambios detalle={r.detalleJson} />}
              </li>
            );
          })}
        </ul>
      )}

      {datos && datos.total > datos.porPagina && (
        <div className="flex items-center justify-between gap-3 text-sm">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={pagina <= 1 || consulta.isFetching}
            onClick={() => setPagina((p) => Math.max(1, p - 1))}
            leftIcon={<ChevronLeft className="w-4 h-4" />}
          >
            Anteriores
          </Button>
          <span className="text-ink-muted s-tabular">
            Página {pagina} de {totalPaginas}
          </span>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={pagina >= totalPaginas || consulta.isFetching}
            onClick={() => setPagina((p) => p + 1)}
          >
            Siguientes
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      )}
    </section>
  );
};
