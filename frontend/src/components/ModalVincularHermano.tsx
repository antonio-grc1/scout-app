import React, { useState, useEffect } from 'react';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { api } from '../api/client';
import {
  agruparCandidatosPorFamilia,
  esAdultoResponsableEnFamilia,
  type OpcionGrupoHermanos,
  traducirErrorAmigable,
  type VinculoFamiliar,
} from '../lib/formatters';
import {
  X,
  UserPlus,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Users,
  MapPin,
} from 'lucide-react';
import { Button } from './ui';

interface Props {
  abierto: boolean;
  usuarioId: number;
  usuarioNombre: string;
  usuarioTipoMiembro?: string | null;
  usuarioVinculoFamiliar?: VinculoFamiliar | null;
  grupoFamiliarActualId?: number | null;
  onCerrar: () => void;
  onVinculado: () => void;
  embedded?: boolean;
}

export const ModalVincularHermano: React.FC<Props> = ({
  abierto,
  usuarioId,
  usuarioNombre,
  usuarioTipoMiembro,
  usuarioVinculoFamiliar,
  grupoFamiliarActualId,
  onCerrar,
  onVinculado,
  embedded = false,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [gruposOpciones, setGruposOpciones] = useState<OpcionGrupoHermanos[]>([]);
  const [grupoSeleccionado, setGrupoSeleccionado] = useState<OpcionGrupoHermanos | null>(null);
  const [vinculoUsuario, setVinculoUsuario] = useState<VinculoFamiliar>('PROTAGONISTA');
  const [vinculoHermano, setVinculoHermano] = useState<VinculoFamiliar>('PROTAGONISTA');
  const [buscando, setBuscando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esAdultoPorDefectoUsuario = esAdultoResponsableEnFamilia({
    tipoMiembro: usuarioTipoMiembro,
    vinculoFamiliar: usuarioVinculoFamiliar,
  });

  const { backdropProps, contentProps } = useModalOverlay({
    abierto: !embedded && abierto,
    onCerrar,
    bloqueado: guardando,
  });

  useEffect(() => {
    if (!abierto) {
      setBusqueda('');
      setGruposOpciones([]);
      setGrupoSeleccionado(null);
      setVinculoUsuario(esAdultoPorDefectoUsuario ? 'ADULTO_RESPONSABLE' : 'PROTAGONISTA');
      setVinculoHermano('PROTAGONISTA');
      setError(null);
    }
  }, [abierto, esAdultoPorDefectoUsuario]);

  useEffect(() => {
    if (!grupoSeleccionado?.representante) return;
    const rep = grupoSeleccionado.representante;
    const asigs: any[] = Array.isArray(rep.asignaciones) ? rep.asignaciones : [];
    const soloApoyo =
      asigs.length > 0 && asigs.every((a) => a?.unidad?.tipo === 'SIN_RAMA_APOYO');
    const esAdultoRep =
      esAdultoResponsableEnFamilia({
        tipoMiembro: rep.tipoMiembro,
        vinculoFamiliar: rep.vinculoFamiliar,
      }) || soloApoyo;
    setVinculoUsuario(esAdultoPorDefectoUsuario ? 'ADULTO_RESPONSABLE' : 'PROTAGONISTA');
    setVinculoHermano(esAdultoRep ? 'ADULTO_RESPONSABLE' : 'PROTAGONISTA');
  }, [grupoSeleccionado, esAdultoPorDefectoUsuario]);

  // Búsqueda automática en vivo al escribir DNI, Nombre o Apellido
  useEffect(() => {
    if (!abierto) return;
    const termino = busqueda.trim();
    if (termino.length < 2) {
      setGruposOpciones([]);
      setGrupoSeleccionado(null);
      setError(null);
      setBuscando(false);
      return;
    }

    const timer = setTimeout(async () => {
      setBuscando(true);
      setError(null);
      try {
        const res = await api.get(`/miembros/hermanos/buscar?q=${encodeURIComponent(termino)}`);
        const items = Array.isArray(res.data) ? res.data : [];
        const agrupados = agruparCandidatosPorFamilia(items, usuarioId, grupoFamiliarActualId);
        setGruposOpciones(agrupados);
        if (agrupados.length === 1) {
          setGrupoSeleccionado(agrupados[0]);
        } else {
          setGrupoSeleccionado((prev) =>
            prev ? agrupados.find((g) => g.key === prev.key) || null : null,
          );
        }
      } catch (err: any) {
        setError(traducirErrorAmigable(err, 'Error al buscar coincidencias.'));
      } finally {
        setBuscando(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [busqueda, abierto, usuarioId, grupoFamiliarActualId]);

  if (!abierto) return null;

  const handleConfirmar = async () => {
    if (!grupoSeleccionado?.representante?.dni) return;
    setGuardando(true);
    setError(null);

    try {
      await api.post('/tesoreria/familias/vincular-hermano', {
        usuarioId,
        hermanoDni: grupoSeleccionado.representante.dni,
        vinculoUsuario,
        vinculoHermano,
      });
      onVinculado();
      onCerrar();
    } catch (err: any) {
      setError(traducirErrorAmigable(err, 'Error al vincular al grupo familiar.'));
    } finally {
      setGuardando(false);
    }
  };

  const contenido = (
    <div
      className={
        embedded
          ? 'bg-surface border border-rule rounded-2xl w-full overflow-clip'
          : 'bg-surface border border-rule rounded-3xl max-w-lg w-full shadow-md overflow-hidden flex flex-col max-h-[90dvh]'
      }
      {...(embedded ? {} : contentProps)}
    >
      {/* Encabezado */}
      {!embedded && (
        <div className="flex items-center justify-between p-5 border-b border-rule bg-paper-2 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-brand/10 text-brand">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-ink text-lg">
                Vincular al grupo familiar
              </h3>
              <p className="text-[13px] text-ink-muted">
                Buscá por DNI, nombre o apellido para asociar a {usuarioNombre}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCerrar}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 rounded-xl hover:bg-paper-2 text-ink-muted hover:text-ink transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Cuerpo */}
      <div
        className={
          embedded
            ? 'p-4 sm:p-6 space-y-4'
            : 'p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0 overscroll-contain'
        }
      >
        {embedded && (
          <p className="text-[13px] text-ink-muted leading-snug">
            Buscá por DNI, nombre o apellido para asociar a {usuarioNombre}.
          </p>
        )}
        {error && (
          <div role="alert" className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-800 dark:text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className="block text-[13px] font-semibold text-ink-2 mb-1.5">
            DNI, nombre o apellido del familiar (hermano/a o madre/padre)
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Escribí DNI, nombre o apellido para ver coincidencias..."
              className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl border border-rule bg-surface text-ink focus:border-brand focus:ring-2 focus:ring-brand/20 outline-none transition-colors text-base sm:text-[15px]"
            />
            {buscando && (
              <Loader2 className="w-4 h-4 text-brand animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
            )}
          </div>
        </div>

        {/* Lista desplegable de grupos de hermanos / candidatos coincidentes */}
        {busqueda.trim().length >= 2 && !buscando && gruposOpciones.length === 0 && (
          <div className="p-4 rounded-2xl bg-paper-2 border border-rule text-center text-sm text-ink-muted">
            No se encontraron miembros activos con "{busqueda.trim()}".
          </div>
        )}

        {gruposOpciones.length > 0 && (
          <div className="space-y-2.5">
            <span className="text-xs font-bold text-ink-muted block">
              Seleccioná el grupo de hermanos correspondiente ({gruposOpciones.length}{' '}
              {gruposOpciones.length === 1 ? 'opción encontrada' : 'opciones encontradas'}):
            </span>
            <div className={embedded ? 'space-y-2' : 'max-h-60 overflow-y-auto space-y-2 pr-1'}>
              {gruposOpciones.map((grupo) => {
                const seleccionado = grupoSeleccionado?.key === grupo.key;
                return (
                  <button
                    aria-pressed={seleccionado}
                    key={grupo.key}
                    type="button"
                    onClick={() => setGrupoSeleccionado(grupo)}
                    className={`w-full text-left p-4 rounded-2xl border transition cursor-pointer space-y-2 ${
                      seleccionado
                        ? 'bg-brand/15 border-brand ring-1 ring-brand'
                        : 'bg-paper-2 border-rule hover:bg-paper-2'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-brand shrink-0" />
                        <span className="text-sm font-extrabold text-ink">
                          {grupo.esGrupoExistente
                            ? `${grupo.nombreFamilia} (${grupo.integrantes.length} integrantes)`
                            : `Nuevo grupo con ${grupo.representante.nombre} ${grupo.representante.apellido}`}
                        </span>
                      </div>
                      {seleccionado && (
                        <CheckCircle2 className="w-4 h-4 text-brand shrink-0" />
                      )}
                    </div>

                    {/* Integrantes del grupo familiar */}
                    <div className="flex flex-wrap gap-1.5">
                      {grupo.integrantes.map((m) => {
                        const esAdulto = esAdultoResponsableEnFamilia(m);
                        return (
                          <span
                            key={m.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-rule text-xs font-bold text-ink"
                          >
                            <span>
                              {m.nombre} {m.apellido}
                            </span>
                            {esAdulto && (
                              <span className="px-1.5 py-0.5 rounded bg-paper-3 text-[11px] font-bold text-ink-2">
                                Adulto
                              </span>
                            )}
                            <span className="text-xs font-normal text-ink-muted">
                              (DNI {m.dni} • {m.ramaNombre})
                            </span>
                          </span>
                        );
                      })}
                    </div>

                    {/* Datos adicionales para diferenciar familias con el mismo apellido */}
                    {(grupo.madreNombre || grupo.padreNombre || grupo.domicilio) && (
                      <div className="text-xs text-ink-muted flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                        {grupo.madreNombre && <span>Madre: {grupo.madreNombre}</span>}
                        {grupo.padreNombre && <span>Padre: {grupo.padreNombre}</span>}
                        {grupo.domicilio && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5" />
                            {grupo.domicilio}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selector de rol en la familia y resumen */}
        {grupoSeleccionado && (() => {
          const rep = grupoSeleccionado.representante;
          const otrosProtagonistas = grupoSeleccionado.integrantes.filter((m) =>
            m.id === rep.id
              ? vinculoHermano === 'PROTAGONISTA'
              : !esAdultoResponsableEnFamilia(m),
          ).length;
          const totalProtagonistas =
            otrosProtagonistas + (vinculoUsuario === 'PROTAGONISTA' ? 1 : 0);
          return (
            <div className="p-4 rounded-2xl bg-brand/10 border border-brand/30 space-y-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-ink font-extrabold text-[13px]">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-brand" />
                <span>
                  Se vinculará a {usuarioNombre} con{' '}
                  {grupoSeleccionado.integrantes.map((i) => `${i.nombre} ${i.apellido}`).join(', ')}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label className="block space-y-1">
                  <span className="text-xs font-bold text-ink-2 block truncate">
                    Rol de {usuarioNombre}
                  </span>
                  <select
                    value={vinculoUsuario}
                    onChange={(e) => setVinculoUsuario(e.target.value as VinculoFamiliar)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-rule bg-surface text-ink text-xs font-semibold outline-none focus:border-brand"
                  >
                    <option value="PROTAGONISTA">Hermano/a protagonista</option>
                    <option value="ADULTO_RESPONSABLE">Madre / Padre / Cooperadora</option>
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-bold text-ink-2 block truncate">
                    Rol de {rep.nombre} {rep.apellido}
                  </span>
                  <select
                    value={vinculoHermano}
                    onChange={(e) => setVinculoHermano(e.target.value as VinculoFamiliar)}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-rule bg-surface text-ink text-xs font-semibold outline-none focus:border-brand"
                  >
                    <option value="PROTAGONISTA">Hermano/a protagonista</option>
                    <option value="ADULTO_RESPONSABLE">Madre / Padre / Cooperadora</option>
                  </select>
                </label>
              </div>

              <p className="text-xs text-ink-muted leading-relaxed">
                {totalProtagonistas >= 2
                  ? `Quedarán ${totalProtagonistas} protagonistas activos en la familia: aplicará descuento por hermanos cuando esté configurado.`
                  : 'Vínculo familiar registrado sin descuento por hermanos (el descuento requiere 2 o más protagonistas activos; los adultos responsables/Cooperadora no suman).'}
              </p>
            </div>
          );
        })()}

        {/* Pie de Botones */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-rule">
          <button
            type="button"
            onClick={onCerrar}
            className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 py-2 rounded-[11px] text-sm cursor-pointer"
          >
            Cancelar
          </button>
          <Button
            type="button"
            variant="primary"
            onClick={handleConfirmar}
            disabled={!grupoSeleccionado || guardando}
          >
            {guardando ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Users className="w-4 h-4" />
            )}
            <span>
              {guardando ? 'Vinculando...' : 'Confirmar adhesión al grupo familiar'}
            </span>
          </Button>
        </div>
      </div>
    </div>
  );

  if (embedded) return contenido;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
      {...backdropProps}
    >
      {contenido}
    </div>
  );
};
