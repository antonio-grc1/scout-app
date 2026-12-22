import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import {
  Alcance,
  CurrentUser,
  PermitirClavePendiente,
  Public,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { AUTH_COOKIE_NAME, extraerTokenDeRequest } from '../common/guards/jwt-auth.guard.js';
import { cookiesSeguras } from '../common/http/origenes.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  CambiarClaveSchema,
  CambiarCuentaSchema,
  LoginSchema,
  LogoutSchema,
  QuitarCuentaSchema,
  RecuperarClaveSchema,
  ResetearClaveSchema,
  RestablecerClaveSchema,
  type CambiarClaveDto,
  type CambiarCuentaDto,
  type LoginDto,
  type LogoutDto,
  type QuitarCuentaDto,
  type RecuperarClaveDto,
  type ResetearClaveDto,
  type RestablecerClaveDto,
} from './auth.dto.js';
import { AuthService, type SesionResponse } from './auth.service.js';
import {
  CUENTAS_BUNDLE_COOKIE_NAME,
  extraerBundleDeRequest,
  opcionesCookieBundle,
  upsertCuentaEnBundle,
} from './cuentas-bundle.util.js';
import {
  COOKIE_DISPOSITIVO,
  COOKIE_DISPOSITIVO_OPCIONES,
  leerCookie,
  valorCookieConDni,
} from './dispositivo-conocido.js';
import { LoginRateLimitGuard } from './login-rate-limit.guard.js';
import { Auditar } from '../auditoria/auditoria.interceptor.js';

const AUTH_COOKIE_OPTIONS: CookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: cookiesSeguras(),
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

function setAuthCookie(res: Response | undefined, token: string): void {
  if (token && typeof res?.cookie === 'function') {
    res.cookie(AUTH_COOKIE_NAME, token, AUTH_COOKIE_OPTIONS);
  }
}

function clearAuthCookie(res: Response | undefined): void {
  if (typeof res?.clearCookie === 'function') {
    res.clearCookie(AUTH_COOKIE_NAME, {
      httpOnly: AUTH_COOKIE_OPTIONS.httpOnly,
      sameSite: AUTH_COOKIE_OPTIONS.sameSite,
      secure: AUTH_COOKIE_OPTIONS.secure,
      path: AUTH_COOKIE_OPTIONS.path,
    });
  }
}

/** Recuerda este navegador para el DNI que acaba de entrar (ver dispositivo-conocido.ts). */
function recordarDispositivo(req: Request | undefined, res: Response | undefined, dni: string): void {
  if (!dni || typeof res?.cookie !== 'function') return;
  res.cookie(
    COOKIE_DISPOSITIVO,
    valorCookieConDni(leerCookie(req, COOKIE_DISPOSITIVO), dni),
    COOKIE_DISPOSITIVO_OPCIONES,
  );
}

function setBundleCookie(res: Response | undefined, bundleToken: string | null): void {
  if (!res) return;
  if (bundleToken && typeof res.cookie === 'function') {
    res.cookie(CUENTAS_BUNDLE_COOKIE_NAME, bundleToken, opcionesCookieBundle());
  } else if (!bundleToken && typeof res.clearCookie === 'function') {
    const opts = opcionesCookieBundle();
    res.clearCookie(CUENTAS_BUNDLE_COOKIE_NAME, {
      httpOnly: opts.httpOnly,
      sameSite: opts.sameSite,
      secure: opts.secure,
      path: opts.path,
    });
  }
}

function clearBundleCookie(res: Response | undefined): void {
  setBundleCookie(res, null);
}

