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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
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
  CrearRecursoBibliotecaSchema,
  EditarRecursoBibliotecaSchema,
  ListarRecursosBibliotecaQuerySchema,
  type CrearRecursoBibliotecaDto,
  type EditarRecursoBibliotecaDto,
  type ListarRecursosBibliotecaQueryDto,
} from './biblioteca.dto.js';
import { BibliotecaService } from './biblioteca.service.js';

@Controller('biblioteca')
export class BibliotecaController {
  constructor(private readonly biblioteca: BibliotecaService) {}

  @RequirePermission('biblioteca.ver')
  @PermitirAutogestionPropia()
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarRecursosBibliotecaQuerySchema))
    q: ListarRecursosBibliotecaQueryDto,
  ) {
    return this.biblioteca.listar(u, a, q);
  }

  @RequirePermission('biblioteca.ver')
  @PermitirAutogestionPropia()
  @Get(':id/archivo')
  async descargarArchivo(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const archivo = await this.biblioteca.obtenerArchivo(u, a, id);
    res.setHeader('Content-Type', archivo.mimeType);
    res.setHeader('Content-Length', String(archivo.tamanoBytes));
    res.setHeader('Content-Disposition', `inline; filename="${archivo.nombreOriginal}"`);
    res.send(archivo.contenido);
  }

  @RequirePermission('biblioteca.editar')
  @Auditar({ entidad: 'RecursoBiblioteca', accion: 'CREAR' })
  @Post()
  crear(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearRecursoBibliotecaSchema)) dto: CrearRecursoBibliotecaDto,
  ) {
    return this.biblioteca.crear(u, a, dto);
  }

  @RequirePermission('biblioteca.editar')
  @Auditar({ entidad: 'RecursoBiblioteca', accion: 'EDITAR' })
  @Patch(':id')
  editar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarRecursoBibliotecaSchema)) dto: EditarRecursoBibliotecaDto,
  ) {
    return this.biblioteca.editar(u, a, id, dto);
  }

  @RequirePermission('biblioteca.editar')
  @Auditar({ entidad: 'RecursoBiblioteca', accion: 'ELIMINAR' })
  @Delete(':id')
  eliminar(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.biblioteca.eliminar(a, id);
  }
}
