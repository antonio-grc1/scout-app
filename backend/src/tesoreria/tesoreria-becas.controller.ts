import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  RequireAnyPermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  GuardarBecaSchema,
  GuardarSeguimientoMorosidadSchema,
  ListarBecasQuerySchema,
  ListarSeguimientosMorosidadQuerySchema,
  type GuardarBecaDto,
  type GuardarSeguimientoMorosidadDto,
  type ListarBecasQueryDto,
  type ListarSeguimientosMorosidadQueryDto,
} from './tesoreria-becas.dto.js';
import { TesoreriaBecasService } from './tesoreria-becas.service.js';

@Controller('tesoreria')
export class TesoreriaBecasController {
  constructor(private readonly becas: TesoreriaBecasService) {}

  @RequireAnyPermission('cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar')
  @Get('becas')
  listarBecas(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarBecasQuerySchema)) q: ListarBecasQueryDto,
  ) {
    return this.becas.listarBecas(a, q);
  }

  @RequireAnyPermission('cobranzas.editar', 'caja.editar')
  @Auditar({ entidad: 'BecaMiembro', accion: 'GUARDAR' })
  @Put('becas/:usuarioId')
  guardarBeca(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(GuardarBecaSchema)) dto: GuardarBecaDto,
  ) {
    return this.becas.guardarBeca(u, a, usuarioId, dto);
  }

  @RequireAnyPermission('cobranzas.editar', 'caja.editar')
  @Auditar({ entidad: 'BecaMiembro', accion: 'DESACTIVAR' })
  @Delete('becas/:id')
  desactivarBeca(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.becas.desactivarBeca(u, a, id);
  }

  @RequireAnyPermission('cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar')
  @Get('morosidad/seguimientos')
  listarSeguimientos(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarSeguimientosMorosidadQuerySchema))
    q: ListarSeguimientosMorosidadQueryDto,
  ) {
    return this.becas.listarSeguimientos(a, q);
  }

  @RequireAnyPermission('cobranzas.editar', 'caja.editar')
  @Auditar({ entidad: 'SeguimientoMorosidad', accion: 'GUARDAR' })
  @Put('morosidad/seguimientos/:usuarioId')
  guardarSeguimiento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Body(new ZodValidationPipe(GuardarSeguimientoMorosidadSchema))
    dto: GuardarSeguimientoMorosidadDto,
  ) {
    return this.becas.guardarSeguimiento(u, a, usuarioId, dto);
  }
}
