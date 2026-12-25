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
  ActualizarElementoInventarioSchema,
  ActualizarNecesidadInventarioSchema,
  CrearElementoInventarioSchema,
  CrearNecesidadInventarioSchema,
  ListarElementosInventarioQuerySchema,
  ListarNecesidadesInventarioQuerySchema,
  type ActualizarElementoInventarioDto,
  type ActualizarNecesidadInventarioDto,
  type CrearElementoInventarioDto,
  type CrearNecesidadInventarioDto,
  type ListarElementosInventarioQueryDto,
  type ListarNecesidadesInventarioQueryDto,
} from './inventario.dto.js';
import { InventarioService } from './inventario.service.js';

@Controller('inventario')
export class InventarioController {
  constructor(private readonly inventario: InventarioService) {}

  @RequirePermission('inventario.ver')
  @Get('unidades-accesibles')
  listarUnidadesAccesibles(@Alcance() a: AlcanceAcceso) {
    return this.inventario.listarUnidadesAccesibles(a);
  }

  @RequirePermission('inventario.ver')
  @Get('elementos')
  listarElementos(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarElementosInventarioQuerySchema))
    q: ListarElementosInventarioQueryDto,
  ) {
    return this.inventario.listarElementos(a, q);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'ElementoInventario', accion: 'CREAR' })
  @Post('elementos')
  crearElemento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearElementoInventarioSchema)) dto: CrearElementoInventarioDto,
  ) {
    return this.inventario.crearElemento(u, a, dto);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'ElementoInventario', accion: 'EDITAR' })
  @Patch('elementos/:id')
  actualizarElemento(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarElementoInventarioSchema))
    dto: ActualizarElementoInventarioDto,
  ) {
    return this.inventario.actualizarElemento(a, id, dto);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'ElementoInventario', accion: 'ELIMINAR' })
  @Delete('elementos/:id')
  eliminarElemento(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventario.eliminarElemento(a, id);
  }

  @RequirePermission('inventario.ver')
  @Get('necesidades')
  listarNecesidades(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarNecesidadesInventarioQuerySchema))
    q: ListarNecesidadesInventarioQueryDto,
  ) {
    return this.inventario.listarNecesidades(a, q);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'NecesidadInventario', accion: 'CREAR' })
  @Post('necesidades')
  crearNecesidad(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearNecesidadInventarioSchema)) dto: CrearNecesidadInventarioDto,
  ) {
    return this.inventario.crearNecesidad(u, a, dto);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'NecesidadInventario', accion: 'EDITAR' })
  @Patch('necesidades/:id')
  actualizarNecesidad(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarNecesidadInventarioSchema))
    dto: ActualizarNecesidadInventarioDto,
  ) {
    return this.inventario.actualizarNecesidad(u, a, id, dto);
  }

  @RequirePermission('inventario.editar')
  @Auditar({ entidad: 'NecesidadInventario', accion: 'ELIMINAR' })
  @Delete('necesidades/:id')
  eliminarNecesidad(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventario.eliminarNecesidad(a, id);
  }
}
