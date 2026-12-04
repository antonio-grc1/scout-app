import React, { useLayoutEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useToastStore } from '../../store/toastStore';
import { quitarParamsDeUrl, resolverRetornoLista } from '../../lib/navegacionLista';
import { ExpedienteMiembro, type TabExpediente } from './ExpedienteMiembro';

const TABS_VALIDAS: readonly TabExpediente[] = [
  'datos',
  'cuotas',
  'ficha',
  'progresion',
  'asistencia',
  'pase',
  'seguridad',
];

export const MiembroDetallePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const retorno = useMemo(
    () => resolverRetornoLista(location.state, '/miembros', 'Miembros'),
    [location.state],
  );
  const textoVolver = `Volver a ${retorno.label.toLowerCase()}`;

  const usuarioId = useMemo(() => {
    const parsed = Number(id);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }, [id]);

  // La ventana comparte el scroll con el padrón: el miembro siempre abre arriba.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [usuarioId]);

  const tabInicial = useMemo<TabExpediente>(() => {
    const t = searchParams.get('tab') as TabExpediente | null;
    return t && TABS_VALIDAS.includes(t) ? t : 'datos';
  }, [searchParams]);

  const handleTabChange = (nuevoTab: TabExpediente) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', nuevoTab);
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  if (usuarioId === null) {
    return (
      <div className="s-anim-view max-w-4xl mx-auto space-y-4">
        <Link
          to={retorno.to}
          state={{ fromDetail: true }}
          className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{textoVolver}</span>
        </Link>

        <div className="s-card rounded-2xl p-8 text-center space-y-2.5">
          <AlertCircle className="w-9 h-9 text-rose-500 mx-auto" />
          <h1 className="text-lg font-extrabold text-ink">Miembro no válido</h1>
          <p className="text-sm text-ink-muted">
            El identificador del expediente no es válido o fue eliminado.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="s-anim-view w-full mx-auto space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Link
          to={retorno.to}
          state={{ fromDetail: true }}
          className="s-btn-sec s-touch px-4 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{textoVolver}</span>
        </Link>

        {/* B7-10: sin el id interno ("Expediente #4"); el nombre del miembro está en el encabezado del expediente. */}
        <span className="text-[13px] font-bold text-ink-muted">Expediente</span>
      </div>

      {/* En Progresión (espacio de trabajo a ancho completo) la tarjeta resigna relleno. */}
      <div
        className={`s-card rounded-2xl ${tabInicial === 'progresion' ? 'p-2.5 sm:p-4' : 'p-5 sm:p-6'}`}
      >
        <ExpedienteMiembro
          usuarioId={usuarioId}
          tabInicial={tabInicial}
          onTabChange={handleTabChange}
          onEliminado={(msg) => {
            mostrarToast(msg, 'exito');
            navigate(quitarParamsDeUrl(retorno.to, ['miembro', 'tab']), { replace: true });
          }}
          onClaveReseteada={(msg) => mostrarToast(msg, 'exito')}
        />
      </div>
    </div>
  );
};
