import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { AlcanceRol, TipoUnidad } from '@prisma/client';
import { IS_PUBLIC_KEY, PERMITIR_CLAVE_PENDIENTE_KEY } from '../decorators/auth.decorators.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MAX_DURACION_SESION_S, type AuthUser, type AuthenticatedRequest, type JwtTokenClaims } from '../types/auth.types.js';

export const AUTH_COOKIE_NAME = 'scout_access_token';
const TTL_CACHE_AUTH_MS = 20_000;

interface UsuarioAuthDb {
  id: number;
  dni: string;
  tipoMiembro: string | null;
  activo: boolean;
  requiereCambioClave: boolean;
  tokenVersion: number;
  sesiones?: Array<{ id: string }>;
  asignaciones: Array<{
    unidadId: number;
    esPrincipal: boolean;
    unidad: { nombre: string; activa: boolean };
    rol: {
      id: number;
      nombre: string;
      tipoMiembro: string | null;
      requiereRama: boolean | null;
      tipoUnidad: TipoUnidad;
      activo: boolean;
      alcancePorDefecto: AlcanceRol;
      permisos: Array<{
        alcance: AlcanceRol | null;
        permiso: { clave: string };
      }>;
    };
  }>;
}

interface EntradaCacheAuth {
  usuarioDb: UsuarioAuthDb;
  guardadoEn: number;
  expiraEn: number;
  generacion: number;
}

const cachePorPrisma = new WeakMap<object, Map<number, EntradaCacheAuth>>();
const invalidadoPorUsuario = new Map<number, number>();
let generacionGlobal = 0;
let cacheHabilitadoTest: boolean | null = null;

function cacheAuthActiva(): boolean {
  if (cacheHabilitadoTest !== null) return cacheHabilitadoTest;
  return !process.env.VITEST;
}

export function setCacheAuthHabilitadoEnTest(val: boolean | null): void {
  cacheHabilitadoTest = val;
}

/** Invalida la caché corta de autenticación de un usuario (o de todos si no se indica ID). */
export function invalidarCacheUsuarioAuth(userId?: number): void {
  if (typeof userId === 'number' && Number.isInteger(userId) && userId > 0) {
    invalidadoPorUsuario.set(userId, Date.now());
    return;
  }
  generacionGlobal += 1;
}

/**
 * Extrae el token JWT exclusivamente desde la cookie HttpOnly `scout_access_token`.
 */
export function extraerTokenDeRequest(req?: {
  headers?: { cookie?: string };
}): string | null {
  const cookieHeader = req?.headers?.cookie;
  if (!cookieHeader) return null;

  for (const parte of cookieHeader.split(';')) {
    const idx = parte.indexOf('=');
    if (idx === -1) continue;
    const nombre = parte.slice(0, idx).trim();
    if (nombre === AUTH_COOKIE_NAME) {
      const valor = parte.slice(idx + 1).trim();
      if (!valor) return null;
      try {
        return decodeURIComponent(valor);
      } catch {
        return valor;
      }
    }
  }
  return null;
}

