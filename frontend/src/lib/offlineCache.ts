import { separarDeuda } from './cuotas';

interface ItemCache<T = unknown> {
  data: T;
  timestamp: number;
  /** Vencimiento propio (ms epoch). Sin este campo vale la regla general de CACHE_TTL_MS. */
  expiraEn?: number;
  /** Usuario de la sesión que lo guardó: solo esa sesión lo lee. */
  usuarioId?: number | null;
}

const PREFIJO_CACHE = 'scout_cache_v1:';
const IDB_NAME = 'scout_offline_db';
const IDB_VERSION = 1;
const IDB_STORE = 'api_cache';
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas: memoria normal de navegación
/** Lo descargado con "Guardar datos sin conexión": alcanza para un campamento largo sin señal. */
export const DURACION_SIN_CONEXION_MS = 15 * 24 * 60 * 60 * 1000;

// Espejo rápido en memoria respaldado por IndexedDB (soporta payloads mayores a 5 MB sin bloquear el hilo)
const memoriaCache = new Map<string, ItemCache<unknown>>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

/**
 * Dueño de la caché: el usuario con sesión en este dispositivo. Cada entrada guarda quién la
 * escribió y solo se sirve a esa persona, aunque la caché de otra haya quedado sin limpiar.
 */
let duenioCache: number | null = null;
/**
 * Sube cada vez que se limpia la caché (cierre de sesión, cambio de usuario). Una respuesta, una
 * descarga para campamento o una lectura de IndexedDB que empezó antes no puede escribir después:
 * si no, volvían a quedar en el dispositivo datos de quien ya salió.
 */
let generacionCache = 0;

export function establecerDuenioCache(usuarioId: number | null | undefined): void {
  duenioCache = typeof usuarioId === 'number' && Number.isFinite(usuarioId) ? usuarioId : null;
}

export function obtenerGeneracionCache(): number {
  return generacionCache;
}

function esDelDuenio(item: Partial<ItemCache<unknown>> | null | undefined): boolean {
  return (item?.usuarioId ?? null) === duenioCache;
}

function estaExpirado(item: Partial<ItemCache<unknown>> | null | undefined, ahora = Date.now()): boolean {
  if (!item || typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp)) {
    return true;
  }
  if (typeof item.expiraEn === 'number' && Number.isFinite(item.expiraEn)) {
    return ahora > item.expiraEn;
  }
  return ahora - item.timestamp > CACHE_TTL_MS;
}

function abrirIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;

  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function putItemIndexedDB(clave: string, item: ItemCache<unknown>): Promise<void> {
  const generacion = generacionCache;
  const db = await abrirIndexedDB();
  if (!db || generacion !== generacionCache) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(item, clave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar errores de cuota o entorno restringido
  }
}

async function deleteItemIndexedDB(clave: string): Promise<void> {
  const db = await abrirIndexedDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(clave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar
  }
}

async function clearStoreIndexedDB(): Promise<void> {
  const db = await abrirIndexedDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar
  }
}

/**
 * Hidrata el espejo en memoria desde IndexedDB en segundo plano sin pisar entradas más recientes.
 */
export async function hidratarCacheDesdeIndexedDB(): Promise<void> {
  const generacion = generacionCache;
  const db = await abrirIndexedDB();
  if (!db || generacion !== generacionCache) return;
  try {
    const ahora = Date.now();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.openCursor();
      const clavesExpiradas: string[] = [];

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        // Se limpió la caché mientras se leía: lo que queda por leer ya no vale.
        if (generacion !== generacionCache) return;
        const clave = String(cursor.key);
        const val = cursor.value as ItemCache<unknown>;
        if (estaExpirado(val, ahora)) {
          clavesExpiradas.push(clave);
        } else {
          const actual = memoriaCache.get(clave);
          if (!actual || val.timestamp > actual.timestamp) {
            memoriaCache.set(clave, val);
          }
        }
        cursor.continue();
      };

      tx.oncomplete = () => {
        for (const k of clavesExpiradas) {
          void deleteItemIndexedDB(k);
        }
        resolve();
      };
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar errores de lectura inicial en IndexedDB
  }
}

/**
 * B7-15: el caché ya no se guarda en localStorage (texto plano, sin vencimiento propio y legible
 * por cualquier script de la página). Las entradas que hayan quedado de versiones anteriores se
 * pasan a memoria + IndexedDB (si no vencieron) y se borran de localStorage.
 */
