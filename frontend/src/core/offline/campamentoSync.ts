import { api } from '../../api/client';
import { hoyArgentinaIso } from '../../lib/cuotas';
import { obtenerGrillaAsistencia, obtenerUnidadesAsistencia } from '../../services/asistencia.service';
import {
  guardarRecursoEnCacheOffline,
  type RecursoBibliotecaItem,
} from '../../services/biblioteca.service';
import { obtenerCicloAnioActual, plantillasDelCicloMasReciente } from '../../lib/formatters';
import { DURACION_SIN_CONEXION_MS, guardarEnCache, obtenerGeneracionCache } from '../../lib/offlineCache';


/** Hasta cuándo valen los datos de una descarga para usar sin conexión. */
export function venceSyncCampamento(resumen: { sincronizadoEn: number }): number {
  return resumen.sincronizadoEn + DURACION_SIN_CONEXION_MS;
}
import { useAuthStore } from '../../store/authStore';

export interface CampamentoSyncResumen {
  sincronizadoEn: number;
  totalMiembros: number;
  totalEntregas: number;
  totalPlantillas: number;
  totalCampamentos?: number;
  totalDocumentosOffline?: number;
}

export interface SincronizarCampamentoOpciones {
  usuarioId?: number | null;
  onProgreso?: (mensaje: string, porcentaje: number) => void;
}

export interface BorradorLegajoLocal {
  clave: string;
  ownerUserId: number;
  usuarioId: number;
  plantillaId: number;
  cicloAnio: number;
  respuestas: Record<string, unknown>;
  actualizadoEn: number;
  estadoSync: 'PENDIENTE_SINCRONIZAR';
  errorPermanente?: string;
}

const PREFIJO_SYNC_CAMPAMENTO = 'scout_campamento_sync_';
const IDB_CAMPAMENTO_NAME = 'scout_campamento_db';
const IDB_CAMPAMENTO_VERSION = 1;
const IDB_BORRADORES_STORE = 'legajo_borradores';

const borradoresMemoria = new Map<string, BorradorLegajoLocal>();
let idbCampamentoPromise: Promise<IDBDatabase | null> | null = null;

function abrirCampamentoIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbCampamentoPromise) return idbCampamentoPromise;

  idbCampamentoPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_CAMPAMENTO_NAME, IDB_CAMPAMENTO_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_BORRADORES_STORE)) {
          db.createObjectStore(IDB_BORRADORES_STORE, { keyPath: 'clave' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbCampamentoPromise;
}

async function putBorradorIDB(borrador: BorradorLegajoLocal): Promise<void> {
  const db = await abrirCampamentoIDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_BORRADORES_STORE, 'readwrite');
      tx.objectStore(IDB_BORRADORES_STORE).put(borrador);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar errores de cuota o entorno restringido
  }
}

