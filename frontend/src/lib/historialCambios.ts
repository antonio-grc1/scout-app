import { formatearFecha, formatearFechaHora, formatearMoneda, METODO_PAGO_LABELS } from './formatters';

export interface DetalleAuditoria {
  params?: Record<string, unknown>;
  datos?: Record<string, unknown> | null;
  /** Valores que tenían los campos editados antes del cambio (solo en ediciones nuevas). */
  antes?: Record<string, unknown> | null;
  resultado?: Record<string, unknown> | null;
}

/** Una línea legible del detalle: "Campo: antes → después" o "Campo: valor". */
export interface LineaCambio {
  campo: string;
  antes?: string;
  valor: string;
}

// mimeType de la foto de perfil: detalle técnico que no le dice nada a quien lee el historial.
const CAMPOS_OCULTOS = new Set(['id', 'claveIdempotencia', 'repetido', 'mimeType']);

const NOMBRE_CAMPO: Record<string, string> = {
  confirmaAutorizacion: 'Autorización de la familia',
  montoTotal: 'Monto total',
  montoOriginal: 'Monto original',
  montoDescuento: 'Descuento',
  montoFinal: 'Monto final',
  montoSaldoAFavor: 'Saldo a favor usado',
  usarSaldoAFavor: 'Usar saldo a favor',
  metodoPago: 'Medio de pago',
  referenciaComprobante: 'Referencia del comprobante',
  comprobanteNro: 'N.º de comprobante',
  nombreConcepto: 'Concepto',
  conceptoTexto: 'Concepto',
  fechaVencimiento: 'Vencimiento',
  fechaPago: 'Fecha de pago',
  cuentaId: 'Cuenta (n.º)',
  usuarioId: 'Miembro (n.º)',
  rubroId: 'Rubro (n.º)',
  conceptoId: 'Concepto (n.º)',
  unidadId: 'Unidad (n.º)',
  cbu: 'CBU / CVU',
  mostrarEnMisCuotas: 'Mostrar en Mis cuotas',
  activo: 'Activo',
  activa: 'Activa',
  mensaje: 'Resultado',
};

/** "fechaInicioActividad" → "Fecha inicio actividad". */
function nombreCampo(clave: string): string {
  if (NOMBRE_CAMPO[clave]) return NOMBRE_CAMPO[clave];
  const palabras = clave
    .replace(/Id$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return palabras.charAt(0).toUpperCase() + palabras.slice(1) + (clave.endsWith('Id') ? ' (n.º)' : '');
}

const ES_FECHA = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/;
const ES_CONSTANTE = /^[A-Z][A-Z0-9_]+$/;

/** Valor de un campo en lenguaje de la app (moneda, fecha, Sí/No, etc.). */
export function formatearValorCampo(clave: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (Array.isArray(valor)) {
    if (valor.length === 0) return 'Ninguno';
    if (valor.every((v) => v === null || typeof v !== 'object')) return valor.map((v) => formatearValorCampo(clave, v)).join(', ');
    return `${valor.length} ${valor.length === 1 ? 'elemento' : 'elementos'}`;
  }
  if (typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>)
      .map(([k, v]) => `${nombreCampo(k)}: ${formatearValorCampo(k, v)}`)
      .join(' · ');
  }
  const texto = String(valor);
  if (/^monto/i.test(clave) && texto.trim() !== '' && !Number.isNaN(Number(texto))) return formatearMoneda(Number(texto));
  if (ES_FECHA.test(texto)) {
    return /T(?!00:00:00)/.test(texto) ? formatearFechaHora(texto) : formatearFecha(texto);
  }
  if (clave === 'metodoPago' && METODO_PAGO_LABELS[texto]) return METODO_PAGO_LABELS[texto];
  if (ES_CONSTANTE.test(texto)) {
    const t = texto.replace(/_/g, ' ').toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  if (typeof valor === 'number') return valor.toLocaleString('es-AR');
  return texto;
}

/**
 * Convierte el detalle técnico de un registro del historial en líneas legibles. En ediciones con
 * valores anteriores muestra solo los campos que realmente cambiaron ("antes → después").
 */
export function describirCambios(detalle: DetalleAuditoria | null | undefined): LineaCambio[] {
  const datos = detalle?.datos && typeof detalle.datos === 'object' ? detalle.datos : {};
  const antes = detalle?.antes ?? null;
  const lineas: LineaCambio[] = [];

  for (const [clave, valor] of Object.entries(datos)) {
    if (CAMPOS_OCULTOS.has(clave)) continue;
    const despues = formatearValorCampo(clave, valor);
    if (antes && clave in antes) {
      const previo = formatearValorCampo(clave, antes[clave]);
      if (previo !== despues) lineas.push({ campo: nombreCampo(clave), antes: previo, valor: despues });
    } else {
      lineas.push({ campo: nombreCampo(clave), valor: despues });
    }
  }

  // Sin datos enviados (p. ej. eliminar o anular): mostrar lo que devolvió la operación.
  if (Object.keys(datos).length === 0) {
    for (const [clave, valor] of Object.entries(detalle?.resultado ?? {})) {
      if (CAMPOS_OCULTOS.has(clave)) continue;
      lineas.push({ campo: nombreCampo(clave), valor: formatearValorCampo(clave, valor) });
    }
  }
  return lineas;
}
