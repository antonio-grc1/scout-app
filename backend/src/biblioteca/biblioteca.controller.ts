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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { enviarArchivoInline } from '../common/storage/descarga.util.js';
import { LIMITE_PDF_R2_BYTES } from '../common/storage/storage.service.js';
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

interface ArchivoMultipartSubido {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Controller('biblioteca')
export class BibliotecaController {
  constructor(private readonly biblioteca: BibliotecaService) {}

  @RequirePermission('biblioteca.ver')
  @PermitirAutogestionPropia()
  @Get('config')
  obtenerConfig() {
    return this.biblioteca.obtenerConfig();
  }

  @RequirePermission('biblioteca.editar')
  @Post('archivo')
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: LIMITE_PDF_R2_BYTES },
      defParamCharset: 'utf8',
    } as Parameters<typeof FileInterceptor>[1]),
  )
  subirArchivo(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @UploadedFile() file: ArchivoMultipartSubido | undefined,
  ) {
    return this.biblioteca.subirArchivoMultipart(u, a, file);
  }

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
    enviarArchivoInline(res, archivo);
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
