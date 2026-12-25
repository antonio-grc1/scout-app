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
  UseGuards,
} from '@nestjs/common';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  Public,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { PreinscripcionRateLimitGuard } from './preinscripcion-rate-limit.guard.js';
import {
  ActualizarPreinscripcionSchema,
  ConvertirPreinscripcionSchema,
  CrearPreinscripcionPublicaSchema,
  ListarPreinscripcionesQuerySchema,
  type ActualizarPreinscripcionDto,
  type ConvertirPreinscripcionDto,
  type CrearPreinscripcionPublicaDto,
  type ListarPreinscripcionesQueryDto,
} from './preinscripciones.dto.js';
import { PreinscripcionesService } from './preinscripciones.service.js';

@Controller('miembros/preinscripciones')
export class PreinscripcionesController {
  constructor(private readonly preinscripciones: PreinscripcionesService) {}

  @Public()
  @Get('publico/info')
  obtenerInfoPublica() {
    return this.preinscripciones.obtenerInfoPublica();
  }

  @Public()
  @UseGuards(PreinscripcionRateLimitGuard)
  @Post('publico')
  crearPublica(
    @Body(new ZodValidationPipe(CrearPreinscripcionPublicaSchema))
    dto: CrearPreinscripcionPublicaDto,
  ) {
    return this.preinscripciones.crearPublica(dto);
  }

  @RequirePermission('padron.ver')
  @Get()
  listar(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarPreinscripcionesQuerySchema))
    q: ListarPreinscripcionesQueryDto,
  ) {
    return this.preinscripciones.listar(a, q);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'Preinscripcion', accion: 'EDITAR' })
  @Patch(':id')
  actualizar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarPreinscripcionSchema))
    dto: ActualizarPreinscripcionDto,
  ) {
    return this.preinscripciones.actualizar(u, a, id, dto);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'Preinscripcion', accion: 'CONVERTIR' })
  @Post(':id/convertir')
  convertir(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ConvertirPreinscripcionSchema))
    dto: ConvertirPreinscripcionDto,
  ) {
    return this.preinscripciones.convertirAMiembro(u, a, id, dto);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'Preinscripcion', accion: 'ELIMINAR' })
  @Delete(':id')
  eliminar(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.preinscripciones.eliminar(a, id);
  }
}