async function getBorradorIDB(clave: string): Promise<BorradorLegajoLocal | null> {
  const db = await abrirCampamentoIDB();
  if (!db) return null;
  try {
    return await new Promise<BorradorLegajoLocal | null>((resolve) => {
      const tx = db.transaction(IDB_BORRADORES_STORE, 'readonly');
      const req = tx.objectStore(IDB_BORRADORES_STORE).get(clave);
      req.onsuccess = () => resolve((req.result as BorradorLegajoLocal | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function getAllBorradoresIDB(): Promise<BorradorLegajoLocal[]> {
  const db = await abrirCampamentoIDB();
  if (!db) return [];
  try {
    return await new Promise<BorradorLegajoLocal[]>((resolve) => {
      const tx = db.transaction(IDB_BORRADORES_STORE, 'readonly');
      const req = tx.objectStore(IDB_BORRADORES_STORE).getAll();
      req.onsuccess = () =>
        resolve(Array.isArray(req.result) ? (req.result as BorradorLegajoLocal[]) : []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function deleteBorradorIDB(clave: string): Promise<void> {
  const db = await abrirCampamentoIDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_BORRADORES_STORE, 'readwrite');
      tx.objectStore(IDB_BORRADORES_STORE).delete(clave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar
  }
}

async function clearBorradoresIDB(): Promise<void> {
  const db = await abrirCampamentoIDB();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_BORRADORES_STORE, 'readwrite');
      tx.objectStore(IDB_BORRADORES_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignorar
  }
}

function resolverOwnerUserId(ownerUserId?: number | null): number {
  const resolved = ownerUserId ?? useAuthStore.getState().usuario?.id ?? 0;
  return Number.isFinite(resolved) && resolved > 0 ? Number(resolved) : 0;
}

export function generarClaveBorradorLegajo(params: {
  ownerUserId?: number | null;
  usuarioId: number;
  plantillaId: number;
  cicloAnio: number;
}): string {
  const owner = resolverOwnerUserId(params.ownerUserId);
  return `${owner}:${params.usuarioId}:${params.plantillaId}:${params.cicloAnio}`;
}

export async function guardarBorradorLegajoLocal(input: {
  ownerUserId?: number | null;
  usuarioId: number;
  plantillaId: number;
  cicloAnio: number;
  respuestas: Record<string, unknown>;
}): Promise<BorradorLegajoLocal> {
  const owner = resolverOwnerUserId(input.ownerUserId);
  const clave = generarClaveBorradorLegajo({
    ownerUserId: owner,
    usuarioId: input.usuarioId,
    plantillaId: input.plantillaId,
    cicloAnio: input.cicloAnio,
  });

  const borrador: BorradorLegajoLocal = {
    clave,
    ownerUserId: owner,
    usuarioId: input.usuarioId,
    plantillaId: input.plantillaId,
    cicloAnio: input.cicloAnio,
    respuestas: { ...input.respuestas },
    actualizadoEn: Date.now(),
    estadoSync: 'PENDIENTE_SINCRONIZAR',
  };

  borradoresMemoria.set(clave, borrador);
  await putBorradorIDB(borrador);
  return borrador;
}

export async function obtenerBorradorLegajoLocal(params: {
  ownerUserId?: number | null;
  usuarioId: number;
  plantillaId: number;
  cicloAnio: number;
}): Promise<BorradorLegajoLocal | null> {
  const clave = generarClaveBorradorLegajo(params);
  const mem = borradoresMemoria.get(clave);
  if (mem) return mem;

  const idbItem = await getBorradorIDB(clave);
  if (idbItem) {
    borradoresMemoria.set(clave, idbItem);
    return idbItem;
  }
  return null;
}

export async function listarBorradoresLegajoLocales(
  ownerUserId?: number | null,
): Promise<BorradorLegajoLocal[]> {
  const owner = resolverOwnerUserId(ownerUserId);
  const idbItems = await getAllBorradoresIDB();
  for (const item of idbItems) {
    const existing = borradoresMemoria.get(item.clave);
    if (!existing || item.actualizadoEn >= existing.actualizadoEn) {
      borradoresMemoria.set(item.clave, item);
    }
  }

  return Array.from(borradoresMemoria.values())
    // Sin sesión no hay dueño: no se muestra ningún borrador (antes se mostraban los de todos).
    .filter((b) => owner !== 0 && b.ownerUserId === owner)
    .sort((a, b) => b.actualizadoEn - a.actualizadoEn);
}

/**
 * Con `enviadoEn` (el `actualizadoEn` de lo que se envió) no se borra un borrador que se siguió
 * editando durante el envío: lo último que se escribió todavía no está en el servidor.
 */
export async function eliminarBorradorLegajoLocal(params: {
  ownerUserId?: number | null;
  usuarioId: number;
  plantillaId: number;
  cicloAnio: number;
  enviadoEn?: number;
}): Promise<void> {
  const clave = generarClaveBorradorLegajo(params);
  if (params.enviadoEn !== undefined) {
    const actual = borradoresMemoria.get(clave) ?? (await getBorradorIDB(clave));
    if (actual && actual.actualizadoEn > params.enviadoEn) return;
  }
  borradoresMemoria.delete(clave);
  await deleteBorradorIDB(clave);
}

export async function limpiarBorradoresLegajoLocales(): Promise<void> {
  borradoresMemoria.clear();
  await clearBorradoresIDB();
}

async function eliminarBorradoresQue(
  debeBorrarse: (b: BorradorLegajoLocal) => boolean,
): Promise<void> {
  const todos = new Map(borradoresMemoria);
  for (const b of await getAllBorradoresIDB()) {
    if (!todos.has(b.clave)) todos.set(b.clave, b);
  }
  for (const b of todos.values()) {
    if (!debeBorrarse(b)) continue;
    borradoresMemoria.delete(b.clave);
    await deleteBorradorIDB(b.clave);
  }
}

/**
 * Los legajos sin enviar tienen datos de salud: si quedaron de otra cuenta que no volvió a entrar
 * en este dispositivo, se borran a los 15 días (lo mismo que dura la copia sin conexión).
 */
export async function eliminarBorradoresAjenosVencidos(usuarioId: number): Promise<void> {
  const limite = Date.now() - DURACION_SIN_CONEXION_MS;
  await eliminarBorradoresQue((b) => b.ownerUserId !== usuarioId && b.actualizadoEn < limite);
}

let syncBorradoresEnCurso: Promise<{ sincronizados: number; fallidos: number }> | null = null;
let syncEnCursoSoloNuevos = false;

/** Si el servidor ya tiene ese legajo (cargado desde otro lado). Ante la duda, falla. */
async function existeEntregaEnServidor(b: BorradorLegajoLocal): Promise<boolean> {
  const res = await api.get(
    `/legajos/miembro/${b.usuarioId}/plantilla/${b.plantillaId}/precarga?cicloAnio=${b.cicloAnio}`,
  );
  if (res.headers?.['x-from-cache'] === 'true') throw new Error('Sin conexión');
  return Boolean(res.data?.ultimaEntrega);
}

/**
 * Envía los legajos guardados sin conexión. Con `soloNuevos` (envío automático) saltea los que ya
 * tienen una entrega en el servidor: pisarla sin preguntar podría borrar datos más nuevos o dejar
 * sin efecto una copia ya firmada. Esos quedan para que la persona los envíe o descarte a mano.
 */
export async function sincronizarBorradoresLegajoLocales(
  ownerUserId?: number | null,
  opciones: { soloNuevos?: boolean } = {},
): Promise<{ sincronizados: number; fallidos: number }> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Sin conexión a internet para sincronizar los borradores.');
  }
  while (syncBorradoresEnCurso) {
    // Un envío pedido a mano no puede darse por hecho con el automático, que saltea borradores.
    if (opciones.soloNuevos || !syncEnCursoSoloNuevos) return syncBorradoresEnCurso;
    await syncBorradoresEnCurso;
  }

  const ejecutar = async (): Promise<{ sincronizados: number; fallidos: number }> => {
    const genInicial = obtenerGeneracionCache();
    const duenioInicial =
      ownerUserId !== undefined ? ownerUserId : (useAuthStore.getState().usuario?.id ?? null);
    const pendientes = await listarBorradoresLegajoLocales(ownerUserId);
    let sincronizados = 0;
    let fallidos = 0;

    for (const b of pendientes) {
      if (opciones.soloNuevos && b.errorPermanente) continue;
      const usuarioActual = useAuthStore.getState().usuario?.id ?? null;
      if (obtenerGeneracionCache() !== genInicial || usuarioActual !== duenioInicial) {
        break;
      }
      try {
        if (opciones.soloNuevos && (await existeEntregaEnServidor(b))) continue;
        await api.post('/legajos/entregas', {
          usuarioId: b.usuarioId,
          plantillaId: b.plantillaId,
          cicloAnio: b.cicloAnio,
          respuestas: b.respuestas,
          finalizarParaFirma: false,
          actualizarDatosFijos: true,
        });
        if (
          obtenerGeneracionCache() === genInicial &&
          (useAuthStore.getState().usuario?.id ?? null) === duenioInicial
        ) {
          await eliminarBorradorLegajoLocal({
            ownerUserId: b.ownerUserId,
            usuarioId: b.usuarioId,
            plantillaId: b.plantillaId,
            cicloAnio: b.cicloAnio,
            enviadoEn: b.actualizadoEn,
          });
        }
        sincronizados += 1;
      } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (status === 400 || status === 403 || status === 404) {
          const marcado: BorradorLegajoLocal = {
            ...b,
            errorPermanente: `Rechazado por el servidor (HTTP ${status})`,
          };
          borradoresMemoria.set(b.clave, marcado);
          await putBorradorIDB(marcado);
        }
        fallidos += 1;
      }
    }

    return { sincronizados, fallidos };
  };

  syncEnCursoSoloNuevos = Boolean(opciones.soloNuevos);
  syncBorradoresEnCurso = ejecutar().finally(() => {
    syncBorradoresEnCurso = null;
  });
  return syncBorradoresEnCurso;
}

export function obtenerClaveSyncCampamento(usuarioId?: number | null): string {
  const idResuelto = usuarioId ?? useAuthStore.getState().usuario?.id ?? 'anon';
  return `${PREFIJO_SYNC_CAMPAMENTO}${idResuelto}`;
}

export function obtenerUltimoSyncCampamento(
  usuarioId?: number | null,
): CampamentoSyncResumen | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(obtenerClaveSyncCampamento(usuarioId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CampamentoSyncResumen>;
    if (typeof parsed.sincronizadoEn !== 'number' || !Number.isFinite(parsed.sincronizadoEn)) {
      return null;
    }
    return {
      sincronizadoEn: parsed.sincronizadoEn,
      totalMiembros: Number(parsed.totalMiembros || 0),
      totalEntregas: Number(parsed.totalEntregas || 0),
      totalPlantillas: Number(parsed.totalPlantillas || 0),
      ...(parsed.totalCampamentos !== undefined
        ? { totalCampamentos: Number(parsed.totalCampamentos || 0) }
        : {}),
      ...(parsed.totalDocumentosOffline !== undefined
        ? { totalDocumentosOffline: Number(parsed.totalDocumentosOffline || 0) }
        : {}),
    };
  } catch {
    return null;
  }
}

export function limpiarSyncCampamento(usuarioId?: number | null): void {
  if (typeof localStorage === 'undefined') return;
  try {
    if (usuarioId !== undefined) {
      localStorage.removeItem(obtenerClaveSyncCampamento(usuarioId));
      return;
    }
    const claves: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIJO_SYNC_CAMPAMENTO)) {
        claves.push(k);
      }
    }
    for (const k of claves) {
      localStorage.removeItem(k);
    }
  } catch {
    // Ignorar si localStorage no está disponible
  }
}

export async function purgarCampamentoOffline(): Promise<void> {
  limpiarSyncCampamento();
  await limpiarBorradoresLegajoLocales();
}

// Al terminar la sesión se borra la copia sin conexión, pero los legajos sin enviar solo se borran si
// la persona eligió "Cerrar sesión". Si la sesión venció sola (p. ej. al volver de un campamento) se
// conservan: nadie más los ve, porque se listan por cuenta, y se envían cuando vuelve a entrar.
const usuarioInicialId = useAuthStore.getState().usuario?.id ?? null;
if (usuarioInicialId !== null) void eliminarBorradoresAjenosVencidos(usuarioInicialId);
useAuthStore.subscribe((state, previo) => {
  const usuarioId = state.usuario?.id ?? null;
  const previoId = previo.usuario?.id ?? null;
  if (!state.autenticado || (previoId !== null && usuarioId !== previoId)) {
    limpiarSyncCampamento();
  }
  if (usuarioId !== null && usuarioId !== previoId) {
    void eliminarBorradoresAjenosVencidos(usuarioId);
  }
  if (state.ultimoLogout && state.ultimoLogout !== previo.ultimoLogout) {
    const { usuarioId: salioId } = state.ultimoLogout;
    void eliminarBorradoresQue((b) => b.ownerUserId === salioId);
  }
});

async function descargarTodosLosMiembros(): Promise<any[]> {
  const porPagina = 200;
  const primera = await api.get(`/miembros?pagina=1&porPagina=${porPagina}&incluirInactivos=true`);
  const primerosItems: any[] = Array.isArray(primera.data?.items) ? primera.data.items : [];
  const total = Number(primera.data?.total ?? primerosItems.length);
  const totalPaginas = Math.ceil(total / porPagina);

  if (totalPaginas <= 1) {
    return primerosItems;
  }

  const resto = await Promise.all(
    Array.from({ length: totalPaginas - 1 }, (_, idx) =>
      api.get(`/miembros?pagina=${idx + 2}&porPagina=${porPagina}&incluirInactivos=true`),
    ),
  );

  const acumulados = [...primerosItems];
  for (const res of resto) {
    if (Array.isArray(res.data?.items)) {
      acumulados.push(...res.data.items);
    }
  }
  return acumulados;
}

export async function sincronizarParaCampamento(
  opciones: SincronizarCampamentoOpciones = {},
): Promise<CampamentoSyncResumen> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(
      'Necesitás conexión a internet para guardar los datos en este dispositivo.',
    );
  }

  const { usuarioId, onProgreso } = opciones;
  const duenioSyncId = usuarioId ?? useAuthStore.getState().usuario?.id ?? null;
  const ciclo = obtenerCicloAnioActual();
  // Si se cierra sesión durante la descarga, lo que llegue después no se guarda.
  const SIN_CONEXION = { duracionMs: DURACION_SIN_CONEXION_MS, generacion: obtenerGeneracionCache() };

  onProgreso?.('Descargando padrón de miembros…', 15);
  const todosLosMiembros = await descargarTodosLosMiembros();
  guardarEnCache('/miembros', undefined, {
    items: todosLosMiembros,
    total: todosLosMiembros.length,
  }, SIN_CONEXION);

  onProgreso?.('Descargando fichas médicas y legajos…', 55);
  const resEntregas = await api
    .get(`/legajos/entregas?cicloAnio=${ciclo}`)
    .catch(() => ({ data: [] }));
  const entregas: any[] = Array.isArray(resEntregas.data) ? resEntregas.data : [];
  if (entregas.length > 0) {
    guardarEnCache('/legajos/entregas', undefined, entregas, SIN_CONEXION);
  }

  onProgreso?.('Descargando plantillas y organización…', 80);
  const [resPlantillas, resPlantillasCiclo, resUnidades, resRamas, resCandidatos] =
    await Promise.all([
      api.get('/legajos/plantillas').catch(() => ({ data: [] })),
      api.get(`/legajos/plantillas?cicloAnio=${ciclo}`).catch(() => ({ data: [] })),
      api.get('/organizacion/unidades').catch(() => ({ data: [] })),
      api.get('/organizacion/ramas').catch(() => ({ data: [] })),
      api.get('/pases/candidatos').catch(() => ({ data: [] })),
    ]);

  const plantillasTodas: any[] = Array.isArray(resPlantillas.data) ? resPlantillas.data : [];
  const plantillasCiclo: any[] = Array.isArray(resPlantillasCiclo.data)
    ? resPlantillasCiclo.data
    : [];
  const plantillas = plantillasTodas.length > 0 ? plantillasTodas : plantillasCiclo;
  if (plantillas.length > 0) {
    guardarEnCache('/legajos/plantillas', undefined, plantillas, SIN_CONEXION);
    guardarEnCache(
      `/legajos/plantillas?cicloAnio=${ciclo}`,
      undefined,
      plantillasCiclo.length > 0 ? plantillasCiclo : plantillasDelCicloMasReciente(plantillas),
      SIN_CONEXION,
    );
  }
  if (Array.isArray(resUnidades.data) && resUnidades.data.length > 0) {
    guardarEnCache('/organizacion/unidades', undefined, resUnidades.data, SIN_CONEXION);
  }
  if (Array.isArray(resRamas.data) && resRamas.data.length > 0) {
    guardarEnCache('/organizacion/ramas', undefined, resRamas.data, SIN_CONEXION);
  }
  if (Array.isArray(resCandidatos.data)) {
    guardarEnCache('/pases/candidatos', undefined, resCandidatos.data, SIN_CONEXION);
  }

  // Planillas de asistencia: se guardan al recibirlas (15 días). Quien no toma asistencia no tiene secciones.
  onProgreso?.('Descargando asistencia…', 86);
  const secciones = await obtenerUnidadesAsistencia().catch(() => []);
  const hoyMs = Date.parse(`${hoyArgentinaIso()}T00:00:00Z`);
  const isoHace = (dias: number) => new Date(hoyMs - dias * 86_400_000).toISOString().slice(0, 10);
  await Promise.allSettled(
    secciones
      .filter((u) => u.miembros !== 0)
      .map((u) => obtenerGrillaAsistencia(u.id, isoHace(56), isoHace(0))),
  );

  // Campamentos activos, calendario próximo, avisos y biblioteca destacada offline.
  onProgreso?.('Descargando campamentos, calendario y avisos…', 92);
  const hoyIso = hoyArgentinaIso();
  const desdeCal = `${hoyIso.slice(0, 7)}-01`;
  const hastaCal = isoHace(-35);
  const [resCampMios, resCampTodos, resCalendario, resAvisos, resBiblioteca, resCredencial] =
    await Promise.all([
      api.get('/campamentos/mios').catch(() => null),
      api.get(`/campamentos?cicloAnio=${ciclo}&incluirPosteriores=true`).catch(() => null),
      api.get(`/calendario?desde=${desdeCal}&hasta=${hastaCal}`).catch(() => null),
      api.get('/avisos/bandeja?porPagina=50').catch(() => null),
      api.get<RecursoBibliotecaItem[]>('/biblioteca').catch(() => null),
      api.get('/miembros/mi-credencial').catch(() => null),
    ]);

  if (resCredencial?.data) {
    guardarEnCache('/miembros/mi-credencial', undefined, resCredencial.data, SIN_CONEXION);
  }

  let totalCampamentos = 0;
  if (resCampMios && resCampMios.data !== undefined) {
    guardarEnCache('/campamentos/mios', undefined, resCampMios.data, SIN_CONEXION);
    if (Array.isArray(resCampMios.data)) totalCampamentos = resCampMios.data.length;
  }
  if (resCampTodos && Array.isArray(resCampTodos.data)) {
    guardarEnCache('/campamentos', undefined, resCampTodos.data, SIN_CONEXION);
    totalCampamentos = Math.max(totalCampamentos, resCampTodos.data.length);
    const activos = resCampTodos.data
      .filter(
        (c: { id?: number; estado?: string }) =>
          (c?.estado === 'PUBLICADO' || c?.estado === 'CERRADO') && typeof c?.id === 'number',
      )
      .slice(0, 6);
    await Promise.allSettled(
      activos.map(async (c: { id: number }) => {
        const det = await api.get(`/campamentos/${c.id}`).catch(() => null);
        if (det?.data) {
          guardarEnCache(`/campamentos/${c.id}`, undefined, det.data, SIN_CONEXION);
        }
      }),
    );
  }
  if (resCalendario?.data !== undefined) {
    guardarEnCache('/calendario', undefined, resCalendario.data, SIN_CONEXION);
  }
  if (resAvisos?.data !== undefined) {
    guardarEnCache('/avisos/bandeja', undefined, resAvisos.data, SIN_CONEXION);
  }

  let totalDocumentosOffline = 0;
  if (resBiblioteca && Array.isArray(resBiblioteca.data)) {
    guardarEnCache('/biblioteca', undefined, resBiblioteca.data, SIN_CONEXION);
    const destacados = resBiblioteca.data
      .filter((r) => r.destacadoOffline && r.tipo === 'ARCHIVO' && r.archivo)
      .slice(0, 15);
    if (destacados.length > 0) {
      onProgreso?.('Descargando documentos destacados sin conexión…', 96);
      for (let i = 0; i < destacados.length; i += 3) {
        const tanda = destacados.slice(i, i + 3);
        const resTanda = await Promise.allSettled(
          tanda.map((r) =>
            guardarRecursoEnCacheOffline(r.id, r.archivo!.mimeType, r.archivo!.id),
          ),
        );
        totalDocumentosOffline += resTanda.filter((x) => x.status === 'fulfilled').length;
      }
    }
  }

  const resumen: CampamentoSyncResumen = {
    sincronizadoEn: Date.now(),
    totalMiembros: todosLosMiembros.length,
    totalEntregas: entregas.length,
    totalPlantillas: plantillas.length,
    totalCampamentos,
    totalDocumentosOffline,
  };

  try {
    if (
      typeof localStorage !== 'undefined' &&
      obtenerGeneracionCache() === SIN_CONEXION.generacion &&
      (useAuthStore.getState().usuario?.id ?? null) === duenioSyncId
    ) {
      localStorage.setItem(obtenerClaveSyncCampamento(duenioSyncId), JSON.stringify(resumen));
    }
  } catch {
    // Ignorar errores de cuota al guardar metadata de sincronización
  }

  onProgreso?.('Datos listos para usar sin señal', 100);
  return resumen;
}
