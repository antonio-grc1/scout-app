import { api } from '../api/client';
import { asegurarMimeBlob, type ArchivoMeta } from './comprobantes.service';

/** Foto o PDF del ticket/factura adjunto a un gasto de caja. */
export async function obtenerBlobComprobanteGasto(gastoId: number, mimeType: string): Promise<Blob> {
  const res = await api.get<Blob>(`/tesoreria/gastos/${gastoId}/comprobante`, {
    responseType: 'blob',
  });
  return asegurarMimeBlob(res.data, mimeType);
}

/**
 * Abre el comprobante del gasto en otra pestaña. Si el navegador bloquea la ventana (iOS, popups),
 * lo descarga con su nombre original.
 */
export async function abrirComprobanteGasto(
  gastoId: number,
  archivo: Pick<ArchivoMeta, 'nombreOriginal' | 'mimeType'>,
): Promise<void> {
  const blob = await obtenerBlobComprobanteGasto(gastoId, archivo.mimeType);
  const url = URL.createObjectURL(blob);
  // Sin 'noopener': con esa opción window.open devuelve siempre null y además se descargaría.
  const nueva = window.open(url, '_blank');
  if (nueva) {
    nueva.opener = null;
  } else {
    const a = document.createElement('a');
    a.href = url;
    a.download = archivo.nombreOriginal;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