function responderConCookie(res: Response | undefined, sesion: SesionResponse) {
  setAuthCookie(res, sesion.accessToken);
  return {
    requiereCambioClave: sesion.requiereCambioClave,
    usuario: sesion.usuario,
    asignaciones: sesion.asignaciones,
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private async reemplazarBundleConSesion(
    res: Response | undefined,
    sesion: SesionResponse,
  ): Promise<void> {
    if (!sesion.cuentaBundle || typeof this.auth.firmarBundle !== 'function') return;
    const tokenBundle = await this.auth.firmarBundle([sesion.cuentaBundle]);
    setBundleCookie(res, tokenBundle);
  }

  private async actualizarEntradaEnBundle(
    req: Request | undefined,
    res: Response | undefined,
    sesion: SesionResponse,
  ): Promise<void> {
    if (!sesion.cuentaBundle || typeof this.auth.leerBundle !== 'function') return;
    const actuales = await this.auth.leerBundle(extraerBundleDeRequest(req));
    const { cuentas } = upsertCuentaEnBundle(actuales, sesion.cuentaBundle, true);
    const tokenBundle = await this.auth.firmarBundle(cuentas);
    setBundleCookie(res, tokenBundle);
  }

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.login(dto);
    recordarDispositivo(req, res, sesion.usuario.dni);
    await this.reemplazarBundleConSesion(res, sesion);
    return responderConCookie(res, sesion);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
    @Body(new ZodValidationPipe(LogoutSchema)) dto?: LogoutDto,
  ) {
    const token = extraerTokenDeRequest(req);
    const bundleTokenActual = extraerBundleDeRequest(req);
    const sub = await this.auth.logout(token, {
      todosLosDispositivos: dto?.todosLosDispositivos,
      soloEsteDispositivo: dto?.soloEsteDispositivo,
    });

    if (dto?.cambiarASiguiente && !dto?.todasLasCuentas && !dto?.todosLosDispositivos && sub) {
      const siguiente = await this.auth.cambiarASiguienteCuentaValida(sub, bundleTokenActual);
      if (siguiente) {
        setBundleCookie(res, siguiente.bundleToken);
        return { ok: true, sesion: responderConCookie(res, siguiente.sesion) };
      }
    }

    if (bundleTokenActual && typeof this.auth.revocarSesionesDeBundle === 'function') {
      await this.auth.revocarSesionesDeBundle(bundleTokenActual);
    }

    clearAuthCookie(res);
    clearBundleCookie(res);
    return { ok: true };
  }

  @PermitirClavePendiente()
  @Get('cuentas')
  async listarCuentas(
    @CurrentUser() user: AuthUser,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { cuentas, bundleActualizado, cambioBundle } = await this.auth.listarCuentasBundle(
      user,
      extraerBundleDeRequest(req),
    );
    if (cambioBundle) {
      setBundleCookie(res, await this.auth.firmarBundle(bundleActualizado));
    }
    return { cuentas };
  }

  @PermitirClavePendiente()
  @UseGuards(LoginRateLimitGuard)
  @Post('cuentas/agregar')
  @HttpCode(200)
  async agregarCuenta(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { sesion, bundleToken } = await this.auth.agregarCuentaAlBundle(
      user,
      dto,
      extraerBundleDeRequest(req),
    );
    recordarDispositivo(req, res, sesion.usuario.dni);
    setBundleCookie(res, bundleToken);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Post('cuentas/cambiar')
  @HttpCode(200)
  async cambiarCuenta(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CambiarCuentaSchema)) dto: CambiarCuentaDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const { sesion, bundleToken } = await this.auth.cambiarCuenta(
      user,
      dto.usuarioId,
      extraerBundleDeRequest(req),
    );
    setBundleCookie(res, bundleToken);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Post('cuentas/quitar')
  @HttpCode(200)
  async quitarCuenta(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(QuitarCuentaSchema)) dto: QuitarCuentaDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const resultado = await this.auth.quitarCuentaDelBundle(
      user,
      dto.usuarioId,
      extraerBundleDeRequest(req),
    );
    if (resultado.cambioASiguiente && resultado.sesion) {
      setBundleCookie(res, resultado.bundleToken);
      return { ok: true, sesion: responderConCookie(res, resultado.sesion) };
    }
    if (resultado.sinCuentas) {
      clearAuthCookie(res);
      clearBundleCookie(res);
      return { ok: true, sinCuentas: true };
    }
    setBundleCookie(res, resultado.bundleToken);
    return { ok: true };
  }

  @PermitirClavePendiente()
  @Post('cambiar-clave')
  @HttpCode(200)
  async cambiarClave(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CambiarClaveSchema)) dto: CambiarClaveDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.cambiarClave(user, dto);
    await this.actualizarEntradaEnBundle(req, res, sesion);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Post('cambiar-password')
  @HttpCode(200)
  async cambiarPassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CambiarClaveSchema)) dto: CambiarClaveDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.cambiarClave(user, dto);
    await this.actualizarEntradaEnBundle(req, res, sesion);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Get('me')
  async me(
    @CurrentUser() user: AuthUser,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.perfil(user);
    if (!user.sid && sesion.cuentaBundle?.sid && extraerBundleDeRequest(req)) {
      await this.actualizarEntradaEnBundle(req, res, sesion);
    }
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Get('perfil')
  async perfil(
    @CurrentUser() user: AuthUser,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.perfil(user);
    if (!user.sid && sesion.cuentaBundle?.sid && extraerBundleDeRequest(req)) {
      await this.actualizarEntradaEnBundle(req, res, sesion);
    }
    return responderConCookie(res, sesion);
  }

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('recuperar-clave')
  @HttpCode(200)
  recuperarClave(@Body(new ZodValidationPipe(RecuperarClaveSchema)) dto: RecuperarClaveDto) {
    return this.auth.recuperarClave(dto);
  }

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('restablecer-clave')
  @HttpCode(200)
  async restablecerClave(
    @Body(new ZodValidationPipe(RestablecerClaveSchema)) dto: RestablecerClaveDto,
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.restablecerClave(dto);
    recordarDispositivo(req, res, sesion.usuario.dni);
    await this.reemplazarBundleConSesion(res, sesion);
    return responderConCookie(res, sesion);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'Usuario', accion: 'RESETEAR_CLAVE' })
  @Post('usuarios/:id/resetear-clave')
  @HttpCode(200)
  resetearClave(
    @CurrentUser() user: AuthUser,
    @Alcance() alcance: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ResetearClaveSchema)) dto?: ResetearClaveDto,
  ) {
    return this.auth.resetearClave(user, alcance, id, dto);
  }
}
