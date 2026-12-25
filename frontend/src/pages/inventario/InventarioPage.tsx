import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useActiveUnitStore, useCapabilities } from '../../core/capabilities';
import { hoyArgentinaIso } from '../../lib/cuotas';
import {
  formatearFecha,
  formatearMoneda,
  normalizarTextoBusqueda,
  traducirErrorAmigable,
} from '../../lib/formatters';
import {
  CATEGORIAS_INVENTARIO_SUGERIDAS,
  ESTADO_ELEMENTO_LABEL,
  ESTADO_NECESIDAD_LABEL,
  PRIORIDAD_NECESIDAD_LABEL,
  TIPO_NECESIDAD_LABEL,
  actualizarElementoInventario,
  actualizarNecesidadInventario,
  crearElementoInventario,
  crearNecesidadInventario,
  eliminarElementoInventario,
  eliminarNecesidadInventario,
  listarElementosInventario,
  listarNecesidadesInventario,
  listarUnidadesInventario,
  type ElementoInventarioItem,
  type ElementoInventarioPayload,
  type EstadoElementoInventario,
  type EstadoNecesidadInventario,
  type NecesidadInventarioItem,
  type NecesidadInventarioPayload,
  type PrioridadNecesidadInventario,
  type TipoNecesidadInventario,
} from '../../services/inventario.service';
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
  SegmentedTabs,
  Select,
  Textarea,
} from '../../components/ui';

type AmbitoTab = 'GRUPO' | 'SECCION';
type VistaTab = 'stock' | 'necesidades';

const BADGE_ESTADO_ELEMENTO: Record<EstadoElementoInventario, string> = {
  DISPONIBLE: 's-badge-ok',
  PRESTADO: 's-badge-info',
  EN_REPARACION: 's-badge-warn',
  BAJA: 'bg-paper-2 border border-rule text-ink-muted',
};

const BADGE_PRIORIDAD: Record<PrioridadNecesidadInventario, string> = {
  BAJA: 'bg-paper-2 border border-rule text-ink-muted',
  MEDIA: 's-badge-info',
  ALTA: 's-badge-err',
};

const BADGE_TIPO_NECESIDAD: Record<TipoNecesidadInventario, string> = {
  COMPRAR: 's-badge-info',
  REPONER: 's-badge-warn',
  ARREGLAR: 's-badge-err',
};

