import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  CreditCard,
  ExternalLink,
  FileDown,
  HeartPulse,
  Loader2,
  Phone,
  PlusCircle,
  Send,
  UserCheck,
  UserX,
  Users,
  Wallet,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { invalidarCampamentosQueries } from '../../hooks/useCampamentos';
import { useConfirmar } from '../../hooks/useConfirmar';
import { invalidarAvisosQueries, useCanalesAvisosEstado } from '../../hooks/useAvisos';
import { extraerInfoMedicaMiembro } from '../../lib/alertasMedicas';
import {
  ESTADO_CARGO_CONFIG,
  formatearFechaLargaUTC,
  formatearMoneda,
  obtenerHoyLocalISO,
  traducirErrorAmigable,
} from '../../lib/formatters';
import { crearAviso, type PrioridadAviso } from '../../services/avisos.service';
import {
  gestionarInscripcionCampamento,
  obtenerDetalleCampamento,
  type CampamentoInscripcionDetalle,
} from '../../services/campamentos.service';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import { useCicloActivo } from '../../store/cicloStore';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import {
  BotonExportar,
  Button,
  Drawer,
  Input,
  SegmentedTabs,
  Select,
  Textarea,
  type SegmentedTabItem,
} from '../../components/ui';
import { ModalRegistrarGasto } from '../../components/ModalRegistrarGasto';
import { PanelCheckinRetiroCampamento } from '../../components/campamentos/PanelCheckinRetiroCampamento';
import { PanelSaludCampamento } from '../../components/campamentos/PanelSaludCampamento';
import { descargarCarpetaEmergenciaPdf } from '../../utils/carpetaEmergenciaPdf';

interface DrawerDetalleCampamentoProps {
  campamentoId: number | null;
  onCerrar: () => void;
}

type TabDetalle = 'inscriptos' | 'salud' | 'campo' | 'balance';

type FiltroDetalle =
  | 'TODOS'
  | 'CONFIRMADO'
  | 'PENDIENTE'
  | 'NO_ASISTE'
  | 'SIN_FICHA'
  | 'CON_DEUDA'
  | 'CON_ALERTAS';

