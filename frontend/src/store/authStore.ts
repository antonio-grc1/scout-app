import { create } from 'zustand';
import { api, olvidarPeticionesEnVuelo, setOnAuthError, setOnRequirePasswordChange } from '../api/client';
import { establecerDuenioCache, limpiarCacheApi } from '../lib/offlineCache';
import { limpiarCacheBiblioteca } from '../services/biblioteca.service';
import { obtenerSuscripcionPushActual, leerSuscripcionPushActual } from '../lib/webPush';
import { desuscribirPushAviso, suscribirPushAviso } from '../services/avisos.service';
import type { TipoUnidad } from '../types/miembro';

/** Tope de espera al cerrar sesión: sin respuesta del servidor, se cierra igual en el dispositivo. */
const LOGOUT_TIMEOUT_MS = 6000;
const DESUSCRIBIR_TIMEOUT_MS = 2000;
let logoutEnCurso: Promise<void> | null = null;
let logoutTodosEnCurso: Promise<void> | null = null;
let salirCuentaEnCurso: Promise<{ cambioASiguiente: boolean }> | null = null;

async function desuscribirPushBestEffort(signal?: AbortSignal): Promise<void> {
  const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (sinConexion) return;
  try {
    const sub = await obtenerSuscripcionPushActual();
    if (signal?.aborted || !sub) return;
    const corte = new AbortController();
    const tope = setTimeout(() => corte.abort(), DESUSCRIBIR_TIMEOUT_MS);
    try {
      await desuscribirPushAviso(sub.endpoint, { signal: corte.signal });
    } finally {
      clearTimeout(tope);
    }
  } catch {
    // Best effort: una suscripción huérfana se limpia sola al fallar el próximo envío.
  }
}

/**
 * Cierra la sesión en el servidor mientras la cookie todavía es de quien sale. Se espera antes de
 * limpiar la sesión local y volver al login: si corría en segundo plano y otra persona entraba
 * enseguida en el mismo dispositivo, el /auth/logout atrasado viajaba con la cookie nueva y le
 * cerraba la sesión a esa otra persona.
 */
async function cerrarSesionEnServidor(): Promise<void> {
  const controlador = new AbortController();
  let cancelado = false;

  const tareas = (async () => {
    await desuscribirPushBestEffort(controlador.signal);
    if (cancelado) return;
    await api.post('/auth/logout', undefined, { signal: controlador.signal }).catch(() => {});
  })();
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    tareas,
    new Promise<void>((resolve) => {
      temporizador = setTimeout(() => {
        cancelado = true;
        controlador.abort();
        resolve();
      }, LOGOUT_TIMEOUT_MS);
    }),
  ]);
  clearTimeout(temporizador);
}

/** Borra todo lo que la sesión dejó en el dispositivo: caché de la API, GET en vuelo y biblioteca. */
function limpiarDatosLocalesDeSesion(): void {
  limpiarCacheApi();
  olvidarPeticionesEnVuelo();
  void limpiarCacheBiblioteca();
}

// localStorage puede estar bloqueado (Safari privado, cookies deshabilitadas): nunca debe romper la app.
const almacen = {
  getItem: (k: string): string | null => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k: string, v: string): void => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* sin persistencia */
    }
  },
  removeItem: (k: string): void => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* sin persistencia */
    }
  },
};

function safeJsonParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export interface AsignacionUsuario {
  unidadId: number;
  unidadNombre: string;
  rolId?: number;
  rol: string;
  tipoMiembro?: string;
  requiereRama?: boolean;
  tipoUnidad?: TipoUnidad;
  alcance: 'PROPIO' | 'UNIDAD' | 'GLOBAL';
  esPrincipal?: boolean;
  permisos: string[];
  permisosAlcance?: Record<string, 'PROPIO' | 'UNIDAD' | 'GLOBAL'>;
}

export interface UsuarioSesion {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  tipoMiembro?: 'PROTAGONISTA' | 'EDUCADOR' | string;
  fotoArchivoId?: number | null;
}

export interface CuentaGuardadaResumen {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  fotoArchivoId: number | null;
  rolPrincipal: string;
  unidadPrincipal: string | null;
  activa: boolean;
}

function normalizarListaPermisos(permiso: string | readonly string[]): readonly string[] {
  return typeof permiso === 'string' ? [permiso] : permiso;
}

