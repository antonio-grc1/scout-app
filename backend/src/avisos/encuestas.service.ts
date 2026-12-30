import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  EstadoEncuesta,
  PrioridadAviso,
} from '@prisma/client';
import {
  assertUnidadEnAlcance,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { finDelDiaArgentina } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AvisosService } from './avisos.service.js';
import type {
  CambiarEstadoEncuestaDto,
  CrearEncuestaDto,
  ListarEncuestasQueryDto,
  VotarEncuestaDto,
} from './encuestas.dto.js';

interface UsuarioElegibilidad {
  tipoMiembro: string;
  unidadesIds: number[];
  unidadesHijosProtagonistasIds: number[];
}

@Injectable()
export class EncuestasService {
  private readonly logger = new Logger(EncuestasService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  private async obtenerPerfilUsuario(usuarioId: number): Promise<UsuarioElegibilidad> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliarId: true,
        asignaciones: {
          where: { activo: true },
          select: { unidadId: true },
        },
      },
    });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    let unidadesHijosProtagonistasIds: number[] = [];
    if (
      usuario.vinculoFamiliar === 'ADULTO_RESPONSABLE' &&
      usuario.grupoFamiliarId != null &&
      typeof this.prisma.usuario.findMany === 'function'
    ) {
      const hijos = await this.prisma.usuario.findMany({
        where: {
          grupoFamiliarId: usuario.grupoFamiliarId,
          activo: true,
          id: { not: usuarioId },
          OR: [{ tipoMiembro: 'PROTAGONISTA' }, { vinculoFamiliar: 'PROTAGONISTA' }],
        },
        select: {
          asignaciones: {
            where: { activo: true },
            select: { unidadId: true },
          },
        },
      });
      unidadesHijosProtagonistasIds = [
        ...new Set(
          (Array.isArray(hijos) ? hijos : []).flatMap((h) =>
            (h.asignaciones ?? []).map((a) => a.unidadId),
          ),
        ),
      ];
    }

    return {
      tipoMiembro: usuario.tipoMiembro,
      unidadesIds: (usuario.asignaciones ?? []).map((a) => a.unidadId),
      unidadesHijosProtagonistasIds,
    };
  }

  private esElegibleParaVotar(
    encuesta: { unidadId: number | null; destinatarioTipo: DestinatarioAvisoTipo },
    usuario: UsuarioElegibilidad,
  ): boolean {
    const unidadesRelevantesProtagonista =
      usuario.unidadesHijosProtagonistasIds.length > 0
        ? [...new Set([...usuario.unidadesIds, ...usuario.unidadesHijosProtagonistasIds])]
        : usuario.unidadesIds;

    if (encuesta.destinatarioTipo === DestinatarioAvisoTipo.EDUCADORES) {
      if (encuesta.unidadId !== null && !usuario.unidadesIds.includes(encuesta.unidadId)) {
        return false;
      }
      return usuario.tipoMiembro === 'EDUCADOR';
    }
    if (encuesta.destinatarioTipo === DestinatarioAvisoTipo.PROTAGONISTAS) {
      if (usuario.tipoMiembro !== 'EDUCADOR') {
        return encuesta.unidadId === null || usuario.unidadesIds.includes(encuesta.unidadId);
      }
      if (usuario.unidadesHijosProtagonistasIds.length > 0) {
        return (
          encuesta.unidadId === null ||
          usuario.unidadesHijosProtagonistasIds.includes(encuesta.unidadId)
        );
      }
      return false;
    }
    if (encuesta.destinatarioTipo === DestinatarioAvisoTipo.TODOS) {
      return (
        encuesta.unidadId === null ||
        unidadesRelevantesProtagonista.includes(encuesta.unidadId)
      );
    }
    return false;
  }

  private puedeGestionarEncuesta(
    alcanceEdit: AlcanceAcceso | null,
    unidadId: number | null,
  ): boolean {
    if (!alcanceEdit) return false;
    if (alcanceEdit.tipo === 'GLOBAL') return true;
    if (alcanceEdit.tipo === 'UNIDAD' && unidadId !== null) {
      return alcanceEdit.unidadIds.includes(unidadId);
    }
    return false;
  }

  private estaCerradaEfectiva(
    encuesta: { estado: EstadoEncuesta; fechaCierre: Date | null },
    ahora: Date,
  ): boolean {
    if (encuesta.estado === EstadoEncuesta.CERRADA) return true;
    return encuesta.fechaCierre !== null && encuesta.fechaCierre < ahora;
  }

  private mapearEncuesta(
    encuesta: {
      id: number;
      titulo: string;
      descripcion: string | null;
      unidadId: number | null;
      destinatarioTipo: DestinatarioAvisoTipo;
      permiteMultiples: boolean;
      anonima: boolean;
      estado: EstadoEncuesta;
      fechaCierre: Date | null;
      creadoPorId: number;
      createdAt: Date;
      updatedAt: Date;
      unidad?: { id: number; nombre: string } | null;
      creadoPor?: { id: number; nombre: string; apellido: string } | null;
      opciones: Array<{ id: number; texto: string; orden: number }>;
      votos: Array<{
        opcionId: number;
        usuarioId: number;
        usuario?: { id: number; nombre: string; apellido: string } | null;
      }>;
    },
    actorId: number,
    usuario: UsuarioElegibilidad,
    alcanceEdit: AlcanceAcceso | null,
    ahora: Date,
  ) {
    const puedeGestionar = this.puedeGestionarEncuesta(alcanceEdit, encuesta.unidadId);
    const esElegible = this.esElegibleParaVotar(encuesta, usuario);
    const estaCerrada = this.estaCerradaEfectiva(encuesta, ahora);
    const mostrarVotantes = !encuesta.anonima && puedeGestionar;

    const votantesUnicos = new Set<number>();
    const misOpcionesIds: number[] = [];
    const votosPorOpcion = new Map<
      number,
      { count: number; votantes: Array<{ id: number; nombre: string; apellido: string }> }
    >();

    for (const op of encuesta.opciones) {
      votosPorOpcion.set(op.id, { count: 0, votantes: [] });
    }

    for (const v of encuesta.votos) {
      votantesUnicos.add(v.usuarioId);
      if (v.usuarioId === actorId && !misOpcionesIds.includes(v.opcionId)) {
        misOpcionesIds.push(v.opcionId);
      }
      const bucket = votosPorOpcion.get(v.opcionId);
      if (bucket) {
        bucket.count += 1;
        if (mostrarVotantes && v.usuario) {
          bucket.votantes.push(v.usuario);
        }
      }
    }

    return {
      id: encuesta.id,
      titulo: encuesta.titulo,
      descripcion: encuesta.descripcion,
      unidadId: encuesta.unidadId,
      unidad: encuesta.unidad ?? null,
      destinatarioTipo: encuesta.destinatarioTipo,
      permiteMultiples: encuesta.permiteMultiples,
      anonima: encuesta.anonima,
      estado: encuesta.estado,
      fechaCierre: encuesta.fechaCierre,
      creadoPorId: encuesta.creadoPorId,
      creadoPor: encuesta.creadoPor ?? null,
      createdAt: encuesta.createdAt,
      updatedAt: encuesta.updatedAt,
      estaCerrada,
      puedeVotar: esElegible && !estaCerrada,
      puedeGestionar,
      totalVotantes: votantesUnicos.size,
      misOpcionesIds,
      opciones: encuesta.opciones.map((op) => {
        const stats = votosPorOpcion.get(op.id) ?? { count: 0, votantes: [] };
        return {
          id: op.id,
          texto: op.texto,
          orden: op.orden,
          votosCount: stats.count,
          ...(mostrarVotantes ? { votantes: stats.votantes } : {}),
        };
      }),
    };
  }

  async listar(actor: AuthUser, q: ListarEncuestasQueryDto) {
    const ahora = new Date();
    const alcanceEdit = resolverAlcance(actor, 'avisos.editar');
    const alcanceVer = resolverAlcance(actor, 'avisos.ver');
    const usuario = await this.obtenerPerfilUsuario(actor.sub);

    const unidadesVisibles = new Set<number>([
      ...usuario.unidadesIds,
      ...usuario.unidadesHijosProtagonistasIds,
      ...(alcanceEdit?.tipo === 'UNIDAD' ? alcanceEdit.unidadIds : []),
      ...(alcanceVer?.tipo === 'UNIDAD' ? alcanceVer.unidadIds : []),
    ]);
    const esGlobalVerOEdit =
      alcanceEdit?.tipo === 'GLOBAL' || alcanceVer?.tipo === 'GLOBAL';

    const where: Record<string, unknown> = {
      ...(q.unidadId !== undefined ? { unidadId: q.unidadId } : {}),
      ...(!esGlobalVerOEdit
        ? {
            OR: [
              { unidadId: null },
              ...(unidadesVisibles.size > 0
                ? [{ unidadId: { in: [...unidadesVisibles] } }]
                : []),
            ],
          }
        : {}),
    };

    const encuestas = await this.prisma.encuesta.findMany({
      where,
      include: {
        unidad: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        opciones: { orderBy: { orden: 'asc' } },
        votos: {
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
      orderBy: [{ estado: 'asc' }, { createdAt: 'desc' }],
    });

    const resultado = [];
    for (const e of encuestas) {
      const puedeGestionar = this.puedeGestionarEncuesta(alcanceEdit, e.unidadId);
      const puedeVerPorAlcance =
        alcanceVer?.tipo === 'GLOBAL' ||
        (alcanceVer?.tipo === 'UNIDAD' && e.unidadId !== null && alcanceVer.unidadIds.includes(e.unidadId));
      const esElegible = this.esElegibleParaVotar(e, usuario);
      if (!esElegible && !puedeGestionar && !puedeVerPorAlcance) continue;

      const cerrada = this.estaCerradaEfectiva(e, ahora);
      if (q.estado === 'ABIERTA' && cerrada) continue;
      if (q.estado === 'CERRADA' && !cerrada) continue;

      resultado.push(this.mapearEncuesta(e, actor.sub, usuario, alcanceEdit, ahora));
    }

    return resultado;
  }

  async crear(actor: AuthUser, alcance: AlcanceAcceso, dto: CrearEncuestaDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para crear encuestas');
    }

    if (dto.unidadId === null) {
      if (alcance.tipo !== 'GLOBAL') {
        throw new ForbiddenException('Solo un rol global puede crear encuestas para todo el grupo');
      }
    } else {
      assertUnidadEnAlcance(alcance, dto.unidadId);
      const unidad = await this.prisma.unidadOrganizativa.findUnique({
        where: { id: dto.unidadId },
        select: { id: true, activa: true },
      });
      if (!unidad || !unidad.activa) {
        throw new NotFoundException(`La sección #${dto.unidadId} no existe o está inactiva`);
      }
    }

    const ahora = new Date();
    let fechaCierre: Date | null = null;
    if (dto.fechaCierre) {
      fechaCierre = finDelDiaArgentina(dto.fechaCierre);
      if (fechaCierre < ahora) {
        throw new BadRequestException('La fecha de cierre debe ser hoy o posterior');
      }
    }

    const creada = await this.prisma.encuesta.create({
      data: {
        titulo: dto.titulo,
        descripcion: dto.descripcion ? dto.descripcion.trim() || null : null,
        unidadId: dto.unidadId,
        destinatarioTipo: dto.destinatarioTipo,
        permiteMultiples: dto.permiteMultiples,
        anonima: dto.anonima,
        fechaCierre,
        creadoPorId: actor.sub,
        opciones: {
          create: dto.opciones.map((texto, idx) => ({ texto, orden: idx })),
        },
      },
      include: {
        unidad: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        opciones: { orderBy: { orden: 'asc' } },
        votos: {
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
    });

    if (dto.notificarAviso && this.avisos) {
      try {
        await this.avisos.crearDelSistema({
          titulo: `Nueva encuesta: ${dto.titulo}`.slice(0, 150),
          mensaje: dto.descripcion?.trim()
            ? `${dto.descripcion.trim()}\n\nIngresá a Avisos → Encuestas para votar.`
            : 'Hay una nueva encuesta rápida disponible. Ingresá a Avisos → Encuestas para votar.',
          prioridad: PrioridadAviso.NORMAL,
          destinatarioTipo: dto.destinatarioTipo,
          unidadId: dto.unidadId ?? undefined,
          fechaExpiracion: dto.fechaCierre ?? undefined,
          enviarPush: true,
          enviarEmail: false,
        });
      } catch (err) {
        this.logger.warn(
          `No se pudo enviar aviso para la encuesta #${creada.id}: ${(err as Error).message}`,
        );
      }
    }

    const usuario = await this.obtenerPerfilUsuario(actor.sub);
    return this.mapearEncuesta(creada, actor.sub, usuario, alcance, ahora);
  }

  async votar(actor: AuthUser, encuestaId: number, dto: VotarEncuestaDto) {
    const ahora = new Date();
    const encuesta = await this.prisma.encuesta.findUnique({
      where: { id: encuestaId },
      include: { opciones: { orderBy: { orden: 'asc' } } },
    });
    if (!encuesta) {
      throw new NotFoundException(`Encuesta #${encuestaId} no encontrada`);
    }
    if (this.estaCerradaEfectiva(encuesta, ahora)) {
      throw new BadRequestException('Esta encuesta ya está cerrada');
    }

    const usuario = await this.obtenerPerfilUsuario(actor.sub);
    if (!this.esElegibleParaVotar(encuesta, usuario)) {
      throw new ForbiddenException('No estás habilitado para votar en esta encuesta');
    }

    const opcionesUnicas = [...new Set(dto.opcionesIds)];
    if (!encuesta.permiteMultiples && opcionesUnicas.length > 1) {
      throw new BadRequestException('Esta encuesta permite elegir una sola opción');
    }

    const opcionesValidasIds = new Set(encuesta.opciones.map((o) => o.id));
    for (const opId of opcionesUnicas) {
      if (!opcionesValidasIds.has(opId)) {
        throw new BadRequestException('Una de las opciones elegidas no pertenece a esta encuesta');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.encuestaVoto.deleteMany({
        where: { encuestaId, usuarioId: actor.sub },
      });
      if (tx.encuestaVoto.createMany) {
        await tx.encuestaVoto.createMany({
          data: opcionesUnicas.map((opcionId) => ({
            encuestaId,
            opcionId,
            usuarioId: actor.sub,
          })),
        });
      } else {
        for (const opcionId of opcionesUnicas) {
          await tx.encuestaVoto.create({
            data: { encuestaId, opcionId, usuarioId: actor.sub },
          });
        }
      }
    });

    const actualizada = await this.prisma.encuesta.findUnique({
      where: { id: encuestaId },
      include: {
        unidad: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        opciones: { orderBy: { orden: 'asc' } },
        votos: {
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
    });
    if (!actualizada) {
      throw new NotFoundException(`Encuesta #${encuestaId} no encontrada`);
    }

    const alcanceEdit = resolverAlcance(actor, 'avisos.editar');
    return this.mapearEncuesta(actualizada, actor.sub, usuario, alcanceEdit, ahora);
  }

  async cambiarEstado(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: CambiarEstadoEncuestaDto,
  ) {
    const actual = await this.prisma.encuesta.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Encuesta #${id} no encontrada`);
    }
    if (!this.puedeGestionarEncuesta(alcance, actual.unidadId)) {
      throw new ForbiddenException('No tenés permisos para modificar esta encuesta');
    }

    const ahora = new Date();
    const limpiarFechaCierre =
      dto.estado === EstadoEncuesta.ABIERTA &&
      actual.fechaCierre !== null &&
      actual.fechaCierre <= ahora;

    const actualizada = await this.prisma.encuesta.update({
      where: { id },
      data: {
        estado: dto.estado,
        ...(limpiarFechaCierre ? { fechaCierre: null } : {}),
      },
      include: {
        unidad: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        opciones: { orderBy: { orden: 'asc' } },
        votos: {
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
    });

    const usuario = await this.obtenerPerfilUsuario(actor.sub);
    return this.mapearEncuesta(actualizada, actor.sub, usuario, alcance, new Date());
  }

  async eliminar(alcance: AlcanceAcceso, id: number) {
    const actual = await this.prisma.encuesta.findUnique({ where: { id } });
    if (!actual) {
      throw new NotFoundException(`Encuesta #${id} no encontrada`);
    }
    if (!this.puedeGestionarEncuesta(alcance, actual.unidadId)) {
      throw new ForbiddenException('No tenés permisos para eliminar esta encuesta');
    }

    await this.prisma.encuesta.delete({ where: { id } });
    return { eliminado: true, id };
  }
}