/**
 * Guard global: valida la cookie JWT HttpOnly e hidrata en tiempo real `req.user`
 * desde la base de datos para que cualquier cambio en roles/permisos impacte de inmediato.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extraerTokenDeRequest(req);
    if (!token) throw new UnauthorizedException('Token ausente');

    let claims: JwtTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<JwtTokenClaims>(token);
    } catch {
      throw new UnauthorizedException('Token inválido o vencido');
    }

    if (!this.prisma?.usuario?.findUnique) {
      throw new UnauthorizedException('Servicio de autenticación no disponible');
    }

    const ahoraMs = Date.now();
    const usarCache = cacheAuthActiva();
    let mapaCache = usarCache ? cachePorPrisma.get(this.prisma) : undefined;
    if (usarCache && !mapaCache) {
      mapaCache = new Map<number, EntradaCacheAuth>();
      cachePorPrisma.set(this.prisma, mapaCache);
    }

    const entrada = mapaCache?.get(claims.sub);
    const invalidadoEn = invalidadoPorUsuario.get(claims.sub) ?? 0;
    const sidValidoEnCache =
      !claims.sid ||
      Boolean(entrada?.usuarioDb.sesiones?.some((s) => s.id === claims.sid));
    const hitCache =
      entrada &&
      ahoraMs < entrada.expiraEn &&
      entrada.generacion === generacionGlobal &&
      entrada.guardadoEn > invalidadoEn &&
      entrada.usuarioDb.tokenVersion === claims.tokenVersion &&
      sidValidoEnCache;

    const usuarioDb = hitCache
      ? entrada.usuarioDb
      : ((await this.prisma.usuario.findUnique({
          where: { id: claims.sub },
          select: {
            id: true,
            dni: true,
            tipoMiembro: true,
            activo: true,
            requiereCambioClave: true,
            tokenVersion: true,
            sesiones: {
              where: { expiraEn: { gt: new Date(ahoraMs) } },
              select: { id: true },
            },
            asignaciones: {
              where: { activo: true },
              select: {
                unidadId: true,
                esPrincipal: true,
                unidad: { select: { nombre: true, activa: true } },
                rol: {
                  select: {
                    id: true,
                    nombre: true,
                    tipoMiembro: true,
                    requiereRama: true,
                    tipoUnidad: true,
                    activo: true,
                    alcancePorDefecto: true,
                    permisos: {
                      select: {
                        alcance: true,
                        permiso: { select: { clave: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        })) as UsuarioAuthDb | null);

    if (!hitCache && usarCache && mapaCache && usuarioDb && usuarioDb.activo) {
      mapaCache.set(claims.sub, {
        usuarioDb,
        guardadoEn: ahoraMs,
        expiraEn: ahoraMs + TTL_CACHE_AUTH_MS,
        generacion: generacionGlobal,
      });
    } else if (mapaCache && !hitCache) {
      mapaCache.delete(claims.sub);
    }

    if (!usuarioDb || !usuarioDb.activo) {
      throw new UnauthorizedException('Usuario inactivo o inexistente');
    }
    if (
      typeof usuarioDb.tokenVersion === 'number' &&
      claims.tokenVersion !== usuarioDb.tokenVersion
    ) {
      throw new UnauthorizedException('Sesión revocada; vuelva a iniciar sesión');
    }
    if (
      typeof claims.sesionDesde === 'number' &&
      Date.now() / 1000 - claims.sesionDesde > MAX_DURACION_SESION_S
    ) {
      throw new UnauthorizedException('La sesión venció; volvé a iniciar sesión');
    }
    if (
      typeof claims.sid === 'string' &&
      claims.sid.length > 0 &&
      !usuarioDb.sesiones?.some((s) => s.id === claims.sid)
    ) {
      throw new UnauthorizedException('Sesión revocada; vuelva a iniciar sesión');
    }

    const usuarioHidratado: AuthUser = {
      sub: usuarioDb.id,
      dni: usuarioDb.dni,
      requiereCambioClave: usuarioDb.requiereCambioClave,
      tokenVersion: usuarioDb.tokenVersion,
      ...(typeof claims.sesionDesde === 'number' ? { sesionDesde: claims.sesionDesde } : {}),
      ...(typeof claims.sid === 'string' && claims.sid.length > 0 ? { sid: claims.sid } : {}),
      asignaciones: usuarioDb.asignaciones
        .filter((a) => a.unidad?.activa !== false && a.rol?.activo !== false)
        .map((a) => ({
          unidadId: a.unidadId,
          unidadNombre: a.unidad.nombre,
          rolId: a.rol.id,
          rol: a.rol.nombre,
          tipoMiembro: usuarioDb.tipoMiembro ?? a.rol.tipoMiembro ?? 'EDUCADOR',
          requiereRama: a.rol.requiereRama ?? true,
          tipoUnidad: a.rol.tipoUnidad,
          alcance: a.rol.alcancePorDefecto,
          esPrincipal: a.esPrincipal ?? false,
          permisos: a.rol.permisos.map((rp) => rp.permiso.clave),
          permisosAlcance: Object.fromEntries(
            a.rol.permisos.map((rp) => [rp.permiso.clave, rp.alcance ?? a.rol.alcancePorDefecto]),
          ),
        })),
    };

    req.user = usuarioHidratado;

    const permitePendiente = this.reflector.getAllAndOverride<boolean>(PERMITIR_CLAVE_PENDIENTE_KEY, targets);
    if (usuarioHidratado.requiereCambioClave && !permitePendiente) {
      throw new ForbiddenException({
        code: 'REQUIERE_CAMBIO_CLAVE',
        message: 'Debe cambiar su contraseña antes de continuar',
      });
    }
    return true;
  }
}
