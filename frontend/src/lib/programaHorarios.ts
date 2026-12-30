export interface BloqueHorarioInput {
  id: number;
  duracionMinutos: number;
}

export interface BloqueHorarioCalculado {
  id: number;
  horaInicio: string;
  horaFin: string;
  duracionMinutos: number;
}

export interface CronogramaCalculado {
  porBloque: Map<number, BloqueHorarioCalculado>;
  totalMinutos: number;
  horaCierre: string;
}

export function horaAMinutos(hhmm: string): number {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 14 * 60 + 30;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutosAHora(totalMinutos: number): string {
  const norm = ((totalMinutos % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function calcularCronogramaBloques(
  horaInicio: string,
  bloques: readonly BloqueHorarioInput[],
): CronogramaCalculado {
  const porBloque = new Map<number, BloqueHorarioCalculado>();
  let cursor = horaAMinutos(horaInicio);
  let totalMinutos = 0;

  for (const b of bloques) {
    const dur = Math.max(1, Math.round(b.duracionMinutos || 0));
    const inicio = minutosAHora(cursor);
    cursor += dur;
    totalMinutos += dur;
    const fin = minutosAHora(cursor);
    porBloque.set(b.id, {
      id: b.id,
      horaInicio: inicio,
      horaFin: fin,
      duracionMinutos: dur,
    });
  }

  return {
    porBloque,
    totalMinutos,
    horaCierre: minutosAHora(cursor),
  };
}

export function listarSabadosEnRango(fechaInicioIso: string, fechaFinIso: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaInicioIso) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaFinIso)) {
    return [];
  }
  if (fechaInicioIso > fechaFinIso) return [];
  const DIA_MS = 86_400_000;
  const inicio = Date.parse(`${fechaInicioIso}T00:00:00Z`);
  const fin = Date.parse(`${fechaFinIso}T00:00:00Z`);
  const dow = new Date(inicio).getUTCDay();
  let cursor = inicio + ((6 - dow + 7) % 7) * DIA_MS;
  const res: string[] = [];
  while (cursor <= fin) {
    res.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += 7 * DIA_MS;
  }
  return res;
}

export function formatearDuracion(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export interface ReunionWhatsappInput {
  unidadNombre: string;
  titulo: string | null;
  fechaLabel: string;
  horaInicio: string;
  horaFin: string;
  lugar?: string | null;
  objetivoReunion?: string | null;
  materialesTraerFamilias?: string | null;
  bloques: Array<{
    id: number;
    titulo: string;
    duracionMinutos: number;
    etiquetaTipo: string;
    encargados: string[];
    materiales?: string[];
  }>;
}

export function generarTextoWhatsappReunion(r: ReunionWhatsappInput): string {
  const tituloLimpio = r.titulo?.trim();
  const lineas: string[] = [
    tituloLimpio ? `*${r.unidadNombre} · ${tituloLimpio}*` : `*${r.unidadNombre}*`,
    `Fecha: ${r.fechaLabel} (${r.horaInicio} a ${r.horaFin} hs)`,
  ];
  if (r.lugar?.trim()) lineas.push(`Lugar: ${r.lugar.trim()}`);
  if (r.objetivoReunion?.trim()) lineas.push(`Objetivo: ${r.objetivoReunion.trim()}`);

  if (r.bloques.length > 0) {
    const cron = calcularCronogramaBloques(r.horaInicio, r.bloques);
    lineas.push('', '*Cronograma:*');
    for (const b of r.bloques) {
      const h = cron.porBloque.get(b.id);
      const horario = h ? `${h.horaInicio}-${h.horaFin}` : `${b.duracionMinutos}m`;
      const enc = b.encargados.length > 0 ? ` (${b.encargados.join(', ')})` : '';
      lineas.push(`• ${horario} · [${b.etiquetaTipo}] ${b.titulo}${enc}`);
    }
  }

  const mats = r.bloques
    .flatMap((b) => b.materiales ?? [])
    .map((m) => m.trim())
    .filter(Boolean);
  if (mats.length > 0) {
    lineas.push('', `*Materiales equipo:* ${[...new Set(mats)].join(', ')}`);
  }
  if (r.materialesTraerFamilias?.trim()) {
    lineas.push('', `*Traen los chicos:* ${r.materialesTraerFamilias.trim()}`);
  }

  return lineas.join('\n');
}

export interface ReunionResumenInput {
  id: number;
  fecha: string;
  titulo: string | null;
  materialesTraerFamilias: string | null;
  bloques: Array<{
    id: number;
    titulo: string;
    duracionMinutos: number;
    responsables: Array<{ id: number; nombre: string; apellido: string }>;
    encargadosTexto: string | null;
    materialesTexto: string | null;
    elementoInventario: {
      id: number;
      nombre: string;
      estado: string;
      unidadId: number | null;
    } | null;
  }>;
}

export interface CargaEducadorItem {
  usuarioId: number;
  nombre: string;
  actividades: number;
  minutosTotales: number;
  reunionesCount: number;
}

export function resumirCargaEducadores(reuniones: readonly ReunionResumenInput[]): {
  porEducador: CargaEducadorItem[];
  sinAsignarCount: number;
  totalBloques: number;
} {
  const mapa = new Map<number, CargaEducadorItem & { reunionesSet: Set<number> }>();
  let sinAsignarCount = 0;
  let totalBloques = 0;

  for (const r of reuniones) {
    for (const b of r.bloques) {
      totalBloques++;
      if (!b.responsables.length) {
        if (!b.encargadosTexto?.trim()) sinAsignarCount++;
        continue;
      }
      for (const resp of b.responsables) {
        const nombre = `${resp.nombre} ${resp.apellido}`.trim();
        let entry = mapa.get(resp.id);
        if (!entry) {
          entry = {
            usuarioId: resp.id,
            nombre,
            actividades: 0,
            minutosTotales: 0,
            reunionesCount: 0,
            reunionesSet: new Set<number>(),
          };
          mapa.set(resp.id, entry);
        }
        entry.actividades++;
        entry.minutosTotales += Math.max(0, b.duracionMinutos || 0);
        entry.reunionesSet.add(r.id);
      }
    }
  }

  const porEducador: CargaEducadorItem[] = [...mapa.values()]
    .map(({ reunionesSet, ...rest }) => ({
      ...rest,
      reunionesCount: reunionesSet.size,
    }))
    .sort((a, b) => b.minutosTotales - a.minutosTotales || b.actividades - a.actividades);

  return { porEducador, sinAsignarCount, totalBloques };
}

export interface MaterialesReunionResumen {
  reunionId: number;
  fecha: string;
  titulo: string | null;
  materialesTraerFamilias: string | null;
  items: Array<{
    bloqueId: number;
    bloqueTitulo: string;
    elementoInventario: {
      id: number;
      nombre: string;
      estado: string;
      unidadId: number | null;
    } | null;
    materialesTexto: string | null;
  }>;
  tieneAlertaStock: boolean;
}

export function resumirMaterialesCiclo(
  reuniones: readonly ReunionResumenInput[],
): MaterialesReunionResumen[] {
  const out: MaterialesReunionResumen[] = [];
  for (const r of reuniones) {
    const items = r.bloques
      .filter((b) => b.elementoInventario != null || Boolean(b.materialesTexto?.trim()))
      .map((b) => ({
        bloqueId: b.id,
        bloqueTitulo: b.titulo,
        elementoInventario: b.elementoInventario,
        materialesTexto: b.materialesTexto,
      }));
    if (items.length === 0 && !r.materialesTraerFamilias?.trim()) continue;
    const tieneAlertaStock = items.some(
      (it) => it.elementoInventario && it.elementoInventario.estado !== 'DISPONIBLE',
    );
    out.push({
      reunionId: r.id,
      fecha: r.fecha,
      titulo: r.titulo,
      materialesTraerFamilias: r.materialesTraerFamilias,
      items,
      tieneAlertaStock,
    });
  }
  return out;
}
