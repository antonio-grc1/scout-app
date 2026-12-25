// Centralización de etiquetas humanas, estados semánticos y formateadores sin jerga técnica

export const ESTADO_FICHA_CONFIG: Record<
  string,
  { label: string; shortLabel: string; badgeClass: string; dotClass: string }
> = {
  VALIDADO_FISICAMENTE: {
    label: 'Ficha al día',
    shortLabel: 'Al día',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    dotClass: 'bg-emerald-500',
  },
  PENDIENTE_FIRMA_FISICA: {
    label: 'Falta entregar papel firmado',
    shortLabel: 'Falta papel',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    dotClass: 'bg-amber-500',
  },
  DESACTUALIZADO_REQUIERE_REIMPRESION: {
    label: 'Datos editados (Reimprimir)',
    shortLabel: 'Reimprimir',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    dotClass: 'bg-rose-500',
  },
  BORRADOR: {
    label: 'Incompleta (Borrador)',
    shortLabel: 'Borrador',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dotClass: 'bg-slate-400',
  },
  SIN_FICHA: {
    label: 'Sin ficha cargada',
    shortLabel: 'Sin ficha',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
    dotClass: 'bg-rose-500',
  },
  SIN_ENTREGAR: {
    label: 'Sin ficha cargada',
    shortLabel: 'Sin ficha',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
    dotClass: 'bg-rose-500',
  },
};

export const ESTADO_CARGO_CONFIG: Record<
  string,
  { label: string; badgeClass: string }
> = {
  PAGADO: {
    label: 'Pagado',
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
  },
  PARCIAL: {
    label: 'Pago parcial',
    badgeClass:
      'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
  },
  PENDIENTE: {
    label: 'Pendiente',
    badgeClass:
      'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
  },
  ANULADO: {
    label: 'Anulado',
    badgeClass:
      'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 line-through',
  },
};

export const METODO_PAGO_LABELS: Record<string, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  OTRO: 'Otro medio',
};

export const TIPO_UNIDAD_LABELS: Record<string, string> = {
  SECCION_RAMA: 'Rama de Protagonistas',
  JEFATURA: 'Jefatura de Grupo',
  SIN_RAMA_APOYO: 'Equipo de Apoyo',
};

