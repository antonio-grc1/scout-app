import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { Button, Drawer } from '../../components/ui';
import { traducirErrorAmigable } from '../../lib/formatters';

interface DocumentoPreparable {
  plantillaId: number;
  titulo: string;
  tituloNuevo: string;
  principal: boolean;
  yaPreparada: boolean;
  pdfPropio: boolean;
  textosConAnioAnterior: number;
}

interface Props {
  abierto: boolean;
  /** Ciclo al que se copian los documentos activos del año anterior. */
  ciclo: number;
  onCerrar: () => void;
  onPreparado: (mensaje: string) => void;
}

/** Copia los documentos activos del año anterior al ciclo indicado. */
export const ModalPrepararDocumentosCiclo: React.FC<Props> = ({
  abierto,
  ciclo,
  onCerrar,
  onPreparado,
}) => {
  const [excluidos, setExcluidos] = useState<number[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['legajos-preparacion', ciclo],
    enabled: abierto,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () =>
      (
        await api.get<{ items: DocumentoPreparable[] }>(
          `/legajos/plantillas/preparacion?cicloAnio=${ciclo}`,
        )
      ).data,
  });

  const items = query.data?.items ?? [];
  const elegidos = items.filter((d) => !d.yaPreparada && !excluidos.includes(d.plantillaId));

  const cerrar = () => {
    setExcluidos([]);
    setError(null);
    onCerrar();
  };

  const guardar = async () => {
    setError(null);
    setGuardando(true);
    try {
      const { data } = await api.post<{ creadas: number }>(
        '/legajos/plantillas/preparar-ciclo',
        { cicloAnio: ciclo, plantillaIds: elegidos.map((d) => d.plantillaId) },
        { timeout: 30000 },
      );
      onPreparado(
        data.creadas === 1
          ? `Se creó 1 documento para ${ciclo}.`
          : `Se crearon ${data.creadas} documentos para ${ciclo}.`,
      );
      cerrar();
    } catch (err) {
      setError(traducirErrorAmigable(err, `No se pudo preparar el ciclo ${ciclo}.`));
      void query.refetch();
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Drawer
      abierto={abierto}
      onCerrar={cerrar}
      mode="sheet"
      bloqueado={guardando}
      titulo={`Preparar documentos ${ciclo}`}
      subtitulo={`Copia los documentos activos de ${ciclo - 1}, con sus mismas preguntas.`}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={cerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={guardando}
            disabled={elegidos.length === 0}
            onClick={() => void guardar()}
          >
            Crear documentos {ciclo}
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {query.isLoading && (
          <div className="p-8 flex items-center justify-center gap-2 text-sm text-ink-muted">
            <Loader2 className="w-5 h-5 animate-spin text-brand" />
            <span>Cargando documentos de {ciclo - 1}…</span>
          </div>
        )}
        {query.isError && (
          <div role="alert" className="s-badge-warn rounded-xl p-3 text-sm">
            {traducirErrorAmigable(query.error, `No se pudieron cargar los documentos de ${ciclo - 1}.`)}
          </div>
        )}
        {query.isSuccess && items.length === 0 && (
          <p className="text-sm text-ink-muted">
            No hay documentos activos de {ciclo - 1} para copiar. Usá “Nuevo documento”.
          </p>
        )}

        {items.map((d) => (
          <label
            key={d.plantillaId}
            className={`flex items-start gap-3 p-4 rounded-2xl border border-rule bg-paper-2 ${
              d.yaPreparada ? '' : 'cursor-pointer'
            }`}
          >
            <input
              type="checkbox"
              className="w-5 h-5 mt-0.5 accent-brand shrink-0"
              checked={!d.yaPreparada && !excluidos.includes(d.plantillaId)}
              disabled={d.yaPreparada || guardando}
              onChange={(e) =>
                setExcluidos((prev) =>
                  e.target.checked
                    ? prev.filter((id) => id !== d.plantillaId)
                    : [...prev, d.plantillaId],
                )
              }
            />
            <span className="min-w-0 space-y-1 text-[13px]">
              <span className="block text-base font-extrabold text-ink">{d.tituloNuevo}</span>
              {d.yaPreparada ? (
                <span className="block font-semibold text-ink-muted">Ya está creado en {ciclo}.</span>
              ) : (
                <>
                  {d.principal && <span className="block text-ink-muted">Documento principal</span>}
                  {d.pdfPropio && (
                    <span className="block text-ink-2">
                      Usa un PDF subido por el grupo: si tiene el año impreso, subí el nuevo después
                      de copiarlo.
                    </span>
                  )}
                  {d.textosConAnioAnterior > 0 && (
                    <span className="block text-ink-2">
                      Sus textos mencionan {ciclo - 1}: revisalos después de copiarlo.
                    </span>
                  )}
                </>
              )}
            </span>
          </label>
        ))}

        {elegidos.length > 0 && (
          <p className="s-panel rounded-xl p-3.5 text-[13px] text-ink-2">
            {ciclo > new Date().getFullYear()
              ? `Las familias los van a poder completar desde el 1 de enero de ${ciclo}. `
              : 'Las familias los van a poder completar desde ahora. '}
            En {ciclo} solo se usan los documentos de ese ciclo: los que no copies dejan de pedirse.
          </p>
        )}
        {error && (
          <div role="alert" className="s-badge-warn rounded-xl p-3 text-sm font-semibold">
            {error}
          </div>
        )}
      </div>
    </Drawer>
  );
};
