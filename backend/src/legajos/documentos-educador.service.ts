import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { assertUnidadEnAlcance } from '../common/scope/alcance.util.js';
import { StorageService } from '../common/storage/storage.service.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { fechaIsoArgentinaHoy, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ActualizarDocumentoEducadorDto,
  CrearDocumentoEducadorDto,
  ListarDocumentosEducadorQueryDto,
} from './documentos-educador.dto.js';

export type EstadoDocumentoEducadorCalculado =
  | 'VENCIDO'
  | 'POR_VENCER'
  | 'VIGENTE'
  | 'EN_TRAMITE';

const DIA_MS = 86_400_000;

export function calcularEstadoDocumento(
  doc: { enTramite: boolean; fechaVencimiento: Date | null },
  hoyIso: string,
  diasVentana = 30,
): { estadoCalculado: EstadoDocumentoEducadorCalculado; diasRestantes: number | null } {
  if (doc.enTramite) {
    return { estadoCalculado: 'EN_TRAMITE', diasRestantes: null };
  }
  if (!doc.fechaVencimiento) {
    return { estadoCalculado: 'VIGENTE', diasRestantes: null };
  }
  const vencMs = Date.parse(`${doc.fechaVencimiento.toISOString().slice(0, 10)}T00:00:00.000Z`);
  const hoyMs = Date.parse(`${hoyIso}T00:00:00.000Z`);
  const diasRestantes = Math.round((vencMs - hoyMs) / DIA_MS);
  if (diasRestantes < 0) {
    return { estadoCalculado: 'VENCIDO', diasRestantes };
  }
  if (diasRestantes <= diasVentana) {
    return { estadoCalculado: 'POR_VENCER', diasRestantes };
  }
  return { estadoCalculado: 'VIGENTE', diasRestantes };
}

function parsearFechaUtcOpcional(iso: string | null | undefined): Date | null | undefined {
  if (iso === undefined) return undefined;
  if (iso === null) return null;
  const { anio, mes, dia } = validarFechaCalendarioIso(iso);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

const INCLUDE_DOC = {
  usuario: {
    select: {
      id: true,
      dni: true,
      nombre: true,
      apellido: true,
      tipoMiembro: true,
      asignaciones: {
        where: { activo: true },
        select: { unidadId: true, unidad: { select: { id: true, nombre: true } } },
      },
    },
  },
  registradoPor: { select: { id: true, nombre: true, apellido: true } },
  archivo: { select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true } },
} satisfies Prisma.DocumentoEducadorInclude;

