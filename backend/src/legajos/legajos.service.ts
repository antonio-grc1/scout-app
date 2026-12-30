import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AlcanceRol, EstadoEntrega, type Prisma } from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import * as crypto from 'crypto';
import {
  alcanceEfectivo,
  assertActorDominaObjetivo,
  esAdultoResponsableDeProtagonista,
  esRolEducadorEfectivo,
  filtroAsignacionVigenteEnCiclo,
  filtroPorDuenioSegunAlcance,
  filtroUsuariosPorAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { CLAVES_SALUD_DATOS_FIJOS } from '../common/utils/datos-salud.util.js';
import { cicloOrigenDePreparacion, mencionaAnio, reemplazarAnio } from '../common/utils/ciclo.util.js';
import { anioActual, calcularEdad } from '../common/utils/fechas.util.js';
import {
  CLAVES_FAMILIARES_CONTACTO_COMPARTIBLES,
  extraerClavesPersistiblesEsquema,
  sanitizarJsonPlano,
  validarDestinatarioPlantilla,
} from '../common/utils/plantillas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CrearPlantillaDto,
  EditarPlantillaDto,
  GuardarEntregaDto,
  ListarEntregasQueryDto,
  PrepararPlantillasCicloDto,
} from './legajos.dto.js';

/**
 * Campos que devuelve la verificación de QR/código/DNI de una ficha. Antes incluía `updatedAt`,
 * que EntregaFormulario no tiene: Prisma rechazaba la consulta y toda verificación respondía 400.
 * Exportado para que un test lo contraste con el schema real.
 */
export const SELECT_DETALLE_ENTREGA_QR = {
  id: true,
  cicloAnio: true,
  estado: true,
  hashVerificacion: true,
  fechaValidacionFisica: true,
  plantillaId: true,
  usuarioId: true,
  validadoPorUsuarioId: true,
  plantilla: { select: { id: true, codigo: true, titulo: true, version: true } },
  usuario: {
    select: {
      id: true,
      dni: true,
      nombre: true,
      apellido: true,
      activo: true,
      asignaciones: {
        where: { activo: true },
        select: { unidadId: true, unidad: { select: { id: true, nombre: true } } },
      },
    },
  },
  validadoPor: { select: { id: true, nombre: true, apellido: true } },
} satisfies Prisma.EntregaFormularioSelect;

export const CAMPOS_DATOS_FIJOS_PERMITIDOS = new Set([
  'domicilio',
  'protagonista_domicilio',
  'protagonista_telefono',
  'obra_social',
  'obra_social_afiliado',
  'religion',
  'ocupacion_estudios',
  'profesion_ocupacion',
  'nivel_formacion_scout',
  'posee_licencia_conducir',
  'menor_nacionalidad',
  'telefono_urgencias',
  'telefono_urgencias_medicas',
  'tel_emergencia_1',
  'tel_emergencia_2',
  'emergencia_nombre',
  'emergencia_vinculo',
  'emergencia_telefono',
  'madre_nombres',
  'madre_dni',
  'madre_domicilio',
  'madre_convive',
  'madre_email',
  'madre_telefono',
  'madre_profesion',
  'madre_estado_civil',
  'padre_nombres',
  'padre_dni',
  'padre_domicilio',
  'padre_convive',
  'padre_email',
  'padre_telefono',
  'padre_profesion',
  'padre_estado_civil',
  'tutor_nombres',
  'tutor_dni',
  'tutor_domicilio',
  'tutor_convive',
  'tutor_email',
  'tutor_telefono',
  'tutor_profesion',
  'tutor_estado_civil',
  'tutor_vinculo',
  // Ficha médica: la lista vive en un solo lugar, compartida con el padrón.
  ...CLAVES_SALUD_DATOS_FIJOS,
]);

export const CAMPOS_FAMILIARES_PERMITIDOS_COMPARTIR = new Set<string>(
  CLAVES_FAMILIARES_CONTACTO_COMPARTIBLES,
);

