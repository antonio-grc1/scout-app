import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  EstadoPreinscripcion,
  PrioridadAviso,
  TipoUnidad,
  type Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import { assertUnidadEnAlcance } from '../common/scope/alcance.util.js';
import { usuariosConPermiso } from '../common/scope/usuarios-con-permiso.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MiembrosService } from './miembros.service.js';
import type {
  ActualizarPreinscripcionDto,
  ConvertirPreinscripcionDto,
  CrearPreinscripcionPublicaDto,
  ListarPreinscripcionesQueryDto,
} from './preinscripciones.dto.js';

export function calcularEdadAlCorte30Junio(fechaNac: Date, anioCorte: number): number {
  const anioNac = fechaNac.getUTCFullYear();
  const mesNac = fechaNac.getUTCMonth() + 1;
  const diaNac = fechaNac.getUTCDate();
  let edad = anioCorte - anioNac;
  if (mesNac > 6 || (mesNac === 6 && diaNac > 30)) {
    edad -= 1;
  }
  return edad;
}

const INCLUDE_PREINSCRIPCION = {
  ramaSugerida: { select: { id: true, nombre: true, edadMinima: true, edadMaxima: true } },
  unidadSugerida: { select: { id: true, nombre: true } },
  usuarioCreado: { select: { id: true, dni: true, nombre: true, apellido: true } },
  gestionadoPor: { select: { id: true, nombre: true, apellido: true } },
} satisfies Prisma.PreinscripcionInclude;