export function migrarCacheLegadaDesdeLocalStorage(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIJO_CACHE)) claves.push(k);
    }
    const ahora = Date.now();
    for (const k of claves) {
      try {
        const item = JSON.parse(localStorage.getItem(k) || '') as ItemCache<unknown>;
        if (!estaExpirado(item, ahora)) {
          const actual = memoriaCache.get(k);
          if (!actual || item.timestamp > actual.timestamp) {
            memoriaCache.set(k, item);
            void putItemIndexedDB(k, item);
          }
        }
      } catch {
        // Entrada corrupta: se descarta.
      }
      localStorage.removeItem(k);
    }
  } catch {
    // localStorage no disponible (modo privado / bloqueado)
  }
}

migrarCacheLegadaDesdeLocalStorage();
const hidratacionInicial: Promise<void> =
  typeof indexedDB !== 'undefined' ? hidratarCacheDesdeIndexedDB() : Promise.resolve();

/**
 * Resuelve cuando el espejo en memoria terminó de cargarse desde IndexedDB. El cliente HTTP lo
 * espera antes de responder desde caché sin conexión (al abrir la app offline, la primera
 * petición puede llegar antes de que termine la lectura).
 */
export function esperarCacheLista(): Promise<void> {
  return hidratacionInicial;
}

export function obtenerTamanoMemoriaCache(): number {
  return memoriaCache.size;
}

/**
 * Genera una clave determinista para la URL y sus parámetros.
 */
export function generarClaveCache(url?: string, params?: Record<string, unknown> | null): string {
  if (!url) return '';
  let queryStr = '';
  if (params && typeof params === 'object') {
    const keys = Object.keys(params).sort();
    const searchParams = new URLSearchParams();
    for (const k of keys) {
      const val = params[k];
      if (val !== undefined && val !== null) {
        searchParams.set(k, String(val));
      }
    }
    queryStr = searchParams.toString();
  }
  const separador = url.includes('?') ? '&' : '?';
  const urlCompleta = queryStr ? `${url}${separador}${queryStr}` : url;
  return `${PREFIJO_CACHE}${urlCompleta}`;
}

/**
 * Guarda un elemento en memoria + IndexedDB (sin copia en localStorage, ver B7-15).
 */
function guardarItemCrudo<T = unknown>(
  clave: string,
  data: T,
  timestamp: number,
  duracionMs: number = CACHE_TTL_MS,
): void {
  // Se conserva el vencimiento más lejano: si un dato se guardó para 15 días y después se vuelve a
  // pedir navegando con conexión (24 h), no se acorta su validez.
  const previo = memoriaCache.get(clave);
  const expiraPrevio = previo ? (previo.expiraEn ?? previo.timestamp + CACHE_TTL_MS) : 0;
  const item: ItemCache<T> = {
    data,
    timestamp,
    expiraEn: Math.max(timestamp + duracionMs, expiraPrevio),
    usuarioId: duenioCache,
  };
  memoriaCache.set(clave, item);
  void putItemIndexedDB(clave, item);
}

/**
 * Guarda la respuesta en el caché offline y pre-indexa automáticamente
 * elementos secundarios (miembros individuales, entregas por usuario, plantillas)
 * para que estén disponibles sin conexión sin necesidad de abrirlos uno por uno.
 */
export function guardarEnCache<T = unknown>(
  url?: string,
  params?: Record<string, unknown> | null,
  data?: T,
  opciones: { duracionMs?: number; generacion?: number } = {},
): void {
  // Lo pidió una sesión que ya terminó (o una caché ya limpiada): no se guarda.
  if (opciones.generacion !== undefined && opciones.generacion !== generacionCache) return;
  // La planilla de asistencia tiene que seguir ahí el sábado siguiente, aunque no haya señal.
  const duracionMs =
    opciones.duracionMs ?? (url?.startsWith('/asistencia/unidades') ? DURACION_SIN_CONEXION_MS : CACHE_TTL_MS);
  // No persistir endpoints de autenticación para evitar duplicar tokens en la caché
  if (!url || data === undefined || data === null || url.includes('/auth/')) return;
  const clave = generarClaveCache(url, params);
  const now = Date.now();

  // Guardar la consulta principal (/miembros/:id se resuelve vía fallback desde la lista cacheada
  // sin duplicar hasta 2000 claves individuales)
  guardarItemCrudo(clave, data, now, duracionMs);

  // 2. Si guardamos la lista de entregas (/legajos/entregas), pre-indexar por cada usuarioId
  if (url.includes('/legajos/entregas') && Array.isArray(data)) {
    const entregasPorUsuario: Record<number, any[]> = {};
    for (const ent of data) {
      if (ent?.usuarioId) {
        if (!entregasPorUsuario[ent.usuarioId]) {
          entregasPorUsuario[ent.usuarioId] = [];
        }
        entregasPorUsuario[ent.usuarioId].push(ent);
      }
    }
    for (const usuarioId of Object.keys(entregasPorUsuario)) {
      const claveEntregas = `${PREFIJO_CACHE}/legajos/entregas?usuarioId=${usuarioId}`;
      guardarItemCrudo(claveEntregas, entregasPorUsuario[Number(usuarioId)], now, duracionMs);
    }
  }

  // 3. Si guardamos plantillas de fichas (/legajos/plantillas), pre-indexar cada plantilla por su ID
  if (url.includes('/legajos/plantillas') && Array.isArray(data)) {
    for (const p of data) {
      if (p?.id) {
        const clavePlantilla = `${PREFIJO_CACHE}/legajos/plantillas/${p.id}`;
        guardarItemCrudo(clavePlantilla, p, now, duracionMs);
      }
    }
  }
}