export function calcularHashVerificacion(
  usuarioId: number,
  plantillaId: number,
  cicloAnio: number,
  versionImpresion: number,
  respuestas: Record<string, unknown>,
): string {
  const payload = JSON.stringify({
    u: usuarioId,
    p: plantillaId,
    c: cicloAnio,
    v: versionImpresion,
    r: respuestas,
    salt: crypto.randomBytes(8).toString('hex'),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

const CLAVES_TEXTO_VISIBLE = new Set([
  'titulo',
  'nombreCorto',
  'descripcion',
  'label',
  'textoLegal',
  'textoIntroduccion',
  'textoCierre',
]);

/** Cantidad de textos visibles del esquema que mencionan ese año. */
function textosQueMencionanAnio(nodo: unknown, anio: number): number {
  if (Array.isArray(nodo)) return nodo.reduce<number>((n, v) => n + textosQueMencionanAnio(v, anio), 0);
  if (!nodo || typeof nodo !== 'object') return 0;
  let total = 0;
  for (const [clave, valor] of Object.entries(nodo)) {
    if (typeof valor === 'string') {
      if (CLAVES_TEXTO_VISIBLE.has(clave) && mencionaAnio(valor, anio)) total++;
    } else {
      total += textosQueMencionanAnio(valor, anio);
    }
  }
  return total;
}

/**
 * Arma la copia de un documento para otro ciclo. Cambia el año en el código, el título y el
 * subtítulo; los textos internos quedan igual porque un año ahí puede ser una ley o una fecha.
 * `anioImpreso` le avisa al generador de PDF que corrija el año impreso en los moldes oficiales.
 */
export function construirPlantillaParaCiclo(
  plantilla: {
    codigo: string;
    titulo: string;
    version: string;
    cicloAnio: number;
    esquemaCamposJson: unknown;
    mapeoPdfJson: unknown;
  },
  cicloDestino: number,
) {
  const cambiar = (texto: string) => reemplazarAnio(texto, plantilla.cicloAnio, cicloDestino);
  const esquema = { ...(plantilla.esquemaCamposJson as Record<string, unknown>) };
  for (const clave of ['tituloDocumento', 'subtituloDocumento']) {
    const valor = esquema[clave];
    if (typeof valor === 'string') esquema[clave] = cambiar(valor);
  }
  const mapeo = plantilla.mapeoPdfJson as Record<string, unknown>;
  return {
    codigo: cambiar(plantilla.codigo),
    titulo: cambiar(plantilla.titulo),
    // Las oficiales usan "AAAA.N": el ciclo nuevo arranca en la revisión 1.
    version: /^\d{4}\.\d+$/.test(plantilla.version) ? `${cicloDestino}.1` : plantilla.version,
    cicloAnio: cicloDestino,
    esquemaCamposJson: esquema as Prisma.InputJsonObject,
    mapeoPdfJson: {
      ...mapeo,
      // Los documentos editables guardan acá una copia del esquema: tiene que ser la del ciclo nuevo.
      ...(mapeo?.esquemaDocumento ? { esquemaDocumento: esquema } : {}),
      anioImpreso: cicloDestino,
    } as Prisma.InputJsonObject,
    activa: true,
  };
}

@Injectable()
export class LegajosService {
  private readonly logger = new Logger(LegajosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  /** Aviso al propio miembro sobre su legajo. Si falla, la operación igual queda hecha. */
  private async avisarAlMiembro(usuarioId: number, titulo: string, mensaje: string) {
    if (!this.avisos) return;
    try {
      await this.avisos.crearDelSistema({
        titulo: titulo.slice(0, 150),
        mensaje,
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: [usuarioId],
        enviarPush: true,
        enviarEmail: false,
      });
    } catch (err) {
      this.logger.warn(`No se pudo avisar al miembro #${usuarioId} sobre su legajo: ${(err as Error).message}`);
    }
  }

  // ---------------- Plantillas ----------------
  async listarPlantillas(alcance?: AlcanceAcceso, incluirInactivas = false, cicloAnio?: number) {
    const puedeVerInactivas = incluirInactivas && alcance?.tipo === 'GLOBAL';
    return this.prisma.plantillaFormulario.findMany({
      where: {
        ...(puedeVerInactivas ? {} : { activa: true }),
        ...(cicloAnio ? { cicloAnio } : {}),
      },
      orderBy: [{ cicloAnio: 'desc' }, { id: 'asc' }],
    });
  }

  async obtenerPlantilla(id: number, alcance?: AlcanceAcceso) {
    const plantilla = await this.prisma.plantillaFormulario.findUnique({ where: { id } });
    if (!plantilla || (!plantilla.activa && alcance && alcance.tipo !== 'GLOBAL')) {
      throw new NotFoundException('Plantilla no encontrada');
    }
    return plantilla;
  }

  async crearPlantilla(alcance: AlcanceAcceso, dto: CrearPlantillaDto) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Gestionar plantillas requiere alcance global');
    }
    return this.prisma.plantillaFormulario.create({
      data: {
        codigo: dto.codigo,
        titulo: dto.titulo,
        version: dto.version,
        cicloAnio: dto.cicloAnio,
        esquemaCamposJson: dto.esquemaCamposJson as Prisma.InputJsonObject,
        mapeoPdfJson: dto.mapeoPdfJson as Prisma.InputJsonObject,
        activa: dto.activa,
      },
    });
  }

  async editarPlantilla(alcance: AlcanceAcceso, id: number, dto: EditarPlantillaDto) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Gestionar plantillas requiere alcance global');
    }
    const actual = await this.prisma.plantillaFormulario.findUnique({ where: { id } });
    if (!actual) throw new NotFoundException('Plantilla no encontrada');
    return this.prisma.plantillaFormulario.update({
      where: { id },
      data: {
        codigo: dto.codigo,
        titulo: dto.titulo,
        version: dto.version,
        cicloAnio: dto.cicloAnio,
        esquemaCamposJson: dto.esquemaCamposJson ? (dto.esquemaCamposJson as Prisma.InputJsonObject) : undefined,
        mapeoPdfJson: dto.mapeoPdfJson ? (dto.mapeoPdfJson as Prisma.InputJsonObject) : undefined,
        activa: dto.activa,
      },
    });
  }

  // ---------------- Preparación del ciclo siguiente ----------------
  /** Documentos activos del año anterior, con el nombre y el código que tendrían en `cicloDestino`. */
  async previsualizarPlantillasCiclo(alcance: AlcanceAcceso, cicloDestino: number) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Gestionar plantillas requiere alcance global');
    }
    const cicloOrigen = cicloOrigenDePreparacion(cicloDestino);
    const [origen, destino] = await Promise.all([
      this.prisma.plantillaFormulario.findMany({
        where: { cicloAnio: cicloOrigen, activa: true },
        orderBy: { id: 'asc' },
      }),
      this.prisma.plantillaFormulario.findMany({
        where: { cicloAnio: cicloDestino },
        select: { codigo: true },
      }),
    ]);
    const codigosDestino = new Set(destino.map((p) => p.codigo));

    return {
      cicloOrigen,
      cicloDestino,
      items: origen.map((p) => {
        const copia = construirPlantillaParaCiclo(p, cicloDestino);
        const mapeo = (p.mapeoPdfJson ?? {}) as Record<string, unknown>;
        return {
          plantillaId: p.id,
          titulo: p.titulo,
          tituloNuevo: copia.titulo,
          principal: (p.esquemaCamposJson as { esPrincipal?: unknown } | null)?.esPrincipal === true,
          yaPreparada: codigosDestino.has(copia.codigo),
          /** Trae un PDF subido por el grupo: si tiene el año impreso, hay que subirlo de nuevo. */
          pdfPropio: typeof mapeo.pdfBaseDataUrl === 'string' && mapeo.pdfBaseDataUrl.length > 0,
          /** En los textos internos quedan menciones al año anterior, que no se cambian solas. */
          textosConAnioAnterior: textosQueMencionanAnio(copia.esquemaCamposJson, cicloOrigen),
        };
      }),
    };
  }

  /** Copia los documentos elegidos al ciclo indicado. Repetirla no duplica ni pisa los que ya están. */
  async prepararPlantillasCiclo(alcance: AlcanceAcceso, dto: PrepararPlantillasCicloDto) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Gestionar plantillas requiere alcance global');
    }
    const cicloOrigen = cicloOrigenDePreparacion(dto.cicloAnio);
    const ids = [...new Set(dto.plantillaIds)];
    const origen = await this.prisma.plantillaFormulario.findMany({
      where: { id: { in: ids }, cicloAnio: cicloOrigen, activa: true },
      orderBy: { id: 'asc' },
    });
    if (origen.length !== ids.length) {
      throw new BadRequestException(
        `Algún documento elegido ya no está activo en el ciclo ${cicloOrigen}. Actualizá la lista y probá de nuevo.`,
      );
    }
    // El único [codigo, cicloAnio] evita duplicados aunque dos personas lo hagan a la vez.
    const { count } = await this.prisma.plantillaFormulario.createMany({
      data: origen.map((p) => construirPlantillaParaCiclo(p, dto.cicloAnio)),
      skipDuplicates: true,
    });
    return {
      cicloAnio: dto.cicloAnio,
      creadas: count,
      yaExistian: origen.length - count,
      mensaje: `${count} documentos copiados al ciclo ${dto.cicloAnio}`,
    };
  }

  // ---------------- Precarga de Formulario ----------------
  /**
   * Obtiene los datos fijos del usuario y la última entrega (si existe) para que
   * el cliente arme el formulario dinámico con los valores prellenados.
   */
  async obtenerDatosPrecarga(
    alcance: AlcanceAcceso,
    usuarioId: number,
    plantillaId: number,
    cicloAnio: number,
    actorId?: number,
  ) {
    if (!Number.isInteger(cicloAnio) || cicloAnio < 2000 || cicloAnio > 2100) {
      throw new BadRequestException('Ciclo anual inválido');
    }
    const esAdultoDeHijo =
      actorId && actorId !== usuarioId
        ? await esAdultoResponsableDeProtagonista(this.prisma, actorId, usuarioId)
        : false;
    const usuario = await this.prisma.usuario.findFirst({
      where: esAdultoDeHijo
        ? { id: usuarioId, activo: true }
        : { AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        fechaNacimiento: true,
        emailContacto: true,
        telefonoContacto: true,
        tipoMiembro: true,
        datosFijosJson: true,
        grupoFamiliar: { select: { id: true, nombreFamilia: true } },
        asignaciones: {
          where: { activo: true },
          select: {
            unidad: { select: { id: true, nombre: true } },
            rol: { select: { id: true, nombre: true, tipoMiembro: true, alcancePorDefecto: true } },
          },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado en su alcance');

    const plantilla = await this.prisma.plantillaFormulario.findUnique({ where: { id: plantillaId } });
    if (!plantilla || !plantilla.activa) throw new NotFoundException('Plantilla inexistente o inactiva');

    const ultimaEntrega = await this.prisma.entregaFormulario.findFirst({
      where: { usuarioId, plantillaId, cicloAnio },
      orderBy: { id: 'desc' },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    const edad = calcularEdad(usuario.fechaNacimiento);
    const esMenor = edad < 18;
    const tipoExplicit = (usuario as { tipoMiembro?: string | null }).tipoMiembro;
    const esEducador =
      tipoExplicit === 'EDUCADOR'
        ? true
        : tipoExplicit === 'PROTAGONISTA'
          ? false
          : usuario.asignaciones.some((a) => esRolEducadorEfectivo(a.rol));

    let datosFamiliaresSugeridos: Record<string, unknown> = {};
    if (usuario.grupoFamiliar) {
      const hermanos = await this.prisma.usuario.findMany({
        where: {
          grupoFamiliarId: usuario.grupoFamiliar.id,
          id: { not: usuario.id },
        },
        select: { datosFijosJson: true },
        take: 5,
      });
      for (const h of hermanos) {
        if (h.datosFijosJson && typeof h.datosFijosJson === 'object') {
          const obj = h.datosFijosJson as Record<string, unknown>;
          for (const [k, v] of Object.entries(obj)) {
            if (CAMPOS_FAMILIARES_PERMITIDOS_COMPARTIR.has(k) && !(k in datosFamiliaresSugeridos)) {
              datosFamiliaresSugeridos[k] = v;
            }
          }
        }
      }
    }

    return {
      usuario,
      plantilla,
      ultimaEntrega,
      edad,
      esMenor,
      esEducador,
      datosFamiliaresSugeridos,
    };
  }

  // ---------------- Guardado / Snapshot de Entrega ----------------
  async guardarEntrega(actor: AuthUser, alcance: AlcanceAcceso, dto: GuardarEntregaDto) {
    const esAdultoDeHijo =
      actor.sub !== dto.usuarioId
        ? await esAdultoResponsableDeProtagonista(this.prisma, actor.sub, dto.usuarioId)
        : false;
    const usuario = await this.prisma.usuario.findFirst({
      where: esAdultoDeHijo
        ? { id: dto.usuarioId, activo: true }
        : { AND: [{ id: dto.usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      include: {
        asignaciones: {
          where: { activo: true },
          include: { rol: { include: { permisos: { include: { permiso: true } } } } },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado en su alcance');
    if (usuario.activo === false) {
      throw new BadRequestException('No se pueden gestionar legajos para un miembro inactivo o dado de baja');
    }

    if (actor.sub !== dto.usuarioId && !esAdultoDeHijo && alcance.tipo !== 'GLOBAL') {
      const asigsUsuario = usuario.asignaciones ?? [];
      if (asigsUsuario.some((a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL)) {
        throw new ForbiddenException('No puede gestionar legajos de un usuario con alcance global');
      }
      if (usuario.tipoMiembro === 'EDUCADOR' || asigsUsuario.some((a) => a.rol?.tipoMiembro === 'EDUCADOR')) {
        throw new ForbiddenException('Solo un usuario con alcance global puede editar legajos de educadores');
      }
      assertActorDominaObjetivo(
        actor,
        asigsUsuario,
        alcance,
        'No puede gestionar legajos de un usuario con permisos o alcance superiores a los suyos',
      );
    }

    const plantilla = await this.prisma.plantillaFormulario.findUnique({ where: { id: dto.plantillaId } });
    if (!plantilla || !plantilla.activa) throw new BadRequestException('Plantilla no encontrada o inactiva');
    if (typeof plantilla.cicloAnio === 'number' && dto.cicloAnio !== plantilla.cicloAnio) {
      if (dto.cicloAnio < plantilla.cicloAnio) {
        throw new BadRequestException('El ciclo no coincide con la plantilla seleccionada');
      }
      const plantillasCicloObjetivo = this.prisma.plantillaFormulario.count
        ? await this.prisma.plantillaFormulario.count({
            where: { activa: true, cicloAnio: dto.cicloAnio },
          })
        : 0;
      if (plantillasCicloObjetivo > 0) {
        throw new BadRequestException('El ciclo no coincide con la plantilla seleccionada');
      }
    }

    const edad = calcularEdad(usuario.fechaNacimiento);

    const errorDestinatario = validarDestinatarioPlantilla(plantilla, {
      edad,
      esEducador: usuario.tipoMiembro === 'EDUCADOR',
    });
    if (errorDestinatario) {
      throw new BadRequestException(errorDestinatario);
    }

    // Sanitizar respuestas eliminando propiedades de prototipo recursivamente
    const respuestasSanitizadas = sanitizarJsonPlano(dto.respuestas);
    let quedoDesactualizada = false;

    const entregaGuardada = await this.prisma.$transaction(async (tx) => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${usuario.id} FOR UPDATE`;
      }
      const entregaActual = await tx.entregaFormulario.findFirst({
        where: { usuarioId: dto.usuarioId, plantillaId: dto.plantillaId, cicloAnio: dto.cicloAnio },
        orderBy: { id: 'desc' },
      });

      if (
        entregaActual?.estado === EstadoEntrega.VALIDADO_FISICAMENTE &&
        dto.cicloAnio < anioActual() &&
        alcance.tipo !== 'GLOBAL'
      ) {
        throw new ForbiddenException('No se puede modificar un legajo validado de un ciclo anterior');
      }

      let estado: EstadoEntrega = EstadoEntrega.BORRADOR;
      let versionImpresion = entregaActual ? entregaActual.versionImpresion : 1;
      let fechaGeneracionPdf = entregaActual?.fechaGeneracionPdf ?? null;
      let fechaValidacionFisica = entregaActual?.fechaValidacionFisica ?? null;
      let validadoPorUsuarioId = entregaActual?.validadoPorUsuarioId ?? null;

      if (dto.finalizarParaFirma) {
        // Al finalizar para firma, se pasa a PENDIENTE_FIRMA_FISICA
        estado = EstadoEntrega.PENDIENTE_FIRMA_FISICA;
        fechaGeneracionPdf = new Date();
        fechaValidacionFisica = null;
        validadoPorUsuarioId = null;
        if (entregaActual && entregaActual.estado !== EstadoEntrega.BORRADOR) {
          versionImpresion = entregaActual.versionImpresion + 1;
        }
      } else {
        // Si no se pide finalizar para firma:
        if (entregaActual) {
          if (entregaActual.estado === EstadoEntrega.VALIDADO_FISICAMENTE) {
            // Edición post-validación: la copia física previa queda desactualizada
            estado = EstadoEntrega.DESACTUALIZADO_REQUIERE_REIMPRESION;
            quedoDesactualizada = true;
            versionImpresion = entregaActual.versionImpresion + 1;
          } else if (entregaActual.estado === EstadoEntrega.PENDIENTE_FIRMA_FISICA) {
            // Edición en borrador luego de haber emitido QR para firma: invalidar la impresión anterior
            estado = EstadoEntrega.BORRADOR;
            versionImpresion = entregaActual.versionImpresion + 1;
            fechaGeneracionPdf = null;
          } else {
            estado = entregaActual.estado;
          }
        } else {
          estado = EstadoEntrega.BORRADOR;
        }
      }

      const hashVerificacion = calcularHashVerificacion(
        dto.usuarioId,
        dto.plantillaId,
        dto.cicloAnio,
        versionImpresion,
        respuestasSanitizadas,
      );

      const dataToSave = {
        usuarioId: dto.usuarioId,
        plantillaId: dto.plantillaId,
        cicloAnio: dto.cicloAnio,
        versionImpresion,
        respuestasSnapshotJson: respuestasSanitizadas as Prisma.InputJsonObject,
        hashVerificacion,
        estado,
        fechaGeneracionPdf,
        fechaValidacionFisica,
        validadoPorUsuarioId,
      };

      const entrega = entregaActual
        ? await tx.entregaFormulario.update({
            where: { id: entregaActual.id },
            data: dataToSave,
            include: {
              plantilla: { select: { id: true, codigo: true, titulo: true } },
              usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
            },
          })
        : await tx.entregaFormulario.create({
            data: dataToSave,
            include: {
              plantilla: { select: { id: true, codigo: true, titulo: true } },
              usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
            },
          });

      // Si se pidió actualizar datos fijos, sincronizar campos permitidos y los declarados en el esquema
      if (dto.actualizarDatosFijos) {
        const clavesPermitidas = extraerClavesPersistiblesEsquema(
          plantilla.esquemaCamposJson,
          CAMPOS_DATOS_FIJOS_PERMITIDOS,
        );
        // Releer bajo lock: con la copia leída antes de la transacción, dos guardados simultáneos
        // (o una edición del perfil en el medio) se pisaban los datos fijos.
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${usuario.id} FOR UPDATE`;
        const fresco = await tx.usuario.findUnique({ where: { id: usuario.id }, select: { datosFijosJson: true } });
        const datosActuales = (fresco?.datosFijosJson ?? {}) as Record<string, unknown>;
        const filtrados: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(respuestasSanitizadas)) {
          if (clavesPermitidas.has(k)) {
            const esArrayPlano =
              Array.isArray(v) && v.every((x) => typeof x === 'string' || typeof x === 'number');
            if (
              typeof v === 'string' ||
              typeof v === 'number' ||
              typeof v === 'boolean' ||
              v === null ||
              esArrayPlano
            ) {
              filtrados[k] = v;
            }
          }
        }
        const nuevosDatos = { ...datosActuales, ...filtrados };
        const sincronizarAlias = (claveA: string, claveB: string) => {
          const valA = typeof filtrados[claveA] === 'string' ? filtrados[claveA].trim() : '';
          const valB = typeof filtrados[claveB] === 'string' ? filtrados[claveB].trim() : '';
          if (valA && !valB) nuevosDatos[claveB] = valA;
          else if (valB && !valA) nuevosDatos[claveA] = valB;
        };
        sincronizarAlias('protagonista_domicilio', 'domicilio');
        sincronizarAlias('tel_emergencia_1', 'telefono_urgencias');
        if (Buffer.byteLength(JSON.stringify(nuevosDatos), 'utf8') > 256 * 1024) {
          throw new BadRequestException('Los datos del perfil superan el tamaño máximo permitido');
        }
        await tx.usuario.update({
          where: { id: usuario.id },
          data: { datosFijosJson: nuevosDatos as Prisma.InputJsonObject },
        });
      }

      return entrega;
    });

    // Si lo editó otra persona, el miembro no sabe que su copia firmada dejó de valer.
    if (quedoDesactualizada && actor.sub !== dto.usuarioId) {
      await this.avisarAlMiembro(
        dto.usuarioId,
        `Hay que volver a firmar: ${plantilla.titulo}`,
        `Se actualizaron datos de «${plantilla.titulo}» (ciclo ${dto.cicloAnio}) después de que se validara la copia firmada, ` +
          'así que esa copia ya no vale.\nDescargá la versión nueva desde Mi espacio > Mi legajo, firmala y entregásela a tu educador.',
      );
    }
    return entregaGuardada;
  }

  // ---------------- Listado de Entregas ----------------
  async listarEntregas(alcance: AlcanceAcceso, q: ListarEntregasQueryDto, actorId?: number) {
    const cicloHistorico = q.cicloAnio !== undefined && q.cicloAnio < anioActual() ? q.cicloAnio : undefined;
    const esAdultoDeHijo =
      q.usuarioId && actorId && actorId !== q.usuarioId
        ? await esAdultoResponsableDeProtagonista(this.prisma, actorId, q.usuarioId)
        : false;
    const where: Prisma.EntregaFormularioWhereInput = {
      AND: [
        esAdultoDeHijo
          ? { usuarioId: q.usuarioId }
          : { usuario: filtroUsuariosPorAlcance(alcance, cicloHistorico) },
        q.usuarioId ? { usuarioId: q.usuarioId } : {},
        q.plantillaId ? { plantillaId: q.plantillaId } : {},
        q.cicloAnio ? { cicloAnio: q.cicloAnio } : {},
        q.estado ? { estado: q.estado } : {},
        q.unidadId
          ? {
              usuario: {
                asignaciones: {
                  some:
                    cicloHistorico !== undefined
                      ? { ...filtroAsignacionVigenteEnCiclo(cicloHistorico), unidadId: q.unidadId }
                      : { activo: true, unidadId: q.unidadId },
                },
              },
            }
          : {},
      ],
    };

    return this.prisma.entregaFormulario.findMany({
      where,
      orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
      take: q.cicloAnio !== undefined ? 2500 : 500,
      include: {
        plantilla: { select: { id: true, codigo: true, titulo: true } },
        usuario: { select: { id: true, dni: true, nombre: true, apellido: true } },
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });
  }

  // ---------------- Verificación y Validación de QR ----------------
  /**
   * Consulta pública o semi-pública para cuando el educador escanea el QR.
   * Devuelve los datos del legajo asociado al hash para confirmar visualmente.
   */
  private async resolverEntregaPorCodigo(
    codigoRaw: string,
    opciones: { permitirPrefijo?: boolean; permitirDni?: boolean; alcance?: AlcanceAcceso } = {},
  ) {
    const limpio = codigoRaw
      .trim()
      .replace(/^verif:\s*/i, '')
      .replace(/^c[oó]digo:\s*/i, '')
      .replace(/\.\.\.$/, '')
      .trim();

    if (!limpio) return null;

    const selectDetalle = SELECT_DETALLE_ENTREGA_QR;
    const filtroAlcance = opciones.alcance ? filtroPorDuenioSegunAlcance(opciones.alcance) : {};

    const exacta = await this.prisma.entregaFormulario.findFirst({
      where: { AND: [{ hashVerificacion: { equals: limpio, mode: 'insensitive' } }, filtroAlcance] },
      select: selectDetalle,
    });
    if (exacta) return exacta;

    if (opciones.permitirPrefijo !== false && limpio.length >= 6 && /^[0-9a-f]+$/i.test(limpio)) {
      if (this.prisma.entregaFormulario.findMany) {
        const coincidencias = await this.prisma.entregaFormulario.findMany({
          where: { AND: [{ hashVerificacion: { startsWith: limpio, mode: 'insensitive' } }, filtroAlcance] },
          orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
          take: 2,
          select: selectDetalle,
        });
        if (coincidencias.length > 1) {
          throw new ConflictException('Código parcial ambiguo; ingresá el código completo o más caracteres');
        }
        if (coincidencias.length === 1) return coincidencias[0];
      } else {
        const porPrefijo = await this.prisma.entregaFormulario.findFirst({
          where: { AND: [{ hashVerificacion: { startsWith: limpio, mode: 'insensitive' } }, filtroAlcance] },
          orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
          select: selectDetalle,
        });
        if (porPrefijo) return porPrefijo;
      }
    }

    const soloDigitos = limpio.replace(/\D/g, '');
    if (
      opciones.permitirDni !== false &&
      soloDigitos.length >= 6 &&
      soloDigitos.length <= 11 &&
      /^\d+$/.test(limpio.replace(/[.-]/g, ''))
    ) {
      const porDni = await this.prisma.entregaFormulario.findFirst({
        where: { AND: [{ usuario: { dni: soloDigitos } }, filtroAlcance] },
        orderBy: [{ cicloAnio: 'desc' }, { id: 'desc' }],
        select: selectDetalle,
      });
      if (porDni) return porDni;
    }

    return null;
  }

  async verificarQr(alcance: AlcanceAcceso, hashVerificacion: string) {
    const entrega = await this.resolverEntregaPorCodigo(hashVerificacion, { alcance });
    if (!entrega) throw new NotFoundException('Comprobante QR no válido o inexistente');

    if (alcance.tipo === 'UNIDAD') {
      const unidadesUsuario = entrega.usuario.asignaciones.map((a) => a.unidadId);
      const enAlcance = unidadesUsuario.some((uId) => alcance.unidadIds.includes(uId));
      if (!enAlcance && entrega.usuario.id !== alcance.usuarioIdPropio) {
        throw new ForbiddenException('La ficha consultada pertenece a un miembro fuera de su unidad');
      }
    } else if (alcance.tipo === 'PROPIO') {
      if (entrega.usuario.id !== alcance.usuarioId) {
        throw new ForbiddenException('No tiene permisos para ver fichas de otros miembros');
      }
    }

    return entrega;
  }

  /**
   * El educador valida físicamente que la firma en papel coincide con el QR escaneado.
   */
  async validarFisico(actor: AuthUser, alcance: AlcanceAcceso, hashVerificacion: string) {
    // La validación física exige coincidencia exacta del código de verificación (no por DNI ni prefijo ambiguo).
    const entrega = await this.resolverEntregaPorCodigo(hashVerificacion, {
      permitirPrefijo: false,
      permitirDni: false,
      alcance,
    });
    if (!entrega) throw new NotFoundException('Ficha no encontrada para ese código QR');

    // Comprobar alcance sobre el usuario dueño de la ficha
    if (alcance.tipo === 'UNIDAD') {
      const unidadesUsuario = entrega.usuario.asignaciones.map((a) => a.unidadId);
      const perteneceAUnidad = unidadesUsuario.some((uId) => alcance.unidadIds.includes(uId));
      if (!perteneceAUnidad) {
        throw new ForbiddenException('La ficha pertenece a un miembro fuera de su unidad');
      }
      if (this.prisma.usuario?.findUnique) {
        const objetivoDom = await this.prisma.usuario.findUnique({
          where: { id: entrega.usuario.id },
          select: {
            asignaciones: {
              where: { activo: true },
              select: {
                unidadId: true,
                rol: {
                  select: {
                    alcancePorDefecto: true,
                    tipoMiembro: true,
                    permisos: { select: { alcance: true, permiso: { select: { clave: true } } } },
                  },
                },
              },
            },
          },
        });
        if (objetivoDom?.asignaciones?.length) {
          assertActorDominaObjetivo(
            actor,
            objetivoDom.asignaciones,
            alcance,
            'Solo un usuario con alcance global puede validar físicamente la ficha de un educador o usuario con permisos superiores',
          );
        }
      }
    } else if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para validar físicamente fichas');
    }

    if (entrega.usuario.id === actor.sub) {
      throw new ForbiddenException('No puede validar físicamente su propia ficha');
    }

    if (!entrega.usuario.activo) {
      throw new BadRequestException('No se puede validar físicamente la ficha de un miembro inactivo o dado de baja');
    }

    if (!entrega.usuario.asignaciones || entrega.usuario.asignaciones.length === 0) {
      throw new BadRequestException('El miembro no posee ninguna unidad o asignación activa en el grupo');
    }

    if (entrega.estado === EstadoEntrega.VALIDADO_FISICAMENTE) {
      throw new ConflictException('Esta ficha ya fue validada físicamente con anterioridad');
    }

    if (entrega.estado === EstadoEntrega.DESACTUALIZADO_REQUIERE_REIMPRESION) {
      throw new BadRequestException(
        'Esta impresión física está desactualizada. El miembro editó sus datos con posterioridad y debe presentar una nueva copia impresa.',
      );
    }

    if (entrega.estado === EstadoEntrega.BORRADOR) {
      throw new BadRequestException('Esta ficha aún está en estado BORRADOR y no fue finalizada para firma');
    }

    const dataValidacion = {
      estado: EstadoEntrega.VALIDADO_FISICAMENTE,
      fechaValidacionFisica: new Date(),
      validadoPorUsuarioId: actor.sub,
    };
    const includeValidacion = {
      plantilla: { select: { id: true, titulo: true } },
      usuario: { select: { id: true, nombre: true, apellido: true, dni: true } },
      validadoPor: { select: { id: true, nombre: true, apellido: true } },
    };

    // Transición atómica condicional: evita validar una ficha editada o validada concurrentemente.
    if (this.prisma.entregaFormulario.updateMany && this.prisma.entregaFormulario.findUniqueOrThrow) {
      const updated = await this.prisma.entregaFormulario.updateMany({
        // También la versión: si el miembro re-editó y re-finalizó entre la lectura y este update,
        // el código escaneado ya no corresponde a la ficha y no se valida una versión sin firma.
        where: {
          id: entrega.id,
          estado: EstadoEntrega.PENDIENTE_FIRMA_FISICA,
          hashVerificacion: entrega.hashVerificacion,
        },
        data: dataValidacion,
      });
      if (updated.count !== 1) {
        throw new ConflictException('La ficha cambió de estado o ya fue validada por otro proceso');
      }
      const validada = await this.prisma.entregaFormulario.findUniqueOrThrow({
        where: { id: entrega.id },
        include: includeValidacion,
      });
      await this.avisarLegajoValidado(validada);
      return validada;
    }

    const validada = await this.prisma.entregaFormulario.update({
      where: { id: entrega.id },
      data: dataValidacion,
      include: includeValidacion,
    });
    await this.avisarLegajoValidado(validada);
    return validada;
  }

  private async avisarLegajoValidado(entrega: { usuarioId: number; cicloAnio: number; plantilla: { titulo: string } }) {
    if (!this.avisos) return;
    await this.avisarAlMiembro(
      entrega.usuarioId,
      `Legajo validado: ${entrega.plantilla.titulo}`,
      `Recibimos y validamos la copia firmada de «${entrega.plantilla.titulo}» (ciclo ${entrega.cicloAnio}). No tenés que hacer nada más.`,
    );
  }

  // ---------------- Relevamiento de Colaboradores Adultos y Materiales ----------------
  async listarColaboradoresAdultos(alcance: AlcanceAcceso, cicloAnio = anioActual()) {
    if (!Number.isInteger(cicloAnio) || cicloAnio < 2000 || cicloAnio > 2100) {
      throw new BadRequestException('Ciclo anual inválido');
    }
    const cicloHistorico = cicloAnio < anioActual() ? cicloAnio : undefined;
    const entregas = await this.prisma.entregaFormulario.findMany({
      where: {
        cicloAnio,
        usuario: filtroUsuariosPorAlcance(alcance, cicloHistorico),
      },
      include: {
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            dni: true,
            telefonoContacto: true,
            emailContacto: true,
            asignaciones: {
              where: cicloHistorico !== undefined ? filtroAsignacionVigenteEnCiclo(cicloHistorico) : { activo: true },
              select: { unidad: { select: { id: true, nombre: true } } },
            },
          },
        },
      },
      orderBy: { id: 'desc' },
    });

    const colaboradores = [];
    for (const ent of entregas) {
      const resp = (ent.respuestasSnapshotJson as Record<string, any>) || {};
      if (resp.completar_ficha_adultos) {
        colaboradores.push({
          entregaId: ent.id,
          estado: ent.estado,
          protagonista: {
            id: ent.usuario.id,
            nombre: ent.usuario.nombre,
            apellido: ent.usuario.apellido,
            dni: ent.usuario.dni,
            unidad: ent.usuario.asignaciones[0]?.unidad?.nombre ?? 'Sin Asignación',
          },
          adulto: {
            nombre: resp.adulto_nombre || `${resp.madre_nombres || resp.padre_nombres || 'Adulto Colaborador'}`,
            profesion: resp.adulto_profesion || resp.madre_profesion || resp.padre_profesion || '-',
            telefono: resp.adulto_telefono || resp.madre_telefono || resp.padre_telefono || ent.usuario.telefonoContacto,
            preferenciaTrabajo: resp.adulto_preferencia_trabajo || 'Indistinto',
            observaciones: resp.adulto_observaciones || '-',
          },
          areas: {
            servicioComunitario: !!resp.colab_servicio_comunitario,
            fotocopias: !!resp.colab_fotocopias,
            manoObra: !!resp.colab_mano_obra,
            administrativo: !!resp.colab_administrativo,
            transporte: !!resp.colab_transporte,
            camion: !!resp.colab_camion,
            camioneta: !!resp.colab_camioneta,
            colectivo: !!resp.colab_colectivo,
            recaudacionFondos: !!resp.colab_recaudacion_fondos,
            campamento: !!resp.colab_campamento,
            cocinaCampamento: !!resp.colab_cocina_campamento,
            ensenando: !!resp.colab_ensenando,
            mostrandoTrabajo: !!resp.colab_mostrando_trabajo,
            alimentos: !!resp.colab_alimentos_no_perecederos,
            tareasEspeciales: !!resp.colab_tareas_especiales,
            otros: !!resp.colab_otros,
            otrosDetalle: resp.colab_otros_detalle || '',
          },
          materiales: {
            construccionPrestamo: resp.mat_construccion_prestamo || '',
            construccionDonacion: resp.mat_construccion_donacion || '',
            campamentoPrestamo: resp.mat_campamento_prestamo || '',
            campamentoDonacion: resp.mat_campamento_donacion || '',
          },
        });
      }
    }
    return colaboradores;
  }
}
