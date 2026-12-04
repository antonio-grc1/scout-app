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
  LoginSchema,
  RecuperarClaveSchema,
  ResetearClaveSchema,
  RestablecerClaveSchema,
  type CambiarClaveDto,
  type LoginDto,
  type RecuperarClaveDto,
  type ResetearClaveDto,
  type RestablecerClaveDto,
} from './auth.dto.js';
import { AuthService, type SesionResponse } from './auth.service.js';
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
    return responderConCookie(res, sesion);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(
    @Req() req?: Request,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const token = extraerTokenDeRequest(req);
    await this.auth.logout(token);
    clearAuthCookie(res);
    return { ok: true };
  }

  @PermitirClavePendiente()
  @Post('cambiar-clave')
  @HttpCode(200)
  async cambiarClave(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CambiarClaveSchema)) dto: CambiarClaveDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.cambiarClave(user, dto);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Post('cambiar-password')
  @HttpCode(200)
  async cambiarPassword(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(CambiarClaveSchema)) dto: CambiarClaveDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.cambiarClave(user, dto);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Get('me')
  async me(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.perfil(user);
    return responderConCookie(res, sesion);
  }

  @PermitirClavePendiente()
  @Get('perfil')
  async perfil(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.auth.perfil(user);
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