export function clavesQueSatisfacenPermisoUI(
  permisosAsignacion: readonly string[],
  requerido: string,
): string[] {
  if (!Array.isArray(permisosAsignacion)) return [];
  const res: string[] = [];
  if (permisosAsignacion.includes(requerido)) res.push(requerido);
  if (requerido.endsWith('.ver')) {
    const base = requerido.slice(0, -4);
    const editClave = `${base}.editar`;
    if (permisosAsignacion.includes(editClave)) res.push(editClave);
    if (
      requerido === 'cobranzas.ver' ||
      requerido === 'planes.ver' ||
      requerido === 'eventos.ver'
    ) {
      if (permisosAsignacion.includes('caja.editar')) res.push('caja.editar');
    }
    if (requerido === 'roles.ver') {
      if (permisosAsignacion.includes('organizacion.ver')) res.push('organizacion.ver');
      if (permisosAsignacion.includes('organizacion.editar')) res.push('organizacion.editar');
    }
    if (requerido === 'organizacion.ver') {
      if (permisosAsignacion.includes('roles.ver')) res.push('roles.ver');
      if (permisosAsignacion.includes('roles.editar')) res.push('roles.editar');
    }
  }
  return res;
}

export function asignacionOtorgaPermisoUI(
  permisosAsignacion: readonly string[],
  requerido: string,
): boolean {
  return clavesQueSatisfacenPermisoUI(permisosAsignacion, requerido).length > 0;
}

const PESO_ALCANCE_STORE: Record<'PROPIO' | 'UNIDAD' | 'GLOBAL', number> = {
  PROPIO: 1,
  UNIDAD: 2,
  GLOBAL: 3,
};

export function obtenerAlcancePermisoEnAsignacionUI(
  asig: {
    alcance: 'PROPIO' | 'UNIDAD' | 'GLOBAL';
    permisos?: readonly string[];
    permisosAlcance?: Record<string, 'PROPIO' | 'UNIDAD' | 'GLOBAL'>;
  },
  requerido: string,
): 'PROPIO' | 'UNIDAD' | 'GLOBAL' | null {
  const claves = clavesQueSatisfacenPermisoUI(asig.permisos ?? [], requerido);
  if (claves.length === 0) return null;
  let mejor: 'PROPIO' | 'UNIDAD' | 'GLOBAL' = 'PROPIO';
  let mejorPeso = 0;
  for (const c of claves) {
    const alc = asig.permisosAlcance?.[c] ?? asig.alcance;
    const peso = PESO_ALCANCE_STORE[alc] ?? 1;
    if (peso > mejorPeso) {
      mejor = alc;
      mejorPeso = peso;
    }
  }
  return mejor;
}

