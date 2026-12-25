import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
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
  ActualizarAccionPropiaCartaSchema,
  ActualizarCartaMiembroSchema,
  ActualizarDesafioCartaSchema,
  ActualizarExperienciaRamaSchema,
  ActualizarHitoLoteSchema,
  ActualizarInsigniaMiembroSchema,
  ActualizarMetaPlanPersonalSchema,
  ActualizarPlanPersonalRoverSchema,
  ActualizarProgresoMiembroSchema,
  CrearAccionPropiaCartaSchema,
  CrearEtapaProgresionSchema,
  CrearExperienciaRamaSchema,
  CrearHitoProgresionSchema,
  CrearInsigniaMiembroSchema,
  CrearInsigniasLoteSchema,
  CrearMetaPlanPersonalSchema,
  EditarEtapaProgresionSchema,
  EditarHitoProgresionSchema,
  EntregarInsigniasLoteSchema,
  ListarCatalogoProgresionQuerySchema,
  ListarExperienciasQuerySchema,
  MazoQuerySchema,
  PanelProgresionQuerySchema,
  type ActualizarAccionPropiaCartaDto,
  type ActualizarCartaMiembroDto,
  type ActualizarDesafioCartaDto,
  type ActualizarExperienciaRamaDto,
  type ActualizarHitoLoteDto,
  type ActualizarInsigniaMiembroDto,
  type ActualizarMetaPlanPersonalDto,
  type ActualizarPlanPersonalRoverDto,
  type ActualizarProgresoMiembroDto,
  type CrearAccionPropiaCartaDto,
  type CrearEtapaProgresionDto,
  type CrearExperienciaRamaDto,
  type CrearHitoProgresionDto,
  type CrearInsigniaMiembroDto,
  type CrearInsigniasLoteDto,
  type CrearMetaPlanPersonalDto,
  type EditarEtapaProgresionDto,
  type EditarHitoProgresionDto,
  type EntregarInsigniasLoteDto,
  type ListarCatalogoProgresionQueryDto,
  type ListarExperienciasQueryDto,
  type MazoQueryDto,
  type PanelProgresionQueryDto,
} from './progresion.dto.js';
import { ProgresionService } from './progresion.service.js';

@Controller('progresion')
export class ProgresionController {
  constructor(private readonly progresion: ProgresionService) {}

