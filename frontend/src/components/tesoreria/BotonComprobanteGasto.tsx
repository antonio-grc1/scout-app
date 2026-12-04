import React, { useState } from 'react';
import { Loader2, Paperclip } from 'lucide-react';
import type { ArchivoMeta } from '../../services/comprobantes.service';
import { abrirComprobanteGasto } from '../../services/gastos.service';
import { useToastStore } from '../../store/toastStore';
import { traducirErrorAmigable } from '../../lib/formatters';

export interface BotonComprobanteGastoProps {
  gastoId: number;
  archivo: Pick<ArchivoMeta, 'nombreOriginal' | 'mimeType'>;
  /** Muestra "Ver" al lado del clip (si no, solo el ícono). */
  conTexto?: boolean;
  className?: string;
}

/** Abre la foto o el PDF del ticket/factura adjunto a un gasto. */
export const BotonComprobanteGasto: React.FC<BotonComprobanteGastoProps> = ({
  gastoId,
  archivo,
  conTexto = false,
  className = '',
}) => {
  const [abriendo, setAbriendo] = useState(false);

  const handleClick = async () => {
    setAbriendo(true);
    try {
      await abrirComprobanteGasto(gastoId, archivo);
    } catch (err) {
      useToastStore
        .getState()
        .mostrarToast(traducirErrorAmigable(err, 'No se pudo abrir el comprobante.'), 'error');
    } finally {
      setAbriendo(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={abriendo}
      className={`inline-flex items-center justify-center gap-1 rounded-lg text-brand hover:bg-brand/10 transition cursor-pointer disabled:opacity-60 no-underline ${className}`}
      title={`Ver comprobante adjunto (${archivo.nombreOriginal})`}
      aria-label="Ver comprobante adjunto"
    >
      {abriendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
      {conTexto && <span className="text-xs font-bold">Ver</span>}
    </button>
  );
};