/**
 * Obtiene la respuesta guardada en caché (memoria respaldada por IndexedDB).
 * Si no encuentra la clave exacta, realiza una búsqueda inteligente de respaldo:
 * - Para /miembros/:id busca el miembro dentro de la lista de miembros guardada.
 * - Para /legajos/entregas?usuarioId=:id busca las entregas del usuario en la lista de entregas guardada.
 * - Para /legajos/plantillas/:id busca la plantilla en la lista de plantillas guardada.
 * - Para la planilla de asistencia usa la última guardada de esa sección que cubra el período.
 * - Para /tesoreria/estado-cuenta/:id genera el estado de cuenta sintético desde el miembro guardado.
 */
export function obtenerDeCache<T = unknown>(
  url?: string,
  params?: Record<string, unknown> | null,
): ItemCache<T> | null {
  if (!url) return null;
  const clave = generarClaveCache(url, params);

  // 1. Intento directo por clave exacta (espejo en memoria de IndexedDB)
  const memItem = memoriaCache.get(clave) as ItemCache<T> | undefined;
  if (memItem && esDelDuenio(memItem)) {
    if (!estaExpirado(memItem)) {
      return memItem;
    }
    memoriaCache.delete(clave);
    void deleteItemIndexedDB(clave);
  }

  // 2. Búsqueda inteligente de respaldo (Fallback por entidad)
  return resolverFallbackInteligente<T>(url, params);
}

/**
 * Resuelve peticiones individuales a partir de listas cacheadas globales.
 */
