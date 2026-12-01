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
  ConsultarCalendarioSchema,
  CrearActividadCalendarioSchema,
  EditarActividadCalendarioSchema,
  type ConsultarCalendarioDto,
  type CrearActividadCalendarioDto,
  type EditarActividadCalendarioDto,
} from './calendario.dto.js';
import { CalendarioService } from './calendario.service.js';

@Controller('calendario')
export class CalendarioController {
  constructor(private readonly calendario: CalendarioService) {}

  @RequirePermission('calendario.ver')
  @PermitirAutogestionPropia()
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ConsultarCalendarioSchema)) q: ConsultarCalendarioDto,
  ) {
    return this.calendario.listarUnificado(u, a, q);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'CREAR' })
  @Post('actividades')
  crearActividad(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearActividadCalendarioSchema)) dto: CrearActividadCalendarioDto,
  ) {
    return this.calendario.crearActividad(u, a, dto);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'EDITAR' })
  @Patch('actividades/:id')
  editarActividad(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarActividadCalendarioSchema)) dto: EditarActividadCalendarioDto,
  ) {
    return this.calendario.editarActividad(a, id, dto);
  }

  @RequirePermission('calendario.editar')
  @Auditar({ entidad: 'ActividadCalendario', accion: 'ELIMINAR' })
  @Delete('actividades/:id')
  eliminarActividad(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.calendario.eliminarActividad(a, id);
  }
}
