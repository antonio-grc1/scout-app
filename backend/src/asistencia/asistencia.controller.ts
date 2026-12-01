import { Body, Controller, Delete, Get, Param, ParseIntPipe, Put, Query } from '@nestjs/common';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  GuardarAsistenciaSchema,
  PlanillaQuerySchema,
  ResumenQuerySchema,
  type GuardarAsistenciaDto,
  type PlanillaQueryDto,
  type ResumenQueryDto,
} from './asistencia.dto.js';
import { AsistenciaService } from './asistencia.service.js';

@Controller('asistencia')
export class AsistenciaController {
  constructor(private readonly asistencia: AsistenciaService) {}

  /** Asistencia propia (protagonista o familia). */
  @RequirePermission('asistencia.ver')
  @PermitirAutogestionPropia()
  @Get('mia')
  mia(@CurrentUser() u: AuthUser) {
    return this.asistencia.mia(u);
  }

  @RequirePermission('asistencia.ver')
  @Get('unidades')
  unidades(@Alcance() a: AlcanceAcceso) {
    return this.asistencia.unidades(a);
  }

  @RequirePermission('asistencia.ver')
  @Get('unidades/:unidadId/resumen')
  resumen(
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Query(new ZodValidationPipe(ResumenQuerySchema)) q: ResumenQueryDto,
  ) {
    return this.asistencia.resumen(a, unidadId, q);
  }

  @RequirePermission('asistencia.editar')
  @Get('unidades/:unidadId/planilla')
  planilla(
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Query(new ZodValidationPipe(PlanillaQuerySchema)) q: PlanillaQueryDto,
  ) {
    return this.asistencia.planilla(a, unidadId, q.fecha);
  }

  @RequirePermission('asistencia.editar')
  @Put('unidades/:unidadId/reuniones')
  guardar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Body(new ZodValidationPipe(GuardarAsistenciaSchema)) dto: GuardarAsistenciaDto,
  ) {
    return this.asistencia.guardar(u, a, unidadId, dto);
  }

  @RequirePermission('asistencia.editar')
  @Delete('reuniones/:id')
  eliminar(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.asistencia.eliminarReunion(a, id);
  }
}