export const InventarioPage: React.FC = () => {
  const caps = useCapabilities();
  const activeUnitId = useActiveUnitStore((s) => s.activeUnitId);
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const queryClient = useQueryClient();

  const [ambitoTab, setAmbitoTab] = useState<AmbitoTab>('GRUPO');
  const [vistaTab, setVistaTab] = useState<VistaTab>('stock');
  const [unidadSeccionId, setUnidadSeccionId] = useState<number | null>(null);

  // Filtros stock
  const [busquedaStock, setBusquedaStock] = useState('');
  const [filtroCategoria, setFiltroCategoria] = useState<string>('ALL');
  const [filtroEstadoEl, setFiltroEstadoEl] = useState<'ALL' | EstadoElementoInventario>('ALL');

  // Filtros necesidades
  const [busquedaNec, setBusquedaNec] = useState('');
  const [filtroTipoNec, setFiltroTipoNec] = useState<'ALL' | TipoNecesidadInventario>('ALL');
  const [mostrarResueltos, setMostrarResueltos] = useState(false);

  // Drawer Elemento
  const [elDrawerAbierto, setElDrawerAbierto] = useState(false);
  const [elEditando, setElEditando] = useState<ElementoInventarioItem | null>(null);
  const [elNombre, setElNombre] = useState('');
  const [elCategoria, setElCategoria] = useState<string>(CATEGORIAS_INVENTARIO_SUGERIDAS[0]);
  const [elCantidad, setElCantidad] = useState('1');
  const [elEstado, setElEstado] = useState<EstadoElementoInventario>('DISPONIBLE');
  const [elUbicacion, setElUbicacion] = useState('');
  const [elResponsableExt, setElResponsableExt] = useState('');
  const [elFechaDev, setElFechaDev] = useState('');
  const [elObs, setElObs] = useState('');
  const [elAEliminar, setElAEliminar] = useState<ElementoInventarioItem | null>(null);

  // Drawer Necesidad
  const [necDrawerAbierto, setNecDrawerAbierto] = useState(false);
  const [necEditando, setNecEditando] = useState<NecesidadInventarioItem | null>(null);
  const [necTipo, setNecTipo] = useState<TipoNecesidadInventario>('COMPRAR');
  const [necTitulo, setNecTitulo] = useState('');
  const [necCantidad, setNecCantidad] = useState('1');
  const [necPrioridad, setNecPrioridad] = useState<PrioridadNecesidadInventario>('MEDIA');
  const [necEstado, setNecEstado] = useState<EstadoNecesidadInventario>('PENDIENTE');
  const [necElementoId, setNecElementoId] = useState<string>('');
  const [necCosto, setNecCosto] = useState('');
  const [necNotas, setNecNotas] = useState('');
  const [necAEliminar, setNecAEliminar] = useState<NecesidadInventarioItem | null>(null);

  const hoyIso = hoyArgentinaIso();

  const unidadesQuery = useQuery({
    queryKey: ['inventario-unidades'],
    staleTime: 60_000,
    queryFn: listarUnidadesInventario,
  });

  const unidades = useMemo(() => unidadesQuery.data ?? [], [unidadesQuery.data]);

  useEffect(() => {
    if (unidades.length === 0) return;
    if (unidadSeccionId && unidades.some((u) => u.id === unidadSeccionId)) return;
    if (activeUnitId !== 'ALL' && unidades.some((u) => u.id === activeUnitId)) {
      setUnidadSeccionId(activeUnitId);
    } else {
      setUnidadSeccionId(unidades[0].id);
    }
  }, [unidades, unidadSeccionId, activeUnitId]);

  const targetUnidadId = ambitoTab === 'GRUPO' ? null : unidadSeccionId;
  const ambitoActivoListo = ambitoTab === 'GRUPO' || targetUnidadId !== null;
  const nombreAmbitoActivo = useMemo(() => {
    if (ambitoTab === 'GRUPO') return 'del Grupo';
    const found = unidades.find((u) => u.id === unidadSeccionId);
    return found ? `de ${found.nombre}` : 'de la sección';
  }, [ambitoTab, unidades, unidadSeccionId]);

  const elementosQuery = useQuery({
    queryKey: ['inventario-elementos', ambitoTab, targetUnidadId ?? 'GRUPO'],
    enabled: ambitoActivoListo,
    staleTime: 20_000,
    queryFn: () =>
      listarElementosInventario(
        ambitoTab === 'GRUPO'
          ? { ambito: 'GRUPO' }
          : { ambito: 'UNIDAD', unidadId: targetUnidadId ?? undefined },
      ),
  });

  const necesidadesQuery = useQuery({
    queryKey: ['inventario-necesidades', ambitoTab, targetUnidadId ?? 'GRUPO'],
    enabled: ambitoActivoListo,
    staleTime: 20_000,
    queryFn: () =>
      listarNecesidadesInventario(
        ambitoTab === 'GRUPO'
          ? { ambito: 'GRUPO' }
          : { ambito: 'UNIDAD', unidadId: targetUnidadId ?? undefined },
      ),
  });

  const invalidarInventario = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventario-elementos'] });
    void queryClient.invalidateQueries({ queryKey: ['inventario-necesidades'] });
  };

  const guardarElementoMutation = useMutation({
    mutationFn: () => {
      const cant = Math.max(0, Math.trunc(Number(elCantidad) || 0));
      const payload: ElementoInventarioPayload = {
        unidadId: elEditando ? elEditando.unidadId : targetUnidadId,
        nombre: elNombre.trim(),
        categoria: elCategoria.trim(),
        cantidad: cant,
        estado: elEstado,
        ubicacion: elUbicacion.trim() || null,
        responsableExterno: elResponsableExt.trim() || null,
        fechaDevolucionEstimada: elFechaDev || null,
        observaciones: elObs.trim() || null,
      };
      return elEditando
        ? actualizarElementoInventario(elEditando.id, payload)
        : crearElementoInventario(payload);
    },
    onSuccess: () => {
      mostrarToast(elEditando ? 'Material actualizado.' : 'Material agregado al inventario.');
      setElDrawerAbierto(false);
      invalidarInventario();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar el material.'), 'error');
    },
  });

  const eliminarElementoMutation = useMutation({
    mutationFn: (id: number) => eliminarElementoInventario(id),
    onSuccess: () => {
      mostrarToast('Material eliminado del inventario.');
      setElAEliminar(null);
      invalidarInventario();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos eliminar el material.'), 'error');
    },
  });

  const guardarNecesidadMutation = useMutation({
    mutationFn: () => {
      const cant = Math.max(1, Math.trunc(Number(necCantidad) || 1));
      const costoNum = necCosto.trim() ? Number(necCosto.replace(',', '.')) : null;
      if (costoNum !== null && (!Number.isFinite(costoNum) || costoNum < 0)) {
        throw new Error('Ingresá un costo estimado válido.');
      }
      const payload: NecesidadInventarioPayload = {
        unidadId: necEditando ? necEditando.unidadId : targetUnidadId,
        elementoId: necElementoId ? Number(necElementoId) : null,
        tipo: necTipo,
        titulo: necTitulo.trim(),
        cantidad: cant,
        prioridad: necPrioridad,
        estado: necEstado,
        costoEstimado: costoNum,
        notas: necNotas.trim() || null,
      };
      return necEditando
        ? actualizarNecesidadInventario(necEditando.id, payload)
        : crearNecesidadInventario(payload);
    },
    onSuccess: () => {
      mostrarToast(necEditando ? 'Elemento actualizado.' : 'Agregado a la lista de necesidades.');
      setNecDrawerAbierto(false);
      invalidarInventario();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos guardar el elemento.'), 'error');
    },
  });

  const toggleEstadoNecMutation = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: EstadoNecesidadInventario }) =>
      actualizarNecesidadInventario(id, { estado }),
    onSuccess: (_data, vars) => {
      mostrarToast(
        vars.estado === 'RESUELTO' ? 'Marcado como resuelto.' : 'Reabierto como pendiente.',
      );
      invalidarInventario();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos actualizar el estado.'), 'error');
    },
  });

  const eliminarNecesidadMutation = useMutation({
    mutationFn: (id: number) => eliminarNecesidadInventario(id),
    onSuccess: () => {
      mostrarToast('Elemento eliminado de la lista.');
      setNecAEliminar(null);
      invalidarInventario();
    },
    onError: (err) => {
      mostrarToast(traducirErrorAmigable(err, 'No pudimos eliminar el elemento.'), 'error');
    },
  });

  const elementos = useMemo(() => elementosQuery.data ?? [], [elementosQuery.data]);
  const necesidades = useMemo(() => necesidadesQuery.data ?? [], [necesidadesQuery.data]);

  const categoriasDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const e of elementos) {
      if (e.categoria) set.add(e.categoria);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'es'));
  }, [elementos]);

  const elementosFiltrados = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaStock);
    return elementos.filter((e) => {
      if (filtroCategoria !== 'ALL' && e.categoria !== filtroCategoria) return false;
      if (filtroEstadoEl !== 'ALL' && e.estado !== filtroEstadoEl) return false;
      if (q) {
        const texto = `${e.nombre} ${e.categoria} ${e.ubicacion ?? ''} ${e.responsableExterno ?? ''} ${e.observaciones ?? ''}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [elementos, filtroCategoria, filtroEstadoEl, busquedaStock]);

  const necesidadesPendientesCount = useMemo(
    () => necesidades.filter((n) => n.estado !== 'RESUELTO').length,
    [necesidades],
  );

  const necesidadesFiltradas = useMemo(() => {
    const q = normalizarTextoBusqueda(busquedaNec);
    return necesidades.filter((n) => {
      if (!mostrarResueltos && n.estado === 'RESUELTO') return false;
      if (filtroTipoNec !== 'ALL' && n.tipo !== filtroTipoNec) return false;
      if (q) {
        const texto = `${n.titulo} ${n.notas ?? ''} ${n.elemento?.nombre ?? ''}`;
        if (!normalizarTextoBusqueda(texto).includes(q)) return false;
      }
      return true;
    });
  }, [necesidades, mostrarResueltos, filtroTipoNec, busquedaNec]);

  const kpisStock = useMemo(() => {
    const disponibles = elementos.filter((e) => e.estado === 'DISPONIBLE').length;
    const prestados = elementos.filter((e) => e.estado === 'PRESTADO').length;
    const reparacion = elementos.filter((e) => e.estado === 'EN_REPARACION').length;
    return { total: elementos.length, disponibles, prestados, reparacion };
  }, [elementos]);

  const kpisNec = useMemo(() => {
    const pendientes = necesidades.filter((n) => n.estado !== 'RESUELTO');
    const alta = pendientes.filter((n) => n.prioridad === 'ALTA').length;
    const costo = pendientes.reduce((acc, n) => acc + (n.costoEstimado ? Number(n.costoEstimado) : 0), 0);
    return { pendientes: pendientes.length, alta, costo };
  }, [necesidades]);

  const abrirNuevoElemento = () => {
    setElEditando(null);
    setElNombre('');
    setElCategoria(CATEGORIAS_INVENTARIO_SUGERIDAS[0]);
    setElCantidad('1');
    setElEstado('DISPONIBLE');
    setElUbicacion('');
    setElResponsableExt('');
    setElFechaDev('');
    setElObs('');
    setElDrawerAbierto(true);
  };

  const abrirEditarElemento = (el: ElementoInventarioItem) => {
    setElEditando(el);
    setElNombre(el.nombre);
    setElCategoria(el.categoria);
    setElCantidad(String(el.cantidad));
    setElEstado(el.estado);
    setElUbicacion(el.ubicacion ?? '');
    setElResponsableExt(el.responsableExterno ?? '');
    setElFechaDev(el.fechaDevolucionEstimada ? el.fechaDevolucionEstimada.slice(0, 10) : '');
    setElObs(el.observaciones ?? '');
    setElDrawerAbierto(true);
  };

  const abrirNuevaNecesidad = (elementoVinculado?: ElementoInventarioItem) => {
    setNecEditando(null);
    if (elementoVinculado) {
      setNecTipo('ARREGLAR');
      setNecTitulo(`Arreglar ${elementoVinculado.nombre}`);
      setNecElementoId(String(elementoVinculado.id));
    } else {
      setNecTipo('COMPRAR');
      setNecTitulo('');
      setNecElementoId('');
    }
    setNecCantidad('1');
    setNecPrioridad('MEDIA');
    setNecEstado('PENDIENTE');
    setNecCosto('');
    setNecNotas('');
    setNecDrawerAbierto(true);
  };

  const abrirEditarNecesidad = (nec: NecesidadInventarioItem) => {
    setNecEditando(nec);
    setNecTipo(nec.tipo);
    setNecTitulo(nec.titulo);
    setNecCantidad(String(nec.cantidad));
    setNecPrioridad(nec.prioridad);
    setNecEstado(nec.estado);
    setNecElementoId(nec.elementoId ? String(nec.elementoId) : '');
    setNecCosto(nec.costoEstimado !== null ? String(Number(nec.costoEstimado)) : '');
    setNecNotas(nec.notas ?? '');
    setNecDrawerAbierto(true);
  };

  const construirExportStock = () => {
    const columnas: ColumnaExportacion<ElementoInventarioItem>[] = [
      { header: 'Nombre', clave: 'nombre', ancho: 28 },
      { header: 'Categoría', clave: 'categoria', ancho: 20 },
      { header: 'Cantidad', clave: 'cantidad', ancho: 10 },
      { header: 'Estado', formatear: (e) => ESTADO_ELEMENTO_LABEL[e.estado], ancho: 16 },
      { header: 'Ubicación', formatear: (e) => e.ubicacion ?? '', ancho: 22 },
      {
        header: 'Responsable / Préstamo',
        formatear: (e) =>
          e.responsable
            ? `${e.responsable.nombre} ${e.responsable.apellido}`
            : (e.responsableExterno ?? ''),
        ancho: 22,
      },
      {
        header: 'Devolución estimada',
        formatear: (e) =>
          e.fechaDevolucionEstimada ? formatearFecha(e.fechaDevolucionEstimada) : '',
        ancho: 16,
      },
      { header: 'Observaciones', formatear: (e) => e.observaciones ?? '', ancho: 32 },
    ];
    return {
      nombreArchivo: `Inventario_${ambitoTab}_${hoyIso}`,
      nombreHoja: `Stock ${ambitoTab}`,
      columnas,
      filas: elementosFiltrados,
      resumenSuperior: [
        { etiqueta: 'Lista', valor: `Inventario ${nombreAmbitoActivo}` },
        { etiqueta: 'Total registros', valor: elementosFiltrados.length },
      ],
    };
  };

  const construirExportNecesidades = () => {
    const columnas: ColumnaExportacion<NecesidadInventarioItem>[] = [
      { header: 'Tipo', formatear: (n) => TIPO_NECESIDAD_LABEL[n.tipo], ancho: 12 },
      { header: 'Título', clave: 'titulo', ancho: 32 },
      { header: 'Cantidad', clave: 'cantidad', ancho: 10 },
      { header: 'Prioridad', formatear: (n) => PRIORIDAD_NECESIDAD_LABEL[n.prioridad], ancho: 12 },
      { header: 'Estado', formatear: (n) => ESTADO_NECESIDAD_LABEL[n.estado], ancho: 14 },
      { header: 'Material vinculado', formatear: (n) => n.elemento?.nombre ?? '', ancho: 24 },
      {
        header: 'Costo estimado',
        formatear: (n) => (n.costoEstimado !== null ? Number(n.costoEstimado) : ''),
        ancho: 16,
      },
      { header: 'Notas', formatear: (n) => n.notas ?? '', ancho: 32 },
    ];
    return {
      nombreArchivo: `Necesidades_${ambitoTab}_${hoyIso}`,
      nombreHoja: `Lista ${ambitoTab}`,
      columnas,
      filas: necesidadesFiltradas,
      resumenSuperior: [
        { etiqueta: 'Lista', valor: `Compras y arreglos ${nombreAmbitoActivo}` },
        { etiqueta: 'Items listados', valor: necesidadesFiltradas.length },
        { etiqueta: 'Costo pendiente estimado', valor: formatearMoneda(kpisNec.costo) },
      ],
    };
  };

  const etiquetaTabSeccion =
    unidades.length === 1 ? unidades[0].nombre : 'Por sección';

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight">
            Inventario e intendencia
          </h1>
          <p className="text-sm text-ink-muted">
            Materiales y lista de compras, reposiciones y arreglos separados entre Grupo y tu sección.
          </p>
        </div>

        {caps.canEditInventario && ambitoActivoListo && (
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={() => (vistaTab === 'stock' ? abrirNuevoElemento() : abrirNuevaNecesidad())}
          >
            <Plus className="w-4 h-4" />
            <span>{vistaTab === 'stock' ? 'Nuevo material' : 'Agregar a la lista'}</span>
          </Button>
        )}
      </div>

      {/* Selector de lista separada: Del Grupo vs Mi sección */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <SegmentedTabs<AmbitoTab>
          variant="rail"
          activeId={ambitoTab}
          onChange={setAmbitoTab}
          ariaLabel="Ámbito de inventario"
          items={[
            { id: 'GRUPO', label: 'Del Grupo', icon: <Package className="w-4 h-4" /> },
            {
              id: 'SECCION',
              label: etiquetaTabSeccion,
              icon: <Wrench className="w-4 h-4" />,
              disabled: unidades.length === 0,
            },
          ]}
        />

        {ambitoTab === 'SECCION' && unidades.length > 1 && (
          <div className="w-full sm:w-64">
            <Select
              label="Sección"
              value={unidadSeccionId ? String(unidadSeccionId) : ''}
              onChange={(e) => setUnidadSeccionId(Number(e.target.value))}
            >
              {unidades.map((u) => (
                <option key={u.id} value={String(u.id)}>
                  {u.nombre}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {/* Pestañas internas dentro del ámbito seleccionado */}
      <SegmentedTabs<VistaTab>
        variant="underline"
        activeId={vistaTab}
        onChange={setVistaTab}
        ariaLabel="Vista de inventario"
        items={[
          {
            id: 'stock',
            label: 'Materiales en stock',
            badge:
              elementos.length > 0 ? (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-paper-2 border border-rule text-ink-2">
                  {elementos.length}
                </span>
              ) : undefined,
          },
          {
            id: 'necesidades',
            label: 'A comprar, reponer o arreglar',
            badge:
              necesidadesPendientesCount > 0 ? (
                <span className="ml-1 px-1.5 py-0.5 rounded-full text-[11px] font-bold s-badge-warn">
                  {necesidadesPendientesCount}
                </span>
              ) : undefined,
          },
        ]}
      />

      {vistaTab === 'stock' ? (
        <div className="space-y-4 s-anim-tab">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KpiCard
              label="Registros"
              value={elementosQuery.isLoading ? '—' : String(kpisStock.total)}
              hint={`Lista ${nombreAmbitoActivo}`}
              tone="neutral"
            />
            <KpiCard
              label="Disponibles"
              value={elementosQuery.isLoading ? '—' : String(kpisStock.disponibles)}
              hint="Listos para usar"
              tone="ok"
            />
            <KpiCard
              label="Prestados"
              value={elementosQuery.isLoading ? '—' : String(kpisStock.prestados)}
              hint="En manos de terceros"
              tone={kpisStock.prestados > 0 ? 'warn' : 'neutral'}
            />
            <KpiCard
              label="En reparación"
              value={elementosQuery.isLoading ? '—' : String(kpisStock.reparacion)}
              hint="Requieren arreglo"
              tone={kpisStock.reparacion > 0 ? 'warn' : 'neutral'}
            />
          </div>

          <div className="s-card rounded-2xl p-4 flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={busquedaStock}
                onChange={(e) => setBusquedaStock(e.target.value)}
                placeholder={`Buscar materiales ${nombreAmbitoActivo}...`}
                className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
              />
              {busquedaStock && (
                <button
                  type="button"
                  onClick={() => setBusquedaStock('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="w-full sm:w-48">
              <Select
                label="Categoría"
                value={filtroCategoria}
                onChange={(e) => setFiltroCategoria(e.target.value)}
              >
                <option value="ALL">Todas</option>
                {categoriasDisponibles.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-full sm:w-48">
              <Select
                label="Estado"
                value={filtroEstadoEl}
                onChange={(e) => setFiltroEstadoEl(e.target.value as 'ALL' | EstadoElementoInventario)}
              >
                <option value="ALL">Todos</option>
                {(Object.keys(ESTADO_ELEMENTO_LABEL) as EstadoElementoInventario[]).map((est) => (
                  <option key={est} value={est}>
                    {ESTADO_ELEMENTO_LABEL[est]}
                  </option>
                ))}
              </Select>
            </div>

            <BotonExportar
              size="md"
              disabled={elementosFiltrados.length === 0}
              tituloSeccionPrincipal={`Stock ${nombreAmbitoActivo}`}
              onExportarExcel={() => exportarAExcel(construirExportStock())}
              onExportarCSV={() => exportarACSV(construirExportStock())}
              tituloTooltip="Exportar stock"
            />
          </div>

          {elementosQuery.isLoading ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>Cargando inventario…</span>
            </div>
          ) : elementosQuery.isError ? (
            <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
              <span>No pudimos cargar el inventario.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void elementosQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : elementosFiltrados.length === 0 ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
              <Package className="w-7 h-7 mx-auto opacity-50" />
              <p className="font-bold text-ink">Sin materiales registrados {nombreAmbitoActivo}</p>
              <p>Podés cargar carpas, ollas, herramientas o botiquines desde &ldquo;Nuevo material&rdquo;.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {elementosFiltrados.map((el) => {
                const necPendientes = el._count?.necesidades ?? 0;
                const responsableTxt = el.responsable
                  ? `${el.responsable.nombre} ${el.responsable.apellido}`
                  : el.responsableExterno;
                return (
                  <article
                    key={el.id}
                    className="s-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-ink text-base">{el.nombre}</h3>
                        <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-semibold text-ink-2">
                          {el.categoria}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_ESTADO_ELEMENTO[el.estado]}`}>
                          {ESTADO_ELEMENTO_LABEL[el.estado]}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-bold text-ink s-tabular">
                          Cant: {el.cantidad}
                        </span>
                        {necPendientes > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-warn">
                            {necPendientes} {necPendientes === 1 ? 'arreglo/compra' : 'arreglos/compras'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                        {el.ubicacion && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {el.ubicacion}
                          </span>
                        )}
                        {responsableTxt && (
                          <span className="inline-flex items-center gap-1">
                            <UserCheck className="w-3.5 h-3.5" />
                            {responsableTxt}
                            {el.fechaDevolucionEstimada
                              ? ` · Devuelve ${formatearFecha(el.fechaDevolucionEstimada)}`
                              : ''}
                          </span>
                        )}
                      </div>

                      {el.observaciones && (
                        <p className="text-xs text-ink-2">{el.observaciones}</p>
                      )}
                    </div>

                    {caps.canEditInventario && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => abrirNuevaNecesidad(el)}
                        >
                          <Wrench className="w-4 h-4" />
                          <span>Reportar</span>
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => abrirEditarElemento(el)}
                          aria-label="Editar material"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setElAEliminar(el)}
                          aria-label="Eliminar material"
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
        </div>
      ) : (
        <div className="space-y-4 s-anim-tab">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiCard
              label="Pendientes"
              value={necesidadesQuery.isLoading ? '—' : String(kpisNec.pendientes)}
              hint={`Lista ${nombreAmbitoActivo}`}
              tone={kpisNec.pendientes > 0 ? 'warn' : 'ok'}
            />
            <KpiCard
              label="Prioridad alta"
              value={necesidadesQuery.isLoading ? '—' : String(kpisNec.alta)}
              hint="Para resolver primero"
              tone={kpisNec.alta > 0 ? 'warn' : 'neutral'}
            />
            <KpiCard
              label="Costo estimado"
              value={necesidadesQuery.isLoading ? '—' : formatearMoneda(kpisNec.costo)}
              hint="Suma de pendientes con monto"
              tone="neutral"
            />
          </div>

          <div className="s-card rounded-2xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row gap-3 lg:items-center justify-between">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={busquedaNec}
                  onChange={(e) => setBusquedaNec(e.target.value)}
                  placeholder="Buscar por título, nota o material vinculado..."
                  className="w-full min-h-[44px] pl-10 pr-10 py-2 rounded-xl border border-rule bg-paper-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none"
                />
                {busquedaNec && (
                  <button
                    type="button"
                    onClick={() => setBusquedaNec('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['ALL', 'COMPRAR', 'REPONER', 'ARREGLAR'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFiltroTipoNec(t)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      filtroTipoNec === t
                        ? 'bg-brand text-brand-contrast border-brand'
                        : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                    }`}
                  >
                    {t === 'ALL' ? 'Todos' : TIPO_NECESIDAD_LABEL[t]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mostrarResueltos}
                  onChange={(e) => setMostrarResueltos(e.target.checked)}
                  className="w-4 h-4 rounded accent-brand"
                />
                <span>Mostrar resueltos</span>
              </label>

              <BotonExportar
                size="md"
                disabled={necesidadesFiltradas.length === 0}
                tituloSeccionPrincipal={`Lista ${nombreAmbitoActivo}`}
                onExportarExcel={() => exportarAExcel(construirExportNecesidades())}
                onExportarCSV={() => exportarACSV(construirExportNecesidades())}
                tituloTooltip="Exportar lista"
              />
            </div>
          </div>

          {necesidadesQuery.isLoading ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>Cargando lista…</span>
            </div>
          ) : necesidadesQuery.isError ? (
            <div className="s-badge-warn rounded-2xl p-4 text-sm font-semibold flex items-center justify-between gap-3">
              <span>No pudimos cargar la lista.</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void necesidadesQuery.refetch()}
              >
                Reintentar
              </Button>
            </div>
          ) : necesidadesFiltradas.length === 0 ? (
            <div className="s-card rounded-2xl p-10 text-center text-sm text-ink-muted space-y-2">
              <ShoppingCart className="w-7 h-7 mx-auto opacity-50" />
              <p className="font-bold text-ink">
                No hay elementos pendientes {nombreAmbitoActivo}
              </p>
              <p>Agregá lo que falte comprar, reponer o arreglar desde &ldquo;Agregar a la lista&rdquo;.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {necesidadesFiltradas.map((n) => {
                const esResuelto = n.estado === 'RESUELTO';
                return (
                  <article
                    key={n.id}
                    className={`s-card rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                      esResuelto ? 'opacity-70' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_TIPO_NECESIDAD[n.tipo]}`}>
                          {TIPO_NECESIDAD_LABEL[n.tipo]}
                        </span>
                        <h3
                          className={`font-extrabold text-ink text-base ${
                            esResuelto ? 'line-through' : ''
                          }`}
                        >
                          {n.titulo}
                        </h3>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${BADGE_PRIORIDAD[n.prioridad]}`}>
                          Prioridad {PRIORIDAD_NECESIDAD_LABEL[n.prioridad].toLowerCase()}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-bold text-ink s-tabular">
                          Cant: {n.cantidad}
                        </span>
                        {n.costoEstimado !== null && (
                          <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule text-xs font-bold text-ink-2 s-tabular">
                            Est. {formatearMoneda(n.costoEstimado)}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                        {n.elemento && (
                          <span className="px-2 py-0.5 rounded-lg bg-paper-2 border border-rule font-semibold text-ink-2">
                            Material: {n.elemento.nombre}
                          </span>
                        )}
                        {n.estado === 'EN_PROGRESO' && (
                          <span className="px-2 py-0.5 rounded-full font-bold s-badge-info">
                            En progreso
                          </span>
                        )}
                        {esResuelto && n.resueltoPor && (
                          <span>
                            Resuelto por {n.resueltoPor.nombre} {n.resueltoPor.apellido}
                          </span>
                        )}
                      </div>

                      {n.notas && <p className="text-xs text-ink-2">{n.notas}</p>}
                    </div>

                    {caps.canEditInventario && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Button
                          type="button"
                          variant={esResuelto ? 'secondary' : 'tonal'}
                          size="sm"
                          disabled={toggleEstadoNecMutation.isPending}
                          onClick={() =>
                            toggleEstadoNecMutation.mutate({
                              id: n.id,
                              estado: esResuelto ? 'PENDIENTE' : 'RESUELTO',
                            })
                          }
                        >
                          {esResuelto ? (
                            <>
                              <RotateCcw className="w-4 h-4" />
                              <span>Reabrir</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4" />
                              <span>Resolver</span>
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => abrirEditarNecesidad(n)}
                          aria-label="Editar elemento"
                        >
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setNecAEliminar(n)}
                          aria-label="Eliminar elemento"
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
        </div>
      )}

      {/* Drawer Elemento */}
      <Drawer
        abierto={elDrawerAbierto}
        onCerrar={() => {
          if (!guardarElementoMutation.isPending) setElDrawerAbierto(false);
        }}
        titulo={elEditando ? 'Editar material' : 'Nuevo material'}
        subtitulo={`Inventario ${nombreAmbitoActivo}`}
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setElDrawerAbierto(false)}
              disabled={guardarElementoMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => guardarElementoMutation.mutate()}
              disabled={
                guardarElementoMutation.isPending ||
                elNombre.trim().length < 2 ||
                !elCategoria.trim()
              }
            >
              {guardarElementoMutation.isPending ? 'Guardando…' : 'Guardar material'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <Input
            label="Nombre del material"
            value={elNombre}
            onChange={(e) => setElNombre(e.target.value)}
            placeholder="Ej: Carpa canadiense 6 personas"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Input
                label="Categoría"
                list="categorias-inventario-datalist"
                value={elCategoria}
                onChange={(e) => setElCategoria(e.target.value)}
                placeholder="Carpas y Refugios"
              />
              <datalist id="categorias-inventario-datalist">
                {CATEGORIAS_INVENTARIO_SUGERIDAS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <Input
              label="Cantidad"
              type="number"
              min={0}
              max={99999}
              value={elCantidad}
              onChange={(e) => setElCantidad(e.target.value)}
            />
          </div>

          <Select
            label="Estado"
            value={elEstado}
            onChange={(e) => setElEstado(e.target.value as EstadoElementoInventario)}
          >
            {(Object.keys(ESTADO_ELEMENTO_LABEL) as EstadoElementoInventario[]).map((est) => (
              <option key={est} value={est}>
                {ESTADO_ELEMENTO_LABEL[est]}
              </option>
            ))}
          </Select>

          <Input
            label="Ubicación (opcional)"
            value={elUbicacion}
            onChange={(e) => setElUbicacion(e.target.value)}
            placeholder="Ej: Depósito principal, estante 2"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Responsable / Prestado a (opcional)"
              value={elResponsableExt}
              onChange={(e) => setElResponsableExt(e.target.value)}
              placeholder="Ej: Patrulla Cóndor"
            />
            <Input
              label="Devolución estimada (opcional)"
              type="date"
              value={elFechaDev}
              onChange={(e) => setElFechaDev(e.target.value)}
            />
          </div>

          <Textarea
            label="Observaciones (opcional)"
            rows={3}
            maxLength={600}
            value={elObs}
            onChange={(e) => setElObs(e.target.value)}
            placeholder="Ej: Falta una estaca y revisar sobretecho."
          />
        </div>
      </Drawer>

      {/* Drawer Necesidad */}
      <Drawer
        abierto={necDrawerAbierto}
        onCerrar={() => {
          if (!guardarNecesidadMutation.isPending) setNecDrawerAbierto(false);
        }}
        titulo={necEditando ? 'Editar elemento de lista' : 'Agregar a comprar, reponer o arreglar'}
        subtitulo={`Lista ${nombreAmbitoActivo}`}
        mode="drawer"
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNecDrawerAbierto(false)}
              disabled={guardarNecesidadMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={() => guardarNecesidadMutation.mutate()}
              disabled={guardarNecesidadMutation.isPending || necTitulo.trim().length < 2}
            >
              {guardarNecesidadMutation.isPending ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TIPO_NECESIDAD_LABEL) as TipoNecesidadInventario[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setNecTipo(t)}
                className={`min-h-[40px] px-4 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  necTipo === t
                    ? 'bg-brand text-brand-contrast border-brand'
                    : 'bg-paper-2 text-ink-2 border-rule hover:border-brand/40'
                }`}
              >
                {TIPO_NECESIDAD_LABEL[t]}
              </button>
            ))}
          </div>

          <Input
            label="Título / Descripción corta"
            value={necTitulo}
            onChange={(e) => setNecTitulo(e.target.value)}
            placeholder="Ej: Comprar gasas y vendas para botiquín"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="Cantidad"
              type="number"
              min={1}
              max={99999}
              value={necCantidad}
              onChange={(e) => setNecCantidad(e.target.value)}
            />
            <Select
              label="Prioridad"
              value={necPrioridad}
              onChange={(e) => setNecPrioridad(e.target.value as PrioridadNecesidadInventario)}
            >
              {(Object.keys(PRIORIDAD_NECESIDAD_LABEL) as PrioridadNecesidadInventario[]).map(
                (p) => (
                  <option key={p} value={p}>
                    {PRIORIDAD_NECESIDAD_LABEL[p]}
                  </option>
                ),
              )}
            </Select>
          </div>

          <Select
            label="Estado"
            value={necEstado}
            onChange={(e) => setNecEstado(e.target.value as EstadoNecesidadInventario)}
          >
            {(Object.keys(ESTADO_NECESIDAD_LABEL) as EstadoNecesidadInventario[]).map((est) => (
              <option key={est} value={est}>
                {ESTADO_NECESIDAD_LABEL[est]}
              </option>
            ))}
          </Select>

          <Select
            label="Vincular a un material del stock (opcional)"
            value={necElementoId}
            onChange={(e) => setNecElementoId(e.target.value)}
          >
            <option value="">Sin vincular</option>
            {elementos.map((e) => (
              <option key={e.id} value={String(e.id)}>
                {e.nombre} ({e.categoria})
              </option>
            ))}
          </Select>

          <Input
            label="Costo estimado en ARS (opcional)"
            type="number"
            min={0}
            step={0.01}
            value={necCosto}
            onChange={(e) => setNecCosto(e.target.value)}
            placeholder="Ej: 15000"
          />

          <Textarea
            label="Notas (opcional)"
            rows={3}
            maxLength={600}
            value={necNotas}
            onChange={(e) => setNecNotas(e.target.value)}
            placeholder="Ej: Buscar presupuesto en ferretería del barrio."
          />
        </div>
      </Drawer>

      <ConfirmImpactDialog
        abierto={elAEliminar !== null}
        onCerrar={() => setElAEliminar(null)}
        onConfirmar={() => {
          if (elAEliminar) eliminarElementoMutation.mutate(elAEliminar.id);
        }}
        titulo="Eliminar material"
        mensaje={
          elAEliminar
            ? `Se eliminará "${elAEliminar.nombre}" del inventario ${nombreAmbitoActivo}. Las necesidades vinculadas quedarán sin material asociado.`
            : ''
        }
        textoConfirmar="Eliminar"
        tipoImpacto="danger"
        peligroso
        cargando={eliminarElementoMutation.isPending}
      />

      <ConfirmImpactDialog
        abierto={necAEliminar !== null}
        onCerrar={() => setNecAEliminar(null)}
        onConfirmar={() => {
          if (necAEliminar) eliminarNecesidadMutation.mutate(necAEliminar.id);
        }}
        titulo="Eliminar elemento de la lista"
        mensaje={
          necAEliminar
            ? `Se eliminará "${necAEliminar.titulo}" de la lista de compras, reposiciones y arreglos.`
            : ''
        }
        textoConfirmar="Eliminar"
        tipoImpacto="danger"
        peligroso
        cargando={eliminarNecesidadMutation.isPending}
      />
    </div>
  );
};
