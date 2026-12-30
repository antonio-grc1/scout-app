import { Body, Controller, Get, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  AvisarInasistenciaSchema,
  GrillaQuerySchema,
  GuardarGrillaSchema,
  type AvisarInasistenciaDto,
  type GrillaQueryDto,
  type GuardarGrillaDto,
} from './asistencia.dto.js';
import { AsistenciaService } from './asistencia.service.js';

@Controller('asistencia')
export class AsistenciaController {
  constructor(private readonly asistencia: AsistenciaService) {}

  /** Asistencia propia (protagonista o familia). */
  @RequirePermission('asistencia.ver')
  @PermitirAutogestionPropia()
  @Get('mia')
  mia(
    @CurrentUser() u: AuthUser,
    @Query('anio', new ParseIntPipe({ optional: true })) anio?: number,
  ) {
    return this.asistencia.mia(u, anio);
  }

  /** Asistencia anual de un miembro específico. */
  @RequirePermission('asistencia.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId')
  porMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Query('anio', new ParseIntPipe({ optional: true })) anio?: number,
  ) {
    return this.asistencia.porMiembro(u, a, usuarioId, anio);
  }

  @RequirePermission('asistencia.ver')
  @Get('unidades')
  unidades(@CurrentUser() u: AuthUser, @Alcance() a: AlcanceAcceso) {
    return this.asistencia.unidades(u, a);
  }

  /** Planilla de un rango de fechas (los sábados los arma la app; acá vienen los días con datos). */
  @RequirePermission('asistencia.ver')
  @Get('unidades/:unidadId/grilla')
  grilla(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Query(new ZodValidationPipe(GrillaQuerySchema)) q: GrillaQueryDto,
  ) {
    return this.asistencia.grilla(u, a, unidadId, q.desde, q.hasta);
  }

  @RequirePermission('asistencia.editar')
  @Auditar({ entidad: 'ReunionAsistencia', accion: 'GUARDAR' })
  @Put('unidades/:unidadId/grilla')
  guardarGrilla(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Body(new ZodValidationPipe(GuardarGrillaSchema)) dto: GuardarGrillaDto,
  ) {
    return this.asistencia.guardarGrilla(u, a, unidadId, dto);
  }

  /** Aviso previo de inasistencia por parte del protagonista o de un adulto responsable de su familia. */
  @RequirePermission('asistencia.ver')
  @PermitirAutogestionPropia()
  @Post('avisar-inasistencia')
  avisarInasistencia(
    @CurrentUser() u: AuthUser,
    @Body(new ZodValidationPipe(AvisarInasistenciaSchema)) dto: AvisarInasistenciaDto,
  ) {
    return this.asistencia.avisarInasistencia(u, dto);
  }
}
