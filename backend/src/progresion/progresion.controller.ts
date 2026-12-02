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
  ActualizarCartaMiembroSchema,
  ActualizarDesafioCartaSchema,
  ActualizarProgresoMiembroSchema,
  CrearEtapaProgresionSchema,
  CrearHitoProgresionSchema,
  EditarEtapaProgresionSchema,
  EditarHitoProgresionSchema,
  ListarCatalogoProgresionQuerySchema,
  type ActualizarCartaMiembroDto,
  type ActualizarDesafioCartaDto,
  type ActualizarProgresoMiembroDto,
  type CrearEtapaProgresionDto,
  type CrearHitoProgresionDto,
  type EditarEtapaProgresionDto,
  type EditarHitoProgresionDto,
  type ListarCatalogoProgresionQueryDto,
} from './progresion.dto.js';
import { ProgresionService } from './progresion.service.js';

@Controller('progresion')
export class ProgresionController {
  constructor(private readonly progresion: ProgresionService) {}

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

  // ---------------- Cartas de Exploración (Rama Scout) ----------------

  @RequirePermission('progresion.ver')
  @PermitirAutogestionPropia()
  @Get('miembros/:usuarioId/cartas')
  obtenerCartasMiembro(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.progresion.obtenerCartasMiembro(u, a, usuarioId);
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
    @Body(new ZodValidationPipe(ActualizarCartaMiembroSchema))
    dto: ActualizarCartaMiembroDto,
  ) {
    return this.progresion.actualizarCartaMiembro(u, a, usuarioId, cartaNumero, dto);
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
    );
  }
}