@Injectable()
export class DocumentosEducadorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private assertAccesoUsuario(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    targetUsuarioId: number,
    unidadesTarget: readonly number[],
  ): void {
    if (actor.sub === targetUsuarioId) return;
    if (alcance.tipo === 'GLOBAL') return;
    if (
      alcance.tipo === 'UNIDAD' &&
      unidadesTarget.some((id) => alcance.unidadIds.includes(id))
    ) {
      return;
    }
    throw new ForbiddenException('Esta documentación pertenece a un educador fuera de tu unidad');
  }

  private enriquecer<
    T extends {
      enTramite: boolean;
      fechaVencimiento: Date | null;
      archivoId: number | null;
      archivo?: { nombreOriginal: string } | null;
    },
  >(doc: T, hoyIso: string) {
    const { estadoCalculado, diasRestantes } = calcularEstadoDocumento(doc, hoyIso);
    return {
      ...doc,
      estadoCalculado,
      diasRestantes,
      tieneArchivo: Boolean(doc.archivoId),
      archivoNombre: doc.archivo?.nombreOriginal ?? null,
    };
  }

  async listarEducadoresAccesibles(actor: AuthUser, alcance: AlcanceAcceso) {
    const where: Prisma.UsuarioWhereInput = {
      activo: true,
      tipoMiembro: 'EDUCADOR',
    };
    if (alcance.tipo === 'PROPIO') {
      where.id = actor.sub;
    } else if (alcance.tipo === 'UNIDAD') {
      where.OR = [
        { id: actor.sub },
        { asignaciones: { some: { activo: true, unidadId: { in: alcance.unidadIds } } } },
      ];
    }
    return this.prisma.usuario.findMany({
      where,
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        asignaciones: {
          where: { activo: true },
          select: { unidad: { select: { id: true, nombre: true } } },
        },
      },
      orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
    });
  }

  async listar(actor: AuthUser, alcance: AlcanceAcceso, q: ListarDocumentosEducadorQueryDto) {
    const hoyIso = fechaIsoArgentinaHoy();
    const whereUsuario: Prisma.UsuarioWhereInput = {
      tipoMiembro: 'EDUCADOR',
    };

    if (q.usuarioId !== undefined) {
      if (q.usuarioId !== actor.sub) {
        if (alcance.tipo === 'PROPIO') {
          throw new ForbiddenException('Solo podés ver tu propia documentación');
        }
        const target = await this.prisma.usuario.findUnique({
          where: { id: q.usuarioId },
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        });
        if (!target) {
          throw new NotFoundException(`Educador #${q.usuarioId} no encontrado`);
        }
        this.assertAccesoUsuario(
          actor,
          alcance,
          target.id,
          target.asignaciones.map((a) => a.unidadId),
        );
      }
    }

    const where: Prisma.DocumentoEducadorWhereInput = {
      ...(q.tipo ? { tipo: q.tipo } : {}),
      ...(q.usuarioId !== undefined ? { usuarioId: q.usuarioId } : {}),
      usuario: whereUsuario,
    };

    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
      whereUsuario.asignaciones = { some: { activo: true, unidadId: q.unidadId } };
    } else if (alcance.tipo === 'PROPIO') {
      where.usuarioId = actor.sub;
    } else if (alcance.tipo === 'UNIDAD' && q.usuarioId === undefined) {
      where.OR = [
        { usuarioId: actor.sub },
        {
          usuario: {
            tipoMiembro: 'EDUCADOR',
            asignaciones: { some: { activo: true, unidadId: { in: alcance.unidadIds } } },
          },
        },
      ];
    }

    const docs = await this.prisma.documentoEducador.findMany({
      where,
      include: INCLUDE_DOC,
      orderBy: [{ fechaVencimiento: 'asc' }, { usuario: { apellido: 'asc' } }],
    });

    const enriquecidos = docs.map((d) => this.enriquecer(d, hoyIso));
    if (q.estado === 'TODOS') return enriquecidos;
    return enriquecidos.filter((d) => d.estadoCalculado === q.estado);
  }

  async crear(actor: AuthUser, alcance: AlcanceAcceso, dto: CrearDocumentoEducadorDto) {
    const targetUsuarioId = dto.usuarioId ?? actor.sub;
    const target = await this.prisma.usuario.findUnique({
      where: { id: targetUsuarioId },
      select: {
        id: true,
        tipoMiembro: true,
        asignaciones: { where: { activo: true }, select: { unidadId: true } },
      },
    });
    if (!target) {
      throw new NotFoundException(`Miembro #${targetUsuarioId} no encontrado`);
    }
    if (target.tipoMiembro !== 'EDUCADOR') {
      throw new BadRequestException('Esta documentación aplica únicamente a educadores');
    }
    this.assertAccesoUsuario(
      actor,
      alcance,
      target.id,
      target.asignaciones.map((a) => a.unidadId),
    );

    const fechaEmision = parsearFechaUtcOpcional(dto.fechaEmision) ?? null;
    const fechaVencimiento = parsearFechaUtcOpcional(dto.fechaVencimiento) ?? null;
    if (fechaEmision && fechaVencimiento && fechaVencimiento < fechaEmision) {
      throw new BadRequestException(
        'La fecha de vencimiento no puede ser anterior a la fecha de emisión',
      );
    }

    let archivoId: number | null = null;
    if (dto.archivo) {
      const guardado = await this.storage.guardarBase64({
        nombreOriginal: dto.archivo.nombreOriginal,
        mimeType: dto.archivo.mimeType,
        contenidoBase64: dto.archivo.contenidoBase64,
        subidoPorId: actor.sub,
      });
      archivoId = guardado.id;
    }

    const creado = await this.prisma.documentoEducador.create({
      data: {
        usuarioId: target.id,
        tipo: dto.tipo,
        titulo: dto.titulo,
        fechaEmision,
        fechaVencimiento,
        enTramite: dto.enTramite,
        observaciones: dto.observaciones ? dto.observaciones.trim() || null : null,
        archivoId,
        registradoPorId: actor.sub,
      },
      include: INCLUDE_DOC,
    });

    return this.enriquecer(creado, fechaIsoArgentinaHoy());
  }

  async actualizar(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: ActualizarDocumentoEducadorDto,
  ) {
    const actual = await this.prisma.documentoEducador.findUnique({
      where: { id },
      include: {
        usuario: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!actual) {
      throw new NotFoundException(`Documento #${id} no encontrado`);
    }
    this.assertAccesoUsuario(
      actor,
      alcance,
      actual.usuarioId,
      actual.usuario.asignaciones.map((a) => a.unidadId),
    );

    const nuevaEmision =
      dto.fechaEmision !== undefined ? parsearFechaUtcOpcional(dto.fechaEmision) : actual.fechaEmision;
    const nuevoVencimiento =
      dto.fechaVencimiento !== undefined
        ? parsearFechaUtcOpcional(dto.fechaVencimiento)
        : actual.fechaVencimiento;
    if (nuevaEmision && nuevoVencimiento && nuevoVencimiento < nuevaEmision) {
      throw new BadRequestException(
        'La fecha de vencimiento no puede ser anterior a la fecha de emisión',
      );
    }

    let nuevoArchivoId: number | null | undefined = undefined;
    let archivoViejoAEliminar: number | null = null;

    if (dto.archivo) {
      const guardado = await this.storage.guardarBase64({
        nombreOriginal: dto.archivo.nombreOriginal,
        mimeType: dto.archivo.mimeType,
        contenidoBase64: dto.archivo.contenidoBase64,
        subidoPorId: actor.sub,
      });
      nuevoArchivoId = guardado.id;
      archivoViejoAEliminar = actual.archivoId;
    } else if (dto.eliminarArchivo && actual.archivoId) {
      nuevoArchivoId = null;
      archivoViejoAEliminar = actual.archivoId;
    }

    const data: Prisma.DocumentoEducadorUpdateInput = {};
    if (dto.tipo !== undefined) data.tipo = dto.tipo;
    if (dto.titulo !== undefined) data.titulo = dto.titulo;
    if (dto.fechaEmision !== undefined) data.fechaEmision = nuevaEmision;
    if (dto.fechaVencimiento !== undefined) data.fechaVencimiento = nuevoVencimiento;
    if (dto.enTramite !== undefined) data.enTramite = dto.enTramite;
    if (dto.observaciones !== undefined) {
      data.observaciones = dto.observaciones ? dto.observaciones.trim() || null : null;
    }
    if (nuevoArchivoId !== undefined) {
      data.archivo =
        nuevoArchivoId === null ? { disconnect: true } : { connect: { id: nuevoArchivoId } };
    }

    const actualizado = await this.prisma.documentoEducador.update({
      where: { id },
      data,
      include: INCLUDE_DOC,
    });

    if (archivoViejoAEliminar) {
      await this.storage.eliminar(archivoViejoAEliminar).catch(() => undefined);
    }

    return this.enriquecer(actualizado, fechaIsoArgentinaHoy());
  }

  async eliminar(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    const actual = await this.prisma.documentoEducador.findUnique({
      where: { id },
      include: {
        usuario: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!actual) {
      throw new NotFoundException(`Documento #${id} no encontrado`);
    }
    this.assertAccesoUsuario(
      actor,
      alcance,
      actual.usuarioId,
      actual.usuario.asignaciones.map((a) => a.unidadId),
    );

    await this.prisma.documentoEducador.delete({ where: { id } });
    if (actual.archivoId) {
      await this.storage.eliminar(actual.archivoId).catch(() => undefined);
    }
    return { eliminado: true, id };
  }

  async obtenerArchivo(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    const actual = await this.prisma.documentoEducador.findUnique({
      where: { id },
      include: {
        usuario: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!actual) {
      throw new NotFoundException(`Documento #${id} no encontrado`);
    }
    this.assertAccesoUsuario(
      actor,
      alcance,
      actual.usuarioId,
      actual.usuario.asignaciones.map((a) => a.unidadId),
    );
    if (!actual.archivoId) {
      throw new NotFoundException('Este documento no tiene un archivo adjunto');
    }
    return this.storage.obtener(actual.archivoId);
  }
}
