import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  ChevronDown,
  ClipboardCheck,
  Clock,
  HelpCircle,
  Lightbulb,
  Monitor,
  Printer,
  Search,
  Smartphone,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import {
  GUIAS_AYUDA,
  PERFILES_AYUDA,
  detectarPerfilAyudaInicial,
  filtrarGuiasAyuda,
  obtenerFaqsVisibles,
  obtenerPerfilesVisiblesAyuda,
  type GuiaAyudaItem,
  type PerfilAyuda,
} from '../../data/guiasAyuda';
import {
  Badge,
  Button,
  EmptyState,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../../components/ui';

const ICONOS_PERFIL: Record<PerfilAyuda, React.ReactNode> = {
  familias: <Users className="w-4 h-4" />,
  protagonistas: <Award className="w-4 h-4" />,
  educadores: <ClipboardCheck className="w-4 h-4" />,
  cooperadora: <Wallet className="w-4 h-4" />,
};

const DISPOSITIVO_LABEL: Record<GuiaAyudaItem['dispositivo'], { label: string; icon: React.ReactNode }> = {
  celular: { label: 'Celular', icon: <Smartphone className="w-3 h-3" /> },
  compu: { label: 'Compu', icon: <Monitor className="w-3 h-3" /> },
  ambos: { label: 'Celular y compu', icon: <Smartphone className="w-3 h-3" /> },
};

export const AyudaPage: React.FC = () => {
  const caps = useCapabilities();
  const [searchParams, setSearchParams] = useSearchParams();

  const perfilesVisibles = useMemo(() => obtenerPerfilesVisiblesAyuda(caps), [caps]);
  const perfilInicial = useMemo(() => detectarPerfilAyudaInicial(caps), [caps]);

  const perfilParam = searchParams.get('perfil') as PerfilAyuda | null;
  const perfilActivo: PerfilAyuda =
    perfilParam && perfilesVisibles.includes(perfilParam) ? perfilParam : perfilInicial;

  const [busqueda, setBusqueda] = useState('');
  const [categoriaActiva, setCategoriaActiva] = useState<string>('TODAS');
  const [guiasAbiertas, setGuiasAbiertas] = useState<Record<string, boolean>>({});
  const [faqsAbiertas, setFaqsAbiertas] = useState<Record<string, boolean>>({});

  const hayBusqueda = busqueda.trim().length > 0;
  const infoPerfil = PERFILES_AYUDA[perfilActivo];

  const tabsPerfiles = useMemo<SegmentedTabItem<PerfilAyuda>[]>(
    () =>
      perfilesVisibles.map((id) => ({
        id,
        label: PERFILES_AYUDA[id].labelCorto,
        icon: ICONOS_PERFIL[id],
        badge: GUIAS_AYUDA.filter((g) => g.perfil === id).length,
      })),
    [perfilesVisibles],
  );

  const categoriasDelPerfil = useMemo(() => {
    const unicas = new Set<string>();
    for (const g of GUIAS_AYUDA) {
      if (g.perfil === perfilActivo) unicas.add(g.categoria);
    }
    return ['TODAS', ...Array.from(unicas)];
  }, [perfilActivo]);

  const guiasFiltradas = useMemo(
    () =>
      filtrarGuiasAyuda(GUIAS_AYUDA, {
        perfilesVisibles,
        perfilActivo,
        busqueda,
        categoria: categoriaActiva,
      }),
    [perfilesVisibles, perfilActivo, busqueda, categoriaActiva],
  );

  const faqsVisibles = useMemo(
    () => obtenerFaqsVisibles(perfilesVisibles, perfilActivo, busqueda),
    [perfilesVisibles, perfilActivo, busqueda],
  );

  const todasAbiertas =
    guiasFiltradas.length > 0 && guiasFiltradas.every((g) => Boolean(guiasAbiertas[g.id]));

  const handleCambiarPerfil = (nuevo: PerfilAyuda) => {
    setCategoriaActiva('TODAS');
    const next = new URLSearchParams(searchParams);
    next.set('perfil', nuevo);
    setSearchParams(next, { replace: true });
  };

  const toggleGuia = (id: string) => {
    setGuiasAbiertas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleFaq = (id: string) => {
    setFaqsAbiertas((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleTodas = () => {
    if (todasAbiertas) {
      setGuiasAbiertas((prev) => {
        const next = { ...prev };
        for (const g of guiasFiltradas) delete next[g.id];
        return next;
      });
    } else {
      setGuiasAbiertas((prev) => {
        const next = { ...prev };
        for (const g of guiasFiltradas) next[g.id] = true;
        return next;
      });
    }
  };

  const handleLimpiarFiltros = () => {
    setBusqueda('');
    setCategoriaActiva('TODAS');
  };

  const handleImprimir = () => {
    // Al imprimir desplegamos las guías visibles para que salgan completas en papel o PDF.
    setGuiasAbiertas((prev) => {
      const next = { ...prev };
      for (const g of guiasFiltradas) next[g.id] = true;
      return next;
    });
    window.setTimeout(() => {
      window.print();
    }, 80);
  };

  return (
    <div className="s-zona-tactil space-y-5">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-brand/15 text-brand-ink flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-ink">
              Centro de ayuda
            </h1>
          </div>
          <p className="text-sm text-ink-muted max-w-2xl">
            Guías paso a paso adaptadas a los permisos de tu cuenta para usar la app del Grupo Scout
            Juan XXIII N° 196 desde el celular o la computadora.
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={handleImprimir}
          className="print:hidden shrink-0 self-start sm:self-center"
        >
          <Printer className="w-4 h-4" />
          <span>Imprimir guía</span>
        </Button>
      </div>

      {/* Controles: Tabs de perfil + buscador */}
      <div className="s-card rounded-2xl p-3.5 sm:p-4 space-y-3.5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <SegmentedTabs
            items={tabsPerfiles}
            activeId={perfilActivo}
            onChange={handleCambiarPerfil}
            ariaLabel="Perfil de la guía de ayuda"
          />

          <div className="relative w-full lg:w-80">
            <Search
              className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar tema, ej: transferencia, QR, asistencia…"
              aria-label="Buscar en las guías de ayuda"
              className="s-input w-full min-h-[42px] pl-9 pr-9 py-2 rounded-xl text-sm"
            />
            {hayBusqueda && (
              <button
                type="button"
                onClick={() => setBusqueda('')}
                aria-label="Limpiar búsqueda"
                className="w-8 h-8 rounded-lg text-ink-muted hover:text-ink hover:bg-paper-2 flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {hayBusqueda ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted pt-1 border-t border-rule">
            <span>
              Buscando en todos tus perfiles disponibles (
              <strong className="text-ink s-tabular">{guiasFiltradas.length}</strong>{' '}
              {guiasFiltradas.length === 1 ? 'guía' : 'guías'} y{' '}
              <strong className="text-ink s-tabular">{faqsVisibles.length}</strong>{' '}
              {faqsVisibles.length === 1 ? 'pregunta frecuente' : 'preguntas frecuentes'}).
            </span>
            <button
              type="button"
              onClick={handleLimpiarFiltros}
              className="font-bold text-brand-ink hover:underline cursor-pointer"
            >
              Limpiar búsqueda
            </button>
          </div>
        ) : (
          <div className="space-y-2.5 pt-1 border-t border-rule">
            <p className="text-xs sm:text-sm text-ink-2">{infoPerfil.descripcion}</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {categoriasDelPerfil.map((cat) => {
                const activa = categoriaActiva === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaActiva(cat)}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      activa
                        ? 'bg-brand/15 border-brand/45 text-brand-ink'
                        : 'bg-paper-2 border-rule text-ink-muted hover:text-ink hover:bg-surface'
                    }`}
                  >
                    {cat === 'TODAS' ? 'Todas' : cat}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Primeros 5 minutos (visible sin búsqueda) */}
      {!hayBusqueda && (
        <section className="s-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-ink">
                Primeros 5 minutos — {infoPerfil.label}
              </h2>
              <p className="text-xs sm:text-sm text-ink-muted">
                Lo esencial para arrancar hoy sin perder tiempo.
              </p>
            </div>
            <Badge variant="brand" size="sm">Inicio rápido</Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {infoPerfil.primerosPasos.map((paso, idx) => {
              const puedeIr = Boolean(
                paso.ruta && (!paso.puedeNavegar || paso.puedeNavegar(caps)),
              );
              return (
                <div
                  key={paso.titulo}
                  className="rounded-xl border border-rule bg-paper/65 p-3.5 flex gap-3 items-start"
                >
                  <span className="w-7 h-7 rounded-lg bg-brand text-brand-contrast text-xs font-extrabold flex items-center justify-center shrink-0 s-tabular">
                    {idx + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-sm font-bold text-ink">{paso.titulo}</div>
                    <p className="text-xs text-ink-muted leading-relaxed">{paso.detalle}</p>
                    {puedeIr && paso.ruta && (
                      <Link
                        to={paso.ruta}
                        className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-brand-ink hover:underline print:hidden"
                      >
                        <span>{paso.rutaLabel ?? 'Ir ahora'}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Lista de guías paso a paso */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-extrabold text-ink">
            {hayBusqueda
              ? 'Guías encontradas'
              : `Guías paso a paso (${infoPerfil.label})`}
          </h2>

          {guiasFiltradas.length > 0 && (
            <button
              type="button"
              onClick={handleToggleTodas}
              className="s-btn-ghost px-3 min-h-[36px] rounded-xl text-xs font-bold text-brand-ink cursor-pointer print:hidden"
            >
              {todasAbiertas ? 'Contraer todas' : 'Expandir todas'}
            </button>
          )}
        </div>

        {guiasFiltradas.length === 0 ? (
          <EmptyState
            icon={<Search className="w-5 h-5" />}
            title="No encontramos guías para esa búsqueda"
            description="Probá con otra palabra (por ejemplo: cuota, transferencia, asistencia, QR, legajo o campamento)."
            action={
              <Button type="button" variant="secondary" onClick={handleLimpiarFiltros}>
                Limpiar búsqueda
              </Button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {guiasFiltradas.map((guia) => {
              const abierta = Boolean(guiasAbiertas[guia.id]);
              const disp = DISPOSITIVO_LABEL[guia.dispositivo];
              const puedeIr = Boolean(
                guia.ruta && (!guia.puedeNavegar || guia.puedeNavegar(caps)),
              );
              return (
                <article
                  key={guia.id}
                  className="s-card rounded-2xl overflow-hidden transition-colors"
                >
                  <button
                    type="button"
                    aria-expanded={abierta}
                    aria-controls={`guia-panel-${guia.id}`}
                    onClick={() => toggleGuia(guia.id)}
                    className="w-full p-4 text-left flex items-start justify-between gap-3 hover:bg-paper/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {hayBusqueda && (
                          <Badge variant="brand" size="sm">
                            {PERFILES_AYUDA[guia.perfil].labelCorto}
                          </Badge>
                        )}
                        <Badge variant="neutral" size="sm">{guia.categoria}</Badge>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                          <Clock className="w-3 h-3" />
                          {guia.tiempoEstimado}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                          {disp.icon}
                          {disp.label}
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-base font-extrabold text-ink">
                        {guia.titulo}
                      </h3>
                      <p className="text-xs sm:text-sm text-ink-muted">{guia.resumen}</p>
                    </div>
                    <ChevronDown
                      className={`w-5 h-5 text-ink-muted shrink-0 mt-1 transition-transform duration-200 print:hidden ${
                        abierta ? 'rotate-180 text-brand-ink' : ''
                      }`}
                    />
                  </button>

                  {abierta && (
                    <div
                      id={`guia-panel-${guia.id}`}
                      className="px-4 pb-4 pt-3 border-t border-rule space-y-3.5 bg-paper/35"
                    >
                      <ol className="space-y-2.5">
                        {guia.pasos.map((paso, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-sm text-ink-2">
                            <span className="w-6 h-6 rounded-full bg-surface border border-rule text-xs font-extrabold text-ink flex items-center justify-center shrink-0 mt-0.5 s-tabular">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed">{paso}</span>
                          </li>
                        ))}
                      </ol>

                      {guia.consejo && (
                        <div className="rounded-xl border border-brand/30 bg-brand-soft/65 p-3 flex items-start gap-2.5 text-xs sm:text-sm text-brand-soft-ink">
                          <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <strong className="font-bold">Consejo:</strong> {guia.consejo}
                          </div>
                        </div>
                      )}

                      {puedeIr && guia.ruta && (
                        <div className="pt-1 print:hidden">
                          <Link
                            to={guia.ruta}
                            className="s-btn-sec inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold"
                          >
                            <span>{guia.rutaLabel ?? 'Abrir pantalla'}</span>
                            <ArrowRight className="w-4 h-4" />
                          </Link>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Preguntas frecuentes */}
      {faqsVisibles.length > 0 && (
        <section className="space-y-3 pt-2">
          <h2 className="text-base sm:text-lg font-extrabold text-ink">
            Preguntas frecuentes
          </h2>
          <div className="s-card rounded-2xl divide-y divide-rule overflow-hidden">
            {faqsVisibles.map((faq) => {
              const abierta = Boolean(faqsAbiertas[faq.id]);
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    aria-expanded={abierta}
                    onClick={() => toggleFaq(faq.id)}
                    className="w-full p-4 text-left flex items-center justify-between gap-3 hover:bg-paper/50 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-bold text-ink">{faq.pregunta}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-200 print:hidden ${
                        abierta ? 'rotate-180 text-brand-ink' : ''
                      }`}
                    />
                  </button>
                  {abierta && (
                    <div className="px-4 pb-4 text-sm text-ink-2 leading-relaxed bg-paper/35">
                      {faq.respuesta}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