export const NOMBRES_MESES_CORTOS = [
  '',
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

export const NOMBRES_MESES_LARGOS = [
  '',
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export function formatearMoneda(valor: number | string | null | undefined): string {
  const num = Number(valor ?? 0);
  if (isNaN(num)) return '$0';
  return num.toLocaleString('es-AR', {
    style: 'currency',
    currency: 'ARS',
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Interpreta un monto escrito a mano en formato argentino o "de computadora".
 *  - "1.500" → 1500 (punto como separador de miles, grupos de 3)
 *  - "1.500,50" / "1500,5" → 1500.5 (coma decimal)
 *  - "1500.5" / "12.34" → decimal con punto (no son grupos de miles)
 * Devuelve null si no es un número válido.
 */
export function parsearMontoAR(texto: string | null | undefined): number | null {
  const t = String(texto ?? '').replace(/[\s$]/g, '');
  if (!t) return null;
  let normalizado: string;
  if (t.includes(',')) {
    normalizado = t.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    normalizado = t.replace(/\./g, '');
  } else {
    normalizado = t;
  }
  if (!/^-?\d+(\.\d+)?$/.test(normalizado)) return null;
  const n = Number(normalizado);
  return Number.isFinite(n) ? n : null;
}

export function obtenerHoyLocalISO(fecha: Date = new Date()): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function obtenerCicloAnioActual(fecha: Date = new Date()): number {
  return fecha.getFullYear();
}

/**
 * Cuando no hay plantillas creadas para el ciclo actual y se cae al catálogo general,
 * devuelve únicamente las del ciclo más reciente para no mezclar documentos de años distintos.
 * Ignora las de ciclos posteriores a `cicloTope`: pueden estar ya preparadas para el año que viene.
 */
export function plantillasDelCicloMasReciente<T extends { cicloAnio?: number | null }>(
  plantillas: T[],
  cicloTope: number = obtenerCicloAnioActual(),
): T[] {
  if (!Array.isArray(plantillas) || plantillas.length === 0) return [];
  const ciclos = plantillas
    .map((p) => Number(p?.cicloAnio))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (ciclos.length === 0) return plantillas;
  const ciclosValidos = ciclos.filter((n) => n <= cicloTope);
  if (ciclosValidos.length === 0) return [];
  const maxCiclo = Math.max(...ciclosValidos);
  return plantillas.filter((p) => Number(p?.cicloAnio) === maxCiclo);
}

export function esFechaCalendarioValida(anio: number, mes: number, dia: number): boolean {
  if (!Number.isInteger(anio) || !Number.isInteger(mes) || !Number.isInteger(dia)) return false;
  if (anio < 1900 || anio > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
  const d = new Date(Date.UTC(anio, mes - 1, dia));
  return d.getUTCFullYear() === anio && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

export function sumarDiasLocalISO(dias: number, base: Date = new Date()): string {
  const copia = new Date(base.getFullYear(), base.getMonth(), base.getDate() + dias);
  return obtenerHoyLocalISO(copia);
}

export function formatearFechaLargaUTC(fechaIso?: string | null): string {
  if (!fechaIso) return '';
  try {
    const soloFecha = String(fechaIso).match(/^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.000)?Z?)?$/);
    const d = soloFecha
      ? new Date(Date.UTC(Number(soloFecha[1]), Number(soloFecha[2]) - 1, Number(soloFecha[3])))
      : new Date(fechaIso);
    if (isNaN(d.getTime())) return String(fechaIso);
    return d.toLocaleDateString('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: soloFecha ? 'UTC' : undefined,
    });
  } catch {
    return String(fechaIso);
  }
}

export function esErrorOffline(err?: unknown, texto?: string): boolean {
  const e = err as Record<string, any> | undefined;
  if (e?.__isOfflineFastFail === true) return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (e && typeof e === 'object' && e.isAxiosError && !e.response) return true;
  if (e?.code === 'ECONNABORTED' || e?.code === 'ERR_NETWORK') return true;

  const msg = String(texto ?? e?.message ?? '').toLowerCase();
  return (
    msg.includes('sin conexión') ||
    msg.includes('sin conexion') ||
    msg.includes('offline') ||
    msg.includes('network error')
  );
}

export function ahoraLocalDatetime(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function fechaAFormatoDatetimeLocal(fechaIso?: string | null): string {
  if (!fechaIso) return ahoraLocalDatetime();
  try {
    if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z?)?$/.test(fechaIso)) {
      const parteFecha = fechaIso.split('T')[0];
      return `${parteFecha}T12:00`;
    }
    const d = new Date(fechaIso);
    if (isNaN(d.getTime())) return ahoraLocalDatetime();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const h = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${h}:${min}`;
  } catch {
    return ahoraLocalDatetime();
  }
}

export function formatearFecha(fechaIso?: string | null): string {
  if (!fechaIso) return '-';
  try {
    if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z?)?$/.test(fechaIso)) {
      const partes = fechaIso.split('T')[0].split('-');
      if (partes.length === 3) {
        const [y, m, d] = partes;
        return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
      }
    }
    const d = new Date(fechaIso);
    if (isNaN(d.getTime())) return fechaIso;
    return d.toLocaleDateString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return fechaIso;
  }
}

export function formatearFechaHora(fechaIso?: string | null): string {
  if (!fechaIso) return '-';
  try {
    if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z?)?$/.test(fechaIso)) {
      return formatearFecha(fechaIso);
    }
    const d = new Date(fechaIso);
    if (isNaN(d.getTime())) return fechaIso;
    return d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return fechaIso;
  }
}

export function calcularEdad(fechaNacStr?: string | null): number | null {
  if (!fechaNacStr) return null;
  let nacAnio: number;
  let nacMes: number;
  let nacDia: number;

  if (typeof fechaNacStr === 'string' && /^\d{4}-\d{2}-\d{2}/.test(fechaNacStr)) {
    nacAnio = Number(fechaNacStr.slice(0, 4));
    nacMes = Number(fechaNacStr.slice(5, 7));
    nacDia = Number(fechaNacStr.slice(8, 10));
  } else {
    const nac = new Date(fechaNacStr);
    if (isNaN(nac.getTime())) return null;
    nacAnio = nac.getUTCFullYear();
    nacMes = nac.getUTCMonth() + 1;
    nacDia = nac.getUTCDate();
  }

  const hoy = new Date();
  const hoyAnio = hoy.getFullYear();
  const hoyMes = hoy.getMonth() + 1;
  const hoyDia = hoy.getDate();

  let edad = hoyAnio - nacAnio;
  const m = hoyMes - nacMes;
  if (m < 0 || (m === 0 && hoyDia < nacDia)) {
    edad--;
  }
  return edad;
}

/**
 * Calcula el año de Camada según la cohorte escolar con corte al 30 de junio inclusive (30/06).
 * - Nacidos entre el 01/01/Y y el 30/06/Y -> Camada Y.
 * - Nacidos entre el 01/07/Y y el 31/12/Y -> Camada Y + 1.
 */
export function calcularCamada(fechaNacStr?: string | null): number | null {
  if (!fechaNacStr) return null;
  const nac = new Date(fechaNacStr);
  if (isNaN(nac.getTime())) return null;
  const anio = nac.getUTCFullYear();
  const mes = nac.getUTCMonth(); // 0 = Enero .. 5 = Junio
  return mes < 6 ? anio : anio + 1;
}

/**
 * Calcula la edad cumplida al 30 de junio inclusive (30/06) del año de ciclo indicado.
 */
export function calcularEdadAlCorte30Junio(
  fechaNacStr?: string | null,
  anioCiclo: number = new Date().getFullYear(),
): number | null {
  const camada = calcularCamada(fechaNacStr);
  if (camada === null) return null;
  return anioCiclo - camada;
}

/**
 * Normaliza un texto para búsquedas sin distinción de mayúsculas/minúsculas ni tildes/acentos.
 */
export function normalizarTextoBusqueda(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Formatea el nombre del grupo familiar asegurando que diga "Familia X" sin duplicar el prefijo.
 */
export function formatearNombreFamilia(nombre?: string | null): string {
  const n = String(nombre ?? '').trim();
  if (!n) return '';
  if (normalizarTextoBusqueda(n).startsWith('familia ')) return n;
  if (normalizarTextoBusqueda(n).startsWith('fam. ')) {
    return `Familia ${n.slice(5).trim()}`;
  }
  return `Familia ${n}`;
}

/**
 * Traduce errores de API o de red a mensajes claros y accionables para educadores/familias
 */
export function traducirErrorAmigable(err: any, mensajePorDefecto = 'No pudimos guardar los cambios. Intentá de nuevo.'): string {
  if (err?.response?.data?.errores && Array.isArray(err.response.data.errores) && err.response.data.errores.length > 0) {
    return err.response.data.errores.map((e: any) => e.mensaje).join('. ');
  }
  // VALIDATION_ERROR lo emite el filtro de Prisma del backend: es un error del sistema (la consulta
  // no coincide con la base), no un dato mal cargado. Los errores de carga llegan en `errores`.
  if (err?.response?.data?.code === 'VALIDATION_ERROR') {
    return 'No se pudo completar la operación por un error del sistema. Si se repite, avisá a la jefatura del grupo.';
  }
  const statusRaw = err?.response?.status ?? err?.response?.data?.statusCode;
  const status = typeof statusRaw === 'number' ? statusRaw : undefined;
  const serverRaw = err?.response?.data?.message;
  const raw = serverRaw || err?.message || '';
  const texto = Array.isArray(raw) ? raw.join('. ') : String(raw);
  const lower = texto.toLowerCase();

  if (lower.includes('unique') || lower.includes('ya existe') || lower.includes('duplicad')) {
    if (lower.includes('dni')) return 'Ya hay una persona registrada con este número de DNI.';
    return 'Este registro ya existe en el sistema.';
  }
  // Un guardado que se cortó por tiempo pudo haberse hecho igual: no se puede decir que falló.
  const metodo = String(err?.config?.method ?? '').toLowerCase();
  const esGuardado = ['post', 'put', 'patch', 'delete'].includes(metodo) && !String(err?.config?.url ?? '').includes('/auth/');
  if (!err?.response && esGuardado && !err?.__isOfflineFastFail) {
    if (err?.config?.__operacionUnica) {
      return 'No llegó la respuesta del servidor y no sabemos si se guardó. Volvé a confirmar sin cambiar nada: si ya estaba guardado, no se repite.';
    }
    if (lower.includes('timeout')) {
      return 'El servidor tardó en responder y puede que se haya guardado. Fijate antes de volver a intentarlo.';
    }
  }
  if (!status && (lower.includes('network') || lower.includes('failed to fetch') || lower.includes('timeout'))) {
    return 'Sin conexión a internet. Verificá tu señal e intentá nuevamente.';
  }
  if (
    status === 401 ||
    (!status && lower.includes('unauthorized')) ||
    lower.includes('credenciales') ||
    (!serverRaw && /(?:status(?:\s+code)?|http)\s*401\b/i.test(texto))
  ) {
    const urlPeticion = String(err?.config?.url ?? '');
    if (urlPeticion && !urlPeticion.includes('/auth/login') && !lower.includes('credenciales')) {
      return 'Tu sesión venció. Volvé a iniciar sesión.';
    }
    return 'El DNI o la contraseña ingresados no son correctos.';
  }
  if (
    lower.includes('forbidden') ||
    lower.includes('permiso') ||
    lower.includes('perfil global') ||
    lower.includes('usuario global') ||
    lower.includes('rol global') ||
    (status === 403 && !serverRaw) ||
    (!serverRaw && /(?:status(?:\s+code)?|http)\s*403\b/i.test(texto))
  ) {
    return 'No podés realizar esta acción.';
  }
  if (lower.includes('alcance')) {
    if (status === 404 || lower.includes('no encontrado')) {
      return 'No encontramos la información solicitada o no tenés acceso a ella.';
    }
    return 'No podés realizar esta acción.';
  }
  if (
    lower.includes('not found') ||
    (status === 404 && (!serverRaw || lower.startsWith('cannot '))) ||
    (!serverRaw && /(?:status(?:\s+code)?|http)\s*404\b/i.test(texto))
  ) {
    return 'No encontramos la información solicitada.';
  }
  if (
    (status !== undefined && status >= 500) ||
    lower.includes('internal server') ||
    (!serverRaw && /(?:status(?:\s+code)?|http)\s*5\d\d\b/i.test(texto))
  ) {
    return 'Ocurrió un inconveniente temporal. Probá de nuevo en unos segundos.';
  }

  const esErrorTecnicoDelNavegador =
    !err?.response &&
    (/^(TypeError|RangeError|SyntaxError|ReferenceError|InvalidCharacterError)/i.test(String(err?.name ?? '') + ' ' + texto) ||
      /(cannot read|is not (a function|defined|iterable)|undefined|failed to execute|pdf-lib|pdfjs|atob|invalid (array|string) length|unexpected token)/i.test(texto));
  if (esErrorTecnicoDelNavegador) return mensajePorDefecto;

  // Mensajes de validación del servidor (zod) que llegan en inglés
  if (/too small: expected|too big: expected|invalid input|expected (string|number|boolean)/i.test(texto)) {
    const resto = texto
      .split('. ')
      .filter((p) => p && !/too small|too big|invalid input|expected (string|number|boolean)/i.test(p));
    return ['Hay campos obligatorios vacíos o con formato inválido.', ...new Set(resto)].join(' ');
  }

  if (texto && !lower.includes('prisma') && !lower.includes('sql') && !lower.includes('constraint') && !lower.includes('exception')) {
    return texto;
  }

  return mensajePorDefecto;
}

export interface OpcionTelefonoContacto {
  etiqueta: string;
  nombre?: string;
  telefono: string;
}

/**
 * Extrae todos los teléfonos registrados del miembro (propio, madre, padre, tutor y urgencias)
 * junto con el nombre y apellido de la persona y su vínculo para el modal de llamada.
 */
export function extraerTelefonosMiembro(
  miembro: any,
  entrega?: any,
): OpcionTelefonoContacto[] {
  if (!miembro) return [];
  const datos: Record<string, any> = {
    ...(miembro.datosFijosJson || {}),
    ...(entrega?.respuestasSnapshotJson || {}),
  };

  const resultado: OpcionTelefonoContacto[] = [];
  const agregar = (etiqueta: string, telRaw: unknown, nombreRaw?: unknown) => {
    const tel = String(telRaw ?? '').trim();
    if (!tel) return;
    const nombre = String(nombreRaw ?? '').trim() || undefined;
    if (resultado.some((r) => r.etiqueta === etiqueta && r.telefono === tel)) return;
    resultado.push({ etiqueta, nombre, telefono: tel });
  };

  const nombreCompletoMiembro = `${miembro.nombre || ''} ${miembro.apellido || ''}`.trim();

  agregar(
    'Miembro',
    miembro.telefonoContacto || datos.protagonista_telefono,
    nombreCompletoMiembro,
  );
  agregar(
    'Madre',
    datos.madre_telefono,
    String(datos.madre_nombres ?? '').trim() || `${miembro.apellido ? `Madre (${miembro.nombre} ${miembro.apellido})` : 'Madre'}`,
  );
  agregar(
    'Padre',
    datos.padre_telefono,
    String(datos.padre_nombres ?? '').trim() || `${miembro.apellido ? `Padre (${miembro.nombre} ${miembro.apellido})` : 'Padre'}`,
  );
  agregar(
    'Tutor/a',
    datos.tutor_telefono,
    String(datos.tutor_nombres ?? '').trim() || `${miembro.apellido ? `Tutor/a (${miembro.nombre} ${miembro.apellido})` : 'Tutor/a'}`,
  );
  agregar(
    'Emergencia',
    datos.emergencia_telefono || datos.telefono_urgencias || datos.tel_emergencia_1,
    String(datos.emergencia_nombre || datos.emergencia_contacto || '').trim() ||
      `Emergencia (${nombreCompletoMiembro})`,
  );

  return resultado;
}

export type VinculoFamiliar = 'PROTAGONISTA' | 'ADULTO_RESPONSABLE';

export function esAdultoResponsableEnFamilia(m: {
  vinculoFamiliar?: VinculoFamiliar | string | null;
  tipoMiembro?: string | null;
}): boolean {
  if (!m) return false;
  if (m.vinculoFamiliar === 'ADULTO_RESPONSABLE') return true;
  if (m.vinculoFamiliar === 'PROTAGONISTA') return false;
  return m.tipoMiembro === 'EDUCADOR';
}

export function contarProtagonistasActivosFamilia(
  miembros?: ReadonlyArray<{
    activo?: boolean | null;
    vinculoFamiliar?: VinculoFamiliar | string | null;
    tipoMiembro?: string | null;
  }> | null,
): number {
  if (!Array.isArray(miembros)) return 0;
  let total = 0;
  for (const m of miembros) {
    if (m.activo !== false && !esAdultoResponsableEnFamilia(m)) total += 1;
  }
  return total;
}

export interface OpcionGrupoHermanos {
  key: string;
  esGrupoExistente: boolean;
  grupoFamiliarId?: number;
  nombreFamilia: string;
  representante: any;
  integrantes: Array<{
    id: number;
    dni: string;
    nombre: string;
    apellido: string;
    ramaNombre: string;
    tipoMiembro?: string | null;
    vinculoFamiliar?: VinculoFamiliar | null;
  }>;
  madreNombre?: string;
  padreNombre?: string;
  tutorNombre?: string;
  domicilio?: string;
}

/**
 * Agrupa los candidatos devueltos por /miembros/hermanos/buscar según su GrupoFamiliar.
 * Si A y B ya son hermanos en el mismo GrupoFamiliar, se presentan juntos como un único
 * grupo de hermanos seleccionable (transitividad A-B-C), diferenciándose de otras familias
 * con el mismo apellido.
 */
export function agruparCandidatosPorFamilia(
  candidatos: any[],
  excluirUsuarioId?: number,
  excluirGrupoFamiliarId?: number | null,
): OpcionGrupoHermanos[] {
  const gruposMap = new Map<string, OpcionGrupoHermanos>();

  for (const c of candidatos || []) {
    if (excluirUsuarioId && c.id === excluirUsuarioId) continue;

    const gf = c.grupoFamiliar;
    if (excluirGrupoFamiliarId && gf?.id && gf.id === excluirGrupoFamiliarId) continue;
    // Excluir el grupo familiar si el usuario actual ya pertenece a ese grupo
    if (
      excluirUsuarioId &&
      Array.isArray(gf?.miembros) &&
      gf.miembros.some((m: any) => m.id === excluirUsuarioId)
    ) {
      continue;
    }

    const key = gf?.id ? `gf-${gf.id}` : `user-${c.id}`;
    if (gruposMap.has(key)) continue;

    const datos = c.datosCompartidos || c.datosFijosJson || {};
    const miembrosRaw = Array.isArray(gf?.miembros) && gf.miembros.length > 0 ? gf.miembros : [c];

    const integrantes = miembrosRaw.map((m: any) => ({
      id: m.id,
      dni: m.dni,
      nombre: m.nombre,
      apellido: m.apellido,
      ramaNombre: obtenerRolPrincipal(m)?.unidad?.nombre || 'Sin rama',
      tipoMiembro: m.tipoMiembro ?? null,
      vinculoFamiliar: m.vinculoFamiliar ?? null,
    }));

    gruposMap.set(key, {
      key,
      esGrupoExistente: Boolean(gf?.id),
      grupoFamiliarId: gf?.id,
      nombreFamilia: formatearNombreFamilia(gf?.nombreFamilia || `Familia ${c.apellido}`),
      representante: c,
      integrantes,
      madreNombre: datos.madre_nombres || undefined,
      padreNombre: datos.padre_nombres || undefined,
      tutorNombre: datos.tutor_nombres || undefined,
      domicilio: datos.domicilio || undefined,
    });
  }

  return Array.from(gruposMap.values());
}

/**
 * Helpers dinámicos de Roles (CERO nombres de roles hardcodeados).
 * Evalúan el comportamiento por `tipoMiembro`, `requiereRama` y `alcancePorDefecto`.
 */
export function esRolDeEducador(rol: any): boolean {
  if (!rol) return false;
  if (rol.tipoMiembro === 'PROTAGONISTA') return false;
  if (rol.tipoMiembro === 'EDUCADOR') return true;
  const alcance = String(rol.alcancePorDefecto || rol.alcance || '').toUpperCase();
  return alcance === 'UNIDAD' || alcance === 'GLOBAL';
}

export function esRolDeProtagonista(rol: any): boolean {
  if (!rol) return true;
  if (rol.tipoMiembro === 'PROTAGONISTA') return true;
  if (rol.tipoMiembro === 'EDUCADOR') return false;
  const alcance = String(rol.alcancePorDefecto || rol.alcance || '').toUpperCase();
  return alcance === 'PROPIO' || !alcance;
}

export function rolRequiereRama(rol: any): boolean {
  if (!rol) return true;
  if (typeof rol.requiereRama === 'boolean') return rol.requiereRama;
  const alcance = String(rol.alcancePorDefecto || rol.alcance || '').toUpperCase();
  return alcance !== 'GLOBAL';
}

export function esRolAlcanceGlobal(rol: any): boolean {
  if (!rol) return false;
  const alcance = String(rol.alcancePorDefecto || rol.alcance || '').toUpperCase();
  return alcance === 'GLOBAL';
}

export function obtenerTipoUnidadRol(
  rol: any,
): 'SECCION_RAMA' | 'JEFATURA' | 'SIN_RAMA_APOYO' {
  const explicito = String(rol?.tipoUnidad || '').toUpperCase();
  if (
    explicito === 'SECCION_RAMA' ||
    explicito === 'JEFATURA' ||
    explicito === 'SIN_RAMA_APOYO'
  ) {
    return explicito;
  }
  if (rolRequiereRama(rol)) return 'SECCION_RAMA';
  return esRolAlcanceGlobal(rol) ? 'JEFATURA' : 'SIN_RAMA_APOYO';
}

export function esRolJefe(rol: any): boolean {
  if (!rol) return false;
  return obtenerTipoUnidadRol(rol) === 'JEFATURA';
}

export function esRolSinRama(rol: any): boolean {
  if (!rol) return false;
  return obtenerTipoUnidadRol(rol) === 'SIN_RAMA_APOYO';
}

export function esRolRama(rol: any): boolean {
  if (!rol) return false;
  return obtenerTipoUnidadRol(rol) === 'SECCION_RAMA';
}

/**
 * Retorna todas las asignaciones activas de un miembro.
 */
export function obtenerAsignacionesActivas(miembro: any): any[] {
  if (!miembro || !Array.isArray(miembro.asignaciones)) return [];
  return miembro.asignaciones.filter((a: any) => a.activo);
}

/**
 * Determina la asignación principal de un miembro:
 * 1. Prioriza la asignación activa marcada explícitamente como `esPrincipal`.
 * 2. Si ninguna está marcada, prioriza asignación activa con unidad de tipo SECCION_RAMA o rol de PROTAGONISTA.
 * 3. Si no, la primera asignación activa.
 * 4. Si no hay activas, la primera asignación del historial o null.
 */
export function obtenerRolPrincipal(miembro: any): any | null {
  const activas = obtenerAsignacionesActivas(miembro);
  if (activas.length === 0) {
    return miembro?.asignaciones?.[0] || null;
  }
  const marcada = activas.find((a: any) => a.esPrincipal === true);
  if (marcada) return marcada;
  const principal =
    activas.find(
      (a: any) =>
        a.unidad?.tipo === 'SECCION_RAMA' ||
        esRolDeProtagonista(a.rol) ||
        a.rol?.tipoMiembro === 'PROTAGONISTA',
    ) || activas[0];
  return principal;
}

/**
 * Retorna las asignaciones secundarias activas (todas las activas excepto la principal).
 */
export function obtenerRolesSecundarios(miembro: any): any[] {
  const activas = obtenerAsignacionesActivas(miembro);
  if (activas.length <= 1) return [];
  const principal = obtenerRolPrincipal(miembro);
  return activas.filter((a: any) => a.id !== principal?.id);
}

function resolverContextoMiembroPlantilla(miembro: any, asignacionesFallback?: any[]) {
  const asig =
    obtenerRolPrincipal(miembro) ||
    miembro?.asignaciones?.[0] ||
    asignacionesFallback?.[0];
  const rolObj = asig?.rol && typeof asig.rol === 'object' ? asig.rol : asig;
  const unidadTipo = String(asig?.unidad?.tipo || '').toUpperCase();
  const edadMinRama = Number(asig?.unidad?.rama?.edadMinima ?? 0);

  const esEducador =
    miembro?.tipoMiembro === 'EDUCADOR' ||
    (miembro?.tipoMiembro == null &&
      (esRolDeEducador(rolObj) ||
        unidadTipo === 'JEFATURA' ||
        unidadTipo === 'SIN_RAMA_APOYO'));

  const edad = calcularEdad(miembro?.fechaNacimiento);
  const esMayorEdad = edadMinRama >= 18 || (edad !== null && edad >= 18);

  return { esEducador, edad, esMayorEdad };
}

export function resolverDestinatarioPlantilla(p: any): string {
  const explicito = p?.esquemaCamposJson?.destinatario;
  if (typeof explicito === 'string' && explicito) return explicito.toUpperCase();
  const codigo = String(p?.codigo || '');
  if (codigo.startsWith('LEGAJO_EDUCADORES_')) return 'EDUCADORES';
  if (codigo.startsWith('LEGAJO_ROVERS_')) return 'MAYORES';
  if (codigo.startsWith('LEGAJO_MENORES_')) return 'MENORES';
  return 'TODOS';
}

export function esPlantillaPrincipal(p: any): boolean {
  if (typeof p?.esquemaCamposJson?.esPrincipal === 'boolean') {
    return p.esquemaCamposJson.esPrincipal;
  }
  const codigo = String(p?.codigo || '');
  return (
    codigo.startsWith('LEGAJO_MENORES_') ||
    codigo.startsWith('LEGAJO_ROVERS_') ||
    codigo.startsWith('LEGAJO_EDUCADORES_')
  );
}

/**
 * Devuelve todas las plantillas activas aplicables a un miembro según los metadatos declarativos
 * de `esquemaCamposJson` (`destinatario`, `edadMinima`, `edadMaxima`, `tipoMiembro`, `esPrincipal`)
 * con fallback retrocompatible por prefijo de código solo cuando la plantilla carece de metadatos.
 */
export function filtrarPlantillasParaMiembro(
  plantillas: any[],
  miembro: any,
  asignacionesFallback?: any[],
): any[] {
  if (!Array.isArray(plantillas) || plantillas.length === 0) return [];

  const { esEducador, edad, esMayorEdad } = resolverContextoMiembroPlantilla(
    miembro,
    asignacionesFallback,
  );

  const aplicables = plantillas.filter((p) => {
    if (!p || p.activa === false) return false;
    const esquema = p.esquemaCamposJson || {};
    const destinatario = resolverDestinatarioPlantilla(p);

    if (destinatario === 'EDUCADORES' && !esEducador) return false;
    if (destinatario === 'MAYORES' && (esEducador || !esMayorEdad)) return false;
    if (destinatario === 'MENORES' && (esEducador || esMayorEdad)) return false;

    if (esquema.tipoMiembro === 'EDUCADOR' && !esEducador) return false;
    if (esquema.tipoMiembro === 'PROTAGONISTA' && esEducador) return false;

    if (typeof esquema.edadMinima === 'number' && edad !== null && edad < esquema.edadMinima) {
      return false;
    }
    if (typeof esquema.edadMaxima === 'number' && edad !== null && edad > esquema.edadMaxima) {
      return false;
    }

    return true;
  });

  return aplicables.sort((a, b) => {
    const pA = esPlantillaPrincipal(a) ? 0 : 1;
    const pB = esPlantillaPrincipal(b) ? 0 : 1;
    if (pA !== pB) return pA - pB;

    const oA =
      typeof a?.esquemaCamposJson?.orden === 'number' ? a.esquemaCamposJson.orden : 999;
    const oB =
      typeof b?.esquemaCamposJson?.orden === 'number' ? b.esquemaCamposJson.orden : 999;
    if (oA !== oB) return oA - oB;

    const dA = resolverDestinatarioPlantilla(a) === 'TODOS' ? 1 : 0;
    const dB = resolverDestinatarioPlantilla(b) === 'TODOS' ? 1 : 0;
    if (dA !== dB) return dA - dB;

    return Number(a?.id ?? 0) - Number(b?.id ?? 0);
  });
}

/**
 * Selecciona la plantilla principal de legajo adecuada según los metadatos declarativos
 * de la plantilla (y con fallback retrocompatible para plantillas legacy).
 */
export function seleccionarPlantillaPorMiembro(
  plantillas: any[],
  miembro: any,
  asignacionesFallback?: any[],
): any | null {
  if (!Array.isArray(plantillas) || plantillas.length === 0) return null;
  const aplicables = filtrarPlantillasParaMiembro(plantillas, miembro, asignacionesFallback);
  return aplicables[0] || plantillas[0] || null;
}

export const MATERIALES_CONSTRUCCION = [
  { key: 'chapas', label: 'Chapas de Cinc' },
  { key: 'puntales', label: 'Puntales de Madera' },
  { key: 'tablas', label: 'Tablas Grandes' },
  { key: 'paneles', label: 'Paneles terciados' },
  { key: 'postes', label: 'Postes de Madera' },
  { key: 'clavos', label: 'Clavos y Tornillos' },
  { key: 'alambrado', label: 'Alambrado' },
  { key: 'alambre_fardo', label: 'Alambre de Fardo' },
  { key: 'ladrillos', label: 'Ladrillos' },
  { key: 'cemento', label: 'Cemento' },
  { key: 'pala', label: 'Pala' },
  { key: 'serrucho', label: 'Serrucho o sierra' },
  { key: 'pinzas', label: 'Pinzas o tenazas' },
  { key: 'destornilladores', label: 'Destornilladores' },
] as const;

export const MATERIALES_CAMPAMENTO = [
  { key: 'carpas', label: 'Carpas' },
  { key: 'tablones', label: 'Tablones o mesas' },
  { key: 'lonas', label: 'Lonas' },
  { key: 'media_sombras', label: 'Media sombras' },
  { key: 'sogas', label: 'Sogas o Soguines' },
  { key: 'estacas', label: 'Estacas' },
  { key: 'cajones', label: 'Cajones' },
  { key: 'tachos', label: 'Tachos' },
  { key: 'bidones', label: 'Bidones para Agua' },
  { key: 'bancos', label: 'Bancos o sillas' },
  { key: 'quemadores', label: 'Quemadores cocina' },
  { key: 'utensilios', label: 'Utensilios de cocina' },
  { key: 'otros_camp', label: 'Otros materiales' },
] as const;

export function resumirMaterialesAdultos(data: Record<string, unknown>) {
  const activos = (
    items: readonly { key: string; label: string }[],
    sufijo: 'prestamo' | 'donacion',
  ) =>
    items
      .filter((item) => Boolean(data[`mat_${item.key}_${sufijo}`]))
      .map((item) => item.label)
      .join(', ');

  return {
    mat_construccion_prestamo: activos(MATERIALES_CONSTRUCCION, 'prestamo'),
    mat_construccion_donacion: activos(MATERIALES_CONSTRUCCION, 'donacion'),
    mat_campamento_prestamo: activos(MATERIALES_CAMPAMENTO, 'prestamo'),
    mat_campamento_donacion: activos(MATERIALES_CAMPAMENTO, 'donacion'),
  };
}

/**
 * Separa el concepto de un ingreso manual, que el backend guarda como
 * "Ingreso: <descripción> - <rubro> (Comp. #<n>)", en descripción y comprobante.
 * Corta solo el último " - " (o el nombre exacto del rubro) para no truncar
 * descripciones que contienen guiones.
 */
export function desarmarConceptoIngreso(
  conceptoTexto: string | null | undefined,
  opciones: { comprobanteNro?: string | null; rubroNombre?: string | null } = {},
): { descripcion: string; comprobanteNro: string } {
  let descripcion = conceptoTexto || '';
  let comprobanteNro = opciones.comprobanteNro || '';

  const matchComp = descripcion.match(/\(Comp\.\s*#?([^)]+)\)/i);
  if (matchComp) {
    if (!comprobanteNro) comprobanteNro = matchComp[1].trim();
    descripcion = descripcion.replace(/\(Comp\.\s*#?[^)]+\)/i, '').trim();
  }

  if (descripcion.startsWith('Ingreso: ')) {
    descripcion = descripcion.replace(/^Ingreso:\s*/, '');
    const sufijoRubro = opciones.rubroNombre ? ` - ${opciones.rubroNombre}` : null;
    if (sufijoRubro && descripcion.endsWith(sufijoRubro)) {
      descripcion = descripcion.slice(0, -sufijoRubro.length);
    } else {
      const corte = descripcion.lastIndexOf(' - ');
      if (corte > 0) descripcion = descripcion.slice(0, corte);
    }
  }

  return { descripcion: descripcion.trim(), comprobanteNro };
}
