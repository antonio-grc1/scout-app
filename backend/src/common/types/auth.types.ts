import type { AlcanceRol, TipoUnidad } from '@prisma/client';
import type { Request } from 'express';
import { PERMISOS_SISTEMA, type PermisoSistema } from '../scope/permisos-catalogo.js';

/** Asignación activa tal como viaja dentro del JWT / sesión hidratada. */
export interface AsignacionToken {
  unidadId: number;
  unidadNombre: string;
  rolId?: number;
  rol: string;
  tipoMiembro?: string;
  requiereRama?: boolean;
  tipoUnidad?: TipoUnidad;
  alcance: AlcanceRol;
  esPrincipal?: boolean;
  permisos: string[];
  permisosAlcance?: Record<string, AlcanceRol>;
}

/** Claims mínimos firmados en el JWT liviano (el resto se hidrata desde BD). */
export interface JwtTokenClaims {
  sub: number;
  dni: string;
  tokenVersion?: number;
  /**
   * Inicio de la sesión (segundos epoch), del login o del último cambio de clave. Renovar el
   * token en `/auth/me` lo conserva, así una sesión no se extiende para siempre.
   */
  sesionDesde?: number;
  /** Identificador de la sesión de este dispositivo/navegador en `sesiones_usuario`. */
  sid?: string;
}

/** Duración máxima de una sesión desde que se ingresó la clave, aunque se renueve el token. */
export const MAX_DURACION_SESION_S = 30 * 24 * 60 * 60;

/** Payload de usuario autenticado hidratado en cada request. */
export interface JwtPayload extends JwtTokenClaims {
  requiereCambioClave: boolean;
  asignaciones: AsignacionToken[];
}

/** Usuario autenticado disponible en `req.user`. */
export type AuthUser = JwtPayload;

/**
 * Alcance efectivo calculado por el ScopedRbacGuard para el permiso requerido.
 * - GLOBAL: sin filtro por unidad.
 * - UNIDAD: filtrar por `unidadIds` (y opcionalmente incluir los recursos propios).
 * - PROPIO: solo recursos donde `usuarioId === req.user.sub`.
 */
export type AlcanceAcceso =
  | { tipo: 'GLOBAL' }
  | { tipo: 'UNIDAD'; unidadIds: number[]; usuarioIdPropio?: number }
  | { tipo: 'PROPIO'; usuarioId: number };

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
  alcance?: AlcanceAcceso;
  /** Reintento de algo ya hecho: se devolvió la respuesta guardada (ver IdempotenciaInterceptor). */
  operacionRepetida?: boolean;
}

export { PERMISOS_SISTEMA, type PermisoSistema };
