import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseBoolPipe,
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { TipoEvento } from '@prisma/client';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequireAnyPermission,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { Idempotente } from '../common/idempotencia/idempotencia.interceptor.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { resolverAlcance } from '../common/scope/alcance.util.js';
import { enviarArchivoInline } from '../common/storage/descarga.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  AcreditarGananciasEventoSchema,
  ActualizarCuentaFinancieraSchema,
  ActualizarDescuentoFamiliaSchema,
  ActualizarEventoSchema,
  ActualizarGastoSchema,
  ActualizarPedidoEventoSchema,
  ActualizarRubroContableSchema,
  AjustarSaldoAFavorSchema,
  AplicarSaldoAFavorSchema,
  ConsultaLibroDiarioQuerySchema,
  ConsultaCuadroResultadosQuerySchema,
  ConsultaMostradorQuerySchema,
  CrearConceptoSchema,
  CrearCuentaFinancieraSchema,
  CrearEventoSchema,
  CrearPedidoEventoSchema,
  CrearPlanCuotaMensualSchema,
  CrearRubroContableSchema,
  CrearTransferenciaSchema,
  DesvincularHermanoSchema,
  EditarCargoIndividualSchema,
  EditarConceptoSchema,
  EditarPagoSchema,
  EditarPlanCuotaMensualSchema,
  GenerarCargoIndividualSchema,
  GenerarCargosSchema,
  ListarCargosQuerySchema,
  ListarGastosQuerySchema,
  ListarIngresosQuerySchema,
  ListarRubrosQuerySchema,
  PrepararPlanesCicloSchema,
  RegistrarGastoSchema,
  RegistrarIngresoSchema,
  ActualizarIngresoSchema,
  RegistrarPagoSchema,
  SincronizarMesesPlanSchema,
  ValidarTicketQrSchema,
  VincularHermanoSchema,
  type AcreditarGananciasEventoDto,
  type ActualizarCuentaFinancieraDto,
  type ActualizarDescuentoFamiliaDto,
  type ActualizarEventoDto,
  type ActualizarGastoDto,
  type ActualizarPedidoEventoDto,
  type ActualizarRubroContableDto,
  type AjustarSaldoAFavorDto,
  type AplicarSaldoAFavorDto,
  type ConsultaCuadroResultadosQueryDto,
  type ConsultaLibroDiarioQueryDto,
  type ConsultaMostradorQueryDto,
  type CrearConceptoDto,
  type CrearCuentaFinancieraDto,
  type CrearEventoDto,
  type CrearPedidoEventoDto,
  type CrearPlanCuotaMensualDto,
  type CrearRubroContableDto,
  type CrearTransferenciaDto,
  type DesvincularHermanoDto,
  type EditarCargoIndividualDto,
  type EditarConceptoDto,
  type EditarPagoDto,
  type EditarPlanCuotaMensualDto,
  type GenerarCargoIndividualDto,
  type GenerarCargosDto,
  type ListarCargosQueryDto,
  type ListarGastosQueryDto,
  type ListarIngresosQueryDto,
  type ListarRubrosQueryDto,
  type PrepararPlanesCicloDto,
  type RegistrarGastoDto,
  type RegistrarIngresoDto,
  type ActualizarIngresoDto,
  type RegistrarPagoDto,
  EnviarReciboCorreoSchema,
  type EnviarReciboCorreoDto,
  type SincronizarMesesPlanDto,
  type ValidarTicketQrDto,
  type VincularHermanoDto,
} from './tesoreria.dto.js';
import { TesoreriaService } from './tesoreria.service.js';
import { Auditar } from '../auditoria/auditoria.interceptor.js';

const CUOTAS_VER = 'cobranzas.ver';
const CUOTAS_COBRAR = 'cobranzas.editar';
const CUOTAS_AJUSTAR = 'cobranzas.editar';
const PLANES_VER = 'planes.ver';
const TESORERIA_CONCEPTOS = 'planes.editar';
const TESORERIA_CAJA = 'caja.ver';
const TESORERIA_GASTOS = 'caja.editar';
const TESORERIA_GESTIONAR = 'caja.editar';
const EVENTOS_VER = 'eventos.ver';
const EVENTOS_VENDER = 'eventos.editar';
const EVENTOS_GESTIONAR = 'eventos.editar';

