import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  ActualizarBloqueProgramaSchema,
  ActualizarCicloProgramaSchema,
  ActualizarPlanReunionSchema,
  ActualizarTipoActividadSchema,
  AvisarFamiliasReunionSchema,
  CopiarBloquesReunionSchema,
  CrearBloqueProgramaSchema,
  CrearCicloProgramaSchema,
  CrearPlanReunionSchema,
  CrearTipoActividadSchema,
  DuplicarCicloProgramaSchema,
  ListarCiclosProgramaQuerySchema,
  MandarBloqueInventarioSchema,
  ReordenarBloquesSchema,
  type ActualizarBloqueProgramaDto,
  type ActualizarCicloProgramaDto,
  type ActualizarPlanReunionDto,
  type ActualizarTipoActividadDto,
  type AvisarFamiliasReunionDto,
  type CopiarBloquesReunionDto,
  type CrearBloqueProgramaDto,
  type CrearCicloProgramaDto,
  type CrearPlanReunionDto,
  type CrearTipoActividadDto,
  type DuplicarCicloProgramaDto,
  type ListarCiclosProgramaQueryDto,
  type MandarBloqueInventarioDto,
  type ReordenarBloquesDto,
} from './programa.dto.js';
import { ProgramaService } from './programa.service.js';

@Controller('programa')
export class ProgramaController {
  constructor(private readonly programa: ProgramaService) {}

  @RequirePermission('programa.ver')
  @Get('unidades')
  listarUnidades(@Alcance() a: AlcanceAcceso, @CurrentUser() u: AuthUser) {
    return this.programa.listarUnidades(a, u);
  }

