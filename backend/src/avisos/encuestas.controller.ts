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
  PermitirAutogestionPropia,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  CambiarEstadoEncuestaSchema,
  CrearEncuestaSchema,
  ListarEncuestasQuerySchema,
  VotarEncuestaSchema,
  type CambiarEstadoEncuestaDto,
  type CrearEncuestaDto,
  type ListarEncuestasQueryDto,
  type VotarEncuestaDto,
} from './encuestas.dto.js';
import { EncuestasService } from './encuestas.service.js';

@Controller('avisos/encuestas')
export class EncuestasController {
  constructor(private readonly encuestas: EncuestasService) {}

  @RequirePermission('avisos.ver')
  @PermitirAutogestionPropia()
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Query(new ZodValidationPipe(ListarEncuestasQuerySchema)) q: ListarEncuestasQueryDto,
  ) {
    return this.encuestas.listar(u, q);
  }

  @RequirePermission('avisos.editar')
  @Auditar({ entidad: 'Encuesta', accion: 'CREAR' })
  @Post()
  crear(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearEncuestaSchema)) dto: CrearEncuestaDto,
  ) {
    return this.encuestas.crear(u, a, dto);
  }

  @RequirePermission('avisos.ver')
  @PermitirAutogestionPropia()
  @Post(':id/votar')
  votar(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(VotarEncuestaSchema)) dto: VotarEncuestaDto,
  ) {
    return this.encuestas.votar(u, id, dto);
  }

  @RequirePermission('avisos.editar')
  @Auditar({ entidad: 'Encuesta', accion: 'EDITAR' })
  @Patch(':id/estado')
  cambiarEstado(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(CambiarEstadoEncuestaSchema)) dto: CambiarEstadoEncuestaDto,
  ) {
    return this.encuestas.cambiarEstado(u, a, id, dto);
  }

  @RequirePermission('avisos.editar')
  @Auditar({ entidad: 'Encuesta', accion: 'ELIMINAR' })
  @Delete(':id')
  eliminar(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.encuestas.eliminar(a, id);
  }
}