export const DrawerDetalleCampamento: React.FC<DrawerDetalleCampamentoProps> = ({
  campamentoId,
  onCerrar,
}) => {
  const caps = useCapabilities();
  const tienePermisoUnidadOGlobal = useAuthStore((s) => s.tienePermisoUnidadOGlobal);
  const { esHistorico } = useCicloActivo();
  const queryClient = useQueryClient();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const { pedir: pedirConfirmacion, dialogo: dialogoConfirmacion } = useConfirmar();

  const [tab, setTab] = useState<TabDetalle>('inscriptos');
  const [filtro, setFiltro] = useState<FiltroDetalle>('TODOS');
  const [modalGastoAbierto, setModalGastoAbierto] = useState(false);
  const [descargandoPdf, setDescargandoPdf] = useState(false);
  const [procesandoUsuarioId, setProcesandoUsuarioId] = useState<number | null>(null);
  const [panelAvisoAbierto, setPanelAvisoAbierto] = useState(false);
  const [avisoTitulo, setAvisoTitulo] = useState('');
  const [avisoMensaje, setAvisoMensaje] = useState('');
  const [avisoPrioridad, setAvisoPrioridad] = useState<PrioridadAviso>('NORMAL');
  const [avisoPush, setAvisoPush] = useState(true);
  const [enviandoAviso, setEnviandoAviso] = useState(false);

  const puedeVerSalud = tienePermisoUnidadOGlobal('legajos.ver');

  const { data: canalesAviso } = useCanalesAvisosEstado(panelAvisoAbierto);

  useEffect(() => {
    setTab('inscriptos');
    setFiltro('TODOS');
    setModalGastoAbierto(false);
    setPanelAvisoAbierto(false);
    setAvisoTitulo('');
    setAvisoMensaje('');
    setAvisoPrioridad('NORMAL');
    setAvisoPush(true);
  }, [campamentoId]);

  useEffect(() => {
    if (canalesAviso && !canalesAviso.pushHabilitado) {
      setAvisoPush(false);
    }
  }, [canalesAviso]);

  const query = useQuery({
    queryKey: ['campamentos-detalle', campamentoId],
    enabled: campamentoId !== null,
    staleTime: 10_000,
    queryFn: () => obtenerDetalleCampamento(campamentoId!),
  });

  const infoMedicaPorUsuario = useMemo(() => {
    const mapa = new Map<number, ReturnType<typeof extraerInfoMedicaMiembro>>();
    for (const ins of query.data?.inscripciones ?? []) {
      if (ins.usuario.datosFijosJson || ins.usuario.snapshotLegajo) {
        mapa.set(
          ins.usuarioId,
          extraerInfoMedicaMiembro(
            { datosFijosJson: ins.usuario.datosFijosJson ?? {} },
            ins.usuario.snapshotLegajo
              ? { respuestasSnapshotJson: ins.usuario.snapshotLegajo }
              : undefined,
          ),
        );
      }
    }
    return mapa;
  }, [query.data?.inscripciones]);

  const totalConAlertas = useMemo(() => {
    let count = 0;
    for (const info of infoMedicaPorUsuario.values()) {
      if (info.tieneAlertas) count += 1;
    }
    return count;
  }, [infoMedicaPorUsuario]);

  const inscripcionesFiltradas = useMemo(() => {
    const lista = query.data?.inscripciones ?? [];
    if (filtro === 'CONFIRMADO') return lista.filter((i) => i.estado === 'CONFIRMADO');
    if (filtro === 'PENDIENTE') return lista.filter((i) => i.estado === 'PENDIENTE');
    if (filtro === 'NO_ASISTE') {
      return lista.filter((i) => i.estado === 'NO_ASISTE' || i.estado === 'CANCELADO');
    }
    if (filtro === 'SIN_FICHA') {
      return lista.filter((i) => i.estado === 'CONFIRMADO' && !i.fichaValidada);
    }
    if (filtro === 'CON_DEUDA') {
      return lista.filter(
        (i) => i.cargo && i.cargo.estado !== 'PAGADO' && i.cargo.estado !== 'ANULADO',
      );
    }
    if (filtro === 'CON_ALERTAS') {
      return lista.filter((i) => infoMedicaPorUsuario.get(i.usuarioId)?.tieneAlertas);
    }
    return lista;
  }, [query.data?.inscripciones, filtro, infoMedicaPorUsuario]);

  const construirExportCampamento = () => {
    type FilaCamp = {
      apellido: string;
      nombre: string;
      dni: string;
      unidad: string;
      estado: string;
      ficha: string;
      pago: string;
      saldo: number;
      observaciones: string;
      telefono: string;
      alertas: string;
      dieta: string;
      alergias: string;
      medicacion: string;
      telEmergencia: string;
    };
    const filas: FilaCamp[] = inscripcionesFiltradas.map((ins) => {
      const info = infoMedicaPorUsuario.get(ins.usuarioId);
      const snap = (ins.usuario.snapshotLegajo ?? {}) as Record<string, unknown>;
      const telEmerg = String(
        info?.telEmergencia1 ||
          snap.tel_emergencia_1 ||
          snap.emergencia_telefono ||
          snap.madre_telefono ||
          snap.padre_telefono ||
          '',
      );
      const saldo = ins.cargo
        ? Math.max(0, Number(ins.cargo.montoFinal) - Number(ins.cargo.montoPagado))
        : 0;
      return {
        apellido: ins.usuario.apellido,
        nombre: ins.usuario.nombre,
        dni: ins.usuario.dni ?? '',
        unidad: ins.usuario.unidadNombre ?? '',
        estado: ins.estado,
        ficha: ins.fichaValidada ? 'Validada' : 'Pendiente',
        pago: ins.cargo ? ins.cargo.estado : 'Sin cargo',
        saldo,
        observaciones: ins.observaciones ?? '',
        telefono: ins.usuario.telefonoContacto ?? '',
        alertas: info?.resumenAlertas ?? '',
        dieta: info?.dietasLabels?.join(', ') ?? '',
        alergias: info?.alergiasLabels?.join(', ') ?? '',
        medicacion: info?.tomaMedicacion ? (info.medicacionDetalle || 'Sí') : '',
        telEmergencia: telEmerg,
      };
    });
    const columnas: ColumnaExportacion<FilaCamp>[] = [
      { header: 'Apellido', clave: 'apellido', ancho: 18 },
      { header: 'Nombre', clave: 'nombre', ancho: 18 },
      { header: 'DNI', clave: 'dni', ancho: 14 },
      { header: 'Unidad', clave: 'unidad', ancho: 20 },
      { header: 'Estado', clave: 'estado', ancho: 14 },
      { header: 'Ficha', clave: 'ficha', ancho: 14 },
      { header: 'Pago', clave: 'pago', ancho: 14 },
      { header: 'Saldo', clave: 'saldo', ancho: 12 },
      { header: 'Observaciones', clave: 'observaciones', ancho: 28 },
      { header: 'Teléfono', clave: 'telefono', ancho: 18 },
      { header: 'Alertas médicas', clave: 'alertas', ancho: 30 },
      { header: 'Dieta', clave: 'dieta', ancho: 20 },
      { header: 'Alergias', clave: 'alergias', ancho: 22 },
      { header: 'Medicación', clave: 'medicacion', ancho: 22 },
      { header: 'Tel. emergencia', clave: 'telEmergencia', ancho: 18 },
    ];
    return {
      nombreArchivo: `Campamento_${(query.data?.campamento.titulo ?? 'planilla').replace(/[^a-zA-Z0-9]+/g, '_')}_${obtenerHoyLocalISO()}`,
      nombreHoja: 'Inscriptos',
      columnas,
      filas,
      resumenSuperior: [
        { etiqueta: 'Campamento', valor: query.data?.campamento.titulo ?? '' },
        { etiqueta: 'Filtro', valor: filtro },
        { etiqueta: 'Cantidad', valor: filas.length },
      ],
    };
  };

  const handleEnviarAvisoGrupo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campamentoId || inscripcionesFiltradas.length === 0) return;
    if (!avisoTitulo.trim() || !avisoMensaje.trim()) {
      mostrarToast('Completá título y mensaje para enviar el aviso.', 'advertencia');
      return;
    }
    setEnviandoAviso(true);
    try {
      const creado = await crearAviso({
        titulo: avisoTitulo.trim(),
        mensaje: avisoMensaje.trim(),
        prioridad: avisoPrioridad,
        destinatarioTipo: 'USUARIOS',
        usuariosIds: inscripcionesFiltradas.map((i) => i.usuarioId),
        enviarPush: avisoPush && (canalesAviso?.pushHabilitado ?? true),
        enviarEmail: false,
      });
      invalidarAvisosQueries(queryClient);
      const total = creado?.totalDestinatarios ?? inscripcionesFiltradas.length;
      mostrarToast(`Aviso enviado a ${total} destinatarios.`, 'exito');
      setPanelAvisoAbierto(false);
      setAvisoMensaje('');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo enviar el aviso.'), 'error');
    } finally {
      setEnviandoAviso(false);
    }
  };

  const handleConfirmarPorEducador = async (ins: CampamentoInscripcionDetalle) => {
    if (!campamentoId) return;
    setProcesandoUsuarioId(ins.usuarioId);
    try {
      await gestionarInscripcionCampamento(campamentoId, ins.usuarioId, 'CONFIRMADO');
      await invalidarCampamentosQueries(queryClient);
      mostrarToast(
        `Asistencia confirmada para ${ins.usuario.nombre} ${ins.usuario.apellido}.`,
        'exito',
      );
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo confirmar la asistencia.'), 'error');
    } finally {
      setProcesandoUsuarioId(null);
    }
  };

  const handleBajaPorEducador = (ins: CampamentoInscripcionDetalle) => {
    if (!campamentoId) return;
    const pagado = Number(ins.cargo?.montoPagado ?? 0);
    pedirConfirmacion(
      {
        titulo: `Dar de baja a ${ins.usuario.nombre} ${ins.usuario.apellido}`,
        mensaje: 'Se cancelará su asistencia a este campamento.',
        impacto:
          pagado > 0
            ? `Ya abonó ${formatearMoneda(pagado)}. El cargo se anulará y ese importe pasará automáticamente a su Saldo a favor.`
            : ins.cargo
              ? 'Su deuda pendiente para este campamento se anulará automáticamente.'
              : undefined,
        textoConfirmar: 'Confirmar baja',
        peligroso: true,
        tipoImpacto: pagado > 0 ? 'warn' : 'danger',
      },
      async () => {
        setProcesandoUsuarioId(ins.usuarioId);
        try {
          const res = await gestionarInscripcionCampamento(
            campamentoId,
            ins.usuarioId,
            'CANCELADO',
          );
          await invalidarCampamentosQueries(queryClient);
          mostrarToast(
            res.saldoLiberado > 0
              ? `Baja registrada. Se acreditaron ${formatearMoneda(res.saldoLiberado)} al saldo a favor.`
              : 'Baja registrada y deuda anulada.',
            'exito',
          );
        } catch (err) {
          mostrarToast(traducirErrorAmigable(err, 'No se pudo dar de baja.'), 'error');
        } finally {
          setProcesandoUsuarioId(null);
        }
      },
    );
  };

  const camp = query.data?.campamento;
  const res = query.data?.resumen;
  const balance = query.data?.balance;

  const handleDescargarPdfRapido = async () => {
    if (!query.data) return;
    setDescargandoPdf(true);
    try {
      await descargarCarpetaEmergenciaPdf(query.data);
      mostrarToast('Carpeta de emergencia PDF descargada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo generar la carpeta PDF.'), 'error');
    } finally {
      setDescargandoPdf(false);
    }
  };

  const construirExportBalance = () => {
    const gastos = balance?.gastos ?? [];
    return {
      nombreArchivo: `Balance_${(camp?.titulo ?? 'campamento').replace(/[^a-zA-Z0-9]+/g, '_')}_${obtenerHoyLocalISO()}`,
      nombreHoja: 'Gastos',
      columnas: [
        { header: 'Fecha', formatear: (g: (typeof gastos)[number]) => String(g.fecha).slice(0, 10) },
        { header: 'Descripción', clave: 'descripcion', ancho: 30 },
        { header: 'Rubro', formatear: (g: (typeof gastos)[number]) => g.rubro?.nombre ?? '' },
        { header: 'Cuenta', formatear: (g: (typeof gastos)[number]) => g.cuenta?.nombre ?? '' },
        { header: 'Comprobante', clave: 'comprobanteNro', ancho: 16 },
        { header: 'Monto', clave: 'monto', ancho: 14 },
      ],
      filas: gastos,
      resumenSuperior: [
        { etiqueta: 'Campamento', valor: camp?.titulo ?? '' },
        { etiqueta: 'Facturado', valor: balance?.totalFacturado ?? res?.totalFacturado ?? 0 },
        { etiqueta: 'Recaudado', valor: balance?.totalRecaudado ?? res?.totalRecaudado ?? 0 },
        { etiqueta: 'Pendiente de cobro', valor: balance?.pendienteCobro ?? 0 },
        { etiqueta: 'Total gastos', valor: balance?.totalGastos ?? 0 },
        { etiqueta: 'Resultado neto', valor: balance?.resultadoNeto ?? 0 },
      ],
    };
  };

  const tabItems: SegmentedTabItem<TabDetalle>[] = [
    {
      id: 'inscriptos',
      label: 'Inscriptos',
      icon: <Users className="w-4 h-4" />,
      badge: query.data?.inscripciones.length || undefined,
    },
    ...(puedeVerSalud
      ? [
          {
            id: 'salud' as const,
            label: 'Salud y Dietas',
            icon: <HeartPulse className="w-4 h-4" />,
            badge: totalConAlertas > 0 ? totalConAlertas : undefined,
          },
        ]
      : []),
    {
      id: 'campo',
      label: 'Salida y Retiro',
      icon: <ClipboardCheck className="w-4 h-4" />,
      badge: res?.confirmados || undefined,
    },
    {
      id: 'balance',
      label: 'Balance',
      icon: <Wallet className="w-4 h-4" />,
    },
  ];
  const tabActiva: TabDetalle = tab === 'salud' && !puedeVerSalud ? 'inscriptos' : tab;

  return (
    <Drawer
      abierto={campamentoId !== null}
      onCerrar={onCerrar}
      titulo={camp?.titulo ?? 'Asistencia del campamento'}
      subtitulo={
        camp
          ? `${camp.lugar} · ${formatearFechaLargaUTC(camp.fechaInicio)} al ${formatearFechaLargaUTC(camp.fechaFin)}`
          : 'Cargando…'
      }
      mode="drawer"
      maxWidthClass="sm:max-w-2xl"
      footer={
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onCerrar}
            className="s-btn-ghost s-touch px-4 py-2 rounded-[11px] text-sm cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      }
    >
      {dialogoConfirmacion}

      {query.isLoading ? (
        <div className="py-12 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Cargando detalle del campamento…</span>
        </div>
      ) : query.isError ? (
        <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold text-center space-y-2">
          <p>No se pudo cargar el detalle del campamento.</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="s-btn-sec px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <SegmentedTabs
            items={tabItems}
            activeId={tabActiva}
            onChange={setTab}
            ariaLabel="Secciones del campamento"
          />

          {tabActiva === 'salud' && query.data ? (
            <PanelSaludCampamento detalle={query.data} onCerrarDrawer={onCerrar} />
          ) : tabActiva === 'campo' && campamentoId && query.data ? (
            <PanelCheckinRetiroCampamento
              campamentoId={campamentoId}
              inscripciones={query.data.inscripciones}
            />
          ) : tabActiva === 'balance' && camp ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="s-panel rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-ink-muted">Facturado</div>
                  <div className="text-base font-extrabold s-tabular text-ink">
                    {formatearMoneda(balance?.totalFacturado ?? res?.totalFacturado ?? 0)}
                  </div>
                </div>
                <div className="s-panel rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-ink-muted">Recaudado</div>
                  <div className="text-base font-extrabold s-tabular text-emerald-600 dark:text-emerald-400">
                    {formatearMoneda(balance?.totalRecaudado ?? res?.totalRecaudado ?? 0)}
                  </div>
                </div>
                <div className="s-panel rounded-xl p-3">
                  <div className="text-[11px] font-bold uppercase text-ink-muted">Pendiente cobro</div>
                  <div className="text-base font-extrabold s-tabular text-amber-600 dark:text-amber-400">
                    {formatearMoneda(
                      balance?.pendienteCobro ??
                        Math.max(0, (res?.totalFacturado ?? 0) - (res?.totalRecaudado ?? 0)),
                    )}
                  </div>
                </div>
                {balance?.puedeVerGastos && (
                  <>
                    <div className="s-panel rounded-xl p-3">
                      <div className="text-[11px] font-bold uppercase text-ink-muted">Gastos</div>
                      <div className="text-base font-extrabold s-tabular text-rose-600 dark:text-rose-400">
                        {formatearMoneda(balance.totalGastos ?? 0)}
                      </div>
                    </div>
                    <div className="s-panel rounded-xl p-3 col-span-2">
                      <div className="text-[11px] font-bold uppercase text-ink-muted">Resultado neto (Recaudado - Gastos)</div>
                      <div
                        className={`text-lg font-extrabold s-tabular ${
                          (balance.resultadoNeto ?? 0) >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatearMoneda(balance.resultadoNeto ?? 0)}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {balance?.puedeVerGastos ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted">
                      Gastos vinculados ({balance.gastos.length})
                    </h4>
                    <div className="flex items-center gap-2">
                      {balance.gastos.length > 0 && (
                        <BotonExportar
                          size="sm"
                          texto="Exportar balance"
                          onExportarExcel={() => exportarAExcel(construirExportBalance())}
                          onExportarCSV={() => exportarACSV(construirExportBalance())}
                        />
                      )}
                      {caps.canRegistrarGastos && !esHistorico && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => setModalGastoAbierto(true)}
                        >
                          <PlusCircle className="w-4 h-4" />
                          <span>Registrar gasto</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {balance.gastos.length === 0 ? (
                    <div className="s-panel rounded-2xl p-6 text-center space-y-1">
                      <p className="text-sm font-bold text-ink">Sin gastos vinculados todavía</p>
                      <p className="text-xs text-ink-muted">
                        Registrá un gasto acá o asociá un gasto existente a este campamento desde Tesorería.
                      </p>
                    </div>
                  ) : (
                    <div className="s-panel rounded-2xl divide-y divide-rule overflow-hidden">
                      {balance.gastos.map((g) => (
                        <div key={g.id} className="px-3.5 py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-ink truncate">{g.descripcion}</div>
                            <div className="text-xs text-ink-muted truncate">
                              {String(g.fecha).slice(0, 10)}
                              {g.rubro?.nombre ? ` · ${g.rubro.nombre}` : ''}
                              {g.cuenta?.nombre ? ` · ${g.cuenta.nombre}` : ''}
                              {g.comprobanteNro ? ` · Comp. #${g.comprobanteNro}` : ''}
                            </div>
                          </div>
                          <span className="text-sm font-extrabold s-tabular text-rose-600 dark:text-rose-400 shrink-0">
                            {formatearMoneda(g.monto)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="s-panel rounded-2xl p-6 text-center text-xs text-ink-muted">
                  El detalle de gastos requiere permiso de consulta de caja en Tesorería.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {res && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="s-panel rounded-xl p-3">
                <div className="text-[11px] font-bold uppercase text-ink-muted">Confirmados</div>
                <div className="text-xl font-extrabold s-tabular text-emerald-600 dark:text-emerald-400">
                  {res.confirmados}
                </div>
              </div>
              <div className="s-panel rounded-xl p-3">
                <div className="text-[11px] font-bold uppercase text-ink-muted">Pendientes</div>
                <div className="text-xl font-extrabold s-tabular text-amber-600 dark:text-amber-400">
                  {res.pendientes}
                </div>
              </div>
              <div className="s-panel rounded-xl p-3">
                <div className="text-[11px] font-bold uppercase text-ink-muted">No asisten</div>
                <div className="text-xl font-extrabold s-tabular text-ink-2">
                  {res.noAsisten + res.cancelados}
                </div>
              </div>
              <div className="s-panel rounded-xl p-3">
                <div className="text-[11px] font-bold uppercase text-ink-muted">Recaudado</div>
                <div className="text-base font-extrabold s-tabular text-ink">
                  {formatearMoneda(res.totalRecaudado)}
                </div>
                <div className="text-[11px] text-ink-muted s-tabular">
                  de {formatearMoneda(res.totalFacturado)}
                </div>
              </div>
            </div>
          )}

          {/* Filtros y acciones de planilla / aviso */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'TODOS', label: `Todos (${query.data?.inscripciones.length ?? 0})` },
                  { id: 'CONFIRMADO', label: `Confirmados (${res?.confirmados ?? 0})` },
                  { id: 'PENDIENTE', label: `Pendientes (${res?.pendientes ?? 0})` },
                  {
                    id: 'NO_ASISTE',
                    label: `No asisten (${(res?.noAsisten ?? 0) + (res?.cancelados ?? 0)})`,
                  },
                  { id: 'SIN_FICHA', label: 'Confirmados sin ficha' },
                  { id: 'CON_DEUDA', label: 'Con deuda' },
                  ...(totalConAlertas > 0
                    ? [{ id: 'CON_ALERTAS' as const, label: `Alertas médicas (${totalConAlertas})` }]
                    : []),
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltro(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                    filtro === f.id
                      ? 'bg-brand text-brand-contrast border-brand'
                      : 'bg-surface text-ink-2 border-rule hover:bg-paper-2'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {inscripcionesFiltradas.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <BotonExportar
                  size="sm"
                  tituloSeccionPrincipal="Planilla de campamento"
                  onExportarExcel={() => exportarAExcel(construirExportCampamento())}
                  onExportarCSV={() => exportarACSV(construirExportCampamento())}
                  tituloTooltip="Exportar planilla filtrada (incluye alertas médicas si tenés permiso)"
                />
                {puedeVerSalud && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={descargandoPdf}
                    onClick={() => void handleDescargarPdfRapido()}
                  >
                    <FileDown className="w-4 h-4 text-brand" />
                    <span>Carpeta PDF</span>
                  </Button>
                )}
                {caps.canSendAvisos && !esHistorico && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      if (!panelAvisoAbierto && !avisoTitulo && camp?.titulo) {
                        setAvisoTitulo(`Campamento: ${camp.titulo}`);
                      }
                      setPanelAvisoAbierto((v) => !v);
                    }}
                  >
                    <Bell className="w-4 h-4 text-brand" />
                    <span>Avisar a este grupo ({inscripcionesFiltradas.length})</span>
                  </Button>
                )}
              </div>
            )}

            {panelAvisoAbierto && (
              <form
                onSubmit={(e) => void handleEnviarAvisoGrupo(e)}
                className="s-panel rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <Input
                      label="Título del aviso"
                      value={avisoTitulo}
                      onChange={(e) => setAvisoTitulo(e.target.value)}
                      maxLength={150}
                      required
                    />
                  </div>
                  <Select
                    label="Prioridad"
                    value={avisoPrioridad}
                    onChange={(e) => setAvisoPrioridad(e.target.value as PrioridadAviso)}
                  >
                    <option value="NORMAL">Normal</option>
                    <option value="IMPORTANTE">Importante</option>
                    <option value="URGENTE">Urgente</option>
                  </Select>
                </div>
                <Textarea
                  label={`Mensaje para ${inscripcionesFiltradas.length} destinatarios`}
                  rows={2}
                  value={avisoMensaje}
                  onChange={(e) => setAvisoMensaje(e.target.value)}
                  maxLength={2000}
                  required
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    className={`inline-flex items-center gap-2 text-xs font-semibold ${
                      canalesAviso && !canalesAviso.pushHabilitado
                        ? 'text-ink-muted cursor-not-allowed opacity-60'
                        : 'text-ink-2 cursor-pointer'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={avisoPush && (canalesAviso?.pushHabilitado ?? true)}
                      disabled={canalesAviso ? !canalesAviso.pushHabilitado : false}
                      onChange={(e) => setAvisoPush(e.target.checked)}
                      className="w-4 h-4 rounded accent-brand"
                    />
                    <span>
                      {canalesAviso && !canalesAviso.pushHabilitado
                        ? 'Push no disponible en el servidor'
                        : 'Enviar notificación push'}
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setPanelAvisoAbierto(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" variant="primary" size="sm" loading={enviandoAviso}>
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar</span>
                    </Button>
                  </div>
                </div>
              </form>
            )}
          </div>

          {inscripcionesFiltradas.length === 0 ? (
            <p className="py-8 text-center text-sm text-ink-muted">
              No hay miembros para el filtro seleccionado.
            </p>
          ) : (
            <div className="space-y-2.5">
              {inscripcionesFiltradas.map((ins) => {
                const cargoCfg = ins.cargo
                  ? ESTADO_CARGO_CONFIG[ins.cargo.estado] ?? ESTADO_CARGO_CONFIG.PENDIENTE
                  : null;
                const ocupado = procesandoUsuarioId === ins.usuarioId;
                const infoMedica = infoMedicaPorUsuario.get(ins.usuarioId);
                const snap = (ins.usuario.snapshotLegajo ?? {}) as Record<string, unknown>;
                const telLlamar =
                  ins.usuario.telefonoContacto ||
                  infoMedica?.telEmergencia1 ||
                  (typeof snap.tel_emergencia_1 === 'string' && snap.tel_emergencia_1) ||
                  (typeof snap.emergencia_telefono === 'string' && snap.emergencia_telefono) ||
                  null;
                return (
                  <div key={ins.id} className="s-panel rounded-2xl p-3.5 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        {caps.canViewMiembros ? (
                          <Link
                            to={`/miembros/${ins.usuarioId}`}
                            onClick={onCerrar}
                            className="text-sm font-extrabold text-ink hover:text-brand inline-flex items-center gap-1 transition-colors"
                          >
                            <span>
                              {ins.usuario.apellido}, {ins.usuario.nombre}
                            </span>
                            <ExternalLink className="w-3 h-3 opacity-60 shrink-0" />
                          </Link>
                        ) : (
                          <div className="text-sm font-extrabold text-ink">
                            {ins.usuario.apellido}, {ins.usuario.nombre}
                          </div>
                        )}
                        <div className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                          {ins.usuario.dni && <span>DNI {ins.usuario.dni}</span>}
                          {ins.usuario.unidadNombre && (
                            <span>{ins.usuario.dni ? `· ${ins.usuario.unidadNombre}` : ins.usuario.unidadNombre}</span>
                          )}
                          {telLlamar && (
                            <a
                              href={`tel:${telLlamar}`}
                              className="inline-flex items-center gap-1 font-bold text-brand hover:underline"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{telLlamar}</span>
                            </a>
                          )}
                        </div>
                        {ins.observaciones && (
                          <p className="text-xs text-ink-2 mt-1">
                            <span className="font-bold">Obs.:</span> {ins.observaciones}
                          </p>
                        )}
                        {infoMedica && (infoMedica.tieneAlertas || infoMedica.grupoSanguineo) && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {infoMedica.grupoSanguineo && (
                              <span className="px-2 py-0.5 rounded-md bg-paper-2 border border-rule text-[11px] font-bold text-ink-2">
                                Grupo {infoMedica.grupoSanguineo}
                              </span>
                            )}
                            {infoMedica.alertas.slice(0, 4).map((al, idx) => (
                              <span
                                key={`${ins.usuarioId}-al-${idx}`}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 ${
                                  al.critico ? 's-badge-err' : 's-badge-warn'
                                }`}
                              >
                                <HeartPulse className="w-3 h-3" />
                                <span>{al.titulo}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        {ins.estado === 'CONFIRMADO' && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-ok inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Confirmado</span>
                          </span>
                        )}
                        {ins.estado === 'PENDIENTE' && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold s-badge-warn inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Pendiente</span>
                          </span>
                        )}
                        {(ins.estado === 'NO_ASISTE' || ins.estado === 'CANCELADO') && (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-paper-2 text-ink-muted border border-rule">
                            {ins.estado === 'NO_ASISTE' ? 'No asiste' : 'Baja'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-rule text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {caps.canViewMiembros && tienePermisoUnidadOGlobal('legajos.ver') ? (
                          <Link
                            to={`/miembros/${ins.usuarioId}?tab=ficha`}
                            onClick={onCerrar}
                            className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                              ins.fichaValidada
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            {ins.fichaValidada ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5" />
                            )}
                            <span>{ins.fichaValidada ? 'Ficha médica al día' : 'Sin ficha validada'}</span>
                          </Link>
                        ) : ins.fichaValidada ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ficha médica al día</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Sin ficha validada</span>
                          </span>
                        )}

                        {ins.cargo && cargoCfg && (
                          caps.canViewMiembros && caps.canViewCuotas ? (
                            <Link
                              to={`/miembros/${ins.usuarioId}?tab=cuotas`}
                              onClick={onCerrar}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border hover:opacity-85 transition-opacity ${cargoCfg.badgeClass}`}
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>
                                {cargoCfg.label} · {formatearMoneda(ins.cargo.montoPagado)} /{' '}
                                {formatearMoneda(ins.cargo.montoFinal)}
                              </span>
                            </Link>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border ${cargoCfg.badgeClass}`}
                            >
                              <CreditCard className="w-3 h-3" />
                              <span>
                                {cargoCfg.label} · {formatearMoneda(ins.cargo.montoPagado)} /{' '}
                                {formatearMoneda(ins.cargo.montoFinal)}
                              </span>
                            </span>
                          )
                        )}
                      </div>

                      {caps.canEditCampamentos && !esHistorico && (
                        <div className="flex items-center gap-1.5">
                          {ins.estado !== 'CONFIRMADO' && (
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => void handleConfirmarPorEducador(ins)}
                              className="s-btn-sec px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-brand" />
                              <span>Confirmar</span>
                            </button>
                          )}
                          {ins.estado === 'CONFIRMADO' && (
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => handleBajaPorEducador(ins)}
                              className="s-btn-danger-ghost px-2.5 py-1 rounded-lg text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                            >
                              <UserX className="w-3.5 h-3.5" />
                              <span>Dar de baja</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
            </div>
          )}
        </div>
      )}

      {camp && (
        <ModalRegistrarGasto
          abierto={modalGastoAbierto}
          campamentoIdInicial={camp.id}
          onCerrar={() => setModalGastoAbierto(false)}
          onGastoRegistrado={(msg) => {
            mostrarToast(msg, 'exito');
            void invalidarCampamentosQueries(queryClient);
          }}
        />
      )}
    </Drawer>
  );
};
