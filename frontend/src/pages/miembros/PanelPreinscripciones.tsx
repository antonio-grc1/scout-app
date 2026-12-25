import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Link2,
  Loader2,
  Mail,
  Phone,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  calcularEdadAlCorte30Junio,
  formatearFecha,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  ESTADO_PREINSCRIPCION_LABEL,
  actualizarPreinscripcion,
  convertirPreinscripcion,
  eliminarPreinscripcion,
  listarPreinscripciones,
  type EstadoPreinscripcion,
  type PreinscripcionItem,
} from '../../services/preinscripciones.service';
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

interface PanelPreinscripcionesProps {
  unidades: Array<{ id: number; nombre: string }>;
  roles: Array<{ id: number; nombre: string; tipoMiembro?: string }>;
  unidadIdFiltro?: number;
  onMiembroCreado: () => void;
}

const BADGE_ESTADO: Record<EstadoPreinscripcion, string> = {
  NUEVA: 's-badge-info',
  EN_LISTA_ESPERA: 's-badge-warn',
  CONTACTADA: 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30',
  CONVERTIDA: 's-badge-ok',
  DESCARTADA: 'bg-paper-2 border border-rule text-ink-muted',
};

export const PanelPreinscripciones: React.FC<PanelPreinscripcionesProps> = ({
  unidades,
  roles,
  unidadIdFiltro,
  onMiembroCreado,
}) => {
  const caps = useCapabilities();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();

  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<'TODAS' | EstadoPreinscripcion>('TODAS');

  // Drawer gestionar
  const [gestionTarget, setGestionTarget] = useState<PreinscripcionItem | null>(null);
  const [gesEstado, setGesEstado] = useState<Exclude<EstadoPreinscripcion, 'CONVERTIDA'>>('CONTACTADA');
  const [gesUnidadId, setGesUnidadId] = useState<string>('');
  const [gesDni, setGesDni] = useState('');
  const [gesNotas, setGesNotas] = useState('');

  // Drawer convertir
  const [convTarget, setConvTarget] = useState<PreinscripcionItem | null>(null);
  const [convDni, setConvDni] = useState('');
  const [convUnidadId, setConvUnidadId] = useState<string>('');
  const [convRolId, setConvRolId] = useState<string>('');
  const [altaResultado, setAltaResultado] = useState<{
    nombre: string;
    dni: string;
    claveTemporal?: string;
  } | null>(null);

  const [aEliminar, setAEliminar] = useState<PreinscripcionItem | null>(null);

  const query = useQuery({
    queryKey: ['preinscripciones', unidadIdFiltro ?? 'ALL'],
    staleTime: 20_000,
    queryFn: () =>
      listarPreinscripciones(unidadIdFiltro ? { unidadId: unidadIdFiltro } : undefined),
  });

  const invalidar = () => {
    void queryClient.invalidateQueries({ queryKey: ['preinscripciones'] });
  };

  const actualizarMutation = useMutation({
    mutationFn: () => {
      if (!gestionTarget) throw new Error('Sin solicitud seleccionada');
      return actualizarPreinscripcion(gestionTarget.id, {
        ...(gestionTarget.estado !== 'CONVERTIDA' ? { estado: gesEstado } : {}),
        unidadSugeridaId: gesUnidadId ? Number(gesUnidadId) : null,
        dni: gesDni.trim() || null,
        notasInternas: gesNotas.trim() || null,
      });
    },
    onSuccess: () => {
      mostrarToast('Pre-inscripción actualizada.');
      setGestionTarget(null);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar los cambios.'), 'error');
    },
  });

  const convertirMutation = useMutation({
    mutationFn: () => {
      if (!convTarget) throw new Error('Sin solicitud seleccionada');
      return convertirPreinscripcion(convTarget.id, {
        dni: convDni.replace(/\D/g, ''),
        unidadId: Number(convUnidadId),
        rolId: Number(convRolId),
      });
    },
    onSuccess: (res) => {
      setAltaResultado({
        nombre: `${res.miembro.nombre} ${res.miembro.apellido}`,
        dni: res.miembro.dni,
        claveTemporal: res.miembro.claveTemporal,
      });
      invalidar();
      onMiembroCreado();
      mostrarToast('¡Miembro dado de alta en el padrón!');
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos dar de alta al miembro.'), 'error');
    },
  });

  const eliminarMutation = useMutation({
    mutationFn: (id: number) => eliminarPreinscripcion(id),
    onSuccess: () => {
      mostrarToast('Solicitud eliminada.');
      setAEliminar(null);
      invalidar();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos eliminar la solicitud.'), 'error');
    },
  });

  const lista = useMemo(() => query.data ?? [], [query.data]);

  const kpis = useMemo(() => {
    let nuevas = 0;
    let espera = 0;
    let contactadas = 0;
    let convertidas = 0;
    for (const p of lista) {
      if (p.estado === 'NUEVA') nuevas += 1;
      else if (p.estado === 'EN_LISTA_ESPERA') espera += 1;
      else if (p.estado === 'CONTACTADA') contactadas += 1;
      else if (p.estado === 'CONVERTIDA') convertidas += 1;
    }
    return { nuevas, espera, contactadas, convertidas };
  }, [lista]);

  const filtrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busqueda);
    return lista.filter((p) => {
      if (filtroEstado !== 'TODAS' && p.estado !== filtroEstado) return false;
      if (q) {
        const txt = `${p.apellido} ${p.nombre} ${p.dni ?? ''} ${p.nombreResponsable} ${p.telefonoContacto} ${p.ramaSugerida?.nombre ?? ''}`;
        if (!normalizarTextoBusqueda(txt).includes(q)) return false;
      }
      return true;
    });
  }, [lista, filtroEstado, busqueda]);

  const copiarEnlacePublico = async () => {
    const url = `${window.location.origin}/preinscripcion`;
    try {
      await navigator.clipboard.writeText(url);
      mostrarToast('Enlace público copiado al portapapeles.');
    } catch {
      mostrarToast(`Copiá este enlace: ${url}`, 'error');
    }
  };

  const abrirGestionar = (p: PreinscripcionItem) => {
    setGestionTarget(p);
    setGesEstado(p.estado === 'CONVERTIDA' ? 'CONTACTADA' : p.estado);
    setGesUnidadId(p.unidadSugeridaId ? String(p.unidadSugeridaId) : '');
    setGesDni(p.dni ?? '');
    setGesNotas(p.notasInternas ?? '');
  };

  const abrirConvertir = (p: PreinscripcionItem) => {
    setConvTarget(p);
    setConvDni(p.dni ?? '');
    setConvUnidadId(
      p.unidadSugeridaId
        ? String(p.unidadSugeridaId)
        : unidades[0]
          ? String(unidades[0].id)
          : '',
    );
    const rolProta =
      roles.find((r) => r.tipoMiembro === 'PROTAGONISTA') ??
      roles.find((r) => r.nombre.toLowerCase().includes('protagonista')) ??
      roles[0];
    setConvRolId(rolProta ? String(rolProta.id) : '');
    setAltaResultado(null);
  };

  const construirExport = () => {
    const columnas: ColumnaExportacion<PreinscripcionItem>[] = [
      { header: 'Apellido', clave: 'apellido', ancho: 20 },
      { header: 'Nombre', clave: 'nombre', ancho: 20 },
      { header: 'DNI', formatear: (p) => p.dni ?? '', ancho: 14 },
      {
        header: 'Nacimiento',
        formatear: (p) => formatearFecha(p.fechaNacimiento),
        ancho: 14,
      },
      {
        header: 'Rama sugerida',
        formatear: (p) => p.ramaSugerida?.nombre ?? '',
        ancho: 18,
      },
      { header: 'Estado', formatear: (p) => ESTADO_PREINSCRIPCION_LABEL[p.estado], ancho: 16 },
      { header: 'Responsable', clave: 'nombreResponsable', ancho: 24 },
      { header: 'Teléfono', clave: 'telefonoContacto', ancho: 18 },
      { header: 'Email', formatear: (p) => p.emailContacto ?? '', ancho: 24 },
      { header: 'Observaciones', formatear: (p) => p.observacionesFamilia ?? '', ancho: 30 },
    ];
    return {
      nombreArchivo: `Preinscripciones_${hoyArgentinaIso()}`,
      nombreHoja: 'Pre-inscripciones',
      columnas,
      filas: filtrados,
      resumenSuperior: [
        { etiqueta: 'Total listadas', valor: filtrados.length },
        { etiqueta: 'Nuevas', valor: kpis.nuevas },
        { etiqueta: 'Lista de espera', valor: kpis.espera },
      ],
    };
  };

  return (
    <div className="space-y-4 s-anim-tab">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <KpiCard label="Nuevas" value={query.isLoading ? '—' : String(kpis.nuevas)} hint="Sin gestionar" tone={kpis.nuevas > 0 ? 'warn' : 'neutral'} />
        <KpiCard label="Lista de espera" value={query.isLoading ? '—' : String(kpis.espera)} hint="Esperando vacante" tone="neutral" />
        <KpiCard label="Contactadas" value={query.isLoading ? '—' : String(kpis.contactadas)} hint="En seguimiento" tone="neutral" />
        <KpiCard label="Alta realizada" value={query.isLoading ? '—' : String(kpis.convertidas)} hint="Ya en el padrón" tone="ok" />
      </div>

      <div className="s-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar por aspirante, responsable, DNI o teléfono..."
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

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" size="md" onClick={() => void copiarEnlacePublico()}>
              <Link2 className="w-4 h-4" />
              <span>Copiar enlace público</span>
            </Button>
            <BotonExportar
              size="md"
              disabled={filtrados.length === 0}
              tituloSeccionPrincipal="Pre-inscripciones"
              onExportarExcel={() => exportarAExcel(construirExport())}
              onExportarCSV={() => exportarACSV(construirExport())}
              tituloTooltip="Exportar lista"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['TODAS', 'NUEVA', 'EN_LISTA_ESPERA', 'CONTACTADA', 'CONVERTIDA', 'DESCARTADA'] as const).map(
            (est) => (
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
                {est === 'TODAS' ? 'Todas' : ESTADO_PREINSCRIPCION_LABEL[est]}
              </button>
            ),
          )}
        </div>
      </div>

      {query.isLoading ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-brand" />
          <span>Cargando pre-inscripciones…</span>
        </div>
      ) : query.isError ? (
        <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
          <span>No pudimos cargar las pre-inscripciones.</span>
          <Button type="button" variant="secondary" size="sm" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : filtrados.length === 0 ? (
        <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
          <Users className="w-7 h-7 mx-auto opacity-50" />
          <p className="font-bold text-ink">No hay pre-inscripciones para este filtro</p>
          <p>Compartí el enlace público para que las familias se anoten sin necesidad de usuario.</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtrados.map((p) => {
            const edad = calcularEdadAlCorte30Junio(p.fechaNacimiento);
            const telSoloDigitos = p.telefonoContacto.replace(/\D/g, '');
            return (
              <article
                key={p.id}
                className="s-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-extrabold text-ink text-base">
                      {p.apellido}, {p.nombre}
                    </h3>
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_ESTADO[p.estado]}`}>
                      {ESTADO_PREINSCRIPCION_LABEL[p.estado]}
                    </span>
                    {p.ramaSugerida && (
                      <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-2">
                        {p.ramaSugerida.nombre}
                      </span>
                    )}
                    {edad !== null && (
                      <span className="text-xs font-semibold text-ink-muted">{edad} años</span>
                    )}
                    {p.dni && (
                      <span className="text-xs font-semibold text-ink-muted">DNI {p.dni}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                    <span className="font-semibold text-ink-2">Resp: {p.nombreResponsable}</span>
                    <a
                      href={`tel:${telSoloDigitos}`}
                      className="inline-flex items-center gap-1 text-brand hover:underline font-semibold"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {p.telefonoContacto}
                    </a>
                    {p.emailContacto && (
                      <a
                        href={`mailto:${p.emailContacto}`}
                        className="inline-flex items-center gap-1 text-ink-2 hover:underline"
                      >
                        <Mail className="w-3.5 h-3.5" />
                        {p.emailContacto}
                      </a>
                    )}
                    <span>Recibida: {formatearFecha(p.createdAt)}</span>
                  </div>

                  {p.observacionesFamilia && (
                    <p className="text-xs text-ink-2">
                      <strong>Familia:</strong> {p.observacionesFamilia}
                    </p>
                  )}
                  {p.notasInternas && (
                    <p className="text-xs text-ink-muted italic">
                      <strong>Nota interna:</strong> {p.notasInternas}
                    </p>
                  )}
                </div>

                {caps.canEditMiembros && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button type="button" variant="secondary" size="sm" onClick={() => abrirGestionar(p)}>
                      Gestionar
                    </Button>
                    {p.estado !== 'CONVERTIDA' && p.estado !== 'DESCARTADA' && (
                      <Button type="button" variant="primary" size="sm" onClick={() => abrirConvertir(p)}>
                        <UserPlus className="w-4 h-4" />
                        <span>Dar de alta</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setAEliminar(p)}
                      aria-label="Eliminar pre-inscripción"
                    >
                      <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                    </Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Drawer Gestionar */}
      <Drawer
        abierto={gestionTarget !== null}
        onCerrar={() => {
          if (!actualizarMutation.isPending) setGestionTarget(null);
        }}
        titulo="Gestionar pre-inscripción"
        subtitulo={gestionTarget ? `${gestionTarget.apellido}, ${gestionTarget.nombre}` : undefined}
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setGestionTarget(null)}
              disabled={actualizarMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => actualizarMutation.mutate()}
              disabled={actualizarMutation.isPending}
            >
              {actualizarMutation.isPending ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {gestionTarget?.estado !== 'CONVERTIDA' && (
            <Select
              label="Estado"
              value={gesEstado}
              onChange={(e) =>
                setGesEstado(e.target.value as Exclude<EstadoPreinscripcion, 'CONVERTIDA'>)
              }
            >
              {(['NUEVA', 'EN_LISTA_ESPERA', 'CONTACTADA', 'DESCARTADA'] as const).map((est) => (
                <option key={est} value={est}>
                  {ESTADO_PREINSCRIPCION_LABEL[est]}
                </option>
              ))}
            </Select>
          )}

          <Select
            label="Sección sugerida"
            value={gesUnidadId}
            onChange={(e) => setGesUnidadId(e.target.value)}
          >
            <option value="">Sin asignar</option>
            {unidades.map((u) => (
              <option key={u.id} value={String(u.id)}>
                {u.nombre}
              </option>
            ))}
          </Select>

          <Input
            label="DNI del aspirante (opcional)"
            inputMode="numeric"
            value={gesDni}
            onChange={(e) => setGesDni(e.target.value.replace(/\D/g, '').slice(0, 9))}
            placeholder="Solo números"
          />

          <Textarea
            label="Notas internas (no visibles para la familia)"
            rows={4}
            maxLength={600}
            value={gesNotas}
            onChange={(e) => setGesNotas(e.target.value)}
            placeholder="Ej: Llamado el lunes, arranca el próximo sábado."
          />
        </div>
      </Drawer>

      {/* Drawer Convertir a Miembro */}
      <Drawer
        abierto={convTarget !== null}
        onCerrar={() => {
          if (!convertirMutation.isPending) {
            setConvTarget(null);
            setAltaResultado(null);
          }
        }}
        titulo="Dar de alta en padrón"
        subtitulo={convTarget ? `${convTarget.apellido}, ${convTarget.nombre}` : undefined}
        mode="drawer"
        footer={
          altaResultado ? (
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setConvTarget(null);
                setAltaResultado(null);
              }}
            >
              Listo
            </Button>
          ) : (
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setConvTarget(null)}
                disabled={convertirMutation.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => convertirMutation.mutate()}
                disabled={
                  convertirMutation.isPending ||
                  convDni.replace(/\D/g, '').length < 7 ||
                  !convUnidadId ||
                  !convRolId
                }
              >
                {convertirMutation.isPending ? 'Creando miembro…' : 'Confirmar alta'}
              </Button>
            </div>
          )
        }
      >
        {altaResultado ? (
          <div className="space-y-4 py-2">
            <div className="s-badge-ok rounded-xl p-4 flex items-center gap-2 text-sm font-bold">
              <Check className="w-5 h-5 shrink-0" />
              <span>¡{altaResultado.nombre} ya forma parte del padrón!</span>
            </div>
            <div className="rounded-xl bg-paper-2 border border-rule p-4 space-y-2 text-sm">
              <p>
                <strong>Usuario (DNI):</strong> {altaResultado.dni}
              </p>
              {altaResultado.claveTemporal && (
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong>Clave temporal:</strong>{' '}
                    <code className="px-2 py-0.5 rounded bg-surface border border-rule font-mono">
                      {altaResultado.claveTemporal}
                    </code>
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(altaResultado.claveTemporal ?? '');
                      mostrarToast('Clave temporal copiada.');
                    }}
                  >
                    <Copy className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-ink-muted">
              Se creará el miembro usando los datos cargados por la familia y se generará su acceso inicial.
            </p>
            <Input
              label="DNI del aspirante (obligatorio)"
              required
              inputMode="numeric"
              value={convDni}
              onChange={(e) => setConvDni(e.target.value.replace(/\D/g, '').slice(0, 9))}
              placeholder="7 a 9 dígitos sin puntos"
            />
            <Select
              label="Sección"
              value={convUnidadId}
              onChange={(e) => setConvUnidadId(e.target.value)}
            >
              {unidades.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombre}
                </option>
              ))}
            </Select>
            <Select
              label="Rol"
              value={convRolId}
              onChange={(e) => setConvRolId(e.target.value)}
            >
              {roles.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  {r.nombre}
                </option>
              ))}
            </Select>
          </div>
        )}
      </Drawer>

      <ConfirmImpactDialog
        abierto={aEliminar !== null}
        onCerrar={() => setAEliminar(null)}
        onConfirmar={() => {
          if (aEliminar) eliminarMutation.mutate(aEliminar.id);
        }}
        titulo="Eliminar pre-inscripción"
        mensaje={
          aEliminar
            ? `Se eliminará la solicitud de ${aEliminar.apellido}, ${aEliminar.nombre}.`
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
