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
import { enviarArchivoInline } from '../common/storage/descarga.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  ActualizarDocumentoEducadorSchema,
  CrearDocumentoEducadorSchema,
  ListarDocumentosEducadorQuerySchema,
  type ActualizarDocumentoEducadorDto,
  type CrearDocumentoEducadorDto,
  type ListarDocumentosEducadorQueryDto,
} from './documentos-educador.dto.js';
import { DocumentosEducadorService } from './documentos-educador.service.js';

@Controller('legajos/educadores-docs')
export class DocumentosEducadorController {
  constructor(private readonly docs: DocumentosEducadorService) {}

  @RequirePermission('legajos.ver')
  @PermitirAutogestionPropia()
  @Get('educadores')
  listarEducadores(@CurrentUser() u: AuthUser, @Alcance() a: AlcanceAcceso) {
    return this.docs.listarEducadoresAccesibles(u, a);
  }

  @RequirePermission('legajos.ver')
  @PermitirAutogestionPropia()
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarDocumentosEducadorQuerySchema))
    q: ListarDocumentosEducadorQueryDto,
  ) {
    return this.docs.listar(u, a, q);
  }

  @RequirePermission('legajos.editar')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'DocumentoEducador', accion: 'CREAR' })
  @Post()
  crear(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearDocumentoEducadorSchema)) dto: CrearDocumentoEducadorDto,
  ) {
    return this.docs.crear(u, a, dto);
  }

  @RequirePermission('legajos.editar')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'DocumentoEducador', accion: 'EDITAR' })
  @Patch(':id')
  actualizar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarDocumentoEducadorSchema))
    dto: ActualizarDocumentoEducadorDto,
  ) {
    return this.docs.actualizar(u, a, id, dto);
  }

  @RequirePermission('legajos.editar')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'DocumentoEducador', accion: 'ELIMINAR' })
  @Delete(':id')
  eliminar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.docs.eliminar(u, a, id);
  }

  @RequirePermission('legajos.ver')
  @PermitirAutogestionPropia()
  @Get(':id/archivo')
  async descargarArchivo(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const archivo = await this.docs.obtenerArchivo(u, a, id);
    enviarArchivoInline(res, archivo);
  }
}
