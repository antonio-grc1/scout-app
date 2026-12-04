import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  Alcance,
  CurrentUser,
  PermitirAutogestionPropia,
  RequireAnyPermission,
  RequirePermission,
} from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { enviarArchivoInline } from '../common/storage/descarga.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import {
  ActualizarMiPerfilSchema,
  CrearAsignacionSchema,
  CrearMiembroSchema,
  CrearNotaMiembroSchema,
  EditarMiembroSchema,
  ExportarAfiliacionSchema,
  ListarMiembrosSchema,
  SubirFotoPerfilSchema,
  type ActualizarMiPerfilDto,
  type CrearAsignacionDto,
  type CrearMiembroDto,
  type CrearNotaMiembroDto,
  type EditarMiembroDto,
  type ExportarAfiliacionDto,
  type ListarMiembrosDto,
  type SubirFotoPerfilDto,
} from './miembros.dto.js';
import { MiembrosService } from './miembros.service.js';
import { Auditar } from '../auditoria/auditoria.interceptor.js';

@Controller('miembros')
export class MiembrosController {
  constructor(private readonly miembros: MiembrosService) {}

  @RequirePermission('padron.ver')
  @Get()
  listar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarMiembrosSchema)) q: ListarMiembrosDto,
  ) {
    return this.miembros.listar(a, q, u);
  }

  /** Planilla de afiliación (Cruz del Sur): padrón + datos no clínicos del legajo ordenados por rama. */
  @RequirePermission('padron.ver')
  @Get('exportar-afiliacion')
  exportarAfiliacion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Query(new ZodValidationPipe(ExportarAfiliacionSchema)) q: ExportarAfiliacionDto,
  ) {
    return this.miembros.exportarAfiliacion(u, a, q);
  }

  /** Perfil propio del usuario autenticado (cualquier rol). */
  @Get('mi-perfil')
  obtenerMiPerfil(@CurrentUser() u: AuthUser) {
    return this.miembros.obtenerMiPerfil(u.sub);
  }

  /** Actualización de datos de contacto propios del usuario autenticado. */
  @Patch('mi-perfil')
  actualizarMiPerfil(
    @CurrentUser() u: AuthUser,
    @Body(new ZodValidationPipe(ActualizarMiPerfilSchema)) dto: ActualizarMiPerfilDto,
  ) {
    return this.miembros.actualizarMiPerfil(u.sub, dto);
  }

  /** Búsqueda flexible de hermanos por DNI, Apellido o Nombre dentro del alcance del actor. */
  @RequireAnyPermission('padron.editar', 'cobranzas.editar', 'caja.editar')
  @Get('hermanos/buscar')
  buscarHermanosPorCriterio(@Alcance() a: AlcanceAcceso, @Query('q') q?: string) {
    return this.miembros.buscarHermanosPorCriterio(a, q ?? '');
  }

  /** Autocompletado de datos familiares a partir del DNI de un hermano. */
  @RequirePermission('padron.editar')
  @Get('hermano/:dni')
  buscarHermano(@Alcance() a: AlcanceAcceso, @Param('dni') dni: string) {
    return this.miembros.buscarHermano(a, dni.trim());
  }

  @RequirePermission('padron.ver')
  @PermitirAutogestionPropia()
  @Get(':id')
  obtener(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.miembros.obtener(a, id, cicloAnio, u);
  }

  /**
   * Foto de perfil. Con `?v=<fotoArchivoId>` la respuesta se guarda en la caché del navegador sin
   * vencimiento: al cambiar la foto cambia el id y, con él, la URL.
   */
  @RequirePermission('padron.ver')
  @PermitirAutogestionPropia()
  @Get(':id/foto')
  async obtenerFoto(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
    @Query('v') version?: string,
    @Headers('if-none-match') ifNoneMatch?: string,
  ) {
    const archivo = await this.miembros.obtenerFoto(a, id);
    const etag = `"foto-${archivo.id}"`;
    res.setHeader('ETag', etag);
    res.setHeader(
      'Cache-Control',
      version === String(archivo.id) ? 'private, max-age=31536000, immutable' : 'private, no-cache',
    );
    if (ifNoneMatch === etag) {
      res.status(304).end();
      return;
    }
    enviarArchivoInline(res, { ...archivo, nombreOriginal: `foto-${archivo.id}` });
  }

  /** Sube o reemplaza la foto: quien edita el padrón sobre el miembro, o el propio miembro. */
  @RequirePermission('padron.editar')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'FotoMiembro', accion: 'EDITAR' })
  @Put(':id/foto')
  subirFoto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(SubirFotoPerfilSchema)) dto: SubirFotoPerfilDto,
  ) {
    return this.miembros.subirFoto(u, a, id, dto);
  }

  @RequirePermission('padron.editar')
  @PermitirAutogestionPropia()
  @Auditar({ entidad: 'FotoMiembro', accion: 'ELIMINAR' })
  @Delete(':id/foto')
  eliminarFoto(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.miembros.eliminarFoto(u, a, id);
  }

  @RequirePermission('padron.editar')
  @Post()
  crear(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Body(new ZodValidationPipe(CrearMiembroSchema)) dto: CrearMiembroDto,
  ) {
    return this.miembros.crear(u, a, dto);
  }

  @RequirePermission('padron.editar')
  @Patch(':id')
  editar(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(EditarMiembroSchema)) dto: EditarMiembroDto,
  ) {
    return this.miembros.editar(u, a, id, dto);
  }

  /** Elimina definitivamente un miembro dado de baja sin historial asociado (solo alcance GLOBAL). */
  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'Miembro', accion: 'ELIMINAR' })
  @Delete(':id')
  eliminarDefinitivo(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Query('forzarFichas', new ParseBoolPipe({ optional: true })) forzarFichas?: boolean,
  ) {
    return this.miembros.eliminarDefinitivo(u, a, id, Boolean(forzarFichas));
  }

  @RequirePermission('pases.editar')
  @Auditar({ entidad: 'AsignacionRol', accion: 'CREAR' })
  @Post(':id/asignaciones')
  agregarAsignacion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(CrearAsignacionSchema)) dto: CrearAsignacionDto,
  ) {
    return this.miembros.agregarAsignacion(u, a, id, dto);
  }

  /** Cierra la asignación (activo=false, fechaFin=hoy). Nunca borra el registro. */
  @RequirePermission('pases.editar')
  @Auditar({ entidad: 'AsignacionRol', accion: 'ELIMINAR' })
  @Delete(':id/asignaciones/:asignacionId')
  cerrarAsignacion(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
  ) {
    return this.miembros.cerrarAsignacion(u, a, id, asignacionId);
  }

  /** Define cuál asignación activa es el rol principal del miembro. */
  @RequirePermission('pases.editar')
  @Auditar({ entidad: 'AsignacionRol', accion: 'EDITAR' })
  @Patch(':id/asignaciones/:asignacionId/principal')
  marcarAsignacionPrincipal(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Param('asignacionId', ParseIntPipe) asignacionId: number,
  ) {
    return this.miembros.marcarAsignacionPrincipal(u, a, id, asignacionId);
  }

  /** Notas internas del miembro: visibles únicamente con permiso de padrón (alcance UNIDAD o GLOBAL). */
  @RequirePermission('padron.ver')
  @Get(':id/notas')
  listarNotas(
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Query('cicloAnio', new ParseIntPipe({ optional: true })) cicloAnio?: number,
  ) {
    return this.miembros.listarNotas(a, id, cicloAnio);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'NotaMiembro', accion: 'CREAR' })
  @Post(':id/notas')
  crearNota(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Body(new ZodValidationPipe(CrearNotaMiembroSchema)) dto: CrearNotaMiembroDto,
  ) {
    return this.miembros.crearNota(u, a, id, dto);
  }

  @RequirePermission('padron.editar')
  @Auditar({ entidad: 'NotaMiembro', accion: 'ELIMINAR' })
  @Delete(':id/notas/:notaId')
  eliminarNota(
    @CurrentUser() u: AuthUser,
    @Alcance() a: AlcanceAcceso,
    @Param('id', ParseIntPipe) id: number,
    @Param('notaId', ParseIntPipe) notaId: number,
  ) {
    return this.miembros.eliminarNota(u, a, id, notaId);
  }
}
