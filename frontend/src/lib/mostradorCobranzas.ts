import { normalizarTextoBusqueda, obtenerRolPrincipal } from './formatters';

export interface MiembroMostrador {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  grupoFamiliarId: number | null;
  grupoFamiliarNombre: string | null;
  unidadId: number | null;
  unidadNombre: string;
  asignaciones: Array<{
    unidadId?: number;
    esPrincipal?: boolean;
    unidad?: { id: number; nombre: string } | null;
    rol?: { id: number; nombre: string } | null;
  }>;
  saldoAFavor: number;
  deudaVencida: number;
  cuotasProximas: number;
  cantidadCargosVencidos: number;
  cantidadCargosProximos: number;
  conceptosVencidos?: string[];
  conceptosProximos?: string[];
  comprobantesPendientes: number;
}

export interface PagoDelDiaMostrador {
  id: number;
  fechaPago: string;
  montoTotal: number;
  metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'OTRO' | string;
  esAplicacionSaldoAFavor: boolean;
  referenciaComprobante: string | null;
  usuario: { id: number; nombre: string; apellido: string; dni: string } | null;
  registradoPor: { id: number; nombre: string; apellido: string } | null;
  conceptos: string[];
  integrantes: string[];
}

export interface ResumenDiaMostrador {
  totalCobrado: number;
  totalEfectivo: number;
  totalTransferencia: number;
  totalOtro: number;
  totalSaldoAFavorAplicado: number;
  cantidadPagos: number;
  pagos: PagoDelDiaMostrador[];
}

export interface RespuestaMostrador {
  fecha: string;
  miembros: MiembroMostrador[];
  resumenDia: ResumenDiaMostrador;
}

export type FiltroMostrador = 'TODOS' | 'CON_DEUDA' | 'SOLO_FAMILIAS' | 'CON_COMPROBANTE';

export interface HermanoMostrador {
  miembro: any;
  resumen: MiembroMostrador | null;
}

export type ItemMostrador =
  | {
      tipo: 'FAMILIA';
      clave: string;
      etiqueta: string;
      familia: any;
      hermanos: HermanoMostrador[];
      deudaVencida: number;
      cuotasProximas: number;
      saldoAFavor: number;
      conceptosVencidos: string[];
      conceptosProximos: string[];
      comprobantesPendientes: number;
      tieneHermanosFueraAlcance: boolean;
    }
  | {
      tipo: 'INDIVIDUAL';
      clave: string;
      etiqueta: string;
      miembro: MiembroMostrador;
      deudaVencida: number;
      cuotasProximas: number;
      saldoAFavor: number;
      conceptosVencidos: string[];
      conceptosProximos: string[];
      comprobantesPendientes: number;
    };

export interface ConteosMostrador {
  todos: number;
  conDeuda: number;
  soloFamilias: number;
  conComprobante: number;
}

export interface ResultadoMostrador {
  items: ItemMostrador[];
  conteos: ConteosMostrador;
}

