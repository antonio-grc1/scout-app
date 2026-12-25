import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  formatearFecha,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  ESTADO_DOC_EDUCADOR_LABEL,
  TIPO_DOC_EDUCADOR_LABEL,
  actualizarDocumentoEducador,
  crearDocumentoEducador,
  descargarArchivoDocumentoEducador,
  eliminarDocumentoEducador,
  listarDocumentosEducador,
  listarEducadoresParaDocs,
  type ArchivoUploadPayload,
  type DocumentoEducadorItem,
  type EstadoDocumentoEducadorCalculado,
  type TipoDocumentoEducador,
} from '../../services/documentosEducador.service';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import {
  exportarACSV,
  exportarAExcel,
  type ColumnaExportacion,
} from '../../utils/exportadorPlanillas';
import {
  BotonExportar,
  Button,
  ConfirmImpactDialog,
  Drawer,
  Input,
  KpiCard,
  Select,
  Textarea,
} from '../../components/ui';

interface PanelDocsEducadoresProps {
  unidadIdFiltro?: number;
}

const BADGE_ESTADO: Record<EstadoDocumentoEducadorCalculado, string> = {
  VENCIDO: 's-badge-err',
  POR_VENCER: 's-badge-warn',
  VIGENTE: 's-badge-ok',
  EN_TRAMITE: 's-badge-info',
};

const MIMES_VALIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

