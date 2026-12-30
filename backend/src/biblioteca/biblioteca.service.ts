import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  type Prisma,
  TipoRecursoBiblioteca,
} from '@prisma/client';
import { assertUnidadEnAlcance, resolverAlcance } from '../common/scope/alcance.util.js';
import {
  LIMITE_PDF_BYTES,
  MIMES_ADJUNTOS_PERMITIDOS,
  StorageService,
} from '../common/storage/storage.service.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CrearRecursoBibliotecaDto,
  EditarRecursoBibliotecaDto,
  ListarRecursosBibliotecaQueryDto,
} from './biblioteca.dto.js';

function normalizarTexto(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const RECURSO_INCLUDE = {
  archivo: {
    select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
  },
  unidad: { select: { id: true, nombre: true } },
  creadoPor: { select: { id: true, nombre: true, apellido: true } },
} satisfies Prisma.RecursoBibliotecaInclude;

@Injectable()
export class BibliotecaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private destinatariosDelUsuario(user: AuthUser): DestinatarioAvisoTipo[] {
    const res: DestinatarioAvisoTipo[] = [DestinatarioAvisoTipo.TODOS];
    const esEducador = user.asignaciones.some(
      (a) => a.tipoMiembro === 'EDUCADOR' || (!a.tipoMiembro && a.alcance !== 'PROPIO'),
    );
    const esProtagonista = user.asignaciones.some(
      (a) =>
        a.tipoMiembro === 'PROTAGONISTA' || (!a.tipoMiembro && a.alcance === 'PROPIO'),
    );
    if (esEducador) res.push(DestinatarioAvisoTipo.EDUCADORES);
    if (esProtagonista) res.push(DestinatarioAvisoTipo.PROTAGONISTAS);
    return res;
  }

  private puedeEditarRecurso(
    alcanceEdicion: AlcanceAcceso | null,
    unidadId: number | null,
  ): boolean {
    if (!alcanceEdicion) return false;
    if (alcanceEdicion.tipo === 'GLOBAL') return true;
    if (alcanceEdicion.tipo === 'UNIDAD') {
      return unidadId !== null && alcanceEdicion.unidadIds.includes(unidadId);
    }
    return false;
  }

  private destinatariosEnUnidad(user: AuthUser, unidadId: number): DestinatarioAvisoTipo[] {
    const res: DestinatarioAvisoTipo[] = [DestinatarioAvisoTipo.TODOS];
    const asigsUnidad = user.asignaciones.filter((a) => a.unidadId === unidadId);
    const esEducador = asigsUnidad.some(
      (a) => a.tipoMiembro === 'EDUCADOR' || (!a.tipoMiembro && a.alcance !== 'PROPIO'),
    );
    const esProtagonista = asigsUnidad.some(
      (a) => a.tipoMiembro === 'PROTAGONISTA' || (!a.tipoMiembro && a.alcance === 'PROPIO'),
    );
    if (esEducador) res.push(DestinatarioAvisoTipo.EDUCADORES);
    if (esProtagonista) res.push(DestinatarioAvisoTipo.PROTAGONISTAS);
    return res;
  }

  private puedeVerRecurso(
    user: AuthUser,
    alcance: AlcanceAcceso,
    recurso: { unidadId: number | null; destinatarioTipo: DestinatarioAvisoTipo },
  ): boolean {
    if (alcance.tipo === 'GLOBAL') return true;

    const unidadesUsuario = [
      ...new Set(user.asignaciones.map((a) => a.unidadId).filter((id) => Number.isInteger(id))),
    ];
    const destinatarios = this.destinatariosDelUsuario(user);

    if (recurso.unidadId === null) {
      return destinatarios.includes(recurso.destinatarioTipo);
    }

    if (alcance.tipo === 'UNIDAD' && alcance.unidadIds.includes(recurso.unidadId)) {
      return true;
    }

    if (!unidadesUsuario.includes(recurso.unidadId)) return false;
    return this.destinatariosEnUnidad(user, recurso.unidadId).includes(recurso.destinatarioTipo);
  }

  async listar(
    user: AuthUser,
    alcance: AlcanceAcceso,
    q: ListarRecursosBibliotecaQueryDto,
  ) {
    const unidadesUsuario = [
      ...new Set(user.asignaciones.map((a) => a.unidadId).filter((id) => Number.isInteger(id))),
    ];
    const unidadesVisibles =
      alcance.tipo === 'UNIDAD'
        ? [...new Set([...alcance.unidadIds, ...unidadesUsuario])]
        : unidadesUsuario;

    if (q.unidadId !== undefined && alcance.tipo !== 'GLOBAL') {
      if (!unidadesVisibles.includes(q.unidadId)) {
        throw new ForbiddenException('No tiene acceso a los recursos de la unidad solicitada');
      }
    }

    const destinatarios = this.destinatariosDelUsuario(user);

    const filtrosUnidadExtra = (unidades: number[]): Prisma.RecursoBibliotecaWhereInput[] =>
      unidades.map((uid) => ({
        unidadId: uid,
        destinatarioTipo: { in: this.destinatariosEnUnidad(user, uid) },
      }));

    const filtroVisibilidad: Prisma.RecursoBibliotecaWhereInput = (() => {
      if (alcance.tipo === 'GLOBAL') {
        return q.unidadId !== undefined
          ? { OR: [{ unidadId: q.unidadId }, { unidadId: null }] }
          : {};
      }
      if (alcance.tipo === 'UNIDAD') {
        const unidadesAlcance = alcance.unidadIds;
        if (q.unidadId !== undefined) {
          const branchUnidad: Prisma.RecursoBibliotecaWhereInput = unidadesAlcance.includes(q.unidadId)
            ? { unidadId: q.unidadId }
            : {
                unidadId: q.unidadId,
                destinatarioTipo: { in: this.destinatariosEnUnidad(user, q.unidadId) },
              };
          return {
            OR: [branchUnidad, { unidadId: null, destinatarioTipo: { in: destinatarios } }],
          };
        }
        const extraUnidades = unidadesUsuario.filter((uid) => !unidadesAlcance.includes(uid));
        return {
          OR: [
            ...(unidadesAlcance.length > 0 ? [{ unidadId: { in: unidadesAlcance } }] : []),
            ...filtrosUnidadExtra(extraUnidades),
            { unidadId: null, destinatarioTipo: { in: destinatarios } },
          ],
        };
      }
      if (q.unidadId !== undefined) {
        return {
          OR: [
            {
              unidadId: q.unidadId,
              destinatarioTipo: { in: this.destinatariosEnUnidad(user, q.unidadId) },
            },
            { unidadId: null, destinatarioTipo: { in: destinatarios } },
          ],
        };
      }
      return {
        OR: [
          ...filtrosUnidadExtra(unidadesUsuario),
          { unidadId: null, destinatarioTipo: { in: destinatarios } },
        ],
      };
    })();

    const registros = await this.prisma.recursoBiblioteca.findMany({
      where: {
        AND: [
          { activo: true },
          filtroVisibilidad,
          q.categoria ? { categoria: q.categoria } : {},
          q.soloOffline ? { destacadoOffline: true } : {},
        ],
      },
      include: RECURSO_INCLUDE,
      orderBy: [{ destacadoOffline: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });

    const alcanceEdicion = resolverAlcance(user, 'biblioteca.editar');
    const filtroTexto = normalizarTexto(q.q);

    return registros
      .filter((r) => {
        if (!filtroTexto) return true;
        return (
          normalizarTexto(r.titulo).includes(filtroTexto) ||
          normalizarTexto(r.descripcion).includes(filtroTexto) ||
          normalizarTexto(r.archivo?.nombreOriginal).includes(filtroTexto)
        );
      })
      .map((r) => ({
        ...r,
        puedeEditar: this.puedeEditarRecurso(alcanceEdicion, r.unidadId),
      }));
  }

  async obtenerArchivo(user: AuthUser, alcance: AlcanceAcceso, id: number) {
    const recurso = await this.prisma.recursoBiblioteca.findUnique({
      where: { id },
      select: {
        id: true,
        activo: true,
        tipo: true,
        archivoId: true,
        unidadId: true,
        destinatarioTipo: true,
      },
    });
    if (!recurso || !recurso.activo) {
      throw new NotFoundException('Recurso no encontrado');
    }
    if (!this.puedeVerRecurso(user, alcance, recurso)) {
      throw new ForbiddenException('No tiene permiso para acceder a este recurso');
    }
    if (recurso.tipo !== TipoRecursoBiblioteca.ARCHIVO || !recurso.archivoId) {
      throw new BadRequestException('Este recurso es un enlace externo y no tiene archivo adjunto');
    }
    return this.storage.obtener(recurso.archivoId);
  }

  obtenerConfig() {
    const limitePdfBytes =
      typeof this.storage.obtenerLimitePdfBytes === 'function'
        ? this.storage.obtenerLimitePdfBytes()
        : LIMITE_PDF_BYTES;
    const storageExterno =
      typeof this.storage.esStorageExternoActivo === 'function'
        ? this.storage.esStorageExternoActivo()
        : false;
    return { limitePdfBytes, storageExterno };
  }

  async subirArchivoMultipart(
    user: AuthUser,
    alcance: AlcanceAcceso,
    file:
      | { originalname: string; mimetype: string; size: number; buffer: Buffer }
      | undefined,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para cargar recursos en la biblioteca');
    }
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Adjuntá un archivo PDF o imagen válido');
    }
    const mime = (file.mimetype || '').trim().toLowerCase();
    if (!(MIMES_ADJUNTOS_PERMITIDOS as readonly string[]).includes(mime)) {
      throw new BadRequestException('Formato no permitido. Usá PDF, JPG, PNG o WebP.');
    }
    return this.storage.guardarBuffer({
      nombreOriginal: file.originalname || 'archivo',
      mimeType: mime,
      contenido: file.buffer,
      subidoPorId: user.sub,
      permitirPdfGrande: true,
    });
  }

  private async validarArchivoPreSubido(
    archivoId: number,
    userId: number,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    if ('$queryRaw' in db && typeof db.$queryRaw === 'function') {
      await db.$queryRaw`SELECT id FROM archivos_adjuntos WHERE id = ${archivoId} FOR UPDATE`;
    }
    const archivo = await db.archivoAdjunto.findUnique({
      where: { id: archivoId },
      select: {
        id: true,
        subidoPorId: true,
        _count: {
          select: {
            comprobantes: true,
            recursosBiblioteca: true,
          },
        },
        fotoDeUsuario: { select: { id: true } },
        comprobanteDeGasto: { select: { id: true } },
        documentoEducador: { select: { id: true } },
      },
    });
    if (!archivo) {
      throw new NotFoundException('El archivo adjunto no existe o ya fue eliminado');
    }
    if (archivo.subidoPorId !== userId) {
      throw new ForbiddenException('No podés usar un archivo subido por otro usuario');
    }
    const yaUsado =
      archivo._count.comprobantes > 0 ||
      archivo._count.recursosBiblioteca > 0 ||
      Boolean(archivo.fotoDeUsuario) ||
      Boolean(archivo.comprobanteDeGasto) ||
      Boolean(archivo.documentoEducador);
    if (yaUsado) {
      throw new BadRequestException('El archivo seleccionado ya está asociado a otro registro');
    }
  }

  async crear(user: AuthUser, alcance: AlcanceAcceso, dto: CrearRecursoBibliotecaDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para cargar recursos en la biblioteca');
    }

    let unidadId: number | null = dto.unidadId ?? null;
    if (alcance.tipo === 'UNIDAD') {
      if (unidadId === null) {
        if (alcance.unidadIds.length === 1) {
          unidadId = alcance.unidadIds[0];
        } else {
          throw new ForbiddenException(
            'Solo jefatura con alcance global puede publicar recursos para todo el grupo; elegí una de tus unidades.',
          );
        }
      }
      assertUnidadEnAlcance(alcance, unidadId);
    }

    if (unidadId !== null) {
      const unidad = await this.prisma.unidadOrganizativa.findUnique({
        where: { id: unidadId },
        select: { id: true, activa: true },
      });
      if (!unidad || !unidad.activa) {
        throw new BadRequestException('La unidad seleccionada no existe o está inactiva');
      }
    }

    let archivoId: number | null = null;
    if (dto.tipo === TipoRecursoBiblioteca.ARCHIVO && dto.archivoId) {
      const preSubidoId = dto.archivoId;
      const ejecutar = async (tx: Prisma.TransactionClient | PrismaService) => {
        await this.validarArchivoPreSubido(preSubidoId, user.sub, tx);
        const creado = await tx.recursoBiblioteca.create({
          data: {
            titulo: dto.titulo,
            descripcion: dto.descripcion?.trim() || null,
            categoria: dto.categoria,
            tipo: dto.tipo,
            archivoId: preSubidoId,
            urlExterna: null,
            unidadId,
            destinatarioTipo: dto.destinatarioTipo,
            destacadoOffline: dto.destacadoOffline,
            creadoPorId: user.sub,
            activo: true,
          },
          include: RECURSO_INCLUDE,
        });
        return { ...creado, puedeEditar: true };
      };
      return this.prisma.$transaction
        ? this.prisma.$transaction((tx) => ejecutar(tx))
        : ejecutar(this.prisma);
    }

    if (dto.tipo === TipoRecursoBiblioteca.ARCHIVO) {
      if (dto.archivo) {
        const guardado = await this.storage.guardarBase64({
          nombreOriginal: dto.archivo.nombreOriginal,
          mimeType: dto.archivo.mimeType,
          contenidoBase64: dto.archivo.contenidoBase64,
          subidoPorId: user.sub,
        });
        archivoId = guardado.id;
      } else {
        throw new BadRequestException('Adjuntá un archivo PDF o imagen');
      }
    }

    try {
      const creado = await this.prisma.recursoBiblioteca.create({
        data: {
          titulo: dto.titulo,
          descripcion: dto.descripcion?.trim() || null,
          categoria: dto.categoria,
          tipo: dto.tipo,
          archivoId,
          urlExterna:
            dto.tipo === TipoRecursoBiblioteca.ENLACE ? (dto.urlExterna?.trim() ?? null) : null,
          unidadId,
          destinatarioTipo: dto.destinatarioTipo,
          destacadoOffline: dto.destacadoOffline,
          creadoPorId: user.sub,
          activo: true,
        },
        include: RECURSO_INCLUDE,
      });
      return { ...creado, puedeEditar: true };
    } catch (err) {
      if (archivoId !== null) {
        await this.storage.eliminar(archivoId);
      }
      throw err;
    }
  }

  async editar(
    user: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: EditarRecursoBibliotecaDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para editar recursos');
    }

    const existente = await this.prisma.recursoBiblioteca.findUnique({ where: { id } });
    if (!existente || !existente.activo) {
      throw new NotFoundException('Recurso no encontrado');
    }

    if (alcance.tipo === 'UNIDAD') {
      if (existente.unidadId === null) {
        throw new ForbiddenException('Solo alcance global puede editar recursos de todo el grupo');
      }
      assertUnidadEnAlcance(alcance, existente.unidadId);
    }

    let unidadId = existente.unidadId;
    if (dto.unidadId !== undefined) {
      if (alcance.tipo === 'UNIDAD') {
        if (dto.unidadId === null) {
          throw new ForbiddenException('Solo alcance global puede asignar un recurso a todo el grupo');
        }
        assertUnidadEnAlcance(alcance, dto.unidadId);
      }
      if (dto.unidadId !== null) {
        const unidad = await this.prisma.unidadOrganizativa.findUnique({
          where: { id: dto.unidadId },
          select: { id: true, activa: true },
        });
        if (!unidad || !unidad.activa) {
          throw new BadRequestException('La unidad seleccionada no existe o está inactiva');
        }
      }
      unidadId = dto.unidadId;
    }

    if (dto.urlExterna !== undefined && existente.tipo !== TipoRecursoBiblioteca.ENLACE) {
      throw new BadRequestException('No se puede definir URL externa en un recurso de tipo archivo');
    }
    if (
      existente.tipo === TipoRecursoBiblioteca.ENLACE &&
      dto.urlExterna === null
    ) {
      throw new BadRequestException('El enlace externo es obligatorio para este recurso');
    }

    let nuevoArchivoId: number | undefined;
    if (dto.archivoId) {
      if (existente.tipo !== TipoRecursoBiblioteca.ARCHIVO) {
        throw new BadRequestException('No se puede adjuntar un archivo a un recurso de tipo enlace');
      }
      const preSubidoId = dto.archivoId;
      const archivoAnteriorId = existente.archivoId;
      const ejecutar = async (tx: Prisma.TransactionClient | PrismaService) => {
        await this.validarArchivoPreSubido(preSubidoId, user.sub, tx);
        const actualizado = await tx.recursoBiblioteca.update({
          where: { id },
          data: {
            ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
            ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
            ...(dto.categoria !== undefined ? { categoria: dto.categoria } : {}),
            ...(dto.urlExterna !== undefined ? { urlExterna: dto.urlExterna?.trim() || null } : {}),
            archivoId: preSubidoId,
            unidadId,
            ...(dto.destinatarioTipo !== undefined ? { destinatarioTipo: dto.destinatarioTipo } : {}),
            ...(dto.destacadoOffline !== undefined ? { destacadoOffline: dto.destacadoOffline } : {}),
          },
          include: RECURSO_INCLUDE,
        });
        return { ...actualizado, puedeEditar: true };
      };
      const actualizado = await (this.prisma.$transaction
        ? this.prisma.$transaction((tx) => ejecutar(tx))
        : ejecutar(this.prisma));
      if (archivoAnteriorId && archivoAnteriorId !== preSubidoId) {
        await this.storage.eliminar(archivoAnteriorId);
      }
      return actualizado;
    } else if (dto.archivo) {
      if (existente.tipo !== TipoRecursoBiblioteca.ARCHIVO) {
        throw new BadRequestException('No se puede adjuntar un archivo a un recurso de tipo enlace');
      }
      const guardado = await this.storage.guardarBase64({
        nombreOriginal: dto.archivo.nombreOriginal,
        mimeType: dto.archivo.mimeType,
        contenidoBase64: dto.archivo.contenidoBase64,
        subidoPorId: user.sub,
      });
      nuevoArchivoId = guardado.id;
    }

    const archivoAnteriorId = existente.archivoId;
    try {
      const actualizado = await this.prisma.recursoBiblioteca.update({
        where: { id },
        data: {
          ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
          ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
          ...(dto.categoria !== undefined ? { categoria: dto.categoria } : {}),
          ...(dto.urlExterna !== undefined ? { urlExterna: dto.urlExterna?.trim() || null } : {}),
          ...(nuevoArchivoId !== undefined ? { archivoId: nuevoArchivoId } : {}),
          unidadId,
          ...(dto.destinatarioTipo !== undefined ? { destinatarioTipo: dto.destinatarioTipo } : {}),
          ...(dto.destacadoOffline !== undefined ? { destacadoOffline: dto.destacadoOffline } : {}),
        },
        include: RECURSO_INCLUDE,
      });

      if (nuevoArchivoId !== undefined && archivoAnteriorId && archivoAnteriorId !== nuevoArchivoId) {
        await this.storage.eliminar(archivoAnteriorId);
      }

      return { ...actualizado, puedeEditar: true };
    } catch (err) {
      if (nuevoArchivoId !== undefined) {
        await this.storage.eliminar(nuevoArchivoId);
      }
      throw err;
    }
  }

  async eliminar(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para eliminar recursos');
    }
    const existente = await this.prisma.recursoBiblioteca.findUnique({ where: { id } });
    if (!existente || !existente.activo) {
      throw new NotFoundException('Recurso no encontrado');
    }
    if (alcance.tipo === 'UNIDAD') {
      if (existente.unidadId === null) {
        throw new ForbiddenException('Solo alcance global puede eliminar recursos de todo el grupo');
      }
      assertUnidadEnAlcance(alcance, existente.unidadId);
    }

    await this.prisma.recursoBiblioteca.delete({ where: { id } });
    if (existente.archivoId) {
      await this.storage.eliminar(existente.archivoId);
    }
    return { id, eliminado: true };
  }
}