const aCentavosLocal = (valor: number | string | null | undefined): number => {
  const n = Number(valor ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

const deCentavosLocal = (cts: number): number => Math.trunc(cts) / 100;

export function construirItemsMostrador(params: {
  familias: any[];
  miembrosMostrador: MiembroMostrador[];
  busqueda: string;
  filtro: FiltroMostrador;
  activeUnitId: 'ALL' | number;
}): ResultadoMostrador {
  const { familias, miembrosMostrador, busqueda, filtro, activeUnitId } = params;

  const miembrosPorId = new Map<number, MiembroMostrador>();
  for (const m of miembrosMostrador) {
    miembrosPorId.set(m.id, m);
  }

  const miembrosEnFamilias = new Set<number>();
  const baseItems: ItemMostrador[] = [];

  for (const fam of familias) {
    const integrantesRaw: any[] = Array.isArray(fam.miembros) ? fam.miembros : [];
    const integrantesActivos = integrantesRaw.filter((m) => m && m.activo !== false);
    const integrantes = integrantesActivos.length > 0 ? integrantesActivos : integrantesRaw;

    if (activeUnitId !== 'ALL') {
      const tieneEnUnidad = integrantes.some((m) =>
        (m.asignaciones || []).some(
          (a: any) =>
            a.activo !== false &&
            (a.unidadId === activeUnitId || a.unidad?.id === activeUnitId),
        ),
      );
      if (!tieneEnUnidad) continue;
    }

    let deudaVencidaCts = 0;
    let cuotasProximasCts = 0;
    let saldoAFavorCts = 0;
    let comprobantesPendientes = 0;
    let tieneHermanosFueraAlcance = false;
    const conceptosVencidosSet = new Set<string>();
    const conceptosProximosSet = new Set<string>();

    const hermanos: HermanoMostrador[] = integrantes.map((m) => {
      miembrosEnFamilias.add(m.id);
      const resumen = miembrosPorId.get(m.id) ?? null;
      if (resumen) {
        deudaVencidaCts += aCentavosLocal(resumen.deudaVencida);
        cuotasProximasCts += aCentavosLocal(resumen.cuotasProximas);
        saldoAFavorCts += aCentavosLocal(resumen.saldoAFavor);
        comprobantesPendientes += resumen.comprobantesPendientes;
        for (const c of resumen.conceptosVencidos ?? []) conceptosVencidosSet.add(c);
        for (const c of resumen.conceptosProximos ?? []) conceptosProximosSet.add(c);
      } else if (m.activo !== false) {
        tieneHermanosFueraAlcance = true;
      }
      return { miembro: m, resumen };
    });

    const nombreFamilia = String(fam.nombreFamilia || '').trim() || 'Familia';
    baseItems.push({
      tipo: 'FAMILIA',
      clave: `fam-${fam.id}`,
      etiqueta: nombreFamilia,
      familia: fam,
      hermanos,
      deudaVencida: deCentavosLocal(deudaVencidaCts),
      cuotasProximas: deCentavosLocal(cuotasProximasCts),
      saldoAFavor: deCentavosLocal(saldoAFavorCts),
      conceptosVencidos: Array.from(conceptosVencidosSet),
      conceptosProximos: Array.from(conceptosProximosSet),
      comprobantesPendientes,
      tieneHermanosFueraAlcance,
    });
  }

  for (const m of miembrosMostrador) {
    if (miembrosEnFamilias.has(m.id)) continue;
    if (activeUnitId !== 'ALL') {
      const enUnidad =
        m.unidadId === activeUnitId ||
        (m.asignaciones || []).some(
          (a) => a.unidadId === activeUnitId || a.unidad?.id === activeUnitId,
        );
      if (!enUnidad) continue;
    }
    baseItems.push({
      tipo: 'INDIVIDUAL',
      clave: `ind-${m.id}`,
      etiqueta: `${m.apellido}, ${m.nombre}`,
      miembro: m,
      deudaVencida: deCentavosLocal(aCentavosLocal(m.deudaVencida)),
      cuotasProximas: deCentavosLocal(aCentavosLocal(m.cuotasProximas)),
      saldoAFavor: deCentavosLocal(aCentavosLocal(m.saldoAFavor)),
      conceptosVencidos: Array.isArray(m.conceptosVencidos) ? m.conceptosVencidos : [],
      conceptosProximos: Array.isArray(m.conceptosProximos) ? m.conceptosProximos : [],
      comprobantesPendientes: m.comprobantesPendientes,
    });
  }

  const q = normalizarTextoBusqueda(busqueda);
  const itemsPorTexto = !q
    ? baseItems
    : baseItems.filter((item) => {
        if (item.tipo === 'FAMILIA') {
          const textos = [
            item.etiqueta,
            ...item.conceptosVencidos,
            ...item.conceptosProximos,
            ...item.hermanos.map(({ miembro, resumen }) => {
              const rama =
                resumen?.unidadNombre ??
                obtenerRolPrincipal(miembro)?.unidad?.nombre ??
                '';
              return `${miembro.apellido || ''} ${miembro.nombre || ''} ${miembro.nombre || ''} ${miembro.apellido || ''} ${miembro.dni || ''} ${rama}`;
            }),
          ].join(' ');
          return normalizarTextoBusqueda(textos).includes(q);
        }
        const m = item.miembro;
        const rama = m.unidadNombre || '';
        const texto = [
          `${m.apellido} ${m.nombre} ${m.nombre} ${m.apellido} ${m.dni} ${m.grupoFamiliarNombre || ''} ${rama}`,
          ...item.conceptosVencidos,
          ...item.conceptosProximos,
        ].join(' ');
        return normalizarTextoBusqueda(texto).includes(q);
      });

  const conteos: ConteosMostrador = {
    todos: itemsPorTexto.length,
    conDeuda: itemsPorTexto.filter((i) => i.deudaVencida > 0).length,
    soloFamilias: itemsPorTexto.filter((i) => i.tipo === 'FAMILIA').length,
    conComprobante: itemsPorTexto.filter((i) => i.comprobantesPendientes > 0).length,
  };

  const filtrados = itemsPorTexto.filter((item) => {
    if (filtro === 'CON_DEUDA') return item.deudaVencida > 0;
    if (filtro === 'SOLO_FAMILIAS') return item.tipo === 'FAMILIA';
    if (filtro === 'CON_COMPROBANTE') return item.comprobantesPendientes > 0;
    return true;
  });

  const compararEtiqueta = (a: ItemMostrador, b: ItemMostrador) =>
    a.etiqueta.localeCompare(b.etiqueta, 'es', { sensitivity: 'base' });

  filtrados.sort((a, b) => {
    if (filtro === 'CON_DEUDA') {
      const diff = aCentavosLocal(b.deudaVencida) - aCentavosLocal(a.deudaVencida);
      return diff !== 0 ? diff : compararEtiqueta(a, b);
    }
    if (filtro === 'CON_COMPROBANTE') {
      const diff = b.comprobantesPendientes - a.comprobantesPendientes;
      return diff !== 0 ? diff : compararEtiqueta(a, b);
    }
    return compararEtiqueta(a, b);
  });

  return { items: filtrados, conteos };
}