@Injectable()
export class PreinscripcionesService {
  private readonly logger = new Logger(PreinscripcionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly miembros: MiembrosService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  async obtenerInfoPublica() {
    const ramas = await this.prisma.rama.findMany({
      where: { activa: true },
      select: {
        id: true,
        nombre: true,
        edadMinima: true,
        edadMaxima: true,
      },
      orderBy: [{ edadMinima: 'asc' }, { ordenProgresion: 'asc' }],
    });
    return {
      cicloAnio: anioActual(),
      ramas,
    };
  }

  async crearPublica(dto: CrearPreinscripcionPublicaDto) {
    // Honeypot anti-bots: simula éxito sin persistir nada.
    if (dto.sitioWeb && dto.sitioWeb.trim().length > 0) {
      return { id: 0, recibido: true, ramaSugeridaNombre: null };
    }

    const { anio, mes, dia } = validarFechaCalendarioIso(dto.fechaNacimiento);
    const fechaNacimiento = new Date(Date.UTC(anio, mes - 1, dia));
    const edad = calcularEdadAlCorte30Junio(fechaNacimiento, anioActual());
    if (edad < 3 || edad > 99) {
      throw new BadRequestException('Verificá la fecha de nacimiento ingresada.');
    }

    const ramas = await this.prisma.rama.findMany({
      where: { activa: true },
      orderBy: [{ edadMinima: 'asc' }, { ordenProgresion: 'asc' }],
    });
    const ramaSugerida =
      ramas.find((r) => edad >= r.edadMinima && edad <= r.edadMaxima) ?? null;

    let unidadSugeridaId: number | null = null;
    if (ramaSugerida) {
      const unidad = await this.prisma.unidadOrganizativa.findFirst({
        where: {
          activa: true,
          ramaId: ramaSugerida.id,
          tipo: TipoUnidad.SECCION_RAMA,
        },
        select: { id: true },
        orderBy: { id: 'asc' },
      });
      unidadSugeridaId = unidad?.id ?? null;
    }

    const creada = await this.prisma.preinscripcion.create({
      data: {
        nombre: dto.nombre,
        apellido: dto.apellido,
        dni: dto.dni ?? null,
        fechaNacimiento,
        nombreResponsable: dto.nombreResponsable,
        telefonoContacto: dto.telefonoContacto,
        emailContacto: dto.emailContacto ?? null,
        ramaSugeridaId: ramaSugerida?.id ?? null,
        unidadSugeridaId,
        observacionesFamilia: dto.observacionesFamilia ? dto.observacionesFamilia.trim() || null : null,
        estado: EstadoPreinscripcion.NUEVA,
      },
      include: INCLUDE_PREINSCRIPCION,
    });

    if (this.avisos) {
      try {
        const admins = (await usuariosConPermiso(this.prisma, ['padron.editar']))
          .filter((r) => r.alcance.tipo === 'GLOBAL')
          .map((r) => r.usuarioId);
        if (admins.length > 0) {
          await this.avisos.crearDelSistema({
            titulo: `Nueva pre-inscripción: ${creada.nombre} ${creada.apellido}`.slice(0, 150),
            mensaje: [
              `Aspirante: ${creada.nombre} ${creada.apellido}`,
              ramaSugerida ? `Rama sugerida: ${ramaSugerida.nombre}` : 'Rama sugerida: a definir',
              `Responsable: ${creada.nombreResponsable} (${creada.telefonoContacto})`,
              '',
              'Podés gestionarla desde Miembros → Pre-inscripciones.',
            ].join('\n'),
            prioridad: PrioridadAviso.NORMAL,
            destinatarioTipo: DestinatarioAvisoTipo.USUARIOS,
            usuariosIds: admins,
            enviarPush: true,
            enviarEmail: false,
          });
        }
      } catch (err) {
        this.logger.warn(
          `No se pudo notificar la pre-inscripción #${creada.id}: ${(err as Error).message}`,
        );
      }
    }

    return {
      id: creada.id,
      recibido: true,
      ramaSugeridaNombre: ramaSugerida?.nombre ?? null,
    };
  }

  private assertGestionPermitida(
    alcance: AlcanceAcceso,
  ): asserts alcance is Exclude<AlcanceAcceso, { tipo: 'PROPIO' }> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para ver pre-inscripciones');
    }
  }

  private assertEnAlcance(alcance: AlcanceAcceso, unidadSugeridaId: number | null): void {
    this.assertGestionPermitida(alcance);
    if (alcance.tipo === 'GLOBAL') return;
    if (unidadSugeridaId !== null && !alcance.unidadIds.includes(unidadSugeridaId)) {
      throw new ForbiddenException('Esta pre-inscripción corresponde a otra sección');
    }
  }

  async listar(alcance: AlcanceAcceso, q: ListarPreinscripcionesQueryDto) {
    this.assertGestionPermitida(alcance);

    const where: Prisma.PreinscripcionWhereInput = {};
    if (q.estado) where.estado = q.estado;

    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
      where.unidadSugeridaId = q.unidadId;
    } else if (alcance.tipo === 'UNIDAD') {
      where.OR = [
        { unidadSugeridaId: { in: alcance.unidadIds } },
        { unidadSugeridaId: null },
      ];
    }

    return this.prisma.preinscripcion.findMany({
      where,
      include: INCLUDE_PREINSCRIPCION,
      orderBy: [{ createdAt: 'desc' }],
    });
  }

  async actualizar(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: ActualizarPreinscripcionDto,
  ) {
    this.assertGestionPermitida(alcance);
    const actual = await this.prisma.preinscripcion.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Pre-inscripción #${id} no encontrada`);
    }
    this.assertEnAlcance(alcance, actual.unidadSugeridaId);

    if (actual.estado === EstadoPreinscripcion.CONVERTIDA && dto.estado !== undefined) {
      throw new ConflictException('Esta pre-inscripción ya fue dada de alta en el padrón');
    }

    if (dto.unidadSugeridaId !== undefined && dto.unidadSugeridaId !== null) {
      assertUnidadEnAlcance(alcance, dto.unidadSugeridaId);
    }

    const data: Prisma.PreinscripcionUpdateInput = {
      gestionadoPor: { connect: { id: actor.sub } },
    };
    if (dto.estado !== undefined) data.estado = dto.estado;
    if (dto.unidadSugeridaId !== undefined) {
      data.unidadSugerida =
        dto.unidadSugeridaId === null
          ? { disconnect: true }
          : { connect: { id: dto.unidadSugeridaId } };
    }
    if (dto.notasInternas !== undefined) {
      data.notasInternas = dto.notasInternas ? dto.notasInternas.trim() || null : null;
    }
    if (dto.dni !== undefined) {
      data.dni = dto.dni ?? null;
    }

    return this.prisma.preinscripcion.update({
      where: { id },
      data,
      include: INCLUDE_PREINSCRIPCION,
    });
  }

  async convertirAMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: ConvertirPreinscripcionDto,
  ) {
    this.assertGestionPermitida(alcance);
    const actual = await this.prisma.preinscripcion.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Pre-inscripción #${id} no encontrada`);
    }
    if (actual.estado === EstadoPreinscripcion.CONVERTIDA || actual.usuarioCreadoId !== null) {
      throw new ConflictException('Esta pre-inscripción ya fue convertida en miembro');
    }
    this.assertEnAlcance(alcance, actual.unidadSugeridaId);
    assertUnidadEnAlcance(alcance, dto.unidadId);

    const datosFijosJson: Record<string, unknown> = {
      nombreResponsable: actual.nombreResponsable,
    };
    if (actual.observacionesFamilia) {
      datosFijosJson.observacionesPreinscripcion = actual.observacionesFamilia;
    }

    const miembroCreado = await this.miembros.crear(actor, alcance, {
      dni: dto.dni,
      nombre: actual.nombre,
      apellido: actual.apellido,
      fechaNacimiento: actual.fechaNacimiento.toISOString().slice(0, 10),
      emailContacto: actual.emailContacto ?? undefined,
      telefonoContacto: actual.telefonoContacto,
      unidadId: dto.unidadId,
      rolId: dto.rolId,
      datosFijosJson,
      copiarDatosHermano: true,
      soloEnviarPorCorreo: dto.soloEnviarPorCorreo ?? false,
    });

    const actualizada = await this.prisma.preinscripcion.update({
      where: { id },
      data: {
        estado: EstadoPreinscripcion.CONVERTIDA,
        dni: dto.dni,
        unidadSugerida: { connect: { id: dto.unidadId } },
        usuarioCreado: { connect: { id: miembroCreado.id } },
        gestionadoPor: { connect: { id: actor.sub } },
      },
      include: INCLUDE_PREINSCRIPCION,
    });

    return {
      preinscripcion: actualizada,
      miembro: miembroCreado,
    };
  }

  async eliminar(alcance: AlcanceAcceso, id: number) {
    this.assertGestionPermitida(alcance);
    const actual = await this.prisma.preinscripcion.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Pre-inscripción #${id} no encontrada`);
    }
    this.assertEnAlcance(alcance, actual.unidadSugeridaId);

    await this.prisma.preinscripcion.delete({ where: { id } });
    return { eliminado: true, id };
  }
}