  @RequirePermission('programa.ver')
  @Get('unidades/:unidadId/recursos-integracion')
  obtenerRecursosIntegracion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('unidadId', ParseIntPipe) unidadId: number,
  ) {
    return this.programa.obtenerRecursosIntegracion(a, unidadId, u);
  }

  @RequirePermission('programa.ver')
  @Get('unidades/:unidadId/calendario')
  obtenerCalendarioPropio(
    @Alcance() a: AlcanceAcceso,
    @CurrentUser() u: AuthUser,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Query(new ZodValidationPipe(ListarCiclosProgramaQuerySchema))
    q: ListarCiclosProgramaQueryDto,
  ) {
    return this.programa.obtenerCalendarioPropio(a, u, unidadId, q.cicloAnio);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'TipoActividadPrograma', accion: 'CREAR' })
  @Post('unidades/:unidadId/tipos-actividad')
  crearTipoActividad(
    @CurrentUser() u: AuthUser,
    @Param('unidadId', ParseIntPipe) unidadId: number,
    @Body(new ZodValidationPipe(CrearTipoActividadSchema)) dto: CrearTipoActividadDto,
  ) {
    return this.programa.crearTipoActividad(u, unidadId, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'TipoActividadPrograma', accion: 'EDITAR' })
  @Patch('tipos-actividad/:id')
  actualizarTipoActividad(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarTipoActividadSchema)) dto: ActualizarTipoActividadDto,
  )
  {
    return this.programa.actualizarTipoActividad(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'TipoActividadPrograma', accion: 'ELIMINAR' })
  @Delete('tipos-actividad/:id')
  eliminarTipoActividad(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.eliminarTipoActividad(u, id);
  }

  @RequirePermission('programa.ver')
  @Get('ciclos')
  listarCiclos(
    @Alcance() a: AlcanceAcceso,
    @CurrentUser() u: AuthUser,
    @Query(new ZodValidationPipe(ListarCiclosProgramaQuerySchema))
    q: ListarCiclosProgramaQueryDto,
  ) {
    return this.programa.listarCiclos(a, u, q);
  }

  @RequirePermission('programa.ver')
  @Get('ciclos/:id')
  obtenerCiclo(
    @Alcance() a: AlcanceAcceso,
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.programa.obtenerCiclo(a, u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'CicloPrograma', accion: 'CREAR' })
  @Post('ciclos')
  crearCiclo(
    @CurrentUser() u: AuthUser,
    @Body(new ZodValidationPipe(CrearCicloProgramaSchema)) dto: CrearCicloProgramaDto,
  ) {
    return this.programa.crearCiclo(u, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'CicloPrograma', accion: 'CREAR' })
  @Post('ciclos/:id/duplicar')
  duplicarCiclo(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(DuplicarCicloProgramaSchema)) dto: DuplicarCicloProgramaDto,
  ) {
    return this.programa.duplicarCiclo(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'CicloPrograma', accion: 'EDITAR' })
  @Patch('ciclos/:id')
  actualizarCiclo(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarCicloProgramaSchema)) dto: ActualizarCicloProgramaDto,
  ) {
    return this.programa.actualizarCiclo(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'CicloPrograma', accion: 'ELIMINAR' })
  @Delete('ciclos/:id')
  eliminarCiclo(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.eliminarCiclo(u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'PlanReunion', accion: 'CREAR' })
  @Post('ciclos/:cicloId/reuniones')
  crearReunion(
    @CurrentUser() u: AuthUser,
    @Param('cicloId', ParseIntPipe) cicloId: number,
    @Body(new ZodValidationPipe(CrearPlanReunionSchema)) dto: CrearPlanReunionDto,
  ) {
    return this.programa.crearReunion(u, cicloId, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'PlanReunion', accion: 'EDITAR' })
  @Patch('reuniones/:id')
  actualizarReunion(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarPlanReunionSchema)) dto: ActualizarPlanReunionDto,
  ) {
    return this.programa.actualizarReunion(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'PlanReunion', accion: 'ELIMINAR' })
  @Delete('reuniones/:id')
  eliminarReunion(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.eliminarReunion(u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'Aviso', accion: 'CREAR' })
  @Post('reuniones/:id/avisar-familias')
  avisarFamiliasReunion(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(AvisarFamiliasReunionSchema)) dto: AvisarFamiliasReunionDto,
  ) {
    return this.programa.avisarFamiliasReunion(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'CREAR' })
  @Post('reuniones/:id/cargar-plantilla-base')
  cargarPlantillaBaseReunion(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.cargarPlantillaBaseReunion(u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'CREAR' })
  @Post('reuniones/:id/copiar-bloques')
  copiarBloquesDesdeReunion(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(CopiarBloquesReunionSchema)) dto: CopiarBloquesReunionDto,
  ) {
    return this.programa.copiarBloquesDesdeReunion(u, id, dto.reunionOrigenId);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'CREAR' })
  @Post('reuniones/:reunionId/bloques')
  crearBloque(
    @CurrentUser() u: AuthUser,
    @Param('reunionId', ParseIntPipe) reunionId: number,
    @Body(new ZodValidationPipe(CrearBloqueProgramaSchema)) dto: CrearBloqueProgramaDto,
  ) {
    return this.programa.crearBloque(u, reunionId, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'EDITAR' })
  @Post('reuniones/:reunionId/bloques/reordenar')
  reordenarBloques(
    @CurrentUser() u: AuthUser,
    @Param('reunionId', ParseIntPipe) reunionId: number,
    @Body(new ZodValidationPipe(ReordenarBloquesSchema)) dto: ReordenarBloquesDto,
  ) {
    return this.programa.reordenarBloques(u, reunionId, dto.ordenIds);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'CREAR' })
  @Post('bloques/:id/duplicar')
  duplicarBloque(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.duplicarBloque(u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'EDITAR' })
  @Patch('bloques/:id')
  actualizarBloque(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarBloqueProgramaSchema)) dto: ActualizarBloqueProgramaDto,
  ) {
    return this.programa.actualizarBloque(u, id, dto);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'ActividadPlanReunion', accion: 'ELIMINAR' })
  @Delete('bloques/:id')
  eliminarBloque(@CurrentUser() u: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.programa.eliminarBloque(u, id);
  }

  @RequirePermission('programa.editar')
  @Auditar({ entidad: 'NecesidadInventario', accion: 'CREAR' })
  @Post('bloques/:id/mandar-a-inventario')
  mandarBloqueAInventario(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(MandarBloqueInventarioSchema)) dto: MandarBloqueInventarioDto,
  ) {
    return this.programa.mandarBloqueAInventario(u, id, dto);
  }
}