function leerArchivoBase64(file: File): Promise<ArchivoUploadPayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({
        nombreOriginal: file.name,
        mimeType: file.type as ArchivoUploadPayload['mimeType'],
        contenidoBase64: base64,
      });
    };
    reader.onerror = () => reject(new Error('No pudimos leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function textoVencimiento(doc: DocumentoEducadorItem): string {
  if (doc.enTramite) return 'En trámite';
  if (!doc.fechaVencimiento) return 'Sin vencimiento';
  if (doc.diasRestantes === null) return formatearFecha(doc.fechaVencimiento);
  if (doc.diasRestantes < 0) {
    const d = Math.abs(doc.diasRestantes);
    return `Venció hace ${d} ${d === 1 ? 'día' : 'días'}`;
  }
  if (doc.diasRestantes === 0) return 'Vence hoy';
  if (doc.diasRestantes <= 30) {
    return `Vence en ${doc.diasRestantes} ${doc.diasRestantes === 1 ? 'día' : 'días'}`;
  }
  return `Vence ${formatearFecha(doc.fechaVencimiento)}`;
}

export const PanelDocsEducadores: React.FC<PanelDocsEducadoresProps> = ({ unidadIdFiltro }) => {
  const usuarioId = useAuthStore((s) => s.usuario?.id ?? null);
  const caps = useCapabilities();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [busqueda, setBusqueda] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<'ALL' | TipoDocumentoEducador>('ALL');
  const [filtroEstado, setFiltroEstado] = useState<'TODOS' | EstadoDocumentoEducadorCalculado>(
    'TODOS',
  );

  // Drawer
  const [drawerAbierto, setDrawerAbierto] = useState(false);
  const [editando, setEditando] = useState<DocumentoEducadorItem | null>(null);
  const [formUsuarioId, setFormUsuarioId] = useState<string>('');
  const [formTipo, setFormTipo] = useState<TipoDocumentoEducador>('APTO_FISICO');
  const [formTitulo, setFormTitulo] = useState('');
  const [formFechaEmision, setFormFechaEmision] = useState('');
  const [formFechaVenc, setFormFechaVenc] = useState('');
  const [formEnTramite, setFormEnTramite] = useState(false);
  const [formObs, setFormObs] = useState('');
  const [formArchivo, setFormArchivo] = useState<ArchivoUploadPayload | null>(null);
  const [formEliminarArchivo, setFormEliminarArchivo] = useState(false);
  const [docAEliminar, setDocAEliminar] = useState<DocumentoEducadorItem | null>(null);

  const docsQuery = useQuery({
    queryKey: ['docs-educadores', usuarioId, unidadIdFiltro ?? 'ALL'],
    enabled: Boolean(usuarioId),
    staleTime: 20_000,
    queryFn: () =>
      listarDocumentosEducador(unidadIdFiltro ? { unidadId: unidadIdFiltro } : undefined),
  });

  const educadoresQuery = useQuery({
    queryKey: ['docs-educadores-lista', usuarioId],
    enabled: Boolean(usuarioId) && drawerAbierto && !editando,
    staleTime: 60_000,
    queryFn: listarEducadoresParaDocs,
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['docs-educadores'] });
  };

  const guardarMutation = useMutation({
    mutationFn: () => {
      if (editando) {
        return actualizarDocumentoEducador(editando.id, {
          tipo: formTipo,
          titulo: formTitulo.trim(),
          fechaEmision: formFechaEmision || null,
          fechaVencimiento: formFechaVenc || null,
          enTramite: formEnTramite,
          observaciones: formObs.trim() || null,
          ...(formArchivo ? { archivo: formArchivo } : {}),
          ...(formEliminarArchivo && !formArchivo ? { eliminarArchivo: true } : {}),
        });
      }
      const targetId = formUsuarioId ? Number(formUsuarioId) : undefined;
      return crearDocumentoEducador({
        ...(targetId ? { usuarioId: targetId } : {}),
        tipo: formTipo,
        titulo: formTitulo.trim(),
        fechaEmision: formFechaEmision || null,
        fechaVencimiento: formFechaVenc || null,
        enTramite: formEnTramite,
        observaciones: formObs.trim() || null,
        ...(formArchivo ? { archivo: formArchivo } : {}),
      });
    },
    onSuccess: () => {
      mostrarToast(editando ? 'Documento actualizado.' : 'Documento registrado.');
      setDrawerAbierto(false);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar el documento.'), 'error');
    },
  });

  const eliminarMutation = useMutation({
    mutationFn: (id: number) => eliminarDocumentoEducador(id),
    onSuccess: () => {
      mostrarToast('Documento eliminado.');
      setDocAEliminar(null);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos eliminar el documento.'), 'error');
    },
  });

  const docs = useMemo(() => docsQuery.data ?? [], [docsQuery.data]);

  const kpis = useMemo(() => {
    let vigentes = 0;
    let porVencer = 0;
    let vencidos = 0;
    for (const d of docs) {
      if (d.estadoCalculado === 'VIGENTE') vigentes += 1;
      else if (d.estadoCalculado === 'POR_VENCER') porVencer += 1;
      else if (d.estadoCalculado === 'VENCIDO') vencidos += 1;
    }
    return { total: docs.length, vigentes, porVencer, vencidos };
  }, [docs]);

  const docsFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return docs.filter((d) => {
      if (filtroTipo !== 'ALL' && d.tipo !== filtroTipo) return false;
      if (filtroEstado !== 'TODOS' && d.estadoCalculado !== filtroEstado) return false;
      if (q) {
        const texto = `${d.usuario.apellido} ${d.usuario.nombre} ${d.titulo} ${TIPO_DOC_EDUCADOR_LABEL[d.tipo]} ${d.observaciones ?? ''}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [docs, filtroTipo, filtroEstado, busqueda]);

  const puedeEditar = caps.canCompleteLegajos;

  const abrirNuevo = () => {
    setEditando(null);
    setFormUsuarioId(usuarioId ? String(usuarioId) : '');
    setFormTipo('APTO_FISICO');
    setFormTitulo('');
    setFormFechaEmision('');
    setFormFechaVenc('');
    setFormEnTramite(false);
    setFormObs('');
    setFormArchivo(null);
    setFormEliminarArchivo(false);
    setDrawerAbierto(true);
  };

  const abrirEditar = (doc: DocumentoEducadorItem) => {
    setEditando(doc);
    setFormUsuarioId(String(doc.usuarioId));
    setFormTipo(doc.tipo);
    setFormTitulo(doc.titulo);
    setFormFechaEmision(doc.fechaEmision ? doc.fechaEmision.slice(0, 10) : '');
    setFormFechaVenc(doc.fechaVencimiento ? doc.fechaVencimiento.slice(0, 10) : '');
    setFormEnTramite(doc.enTramite);
    setFormObs(doc.observaciones ?? '');
    setFormArchivo(null);
    setFormEliminarArchivo(false);
    setDrawerAbierto(true);
  };

  const handleSeleccionarArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!MIMES_VALIDOS.has(file.type)) {
      mostrarToast('Usá un archivo PDF, JPG, PNG o WebP.', 'error');
      return;
    }
    const maxBytes = file.type === 'application/pdf' ? 2 * 1024 * 1024 : 512 * 1024;
    if (file.size > maxBytes) {
      mostrarToast(
        file.type === 'application/pdf'
          ? 'El PDF no puede superar los 2 MB.'
          : 'La imagen no puede superar los 512 KB.',
        'error',
      );
      return;
    }
    try {
      const payload = await leerArchivoBase64(file);
      setFormArchivo(payload);
      setFormEliminarArchivo(false);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err), 'error');
    }
  };

  const handleVerArchivo = async (doc: DocumentoEducadorItem) => {
    try {
      const blob = await descargarArchivoDocumentoEducador(doc.id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos abrir el adjunto.'), 'error');
    }
  };

  const construirExport = () => {
    const columnas: ColumnaExportacion<DocumentoEducadorItem>[] = [
      { header: 'Educador', formatear: (d) => `${d.usuario.apellido}, ${d.usuario.nombre}`, ancho: 26 },
      {
        header: 'Unidad',
        formatear: (d) => d.usuario.asignaciones?.[0]?.unidad?.nombre ?? 'Sin sección',
        ancho: 20,
      },
      { header: 'Tipo', formatear: (d) => TIPO_DOC_EDUCADOR_LABEL[d.tipo], ancho: 22 },
      { header: 'Título', clave: 'titulo', ancho: 28 },
      { header: 'Estado', formatear: (d) => ESTADO_DOC_EDUCADOR_LABEL[d.estadoCalculado], ancho: 14 },
      {
        header: 'Emisión',
        formatear: (d) => (d.fechaEmision ? formatearFecha(d.fechaEmision) : ''),
        ancho: 14,
      },
      {
        header: 'Vencimiento',
        formatear: (d) => (d.fechaVencimiento ? formatearFecha(d.fechaVencimiento) : ''),
        ancho: 14,
      },
      { header: 'Observaciones', formatear: (d) => d.observaciones ?? '', ancho: 30 },
    ];
    return {
      nombreArchivo: `Docs_Educadores_${hoyArgentinaIso()}`,
      nombreHoja: 'Documentación',
      columnas,
      filas: docsFiltrados,
      resumenSuperior: [
        { etiqueta: 'Total documentos', valor: docsFiltrados.length },
        { etiqueta: 'Vencidos', valor: kpis.vencidos },
        { etiqueta: 'Por vencer (30 d)', valor: kpis.porVencer },
      ],
    };
  };

  return (
    <div className="space-y-4 s-anim-tab">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard
          label="Total"
          value={docsQuery.isLoading ? '—' : String(kpis.total)}
          hint="Documentos registrados"
          tone="neutral"
        />
        <KpiCard
          label="Vigentes"
          value={docsQuery.isLoading ? '—' : String(kpis.vigentes)}
          hint="Al día"
          tone="ok"
        />
        <KpiCard
          label="Por vencer"
          value={docsQuery.isLoading ? '—' : String(kpis.porVencer)}
          hint="Próximos 30 días"
          tone={kpis.porVencer > 0 ? 'warn' : 'neutral'}
        />
        <KpiCard
          label="Vencidos"
          value={docsQuery.isLoading ? '—' : String(kpis.vencidos)}
          hint="Requieren renovación"
          tone={kpis.vencidos > 0 ? 'warn' : 'ok'}
        />
      </div>

      <div className="s-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por educador, título o tipo..."
              className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
            />
            {busqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="w-full sm:w-56">
            <Select
              label="Tipo"
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value as 'ALL' | TipoDocumentoEducador)}
            >
              <option value="ALL">Todos los tipos</option>
              {(Object.keys(TIPO_DOC_EDUCADOR_LABEL) as TipoDocumentoEducador[]).map((t) => (
                <option key={t} value={t}>
                  {TIPO_DOC_EDUCADOR_LABEL[t]}
                </option>
              ))}
            </Select>
          </div>

          <BotonExportar
            size="md"
            disabled={docsFiltrados.length === 0}
            tituloSeccionPrincipal="Documentación filtrada"
            onExportarExcel={() => exportarAExcel(construirExport())}
            onExportarCSV={() => exportarACSV(construirExport())}
            tituloTooltip="Exportar vencimientos"
          />

          {puedeEditar && (
            <Button type="button" variant="primary" size="md" onClick={abrirNuevo}>
              <Plus className="w-4 h-4" />
              <span>Cargar documento</span>
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['TODOS', 'VENCIDO', 'POR_VENCER', 'VIGENTE', 'EN_TRAMITE'] as const).map((est) => (
            <button
              key={est}
              type="button"
              onClick={() => setFiltroEstado(est)}
              className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                filtroEstado === est
                  ? 'bg-brand text-brand-contrast border-brand'
                  : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
              }`}
            >
              {est === 'TODOS' ? 'Todos' : ESTADO_DOC_EDUCADOR_LABEL[est]}
            </button>
          ))}
        </div>
      </div>

      {docsQuery.isLoading ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Cargando documentación…</span>
        </div>
      ) : docsQuery.isError ? (
        <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
          <span>No pudimos cargar la documentación de educadores.</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void docsQuery.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : docsFiltrados.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
          <ShieldCheck className="w-7 h-7 mx-auto opacity-50" />
          <p className="font-bold text-ink">Sin documentos registrados para este filtro</p>
          <p>
            Cargá antecedentes penales, apto físico, RCP o formación scout para controlar vencimientos.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {docsFiltrados.map((d) => {
            const unidad = d.usuario.asignaciones?.[0]?.unidad?.nombre ?? 'Sin sección';
            return (
              <article
                key={d.id}
                className="s-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-ink text-base">{d.titulo}</h3>
                    <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-2">
                      {TIPO_DOC_EDUCADOR_LABEL[d.tipo]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_ESTADO[d.estadoCalculado]}`}
                    >
                      {ESTADO_DOC_EDUCADOR_LABEL[d.estadoCalculado]}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                    <span className="font-semibold text-ink-2">
                      {d.usuario.apellido}, {d.usuario.nombre}
                    </span>
                    <span>{unidad}</span>
                    <span>{textoVencimiento(d)}</span>
                    {d.fechaEmision && <span>Emitido: {formatearFecha(d.fechaEmision)}</span>}
                  </div>

                  {d.observaciones && <p className="text-xs text-ink-2">{d.observaciones}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {d.tieneArchivo && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleVerArchivo(d)}
                    >
                      <Paperclip className="w-4 h-4" />
                      <span>Ver adjunto</span>
                    </Button>
                  )}
                  {puedeEditar && (
                    <>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => abrirEditar(d)}
                        aria-label="Editar documento"
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setDocAEliminar(d)}
                        aria-label="Eliminar documento"
                      >
                        <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      </Button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Drawer alta / edición */}
      <Drawer
        abierto={drawerAbierto}
        onCerrar={() => {
          if (!guardarMutation.isPending) setDrawerAbierto(false);
        }}
        titulo={editando ? 'Editar documento' : 'Cargar documento de educador'}
        subtitulo={
          editando
            ? `${editando.usuario.apellido}, ${editando.usuario.nombre}`
            : 'Registrá certificados con fecha de vencimiento y adjunto opcional'
        }
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDrawerAbierto(false)}
              disabled={guardarMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => guardarMutation.mutate()}
              disabled={guardarMutation.isPending || formTitulo.trim().length < 2}
            >
              {guardarMutation.isPending ? 'Guardando…' : 'Guardar documento'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {!editando && (
            <Select
              label="Educador"
              value={formUsuarioId}
              onChange={(e) => setFormUsuarioId(e.target.value)}
              disabled={educadoresQuery.isLoading}
            >
              {(educadoresQuery.data ?? []).map((ed) => (
                <option key={ed.id} value={String(ed.id)}>
                  {ed.apellido}, {ed.nombre}
                  {ed.asignaciones?.[0]?.unidad?.nombre
                    ? ` — ${ed.asignaciones[0].unidad.nombre}`
                    : ''}
                </option>
              ))}
            </Select>
          )}

          <Select
            label="Tipo de documento"
            value={formTipo}
            onChange={(e) => setFormTipo(e.target.value as TipoDocumentoEducador)}
          >
            {(Object.keys(TIPO_DOC_EDUCADOR_LABEL) as TipoDocumentoEducador[]).map((t) => (
              <option key={t} value={t}>
                {TIPO_DOC_EDUCADOR_LABEL[t]}
              </option>
            ))}
          </Select>

          <Input
            label="Título"
            value={formTitulo}
            onChange={(e) => setFormTitulo(e.target.value)}
            placeholder="Ej: Antecedentes penales 2026"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Fecha de emisión (opcional)"
              type="date"
              value={formFechaEmision}
              onChange={(e) => setFormFechaEmision(e.target.value)}
            />
            <Input
              label="Fecha de vencimiento (opcional)"
              type="date"
              value={formFechaVenc}
              disabled={formEnTramite}
              onChange={(e) => setFormFechaVenc(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2.5 text-sm font-semibold text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={formEnTramite}
              onChange={(e) => setFormEnTramite(e.target.checked)}
              className="w-4 h-4 rounded accent-brand"
            />
            <span>En trámite (no genera alerta de vencimiento todavía)</span>
          </label>

          {/* Adjunto */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-ink-2">Archivo adjunto (opcional)</span>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => void handleSeleccionarArchivo(e)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="w-4 h-4" />
                <span>{formArchivo ? 'Cambiar archivo' : 'Subir PDF o imagen'}</span>
              </Button>
              {formArchivo && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                  <FileText className="w-3.5 h-3.5" />
                  {formArchivo.nombreOriginal}
                  <button
                    type="button"
                    onClick={() => setFormArchivo(null)}
                    className="text-ink-muted hover:text-rose-600 cursor-pointer"
                    aria-label="Quitar archivo seleccionado"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {!formArchivo && editando?.tieneArchivo && !formEliminarArchivo && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                  <Paperclip className="w-3.5 h-3.5" />
                  {editando.archivoNombre ?? 'Adjunto actual'}
                  <button
                    type="button"
                    onClick={() => setFormEliminarArchivo(true)}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    Quitar
                  </button>
                </span>
              )}
            </div>
            <p className="text-[11px] text-ink-muted">PDF hasta 2 MB o imagen JPG/PNG/WebP hasta 512 KB.</p>
          </div>

          <Textarea
            label="Observaciones (opcional)"
            rows={3}
            maxLength={500}
            value={formObs}
            onChange={(e) => setFormObs(e.target.value)}
            placeholder="Notas adicionales, entidad emisora o número de certificado."
          />
        </div>
      </Drawer>

      <ConfirmImpactDialog
        abierto={docAEliminar !== null}
        onCerrar={() => setDocAEliminar(null)}
        onConfirmar={() => {
          if (docAEliminar) eliminarMutation.mutate(docAEliminar.id);
        }}
        titulo="Eliminar documento"
        mensaje={
          docAEliminar
            ? `Se eliminará "${docAEliminar.titulo}" de ${docAEliminar.usuario.apellido}, ${docAEliminar.usuario.nombre}.`
            : ''
        }
        textoConfirmar="Eliminar"
        tipoImpacto="danger"
        peligroso
        cargando={eliminarMutation.isPending}
      />
    </div>
  );
};
