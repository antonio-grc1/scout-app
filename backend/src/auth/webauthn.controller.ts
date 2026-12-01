import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Public } from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AuthUser } from '../common/types/auth.types.js';
import { responderConCookie } from './auth.controller.js';
import { LoginRateLimitGuard } from './login-rate-limit.guard.js';
import {
  OpcionesLoginPasskeySchema,
  VerificarLoginPasskeySchema,
  VerificarRegistroPasskeySchema,
  type OpcionesLoginPasskeyDto,
  type VerificarLoginPasskeyDto,
  type VerificarRegistroPasskeyDto,
} from './webauthn.dto.js';
import { WebAuthnService } from './webauthn.service.js';

@Controller('auth/passkeys')
export class WebAuthnController {
  constructor(private readonly webauthn: WebAuthnService) {}

  @Get()
  listar(@CurrentUser() user: AuthUser) {
    return this.webauthn.listarCredenciales(user.sub);
  }

  @Delete(':id')
  revocar(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.webauthn.revocarCredencial(user.sub, id);
  }

  @Post('registro/opciones')
  @HttpCode(200)
  opcionesRegistro(@CurrentUser() user: AuthUser) {
    return this.webauthn.generarOpcionesRegistro(user);
  }

  @Post('registro/verificar')
  @HttpCode(200)
  verificarRegistro(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(VerificarRegistroPasskeySchema)) dto: VerificarRegistroPasskeyDto,
  ) {
    return this.webauthn.verificarRegistro(user, dto);
  }

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('login/opciones')
  @HttpCode(200)
  opcionesLogin(
    @Body(new ZodValidationPipe(OpcionesLoginPasskeySchema)) dto: OpcionesLoginPasskeyDto,
  ) {
    return this.webauthn.generarOpcionesLogin(dto);
  }

  @Public()
  @UseGuards(LoginRateLimitGuard)
  @Post('login/verificar')
  @HttpCode(200)
  async verificarLogin(
    @Body(new ZodValidationPipe(VerificarLoginPasskeySchema)) dto: VerificarLoginPasskeyDto,
    @Res({ passthrough: true }) res?: Response,
  ) {
    const sesion = await this.webauthn.verificarLogin(dto);
    return responderConCookie(res, sesion);
  }
}