/**
 * Alcance con el que se listan las cuentas. Sin `ambito` vale cualquiera de los permisos de la ruta
 * (cobrar o vender eventos también necesitan elegir cuenta).
 * - `ambito=caja`: solo el alcance de caja (`caja.ver` / `caja.editar`), para el libro diario.
 * - `ambito=cobranzas`: solo el alcance de cobro (`cobranzas.editar` / `caja.editar`), para que
 *   al registrar un pago o aprobar un comprobante no aparezcan cuentas fuera del alcance real de cobro.
 */
export function alcanceListadoCuentas(u: AuthUser, alcance: AlcanceAcceso, ambito?: string): AlcanceAcceso {
  if (ambito === undefined || ambito === '') return alcance;
  if (ambito === 'caja') {
    return resolverAlcance(u, [TESORERIA_CAJA, TESORERIA_GASTOS]) ?? { tipo: 'PROPIO', usuarioId: u.sub };
  }
  if (ambito === 'cobranzas') {
    return resolverAlcance(u, [CUOTAS_COBRAR, TESORERIA_GESTIONAR]) ?? { tipo: 'PROPIO', usuarioId: u.sub };
  }
  throw new BadRequestException('Ámbito de cuentas inválido');
}

@Controller('tesoreria')
export class TesoreriaController {
  constructor(private readonly tesoreria: TesoreriaService) {}

