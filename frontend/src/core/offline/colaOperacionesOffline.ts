import { create } from 'zustand';
import { api } from '../../api/client';
import { CABECERA_IDEMPOTENCIA, generarClaveOperacion } from '../../api/operacionUnica';
import { esErrorOffline, traducirErrorAmigable } from '../../lib/formatters';
import { DURACION_SIN_CONEXION_MS } from '../../lib/offlineCache';
import {
  registrarCheckinCampamento,
  registrarRetiroCampamento,
} from '../../services/campamentos.service';
import { useAuthStore } from '../../store/authStore';

export type OperacionOfflineTipo =
  | 'CAMPAMENTO_CHECKIN'
  | 'CAMPAMENTO_RETIRO'
  | 'NOTA_MIEMBRO'
  | 'GASTO_EFECTIVO';

export interface OperacionOfflineItem {
  id: string;
  claveUnica?: string;
  claveIdempotencia?: string;
  ownerUserId: number;
  tipo: OperacionOfflineTipo;
  etiqueta: string;
  payload: Record<string, unknown>;
  creadoEn: number;
  errorRechazo?: string;
}

const IDB_NAME = 'scout_operaciones_offline_db';
const IDB_STORE = 'operaciones';

export const useColaOperacionesOfflineStore = create<{ items: OperacionOfflineItem[] }>(() => ({
  items: [],
}));

function abrirIDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(IDB_STORE)) {
          req.result.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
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

async function enIDB<T>(
  modo: IDBTransactionMode,
  operar: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<{ ok: boolean; resultado?: T }> {
  if (typeof indexedDB === 'undefined') return { ok: false };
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

const sesionActual = () => useAuthStore.getState().usuario?.id ?? null;

function generarId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

// Carga inicial best-effort desde IndexedDB (no falla en entorno Node).
const cargaInicial: Promise<void> = (async () => {
  const { resultado } = await enIDB(
    'readonly',
    (s) => s.getAll() as IDBRequest<OperacionOfflineItem[]>,
  );
  if (!resultado?.length) return;
  const propio = sesionActual();
  const limite = Date.now() - DURACION_SIN_CONEXION_MS;
  const vencidos = resultado.filter((p) => p.ownerUserId !== propio && p.creadoEn < limite);
  const enMemoria = new Set(useColaOperacionesOfflineStore.getState().items.map((p) => p.id));
  useColaOperacionesOfflineStore.setState(({ items }) => ({
    items: [...items, ...resultado.filter((p) => !vencidos.includes(p) && !enMemoria.has(p.id))],
  }));
  for (const p of vencidos) await enIDB('readwrite', (s) => s.delete(p.id));
})();

export async function encolarOperacionOffline(input: {
  tipo: OperacionOfflineTipo;
  etiqueta: string;
  payload: Record<string, unknown>;
  claveUnica?: string;
  ownerUserId?: number;
}): Promise<OperacionOfflineItem | null> {
  await cargaInicial;
  const ownerUserId = input.ownerUserId ?? sesionActual();
  if (ownerUserId === null) return null;

  const actuales = useColaOperacionesOfflineStore.getState().items;
  const duplicados = input.claveUnica
    ? actuales.filter(
        (x) => x.ownerUserId === ownerUserId && x.claveUnica === input.claveUnica,
      )
    : [];

  const item: OperacionOfflineItem = {
    id: generarId(),
    ...(input.claveUnica ? { claveUnica: input.claveUnica } : {}),
    ...(input.tipo === 'GASTO_EFECTIVO' ? { claveIdempotencia: generarClaveOperacion() } : {}),
    ownerUserId,
    tipo: input.tipo,
    etiqueta: input.etiqueta,
    payload: input.payload,
    creadoEn: Date.now(),
  };

  useColaOperacionesOfflineStore.setState(({ items }) => ({
    items: [
      ...items.filter((x) => !duplicados.some((d) => d.id === x.id)),
      item,
    ],
  }));

  for (const d of duplicados) {
    await enIDB('readwrite', (s) => s.delete(d.id));
  }
  await enIDB('readwrite', (s) => s.put(item));
  return item;
}

export async function descartarOperacionOffline(id: string): Promise<void> {
  useColaOperacionesOfflineStore.setState(({ items }) => ({
    items: items.filter((x) => x.id !== id),
  }));
  await enIDB('readwrite', (s) => s.delete(id));
}

export async function purgarOperacionesOfflineDeUsuario(usuarioId: number): Promise<void> {
  const delUsuario = useColaOperacionesOfflineStore
    .getState()
    .items.filter((x) => x.ownerUserId === usuarioId);
  useColaOperacionesOfflineStore.setState(({ items }) => ({
    items: items.filter((x) => x.ownerUserId !== usuarioId),
  }));
  for (const x of delUsuario) {
    await enIDB('readwrite', (s) => s.delete(x.id));
  }
}

async function ejecutarPorDefecto(item: OperacionOfflineItem): Promise<void> {
  const p = item.payload;
  switch (item.tipo) {
    case 'CAMPAMENTO_CHECKIN': {
      await registrarCheckinCampamento(
        Number(p.campamentoId),
        Number(p.usuarioId),
        Boolean(p.presente),
      );
      return;
    }
    case 'CAMPAMENTO_RETIRO': {
      await registrarRetiroCampamento(Number(p.campamentoId), Number(p.usuarioId), {
        retirado: Boolean(p.retirado),
        responsableNombre: (p.responsableNombre as string | null | undefined) ?? undefined,
        responsableDni: (p.responsableDni as string | null | undefined) ?? undefined,
        responsableVinculo: (p.responsableVinculo as string | null | undefined) ?? undefined,
        verificadoAutorizado: Boolean(p.verificadoAutorizado),
      });
      return;
    }
    case 'NOTA_MIEMBRO': {
      await api.post(`/miembros/${Number(p.miembroId)}/notas`, {
        contenido: String(p.contenido ?? ''),
      });
      return;
    }
    case 'GASTO_EFECTIVO': {
      await api.post(
        '/tesoreria/gastos',
        p,
        item.claveIdempotencia
          ? { headers: { [CABECERA_IDEMPOTENCIA]: item.claveIdempotencia } }
          : undefined,
      );
      return;
    }
  }
}

let sincronizando = false;

export async function sincronizarColaOperacionesOffline(opciones?: {
  ejecutor?: (item: OperacionOfflineItem) => Promise<void>;
  alEnviar?: (tipos: OperacionOfflineTipo[]) => void | Promise<void>;
  ownerUserId?: number;
}): Promise<{ enviados: number; pendientes: number; conError: number }> {
  await cargaInicial;
  if (sincronizando) return { enviados: 0, pendientes: 0, conError: 0 };
  const ownerUserId = opciones?.ownerUserId ?? sesionActual();
  if (ownerUserId === null) return { enviados: 0, pendientes: 0, conError: 0 };

  const cola = useColaOperacionesOfflineStore
    .getState()
    .items.filter((x) => x.ownerUserId === ownerUserId && !x.errorRechazo)
    .sort((a, b) => a.creadoEn - b.creadoEn);

  if (cola.length === 0) return { enviados: 0, pendientes: 0, conError: 0 };

  sincronizando = true;
  const ejecutor = opciones?.ejecutor ?? ejecutarPorDefecto;
  let enviados = 0;
  let pendientes = 0;
  let conError = 0;
  const tiposEnviados = new Set<OperacionOfflineTipo>();

  try {
    for (const item of cola) {
      if (opciones?.ownerUserId === undefined && sesionActual() !== ownerUserId) {
        break;
      }
      try {
        await ejecutor(item);
        await descartarOperacionOffline(item.id);
        enviados += 1;
        tiposEnviados.add(item.tipo);
      } catch (err: unknown) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        if (
          esErrorOffline(err) ||
          status === 401 ||
          status === 408 ||
          status === 429 ||
          (typeof status === 'number' && status >= 500)
        ) {
          pendientes += 1;
          continue;
        }
        const mensaje = traducirErrorAmigable(err, 'El servidor rechazó este cambio.');
        const actualizado: OperacionOfflineItem = { ...item, errorRechazo: mensaje };
        useColaOperacionesOfflineStore.setState(({ items }) => ({
          items: items.map((x) => (x.id === item.id ? actualizado : x)),
        }));
        await enIDB('readwrite', (s) => s.put(actualizado));
        conError += 1;
      }
    }

    if (enviados > 0 && opciones?.alEnviar) {
      await opciones.alEnviar([...tiposEnviados]);
    }
  } finally {
    sincronizando = false;
  }

  return { enviados, pendientes, conError };
}

export function limpiarColaOfflineParaTests(): void {
  useColaOperacionesOfflineStore.setState({ items: [] });
}

useAuthStore.subscribe((state, previo) => {
  if (state.ultimoLogout && state.ultimoLogout !== previo.ultimoLogout) {
    void purgarOperacionesOfflineDeUsuario(state.ultimoLogout.usuarioId);
  }
});
