import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequireAnyPermission,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { Auditar } from '../auditoria/auditoria.interceptor.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual } from '../common/utils/fechas.util.js';
import {
  CrearPlantillaSchema,
  EditarPlantillaSchema,
  GuardarEntregaSchema,
  ListarEntregasQuerySchema,
  PrepararPlantillasCicloSchema,
  type CrearPlantillaDto,
  type EditarPlantillaDto,
  type GuardarEntregaDto,
  type ListarEntregasQueryDto,
  type PrepararPlantillasCicloDto,
} from './legajos.dto.js';
import { LegajosService } from './legajos.service.js';

const VER = 'legajos.ver';
const COMPLETAR = 'legajos.editar';
const VALIDAR_FISICO = 'legajos.editar';
const PLANTILLAS_GESTIONAR = 'plantillas.editar';

@Controller('legajos')
export class LegajosController {
  constructor(private readonly legajos: LegajosService) {}

  // ---------------- Plantillas ----------------
  @RequireAnyPermission(VER, 'plantillas.ver', PLANTILLAS_GESTIONAR)
  @PermitirAutogestionPropia()
  @Get('plantillas')
  listarPlantillas(
    @Alcance() alcance: AlcanceAcceso,
    @Query('incluirInactivas', new ParseBoolPipe({ optional: true })) inc?: boolean,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.legajos.listarPlantillas(alcance, inc ?? false, cicloAnio);
  }

  /** Qué documentos del año anterior se copiarían a `cicloAnio` y cuáles ya están. */
  @RequirePermission(PLANTILLAS_GESTIONAR)
  @Get('plantillas/preparacion')
  previsualizarPlantillasCiclo(
    @Alcance() a: AlcanceAcceso,
    @Query('cicloAnio', ParseIntPipe) cicloAnio: number,
  ) {
    return this.legajos.previsualizarPlantillasCiclo(a, cicloAnio);
  }

  @RequirePermission(PLANTILLAS_GESTIONAR)
  @Auditar({ entidad: 'PlantillaFormulario', accion: 'COPIAR_CICLO' })
  @Post('plantillas/preparar-ciclo')
  prepararPlantillasCiclo(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(PrepararPlantillasCicloSchema)) dto: PrepararPlantillasCicloDto,
  ) {
    return this.legajos.prepararPlantillasCiclo(a, dto);
  }

  @RequireAnyPermission(VER, 'plantillas.ver', PLANTILLAS_GESTIONAR)
  @PermitirAutogestionPropia()
  @Get('plantillas/:id')
  obtenerPlantilla(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.legajos.obtenerPlantilla(id, a);
  }

  @RequirePermission(PLANTILLAS_GESTIONAR)
  @Auditar({ entidad: 'PlantillaFormulario', accion: 'CREAR' })
  @Post('plantillas')
  crearPlantilla(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearPlantillaSchema)) dto: CrearPlantillaDto,
  ) {
    return this.legajos.crearPlantilla(a, dto);
  }

  @RequirePermission(PLANTILLAS_GESTIONAR)
  @Auditar({ entidad: 'PlantillaFormulario', accion: 'EDITAR' })
  @Patch('plantillas/:id')
  editarPlantilla(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarPlantillaSchema)) dto: EditarPlantillaDto,
  ) {
    return this.legajos.editarPlantilla(a, id, dto);
  }

  // ---------------- Precarga y Guardado ----------------
  @RequirePermission(COMPLETAR)
  @PermitirAutogestionPropia()
  @Get('miembro/:usuarioId/plantilla/:plantillaId/precarga')
  obtenerPrecarga(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
    @Param('plantillaId', ParseIntPipe) plantillaId: number,
    @Query('cicloAnio', ParseIntPipe) cicloAnio: number,
  ) {
    return this.legajos.obtenerDatosPrecarga(a, usuarioId, plantillaId, cicloAnio, u.sub);
  }

  @RequirePermission(COMPLETAR)
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'EntregaFormulario', accion: 'GUARDAR' })
  @Post('entregas')
  guardarEntrega(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(GuardarEntregaSchema)) dto: GuardarEntregaDto,
  ) {
    return this.legajos.guardarEntrega(u, a, dto);
  }

  @RequirePermission(VER)
  @PermitirAutogestionPropia()
  @Get('entregas')
  listarEntregas(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarEntregasQuerySchema)) q: ListarEntregasQueryDto,
  ) {
    return this.legajos.listarEntregas(a, q, u.sub);
  }

  @RequirePermission(VER)
  @Get('colaboradores-adultos')
  listarColaboradoresAdultos(
    @Alcance() a: AlcanceAcceso,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.legajos.listarColaboradoresAdultos(a, cicloAnio ?? anioActual());
  }

  // ---------------- Verificación / Validación QR ----------------
  /**
   * Endpoint de lectura del QR escaneado por el educador o verificado con permiso
   */
  @RequireAnyPermission(VALIDAR_FISICO, VER)
  @Get('qr/verificar/:hash')
  verificarQr(@Alcance() a: AlcanceAcceso, @Param('hash') hash: string) {
    return this.legajos.verificarQr(a, hash);
  }

  /**
   * El educador valida físicamente la firma tras escanear el QR
   */
  @RequirePermission(VALIDAR_FISICO)
  @Auditar({ entidad: 'EntregaFormulario', accion: 'VALIDAR_QR' })
  @Post('qr/validar/:hash')
  @HttpCode(200)
  validarFisico(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('hash') hash: string,
  ) {
    return this.legajos.validarFisico(u, a, hash);
  }
}
