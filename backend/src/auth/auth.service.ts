import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AlcanceRol, type Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { invalidarCacheUsuarioAuth } from '../common/guards/jwt-auth.guard.js';
import {
  assertActorDominaObjetivo,
  esRolEducadorEfectivo,
  filtroUsuariosPorAlcance,
} from '../common/scope/alcance.util.js';
import {
  MAX_DURACION_SESION_S,
  type AlcanceAcceso,
  type AsignacionToken,
  type AuthUser,
  type JwtTokenClaims,
} from '../common/types/auth.types.js';
import { generarClaveTemporal } from '../common/utils/password.util.js';
import { MailerService } from '../mailer/mailer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CambiarClaveDto,
  LoginDto,
  RecuperarClaveDto,
  ResetearClaveDto,
  RestablecerClaveDto,
} from './auth.dto.js';
import {
  normalizarCuentasBundle,
  quitarCuentaDeBundle,
  upsertCuentaEnBundle,
  type CuentaEnBundle,
  type CuentasBundlePayload,
} from './cuentas-bundle.util.js';

const BCRYPT_ROUNDS = 10;
/** Vigencia del enlace de recuperación de contraseña. */
const RECUPERO_VIGENCIA_MS = 30 * 60 * 1000;

/** En BD solo se guarda el hash del token: quien lea la tabla no puede usar los enlaces vigentes. */
function hashTokenRecupero(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
/** Anula cualquier enlace de recuperación pendiente (se usa cada vez que cambia la clave). */
const SIN_ENLACE_RECUPERO = { recuperoTokenHash: null, recuperoExpiraEn: null } as const;
/** Hash ficticio para igualar tiempos cuando el DNI no existe (evita enumeración de usuarios). */
const DUMMY_HASH = bcrypt.hashSync('dummy-password-no-valida', BCRYPT_ROUNDS);

const INCLUDE_ASIGNACIONES = {
  asignaciones: {
    where: { activo: true },
    include: {
      unidad: true,
      rol: { include: { permisos: { include: { permiso: true } } } },
    },
  },
} satisfies Prisma.UsuarioInclude;

type UsuarioConAsignaciones = Prisma.UsuarioGetPayload<{ include: typeof INCLUDE_ASIGNACIONES }>;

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

export interface SesionResponse {
  accessToken: string;
  requiereCambioClave: boolean;
  usuario: {
    id: number;
    dni: string;
    nombre: string;
    apellido: string;
    tipoMiembro?: string;
    fotoArchivoId?: number | null;
  };
  asignaciones: AsignacionToken[];
  /** Metadata interna para actualizar la cookie HttpOnly de multi-cuenta sin exponerla al cliente. */
  cuentaBundle?: CuentaEnBundle;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Optional() private readonly mailer?: MailerService,
  ) {}

  /** Login exclusivo por DNI + contraseña. */
  async login({ dni, password }: LoginDto): Promise<SesionResponse> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { dni },
      include: INCLUDE_ASIGNACIONES,
    });
    const ok = await bcrypt.compare(password, usuario?.passwordHash ?? DUMMY_HASH);
    if (!usuario || !ok || !usuario.activo) {
      throw new UnauthorizedException('DNI o contraseña incorrectos');
    }
    return this.emitirSesion(usuario);
  }

  /** Cambio de clave por el propio usuario (obligatorio en el primer ingreso). */
  async cambiarClave(user: AuthUser, dto: CambiarClaveDto): Promise<SesionResponse> {
    const usuario = await this.prisma.usuario.findUnique({ where: { id: user.sub } });
    if (!usuario || !usuario.activo) throw new UnauthorizedException();

    const claveActual = dto.claveActual ?? '';
    if (!usuario.requiereCambioClave && claveActual.length === 0) {
      throw new BadRequestException('Debe ingresar su contraseña actual');
    }
    if (claveActual.length > 0 && !(await bcrypt.compare(claveActual, usuario.passwordHash))) {
      throw new BadRequestException('La contraseña actual es incorrecta');
    }
    if (await bcrypt.compare(dto.claveNueva, usuario.passwordHash)) {
      throw new BadRequestException('La nueva contraseña debe ser distinta de la actual');
    }
    if (dto.claveNueva.trim() === usuario.dni.trim()) {
      throw new BadRequestException('La nueva contraseña no puede ser igual al DNI');
    }

    const actualizado = await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        passwordHash: await bcrypt.hash(dto.claveNueva, BCRYPT_ROUNDS),
        requiereCambioClave: false,
        tokenVersion: { increment: 1 },
        // Un enlace de recuperación pedido antes ya no debe poder pisar la clave recién elegida.
        ...SIN_ENLACE_RECUPERO,
      },
      include: INCLUDE_ASIGNACIONES,
    });
    await this.revocarTodasLasSesionesDeUsuario(usuario.id, { incluirPush: true });
    invalidarCacheUsuarioAuth(usuario.id);
    return this.emitirSesion(actualizado);
  }

  /**
   * Auto-recuperación pública desde el login por DNI.
   * Envía un enlace de un solo uso que vence en 30 minutos; la contraseña NO cambia hasta que
   * la persona lo usa (antes se reemplazaba al instante y cualquiera que supiera un DNI podía
   * dejar a esa persona sin acceso). Devuelve siempre el mismo mensaje (anti-enumeración).
   */
  async recuperarClave(dto: RecuperarClaveDto): Promise<{ mensaje: string }> {
    const mensaje =
      'Si el DNI corresponde a una cuenta activa con correo electrónico registrado, recibirás un enlace para elegir una nueva contraseña.';

    if (!this.mailer || !(await this.mailer.estaDisponibleParaEnvio())) {
      return { mensaje };
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { dni: dto.dni },
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        emailContacto: true,
        activo: true,
      },
    });

    const emailDestino = usuario?.emailContacto?.trim();
    if (!usuario || !usuario.activo || !emailDestino) {
      return { mensaje };
    }

    // El token se guarda antes de enviar: si el correo falla, queda un hash que nadie conoce y vence solo.
    // Un pedido nuevo reemplaza al anterior, así que solo el último enlace sirve.
    const token = randomBytes(32).toString('base64url');
    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        recuperoTokenHash: hashTokenRecupero(token),
        recuperoExpiraEn: new Date(Date.now() + RECUPERO_VIGENCIA_MS),
      },
    });

    // Sin await: esperar al SMTP solo cuando el DNI tiene correo haría que la demora de la
    // respuesta revelara qué DNI tienen cuenta con correo registrado.
    void this.mailer
      .enviarEnlaceRecuperacion({
        destinatario: emailDestino,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        token,
        vigenciaMinutos: RECUPERO_VIGENCIA_MS / 60_000,
      })
      .catch(() => undefined);

    return { mensaje };
  }

  /**
   * Define la nueva contraseña con el enlace recibido por correo. El enlace sirve una sola vez:
   * se consume en la misma actualización que guarda la clave, y se cierran las demás sesiones.
   */
  async restablecerClave(dto: RestablecerClaveDto): Promise<SesionResponse> {
    const invalido = new BadRequestException(
      'El enlace no es válido o ya venció. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".',
    );
    const usuario = await this.prisma.usuario.findUnique({
      where: { recuperoTokenHash: hashTokenRecupero(dto.token) },
    });
    if (!usuario || !usuario.activo || !usuario.recuperoExpiraEn || usuario.recuperoExpiraEn.getTime() < Date.now()) {
      throw invalido;
    }
    if (dto.claveNueva.trim() === usuario.dni.trim()) {
      throw new BadRequestException('La nueva contraseña no puede ser igual al DNI');
    }

    const passwordHash = await bcrypt.hash(dto.claveNueva, BCRYPT_ROUNDS);
    // El filtro por hash hace que dos usos simultáneos del mismo enlace no puedan prosperar ambos.
    const { count } = await this.prisma.usuario.updateMany({
      where: { id: usuario.id, recuperoTokenHash: usuario.recuperoTokenHash },
      data: {
        passwordHash,
        requiereCambioClave: false,
        tokenVersion: { increment: 1 },
        recuperoTokenHash: null,
        recuperoExpiraEn: null,
      },
    });
    if (count === 0) throw invalido;
    await this.revocarTodasLasSesionesDeUsuario(usuario.id, { incluirPush: true });
    invalidarCacheUsuarioAuth(usuario.id);

    const actualizado = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: usuario.id },
      include: INCLUDE_ASIGNACIONES,
    });
    return this.emitirSesion(actualizado);
  }

  /**
   * Reset rápido de clave a una contraseña temporal aleatoria, realizado por un educador.
   * Respeta el alcance: un educador de UNIDAD solo puede resetear miembros de sus unidades
   * y nunca a usuarios con alguna asignación GLOBAL (evita escalada de privilegios).
   */
  async resetearClave(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    opciones?: ResetearClaveDto,
  ): Promise<{
    mensaje: string;
    claveTemporal?: string;
    emailEnviado: boolean;
    emailDestino: string | null;
  }> {
    if (usuarioId === actor.sub) {
      throw new BadRequestException('Para su propia cuenta use el cambio de contraseña');
    }

    const objetivo = await this.prisma.usuario.findFirst({
      where: { AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      include: {
        asignaciones: {
          where: { activo: true },
          include: { rol: { include: { permisos: { include: { permiso: true } } } } },
        },
      },
    });
    if (!objetivo) throw new NotFoundException('Usuario no encontrado en su alcance');
    if (objetivo.activo === false) {
      throw new BadRequestException('No se puede restablecer la contraseña de un miembro dado de baja');
    }

    if (alcance.tipo !== 'GLOBAL') {
      const esGlobal = objetivo.asignaciones.some(
        (a) => a.rol.alcancePorDefecto === AlcanceRol.GLOBAL,
      );
      if (esGlobal) throw new ForbiddenException('No puede restablecer la contraseña de un usuario con alcance global');

      if (alcance.tipo === 'UNIDAD') {
        const tieneOtrasUnidades = objetivo.asignaciones.some(
          (a) =>
            a.rol.alcancePorDefecto === AlcanceRol.UNIDAD &&
            !alcance.unidadIds.includes(a.unidadId),
        );
        if (tieneOtrasUnidades) {
          throw new ForbiddenException(
            'No puede restablecer la contraseña de un usuario con asignaciones en unidades fuera de su alcance',
          );
        }
      }

      const esEducador =
        (objetivo as { tipoMiembro?: string | null }).tipoMiembro === 'EDUCADOR' ||
        objetivo.asignaciones.some((a) => esRolEducadorEfectivo(a.rol));
      if (esEducador) {
        throw new ForbiddenException(
          'Solo un usuario con alcance global puede restablecer la contraseña de un educador',
        );
      }
    }

    assertActorDominaObjetivo(
      actor,
      objetivo.asignaciones,
      alcance,
      'No puede restablecer la contraseña de un usuario con permisos o alcance superiores a los suyos',
    );

    const claveTemporal = generarClaveTemporal();
    const emailDestino = objetivo.emailContacto?.trim() || null;
    const soloPorCorreo = Boolean(opciones?.soloPorCorreo);

    if (soloPorCorreo) {
      if (!emailDestino) {
        throw new BadRequestException(
          'El miembro no tiene un correo electrónico de contacto registrado para enviar la contraseña.',
        );
      }
      if (!this.mailer || !(await this.mailer.estaDisponibleParaEnvio())) {
        throw new BadRequestException(
          'El envío de correos no está configurado o está deshabilitado. Configuralo en Organización → Correo institucional.',
        );
      }

      const emailEnviado = await this.mailer.enviarNuevaClaveTemporal({
        destinatario: emailDestino,
        nombre: objetivo.nombre,
        apellido: objetivo.apellido,
        dni: objetivo.dni,
        claveTemporal,
      });

      if (!emailEnviado) {
        throw new BadRequestException(
          'No se pudo enviar el correo con la nueva contraseña. Verificá la configuración SMTP.',
        );
      }

      await this.prisma.usuario.update({
        where: { id: objetivo.id },
        data: {
          passwordHash: await bcrypt.hash(claveTemporal, BCRYPT_ROUNDS),
          requiereCambioClave: true,
          tokenVersion: { increment: 1 },
          ...SIN_ENLACE_RECUPERO,
        },
      });
      await this.revocarTodasLasSesionesDeUsuario(objetivo.id, { incluirPush: true });
      invalidarCacheUsuarioAuth(objetivo.id);

      return {
        mensaje: `Se generó una nueva contraseña temporal y se envió por correo a ${emailDestino}`,
        emailEnviado: true,
        emailDestino,
      };
    }

    await this.prisma.usuario.update({
      where: { id: objetivo.id },
      data: {
        passwordHash: await bcrypt.hash(claveTemporal, BCRYPT_ROUNDS),
        requiereCambioClave: true,
        tokenVersion: { increment: 1 },
        ...SIN_ENLACE_RECUPERO,
      },
    });
    await this.revocarTodasLasSesionesDeUsuario(objetivo.id, { incluirPush: true });
    invalidarCacheUsuarioAuth(objetivo.id);

    const emailEnviado =
      emailDestino && this.mailer
        ? await this.mailer.enviarNuevaClaveTemporal({
            destinatario: emailDestino,
            nombre: objetivo.nombre,
            apellido: objetivo.apellido,
            dni: objetivo.dni,
            claveTemporal,
          })
        : false;

    return {
      mensaje: `Se generó una nueva contraseña temporal para ${objetivo.nombre} ${objetivo.apellido}`,
      claveTemporal,
      emailEnviado,
      emailDestino,
    };
  }

  /**
   * Cierra la sesión actual de este dispositivo (por defecto, solo borra su `sid` sin tocar
   * `tokenVersion` ni los demás navegadores). Si `todosLosDispositivos` es `true`, valida la
   * sesión, incrementa `tokenVersion` y borra todas las sesiones y suscripciones push del usuario.
   */
  async logout(
    token: string | null,
    opciones?: { todosLosDispositivos?: boolean; soloEsteDispositivo?: boolean },
  ): Promise<number | null> {
    if (!token) return null;
    try {
      const claims = await this.jwt.verifyAsync<JwtTokenClaims>(token);
      if (!claims || typeof claims.sub !== 'number' || !Number.isInteger(claims.sub) || claims.sub <= 0) {
        return null;
      }
      if (
        typeof claims.sesionDesde === 'number' &&
        Date.now() / 1000 - claims.sesionDesde > MAX_DURACION_SESION_S
      ) {
        return null;
      }

      const cerrarTodos = Boolean(opciones?.todosLosDispositivos) && !opciones?.soloEsteDispositivo;
      if (cerrarTodos) {
        // Evita que un JWT con `sid` ya revocado pueda cerrar los demás dispositivos.
        if (
          typeof claims.sid === 'string' &&
          claims.sid.length > 0 &&
          this.prisma.sesionUsuario?.findFirst
        ) {
          const sesionActiva = await this.prisma.sesionUsuario.findFirst({
            where: {
              id: claims.sid,
              usuarioId: claims.sub,
              expiraEn: { gt: new Date() },
            },
            select: { id: true },
          });
          if (!sesionActiva) return null;
        }
        if (this.prisma.usuario?.updateMany) {
          const res = await this.prisma.usuario.updateMany({
            where: {
              id: claims.sub,
              ...(typeof claims.tokenVersion === 'number' ? { tokenVersion: claims.tokenVersion } : {}),
            },
            data: { tokenVersion: { increment: 1 } },
          });
          if (res && typeof res.count === 'number' && res.count === 0) {
            return null;
          }
        } else if (this.prisma.usuario?.update) {
          await this.prisma.usuario.update({
            where: { id: claims.sub },
            data: { tokenVersion: { increment: 1 } },
          });
        }
        await this.revocarTodasLasSesionesDeUsuario(claims.sub, { incluirPush: true });
        invalidarCacheUsuarioAuth(claims.sub);
        return claims.sub;
      }

      await this.revocarSesionDispositivo(claims.sub, claims.sid);
      return claims.sub;
    } catch {
      // Token inválido o expirado: la cookie se limpia igualmente sin bloquear el cierre de sesión
      return null;
    }
  }

  /** Revoca los `sid` de las cuentas guardadas en el bundle de este navegador sin tocar `tokenVersion`. */
  async revocarSesionesDeBundle(
    tokenBundle: string | null,
    excluir?: { sub: number; sid?: string },
  ): Promise<void> {
    if (!tokenBundle || !this.prisma.sesionUsuario?.deleteMany) return;
    const cuentas = await this.leerBundle(tokenBundle);
    const aRevocar = cuentas.filter(
      (c) =>
        typeof c.sid === 'string' &&
        c.sid.length > 0 &&
        !(excluir && c.sub === excluir.sub && (!excluir.sid || c.sid === excluir.sid)),
    );
    if (aRevocar.length === 0) return;

    await this.prisma.sesionUsuario.deleteMany({
      where: {
        OR: aRevocar.map((e) => ({ id: e.sid!, usuarioId: e.sub })),
      },
    });
    for (const sub of new Set(aRevocar.map((e) => e.sub))) {
      invalidarCacheUsuarioAuth(sub);
    }
  }

  private async crearSesionDispositivo(
    usuarioId: number,
    sesionDesdeS: number,
  ): Promise<string | undefined> {
    if (!this.prisma.sesionUsuario?.create) return undefined;
    const sid = randomBytes(24).toString('base64url');
    const expiraEn = new Date((sesionDesdeS + MAX_DURACION_SESION_S) * 1000);
    await this.prisma.sesionUsuario.create({
      data: {
        id: sid,
        usuarioId,
        creadaEn: new Date(sesionDesdeS * 1000),
        expiraEn,
      },
    });
    void this.prisma.sesionUsuario
      .deleteMany?.({ where: { usuarioId, expiraEn: { lt: new Date() } } })
      .catch(() => undefined);
    invalidarCacheUsuarioAuth(usuarioId);
    return sid;
  }

  private async revocarSesionDispositivo(usuarioId: number, sid?: string): Promise<void> {
    if (!sid || !this.prisma.sesionUsuario?.deleteMany) return;
    await this.prisma.sesionUsuario.deleteMany({ where: { id: sid, usuarioId } });
    invalidarCacheUsuarioAuth(usuarioId);
  }

  private async revocarTodasLasSesionesDeUsuario(
    usuarioId: number,
    opciones?: { incluirPush?: boolean },
  ): Promise<void> {
    if (this.prisma.sesionUsuario?.deleteMany) {
      await this.prisma.sesionUsuario.deleteMany({ where: { usuarioId } });
    }
    if (opciones?.incluirPush && this.prisma.suscripcionPush?.deleteMany) {
      await this.prisma.suscripcionPush.deleteMany({ where: { usuarioId } });
    }
  }

  /** Verifica y normaliza el bundle HttpOnly de cuentas abiertas en este navegador. */
  async leerBundle(tokenBundle: string | null): Promise<CuentaEnBundle[]> {
    if (!tokenBundle) return [];
    try {
      const payload = await this.jwt.verifyAsync<CuentasBundlePayload>(tokenBundle);
      if (!payload || payload.tipo !== 'cuentas_bundle') return [];
      return normalizarCuentasBundle(payload.cuentas);
    } catch {
      return [];
    }
  }

  /** Firma el bundle HttpOnly con las cuentas válidas del navegador. */
  async firmarBundle(cuentas: CuentaEnBundle[]): Promise<string> {
    const limpias = normalizarCuentasBundle(cuentas);
    const payload: CuentasBundlePayload = {
      tipo: 'cuentas_bundle',
      cuentas: limpias,
    };
    return this.jwt.signAsync(payload, { expiresIn: MAX_DURACION_SESION_S });
  }

  private entradaBundleDeAuthUser(user: AuthUser): CuentaEnBundle {
    return {
      sub: user.sub,
      dni: user.dni,
      tokenVersion: user.tokenVersion ?? 1,
      sesionDesde: user.sesionDesde ?? Math.floor(Date.now() / 1000),
      ...(user.sid ? { sid: user.sid } : {}),
    };
  }

  /** Devuelve el resumen público de las cuentas válidas guardadas en el navegador (en 1 sola query). */
  async listarCuentasBundle(
    user: AuthUser,
    tokenBundle: string | null,
  ): Promise<{
    cuentas: CuentaGuardadaResumen[];
    bundleActualizado: CuentaEnBundle[];
    cambioBundle: boolean;
  }> {
    const originales = await this.leerBundle(tokenBundle);
    const { cuentas: conActual } = upsertCuentaEnBundle(
      originales,
      this.entradaBundleDeAuthUser(user),
      true,
    );

    const ids = conActual.map((c) => c.sub);
    const sids = conActual
      .map((c) => c.sid)
      .filter((sid): sid is string => typeof sid === 'string' && sid.length > 0);
    const [filas, sesionesActivas] = await Promise.all([
      this.prisma.usuario?.findMany
        ? this.prisma.usuario.findMany({
            where: { id: { in: ids }, activo: true },
            include: INCLUDE_ASIGNACIONES,
          })
        : Promise.resolve([]),
      sids.length > 0 && this.prisma.sesionUsuario?.findMany
        ? this.prisma.sesionUsuario.findMany({
            where: { id: { in: sids }, expiraEn: { gt: new Date() } },
            select: { id: true, usuarioId: true },
          })
        : Promise.resolve(null),
    ]);
    const mapa = new Map<number, UsuarioConAsignaciones>(filas.map((u) => [u.id, u]));
    const mapaSesiones =
      sesionesActivas !== null
        ? new Map<string, number>(sesionesActivas.map((s) => [s.id, s.usuarioId]))
        : null;

    const bundleActualizado: CuentaEnBundle[] = [];
    const cuentas: CuentaGuardadaResumen[] = [];
    for (const entry of conActual) {
      const u = mapa.get(entry.sub);
      if (!u || !u.activo) continue;
      if (typeof u.tokenVersion === 'number' && u.tokenVersion !== entry.tokenVersion) continue;
      if (entry.sid && mapaSesiones !== null && mapaSesiones.get(entry.sid) !== entry.sub) continue;
      bundleActualizado.push(entry);
      const asigsActivas = u.asignaciones.filter((a) => a.unidad.activa && a.rol.activo !== false);
      const principal = asigsActivas.find((a) => a.esPrincipal) ?? asigsActivas[0];
      cuentas.push({
        id: u.id,
        dni: u.dni,
        nombre: u.nombre,
        apellido: u.apellido,
        fotoArchivoId: (u as { fotoArchivoId?: number | null }).fotoArchivoId ?? null,
        rolPrincipal: principal?.rol.nombre ?? 'Miembro',
        unidadPrincipal: principal?.unidad.nombre ?? null,
        activa: u.id === user.sub,
      });
    }

    const cambioBundle =
      bundleActualizado.length !== originales.length ||
      bundleActualizado.some(
        (c, i) =>
          c.sub !== originales[i]?.sub ||
          c.tokenVersion !== originales[i]?.tokenVersion ||
          c.sesionDesde !== originales[i]?.sesionDesde ||
          c.sid !== originales[i]?.sid,
      );

    return { cuentas, bundleActualizado, cambioBundle };
  }

  /** Autentica una nueva cuenta y la agrega al bundle HttpOnly del navegador (máximo 5). */
  async agregarCuentaAlBundle(
    userActual: AuthUser,
    dto: LoginDto,
    tokenBundle: string | null,
  ): Promise<{ sesion: SesionResponse; bundleToken: string }> {
    let sesion: SesionResponse;
    try {
      sesion = await this.login(dto);
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw new UnauthorizedException({
          code: 'CUENTA_OBJETIVO_INVALIDA',
          message: 'DNI o contraseña incorrectos',
        });
      }
      throw err;
    }
    const originales = await this.leerBundle(tokenBundle);
    const { cuentas: base } = upsertCuentaEnBundle(
      originales,
      this.entradaBundleDeAuthUser(userActual),
      true,
    );
    const nuevaEntrada = sesion.cuentaBundle ?? {
      sub: sesion.usuario.id,
      dni: sesion.usuario.dni,
      tokenVersion: 1,
      sesionDesde: Math.floor(Date.now() / 1000),
    };
    const { cuentas, excedeLimite } = upsertCuentaEnBundle(base, nuevaEntrada, false);
    if (excedeLimite) {
      await this.revocarSesionDispositivo(sesion.usuario.id, sesion.cuentaBundle?.sid);
      throw new BadRequestException(
        'Ya tenés el máximo de 5 cuentas abiertas en este navegador. Quitá una para agregar otra.',
      );
    }
    const previa = base.find((c) => c.sub === nuevaEntrada.sub);
    if (previa?.sid && previa.sid !== nuevaEntrada.sid) {
      await this.revocarSesionDispositivo(previa.sub, previa.sid);
    }
    const bundleToken = await this.firmarBundle(cuentas);
    return { sesion, bundleToken };
  }

  /** Cambia la cuenta activa a otra presente y válida dentro del bundle HttpOnly. */
  async cambiarCuenta(
    userActual: AuthUser,
    usuarioIdObjetivo: number,
    tokenBundle: string | null,
  ): Promise<{ sesion: SesionResponse; bundleToken: string }> {
    const originales = await this.leerBundle(tokenBundle);
    const { cuentas: base } = upsertCuentaEnBundle(
      originales,
      this.entradaBundleDeAuthUser(userActual),
      true,
    );
    const entry = base.find((c) => c.sub === usuarioIdObjetivo);
    if (!entry) {
      throw new UnauthorizedException({
        code: 'CUENTA_OBJETIVO_INVALIDA',
        message: 'Esa cuenta ya no está disponible en este navegador. Volvé a iniciar sesión.',
      });
    }
    const ahoraS = Math.floor(Date.now() / 1000);
    if (ahoraS - entry.sesionDesde > MAX_DURACION_SESION_S) {
      throw new UnauthorizedException({
        code: 'CUENTA_OBJETIVO_INVALIDA',
        message: 'La sesión de esa cuenta venció. Volvé a iniciar sesión.',
      });
    }

    if (entry.sid && this.prisma.sesionUsuario?.findFirst) {
      const sesionActiva = await this.prisma.sesionUsuario.findFirst({
        where: { id: entry.sid, usuarioId: entry.sub, expiraEn: { gt: new Date() } },
        select: { id: true },
      });
      if (!sesionActiva) {
        throw new UnauthorizedException({
          code: 'CUENTA_OBJETIVO_INVALIDA',
          message: 'La sesión de esa cuenta se cerró o venció. Volvé a iniciar sesión.',
        });
      }
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioIdObjetivo },
      include: INCLUDE_ASIGNACIONES,
    });
    if (
      !usuario ||
      !usuario.activo ||
      (typeof usuario.tokenVersion === 'number' && usuario.tokenVersion !== entry.tokenVersion)
    ) {
      throw new UnauthorizedException({
        code: 'CUENTA_OBJETIVO_INVALIDA',
        message: 'La sesión de esa cuenta venció o cambió su contraseña. Volvé a iniciar sesión.',
      });
    }

    const sesion = await this.emitirSesion(usuario, entry.sesionDesde, entry.sid);
    const { cuentas } = upsertCuentaEnBundle(base, entry, true);
    const bundleToken = await this.firmarBundle(cuentas);
    return { sesion, bundleToken };
  }

  /**
   * Busca la primera cuenta restante válida en el bundle (excluyendo `usuarioIdExcluido`)
   * y emite su sesión si existe.
   */
  async cambiarASiguienteCuentaValida(
    usuarioIdExcluido: number,
    tokenBundle: string | null,
  ): Promise<{ sesion: SesionResponse; bundleToken: string } | null> {
    const originales = await this.leerBundle(tokenBundle);
    const restantes = quitarCuentaDeBundle(originales, usuarioIdExcluido);
    const ahoraS = Math.floor(Date.now() / 1000);

    for (const entry of restantes) {
      if (ahoraS - entry.sesionDesde > MAX_DURACION_SESION_S) continue;
      if (entry.sid && this.prisma.sesionUsuario?.findFirst) {
        const sesionActiva = await this.prisma.sesionUsuario.findFirst({
          where: { id: entry.sid, usuarioId: entry.sub, expiraEn: { gt: new Date() } },
          select: { id: true },
        });
        if (!sesionActiva) continue;
      }
      const usuario = await this.prisma.usuario.findUnique({
        where: { id: entry.sub },
        include: INCLUDE_ASIGNACIONES,
      });
      if (!usuario || !usuario.activo) continue;
      if (typeof usuario.tokenVersion === 'number' && usuario.tokenVersion !== entry.tokenVersion) {
        continue;
      }
      const sesion = await this.emitirSesion(usuario, entry.sesionDesde, entry.sid);
      const { cuentas } = upsertCuentaEnBundle(restantes, entry, true);
      const bundleToken = await this.firmarBundle(cuentas);
      return { sesion, bundleToken };
    }
    return null;
  }

  /** Quita una cuenta del navegador sin revocar otros dispositivos. */
  async quitarCuentaDelBundle(
    userActual: AuthUser,
    usuarioIdAQuitar: number,
    tokenBundle: string | null,
  ): Promise<{
    ok: true;
    cambioASiguiente: boolean;
    sinCuentas?: boolean;
    sesion?: SesionResponse;
    bundleToken: string | null;
  }> {
    const originales = await this.leerBundle(tokenBundle);
    const { cuentas: base } = upsertCuentaEnBundle(
      originales,
      this.entradaBundleDeAuthUser(userActual),
      true,
    );
    const entradaAQuitar = base.find((c) => c.sub === usuarioIdAQuitar);
    const sidAQuitar =
      entradaAQuitar?.sid ?? (usuarioIdAQuitar === userActual.sub ? userActual.sid : undefined);
    await this.revocarSesionDispositivo(usuarioIdAQuitar, sidAQuitar);
    const restantes = quitarCuentaDeBundle(base, usuarioIdAQuitar);

    if (usuarioIdAQuitar !== userActual.sub) {
      return {
        ok: true,
        cambioASiguiente: false,
        bundleToken: restantes.length > 0 ? await this.firmarBundle(restantes) : null,
      };
    }

    const siguiente = await this.cambiarASiguienteCuentaValida(usuarioIdAQuitar, tokenBundle);
    if (siguiente) {
      return {
        ok: true,
        cambioASiguiente: true,
        sesion: siguiente.sesion,
        bundleToken: siguiente.bundleToken,
      };
    }
    return {
      ok: true,
      cambioASiguiente: false,
      sinCuentas: true,
      bundleToken: null,
    };
  }

  /** Datos actualizados del usuario autenticado. */
  async perfil(user: AuthUser) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: user.sub },
      include: INCLUDE_ASIGNACIONES,
    });
    if (!usuario || !usuario.activo) throw new UnauthorizedException();
    // Renovar no reinicia la sesión: se conserva cuándo se ingresó la clave y el `sid` actual
    // (si era una sesión previa sin `sid`, se le asigna uno propio ahora).
    return this.emitirSesion(usuario, user.sesionDesde, user.sid);
  }

  private async emitirSesion(
    usuario: UsuarioConAsignaciones,
    sesionDesde?: number,
    sid?: string,
  ): Promise<SesionResponse> {
    const asignaciones = this.mapearAsignaciones(usuario);
    const inicio = sesionDesde ?? Math.floor(Date.now() / 1000);
    const sessionId = sid ?? (await this.crearSesionDispositivo(usuario.id, inicio));
    const claims: JwtTokenClaims = {
      sub: usuario.id,
      dni: usuario.dni,
      tokenVersion: usuario.tokenVersion ?? 1,
      sesionDesde: inicio,
      ...(sessionId ? { sid: sessionId } : {}),
    };
    return {
      accessToken: await this.jwt.signAsync(claims),
      requiereCambioClave: usuario.requiereCambioClave,
      usuario: this.datosPublicos(usuario),
      asignaciones,
      cuentaBundle: {
        sub: claims.sub,
        dni: claims.dni,
        tokenVersion: claims.tokenVersion ?? 1,
        sesionDesde: inicio,
        ...(sessionId ? { sid: sessionId } : {}),
      },
    };
  }

  private mapearAsignaciones(usuario: UsuarioConAsignaciones): AsignacionToken[] {
    return usuario.asignaciones
      .filter((a) => a.unidad.activa && a.rol.activo !== false)
      .map((a) => {
        const permisos = a.rol.permisos.map((rp) => rp.permiso.clave);
        const permisosAlcance = Object.fromEntries(
          a.rol.permisos.map((rp) => [
            rp.permiso.clave,
            (rp as { alcance?: AlcanceRol | null }).alcance ?? a.rol.alcancePorDefecto,
          ]),
        ) as Record<string, AlcanceRol>;
        return {
          unidadId: a.unidadId,
          unidadNombre: a.unidad.nombre,
          rolId: a.rol.id,
          rol: a.rol.nombre,
          tipoMiembro:
            (usuario as { tipoMiembro?: string | null }).tipoMiembro ??
            a.rol.tipoMiembro ??
            'EDUCADOR',
          requiereRama: a.rol.requiereRama ?? true,
          tipoUnidad: a.rol.tipoUnidad,
          alcance: a.rol.alcancePorDefecto,
          esPrincipal: a.esPrincipal ?? false,
          permisos,
          permisosAlcance,
        };
      });
  }

  private datosPublicos(u: {
    id: number;
    dni: string;
    nombre: string;
    apellido: string;
    tipoMiembro?: string | null;
    fotoArchivoId?: number | null;
  }) {
    return {
      id: u.id,
      dni: u.dni,
      nombre: u.nombre,
      apellido: u.apellido,
      ...(u.tipoMiembro ? { tipoMiembro: u.tipoMiembro } : {}),
      ...(u.fotoArchivoId !== undefined ? { fotoArchivoId: u.fotoArchivoId } : {}),
    };
  }
}