interface AuthState {
  autenticado: boolean;
  usuario: UsuarioSesion | null;
  requiereCambioClave: boolean;
  asignaciones: AsignacionUsuario[];
  cuentasGuardadas: CuentaGuardadaResumen[];
  setSesion: (data: {
    usuario: UsuarioSesion;
    requiereCambioClave: boolean;
    asignaciones: AsignacionUsuario[];
    accessToken?: string;
  }) => void;
  setRequiereCambioClave: (val: boolean) => void;
  refrescarSesionDesdeServidor: () => Promise<void>;
  limpiarSesionLocal: () => void;
  /** Multi-cuenta por navegador (cookies HttpOnly). */
  cargarCuentasGuardadas: () => Promise<CuentaGuardadaResumen[]>;
  agregarCuenta: (dni: string, password: string) => Promise<void>;
  cambiarCuenta: (usuarioId: number) => Promise<void>;
  quitarCuenta: (usuarioId: number) => Promise<{ sinCuentas?: boolean; cambioASiguiente?: boolean }>;
  salirDeEstaCuenta: () => Promise<{ cambioASiguiente: boolean }>;
  /**
   * Último "Cerrar sesión" pedido por la persona. Distingue la salida voluntaria (se borra todo lo
   * suyo del dispositivo) de una sesión vencida (los legajos sin enviar se conservan).
   */
  ultimoLogout: { usuarioId: number } | null;
  /** Cierra la sesión en el servidor y recién después limpia la local (ver comentario en la implementación). */
  logout: () => Promise<void>;
  /** Revoca la sesión de esta cuenta en todos los dispositivos y navegadores. */
  cerrarSesionEnTodosLosDispositivos: () => Promise<void>;
  // Helpers de alcance y capacidades
  tieneGlobal: () => boolean;
  tieneUnidad: () => boolean;
  tienePropio: () => boolean;
  tienePermiso: (permiso: string) => boolean;
  tienePermisoGlobal: (permiso: string | readonly string[]) => boolean;
  tienePermisoUnidadOGlobal: (permiso: string | readonly string[]) => boolean;
  obtenerUnidadesConPermiso: (permiso: string | readonly string[]) => number[];
  puedeVerPadron: () => boolean;
  puedeAccederPanelGestion: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => {
  almacen.removeItem('scout_token');
  const savedUser = almacen.getItem('scout_user');
  const savedAsignaciones = almacen.getItem('scout_asignaciones');
  const savedCambioClave = almacen.getItem('scout_cambio_clave');
  const initialUser = safeJsonParse<UsuarioSesion | null>(savedUser, null);
  establecerDuenioCache(initialUser?.id);

  return {
    autenticado: initialUser !== null,
    usuario: initialUser,
    requiereCambioClave: savedCambioClave === 'true',
    asignaciones: safeJsonParse<AsignacionUsuario[]>(savedAsignaciones, []),
    cuentasGuardadas: [],
    ultimoLogout: null,

    setSesion: ({ usuario, requiereCambioClave, asignaciones }) => {
      const prev = get();
      const prevUsuario = prev.usuario;
      if (!prev.autenticado || (prevUsuario && prevUsuario.id !== usuario.id)) {
        limpiarDatosLocalesDeSesion();
      }
      establecerDuenioCache(usuario.id);
      // Recién entra (o terminó de cambiar la clave): si el dispositivo ya tenía las alertas
      // activadas, se asocian a este usuario sin que tenga que volver a activarlas.
      const entraAhora =
        !prev.autenticado || prevUsuario?.id !== usuario.id || prev.requiereCambioClave;
      if (entraAhora && !requiereCambioClave) {
        void (async () => {
          try {
            const suscripcion = await leerSuscripcionPushActual();
            if (suscripcion) await suscribirPushAviso(suscripcion);
          } catch {
            // Best effort: si falla, la persona puede activarlas desde la app.
          }
        })();
      } else if (prevUsuario && prevUsuario.id !== usuario.id && requiereCambioClave) {
        // Si cambia a una cuenta que debe cambiar la clave, desvincular el push de la cuenta anterior.
        void desuscribirPushBestEffort();
      }
      almacen.removeItem('scout_token');
      almacen.setItem('scout_user', JSON.stringify(usuario));
      almacen.setItem('scout_asignaciones', JSON.stringify(asignaciones));
      almacen.setItem('scout_cambio_clave', String(requiereCambioClave));
      set({
        autenticado: true,
        usuario,
        requiereCambioClave,
        asignaciones,
      });
    },

    setRequiereCambioClave: (val) => {
      almacen.setItem('scout_cambio_clave', String(val));
      set({ requiereCambioClave: val });
    },

    refrescarSesionDesdeServidor: async () => {
      if (!get().autenticado) return;
      const usuarioIdAlPedir = get().usuario?.id ?? null;
      try {
        const res = await api.get('/auth/me');
        if (res.headers?.['x-from-cache'] === 'true') {
          return;
        }
        // Si mientras volvía la respuesta se cerró sesión o entró otra cuenta, la respuesta es
        // vieja: aplicarla volvía a loguear a la cuenta anterior.
        if (!get().autenticado || (get().usuario?.id ?? null) !== usuarioIdAlPedir) {
          return;
        }
        const data = res.data;
        if (data?.usuario && Array.isArray(data?.asignaciones)) {
          const cambioClave =
            data.requiereCambioClave === undefined
              ? get().requiereCambioClave
              : Boolean(data.requiereCambioClave);
          // Si nada cambió, no crear objetos nuevos: las vistas dependen de usuario/asignaciones
          // y cada foco de ventana disparaba recargas completas (p. ej. Inicio) sin motivo.
          const actual = get();
          if (
            cambioClave === actual.requiereCambioClave &&
            JSON.stringify(data.usuario) === JSON.stringify(actual.usuario) &&
            JSON.stringify(data.asignaciones) === JSON.stringify(actual.asignaciones)
          ) {
            return;
          }
          get().setSesion({
            usuario: data.usuario,
            requiereCambioClave: cambioClave,
            asignaciones: data.asignaciones,
          });
        }
      } catch {
        // Ignorar errores transitorios de red
      }
    },

    limpiarSesionLocal: () => {
      limpiarDatosLocalesDeSesion();
      establecerDuenioCache(null);
      almacen.removeItem('scout_token');
      almacen.removeItem('scout_user');
      almacen.removeItem('scout_asignaciones');
      almacen.removeItem('scout_cambio_clave');
      set({
        autenticado: false,
        usuario: null,
        requiereCambioClave: false,
        asignaciones: [],
        cuentasGuardadas: [],
      });
    },

    cargarCuentasGuardadas: async () => {
      if (!get().autenticado) return [];
      const sinConexion = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (sinConexion) return get().cuentasGuardadas;
      try {
        const res = await api.get<{ cuentas?: CuentaGuardadaResumen[] }>('/auth/cuentas');
        const lista = Array.isArray(res.data?.cuentas) ? res.data.cuentas : [];
        set({ cuentasGuardadas: lista });
        return lista;
      } catch {
        return get().cuentasGuardadas;
      }
    },

    agregarCuenta: async (dni: string, password: string) => {
      const res = await api.post('/auth/cuentas/agregar', { dni, password });
      get().setSesion({
        usuario: res.data.usuario,
        requiereCambioClave: Boolean(res.data.requiereCambioClave),
        asignaciones: Array.isArray(res.data.asignaciones) ? res.data.asignaciones : [],
      });
      await get().cargarCuentasGuardadas();
    },

    cambiarCuenta: async (usuarioId: number) => {
      const res = await api.post('/auth/cuentas/cambiar', { usuarioId });
      get().setSesion({
        usuario: res.data.usuario,
        requiereCambioClave: Boolean(res.data.requiereCambioClave),
        asignaciones: Array.isArray(res.data.asignaciones) ? res.data.asignaciones : [],
      });
      await get().cargarCuentasGuardadas();
    },

    quitarCuenta: async (usuarioId: number) => {
      if (usuarioId === get().usuario?.id) {
        await desuscribirPushBestEffort();
      }
      const res = await api.post<{
        ok: boolean;
        sinCuentas?: boolean;
        sesion?: {
          usuario: UsuarioSesion;
          requiereCambioClave: boolean;
          asignaciones: AsignacionUsuario[];
        };
      }>('/auth/cuentas/quitar', { usuarioId });
      set({ ultimoLogout: { usuarioId } });
      if (res.data?.sesion?.usuario) {
        get().setSesion({
          usuario: res.data.sesion.usuario,
          requiereCambioClave: Boolean(res.data.sesion.requiereCambioClave),
          asignaciones: Array.isArray(res.data.sesion.asignaciones)
            ? res.data.sesion.asignaciones
            : [],
        });
        await get().cargarCuentasGuardadas();
        return { cambioASiguiente: true };
      }
      if (res.data?.sinCuentas) {
        get().limpiarSesionLocal();
        return { sinCuentas: true };
      }
      await get().cargarCuentasGuardadas();
      return {};
    },

    salirDeEstaCuenta: () => {
      if (salirCuentaEnCurso) return salirCuentaEnCurso;
      const usuarioId = get().usuario?.id;
      const tarea = (async (): Promise<{ cambioASiguiente: boolean }> => {
        try {
          await desuscribirPushBestEffort();
          const res = await api.post<{
            ok: boolean;
            sesion?: {
              usuario: UsuarioSesion;
              requiereCambioClave: boolean;
              asignaciones: AsignacionUsuario[];
            };
          }>('/auth/logout', { cambiarASiguiente: true });
          if (usuarioId !== undefined) set({ ultimoLogout: { usuarioId } });
          if (res.data?.sesion?.usuario) {
            get().setSesion({
              usuario: res.data.sesion.usuario,
              requiereCambioClave: Boolean(res.data.sesion.requiereCambioClave),
              asignaciones: Array.isArray(res.data.sesion.asignaciones)
                ? res.data.sesion.asignaciones
                : [],
            });
            await get().cargarCuentasGuardadas();
            return { cambioASiguiente: true };
          }
        } catch {
          // Si falla el servidor, igual limpiamos la sesión local.
        }
        get().limpiarSesionLocal();
        if (usuarioId !== undefined) set({ ultimoLogout: { usuarioId } });
        return { cambioASiguiente: false };
      })();
      salirCuentaEnCurso = tarea;
      const liberar = () => {
        if (salirCuentaEnCurso === tarea) salirCuentaEnCurso = null;
      };
      tarea.then(liberar, liberar);
      return tarea;
    },

    logout: () => {
      // Un solo cierre a la vez: un doble toque no dispara dos /auth/logout.
      if (logoutEnCurso) return logoutEnCurso;
      // Se toma ahora: si la sesión ya estaba vencida, un 401 durante el cierre borra el usuario.
      const usuarioId = get().usuario?.id;
      const cierre = (async () => {
        try {
          if (get().autenticado) await cerrarSesionEnServidor();
        } finally {
          get().limpiarSesionLocal();
          if (usuarioId !== undefined) set({ ultimoLogout: { usuarioId } });
        }
      })();
      logoutEnCurso = cierre;
      const liberar = () => {
        if (logoutEnCurso === cierre) logoutEnCurso = null;
      };
      cierre.then(liberar, liberar);
      return cierre;
    },

    cerrarSesionEnTodosLosDispositivos: () => {
      if (logoutTodosEnCurso) return logoutTodosEnCurso;
      const usuarioId = get().usuario?.id;
      const cierre = (async () => {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          throw new Error(
            'Necesitás conexión a internet para cerrar la sesión en todos los dispositivos.',
          );
        }
        await desuscribirPushBestEffort();
        await api.post('/auth/logout', { todosLosDispositivos: true });
        get().limpiarSesionLocal();
        if (usuarioId !== undefined) set({ ultimoLogout: { usuarioId } });
      })();
      logoutTodosEnCurso = cierre;
      const liberar = () => {
        if (logoutTodosEnCurso === cierre) logoutTodosEnCurso = null;
      };
      cierre.then(liberar, liberar);
      return cierre;
    },

    tieneGlobal: () => {
      return get().asignaciones.some(
        (a) =>
          a.alcance === 'GLOBAL' ||
          Object.values(a.permisosAlcance ?? {}).includes('GLOBAL'),
      );
    },

    tieneUnidad: () => {
      return get().asignaciones.some(
        (a) =>
          a.alcance === 'UNIDAD' ||
          Object.values(a.permisosAlcance ?? {}).includes('UNIDAD'),
      );
    },

    tienePropio: () => {
      return get().asignaciones.length > 0;
    },

    tienePermiso: (permiso: string) => {
      return get().asignaciones.some((a) => asignacionOtorgaPermisoUI(a.permisos, permiso));
    },

    tienePermisoGlobal: (permiso: string | readonly string[]) => {
      const lista = normalizarListaPermisos(permiso);
      return get().asignaciones.some((a) =>
        lista.some((p) => obtenerAlcancePermisoEnAsignacionUI(a, p) === 'GLOBAL'),
      );
    },

    tienePermisoUnidadOGlobal: (permiso: string | readonly string[]) => {
      const lista = normalizarListaPermisos(permiso);
      return get().asignaciones.some((a) =>
        lista.some((p) => {
          const alc = obtenerAlcancePermisoEnAsignacionUI(a, p);
          return alc === 'GLOBAL' || alc === 'UNIDAD';
        }),
      );
    },

    obtenerUnidadesConPermiso: (permiso: string | readonly string[]) => {
      const lista = normalizarListaPermisos(permiso);
      const ids = new Set<number>();
      for (const a of get().asignaciones) {
        if (
          typeof a.unidadId === 'number' &&
          Number.isFinite(a.unidadId) &&
          lista.some((p) => obtenerAlcancePermisoEnAsignacionUI(a, p) === 'UNIDAD')
        ) {
          ids.add(a.unidadId);
        }
      }
      return Array.from(ids);
    },

    puedeVerPadron: () => {
      return get().tienePermisoUnidadOGlobal(['padron.ver', 'padron.editar']);
    },

    puedeAccederPanelGestion: () => {
      const { asignaciones, tienePermisoUnidadOGlobal, tienePermisoGlobal } = get();
      const tieneAsignacionGestion = asignaciones.some(
        (a) => a.alcance === 'UNIDAD' || a.alcance === 'GLOBAL',
      );
      if (!tieneAsignacionGestion) return false;

      const permisosPanelUnidadOGlobal = [
        'padron.ver',
        'padron.editar',
        'legajos.ver',
        'legajos.editar',
        'plantillas.ver',
        'pases.ver',
        'pases.editar',
        'cobranzas.ver',
        'cobranzas.editar',
        'planes.ver',
        'planes.editar',
        'caja.ver',
        'caja.editar',
        'eventos.ver',
        'eventos.editar',
        'organizacion.ver',
        'roles.ver',
      ];
      const permisosPanelSoloGlobal = [
        'organizacion.editar',
        'roles.editar',
        'plantillas.editar',
      ];
      return (
        tienePermisoUnidadOGlobal(permisosPanelUnidadOGlobal) ||
        tienePermisoGlobal(permisosPanelSoloGlobal)
      );
    },
  };
});

// Sincronizar cierre de sesión local y cambio obligatorio de clave con el cliente HTTP
setOnAuthError(() => {
  useAuthStore.getState().limpiarSesionLocal();
});

setOnRequirePasswordChange(() => {
  useAuthStore.getState().setRequiereCambioClave(true);
});