function resolverFallbackInteligente<T>(
  url: string,
  params?: Record<string, unknown> | null,
): ItemCache<T> | null {
  try {
    // Fallback: /miembros/:id
    const matchMiembro = url.match(/\/miembros\/(\d+)(?:\?|$)/);
    if (matchMiembro) {
      const id = Number(matchMiembro[1]);
      const listaMiembros = buscarListaEnCache<{ items?: any[] }>('/miembros');
      if (listaMiembros?.data?.items) {
        const m = listaMiembros.data.items.find((item: any) => item.id === id);
        if (m) {
          return { data: m as T, timestamp: listaMiembros.timestamp };
        }
      }
    }

    // Fallback: planilla de asistencia. El período cambia cada sábado, así que la dirección exacta
    // no está guardada; sirve la última de la sección si empieza antes (si no, faltarían días).
    if (/^\/asistencia\/unidades\/\d+\/grilla$/.test(url)) {
      const desde = String(params?.desde ?? '');
      const hasta = String(params?.hasta ?? '');
      let mejor: ItemCache<any> | null = null;
      for (const [clave, item] of memoriaCache) {
        if (!clave.startsWith(`${PREFIJO_CACHE}${url}?`) || !esDelDuenio(item) || estaExpirado(item)) continue;
        const guardada = item as ItemCache<any>;
        if (!(guardada.data?.desde <= desde)) continue;
        if (!mejor || guardada.timestamp > mejor.timestamp) mejor = guardada;
      }
      if (mejor) {
        const reuniones = (mejor.data.reuniones ?? []).filter(
          (r: { fecha: string }) => r.fecha >= desde && r.fecha <= hasta,
        );
        return { data: { ...mejor.data, desde, hasta, reuniones } as T, timestamp: mejor.timestamp };
      }
    }

    // Fallback: /legajos/entregas?usuarioId=:id o /legajos/entregas?cicloAnio=:anio
    if (url.includes('/legajos/entregas')) {
      const paramUsuarioId = params?.usuarioId || extraerParametroUrl(url, 'usuarioId');
      const listaEntregas = buscarListaEnCache<any[]>('/legajos/entregas');
      if (paramUsuarioId) {
        const usuarioId = Number(paramUsuarioId);
        const paramCiclo = params?.cicloAnio ?? extraerParametroUrl(url, 'cicloAnio');
        if (Array.isArray(listaEntregas?.data)) {
          const entregasDelUsuario = listaEntregas.data.filter(
            (e: any) =>
              e.usuarioId === usuarioId &&
              (paramCiclo === undefined ||
                paramCiclo === null ||
                String(paramCiclo) === '' ||
                Number(e.cicloAnio) === Number(paramCiclo)),
          );
          return { data: entregasDelUsuario as T, timestamp: listaEntregas.timestamp };
        }
      } else if (Array.isArray(listaEntregas?.data)) {
        const paramCiclo = params?.cicloAnio ?? extraerParametroUrl(url, 'cicloAnio');
        const filtradas =
          paramCiclo !== undefined && paramCiclo !== null && String(paramCiclo) !== ''
            ? listaEntregas.data.filter((e: any) => Number(e.cicloAnio) === Number(paramCiclo))
            : listaEntregas.data;
        return { data: filtradas as T, timestamp: listaEntregas.timestamp };
      }
    }

    // Fallback: listado /miembros (p. ej. /miembros?pagina=1&porPagina=200&incluirInactivos=false)
    if (url === '/miembros' || url.startsWith('/miembros?')) {
      const listaMiembros = buscarListaEnCache<{ items?: any[]; total?: number }>('/miembros');
      if (Array.isArray(listaMiembros?.data?.items)) {
        const paramIncluirInactivos =
          params?.incluirInactivos ?? extraerParametroUrl(url, 'incluirInactivos');
        const excluirInactivos =
          paramIncluirInactivos === false || paramIncluirInactivos === 'false';
        const paramUnidadId = params?.unidadId ?? extraerParametroUrl(url, 'unidadId');
        const unidadIdFiltro =
          paramUnidadId !== undefined && paramUnidadId !== null && String(paramUnidadId) !== ''
            ? Number(paramUnidadId)
            : null;
        const filtrados = listaMiembros.data.items.filter((item: any) => {
          if (excluirInactivos && item.activo === false) return false;
          if (unidadIdFiltro !== null && !Number.isNaN(unidadIdFiltro)) {
            const asigs: any[] = Array.isArray(item.asignaciones) ? item.asignaciones : [];
            const enUnidad = asigs.some(
              (a) =>
                a?.activo !== false &&
                (Number(a?.unidadId) === unidadIdFiltro ||
                  Number(a?.unidad?.id) === unidadIdFiltro),
            );
            if (!enUnidad) return false;
          }
          return true;
        });
        return {
          data: {
            items: filtrados,
            total: filtrados.length,
            pagina: 1,
            porPagina: filtrados.length,
          } as T,
          timestamp: listaMiembros.timestamp,
        };
      }
    }

    // Fallback: /legajos/plantillas/:id
    const matchPlantilla = url.match(/\/legajos\/plantillas\/(\d+)(?:\?|$)/);
    if (matchPlantilla) {
      const id = Number(matchPlantilla[1]);
      const listaPlantillas = buscarListaEnCache<any[]>('/legajos/plantillas');
      if (Array.isArray(listaPlantillas?.data)) {
        const p = listaPlantillas.data.find((item: any) => item.id === id);
        if (p) {
          return { data: p as T, timestamp: listaPlantillas.timestamp };
        }
      }
    }

    // Fallback: /legajos/plantillas (lista completa)
    if (url.includes('/legajos/plantillas') && !url.match(/\/legajos\/plantillas\/\d+/)) {
      const listaPlantillas = buscarListaEnCache<any[]>('/legajos/plantillas');
      if (Array.isArray(listaPlantillas?.data) && listaPlantillas.data.length > 0) {
        return { data: listaPlantillas.data as T, timestamp: listaPlantillas.timestamp };
      }
    }

    // Fallback: /auth/me
    if (url.includes('/auth/me')) {
      const authUserRaw = localStorage.getItem('scout_user');
      const authAsignacionesRaw = localStorage.getItem('scout_asignaciones');
      if (authUserRaw) {
        try {
          const usuario = JSON.parse(authUserRaw);
          const asignaciones = authAsignacionesRaw ? JSON.parse(authAsignacionesRaw) : [];
          return {
            data: {
              usuario,
              asignaciones,
              requiereCambioClave: localStorage.getItem('scout_cambio_clave') === 'true',
            } as T,
            timestamp: Date.now(),
          };
        } catch {
          // Continuar
        }
      }
    }

    // Fallback: /legajos/miembro/:usuarioId/plantilla/:plantillaId/precarga
    const matchPrecarga = url.match(/\/legajos\/miembro\/(\d+)\/plantilla\/(\d+)\/precarga/);
    if (matchPrecarga) {
      const usuarioId = Number(matchPrecarga[1]);
      const plantillaId = Number(matchPrecarga[2]);

      let usuarioPrecarga: any = null;
      const cachedMiembro = obtenerDeCache<any>(`/miembros/${usuarioId}`);
      if (cachedMiembro?.data) {
        usuarioPrecarga = cachedMiembro.data;
      } else {
        const rawUser = localStorage.getItem('scout_user');
        if (rawUser) {
          try {
            const parsed = JSON.parse(rawUser);
            if (parsed.id === usuarioId || !usuarioId) usuarioPrecarga = parsed;
          } catch {
            // Ignorar
          }
        }
      }

      let plantillaPrecarga: any = null;
      const cachedPlantilla = resolverFallbackInteligente<any>(`/legajos/plantillas/${plantillaId}`);
      if (cachedPlantilla?.data) {
        plantillaPrecarga = cachedPlantilla.data;
      } else {
        const listaPlantillas = buscarListaEnCache<any[]>('/legajos/plantillas');
        if (Array.isArray(listaPlantillas?.data)) {
          plantillaPrecarga = listaPlantillas.data.find((p: any) => p.id === plantillaId) ?? null;
        }
      }

      // Igual que el servidor: la última entrega de ese formulario y ese ciclo, nunca la de otro. Se
      // miran todas las listas guardadas, porque cada una puede ser de otra persona o de otro año.
      const cicloAnio = Number(params?.cicloAnio ?? extraerParametroUrl(url, 'cicloAnio')) || null;
      let entregaPrecarga: any = null;
      let guardadaAt = 0;
      for (const [clave, item] of memoriaCache) {
        if (clave.slice(PREFIJO_CACHE.length).split('?')[0] !== '/legajos/entregas') continue;
        if (!esDelDuenio(item) || estaExpirado(item) || !Array.isArray(item.data)) continue;
        for (const e of item.data as any[]) {
          if (e?.usuarioId !== usuarioId || e.plantillaId !== plantillaId) continue;
          if (cicloAnio && e.cicloAnio !== cicloAnio) continue;
          const masNueva =
            !entregaPrecarga ||
            e.id > entregaPrecarga.id ||
            (e.id === entregaPrecarga.id && item.timestamp > guardadaAt);
          if (masNueva) {
            entregaPrecarga = e;
            guardadaAt = item.timestamp;
          }
        }
      }

      if (usuarioPrecarga || plantillaPrecarga) {
        const precargaData = {
          usuario: usuarioPrecarga || {},
          plantilla: plantillaPrecarga || {},
          ultimaEntrega: entregaPrecarga,
          datosFamiliaresSugeridos: {},
        };
        return { data: precargaData as T, timestamp: Date.now() };
      }
    }

    // Fallback: /tesoreria/estado-cuenta/:id
    const matchCuenta = url.match(/\/tesoreria\/estado-cuenta\/(\d+)(?:\?|$)/);
    if (matchCuenta) {
      const id = Number(matchCuenta[1]);
      const listaMiembros = buscarListaEnCache<{ items?: any[] }>('/miembros');
      const m = listaMiembros?.data?.items?.find((item: any) => item.id === id);
      if (m && listaMiembros) {
        const cargos = Array.isArray(m.cargos) ? m.cargos : [];
        const saldoPendiente =
          Math.round(
            cargos.reduce(
              (acc: number, c: any) =>
                c?.estado === 'ANULADO'
                  ? acc
                  : acc + Math.max(0, Number(c?.montoFinal ?? 0) - Number(c?.montoPagado ?? 0)),
              0,
            ) * 100,
          ) / 100;
        const saldoAFavor = Number(m.saldoAFavor || 0);
        const { vencida: saldoVencido, proxima: saldoProximo } = separarDeuda(cargos);
        const cuentaSintetica = {
          usuarioId: id,
          cargos,
          saldoAFavor,
          movimientos: [],
          totalDeuda: saldoPendiente,
          resumen: {
            saldoPendiente,
            saldoVencido,
            saldoProximo,
            saldoAFavor,
          },
        };
        return { data: cuentaSintetica as T, timestamp: listaMiembros.timestamp };
      }
    }

    // Fallback: /tesoreria/cuentas/:id/libro-diario
    const matchLibro = url.match(/\/tesoreria\/cuentas\/(\d+)\/libro-diario/);
    if (matchLibro) {
      const cId = Number(matchLibro[1]);
      const cachedLibro = buscarListaEnCache<any>(`/tesoreria/cuentas/${cId}/libro-diario`);
      if (cachedLibro?.data) {
        return cachedLibro as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/cuentas
    if (url.includes('/tesoreria/cuentas') && !url.match(/\/tesoreria\/cuentas\/\d+/)) {
      const listaCuentas = buscarListaEnCache<any[]>('/tesoreria/cuentas');
      if (Array.isArray(listaCuentas?.data) && listaCuentas.data.length > 0) {
        return listaCuentas as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/gastos
    if (url.includes('/tesoreria/gastos')) {
      const listaGastos = buscarListaEnCache<any[]>('/tesoreria/gastos');
      if (Array.isArray(listaGastos?.data)) {
        let items = listaGastos.data;
        const cuentaId = params?.cuentaId || extraerParametroUrl(url, 'cuentaId');
        const rubroId = params?.rubroId || extraerParametroUrl(url, 'rubroId');
        const incluirAnulados = (params?.incluirAnulados || extraerParametroUrl(url, 'incluirAnulados')) === 'true';

        if (cuentaId && cuentaId !== 'TODAS') {
          items = items.filter((g: any) => g.cuentaId === Number(cuentaId));
        }
        if (rubroId && rubroId !== 'TODOS') {
          items = items.filter((g: any) => g.rubroId === Number(rubroId));
        }
        if (!incluirAnulados) {
          items = items.filter((g: any) => !g.anulado);
        }
        return { data: items as T, timestamp: listaGastos.timestamp };
      }
    }

    // Fallback: /tesoreria/rubros
    if (url.includes('/tesoreria/rubros')) {
      const listaRubros = buscarListaEnCache<any[]>('/tesoreria/rubros');
      if (Array.isArray(listaRubros?.data)) {
        const tipo = params?.tipo || extraerParametroUrl(url, 'tipo');
        let items = listaRubros.data;
        if (tipo) {
          items = items.filter((r: any) => r.tipo === tipo);
        }
        return { data: items as T, timestamp: listaRubros.timestamp };
      }
    }

    // Fallback: /tesoreria/cuadro-resultados
    if (url.includes('/tesoreria/cuadro-resultados')) {
      const balance = buscarListaEnCache<any>('/tesoreria/cuadro-resultados');
      if (balance?.data) {
        return balance as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/eventos/:id
    const matchEvento = url.match(/\/tesoreria\/eventos\/(\d+)(?:\?|$)/);
    if (matchEvento) {
      const evId = Number(matchEvento[1]);
      const listaEventos = buscarListaEnCache<any[]>('/tesoreria/eventos');
      if (Array.isArray(listaEventos?.data)) {
        const ev = listaEventos.data.find((e: any) => e.id === evId);
        if (ev) {
          return { data: ev as T, timestamp: listaEventos.timestamp };
        }
      }
    }

    // Fallback: /tesoreria/eventos
    if (url.includes('/tesoreria/eventos') && !url.match(/\/tesoreria\/eventos\/\d+/)) {
      const listaEventos = buscarListaEnCache<any[]>('/tesoreria/eventos');
      if (Array.isArray(listaEventos?.data) && listaEventos.data.length > 0) {
        return listaEventos as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/planes-mensuales
    if (url.includes('/tesoreria/planes-mensuales')) {
      const listaPlanes = buscarListaEnCache<any[]>('/tesoreria/planes-mensuales');
      if (Array.isArray(listaPlanes?.data) && listaPlanes.data.length > 0) {
        return listaPlanes as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/conceptos
    if (url.includes('/tesoreria/conceptos')) {
      const listaConceptos = buscarListaEnCache<any[]>('/tesoreria/conceptos');
      if (Array.isArray(listaConceptos?.data) && listaConceptos.data.length > 0) {
        return listaConceptos as ItemCache<T>;
      }
    }

    // Fallback: /tesoreria/familias
    if (url.includes('/tesoreria/familias')) {
      const listaFamilias = buscarListaEnCache<any[]>('/tesoreria/familias');
      if (Array.isArray(listaFamilias?.data) && listaFamilias.data.length > 0) {
        return listaFamilias as ItemCache<T>;
      }
    }

    // Fallback: /campamentos (con cicloAnio / incluirPosteriores / unidadId)
    if (url.includes('/campamentos') && !url.includes('/campamentos/mios') && !url.match(/\/campamentos\/\d+/)) {
      const listaCamp = buscarListaEnCache<any[]>('/campamentos');
      if (Array.isArray(listaCamp?.data)) {
        let items = listaCamp.data;
        const cicloStr = params?.cicloAnio ?? extraerParametroUrl(url, 'cicloAnio');
        const incluirPost = String(params?.incluirPosteriores ?? extraerParametroUrl(url, 'incluirPosteriores')) === 'true';
        const unidadStr = params?.unidadId ?? extraerParametroUrl(url, 'unidadId');
        if (cicloStr && Number.isFinite(Number(cicloStr))) {
          const cicloNum = Number(cicloStr);
          items = items.filter((c: any) => {
            const cAnio = Number(c?.cicloAnio ?? (typeof c?.fechaInicio === 'string' ? c.fechaInicio.slice(0, 4) : 0));
            return incluirPost ? cAnio >= cicloNum : cAnio === cicloNum;
          });
        }
        if (unidadStr && unidadStr !== 'ALL' && Number.isFinite(Number(unidadStr))) {
          const uid = Number(unidadStr);
          items = items.filter(
            (c: any) =>
              c?.unidadId == null ||
              Number(c.unidadId) === uid ||
              (Array.isArray(c?.unidades) && c.unidades.some((u: any) => Number(u?.id ?? u?.unidadId) === uid)),
          );
        }
        return { data: items as T, timestamp: listaCamp.timestamp };
      }
    }

    // Fallback: /calendario (con desde / hasta / unidadId), excluyendo endpoints de configuración
    if (
      url.includes('/calendario') &&
      !url.includes('/calendario/configuracion') &&
      !url.includes('/calendario/preferencias-cumpleanos') &&
      !url.includes('/calendario/suscripcion')
    ) {
      const cachedCal = buscarListaEnCache<any>('/calendario');
      if (cachedCal?.data) {
        const desde = String(params?.desde ?? extraerParametroUrl(url, 'desde') ?? '');
        const hasta = String(params?.hasta ?? extraerParametroUrl(url, 'hasta') ?? '');
        const unidadStr = params?.unidadId ?? extraerParametroUrl(url, 'unidadId');
        const rawItems = Array.isArray(cachedCal.data?.items)
          ? cachedCal.data.items
          : Array.isArray(cachedCal.data)
            ? cachedCal.data
            : null;
        if (rawItems) {
          let items = rawItems;
          if (desde || hasta) {
            items = items.filter((it: any) => {
              const iniRaw =
                typeof it?.fechaInicioLocal === 'string' && it.fechaInicioLocal
                  ? it.fechaInicioLocal
                  : typeof it?.fechaInicio === 'string'
                    ? it.fechaInicio
                    : '';
              const finRaw =
                typeof it?.fechaFinLocal === 'string' && it.fechaFinLocal
                  ? it.fechaFinLocal
                  : typeof it?.fechaFin === 'string'
                    ? it.fechaFin
                    : iniRaw;
              const ini = iniRaw.slice(0, 10);
              const fin = (finRaw || iniRaw).slice(0, 10);
              if (desde && fin && fin < desde) return false;
              if (hasta && ini && ini > hasta) return false;
              return true;
            });
          }
          if (unidadStr && unidadStr !== 'ALL' && Number.isFinite(Number(unidadStr))) {
            const uid = Number(unidadStr);
            items = items.filter((it: any) => it?.unidadId == null || Number(it.unidadId) === uid);
          }
          const payload = Array.isArray(cachedCal.data)
            ? items
            : { ...cachedCal.data, items };
          return { data: payload as T, timestamp: cachedCal.timestamp };
        }
        return cachedCal as ItemCache<T>;
      }
    }

    // Fallback: /avisos/bandeja (con soloNoLeidos / porPagina)
    if (url.includes('/avisos/bandeja')) {
      const cachedAvisos = buscarListaEnCache<any>('/avisos/bandeja');
      if (cachedAvisos?.data) {
        const soloNoLeidos = String(params?.soloNoLeidos ?? extraerParametroUrl(url, 'soloNoLeidos')) === 'true';
        const porPaginaStr = params?.porPagina ?? extraerParametroUrl(url, 'porPagina');
        const rawItems = Array.isArray(cachedAvisos.data?.items)
          ? cachedAvisos.data.items
          : Array.isArray(cachedAvisos.data)
            ? cachedAvisos.data
            : null;
        if (rawItems) {
          let items = soloNoLeidos ? rawItems.filter((a: any) => !a?.leido) : rawItems;
          if (porPaginaStr && Number.isFinite(Number(porPaginaStr)) && Number(porPaginaStr) > 0) {
            items = items.slice(0, Number(porPaginaStr));
          }
          const payload = Array.isArray(cachedAvisos.data)
            ? items
            : { ...cachedAvisos.data, items };
          return { data: payload as T, timestamp: cachedAvisos.timestamp };
        }
        return cachedAvisos as ItemCache<T>;
      }
    }

    // Fallback: /biblioteca (con unidadId / categoria / q)
    if (url.includes('/biblioteca') && !url.includes('/biblioteca/config') && !url.match(/\/biblioteca\/\d+/)) {
      const listaBib = buscarListaEnCache<any[]>('/biblioteca');
      if (Array.isArray(listaBib?.data)) {
        let items = listaBib.data;
        const unidadStr = params?.unidadId ?? extraerParametroUrl(url, 'unidadId');
        const cat = params?.categoria ?? extraerParametroUrl(url, 'categoria');
        const q = String(params?.q ?? extraerParametroUrl(url, 'q') ?? '').trim().toLowerCase();
        if (unidadStr && unidadStr !== 'ALL' && Number.isFinite(Number(unidadStr))) {
          const uid = Number(unidadStr);
          items = items.filter((r: any) => r?.unidadId == null || Number(r.unidadId) === uid);
        }
        if (cat && cat !== 'TODAS') {
          items = items.filter((r: any) => r?.categoria === cat);
        }
        if (q) {
          items = items.filter((r: any) =>
            `${r?.titulo ?? ''} ${r?.descripcion ?? ''} ${r?.archivo?.nombreOriginal ?? ''}`
              .toLowerCase()
              .includes(q),
          );
        }
        return { data: items as T, timestamp: listaBib.timestamp };
      }
    }
  } catch {
    // Si falla la deserialización, no devolver nada
  }

  return null;
}

/**
 * Busca en el caché la entrada correspondiente a una ruta base exacta
 * (sin coincidir por subcadena con sub-rutas como `/miembros/:id` al buscar `/miembros`),
 * descartando entradas expiradas y priorizando listados sin filtros o más completos.
 */
function buscarListaEnCache<D>(rutaBase: string): ItemCache<D> | null {
  const ahora = Date.now();
  const clavesExpiradas: string[] = [];
  const candidatos = new Map<string, ItemCache<D>>();

  for (const [k, item] of memoriaCache.entries()) {
    if (!k.startsWith(PREFIJO_CACHE)) continue;
    const sinPrefijo = k.slice(PREFIJO_CACHE.length);
    const rutaKey = sinPrefijo.split('?')[0];
    if (rutaKey !== rutaBase) continue;

    if (estaExpirado(item, ahora)) {
      clavesExpiradas.push(k);
      continue;
    }
    if (item?.data && esDelDuenio(item)) {
      candidatos.set(k, item as ItemCache<D>);
    }
  }


  let mejorCandidato: { item: ItemCache<D>; sinQuery: boolean; peso: number } | null = null;
  for (const [k, parsed] of candidatos.entries()) {
    const sinPrefijo = k.slice(PREFIJO_CACHE.length);
    const sinQuery = !sinPrefijo.includes('?');
    const peso = Array.isArray(parsed.data)
      ? parsed.data.length
      : Array.isArray((parsed.data as any)?.items)
        ? (parsed.data as any).items.length
        : 0;

    if (
      !mejorCandidato ||
      (sinQuery && !mejorCandidato.sinQuery) ||
      (sinQuery === mejorCandidato.sinQuery &&
        (peso > mejorCandidato.peso ||
          (peso === mejorCandidato.peso && parsed.timestamp > mejorCandidato.item.timestamp)))
    ) {
      mejorCandidato = { item: parsed, sinQuery, peso };
    }
  }

  for (const k of clavesExpiradas) {
    memoriaCache.delete(k);
    void deleteItemIndexedDB(k);
  }

  return mejorCandidato?.item ?? null;
}

/**
 * Extrae un parámetro de consulta de una URL si está en formato string.
 */
function extraerParametroUrl(url: string, param: string): string | null {
  try {
    const queryIdx = url.indexOf('?');
    if (queryIdx === -1) return null;
    const searchParams = new URLSearchParams(url.substring(queryIdx));
    return searchParams.get(param);
  } catch {
    return null;
  }
}

/**
 * Devuelve la cantidad de miembros guardados en caché local (para información de la interfaz).
 */
export function contarMiembrosEnCache(): number {
  try {
    const lista = buscarListaEnCache<{ items?: any[] }>('/miembros');
    return lista?.data?.items?.length || 0;
  } catch {
    return 0;
  }
}

/**
 * Devuelve el timestamp más reciente guardado en la caché local.
 */
export function obtenerUltimoTimestampCache(): number | null {
  let maxTimestamp: number | null = null;
  for (const item of memoriaCache.values()) {
    if (!esDelDuenio(item)) continue;
    if (item?.timestamp && (maxTimestamp === null || item.timestamp > maxTimestamp)) {
      maxTimestamp = item.timestamp;
    }
  }
  return maxTimestamp;
}

/**
 * Elimina todas las entradas de caché de la API en memoria e IndexedDB (y restos viejos en localStorage).
 */
export function limpiarCacheApi(): void {
  generacionCache += 1;
  memoriaCache.clear();
  void clearStoreIndexedDB();
  try {
    const clavesAEliminar: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIJO_CACHE)) {
        clavesAEliminar.push(k);
      }
    }
    for (const k of clavesAEliminar) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

