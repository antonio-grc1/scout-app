import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Put,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'crypto';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import { Alcance, Public, RequirePermission } from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso } from '../common/types/auth.types.js';
import { env } from '../config/env.js';
import { GuardarConfigRecordatoriosSchema, type GuardarConfigRecordatoriosDto } from './recordatorios.dto.js';
import { RecordatoriosService } from './recordatorios.service.js';

function secretoValido(recibido: string | undefined, esperado: string): boolean {
  if (!recibido) return false;
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

const assertGlobal = (alcance: AlcanceAcceso) => {
  if (alcance.tipo !== 'GLOBAL') {
    throw new ForbiddenException('Los recordatorios automáticos solo los configura un perfil global');
  }
};

@Controller()
export class RecordatoriosController {
  constructor(private readonly recordatorios: RecordatoriosService) {}

  /** Chequeo liviano para el monitoreo y para mantener despierto el servidor (no toca la base). */
  @Public()
  @Get('salud')
  salud() {
    return { ok: true };
  }

  /** Lo llama el cron diario (GitHub Actions) con el header X-Cron-Secret. */
  @Public()
  @Post('tareas/recordatorios')
  @HttpCode(200)
  ejecutarDesdeCron(@Headers('x-cron-secret') secreto?: string) {
    if (!env.CRON_SECRET) throw new ServiceUnavailableException('Las tareas programadas no están configuradas');
    if (!secretoValido(secreto, env.CRON_SECRET)) throw new UnauthorizedException();
    return this.recordatorios.ejecutar();
  }

  @RequirePermission('organizacion.editar')
  @Get('configuracion/recordatorios')
  obtener(@Alcance() a: AlcanceAcceso) {
    assertGlobal(a);
    return this.recordatorios.obtenerConfig();
  }

  @RequirePermission('organizacion.editar')
  @Auditar({ entidad: 'Recordatorios', accion: 'EDITAR' })
  @Put('configuracion/recordatorios')
  guardar(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(GuardarConfigRecordatoriosSchema)) dto: GuardarConfigRecordatoriosDto,
  ) {
    assertGlobal(a);
    return this.recordatorios.guardarConfig(dto);
  }

  /** "Ejecutar ahora" desde la app. */
  @RequirePermission('organizacion.editar')
  @Auditar({ entidad: 'Recordatorios', accion: 'EJECUTAR' })
  @Post('configuracion/recordatorios/ejecutar')
  @HttpCode(200)
  ejecutarAhora(@Alcance() a: AlcanceAcceso) {
    assertGlobal(a);
    return this.recordatorios.ejecutar();
  }
}