  // ---------------- Conceptos ----------------
  @RequireAnyPermission(PLANES_VER, CUOTAS_VER, TESORERIA_CAJA)
  @Get('conceptos')
  listarConceptos(
    @Alcance() a: AlcanceAcceso,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.tesoreria.listarConceptos(a, cicloAnio);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'ConceptoCuota', accion: 'CREAR' })
  @Idempotente()
  @Post('conceptos')
  crearConcepto(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearConceptoSchema)) dto: CrearConceptoDto,
  ) {
    return this.tesoreria.crearConcepto(a, dto);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'ConceptoCuota', accion: 'EDITAR' })
  @Patch('conceptos/:id')
  editarConcepto(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarConceptoSchema)) dto: EditarConceptoDto,
  ) {
    return this.tesoreria.editarConcepto(a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'ConceptoCuota', accion: 'ELIMINAR' })
  @Delete('conceptos/:id')
  eliminarConcepto(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarConcepto(a, id);
  }

  @RequireAnyPermission(CUOTAS_VER, CUOTAS_COBRAR, TESORERIA_CAJA, TESORERIA_GESTIONAR)
  @Get('mostrador')
  obtenerMostradorCobranzas(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ConsultaMostradorQuerySchema)) q: ConsultaMostradorQueryDto,
  ) {
    return this.tesoreria.obtenerMostradorCobranzas(a, q);
  }

  // ---------------- Grupos Familiares ----------------
  @RequireAnyPermission(CUOTAS_VER, TESORERIA_CAJA, 'padron.ver')
  @Get('familias')
  listarGruposFamiliares(@Alcance() a: AlcanceAcceso) {
    return this.tesoreria.listarGruposFamiliares(a);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR, TESORERIA_CONCEPTOS)
  @Auditar({ entidad: 'GrupoFamiliar', accion: 'EDITAR' })
  @Patch('familias/:id')
  actualizarDescuentoFamilia(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarDescuentoFamiliaSchema)) dto: ActualizarDescuentoFamiliaDto,
  ) {
    return this.tesoreria.actualizarDescuentoFamilia(a, id, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'GrupoFamiliar', accion: 'ELIMINAR' })
  @Delete('familias/:id')
  eliminarGrupoFamiliar(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.eliminarGrupoFamiliar(a, id);
  }

  @RequireAnyPermission('padron.editar', CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'GrupoFamiliar', accion: 'VINCULAR_HERMANO' })
  @Post('familias/vincular-hermano')
  vincularHermano(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(VincularHermanoSchema)) dto: VincularHermanoDto,
  ) {
    return this.tesoreria.vincularHermano(a, dto);
  }

  @RequireAnyPermission('padron.editar', CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'GrupoFamiliar', accion: 'DESVINCULAR_HERMANO' })
  @Post('familias/desvincular-hermano')
  desvincularHermano(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(DesvincularHermanoSchema)) dto: DesvincularHermanoDto,
  ) {
    return this.tesoreria.desvincularHermano(a, dto);
  }

  // ---------------- Cargos ----------------
  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'GENERAR_MASIVO' })
  @Post('cargos/generar')
  generarCargos(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(GenerarCargosSchema)) dto: GenerarCargosDto,
  ) {
    return this.tesoreria.generarCargos(a, dto);
  }

  @RequireAnyPermission(CUOTAS_COBRAR, CUOTAS_AJUSTAR, TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'CREAR' })
  @Idempotente()
  @Post('cargos/individual')
  generarCargoIndividual(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(GenerarCargoIndividualSchema)) dto: GenerarCargoIndividualDto,
  ) {
    return this.tesoreria.generarCargoIndividual(u, a, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'EDITAR' })
  @Patch('cargos/:id')
  editarCargoIndividual(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarCargoIndividualSchema)) dto: EditarCargoIndividualDto,
  ) {
    return this.tesoreria.editarCargoIndividual(a, id, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'ANULAR' })
  @Post('cargos/:id/anular')
  anularCargo(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.anularCargo(a, id);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'REACTIVAR' })
  @Post('cargos/:id/reactivar')
  reactivarCargo(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.reactivarCargo(a, id);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cargo', accion: 'ELIMINAR' })
  @Delete('cargos/:id')
  eliminarCargo(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.eliminarCargo(a, id);
  }

  @RequireAnyPermission(CUOTAS_VER, TESORERIA_CAJA, PLANES_VER, TESORERIA_CONCEPTOS)
  @Get('cargos')
  listarCargos(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarCargosQuerySchema)) q: ListarCargosQueryDto,
  ) {
    return this.tesoreria.listarCargos(a, q);
  }

  @RequireAnyPermission(CUOTAS_VER, CUOTAS_COBRAR, TESORERIA_GESTIONAR)
  @PermitirAutogestionPropia()
  @Get('estado-cuenta/:usuarioId')
  obtenerEstadoCuenta(
    @Alcance() a: AlcanceAcceso,
    @Param('usuarioId', ParseIntPipe) usuarioId: number,
  ) {
    return this.tesoreria.obtenerEstadoCuenta(a, usuarioId);
  }

  // ---------------- Pagos e Imputaciones ----------------
  @RequireAnyPermission(CUOTAS_COBRAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Pago', accion: 'CREAR' })
  @Post('pagos')
  registrarPago(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(RegistrarPagoSchema)) dto: RegistrarPagoDto,
  ) {
    return this.tesoreria.registrarPago(u, a, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Pago', accion: 'EDITAR' })
  @Patch('pagos/:id')
  editarPago(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarPagoSchema)) dto: EditarPagoDto,
  ) {
    return this.tesoreria.editarPago(a, id, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Pago', accion: 'ELIMINAR' })
  @Delete('pagos/:id')
  revertirPago(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.revertirPago(a, id);
  }

  @RequireAnyPermission(CUOTAS_VER, CUOTAS_COBRAR, TESORERIA_GESTIONAR, TESORERIA_CAJA)
  @PermitirAutogestionPropia()
  @Get('pagos/:id/recibo')
  obtenerReciboPago(@Alcance() a: AlcanceAcceso, @Param('id', ParseIntPipe) id: number) {
    return this.tesoreria.obtenerReciboPago(a, id);
  }

  @RequireAnyPermission(CUOTAS_COBRAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Pago', accion: 'ENVIAR_RECIBO' })
  @Post('pagos/:id/recibo/enviar-correo')
  @HttpCode(200)
  enviarReciboPorCorreo(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EnviarReciboCorreoSchema)) dto: EnviarReciboCorreoDto,
  ) {
    return this.tesoreria.enviarReciboPorCorreo(a, id, dto.pdfBase64);
  }

  @RequireAnyPermission(CUOTAS_VER, TESORERIA_CAJA)
  @Get('pagos')
  listarPagos(
    @Alcance() a: AlcanceAcceso,
    @Query('usuarioId', new ParseIntPipe({ optional: true })) usuarioId?: number,
  ) {
    return this.tesoreria.listarPagos(a, usuarioId);
  }

  // ---------------- Planes de Cuota Mensual ----------------
  @RequireAnyPermission(PLANES_VER, CUOTAS_VER, TESORERIA_CAJA)
  @Get('planes-mensuales')
  listarPlanesCuotaMensual(
    @Alcance() a: AlcanceAcceso,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.tesoreria.listarPlanesCuotaMensual(a, cicloAnio);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'PlanCuotaMensual', accion: 'CREAR' })
  @Idempotente()
  @Post('planes-mensuales')
  crearPlanCuotaMensual(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearPlanCuotaMensualSchema)) dto: CrearPlanCuotaMensualDto,
  ) {
    return this.tesoreria.crearPlanCuotaMensual(a, dto);
  }

  /** Qué cobros mensuales del año anterior se copiarían a `cicloAnio` y cuáles ya están. */
  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Get('planes-mensuales/preparacion')
  previsualizarPlanesCiclo(
    @Alcance() a: AlcanceAcceso,
    @Query('cicloAnio', ParseIntPipe) cicloAnio: number,
  ) {
    return this.tesoreria.previsualizarPlanesCiclo(a, cicloAnio);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'PlanCuotaMensual', accion: 'COPIAR_CICLO' })
  @Post('planes-mensuales/preparar-ciclo')
  prepararPlanesCiclo(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(PrepararPlanesCicloSchema)) dto: PrepararPlanesCicloDto,
  ) {
    return this.tesoreria.prepararPlanesCiclo(a, dto);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'PlanCuotaMensual', accion: 'EDITAR' })
  @Patch('planes-mensuales/:id')
  editarPlanCuotaMensual(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarPlanCuotaMensualSchema)) dto: EditarPlanCuotaMensualDto,
  ) {
    return this.tesoreria.editarPlanCuotaMensual(a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'PlanCuotaMensual', accion: 'ELIMINAR' })
  @Delete('planes-mensuales/:id')
  eliminarPlanCuotaMensual(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarPlanCuotaMensual(a, id);
  }

  @RequireAnyPermission(TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'PlanCuotaMensual', accion: 'SINCRONIZAR_MESES' })
  @Post('planes-mensuales/:id/sincronizar-meses')
  sincronizarMesesPlan(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(SincronizarMesesPlanSchema)) dto: SincronizarMesesPlanDto,
  ) {
    return this.tesoreria.sincronizarMesesPlan(a, id, dto);
  }

  // ---------------- Saldo a Favor ----------------
  @RequireAnyPermission(CUOTAS_COBRAR, TESORERIA_GESTIONAR)
  @Idempotente()
  @Auditar({ entidad: 'SaldoAFavor', accion: 'APLICAR' })
  @Post('saldo-a-favor/aplicar')
  aplicarSaldoAFavor(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(AplicarSaldoAFavorSchema)) dto: AplicarSaldoAFavorDto,
  ) {
    return this.tesoreria.aplicarSaldoAFavor(u, a, dto);
  }

  @RequireAnyPermission(CUOTAS_AJUSTAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'SaldoAFavor', accion: 'AJUSTAR' })
  @Idempotente()
  @Post('saldo-a-favor/ajustar')
  ajustarSaldoAFavor(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(AjustarSaldoAFavorSchema)) dto: AjustarSaldoAFavorDto,
  ) {
    return this.tesoreria.ajustarSaldoAFavor(u, a, dto);
  }

  // ---------------- Cuentas Financieras, Libro Diario y Transferencias (Fase 1) ----------------
  @RequireAnyPermission(
    TESORERIA_CAJA,
    TESORERIA_GASTOS,
    CUOTAS_COBRAR,
    TESORERIA_GESTIONAR,
    EVENTOS_VENDER,
    EVENTOS_GESTIONAR,
  )
  @Get('cuentas')
  listarCuentas(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query('incluirInactivas', new ParseBoolPipe({ optional: true })) incluirInactivas?: boolean,
    @Query('ambito') ambito?: string,
  ) {
    return this.tesoreria.listarCuentasFinancieras(
      alcanceListadoCuentas(u, a, ambito),
      incluirInactivas,
      resolverAlcance(u, [TESORERIA_CAJA, TESORERIA_GASTOS]),
    );
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cuenta', accion: 'CREAR' })
  @Idempotente()
  @Post('cuentas')
  crearCuenta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearCuentaFinancieraSchema)) dto: CrearCuentaFinancieraDto,
  ) {
    return this.tesoreria.crearCuentaFinanciera(u, a, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cuenta', accion: 'EDITAR' })
  @Patch('cuentas/:id')
  actualizarCuenta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarCuentaFinancieraSchema)) dto: ActualizarCuentaFinancieraDto,
  ) {
    return this.tesoreria.actualizarCuentaFinanciera(u, a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cuenta', accion: 'ELIMINAR' })
  @Delete('cuentas/:id')
  eliminarCuenta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarCuentaFinanciera(u, a, id);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Cuenta', accion: 'RESTAURAR' })
  @Post('cuentas/:id/restaurar')
  restaurarCuenta(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.restaurarCuentaFinanciera(u, a, id);
  }

  @RequireAnyPermission(TESORERIA_CAJA, TESORERIA_GESTIONAR)
  @Get('cuentas/:id/libro-diario')
  obtenerLibroDiario(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Query(new ZodValidationPipe(ConsultaLibroDiarioQuerySchema)) query: ConsultaLibroDiarioQueryDto,
  ) {
    return this.tesoreria.obtenerLibroDiario(a, id, query);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Transferencia', accion: 'CREAR' })
  @Idempotente()
  @Post('transferencias')
  transferir(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearTransferenciaSchema)) dto: CrearTransferenciaDto,
  ) {
    return this.tesoreria.transferirEntreCuentas(u, a, dto);
  }

  // ---------------- Rubros Contables (Fase 2) ----------------
  @RequireAnyPermission(
    TESORERIA_CAJA,
    TESORERIA_GASTOS,
    TESORERIA_GESTIONAR,
    PLANES_VER,
    TESORERIA_CONCEPTOS,
    EVENTOS_GESTIONAR,
  )
  @Get('rubros')
  listarRubros(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarRubrosQuerySchema)) query: ListarRubrosQueryDto,
  ) {
    return this.tesoreria.listarRubrosContables(a, query);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'RubroContable', accion: 'CREAR' })
  @Post('rubros')
  crearRubro(
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearRubroContableSchema)) dto: CrearRubroContableDto,
  ) {
    return this.tesoreria.crearRubroContable(a, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'RubroContable', accion: 'EDITAR' })
  @Patch('rubros/:id')
  actualizarRubro(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarRubroContableSchema)) dto: ActualizarRubroContableDto,
  ) {
    return this.tesoreria.actualizarRubroContable(a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'RubroContable', accion: 'ELIMINAR' })
  @Delete('rubros/:id')
  eliminarRubro(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarRubroContable(a, id);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_CONCEPTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'RubroContable', accion: 'RESTAURAR' })
  @Post('rubros/:id/restaurar')
  restaurarRubro(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.restaurarRubroContable(a, id);
  }

  // ---------------- Gastos y Egresos Operativos (Fase 2) ----------------
  @RequireAnyPermission(TESORERIA_CAJA, TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Get('gastos')
  listarGastos(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarGastosQuerySchema)) query: ListarGastosQueryDto,
  ) {
    return this.tesoreria.listarGastos(a, query);
  }

  /** Foto o PDF del ticket/factura del gasto, para verlo en la app. */
  @RequireAnyPermission(TESORERIA_CAJA, TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Get('gastos/:id/comprobante')
  async verComprobanteGasto(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
  ) {
    const archivo = await this.tesoreria.obtenerComprobanteArchivoGasto(a, id);
    enviarArchivoInline(res, archivo);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Gasto', accion: 'CREAR' })
  @Idempotente()
  @Post('gastos')
  registrarGasto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(RegistrarGastoSchema)) dto: RegistrarGastoDto,
  ) {
    return this.tesoreria.registrarGasto(u, a, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Gasto', accion: 'EDITAR' })
  @Patch('gastos/:id')
  actualizarGasto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarGastoSchema)) dto: ActualizarGastoDto,
  ) {
    return this.tesoreria.actualizarGasto(u, a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Gasto', accion: 'ANULAR' })
  @Post('gastos/:id/anular')
  anularGasto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.anularGasto(u, a, id);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Gasto', accion: 'RESTAURAR' })
  @Post('gastos/:id/restaurar')
  restaurarGasto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.restaurarGasto(u, a, id);
  }

  // ---------------- Ingresos Directos / Manuales ----------------
  @RequireAnyPermission(TESORERIA_CAJA, TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Get('ingresos')
  listarIngresos(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarIngresosQuerySchema)) query: ListarIngresosQueryDto,
  ) {
    return this.tesoreria.listarIngresos(a, query);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Ingreso', accion: 'CREAR' })
  @Idempotente()
  @Post('ingresos')
  registrarIngreso(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(RegistrarIngresoSchema)) dto: RegistrarIngresoDto,
  ) {
    return this.tesoreria.registrarIngreso(u, a, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Ingreso', accion: 'EDITAR' })
  @Patch('ingresos/:id')
  actualizarIngreso(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarIngresoSchema)) dto: ActualizarIngresoDto,
  ) {
    return this.tesoreria.actualizarIngreso(u, a, id, dto);
  }

  @RequireAnyPermission(TESORERIA_GASTOS, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Ingreso', accion: 'ELIMINAR' })
  @Delete('ingresos/:id')
  eliminarIngreso(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarIngreso(u, a, id);
  }

  // ---------------- Cuadro de Resultados (Fase 3) ----------------
  @RequireAnyPermission(TESORERIA_CAJA, TESORERIA_GESTIONAR)
  @Get('cuadro-resultados')
  obtenerCuadroResultados(
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ConsultaCuadroResultadosQuerySchema)) query: ConsultaCuadroResultadosQueryDto,
  ) {
    return this.tesoreria.obtenerCuadroResultados(a, query);
  }

  // ---------------- Eventos Económicos y Entradas QR (Fase 4) ----------------
  @RequirePermission(EVENTOS_VER)
  @Get('eventos')
  listarEventos(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query('tipo', new ParseEnumPipe(TipoEvento, { optional: true })) tipo?: TipoEvento,
  ) {
    return this.tesoreria.listarEventos(a, tipo, u);
  }

  @RequirePermission(EVENTOS_VER)
  @Get('eventos/:id')
  obtenerEventoPorId(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.obtenerEventoPorId(a, id, u);
  }

  @RequireAnyPermission(EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Evento', accion: 'CREAR' })
  @Idempotente()
  @Post('eventos')
  crearEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearEventoSchema)) dto: CrearEventoDto,
  ) {
    return this.tesoreria.crearEvento(u, a, dto);
  }

  @RequireAnyPermission(EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Evento', accion: 'EDITAR' })
  @Patch('eventos/:id')
  actualizarEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarEventoSchema)) dto: ActualizarEventoDto,
  ) {
    return this.tesoreria.actualizarEvento(u, a, id, dto);
  }

  @RequireAnyPermission(EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Evento', accion: 'ELIMINAR' })
  @Delete('eventos/:id')
  eliminarEvento(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarEvento(a, id);
  }

  @RequirePermission(EVENTOS_VER)
  @Auditar({ entidad: 'PedidoEvento', accion: 'CREAR' })
  @Idempotente()
  @Post('eventos/pedidos')
  crearPedidoEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearPedidoEventoSchema)) dto: CrearPedidoEventoDto,
  ) {
    return this.tesoreria.crearPedidoEvento(u, a, dto);
  }

  @RequirePermission(EVENTOS_VER)
  @Auditar({ entidad: 'PedidoEvento', accion: 'EDITAR' })
  @Patch('eventos/pedidos/:id')
  actualizarPedidoEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(ActualizarPedidoEventoSchema)) dto: ActualizarPedidoEventoDto,
  ) {
    return this.tesoreria.actualizarPedidoEvento(u, a, id, dto);
  }

  @RequirePermission(EVENTOS_VER)
  @Auditar({ entidad: 'PedidoEvento', accion: 'ELIMINAR' })
  @Delete('eventos/pedidos/:id')
  eliminarPedidoEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.tesoreria.eliminarPedidoEvento(u, a, id);
  }

  @RequireAnyPermission(EVENTOS_VENDER, EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Evento', accion: 'VALIDAR_QR' })
  @Post('eventos/validar-qr')
  validarTicketQr(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(ValidarTicketQrSchema)) dto: ValidarTicketQrDto,
  ) {
    return this.tesoreria.validarTicketQr(u, a, dto);
  }

  @RequireAnyPermission(EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @Auditar({ entidad: 'Evento', accion: 'ACREDITAR_GANANCIAS' })
  @Idempotente()
  @Post('eventos/acreditar-ganancias')
  acreditarGananciasEvento(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(AcreditarGananciasEventoSchema)) dto: AcreditarGananciasEventoDto,
  ) {
    return this.tesoreria.acreditarGananciasEvento(u, a, dto);
  }

  @RequireAnyPermission(EVENTOS_VER, EVENTOS_VENDER, EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @PermitirAutogestionPropia()
  @Get('mis-tickets')
  obtenerMisTickets(@CurrentUser() u: AuthUser) {
    return this.tesoreria.obtenerMisTickets(u);
  }

  @RequireAnyPermission(EVENTOS_VER, EVENTOS_VENDER, EVENTOS_GESTIONAR, TESORERIA_GESTIONAR)
  @PermitirAutogestionPropia()
  @Get('mis-pedidos')
  obtenerMisPedidos(@CurrentUser() u: AuthUser) {
    return this.tesoreria.obtenerMisPedidos(u);
  }
}
