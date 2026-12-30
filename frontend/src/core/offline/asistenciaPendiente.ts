import { create } from 'zustand';
import { api } from '../../api/client';
import { esErrorOffline, traducirErrorAmigable } from '../../lib/formatters';
import { DURACION_SIN_CONEXION_MS } from '../../lib/offlineCache';
import {
  guardarGrillaAsistencia,
  type EstadoAsistencia,
  type GrillaAsistencia,
} from '../../services/asistencia.service';
import { useAuthStore } from '../../store/authStore';

export type MarcaAsistencia = EstadoAsistencia | null;

/** Normaliza marcas nuevas (`EstadoAsistencia`) y legacy booleanas (`true`/`false`) de IndexedDB. */
export function normalizarMarcaAsistencia(
  v: EstadoAsistencia | boolean | null | undefined,
): MarcaAsistencia {
  if (v === 'PRESENTE' || v === 'AUSENTE' || v === 'AUSENTE_CON_AVISO') return v;
  if (v === true) return 'PRESENTE';
  if (v === false) return 'AUSENTE';
  return null;
}

/** true/PRESENTE presente, false/AUSENTE ausente, AUSENTE_CON_AVISO; null o sin la clave = sin marcar. */
export type MarcasDia = Record<number, EstadoAsistencia | boolean | null>;

export interface DiaAsistencia {
  marcas: MarcasDia;
  titulo: string | null;
}

/** Algo que otra persona cargó distinto mientras este dispositivo no tenía señal. */
export interface DiferenciaAsistencia {
  /** Nombre de la persona; null = el título del día. */
  nombre: string | null;
  local: string;
  servidor: string;
}

export interface AsistenciaPendiente {
  clave: string;
  ownerUserId: number;
  unidadId: number;
  unidadNombre: string;
  fecha: string;
  /** Cómo estaba el día en el servidor cuando se guardó acá: permite saber qué cambió cada uno. */
  base: DiaAsistencia;
  local: DiaAsistencia;
  actualizadoEn: number;
  /** Por qué no sale sola: hay que revisarla o el servidor no la aceptó. */
  problema?: { tipo: 'CONFLICTO'; diferencias: DiferenciaAsistencia[] } | { tipo: 'RECHAZADA'; mensaje: string };
}

const marcaDe = (m: MarcasDia, id: number): MarcaAsistencia =>
  normalizarMarcaAsistencia(m[id]);

/**
 * Junta lo guardado sin señal con lo que hay ahora en el servidor, marca por marca: guardar un día
 * reemplaza la lista entera, y enviarla tal cual borraría lo que cargó otro educador mientras tanto.
 * Solo hay conflicto si los dos cambiaron lo mismo con valores distintos; ahí queda lo local.
 */
export function combinarDia(
  base: DiaAsistencia,
  local: DiaAsistencia,
  servidor: DiaAsistencia,
): DiaAsistencia & { conflictos: number[]; conflictoTitulo: boolean } {
  const marcas: MarcasDia = {};
  const conflictos: number[] = [];
  const ids = new Set([base, local, servidor].flatMap((d) => Object.keys(d.marcas).map(Number)));
  for (const id of ids) {
    const [b, l, s] = [marcaDe(base.marcas, id), marcaDe(local.marcas, id), marcaDe(servidor.marcas, id)];
    marcas[id] = l === b ? s : l;
    if (l !== b && s !== b && l !== s) conflictos.push(id);
  }
  const cambioTitulo = local.titulo !== base.titulo;
  return {
    marcas,
    titulo: cambioTitulo ? local.titulo : servidor.titulo,
    conflictos,
    conflictoTitulo:
      cambioTitulo && servidor.titulo !== base.titulo && servidor.titulo !== local.titulo,
  };
}

// ---------- Guardado en el dispositivo (IndexedDB + espejo en memoria que lee la pantalla) ----------
const IDB_NAME = 'scout_asistencia_db';
const IDB_STORE = 'pendientes';

export const useAsistenciaPendienteStore = create<{ items: AsistenciaPendiente[] }>(() => ({ items: [] }));

function abrirIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(IDB_STORE, { keyPath: 'clave' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

let conexionIDB: Promise<IDBDatabase | null> | null = null;

/** Ejecuta una operación y dice si quedó confirmada en el disco. */
async function enIDB<T>(
  modo: IDBTransactionMode,
  operar: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<{ ok: boolean; resultado?: T }> {
  conexionIDB ??= abrirIDB();
  const db = await conexionIDB;
  if (!db) return { ok: false };
  try {
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, modo);
      const req = operar(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve({ ok: true, resultado: req.result });
      tx.onerror = () => resolve({ ok: false });
      tx.onabort = () => resolve({ ok: false });
    });
  } catch {
    return { ok: false };
  }
}

async function escribir(p: AsistenciaPendiente): Promise<boolean> {
  useAsistenciaPendienteStore.setState(({ items }) => ({
    items: [...items.filter((x) => x.clave !== p.clave), p],
  }));
  return (await enIDB('readwrite', (s) => s.put(p))).ok;
}

async function borrar(clave: string): Promise<void> {
  useAsistenciaPendienteStore.setState(({ items }) => ({ items: items.filter((x) => x.clave !== clave) }));
  await enIDB('readwrite', (s) => s.delete(clave));
}

/**
 * Carga lo que quedó de otras aperturas de la app. Lo de otra cuenta que no volvió a entrar se
 * borra a los 15 días, igual que los demás datos sin conexión; lo propio no vence.
 */
const cargaInicial: Promise<void> = (async () => {
  const { resultado } = await enIDB('readonly', (s) => s.getAll() as IDBRequest<AsistenciaPendiente[]>);
  if (!resultado?.length) return;
  const propio = useAuthStore.getState().usuario?.id ?? null;
  const limite = Date.now() - DURACION_SIN_CONEXION_MS;
  const vencidos =
    propio === null
      ? []
      : resultado.filter((p) => p.ownerUserId !== propio && p.actualizadoEn < limite);
  const enMemoria = new Set(useAsistenciaPendienteStore.getState().items.map((p) => p.clave));
  useAsistenciaPendienteStore.setState(({ items }) => ({
    items: [...items, ...resultado.filter((p) => !vencidos.includes(p) && !enMemoria.has(p.clave))],
  }));
  for (const p of vencidos) await enIDB('readwrite', (s) => s.delete(p.clave));
})();

export async function purgarAsistenciaPendienteDeUsuario(usuarioId: number): Promise<void> {
  const delUsuario = useAsistenciaPendienteStore
    .getState()
    .items.filter((p) => p.ownerUserId === usuarioId);
  useAsistenciaPendienteStore.setState(({ items }) => ({
    items: items.filter((p) => p.ownerUserId !== usuarioId),
  }));
  for (const p of delUsuario) {
    await enIDB('readwrite', (s) => s.delete(p.clave));
  }
}

useAuthStore.subscribe((state, previo) => {
  if (state.ultimoLogout && state.ultimoLogout !== previo.ultimoLogout) {
    void purgarAsistenciaPendienteDeUsuario(state.ultimoLogout.usuarioId);
  }
});

const sesionActual = () => useAuthStore.getState().usuario?.id ?? null;

/** Guarda los días en este dispositivo. Devuelve false si no pudieron quedar grabados en el disco. */
export async function guardarAsistenciaPendiente(
  dias: Array<Pick<AsistenciaPendiente, 'unidadId' | 'unidadNombre' | 'fecha' | 'base' | 'local'>>,
): Promise<boolean> {
  const ownerUserId = sesionActual();
  if (ownerUserId === null) return false;
  await cargaInicial;
  let ok = true;
  for (const d of dias) {
    const grabado = await escribir({
      ...d,
      clave: `${ownerUserId}:${d.unidadId}:${d.fecha}`,
      ownerUserId,
      actualizadoEn: Date.now(),
    });
    ok = ok && grabado;
  }
  return ok;
}

export async function descartarAsistenciaPendiente(clave: string): Promise<void> {
  await cargaInicial;
  await borrar(clave);
}

/** Borra los días que se acaban de guardar en el servidor desde la planilla. */
export async function olvidarAsistenciaEnviada(unidadId: number, fechas: string[]): Promise<void> {
  const owner = sesionActual();
  for (const fecha of fechas) await descartarAsistenciaPendiente(`${owner}:${unidadId}:${fecha}`);
}

const textoMarca = (m: EstadoAsistencia | boolean | null) => {
  const n = normalizarMarcaAsistencia(m);
  if (n === 'PRESENTE') return 'presente';
  if (n === 'AUSENTE') return 'ausente';
  if (n === 'AUSENTE_CON_AVISO') return 'ausente con aviso';
  return 'sin marcar';
};

export interface ResultadoEnvio {
  enviados: number;
  /** Días que pasaron a necesitar revisión en este intento. */
  conProblema: number;
}

async function enviarDia(
  p: AsistenciaPendiente,
  forzar: boolean,
  alEnviar?: () => Promise<unknown>,
): Promise<'ENVIADO' | 'PROBLEMA'> {
  const marcarProblema = async (problema: NonNullable<AsistenciaPendiente['problema']>) => {
    // Si mientras tanto se volvió a guardar el día, vale la versión nueva.
    const actual = useAsistenciaPendienteStore.getState().items.find((x) => x.clave === p.clave);
    if (actual?.actualizadoEn === p.actualizadoEn) await escribir({ ...actual, problema });
    return 'PROBLEMA' as const;
  };

  let enviado: DiaAsistencia;
  try {
    const res = await api.get<GrillaAsistencia>(`/asistencia/unidades/${p.unidadId}/grilla`, {
      params: { desde: p.fecha, hasta: p.fecha },
      timeout: 30000,
    });
    // Sin señal el cliente responde con la copia guardada: no sirve para comparar.
    if (res.headers?.['x-from-cache'] === 'true') throw new Error('Sin conexión');
    const { personas, reuniones } = res.data;
    const reunion = reuniones.find((r) => r.fecha === p.fecha);
    const servidorMarcasRaw = reunion?.estados ?? reunion?.registros ?? {};
    const servidor: DiaAsistencia = { marcas: { ...servidorMarcasRaw }, titulo: reunion?.titulo ?? null };
    const { conflictos, conflictoTitulo, ...combinado } = combinarDia(p.base, p.local, servidor);

    if (!forzar && (conflictos.length > 0 || conflictoTitulo)) {
      const nombres = new Map(personas.map((x) => [x.id, `${x.nombre} ${x.apellido}`]));
      return await marcarProblema({
        tipo: 'CONFLICTO',
        diferencias: [
          ...conflictos.map((id) => ({
            nombre: nombres.get(id) ?? 'Alguien que ya no está en la sección',
            local: textoMarca(marcaDe(p.local.marcas, id)),
            servidor: textoMarca(marcaDe(servidor.marcas, id)),
          })),
          ...(conflictoTitulo
            ? [{ nombre: null, local: p.local.titulo ?? 'sin título', servidor: servidor.titulo ?? 'sin título' }]
            : []),
        ],
      });
    }

    // El servidor rechaza el día entero si incluye a alguien que dejó la sección y no figuraba.
    const admitidos = new Set([
      ...personas.filter((x) => x.actual).map((x) => x.id),
      ...Object.keys(servidor.marcas).map(Number),
    ]);
    const registros = Object.entries(combinado.marcas)
      .map(([id, v]) => [Number(id), normalizarMarcaAsistencia(v)] as const)
      .filter(([id, estado]) => estado !== null && admitidos.has(id))
      .map(([id, estado]) => ({
        usuarioId: id,
        presente: estado === 'PRESENTE',
        estado: estado!,
      }));
    await guardarGrillaAsistencia(p.unidadId, [{ fecha: p.fecha, titulo: combinado.titulo, registros }]);
    enviado = combinado;
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    // Sin respuesta, sesión vencida o servidor ocupado: queda como está y se reintenta.
    if (!status || status === 401 || status === 408 || status === 429 || status >= 500) throw e;
    return marcarProblema({
      tipo: 'RECHAZADA',
      mensaje: traducirErrorAmigable(e, 'El servidor no aceptó esta asistencia.'),
    });
  }

  // Primero se actualiza la pantalla: al revés, las marcas desaparecerían un momento.
  await alEnviar?.().catch(() => undefined);
  const actual = useAsistenciaPendienteStore.getState().items.find((x) => x.clave === p.clave);
  if (actual && actual.actualizadoEn !== p.actualizadoEn) await escribir({ ...actual, base: enviado });
  else await borrar(p.clave);
  return 'ENVIADO';
}

let envioEnCurso: Promise<unknown> = Promise.resolve();

/**
 * Envía la asistencia guardada en este dispositivo por la cuenta que tiene la sesión. Con `soloClave`
 * se envía ese día aunque otra persona lo haya cargado distinto (lo eligió quien usa la app).
 */
export function enviarAsistenciaPendiente(
  opciones: { soloClave?: string; alEnviar?: () => Promise<unknown> } = {},
): Promise<ResultadoEnvio> {
  const ejecutar = async (): Promise<ResultadoEnvio> => {
    await cargaInicial;
    const owner = sesionActual();
    const resultado: ResultadoEnvio = { enviados: 0, conProblema: 0 };
    const pendientes = useAsistenciaPendienteStore
      .getState()
      .items.filter(
        (p) => p.ownerUserId === owner && (opciones.soloClave ? p.clave === opciones.soloClave : !p.problema),
      );
    for (const p of pendientes) {
      if (sesionActual() !== owner) break;
      const r = await enviarDia(p, Boolean(opciones.soloClave), opciones.alEnviar);
      if (r === 'ENVIADO') resultado.enviados += 1;
      else resultado.conProblema += 1;
    }
    return resultado;
  };
  // De a uno: dos envíos a la vez compararían contra un día que el otro todavía está guardando.
  const turno = envioEnCurso.catch(() => undefined).then(ejecutar);
  envioEnCurso = turno;
  return turno;
}

/** Si un guardado falló por falta de señal (y no porque el servidor lo rechazó). */
export const fallaPorConexion = (e: unknown): boolean =>
  !(e as { response?: unknown })?.response && esErrorOffline(e);
