import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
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
  RequireAnyPermission,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { Idempotente } from '../common/idempotencia/idempotencia.interceptor.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { enviarArchivoInline } from '../common/storage/descarga.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  AprobarComprobanteSchema,
  InformarComprobanteSchema,
  ListarComprobantesQuerySchema,
  RechazarComprobanteSchema,
  type AprobarComprobanteDto,
  type InformarComprobanteDto,
  type ListarComprobantesQueryDto,
  type RechazarComprobanteDto,
} from './tesoreria-comprobantes.dto.js';
import { TesoreriaComprobantesService } from './tesoreria-comprobantes.service.js';

@Controller('tesoreria/comprobantes')
export class TesoreriaComprobantesController {
  constructor(private readonly comprobantes: TesoreriaComprobantesService) {}

  /** Comprobantes enviados por el usuario autenticado (o asociados a él). */
  @RequirePermission('cobranzas.ver')
  @PermitirAutogestionPropia()
  @Get('mios')
  listarMios(@CurrentUser() u: AuthUser) {
    return this.comprobantes.listarMios(u.sub);
  }

  /** A dónde transferir y qué cuotas impagas tiene la familia del usuario autenticado. */
  @RequirePermission('cobranzas.ver')
  @PermitirAutogestionPropia()
  @Get('para-pagar')
  datosParaPagar(@CurrentUser() u: AuthUser) {
    return this.comprobantes.datosParaPagar(u.sub);
  }

  /** Subir comprobante de transferencia desde Mi Espacio. */
  @RequirePermission('cobranzas.ver')
  @PermitirAutogestionPropia()
  @Idempotente()
  @Auditar({ entidad: 'ComprobanteTransferencia', accion: 'CREAR' })
  @Post()
  informar(
    @CurrentUser() u: AuthUser,
    @Body(new ZodValidationPipe(InformarComprobanteSchema)) dto: InformarComprobanteDto,
  ) {
    return this.comprobantes.informar(u, dto);
  }

  /** Bandeja de revisión para Tesorería / Educadores / Eventos de rama según alcance. */
  @RequireAnyPermission('cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar', 'eventos.editar')
  @Get()
  listarGestion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarComprobantesQuerySchema)) q: ListarComprobantesQueryDto,
  ) {
    return this.comprobantes.listarGestion(a, q, u);
  }

  /** Descarga/vista previa autenticada del archivo adjunto del comprobante. */
  @RequireAnyPermission('cobranzas.ver', 'eventos.editar')
  @PermitirAutogestionPropia()
  @Get(':id/archivo')
  async descargarArchivo(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const archivo = await this.comprobantes.obtenerArchivo(u, a, id);
    enviarArchivoInline(res, archivo);
  }

  /** Aprobar comprobante y acreditar el pago real en Tesorería o en el evento de rama. */
  @RequireAnyPermission('cobranzas.editar', 'caja.editar', 'eventos.editar')
  @Auditar({ entidad: 'ComprobanteTransferencia', accion: 'APROBAR' })
  @Post(':id/aprobar')
  aprobar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(AprobarComprobanteSchema)) dto: AprobarComprobanteDto,
  ) {
    return this.comprobantes.aprobar(u, a, id, dto);
  }

  /** Rechazar comprobante con motivo visible para la familia. */
  @RequireAnyPermission('cobranzas.editar', 'caja.editar', 'eventos.editar')
  @Auditar({ entidad: 'ComprobanteTransferencia', accion: 'RECHAZAR' })
  @Post(':id/rechazar')
  rechazar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(RechazarComprobanteSchema)) dto: RechazarComprobanteDto,
  ) {
    return this.comprobantes.rechazar(u, a, id, dto);
  }

  /** Cancelar un comprobante propio mientras sigue en revisión. */
  @RequirePermission('cobranzas.ver')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'ComprobanteTransferencia', accion: 'ELIMINAR' })
  @Delete(':id')
  cancelarMio(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.comprobantes.cancelarMio(u, id);
  }
}