  @RequirePermission('progresion.ver')
  @Get('panel')
  obtenerPanelRama(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(PanelProgresionQuerySchema)) q: PanelProgresionQueryDto,
  ) {
    return this.progresion.obtenerPanelRama(u, a, q);
  }

  @RequirePermission('progresion.editar')
  @Get('pendientes-detalle')
  obtenerPendientesDetalle(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(PanelProgresionQuerySchema)) q: PanelProgresionQueryDto,
  ) {
    return this.progresion.obtenerPendientesDetalle(u, a, q.unidadId);
  }

  @RequirePermission('progresion.editar')
  @Get('ceremonias/pendientes')
  listarCeremoniasPendientes(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(PanelProgresionQuerySchema)) q: PanelProgresionQueryDto,
  ) {
    return this.progresion.listarCeremoniasPendientes(u, a, q.unidadId);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'InsigniaMiembro', accion: 'EDITAR' })
  @Post('ceremonias/entregar-lote')
  entregarInsigniasLote(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(EntregarInsigniasLoteSchema)) dto: EntregarInsigniasLoteDto,
  ) {
    return this.progresion.entregarInsigniasLote(u, a, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'InsigniaMiembro', accion: 'CREAR' })
  @Post('insignias/lote')
  crearInsigniasLote(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearInsigniasLoteSchema)) dto: CrearInsigniasLoteDto,
  ) {
    return this.progresion.crearInsigniasLote(u, a, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'ProgresoMiembro', accion: 'EDITAR' })
  @Post('hitos/lote')
  actualizarHitoLote(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ActualizarHitoLoteSchema)) dto: ActualizarHitoLoteDto,
  ) {
    return this.progresion.actualizarHitoLote(u, a, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('catalogo')
  listarCatalogo(
    @CurrentUser() u: AuthUser,
    @Query(new ZodValidationPipe(ListarCatalogoProgresionQuerySchema))
    q: ListarCatalogoProgresionQueryDto,
  ) {
    return this.progresion.listarCatalogo(u, q);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'EtapaProgresion', accion: 'CREAR' })
  @Post('etapas')
  crearEtapa(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearEtapaProgresionSchema)) dto: CrearEtapaProgresionDto,
  ) {
    return this.progresion.crearEtapa(a, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'EtapaProgresion', accion: 'EDITAR' })
  @Patch('etapas/:id')
  editarEtapa(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarEtapaProgresionSchema)) dto: EditarEtapaProgresionDto,
  ) {
    return this.progresion.editarEtapa(a, id, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'EtapaProgresion', accion: 'ELIMINAR' })
  @Delete('etapas/:id')
  eliminarEtapa(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.progresion.eliminarEtapa(a, id);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'HitoProgresion', accion: 'CREAR' })
  @Post('hitos')
  crearHito(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearHitoProgresionSchema)) dto: CrearHitoProgresionDto,
  ) {
    return this.progresion.crearHito(a, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'HitoProgresion', accion: 'EDITAR' })
  @Patch('hitos/:id')
  editarHito(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarHitoProgresionSchema)) dto: EditarHitoProgresionDto,
  ) {
    return this.progresion.editarHito(a, id, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'HitoProgresion', accion: 'ELIMINAR' })
  @Delete('hitos/:id')
  eliminarHito(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.progresion.eliminarHito(a, id);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId')
  obtenerProgresoMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.progresion.obtenerProgresoMiembro(u, a, usuarioId);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'ProgresoMiembro', accion: 'EDITAR' })
  @Put('miembros/:usuarioId/hitos/:hitoId')
  actualizarProgresoMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('hitoId', ParseIntPipe) hitoId: number,
    @Body(new ZodValidationPipe(ActualizarProgresoMiembroSchema))
    dto: ActualizarProgresoMiembroDto,
  ) {
    return this.progresion.actualizarProgresoMiembro(u, a, usuarioId, hitoId, dto);
  }

  // ---------------- Mazos interactivos (Lobatos · Scout · Caminantes) ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId/cartas')
  obtenerCartasMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Query(new ZodValidationPipe(MazoQuerySchema)) q: MazoQueryDto,
  ) {
    return this.progresion.obtenerCartasMiembro(u, a, usuarioId, q.mazo);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'CartaExploracionMiembro', accion: 'EDITAR' })
  @Put('miembros/:usuarioId/cartas/:cartaNumero')
  actualizarCartaMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('cartaNumero', ParseIntPipe) cartaNumero: number,
    @Query(new ZodValidationPipe(MazoQuerySchema)) q: MazoQueryDto,
    @Body(new ZodValidationPipe(ActualizarCartaMiembroSchema))
    dto: ActualizarCartaMiembroDto,
  ) {
    return this.progresion.actualizarCartaMiembro(u, a, usuarioId, cartaNumero, dto, q.mazo);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'ProgresoDesafioCarta', accion: 'EDITAR' })
  @Put('miembros/:usuarioId/cartas/:cartaNumero/desafios/:desafioCodigo')
  actualizarDesafioCarta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('cartaNumero', ParseIntPipe) cartaNumero: number,
    @Param('desafioCodigo') desafioCodigo: string,
    @Query(new ZodValidationPipe(MazoQuerySchema)) q: MazoQueryDto,
    @Body(new ZodValidationPipe(ActualizarDesafioCartaSchema))
    dto: ActualizarDesafioCartaDto,
  ) {
    return this.progresion.actualizarDesafioCarta(
      u,
      a,
      usuarioId,
      cartaNumero,
      desafioCodigo,
      dto,
      q.mazo,
    );
  }

  // ---------------- Acciones propias por carta (Caminantes / Lobatos) ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'AccionPropiaCarta', accion: 'CREAR' })
  @Post('miembros/:usuarioId/cartas/:cartaNumero/acciones-propias')
  crearAccionPropiaCarta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('cartaNumero', ParseIntPipe) cartaNumero: number,
    @Query(new ZodValidationPipe(MazoQuerySchema)) q: MazoQueryDto,
    @Body(new ZodValidationPipe(CrearAccionPropiaCartaSchema)) dto: CrearAccionPropiaCartaDto,
  ) {
    return this.progresion.crearAccionPropiaCarta(u, a, usuarioId, cartaNumero, dto, q.mazo);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'AccionPropiaCarta', accion: 'EDITAR' })
  @Patch('miembros/:usuarioId/acciones-propias/:accionId')
  actualizarAccionPropiaCarta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('accionId', ParseIntPipe) accionId: number,
    @Body(new ZodValidationPipe(ActualizarAccionPropiaCartaSchema))
    dto: ActualizarAccionPropiaCartaDto,
  ) {
    return this.progresion.actualizarAccionPropiaCarta(u, a, usuarioId, accionId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'AccionPropiaCarta', accion: 'ELIMINAR' })
  @Delete('miembros/:usuarioId/acciones-propias/:accionId')
  eliminarAccionPropiaCarta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('accionId', ParseIntPipe) accionId: number,
  ) {
    return this.progresion.eliminarAccionPropiaCarta(u, a, usuarioId, accionId);
  }

  // ---------------- Plan Personal Rover y Metas ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId/rover')
  obtenerPlanRover(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.progresion.obtenerPlanRover(u, a, usuarioId);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'PlanPersonalRover', accion: 'EDITAR' })
  @Put('miembros/:usuarioId/rover/plan')
  actualizarPlanRover(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(ActualizarPlanPersonalRoverSchema))
    dto: ActualizarPlanPersonalRoverDto,
  ) {
    return this.progresion.actualizarPlanRover(u, a, usuarioId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'MetaPlanPersonal', accion: 'CREAR' })
  @Post('miembros/:usuarioId/rover/metas')
  crearMetaRover(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(CrearMetaPlanPersonalSchema)) dto: CrearMetaPlanPersonalDto,
  ) {
    return this.progresion.crearMetaRover(u, a, usuarioId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'MetaPlanPersonal', accion: 'EDITAR' })
  @Patch('miembros/:usuarioId/rover/metas/:metaId')
  actualizarMetaRover(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('metaId', ParseIntPipe) metaId: number,
    @Body(new ZodValidationPipe(ActualizarMetaPlanPersonalSchema))
    dto: ActualizarMetaPlanPersonalDto,
  ) {
    return this.progresion.actualizarMetaRover(u, a, usuarioId, metaId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'MetaPlanPersonal', accion: 'ELIMINAR' })
  @Delete('miembros/:usuarioId/rover/metas/:metaId')
  eliminarMetaRover(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('metaId', ParseIntPipe) metaId: number,
  ) {
    return this.progresion.eliminarMetaRover(u, a, usuarioId, metaId);
  }

  // ---------------- Experiencias de Rama (Caminantes y Rovers) ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId/experiencias')
  listarExperienciasRama(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Query(new ZodValidationPipe(ListarExperienciasQuerySchema)) q: ListarExperienciasQueryDto,
  ) {
    return this.progresion.listarExperienciasRama(u, a, usuarioId, q);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'ExperienciaRamaMiembro', accion: 'CREAR' })
  @Post('miembros/:usuarioId/experiencias')
  crearExperienciaRama(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(CrearExperienciaRamaSchema)) dto: CrearExperienciaRamaDto,
  ) {
    return this.progresion.crearExperienciaRama(u, a, usuarioId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'ExperienciaRamaMiembro', accion: 'EDITAR' })
  @Patch('miembros/:usuarioId/experiencias/:experienciaId')
  actualizarExperienciaRama(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('experienciaId', ParseIntPipe) experienciaId: number,
    @Body(new ZodValidationPipe(ActualizarExperienciaRamaSchema)) dto: ActualizarExperienciaRamaDto,
  ) {
    return this.progresion.actualizarExperienciaRama(u, a, usuarioId, experienciaId, dto);
  }

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'ExperienciaRamaMiembro', accion: 'ELIMINAR' })
  @Delete('miembros/:usuarioId/experiencias/:experienciaId')
  eliminarExperienciaRama(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('experienciaId', ParseIntPipe) experienciaId: number,
  ) {
    return this.progresion.eliminarExperienciaRama(u, a, usuarioId, experienciaId);
  }

  // ---------------- Insignias, Promesa, Especialidades y Reconocimientos ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId/insignias')
  listarInsigniasMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.progresion.listarInsigniasMiembro(u, a, usuarioId);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'InsigniaMiembro', accion: 'CREAR' })
  @Post('miembros/:usuarioId/insignias')
  crearInsigniaMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(CrearInsigniaMiembroSchema)) dto: CrearInsigniaMiembroDto,
  ) {
    return this.progresion.crearInsigniaMiembro(u, a, usuarioId, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'InsigniaMiembro', accion: 'EDITAR' })
  @Patch('miembros/:usuarioId/insignias/:insigniaId')
  actualizarInsigniaMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('insigniaId', ParseIntPipe) insigniaId: number,
    @Body(new ZodValidationPipe(ActualizarInsigniaMiembroSchema)) dto: ActualizarInsigniaMiembroDto,
  ) {
    return this.progresion.actualizarInsigniaMiembro(u, a, usuarioId, insigniaId, dto);
  }

  @RequirePermission('progresion.editar')
  @Auditar({ entidad: 'InsigniaMiembro', accion: 'ELIMINAR' })
  @Delete('miembros/:usuarioId/insignias/:insigniaId')
  eliminarInsigniaMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('insigniaId', ParseIntPipe) insigniaId: number,
  ) {
    return this.progresion.eliminarInsigniaMiembro(u, a, usuarioId, insigniaId);
  }
}
