import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  Public,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  ActivarSuscripcionCalendarioSchema,
  ActualizarConfiguracionCalendarioSchema,
  ActualizarPreferenciaCumpleanosSchema,
  ActualizarSuscripcionCalendarioSchema,
  ConsultarCalendarioSchema,
  CrearActividadCalendarioSchema,
  EditarActividadCalendarioSchema,
  type ActivarSuscripcionCalendarioDto,
  type ActualizarConfiguracionCalendarioDto,
  type ActualizarPreferenciaCumpleanosDto,
  type ActualizarSuscripcionCalendarioDto,
  type ConsultarCalendarioDto,
  type CrearActividadCalendarioDto,
  type EditarActividadCalendarioDto,
} from './calendario.dto.js';
import { CalendarioService } from './calendario.service.js';

@Controller('calendario')
export class CalendarioController {
  constructor(private readonly calendario: CalendarioService) {}

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ConsultarCalendarioSchema)) q: ConsultarCalendarioDto,
  ) {
    return this.calendario.listarUnificado(u, a, q);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Get('configuracion')
  obtenerConfiguracion() {
    return this.calendario.obtenerConfiguracion();
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ConfiguracionCalendario', accion: 'EDITAR' })
  @Patch('configuracion')
  actualizarConfiguracion(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ActualizarConfiguracionCalendarioSchema))
    dto: ActualizarConfiguracionCalendarioDto,
  ) {
    return this.calendario.actualizarConfiguracion(a, dto);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Get('preferencias-cumpleanos')
  obtenerPreferenciaCumpleanos(@CurrentUser() u: AuthUser, @Alcance() a: AlcanceAcceso) {
    return this.calendario.obtenerPreferenciaCumpleanos(u, a);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Patch('preferencias-cumpleanos')
  actualizarPreferenciaCumpleanos(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ActualizarPreferenciaCumpleanosSchema))
    dto: ActualizarPreferenciaCumpleanosDto,
  ) {
    return this.calendario.actualizarPreferenciaCumpleanos(u, a, dto);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Get('suscripcion')
  obtenerSuscripcion(@CurrentUser() u: AuthUser, @Alcance() a: AlcanceAcceso) {
    return this.calendario.obtenerSuscripcion(u, a);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Post('suscripcion')
  @HttpCode(200)
  activarSuscripcion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ActivarSuscripcionCalendarioSchema))
    dto: ActivarSuscripcionCalendarioDto,
  ) {
    return this.calendario.activarSuscripcion(u, a, {
      regenerar: Boolean(dto.regenerar),
      categorias: dto.categorias,
    });
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Patch('suscripcion')
  actualizarSuscripcion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ActualizarSuscripcionCalendarioSchema))
    dto: ActualizarSuscripcionCalendarioDto,
  ) {
    return this.calendario.actualizarCategoriasSuscripcion(u, a, dto.categorias);
  }

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Delete('suscripcion')
  revocarSuscripcion(@CurrentUser() u: AuthUser, @Alcance() a: AlcanceAcceso) {
    return this.calendario.revocarSuscripcion(u, a);
  }

  @Public()
  @Get('feed/:token')
  async descargarFeedIcs(@Param('token') token: string, @Res() res: Response) {
    const contenidoIcs = await this.calendario.generarFeedIcsPorToken(token);
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="calendario-scout.ics"');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(contenidoIcs);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'CREAR' })
  @Post('actividades')
  crearActividad(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearActividadCalendarioSchema)) dto: CrearActividadCalendarioDto,
  ) {
    return this.calendario.crearActividad(u, a, dto);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'EDITAR' })
  @Patch('actividades/:id')
  editarActividad(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarActividadCalendarioSchema)) dto: EditarActividadCalendarioDto,
  ) {
    return this.calendario.editarActividad(a, id, dto);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'ELIMINAR' })
  @Delete('actividades/:id')
  eliminarActividad(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.calendario.eliminarActividad(a, id);
  }
}
