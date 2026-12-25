import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { ArchivoAdjuntoPreparado } from '../utils/prepararArchivoAdjunto';

export type EstadoComprobante = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';

export interface ArchivoMeta {
  id: number;
  nombreOriginal: string;
  mimeType: string;
  tamanoBytes: number;
}

export interface PedidoEventoComprobanteResumen {
  id: number;
  compradorNombre: string;
  total: number;
  estado: string;
  evento: {
    id: number;
    titulo: string;
    unidadId: number | null;
    cuentaId?: number | null;
    cuenta?: { id: number; nombre: string } | null;
  };
}

export interface ComprobanteMioItem {
  id: number;
  usuarioId: number;
  pedidoEventoId?: number | null;
  pedidoEvento?: PedidoEventoComprobanteResumen | null;
  montoInformado: number;
  fechaTransferencia: string;
  referencia: string | null;
  observaciones: string | null;
  cargosSugeridosIds: number[];
  estado: EstadoComprobante;
  motivoRechazo: string | null;
  revisadoAt: string | null;
  pagoId: number | null;
  createdAt: string;
  archivo: ArchivoMeta;
  usuario: { id: number; nombre: string; apellido: string };
  revisadoPor: { id: number; nombre: string; apellido: string } | null;
  pago: { id: number; fechaPago: string; montoTotal: number } | null;
}

export interface CargoDisponibleComprobante {
  id: number;
  usuarioId: number;
  miembroNombre: string;
  conceptoNombre: string;
  fechaVencimiento: string | null;
  montoFinal: number;
  montoPagado: number;
  saldoPendiente: number;
  sugerido: boolean;
}

export interface ComprobanteGestionItem {
  id: number;
  usuarioId: number;
  pedidoEventoId?: number | null;
  pedidoEvento?: PedidoEventoComprobanteResumen | null;
  titular: {
    id: number;
    nombre: string;
    apellido: string;
    dni: string;
    unidadNombre: string | null;
    saldoAFavor: number;
  };
  enviadoPor: { id: number; nombre: string; apellido: string };
  revisadoPor: { id: number; nombre: string; apellido: string } | null;
  montoInformado: number;
  fechaTransferencia: string;
  referencia: string | null;
  observaciones: string | null;
  cargosSugeridosIds: number[];
  cargosDisponibles: CargoDisponibleComprobante[];
  archivo: ArchivoMeta;
  estado: EstadoComprobante;
  motivoRechazo: string | null;
  revisadoAt: string | null;
  pagoId: number | null;
  pago: { id: number; fechaPago: string; montoTotal: number } | null;
  createdAt: string;
}

export interface RespuestaComprobantesGestion {
  pendientesCount: number;
  items: ComprobanteGestionItem[];
}

export async function listarMisComprobantes(): Promise<ComprobanteMioItem[]> {
  const res = await api.get<ComprobanteMioItem[]>('/tesoreria/comprobantes/mios');
  return Array.isArray(res.data) ? res.data : [];
}

export interface CargoParaPagar {
  id: number;
  usuarioId: number;
  esPropio: boolean;
  miembroNombre: string;
  conceptoNombre: string;
  fechaVencimiento: string | null;
  vencido: boolean;
  saldoPendiente: number;
  /** Ya figura en un comprobante que Tesorería todavía no revisó. */
  enRevision: boolean;
}

export interface CuentaParaTransferir {
  id: number;
  nombre: string;
  alias: string | null;
  cbu: string | null;
  titular: string | null;
  /** Null = cuenta general del grupo. */
  unidadNombre: string | null;
}

export interface PedidoEventoParaPagar {
  id: number;
  eventoId: number;
  eventoTitulo: string;
  unidadNombre: string | null;
  compradorNombre: string;
  total: number;
  enRevision: boolean;
  cuentaPago: {
    id: number;
    nombre: string;
    alias: string | null;
    cbu: string | null;
    titular: string | null;
  } | null;
}

/** A dónde transferir, cuotas impagas y pedidos de evento pendientes. */
export async function obtenerDatosParaPagar() {
  const { data } = await api.get<{
    cuentas: CuentaParaTransferir[];
    cargos: CargoParaPagar[];
    pedidosEventoPendientes?: PedidoEventoParaPagar[];
  }>('/tesoreria/comprobantes/para-pagar');
  return data;
}

export async function informarComprobante(payload: {
  usuarioId?: number;
  pedidoEventoId?: number;
  montoInformado: number;
  fechaTransferencia: string;
  referencia?: string | null;
  observaciones?: string | null;
  cargosIds: number[];
  archivo: Pick<ArchivoAdjuntoPreparado, 'nombreOriginal' | 'mimeType' | 'contenidoBase64'>;
}) {
  const res = await api.post('/tesoreria/comprobantes', payload);
  return res.data;
}

export async function listarComprobantesGestion(params: {
  estado?: EstadoComprobante | 'TODOS';
  origen?: 'TODOS' | 'CUOTAS' | 'EVENTOS';
  unidadId?: number;
}): Promise<RespuestaComprobantesGestion> {
  const res = await api.get<RespuestaComprobantesGestion>('/tesoreria/comprobantes', { params });
  return res.data;
}

export async function aprobarComprobante(
  id: number,
  payload: {
    cuentaId?: number;
    montoAprobado?: number;
    fechaPago?: string;
    referenciaComprobante?: string;
    observaciones?: string;
    imputaciones?: Array<{ cargoId: number; monto: number }>;
  },
) {
  const res = await api.post(`/tesoreria/comprobantes/${id}/aprobar`, payload);
  return res.data;
}

export async function cancelarComprobanteMio(id: number) {
  const res = await api.delete(`/tesoreria/comprobantes/${id}`);
  return res.data;
}

export async function rechazarComprobante(id: number, motivoRechazo: string) {
  const res = await api.post(`/tesoreria/comprobantes/${id}/rechazar`, { motivoRechazo });
  return res.data;
}

export function esComprobantePdf(
  archivo: Pick<ArchivoMeta, 'mimeType' | 'nombreOriginal'>,
): boolean {
  const mime = (archivo.mimeType || '').trim().toLowerCase();
  if (mime === 'application/pdf') return true;
  return (archivo.nombreOriginal || '').trim().toLowerCase().endsWith('.pdf');
}

export function asegurarMimeBlob(blob: Blob, mimeEsperado: string): Blob {
  const tipoActual = (blob.type || '').trim().toLowerCase();
  const tipoObjetivo = (mimeEsperado || '').trim().toLowerCase();
  if (!tipoObjetivo || (tipoActual && tipoActual !== 'application/octet-stream')) {
    return blob;
  }
  return new Blob([blob], { type: tipoObjetivo });
}

export async function obtenerBlobArchivoComprobante(id: number): Promise<Blob> {
  const res = await api.get<Blob>(`/tesoreria/comprobantes/${id}/archivo`, {
    responseType: 'blob',
  });
  return res.data;
}

export function invalidarComprobantesQueries(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['comprobantes-mios'] });
  void queryClient.invalidateQueries({ queryKey: ['datos-para-pagar'] });
  void queryClient.invalidateQueries({ queryKey: ['comprobantes-gestion'] });
}
