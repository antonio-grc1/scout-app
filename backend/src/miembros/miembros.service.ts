import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AlcanceRol, EstadoCargo, EstadoEntrega, Prisma, TipoUnidad } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { invalidarCacheUsuarioAuth } from '../common/guards/jwt-auth.guard.js';
import {
  alcanceEfectivo,
  assertActorDominaObjetivo,
  assertPuedeOtorgar,
  assertUnidadEnAlcance,
  esAsignacionVigenteEnCiclo,
  esRolEducadorEfectivo,
  filtroAsignacionVigenteEnCiclo,
  filtroUsuariosPorAlcance,
  resolverAlcance,
  rolTienePermisoConAlcanceGlobal,
  tipoMiembroEfectivo,
} from '../common/scope/alcance.util.js';
import { PERMISOS_CRITICOS_ADMIN } from '../common/scope/permisos-catalogo.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { anioActual, fechaIsoArgentinaHoy, hoyUtc, mesInicioCuotas } from '../common/utils/fechas.util.js';
import {
  CLAVES_FAMILIARES_ESTANDAR,
  clavesCopiablesEntreHermanos,
  filtrarClaves,
  sanitizarJsonPlano,
} from '../common/utils/plantillas.util.js';
import { cambiaDatosSalud, quitarDatosSalud } from '../common/utils/datos-salud.util.js';
import { generarClaveTemporal } from '../common/utils/password.util.js';
import {
  generateCredencialToken,
  verifyCredencialToken,
} from '../common/utils/qr-token.util.js';
import { asegurarAsignacionPrincipalEnTx } from '../common/utils/asignacion-principal.util.js';
import { StorageService } from '../common/storage/storage.service.js';
import { MailerService } from '../mailer/mailer.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TesoreriaService } from '../tesoreria/tesoreria.service.js';
import {
  aCentavos,
  contarProtagonistasActivosEnFamilia,
  deCentavos,
  esCuotaVencida,
  esProtagonistaEnFamilia,
  resolverVinculoFamiliarEfectivo,
} from '../tesoreria/tesoreria-shared.js';
import {
  CAMPOS_EDITABLES_PROPIOS,
  LIMITE_FOTO_PERFIL_BYTES,
  MAX_BYTES_DATOS_FIJOS,
  type SubirFotoPerfilDto,
  type ActualizarMiPerfilDto,
  type CrearAsignacionDto,
  type CrearMiembroDto,
  type CrearNotaMiembroDto,
  type EditarMiembroDto,
  type ListarMiembrosDto,
} from './miembros.dto.js';

const FILTRO_NO_GLOBAL_HERMANO: Prisma.UsuarioWhereInput = {
  NOT: {
    asignaciones: {
      some: {
        activo: true,
        OR: [
          { rol: { alcancePorDefecto: AlcanceRol.GLOBAL } },
          { rol: { permisos: { some: { alcance: AlcanceRol.GLOBAL } } } },
        ],
      },
    },
  },
};

const BCRYPT_ROUNDS = 10;

function normalizarSinTildes(valor: unknown): string {
  const texto =
    typeof valor === 'string'
      ? valor
      : typeof valor === 'number' || typeof valor === 'bigint'
        ? String(valor)
        : '';
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Proyección segura: NUNCA incluye passwordHash. */

type MiembroConDatosFijos = {
  id: number;
  datosFijosJson: Prisma.JsonValue;
  asignaciones?: Array<{ activo?: boolean; unidadId?: number | null }>;
};

export const MIEMBRO_SELECT = {
  id: true,
  dni: true,
  nombre: true,
  apellido: true,
  fechaNacimiento: true,
  fechaIngreso: true,
  emailContacto: true,
  telefonoContacto: true,
  tipoMiembro: true,
  grupoFamiliarId: true,
  vinculoFamiliar: true,
  datosFijosJson: true,
  requiereCambioClave: true,
  activo: true,
  saldoAFavor: true,
  fotoArchivoId: true,
  createdAt: true,
  updatedAt: true,
  cargos: {
    where: { estado: { not: EstadoCargo.ANULADO } },
    select: {
      id: true,
      montoFinal: true,
      montoPagado: true,
      estado: true,
      // Para separar la deuda vencida de las cuotas que todavía no vencieron.
      concepto: { select: { fechaVencimiento: true } },
    },
  },
  grupoFamiliar: {
    select: {
      id: true,
      nombreFamilia: true,
      porcentajeDescuentoHermanos: true,
      miembros: {
        where: { activo: true },
        select: {
          id: true,
          nombre: true,
          apellido: true,
          dni: true,
          activo: true,
          tipoMiembro: true,
          vinculoFamiliar: true,
          asignaciones: {
            where: { activo: true },
            select: {
              unidad: { select: { id: true, nombre: true, tipo: true } },
              rol: { select: { id: true, nombre: true } },
            },
          },
        },
      },
    },
  },
  asignaciones: {
    orderBy: [{ activo: 'desc' }, { fechaInicio: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      unidadId: true,
      rolId: true,
      cicloAnio: true,
      fechaInicio: true,
      fechaFin: true,
      activo: true,
      esPrincipal: true,
      unidad: {
        select: {
          id: true,
          nombre: true,
          tipo: true,
          activa: true,
          ramaId: true,
          rama: {
            select: {
              id: true,
              nombre: true,
              ordenProgresion: true,
              edadMinima: true,
              edadMaxima: true,
              activa: true,
            },
          },
        },
      },
      rol: {
        select: {
          id: true,
          nombre: true,
          alcancePorDefecto: true,
          tipoMiembro: true,
          requiereRama: true,
          tipoUnidad: true,
          activo: true,
        },
      },
    },
  },
} satisfies Prisma.UsuarioSelect;

/** Lo que necesita `assertActorDominaObjetivo` de cada asignación activa del miembro objetivo. */
const SELECT_ASIGNACION_DOMINIO = {
  unidadId: true,
  rol: {
    select: {
      alcancePorDefecto: true,
      tipoMiembro: true,
      permisos: { select: { alcance: true, permiso: { select: { clave: true } } } },
    },
  },
} satisfies Prisma.AsignacionMiembroSelect;

const NOTA_MIEMBRO_SELECT = {
  id: true,
  usuarioId: true,
  autorId: true,
  contenido: true,
  createdAt: true,
  updatedAt: true,
  autor: {
    select: {
      id: true,
      nombre: true,
      apellido: true,
    },
  },
} satisfies Prisma.NotaMiembroSelect;

@Injectable()
export class MiembrosService {
  private readonly logger = new Logger(MiembrosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly tesoreria?: TesoreriaService,
    @Optional() private readonly mailer?: MailerService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  // ---------------- Padrón ----------------
  private tieneQueryRaw(): boolean {
    return typeof (this.prisma as { $queryRaw?: unknown }).$queryRaw === 'function';
  }

  private async buscarIdsPorTextoSql(
    alcance: AlcanceAcceso,
    qTexto: string,
    opciones: {
      incluirInactivos?: boolean;
      unidadId?: number;
      rolId?: number;
      ids?: number[];
      soloNoGlobal?: boolean;
      take: number;
      skip?: number;
      conTotal: boolean;
    },
  ): Promise<{ total: number; ids: number[] }> {
    if (opciones.ids && opciones.ids.length === 0) {
      return { total: 0, ids: [] };
    }

    const qNorm = normalizarSinTildes(qTexto);
    if (!qNorm) {
      return { total: 0, ids: [] };
    }

    const condiciones: Prisma.Sql[] = [];

    if (alcance.tipo === 'PROPIO') {
      condiciones.push(Prisma.sql`u."id" = ${alcance.usuarioId}`);
    } else if (alcance.tipo === 'UNIDAD') {
      const tieneUnidades = alcance.unidadIds.length > 0;
      const tienePropio = alcance.usuarioIdPropio !== undefined;
      if (tieneUnidades && tienePropio) {
        condiciones.push(
          Prisma.sql`(EXISTS (SELECT 1 FROM "asignaciones_miembro" a WHERE a."usuario_id" = u."id" AND a."activo" = true AND a."unidad_id" IN (${Prisma.join(alcance.unidadIds)})) OR u."id" = ${alcance.usuarioIdPropio})`,
        );
      } else if (tieneUnidades) {
        condiciones.push(
          Prisma.sql`EXISTS (SELECT 1 FROM "asignaciones_miembro" a WHERE a."usuario_id" = u."id" AND a."activo" = true AND a."unidad_id" IN (${Prisma.join(alcance.unidadIds)}))`,
        );
      } else if (tienePropio) {
        condiciones.push(Prisma.sql`u."id" = ${alcance.usuarioIdPropio}`);
      } else {
        condiciones.push(Prisma.sql`FALSE`);
      }
    }

    if (!opciones.incluirInactivos) {
      condiciones.push(Prisma.sql`u."activo" = true`);
    }
    if (opciones.unidadId) {
      condiciones.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "asignaciones_miembro" a WHERE a."usuario_id" = u."id" AND a."activo" = true AND a."unidad_id" = ${opciones.unidadId})`,
      );
    }
    if (opciones.rolId) {
      condiciones.push(
        Prisma.sql`EXISTS (SELECT 1 FROM "asignaciones_miembro" a WHERE a."usuario_id" = u."id" AND a."activo" = true AND a."rol_id" = ${opciones.rolId})`,
      );
    }
    if (opciones.ids?.length) {
      condiciones.push(Prisma.sql`u."id" IN (${Prisma.join(opciones.ids)})`);
    }
    if (opciones.soloNoGlobal) {
      condiciones.push(
        Prisma.sql`NOT EXISTS (
          SELECT 1 FROM "asignaciones_miembro" ag
          JOIN "roles" rg ON rg."id" = ag."rol_id"
          WHERE ag."usuario_id" = u."id" AND ag."activo" = true
            AND (
              rg."alcance_por_defecto" = 'GLOBAL'
              OR EXISTS (
                SELECT 1 FROM "rol_permisos" rpg
                WHERE rpg."rol_id" = rg."id" AND rpg."alcance" = 'GLOBAL'
              )
            )
        )`,
      );
    }

    const escaped = qNorm.replace(/[!%_]/g, (ch) => `!${ch}`);
    const patron = `%${escaped}%`;
    condiciones.push(
      Prisma.sql`(
        unaccent(u."nombre") ILIKE unaccent(${patron}) ESCAPE '!'
        OR unaccent(u."apellido") ILIKE unaccent(${patron}) ESCAPE '!'
        OR unaccent(u."nombre" || ' ' || u."apellido") ILIKE unaccent(${patron}) ESCAPE '!'
        OR unaccent(u."apellido" || ' ' || u."nombre") ILIKE unaccent(${patron}) ESCAPE '!'
        OR unaccent(u."dni") ILIKE unaccent(${patron}) ESCAPE '!'
        OR unaccent(COALESCE(gf."nombre_familia", '')) ILIKE unaccent(${patron}) ESCAPE '!'
      )`,
    );

    const whereSql = Prisma.join(condiciones, ' AND ');
    const runIdsQuery = () =>
      this.prisma.$queryRaw<Array<{ id: number }>>`
        SELECT u."id"
        FROM "usuarios" u
        LEFT JOIN "grupos_familiares" gf ON gf."id" = u."grupo_familiar_id"
        WHERE ${whereSql}
        ORDER BY u."apellido" ASC, u."nombre" ASC
        LIMIT ${opciones.take}
        OFFSET ${opciones.skip ?? 0}
      `;

    if (!opciones.conTotal) {
      const rows = await runIdsQuery();
      return { total: rows.length, ids: rows.map((r) => Number(r.id)) };
    }

    const [countRows, idRows] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM "usuarios" u
        LEFT JOIN "grupos_familiares" gf ON gf."id" = u."grupo_familiar_id"
        WHERE ${whereSql}
      `,
      runIdsQuery(),
    ]);

    return {
      total: Number(countRows[0]?.total ?? 0),
      ids: idRows.map((r) => Number(r.id)),
    };
  }

  private proyectarMiembroEnCiclo<
    T extends {
      activo: boolean;
      asignaciones: Array<{ cicloAnio: number; fechaInicio: Date; fechaFin?: Date | null; activo: boolean; id: number }>;
    },
  >(miembro: T, cicloHistorico: number): T {
    const finAnioMs = Date.UTC(cicloHistorico, 11, 31);
    const rankFin = (a: { fechaFin?: Date | null }) =>
      !a.fechaFin || a.fechaFin.getTime() > finAnioMs ? Number.MAX_SAFE_INTEGER : a.fechaFin.getTime();
    const asignacionesDelCiclo = miembro.asignaciones
      .filter((a) => esAsignacionVigenteEnCiclo(a, cicloHistorico))
      .sort(
        (a, b) =>
          rankFin(b) - rankFin(a) ||
          b.fechaInicio.getTime() - a.fechaInicio.getTime() ||
          b.id - a.id,
      )
      .map((a) => ({ ...a, activo: true }));
    return {
      ...miembro,
      activo: true,
      asignaciones: asignacionesDelCiclo,
    };
  }

  async listar(alcance: AlcanceAcceso, q: ListarMiembrosDto, actor?: AuthUser) {
    const cicloHistorico = q.cicloAnio !== undefined && q.cicloAnio < anioActual() ? q.cicloAnio : undefined;
    const filtroAsigHistorico =
      cicloHistorico !== undefined ? filtroAsignacionVigenteEnCiclo(cicloHistorico) : undefined;
    const inicioAnioHistorico = cicloHistorico !== undefined ? new Date(Date.UTC(cicloHistorico, 0, 1)) : undefined;

    const whereBase: Prisma.UsuarioWhereInput =
      cicloHistorico !== undefined && filtroAsigHistorico && inicioAnioHistorico
        ? {
            AND: [
              filtroUsuariosPorAlcance(alcance, cicloHistorico),
              { asignaciones: { some: filtroAsigHistorico } },
              q.incluirInactivos
                ? {}
                : {
                    OR: [
                      { activo: true },
                      { updatedAt: { gte: inicioAnioHistorico } },
                      { asignaciones: { some: { fechaFin: { gte: inicioAnioHistorico } } } },
                      { entregas: { some: { cicloAnio: cicloHistorico } } },
                    ],
                  },
              q.unidadId ? { asignaciones: { some: { ...filtroAsigHistorico, unidadId: q.unidadId } } } : {},
              q.rolId ? { asignaciones: { some: { ...filtroAsigHistorico, rolId: q.rolId } } } : {},
              q.ids?.length ? { id: { in: q.ids } } : {},
            ],
          }
        : {
            AND: [
              filtroUsuariosPorAlcance(alcance),
              q.incluirInactivos ? {} : { activo: true },
              q.unidadId ? { asignaciones: { some: { activo: true, unidadId: q.unidadId } } } : {},
              q.rolId ? { asignaciones: { some: { activo: true, rolId: q.rolId } } } : {},
              q.ids?.length ? { id: { in: q.ids } } : {},
            ],
          };

    const proyectarLista = <
      T extends {
        activo: boolean;
        asignaciones: Array<{
          cicloAnio: number;
          fechaInicio: Date;
          fechaFin?: Date | null;
          activo: boolean;
          id: number;
        }>;
      },
    >(
      lista: T[],
    ): T[] =>
      (cicloHistorico !== undefined ? lista.map((m) => this.proyectarMiembroEnCiclo(m, cicloHistorico)) : lista).map(
        (m) => this.ocultarSaludSinLegajos(actor, m as T & MiembroConDatosFijos, cicloHistorico !== undefined),
      );

    if (q.q) {
      let total: number;
      let paginaIds: number[];

      if (this.tieneQueryRaw() && cicloHistorico === undefined) {
        const resSql = await this.buscarIdsPorTextoSql(alcance, q.q, {
          incluirInactivos: q.incluirInactivos,
          unidadId: q.unidadId,
          rolId: q.rolId,
          ids: q.ids,
          take: q.porPagina,
          skip: (q.pagina - 1) * q.porPagina,
          conTotal: true,
        });
        total = resSql.total;
        paginaIds = resSql.ids;
      } else {
        const qNorm = normalizarSinTildes(q.q);
        const candidatos = await this.prisma.usuario.findMany({
          where: whereBase,
          select: {
            id: true,
            nombre: true,
            apellido: true,
            dni: true,
            grupoFamiliar: { select: { nombreFamilia: true } },
          },
          orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        });
        const filtradosIds = candidatos
          .filter(
            (m) =>
              normalizarSinTildes(m.nombre).includes(qNorm) ||
              normalizarSinTildes(m.apellido).includes(qNorm) ||
              normalizarSinTildes(`${m.nombre} ${m.apellido}`).includes(qNorm) ||
              normalizarSinTildes(`${m.apellido} ${m.nombre}`).includes(qNorm) ||
              normalizarSinTildes(m.dni).includes(qNorm) ||
              normalizarSinTildes(m.grupoFamiliar?.nombreFamilia).includes(qNorm),
          )
          .map((m) => m.id);
        total = filtradosIds.length;
        paginaIds = filtradosIds.slice((q.pagina - 1) * q.porPagina, q.pagina * q.porPagina);
      }

      if (paginaIds.length === 0) {
        return { total, pagina: q.pagina, porPagina: q.porPagina, items: [] };
      }
      const itemsDesordenados = await this.prisma.usuario.findMany({
        where: { id: { in: paginaIds } },
        select: MIEMBRO_SELECT,
      });
      const itemsPorId = new Map(itemsDesordenados.map((item) => [item.id, item]));
      const items = paginaIds
        .map((id) => itemsPorId.get(id))
        .filter((item): item is NonNullable<typeof item> => item !== undefined);
      return { total, pagina: q.pagina, porPagina: q.porPagina, items: proyectarLista(items) };
    }

    const [total, items] = await this.prisma.$transaction([
      this.prisma.usuario.count({ where: whereBase }),
      this.prisma.usuario.findMany({
        where: whereBase,
        select: MIEMBRO_SELECT,
        orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        skip: (q.pagina - 1) * q.porPagina,
        take: q.porPagina,
      }),
    ]);
    return { total, pagina: q.pagina, porPagina: q.porPagina, items: proyectarLista(items) };
  }

  async obtener(alcance: AlcanceAcceso, id: number, cicloAnio?: number, actor?: AuthUser) {
    const cicloHistorico = cicloAnio !== undefined && cicloAnio < anioActual() ? cicloAnio : undefined;
    const miembro = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance, cicloHistorico)] },
      select: MIEMBRO_SELECT,
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado en su alcance');
    return this.ocultarSaludSinLegajos(actor, miembro, cicloHistorico !== undefined);
  }

  /**
   * El padrón (`padron.ver`) no alcanza para ver la ficha médica que el legajo copia al perfil:
   * los datos de salud solo quedan para el propio miembro y para quien tiene `legajos.ver` sobre
   * alguna de sus asignaciones activas. En consultas de ciclos pasados, solo con `legajos.ver` global.
   */
  private ocultarSaludSinLegajos<T extends MiembroConDatosFijos>(
    actor: AuthUser | undefined,
    miembro: T,
    historico: boolean,
  ): T {
    if (actor && miembro.id === actor.sub) return miembro;
    const alcanceLegajos = actor ? resolverAlcance(actor, 'legajos.ver') : null;
    if (alcanceLegajos?.tipo === 'GLOBAL') return miembro;
    if (
      !historico &&
      alcanceLegajos?.tipo === 'UNIDAD' &&
      (miembro.asignaciones ?? []).some(
        (a) => a.activo !== false && a.unidadId != null && alcanceLegajos.unidadIds.includes(a.unidadId),
      )
    ) {
      return miembro;
    }
    return { ...miembro, datosFijosJson: quitarDatosSalud(miembro.datosFijosJson) };
  }

  async obtenerMiPerfil(userId: number) {
    const miembro = await this.prisma.usuario.findUnique({
      where: { id: userId },
      select: MIEMBRO_SELECT,
    });
    if (!miembro) throw new NotFoundException('Perfil no encontrado');
    return miembro;
  }

  async actualizarMiPerfil(userId: number, dto: ActualizarMiPerfilDto) {
    const ejecutar = async (tx: Prisma.TransactionClient) => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${userId} FOR UPDATE`;
      }
      const actual = await tx.usuario.findUnique({
        where: { id: userId },
        select: { id: true, datosFijosJson: true },
      });
      if (!actual) throw new NotFoundException('Perfil no encontrado');

      let datosFijosJson: Prisma.InputJsonObject | undefined;
      if (dto.datosFijosJson) {
        const base = sanitizarJsonPlano(actual.datosFijosJson);
        const entrante = sanitizarJsonPlano(dto.datosFijosJson);
        const merged = { ...base, ...entrante };
        for (const [k, v] of Object.entries(entrante)) if (v === null) delete merged[k];
        if (Buffer.byteLength(JSON.stringify(merged), 'utf8') > MAX_BYTES_DATOS_FIJOS) {
          throw new BadRequestException('Los datos del perfil superan el tamaño máximo permitido');
        }
        datosFijosJson = merged as Prisma.InputJsonObject;
      }

      return tx.usuario.update({
        where: { id: userId },
        data: {
          emailContacto: dto.emailContacto !== undefined ? dto.emailContacto : undefined,
          telefonoContacto: dto.telefonoContacto !== undefined ? dto.telefonoContacto : undefined,
          datosFijosJson,
        },
        select: MIEMBRO_SELECT,
      });
    };

    return this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutar(tx))
      : ejecutar(this.prisma as unknown as Prisma.TransactionClient);
  }

  // ---------------- Autocompletado por hermano ----------------
  /** Claves de `datosFijosJson` copiables entre hermanos, leídas de las plantillas activas + claves familiares estándar. */
  private async clavesCopiables(tx: Prisma.TransactionClient = this.prisma): Promise<Set<string>> {
    const plantillas = await tx.plantillaFormulario.findMany({
      where: { activa: true },
      select: { esquemaCamposJson: true },
    });
    const set = clavesCopiablesEntreHermanos(plantillas.map((p) => p.esquemaCamposJson));
    for (const k of CLAVES_FAMILIARES_ESTANDAR) set.add(k);
    return set;
  }

  /**
   * Devuelve SOLO datos familiares compartibles de un hermano (contacto, grupo familiar
   * y campos de secciones con `permiteCopiarHermano`). Se permite buscar fuera del alcance
   * porque los hermanos suelen estar en ramas distintas.
   */
  async buscarHermano(alcance: AlcanceAcceso, dniHermano: string) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para consultar datos de otros miembros');
    }
    const whereHermano: Prisma.UsuarioWhereInput =
      alcance.tipo === 'GLOBAL'
        ? { dni: dniHermano, activo: true }
        : { AND: [{ dni: dniHermano, activo: true }, FILTRO_NO_GLOBAL_HERMANO] };
    const hermano = await this.prisma.usuario.findFirst({
      where: whereHermano,
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        activo: true,
        emailContacto: true,
        telefonoContacto: true,
        datosFijosJson: true,
        grupoFamiliar: { select: { id: true, nombreFamilia: true } },
        asignaciones: {
          where: { activo: true },
          select: { unidad: { select: { id: true, nombre: true } } },
        },
      },
    });
    if (!hermano || !hermano.activo) {
      throw new NotFoundException('No se encontró un miembro activo con ese DNI');
    }
    const enAlcanceUnidad =
      alcance.tipo === 'GLOBAL' ||
      hermano.asignaciones.some((a) => alcance.unidadIds.includes(a.unidad.id));
    return {
      id: hermano.id,
      dni: hermano.dni,
      nombre: hermano.nombre,
      apellido: hermano.apellido,
      emailContacto: enAlcanceUnidad ? hermano.emailContacto : null,
      telefonoContacto: enAlcanceUnidad ? hermano.telefonoContacto : null,
      grupoFamiliar: hermano.grupoFamiliar,
      asignaciones: hermano.asignaciones,
      datosCompartidos: enAlcanceUnidad
        ? filtrarClaves(hermano.datosFijosJson, await this.clavesCopiables())
        : {},
    };
  }

  /**
   * Búsqueda de posibles hermanos por DNI, Apellido o Nombre en todo el grupo
   * (sin restricción de rama para permitir vincular hermanos de distintas secciones).
   * Para candidatos fuera del alcance de unidad del actor, redacta contacto y datos compartibles.
   */
  async buscarHermanosPorCriterio(
    alcance: AlcanceAcceso,
    criterioRaw: string,
    actor?: AuthUser,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para buscar hermanos');
    }
    const qNorm = normalizarSinTildes(criterioRaw);
    if (!qNorm) return [];

    // Búsqueda cross-rama solo permitida con padron.editar (cobranzas/caja quedan en su unidad).
    const puedeCrossRama =
      alcance.tipo === 'GLOBAL' ||
      !actor ||
      resolverAlcance(actor, 'padron.editar') !== null;

    let candidatoIds: number[];
    if (this.tieneQueryRaw()) {
      const resSql = await this.buscarIdsPorTextoSql(
        puedeCrossRama ? { tipo: 'GLOBAL' } : alcance,
        criterioRaw,
        {
          soloNoGlobal: alcance.tipo !== 'GLOBAL' && puedeCrossRama,
          take: 15,
          conTotal: false,
        },
      );
      candidatoIds = resSql.ids;
    } else {
      const whereBusqueda: Prisma.UsuarioWhereInput =
        alcance.tipo === 'GLOBAL'
          ? { activo: true }
          : puedeCrossRama
            ? { AND: [{ activo: true }, FILTRO_NO_GLOBAL_HERMANO] }
            : { AND: [{ activo: true }, filtroUsuariosPorAlcance(alcance)] };
      const indicesActivos = await this.prisma.usuario.findMany({
        where: whereBusqueda,
        orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        select: {
          id: true,
          dni: true,
          nombre: true,
          apellido: true,
          grupoFamiliar: {
            select: { nombreFamilia: true },
          },
        },
      });

      candidatoIds = indicesActivos
        .filter(
          (h) =>
            normalizarSinTildes(h.dni).includes(qNorm) ||
            normalizarSinTildes(h.apellido).includes(qNorm) ||
            normalizarSinTildes(h.nombre).includes(qNorm) ||
            normalizarSinTildes(`${h.nombre} ${h.apellido}`).includes(qNorm) ||
            normalizarSinTildes(`${h.apellido} ${h.nombre}`).includes(qNorm) ||
            normalizarSinTildes(h.grupoFamiliar?.nombreFamilia).includes(qNorm),
        )
        .slice(0, 15)
        .map((h) => h.id);
    }

    if (candidatoIds.length === 0) return [];

    const [candidatos, claves] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { id: { in: candidatoIds } },
        orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        select: {
          id: true,
          dni: true,
          nombre: true,
          apellido: true,
          tipoMiembro: true,
          vinculoFamiliar: true,
          emailContacto: true,
          telefonoContacto: true,
          datosFijosJson: true,
          grupoFamiliar: {
            select: {
              id: true,
              nombreFamilia: true,
              porcentajeDescuentoHermanos: true,
              miembros: {
                where: { activo: true },
                select: {
                  id: true,
                  dni: true,
                  nombre: true,
                  apellido: true,
                  tipoMiembro: true,
                  vinculoFamiliar: true,
                  asignaciones: {
                    where: { activo: true },
                    select: { unidad: { select: { id: true, nombre: true, tipo: true } } },
                  },
                },
              },
            },
          },
          asignaciones: {
            where: { activo: true },
            select: {
              unidad: { select: { id: true, nombre: true, tipo: true } },
              rol: { select: { tipoMiembro: true, alcancePorDefecto: true } },
            },
          },
        },
      }),
      this.clavesCopiables(),
    ]);

    return candidatos
      .filter((h) => {
        if (alcance.tipo === 'GLOBAL') return true;
        const enAlcanceUnidad = h.asignaciones.some((a) => alcance.unidadIds.includes(a.unidad.id));
        if (enAlcanceUnidad) return true;
        if (!puedeCrossRama) return false;
        // Excluir educadores de otras unidades, salvo adultos de unidades SIN_RAMA_APOYO (ej. Cooperadora) sin alcance global.
        const soloUnidadesApoyo =
          h.asignaciones.length > 0 &&
          h.asignaciones.every((a) => a.unidad?.tipo === TipoUnidad.SIN_RAMA_APOYO);
        const esEducador =
          h.tipoMiembro === 'EDUCADOR' ||
          h.asignaciones.some((a) => a.rol?.tipoMiembro === 'EDUCADOR');
        return !esEducador || soloUnidadesApoyo;
      })
      .map((h) => {
        const enAlcanceUnidad =
          alcance.tipo === 'GLOBAL' ||
          h.asignaciones.some((a) => alcance.unidadIds.includes(a.unidad.id));
        return {
          id: h.id,
          dni: h.dni,
          nombre: h.nombre,
          apellido: h.apellido,
          tipoMiembro: h.tipoMiembro,
          vinculoFamiliar: h.vinculoFamiliar,
          emailContacto: enAlcanceUnidad ? h.emailContacto : null,
          telefonoContacto: enAlcanceUnidad ? h.telefonoContacto : null,
          grupoFamiliar: h.grupoFamiliar
            ? enAlcanceUnidad
              ? h.grupoFamiliar
              : {
                  id: h.grupoFamiliar.id,
                  nombreFamilia: h.grupoFamiliar.nombreFamilia,
                }
            : null,
          asignaciones: h.asignaciones.map((a) => ({ unidad: a.unidad })),
          datosCompartidos: enAlcanceUnidad ? filtrarClaves(h.datosFijosJson, claves) : {},
        };
      });
  }

  // ---------------- Alta ----------------
  async crear(actor: AuthUser, alcance: AlcanceAcceso, dto: CrearMiembroDto) {
    if (dto.soloEnviarPorCorreo) {
      if (!dto.emailContacto?.trim()) {
        throw new BadRequestException(
          'Para enviar las credenciales solo por correo debes ingresar un email de contacto.',
        );
      }
      if (!this.mailer || !(await this.mailer.estaDisponibleParaEnvio())) {
        throw new BadRequestException(
          'El envío de correos no está configurado o está deshabilitado. Configuralo en Organización → Correo institucional.',
        );
      }
    }

    const { unidadId: unidadIdResuelta, tipoMiembroRol } = await this.resolverYValidarUnidadYRol(
      alcance,
      dto.unidadId,
      dto.rolId,
      actor,
    );
    assertUnidadEnAlcance(alcance, unidadIdResuelta);
    if (cambiaDatosSalud(dto.datosFijosJson, {})) {
      const alcanceSalud = resolverAlcance(actor, 'legajos.editar');
      const cubreSalud =
        alcanceSalud?.tipo === 'GLOBAL' ||
        (alcanceSalud?.tipo === 'UNIDAD' && unidadIdResuelta != null && alcanceSalud.unidadIds.includes(unidadIdResuelta));
      if (!cubreSalud) {
        throw new ForbiddenException(
          'Los datos de salud (alergias, dieta, medicación y demás) se cargan con el permiso de legajos.',
        );
      }
    }
    // Ser EDUCADOR abre recursos, formularios y cuotas de educadores: solo alguien con alcance
    // global lo asigna a mano. Desde una unidad el tipo sale del rol elegido.
    if (alcance.tipo !== 'GLOBAL' && dto.tipoMiembro === 'EDUCADOR' && tipoMiembroRol !== 'EDUCADOR') {
      throw new ForbiddenException('Solo un usuario con alcance global puede marcar a alguien como educador');
    }
    const tipoMiembroFinal = dto.tipoMiembro ?? tipoMiembroRol;
    // Clave inicial aleatoria (nunca el DNI: cualquiera que lo conozca podría entrar antes que
    // la persona y fijar su propia contraseña). Se fuerza el cambio en el primer ingreso.
    const claveTemporal = generarClaveTemporal();
    const passwordHash = await bcrypt.hash(claveTemporal, BCRYPT_ROUNDS);

    const id = await this.prisma.$transaction(async (tx) => {
      let grupoFamiliarId: number | null = null;
      let vinculoFamiliarUsuario: 'PROTAGONISTA' | 'ADULTO_RESPONSABLE' | null =
        dto.vinculoFamiliar ?? null;
      let otrosMiembrosGrupoIds: number[] = [];
      let email = dto.emailContacto ?? null;
      let telefono = dto.telefonoContacto ?? null;
      let datosFijos: Record<string, unknown> = sanitizarJsonPlano(dto.datosFijosJson);

      if (dto.hermanoDni) {
        if (dto.hermanoDni === dto.dni) throw new BadRequestException('El hermano no puede ser el mismo DNI');
        const hermano = tx.usuario.findFirst
          ? await tx.usuario.findFirst({
              where: { dni: dto.hermanoDni, activo: true },
              include: {
                asignaciones: {
                  where: { activo: true },
                  include: {
                    unidad: { select: { id: true, tipo: true } },
                    rol: { include: { permisos: { include: { permiso: true } } } },
                  },
                },
              },
            })
          : null;
        if (!hermano || !hermano.activo) throw new NotFoundException('Hermano no encontrado');

        const hermanoAsigs = hermano.asignaciones ?? [];
        const hermanoEnMiUnidad =
          alcance.tipo === 'GLOBAL' ||
          hermanoAsigs.some((a) => alcance.tipo === 'UNIDAD' && alcance.unidadIds.includes(a.unidadId));

        if (alcance.tipo !== 'GLOBAL') {
          if (hermanoAsigs.some((a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL)) {
            throw new ForbiddenException('No puede vincular como hermano a un usuario con alcance global');
          }
          const soloUnidadesApoyo =
            hermanoAsigs.length > 0 &&
            hermanoAsigs.every((a) => a.unidad?.tipo === TipoUnidad.SIN_RAMA_APOYO);
          if (hermanoEnMiUnidad) {
            assertActorDominaObjetivo(
              actor,
              hermanoAsigs,
              alcance,
              'No puede vincular como hermano a un usuario con permisos o alcance superiores a los suyos',
            );
          } else if (
            !soloUnidadesApoyo &&
            hermanoAsigs.some((a) => alcanceEfectivo(a) === AlcanceRol.UNIDAD)
          ) {
            throw new ForbiddenException('No puede vincular como hermano a un educador de otra unidad');
          }
        }

        if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${hermano.id} FOR UPDATE`;
          const hermanoFresco = await tx.usuario.findUnique({
            where: { id: hermano.id },
            select: { grupoFamiliarId: true },
          });
          grupoFamiliarId = hermanoFresco?.grupoFamiliarId ?? null;
        } else {
          grupoFamiliarId = hermano.grupoFamiliarId;
        }

        const vinculoHermanoEfectivo =
          hermano.vinculoFamiliar ?? resolverVinculoFamiliarEfectivo(hermano);
        vinculoFamiliarUsuario =
          dto.vinculoFamiliar ??
          resolverVinculoFamiliarEfectivo({ tipoMiembro: tipoMiembroFinal });

        if (grupoFamiliarId === null) {
          const grupo = await tx.grupoFamiliar.create({ data: { nombreFamilia: `Familia ${hermano.apellido}` } });
          grupoFamiliarId = grupo.id;
          await tx.usuario.update({
            where: { id: hermano.id },
            data: {
              grupoFamiliarId,
              ...(hermano.vinculoFamiliar ? {} : { vinculoFamiliar: vinculoHermanoEfectivo }),
            },
          });
          otrosMiembrosGrupoIds = [hermano.id];
        } else {
          if (!hermano.vinculoFamiliar) {
            await tx.usuario.update({
              where: { id: hermano.id },
              data: { vinculoFamiliar: vinculoHermanoEfectivo },
            });
          }
          if (tx.usuario.findMany) {
            const otros = await tx.usuario.findMany({
              where: { grupoFamiliarId, activo: true },
              select: { id: true },
            });
            otrosMiembrosGrupoIds = otros.map((o) => o.id);
          }
        }
        if (
          dto.copiarDatosHermano &&
          hermanoEnMiUnidad &&
          vinculoFamiliarUsuario === 'PROTAGONISTA' &&
          vinculoHermanoEfectivo === 'PROTAGONISTA'
        ) {
          email ??= hermano.emailContacto;
          telefono ??= hermano.telefonoContacto;
          datosFijos = { ...filtrarClaves(hermano.datosFijosJson, await this.clavesCopiables(tx)), ...datosFijos };
        }
      }

      const ciclo = dto.cicloAnio ?? anioActual();
      const fechaIngreso = dto.fechaIngreso ? new Date(dto.fechaIngreso) : hoyUtc();
      const usuario = await tx.usuario.create({
        data: {
          dni: dto.dni,
          passwordHash,
          nombre: dto.nombre,
          apellido: dto.apellido,
          fechaNacimiento: new Date(dto.fechaNacimiento),
          fechaIngreso,
          emailContacto: email,
          telefonoContacto: telefono,
          tipoMiembro: tipoMiembroFinal,
          grupoFamiliarId,
          ...(vinculoFamiliarUsuario ? { vinculoFamiliar: vinculoFamiliarUsuario } : {}),
          datosFijosJson: datosFijos as Prisma.InputJsonObject,
          requiereCambioClave: true,
          asignaciones: {
            create: { unidadId: unidadIdResuelta, rolId: dto.rolId, cicloAnio: ciclo, esPrincipal: true },
          },
        },
      });

      // Cuotas del ciclo desde el mes de ingreso (por defecto, el mes actual)
      // y, si ingresa el año que viene, las de ese ciclo si ya está preparado.
      const cicloCuotas = Math.max(ciclo, fechaIngreso.getUTCFullYear());
      const mesDesde = mesInicioCuotas(fechaIngreso, cicloCuotas);
      if (this.tesoreria && mesDesde !== null) {
        await this.tesoreria.sincronizarCuotasMiembroActivoEnTx(tx, usuario.id, mesDesde, cicloCuotas);
      }
      if (this.tesoreria && otrosMiembrosGrupoIds.length > 0) {
        await this.tesoreria.recalcularCargosPendientesDeUsuariosEnTx(tx, otrosMiembrosGrupoIds);
      }

      return usuario.id;
    });

    const creado = await this.prisma.usuario.findUniqueOrThrow({ where: { id }, select: MIEMBRO_SELECT });

    if (dto.soloEnviarPorCorreo && creado.emailContacto && this.mailer) {
      const asig = creado.asignaciones?.[0];
      const emailEnviado = await this.mailer.enviarBienvenidaAlta({
        destinatario: creado.emailContacto,
        nombre: creado.nombre,
        apellido: creado.apellido,
        dni: creado.dni,
        claveTemporal,
        unidadNombre: asig?.unidad?.nombre,
        rolNombre: asig?.rol?.nombre,
      });
      return {
        ...creado,
        emailEnviado,
        emailDestino: creado.emailContacto,
        // Si el correo no salió, la clave se muestra en pantalla: si no, nadie podría entregarla.
        ...(emailEnviado ? {} : { claveTemporal }),
      };
    }

    if (creado.emailContacto && this.mailer) {
      const asig = creado.asignaciones?.[0];
      void this.mailer
        .enviarBienvenidaAlta({
          destinatario: creado.emailContacto,
          nombre: creado.nombre,
          apellido: creado.apellido,
          dni: creado.dni,
          claveTemporal,
          unidadNombre: asig?.unidad?.nombre,
          rolNombre: asig?.rol?.nombre,
        })
        .catch((err: unknown) => {
          this.logger.warn(
            `Error inesperado enviando email de bienvenida a ${creado.emailContacto}: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
    }

    return { ...creado, claveTemporal };
  }

  // ---------------- Edición ----------------
  async editar(actor: AuthUser, alcance: AlcanceAcceso, id: number, dto: EditarMiembroDto) {
    const objetivo = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance)] },
      include: {
        asignaciones: {
          where: { activo: true },
          include: { rol: { include: { permisos: { include: { permiso: true } } } } },
        },
      },
    });
    if (!objetivo) throw new NotFoundException('Miembro no encontrado en su alcance');

    const esPropio = id === actor.sub;
    // Alcance PROPIO estricto (autogestión): solo contacto y datos fijos.
    if (alcance.tipo === 'PROPIO') {
      const prohibidos = Object.keys(dto).filter(
        (k) => !(CAMPOS_EDITABLES_PROPIOS as readonly string[]).includes(k),
      );
      if (prohibidos.length) throw new ForbiddenException(`No puede modificar: ${prohibidos.join(', ')}`);
    }

    // Permiso unificado por panel: padron.editar habilita editar la ficha del miembro según alcance.
    const CAMPOS_SENSIBLES_COBERTURA_TOTAL = new Set([
      'nombre',
      'apellido',
      'dni',
      'fechaNacimiento',
      'fechaIngreso',
      'tipoMiembro',
      'activo',
    ]);
    const CAMPOS_CONTROLADOS = new Set([
      'nombre',
      'apellido',
      'dni',
      'fechaNacimiento',
      'fechaIngreso',
      'tipoMiembro',
      'activo',
      'emailContacto',
      'telefonoContacto',
      'datosFijosJson',
    ]);

    const camposModificados = Object.keys(dto).filter((k) => {
      if (!CAMPOS_CONTROLADOS.has(k)) return false;
      const actual = (objetivo as Record<string, unknown>)[k];
      const nuevo = (dto as Record<string, unknown>)[k];
      if (k === 'fechaNacimiento') {
        return !(actual instanceof Date && String(nuevo) === actual.toISOString().slice(0, 10));
      }
      if (k === 'fechaIngreso') {
        return (nuevo ?? null) !== (actual instanceof Date ? actual.toISOString().slice(0, 10) : null);
      }
      return actual !== nuevo;
    });

    const alcanceEdicion = resolverAlcance(actor, 'padron.editar');

    if (esPropio) {
      const prohibidosPropios: string[] = [];
      for (const k of camposModificados) {
        const esEditablePropio = (CAMPOS_EDITABLES_PROPIOS as readonly string[]).includes(k);
        if (esEditablePropio) {
          if (!alcanceEdicion && alcance.tipo !== 'PROPIO') {
            prohibidosPropios.push(k);
          }
        } else if (alcanceEdicion?.tipo !== 'GLOBAL') {
          prohibidosPropios.push(k);
        }
      }
      if (prohibidosPropios.length) {
        throw new ForbiddenException(`No puede modificar: ${prohibidosPropios.join(', ')}`);
      }
    } else {
      const objetivoTieneGlobal = objetivo.asignaciones.some(
        (a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL,
      );
      const unidadesObjetivo = objetivo.asignaciones.map((a) => a.unidadId);
      const sinPermiso: string[] = [];

      for (const k of camposModificados) {
        if (!alcanceEdicion || alcanceEdicion.tipo === 'PROPIO') {
          sinPermiso.push(k);
          continue;
        }
        if (alcanceEdicion.tipo === 'GLOBAL') continue;
        if (objetivoTieneGlobal) {
          throw new ForbiddenException('No puede modificar a un usuario con alcance global');
        }
        const requiereCoberturaCompleta = CAMPOS_SENSIBLES_COBERTURA_TOTAL.has(k);
        const cubierto = requiereCoberturaCompleta
          ? unidadesObjetivo.length > 0 && unidadesObjetivo.every((uId) => alcanceEdicion.unidadIds.includes(uId))
          : unidadesObjetivo.some((uId) => alcanceEdicion.unidadIds.includes(uId));
        if (!cubierto) {
          sinPermiso.push(k);
        }
      }
      if (sinPermiso.length) {
        throw new ForbiddenException(`No tiene permiso para modificar: ${sinPermiso.join(', ')}`);
      }
      // Los datos de salud (ficha médica) son del legajo: además de padron.editar,
      // cambiarlos en otro miembro exige legajos.editar con alcance sobre él.
      if (dto.datosFijosJson && typeof dto.datosFijosJson === 'object') {
        if (cambiaDatosSalud(dto.datosFijosJson, objetivo.datosFijosJson)) {
          const alcanceSalud = resolverAlcance(actor, 'legajos.editar');
          const cubreSalud =
            alcanceSalud?.tipo === 'GLOBAL' ||
            (alcanceSalud?.tipo === 'UNIDAD' &&
              unidadesObjetivo.some((uId) => alcanceSalud.unidadIds.includes(uId)));
          if (!cubreSalud) {
            throw new ForbiddenException(
              'Los datos de salud (alergias, dieta, medicación y demás) se modifican con el permiso de legajos.',
            );
          }
        }
      }
      if (alcance.tipo !== 'GLOBAL') {
        if (objetivoTieneGlobal) {
          throw new ForbiddenException('No puede modificar a un usuario con alcance global');
        }
        const objetivoEsEducador =
          (objetivo as { tipoMiembro?: string | null }).tipoMiembro === 'EDUCADOR' ||
          objetivo.asignaciones.some((a) => a.rol?.tipoMiembro === 'EDUCADOR');
        if (objetivoEsEducador) {
          throw new ForbiddenException('Solo un usuario con alcance global puede editar datos de un educador');
        }
      }
      assertActorDominaObjetivo(
        actor,
        objetivo.asignaciones,
        alcance,
        'No puede modificar a un usuario con permisos o alcance superiores a los suyos',
      );
    }

    const cambioEstadoActivo = dto.activo !== undefined && dto.activo !== objetivo.activo;
    const cambioTipoMiembro =
      dto.tipoMiembro !== undefined &&
      dto.tipoMiembro !== (objetivo as { tipoMiembro?: string | null }).tipoMiembro;
    if (cambioTipoMiembro && dto.tipoMiembro === 'EDUCADOR' && alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Solo un usuario con alcance global puede marcar a alguien como educador');
    }
    const capacidadesCriticasObjetivo =
      dto.activo === false && objetivo.activo
        ? this.extraerCapacidadesCriticasGlobales(objetivo.asignaciones)
        : [];
    const verificaUltimoAdmin = capacidadesCriticasObjetivo.length > 0;

    const ejecutarEdicion = async (tx: Prisma.TransactionClient) => {
      if ((dto.datosFijosJson || verificaUltimoAdmin) && '$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${id} FOR UPDATE`;
      }
      if (verificaUltimoAdmin) {
        await this.asegurarNoDesactivarUltimoAdmin(id, capacidadesCriticasObjetivo, undefined, tx);
      }

      let datosFijosJson: Prisma.InputJsonObject | undefined;
      if (dto.datosFijosJson) {
        const registroFresco = tx.usuario?.findUnique
          ? await tx.usuario.findUnique({ where: { id }, select: { datosFijosJson: true } })
          : null;
        const actual = sanitizarJsonPlano(registroFresco?.datosFijosJson ?? objetivo.datosFijosJson);
        const entrante = sanitizarJsonPlano(dto.datosFijosJson);
        const merged = { ...actual, ...entrante };
        for (const [k, v] of Object.entries(entrante)) if (v === null) delete merged[k];
        if (Buffer.byteLength(JSON.stringify(merged), 'utf8') > MAX_BYTES_DATOS_FIJOS) {
          throw new BadRequestException('Los datos del perfil superan el tamaño máximo permitido');
        }
        datosFijosJson = merged as Prisma.InputJsonObject;
      }

      const actualizado = await tx.usuario.update({
        where: { id },
        data: {
          ...dto,
          fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : undefined,
          fechaIngreso: dto.fechaIngreso ? new Date(dto.fechaIngreso) : dto.fechaIngreso,
          datosFijosJson,
          ...(dto.activo === false && objetivo.activo ? { tokenVersion: { increment: 1 } } : {}),
        },
        select: MIEMBRO_SELECT,
      });

      if (dto.activo === false && objetivo.activo) {
        if (tx.solicitudPase?.updateMany) {
          await tx.solicitudPase.updateMany({
            where: { usuarioId: id, estado: 'PENDIENTE' },
            data: { estado: 'CANCELADA', resueltoPorId: actor.sub, resueltoAt: new Date() },
          });
        }
        if (tx.suscripcionPush?.deleteMany) {
          await tx.suscripcionPush.deleteMany({ where: { usuarioId: id } });
        }
      }

      if (cambioTipoMiembro && actualizado.grupoFamiliarId && tx.usuario?.update) {
        const nuevoVinculo =
          dto.tipoMiembro === 'EDUCADOR' ? 'ADULTO_RESPONSABLE' : 'PROTAGONISTA';
        await tx.usuario.update({
          where: { id },
          data: { vinculoFamiliar: nuevoVinculo },
        });
      }

      if ((cambioEstadoActivo || cambioTipoMiembro) && this.tesoreria) {
        if (dto.activo === false) {
          await this.tesoreria.anularCargosImpagosDeMiembroEnTx(tx, id);
        } else if (actualizado.activo !== false) {
          const hoy = hoyUtc();
          await this.tesoreria.sincronizarCuotasMiembroActivoEnTx(
            tx,
            id,
            hoy.getUTCMonth() + 1,
            anioActual(),
          );
        }
        // Si pertenece a un grupo familiar, recalcular las cuotas pendientes de sus integrantes
        // (ej. dar de baja a uno de 2 hermanos quita el descuento de hermanos al restante).
        if (actualizado.grupoFamiliarId && tx.usuario?.findMany) {
          const otrosFamilia = await tx.usuario.findMany({
            where: {
              grupoFamiliarId: actualizado.grupoFamiliarId,
              activo: true,
              id: { not: id },
            },
            select: { id: true },
          });
          if (otrosFamilia.length > 0) {
            await this.tesoreria.recalcularCargosPendientesDeUsuariosEnTx(
              tx,
              otrosFamilia.map((m) => m.id),
            );
          }
        }
        return tx.usuario.findUniqueOrThrow({ where: { id }, select: MIEMBRO_SELECT });
      }

      // Si se adelantó la fecha de ingreso, se generan las cuotas que faltan desde ese mes.
      // Las que ya existen no se tocan (si se atrasa la fecha, se anulan a mano).
      if (camposModificados.includes('fechaIngreso') && actualizado.fechaIngreso && actualizado.activo && this.tesoreria) {
        const ciclo = Math.max(anioActual(), actualizado.fechaIngreso.getUTCFullYear());
        const mesDesde = mesInicioCuotas(actualizado.fechaIngreso, ciclo);
        if (mesDesde !== null) {
          await this.tesoreria.sincronizarCuotasMiembroActivoEnTx(tx, id, mesDesde, ciclo);
          return tx.usuario.findUniqueOrThrow({ where: { id }, select: MIEMBRO_SELECT });
        }
      }

      return actualizado;
    };

    const editado = this.prisma.$transaction
      ? await this.prisma.$transaction((tx) => ejecutarEdicion(tx))
      : await ejecutarEdicion(this.prisma as unknown as Prisma.TransactionClient);
    invalidarCacheUsuarioAuth(id);
    return this.ocultarSaludSinLegajos(actor, editado, false);
  }

  // ---------------- Eliminación definitiva ----------------
  /**
   * Elimina físicamente un miembro dado de baja (activo=false) cuando no posee
   * historial contable, de auditoría ni legajos impresos/validados (salvo que
   * un usuario con alcance GLOBAL indique `forzarFichas=true`, en cuyo caso se
   * eliminan también sus fichas médicas propias si no hay otro historial bloqueante).
   */
  async eliminarDefinitivo(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    forzarFichas = false,
  ) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('Solo un usuario con alcance global puede eliminar miembros definitivamente');
    }
    if (id === actor.sub) {
      throw new BadRequestException('No puede eliminar definitivamente su propio usuario');
    }

    const ejecutarEliminacion = async (tx: Prisma.TransactionClient) => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${id} FOR UPDATE`;
      }

      const objetivo = await tx.usuario.findUnique({
        where: { id },
        select: {
          id: true,
          nombre: true,
          apellido: true,
          activo: true,
          saldoAFavor: true,
          grupoFamiliarId: true,
          fotoArchivoId: true,
          asignaciones: {
            where: { activo: true },
            include: { rol: { include: { permisos: { include: { permiso: true } } } } },
          },
        },
      });
      if (!objetivo) throw new NotFoundException('Miembro no encontrado');
      assertActorDominaObjetivo(
        actor,
        objetivo.asignaciones ?? [],
        alcance,
        'No puede eliminar definitivamente a un usuario con permisos superiores a los suyos',
      );
      if (objetivo.activo) {
        throw new BadRequestException('Solo se pueden eliminar definitivamente miembros dados de baja (inactivos)');
      }

      const [
        cargosBloqueantes,
        pagos,
        movimientos,
        gastos,
        eventos,
        pedidos,
        tickets,
        entregasPropiasBloqueantes,
        entregasValidadasAjenas,
        solicitudesPaseRel,
        avisosCreados,
        campamentosCreados,
        reunionesAsistencia,
        actividadesCalendario,
        comprobantesEnviados,
        recursosBiblioteca,
        encuestasCreadas,
      ] = await Promise.all([
        tx.cargoMiembro.count({
          where: {
            usuarioId: id,
            OR: [
              { estado: { not: EstadoCargo.ANULADO } },
              { montoPagado: { gt: 0 } },
              { imputaciones: { some: {} } },
            ],
          },
        }),
        tx.pago.count({ where: { OR: [{ usuarioId: id }, { registradoPorUsuarioId: id }] } }),
        tx.movimientoFinanciero.count({ where: { creadoPorUsuarioId: id } }),
        tx.gasto.count({ where: { registradoPorId: id } }),
        tx.evento.count({ where: { creadoPorUsuarioId: id } }),
        tx.pedidoEvento.count({ where: { OR: [{ registradoPorUsuarioId: id }, { vendedorUsuarioId: id }] } }),
        tx.ticketEvento.count({ where: { validadorUsuarioId: id } }),
        tx.entregaFormulario.count({
          where: { usuarioId: id, estado: { not: EstadoEntrega.BORRADOR } },
        }),
        tx.entregaFormulario.count({
          where: { validadoPorUsuarioId: id, usuarioId: { not: id } },
        }),
        tx.solicitudPase?.count
          ? tx.solicitudPase.count({ where: { OR: [{ solicitadoPorId: id }, { resueltoPorId: id }] } })
          : Promise.resolve(0),
        tx.aviso?.count
          ? tx.aviso.count({ where: { creadoPorUsuarioId: id } })
          : Promise.resolve(0),
        tx.campamento?.count
          ? tx.campamento.count({ where: { creadoPorUsuarioId: id } })
          : Promise.resolve(0),
        tx.reunionAsistencia?.count
          ? tx.reunionAsistencia.count({ where: { creadoPorUsuarioId: id } })
          : Promise.resolve(0),
        tx.actividadCalendario?.count
          ? tx.actividadCalendario.count({ where: { creadoPorUsuarioId: id } })
          : Promise.resolve(0),
        tx.comprobanteTransferencia?.count
          ? tx.comprobanteTransferencia.count({ where: { enviadoPorUsuarioId: id } })
          : Promise.resolve(0),
        tx.recursoBiblioteca?.count
          ? tx.recursoBiblioteca.count({ where: { creadoPorId: id } })
          : Promise.resolve(0),
        tx.encuesta?.count
          ? tx.encuesta.count({ where: { creadoPorId: id } })
          : Promise.resolve(0),
      ]);

      const otrosRegistros =
        solicitudesPaseRel +
        avisosCreados +
        campamentosCreados +
        reunionesAsistencia +
        actividadesCalendario +
        comprobantesEnviados +
        recursosBiblioteca +
        encuestasCreadas;

      const saldoAFavor = Number(objetivo.saldoAFavor ?? 0);
      const detalles: string[] = [];
      if (cargosBloqueantes > 0) detalles.push(`${cargosBloqueantes} cargo(s) activo(s) o con pagos`);
      if (pagos > 0) detalles.push(`${pagos} pago(s)`);
      if (movimientos > 0) detalles.push(`${movimientos} movimiento(s) de caja/banco`);
      if (gastos > 0) detalles.push(`${gastos} gasto(s)`);
      if (eventos > 0 || pedidos > 0 || tickets > 0) {
        detalles.push(`${eventos + pedidos + tickets} registro(s) de eventos`);
      }
      if (!forzarFichas && entregasPropiasBloqueantes > 0) {
        detalles.push(`${entregasPropiasBloqueantes} ficha(s) médica(s) emitida(s) o validada(s)`);
      }
      if (entregasValidadasAjenas > 0) {
        detalles.push(`${entregasValidadasAjenas} ficha(s) médica(s) de otros miembros validada(s)`);
      }
      if (solicitudesPaseRel > 0) detalles.push(`${solicitudesPaseRel} solicitud(es) de pase`);
      if (avisosCreados > 0) detalles.push(`${avisosCreados} aviso(s) creado(s)`);
      if (campamentosCreados > 0) detalles.push(`${campamentosCreados} campamento(s) creado(s)`);
      if (reunionesAsistencia > 0) detalles.push(`${reunionesAsistencia} reunión(es) de asistencia`);
      if (actividadesCalendario > 0) detalles.push(`${actividadesCalendario} actividad(es) de calendario`);
      if (comprobantesEnviados > 0) detalles.push(`${comprobantesEnviados} comprobante(s) enviado(s)`);
      if (recursosBiblioteca > 0) detalles.push(`${recursosBiblioteca} recurso(s) de biblioteca`);
      if (encuestasCreadas > 0) detalles.push(`${encuestasCreadas} encuesta(s) creada(s)`);
      if (saldoAFavor > 0) detalles.push('saldo a favor pendiente');

      if (detalles.length > 0) {
        const soloFichasPropias =
          !forzarFichas &&
          entregasPropiasBloqueantes > 0 &&
          cargosBloqueantes === 0 &&
          pagos === 0 &&
          movimientos === 0 &&
          gastos === 0 &&
          eventos === 0 &&
          pedidos === 0 &&
          tickets === 0 &&
          entregasValidadasAjenas === 0 &&
          otrosRegistros === 0 &&
          saldoAFavor <= 0;

        throw new ConflictException({
          statusCode: 409,
          message: `No se puede eliminar definitivamente a ${objetivo.nombre} ${objetivo.apellido}: posee historial asociado (${detalles.join(', ')}). Debe permanecer dado de baja para preservar el legajo y la integridad contable.`,
          ...(soloFichasPropias ? { puedeForzarFichas: true } : {}),
        });
      }

      if (forzarFichas && tx.entregaFormulario?.deleteMany) {
        await tx.entregaFormulario.deleteMany({
          where: { usuarioId: id },
        });
      }

      // Los cargos anulados sin imputaciones ni pagos (p. ej. generados al crear un miembro de prueba y anulados al darlo de baja) se limpian antes de borrar al usuario.
      await tx.cargoMiembro.deleteMany({
        where: { usuarioId: id, estado: EstadoCargo.ANULADO },
      });

      await tx.usuario.delete({ where: { id } });
      // La foto no tiene sentido sin el miembro: si no hay storage externo inyectado, se borra en la tx.
      if (!this.storage && objetivo.fotoArchivoId && tx.archivoAdjunto?.deleteMany) {
        await tx.archivoAdjunto.deleteMany({ where: { id: objetivo.fotoArchivoId } });
      }

      if (objetivo.grupoFamiliarId) {
        const grupoIdAnterior = objetivo.grupoFamiliarId;
        const restantes = await tx.usuario.findMany({
          where: { grupoFamiliarId: grupoIdAnterior },
          select: { id: true, activo: true },
        });
        if (restantes.length <= 1) {
          if (restantes.length === 1) {
            await tx.usuario.update({
              where: { id: restantes[0].id },
              data: { grupoFamiliarId: null, vinculoFamiliar: null },
            });
            if (this.tesoreria) {
              await this.tesoreria.recalcularCargosPendientesDeUsuariosEnTx(tx, [restantes[0].id]);
            }
          }
          if (tx.grupoFamiliar?.deleteMany) {
            await tx.grupoFamiliar.deleteMany({ where: { id: grupoIdAnterior } });
          } else {
            await tx.grupoFamiliar.delete({ where: { id: grupoIdAnterior } });
          }
        } else if (this.tesoreria) {
          // Recalcular cuotas de todos los integrantes activos restantes (ej. 1 protagonista + 1 adulto responsable).
          const activosIds = restantes.filter((r) => r.activo !== false).map((r) => r.id);
          if (activosIds.length > 0) {
            await this.tesoreria.recalcularCargosPendientesDeUsuariosEnTx(tx, activosIds);
          }
        }
      }

      return {
        eliminado: true,
        mensaje: `Miembro "${objetivo.nombre} ${objetivo.apellido}" eliminado definitivamente.`,
        _fotoArchivoId: objetivo.fotoArchivoId ?? null,
      };
    };

    const resElim = await (this.prisma.$transaction
      ? this.prisma.$transaction((tx) => ejecutarEliminacion(tx))
      : ejecutarEliminacion(this.prisma as unknown as Prisma.TransactionClient));
    invalidarCacheUsuarioAuth(id);
    if (this.storage && resElim._fotoArchivoId) {
      await this.storage.eliminar(resElim._fotoArchivoId).catch((e: unknown) => {
        this.logger.warn(`No se pudo eliminar la foto del miembro #${id}: ${(e as Error).message}`);
      });
    }
    return { eliminado: resElim.eliminado, mensaje: resElim.mensaje };
  }

  // ---------------- Asignaciones adicionales ----------------
  /** Agrega una asignación (ej. un Rover que además es Educador). No toca las existentes. */
  async agregarAsignacion(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number, dto: CrearAsignacionDto) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede gestionar asignaciones');
    const { unidadId: unidadIdResuelta } = await this.resolverYValidarUnidadYRol(
      alcance,
      dto.unidadId,
      dto.rolId,
      actor,
    );
    assertUnidadEnAlcance(alcance, unidadIdResuelta);

    const usuario = await this.prisma.usuario.findFirst({
      where: { AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      include: {
        asignaciones: {
          where: { activo: true },
          include: { rol: { include: { permisos: { include: { permiso: true } } } } },
        },
      },
    });
    if (!usuario || !usuario.activo) throw new NotFoundException('Miembro no encontrado en su alcance');

    assertActorDominaObjetivo(
      actor,
      usuario.asignaciones,
      alcance,
      'No puede gestionar asignaciones de un usuario con permisos o alcance superiores a los suyos',
    );

    if (alcance.tipo !== 'GLOBAL') {
      const tieneAsignacionGlobalOEducador =
        (usuario as { tipoMiembro?: string | null }).tipoMiembro === 'EDUCADOR' ||
        usuario.asignaciones.some(
          (a) =>
            a.rol.alcancePorDefecto === AlcanceRol.GLOBAL ||
            esRolEducadorEfectivo(a.rol),
        );
      if (tieneAsignacionGlobalOEducador) {
        throw new ForbiddenException(
          'Solo un usuario con alcance global puede gestionar asignaciones de educadores o usuarios con alcance global',
        );
      }
      if (alcance.tipo === 'UNIDAD' && alcance.usuarioIdPropio && usuarioId === alcance.usuarioIdPropio) {
        throw new ForbiddenException('No puede agregar asignaciones a su propio usuario');
      }
    }

    const duplicada = await this.prisma.asignacionMiembro.findFirst({
      where: { usuarioId, unidadId: unidadIdResuelta, rolId: dto.rolId, activo: true },
    });
    if (duplicada) throw new ConflictException('El miembro ya tiene esa asignación activa');

    const ciclo = dto.cicloAnio ?? anioActual();
    const trans = this.prisma.$transaction
      ? (cb: (tx: any) => Promise<any>) => this.prisma.$transaction(cb)
      : async (cb: (tx: any) => Promise<any>) => cb(this.prisma);

    await trans(async (tx) => {
      await tx.asignacionMiembro.create({
        data: {
          usuarioId,
          unidadId: unidadIdResuelta,
          rolId: dto.rolId,
          cicloAnio: ciclo,
          esPrincipal: usuario.asignaciones.length === 0,
        },
      });

      await asegurarAsignacionPrincipalEnTx(tx, usuarioId);

      if (this.tesoreria) {
        const mesActual = hoyUtc().getUTCMonth() + 1;
        await this.tesoreria.sincronizarCuotasMiembroActivoEnTx(tx, usuarioId, mesActual, ciclo);
      }
    });

    invalidarCacheUsuarioAuth(usuarioId);
    const actualizado = await this.prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: MIEMBRO_SELECT });
    return this.ocultarSaludSinLegajos(actor, actualizado, false);
  }

  /** Cierra (nunca borra) una asignación activa: activo=false + fechaFin=hoy. */
  async cerrarAsignacion(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number, asignacionId: number) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede gestionar asignaciones');
    if (usuarioId === actor.sub && alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('No puede cerrar su propia asignación');
    }

    const trans = this.prisma.$transaction
      ? (cb: (tx: any) => Promise<any>) => this.prisma.$transaction(cb)
      : async (cb: (tx: any) => Promise<any>) => cb(this.prisma);

    await trans(async (tx) => {
      const asig = await tx.asignacionMiembro.findFirst({
        where: { id: asignacionId, usuarioId, activo: true },
        include: { rol: { include: { permisos: { include: { permiso: true } } } } },
      });
      if (!asig) throw new NotFoundException('Asignación activa no encontrada');
      assertUnidadEnAlcance(alcance, asig.unidadId);
      assertPuedeOtorgar(alcance, asig.rol, actor, asig.unidadId);
      // Se mira a la persona entera, no solo la asignación que se cierra: sin esto, desde una
      // unidad se podía cerrar la asignación secundaria de alguien de jefatura.
      if (alcance.tipo !== 'GLOBAL' && tx.asignacionMiembro?.findMany) {
        const todas = await tx.asignacionMiembro.findMany({
          where: { usuarioId, activo: true },
          select: SELECT_ASIGNACION_DOMINIO,
        });
        if ((todas ?? []).some((a: { rol: { alcancePorDefecto: AlcanceRol } }) => alcanceEfectivo(a) === AlcanceRol.GLOBAL)) {
          throw new ForbiddenException('No puede cerrar asignaciones de un usuario con alcance global');
        }
        assertActorDominaObjetivo(
          actor,
          todas ?? [],
          alcance,
          'No puede gestionar asignaciones de un usuario con permisos o alcance superiores a los suyos',
        );
      }
      if (alcance.tipo !== 'GLOBAL' && esRolEducadorEfectivo(asig.rol)) {
        throw new ForbiddenException('Solo un usuario con alcance global puede cerrar asignaciones de educadores');
      }

      const capacidadesCriticasAsig = this.extraerCapacidadesCriticasGlobales([asig]);
      if (capacidadesCriticasAsig.length > 0) {
        await this.asegurarNoDesactivarUltimoAdmin(usuarioId, capacidadesCriticasAsig, asignacionId, tx);
      }

      if (tx.asignacionMiembro?.count) {
        const activasDelMiembro = await tx.asignacionMiembro.count({
          where: { usuarioId, activo: true },
        });
        if (activasDelMiembro <= 1) {
          const usr = tx.usuario?.findUnique
            ? await tx.usuario.findUnique({ where: { id: usuarioId }, select: { activo: true } })
            : null;
          if (!usr || usr.activo !== false) {
            throw new BadRequestException(
              'No se puede cerrar la única asignación activa de un miembro. Usá un pase o dalo de baja primero.',
            );
          }
        }
      }

      if (tx.asignacionMiembro?.updateMany) {
        const res = await tx.asignacionMiembro.updateMany({
          where: { id: asignacionId, activo: true },
          data: { activo: false, fechaFin: hoyUtc() },
        });
        if (res.count !== 1) {
          throw new ConflictException('La asignación ya fue cerrada por otro proceso');
        }
      } else {
        await tx.asignacionMiembro.update({
          where: { id: asignacionId },
          data: { activo: false, fechaFin: hoyUtc() },
        });
      }

      await asegurarAsignacionPrincipalEnTx(tx, usuarioId);

      if (tx.solicitudPase?.updateMany) {
        await tx.solicitudPase.updateMany({
          where: { asignacionOrigenId: asignacionId, estado: 'PENDIENTE' },
          data: { estado: 'CANCELADA', resueltoPorId: actor.sub, resueltoAt: new Date() },
        });
      }

      if (this.tesoreria) {
        const hoy = hoyUtc();
        await this.tesoreria.sincronizarCuotasMiembroActivoEnTx(
          tx,
          usuarioId,
          hoy.getUTCMonth() + 1,
          anioActual(),
        );
      }
    });

    invalidarCacheUsuarioAuth(usuarioId);
    const actualizado = await this.prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: MIEMBRO_SELECT });
    return this.ocultarSaludSinLegajos(actor, actualizado, false);
  }

  /** Marca una asignación activa como el rol principal del miembro (desmarca el resto). */
  async marcarAsignacionPrincipal(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    asignacionId: number,
  ) {
    if (alcance.tipo === 'PROPIO') throw new ForbiddenException('No puede gestionar asignaciones');

    const usuario = await this.prisma.usuario.findFirst({
      where: { AND: [{ id: usuarioId }, filtroUsuariosPorAlcance(alcance)] },
      select: {
        id: true,
        activo: true,
        tipoMiembro: true,
        asignaciones: {
          where: { activo: true },
          include: { rol: { include: { permisos: { include: { permiso: true } } } } },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Miembro no encontrado en su alcance');
    if (usuario.activo === false) {
      throw new BadRequestException('No se puede modificar la asignación principal de un miembro inactivo');
    }

    const asigsUsuario = usuario.asignaciones ?? [];
    if (alcance.tipo !== 'GLOBAL') {
      const tieneGlobal = asigsUsuario.some((a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL);
      if (tieneGlobal) {
        throw new ForbiddenException('No puede gestionar asignaciones de un usuario con alcance global');
      }
      const esEducador =
        usuario.tipoMiembro === 'EDUCADOR' || asigsUsuario.some((a) => esRolEducadorEfectivo(a.rol));
      if (esEducador) {
        throw new ForbiddenException('Solo un usuario con alcance global puede gestionar asignaciones de educadores');
      }
      assertActorDominaObjetivo(
        actor,
        asigsUsuario,
        alcance,
        'No puede gestionar asignaciones de un usuario con permisos o alcance superiores a los suyos',
      );
    }

    const trans = this.prisma.$transaction
      ? (cb: (tx: any) => Promise<any>) => this.prisma.$transaction(cb)
      : async (cb: (tx: any) => Promise<any>) => cb(this.prisma);

    await trans(async (tx) => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${usuarioId} FOR UPDATE`;
      }
      const asig = await tx.asignacionMiembro.findFirst({
        where: { id: asignacionId, usuarioId, activo: true },
      });
      if (!asig) throw new NotFoundException('Asignación activa no encontrada');
      if (alcance.tipo !== 'GLOBAL' && asig.unidadId !== undefined) {
        assertUnidadEnAlcance(alcance, asig.unidadId);
      }

      await tx.asignacionMiembro.updateMany({
        where: { usuarioId, activo: true, id: { not: asignacionId } },
        data: { esPrincipal: false },
      });

      await tx.asignacionMiembro.update({
        where: { id: asignacionId },
        data: { esPrincipal: true },
      });
    });

    invalidarCacheUsuarioAuth(usuarioId);
    const actualizado = await this.prisma.usuario.findUniqueOrThrow({ where: { id: usuarioId }, select: MIEMBRO_SELECT });
    return this.ocultarSaludSinLegajos(actor, actualizado, false);
  }

  // ---------------- Anti-Lockout Helpers ----------------
  private esAsignacionConPermisoCriticoGlobal(
    asig: {
      rol?: {
        activo?: boolean;
        alcancePorDefecto: AlcanceRol;
        permisos?: ReadonlyArray<{ permiso?: { clave: string }; alcance?: AlcanceRol | null } | string>;
      };
    },
    clavePermiso?: string,
  ): boolean {
    if (!asig.rol || asig.rol.activo === false) return false;
    if (clavePermiso) return rolTienePermisoConAlcanceGlobal(asig.rol, clavePermiso);
    return PERMISOS_CRITICOS_ADMIN.some((c) => rolTienePermisoConAlcanceGlobal(asig.rol, c));
  }

  private extraerCapacidadesCriticasGlobales(
    asignaciones: ReadonlyArray<{
      rol?: {
        activo?: boolean;
        alcancePorDefecto: AlcanceRol;
        permisos?: ReadonlyArray<{ permiso?: { clave: string }; alcance?: AlcanceRol | null } | string>;
      };
    }>,
  ): string[] {
    const caps = new Set<string>();
    for (const a of asignaciones) {
      if (!a.rol || a.rol.activo === false) continue;
      for (const c of PERMISOS_CRITICOS_ADMIN) {
        if (rolTienePermisoConAlcanceGlobal(a.rol, c)) {
          caps.add(c);
        }
      }
    }
    return [...caps];
  }

  private async asegurarNoDesactivarUltimoAdmin(
    usuarioId: number,
    capacidadesRequeridas: readonly string[],
    asignacionIdACerrar?: number,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<void> {
    if (!tx.asignacionMiembro) return;
    const where: Prisma.AsignacionMiembroWhereInput = {
      activo: true,
      usuario: { activo: true },
      unidad: { activa: true },
      rol: { alcancePorDefecto: AlcanceRol.GLOBAL, activo: true },
      ...(asignacionIdACerrar !== undefined ? { id: { not: asignacionIdACerrar } } : {}),
      ...(asignacionIdACerrar === undefined ? { usuarioId: { not: usuarioId } } : {}),
    };

    let candidatos: any[] = [];
    if (tx.asignacionMiembro.findMany) {
      candidatos = await tx.asignacionMiembro.findMany({
        where,
        include: { rol: { include: { permisos: { include: { permiso: true } } } } },
      });
    } else if (tx.asignacionMiembro.findFirst) {
      const uno = await tx.asignacionMiembro.findFirst({
        where,
        include: { rol: { include: { permisos: { include: { permiso: true } } } } },
      });
      if (uno) candidatos = [uno];
    }

    const caps = capacidadesRequeridas.length > 0 ? capacidadesRequeridas : PERMISOS_CRITICOS_ADMIN;
    for (const cap of caps) {
      const cubierto =
        Array.isArray(candidatos) &&
        candidatos.some((a) => this.esAsignacionConPermisoCriticoGlobal(a, cap));
      if (!cubierto) {
        throw new BadRequestException(
          asignacionIdACerrar !== undefined
            ? `No se puede cerrar la asignación del último administrador global activo del sistema con permiso "${cap}"`
            : `No se puede desactivar al último administrador global activo del sistema con permiso "${cap}"`,
        );
      }
    }
  }

  // ---------------- Notas internas ----------------
  /**
   * Lista las notas internas de un miembro.
   * Exige `padron.ver` con alcance UNIDAD o GLOBAL: un miembro con alcance PROPIO no puede verlas.
   */
  async listarNotas(alcance: AlcanceAcceso, id: number, cicloAnio?: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para ver las notas del padrón');
    }
    // Las notas son de la jefatura sobre el miembro: sin alcance global nadie lee las suyas.
    if (alcance.tipo === 'UNIDAD' && id === alcance.usuarioIdPropio) {
      throw new ForbiddenException('No puede ver las notas internas sobre usted');
    }
    const cicloHistorico = cicloAnio !== undefined && cicloAnio < anioActual() ? cicloAnio : undefined;
    const miembro = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance, cicloHistorico)] },
      select: { id: true },
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado en su alcance');

    return this.prisma.notaMiembro.findMany({
      // En un ciclo pasado solo se ven las notas escritas hasta el fin de ese año: el acceso
      // histórico no abre lo que otras unidades escribieron después.
      where: {
        usuarioId: id,
        ...(cicloHistorico !== undefined
          ? { createdAt: { lt: new Date(Date.UTC(cicloHistorico + 1, 0, 1, 3)) } }
          : {}),
      },
      select: NOTA_MIEMBRO_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  private async verificarObjetivoEditableParaNotas(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
  ): Promise<void> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para gestionar notas del padrón');
    }
    if (alcance.tipo !== 'GLOBAL' && id === actor.sub) {
      throw new ForbiddenException('No puede gestionar las notas internas sobre usted');
    }
    const objetivo = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance)] },
      select: { id: true, asignaciones: { where: { activo: true }, select: SELECT_ASIGNACION_DOMINIO } },
    });
    if (!objetivo) throw new NotFoundException('Miembro no encontrado en su alcance');

    if (alcance.tipo !== 'GLOBAL') {
      const objetivoTieneGlobal = objetivo.asignaciones.some((a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL);
      if (objetivoTieneGlobal) {
        throw new ForbiddenException('No puede gestionar notas de un usuario con alcance global');
      }
      // Todas las asignaciones activas: un educador no escribe notas sobre alguien con más permisos.
      assertActorDominaObjetivo(
        actor,
        objetivo.asignaciones,
        alcance,
        'No puede gestionar notas de un usuario con permisos superiores a los suyos',
      );
    }
  }

  async crearNota(actor: AuthUser, alcance: AlcanceAcceso, id: number, dto: CrearNotaMiembroDto) {
    await this.verificarObjetivoEditableParaNotas(actor, alcance, id);

    return this.prisma.notaMiembro.create({
      data: {
        usuarioId: id,
        autorId: actor.sub,
        contenido: dto.contenido,
      },
      select: NOTA_MIEMBRO_SELECT,
    });
  }

  async eliminarNota(actor: AuthUser, alcance: AlcanceAcceso, id: number, notaId: number) {
    await this.verificarObjetivoEditableParaNotas(actor, alcance, id);

    const nota = await this.prisma.notaMiembro.findFirst({
      where: { id: notaId, usuarioId: id },
      select: { id: true, autorId: true },
    });
    if (!nota) throw new NotFoundException('Nota no encontrada');
    if (alcance.tipo !== 'GLOBAL' && nota.autorId !== actor.sub) {
      throw new ForbiddenException('Solo quien escribió la nota (o alguien con alcance global) puede borrarla');
    }

    await this.prisma.notaMiembro.delete({ where: { id: notaId } });
    return { id: notaId, usuarioId: id, eliminada: true };
  }

  // ---------------- Foto de perfil ----------------
  /**
   * Quién puede cambiar la foto: el propio miembro (autogestión) o quien tenga `padron.editar`
   * sobre él. Un actor sin alcance global no toca la foto de un usuario con alcance global.
   */
  private async verificarObjetivoParaFoto(actor: AuthUser, alcance: AlcanceAcceso, id: number): Promise<void> {
    const objetivo = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance)] },
      select: { id: true, asignaciones: { where: { activo: true }, select: SELECT_ASIGNACION_DOMINIO } },
    });
    if (!objetivo) throw new NotFoundException('Miembro no encontrado en su alcance');

    const esPropio = id === actor.sub;
    if (esPropio || alcance.tipo === 'GLOBAL') return;
    const objetivoTieneGlobal = objetivo.asignaciones.some((a) => alcanceEfectivo(a) === AlcanceRol.GLOBAL);
    if (objetivoTieneGlobal) {
      throw new ForbiddenException('No puede cambiar la foto de un usuario con alcance global');
    }
    assertActorDominaObjetivo(
      actor,
      objetivo.asignaciones,
      alcance,
      'No puede cambiar la foto de un usuario con permisos superiores a los suyos',
    );
  }

  private storageRequerido(): StorageService {
    if (!this.storage) throw new BadRequestException('El almacenamiento de archivos no está disponible');
    return this.storage;
  }

  /** Guarda la foto nueva y borra la anterior. Devuelve el id del archivo, que sirve como versión de la URL. */
  async subirFoto(actor: AuthUser, alcance: AlcanceAcceso, id: number, dto: SubirFotoPerfilDto) {
    await this.verificarObjetivoParaFoto(actor, alcance, id);
    const storage = this.storageRequerido();

    const extension = dto.mimeType === 'image/png' ? 'png' : dto.mimeType === 'image/webp' ? 'webp' : 'jpg';
    const archivo = await storage.guardarBase64({
      nombreOriginal: `foto-miembro-${id}.${extension}`,
      mimeType: dto.mimeType,
      contenidoBase64: dto.contenidoBase64,
      subidoPorId: actor.sub,
      mimesPermitidos: ['image/jpeg', 'image/png', 'image/webp'],
      maxBytesImagen: LIMITE_FOTO_PERFIL_BYTES,
    });

    const reemplazar = async (tx: Prisma.TransactionClient): Promise<number | null> => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${id} FOR UPDATE`;
      }
      const actual = await tx.usuario.findUnique({ where: { id }, select: { fotoArchivoId: true } });
      if (!actual) throw new NotFoundException('Miembro no encontrado');
      await tx.usuario.update({ where: { id }, data: { fotoArchivoId: archivo.id } });
      return actual.fotoArchivoId ?? null;
    };

    let fotoAnteriorId: number | null = null;
    try {
      fotoAnteriorId = await (this.prisma.$transaction
        ? this.prisma.$transaction((tx) => reemplazar(tx))
        : reemplazar(this.prisma as unknown as Prisma.TransactionClient));
    } catch (e) {
      await storage.eliminar(archivo.id);
      throw e;
    }

    if (fotoAnteriorId) {
      await storage.eliminar(fotoAnteriorId).catch((e: unknown) => {
        this.logger.warn(`No se pudo eliminar foto anterior #${fotoAnteriorId}: ${(e as Error).message}`);
      });
    }

    return { id, fotoArchivoId: archivo.id, tamanoBytes: archivo.tamanoBytes };
  }

  async eliminarFoto(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    await this.verificarObjetivoParaFoto(actor, alcance, id);

    const quitar = async (tx: Prisma.TransactionClient): Promise<number | null> => {
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM usuarios WHERE id = ${id} FOR UPDATE`;
      }
      const actual = await tx.usuario.findUnique({ where: { id }, select: { fotoArchivoId: true } });
      if (!actual) throw new NotFoundException('Miembro no encontrado');
      if (!actual.fotoArchivoId) return null;
      await tx.usuario.update({ where: { id }, data: { fotoArchivoId: null } });
      return actual.fotoArchivoId;
    };

    const fotoAnteriorId = await (this.prisma.$transaction
      ? this.prisma.$transaction((tx) => quitar(tx))
      : quitar(this.prisma as unknown as Prisma.TransactionClient));

    if (fotoAnteriorId && this.storage) {
      await this.storage.eliminar(fotoAnteriorId).catch((e: unknown) => {
        this.logger.warn(`No se pudo eliminar foto #${fotoAnteriorId}: ${(e as Error).message}`);
      });
    }

    return { id, fotoArchivoId: null };
  }

  /** Bytes de la foto, si el miembro está dentro del alcance (o es del mismo grupo familiar) de quien la pide. */
  async obtenerFoto(alcance: AlcanceAcceso, id: number, cicloAnio?: number, actorId?: number) {
    let miembro = await this.prisma.usuario.findFirst({
      where: { AND: [{ id }, filtroUsuariosPorAlcance(alcance, cicloAnio)] },
      select: { fotoArchivoId: true },
    });
    if (!miembro && actorId && actorId !== id && this.prisma.usuario?.findUnique) {
      const [actorRow, targetRow] = await Promise.all([
        this.prisma.usuario.findUnique({
          where: { id: actorId },
          select: { grupoFamiliarId: true, activo: true },
        }),
        this.prisma.usuario.findUnique({
          where: { id },
          select: { grupoFamiliarId: true, fotoArchivoId: true },
        }),
      ]);
      if (
        actorRow?.activo !== false &&
        actorRow?.grupoFamiliarId != null &&
        targetRow?.grupoFamiliarId === actorRow.grupoFamiliarId
      ) {
        miembro = { fotoArchivoId: targetRow.fotoArchivoId };
      }
    }
    if (!miembro?.fotoArchivoId) throw new NotFoundException('El miembro no tiene foto');
    return this.storageRequerido().obtener(miembro.fotoArchivoId);
  }

  // ---------------- Helpers ----------------
  private async resolverYValidarUnidadYRol(
    alcance: AlcanceAcceso,
    unidadId: number | undefined,
    rolId: number,
    actor: AuthUser,
  ): Promise<{ unidadId: number; tipoMiembroRol: 'PROTAGONISTA' | 'EDUCADOR' }> {
    const rol = await this.prisma.rol.findUnique({
      where: { id: rolId },
      include: { permisos: { include: { permiso: true } } },
    });
    if (!rol) throw new BadRequestException('Rol inexistente');
    if (rol.activo === false) {
      throw new BadRequestException('El rol seleccionado está archivado o inactivo');
    }
    assertPuedeOtorgar(alcance, rol, actor, unidadId);
    if (alcance.tipo !== 'GLOBAL' && esRolEducadorEfectivo(rol)) {
      throw new ForbiddenException('Solo un usuario con alcance global puede otorgar roles de educador');
    }

    let unidad = unidadId
      ? await this.prisma.unidadOrganizativa.findUnique({ where: { id: unidadId } })
      : null;

    if (!unidad && rol.requiereRama === false && this.prisma.unidadOrganizativa.findFirst) {
      const tipoPreferido =
        rol.tipoUnidad && rol.tipoUnidad !== TipoUnidad.SECCION_RAMA
          ? rol.tipoUnidad
          : rol.alcancePorDefecto === AlcanceRol.GLOBAL
            ? TipoUnidad.JEFATURA
            : TipoUnidad.SIN_RAMA_APOYO;
      unidad =
        (await this.prisma.unidadOrganizativa.findFirst({
          where: { activa: true, tipo: tipoPreferido },
        })) ??
        (await this.prisma.unidadOrganizativa.findFirst({
          where: { activa: true, tipo: { in: [TipoUnidad.SIN_RAMA_APOYO, TipoUnidad.JEFATURA] } },
        }));
    }

    if (!unidad || !unidad.activa) {
      throw new BadRequestException('Rama o sección inexistente o inactiva');
    }

    if (unidadId === undefined) {
      assertPuedeOtorgar(alcance, rol, actor, unidad.id);
    }

    return { unidadId: unidad.id, tipoMiembroRol: tipoMiembroEfectivo(rol) };
  }

  // ---------------- Resumen consolidado "Mi Familia" ----------------
  async obtenerMiFamiliaResumen(actorId: number, cicloAnioParam?: number) {
    const actor = await this.prisma.usuario.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        activo: true,
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliarId: true,
      },
    });
    if (!actor || !actor.activo || !actor.grupoFamiliarId) return null;

    const grupo = await this.prisma.grupoFamiliar.findUnique({
      where: { id: actor.grupoFamiliarId },
      select: {
        id: true,
        nombreFamilia: true,
        porcentajeDescuentoHermanos: true,
        miembros: {
          where: { activo: true },
          orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
          select: {
            id: true,
            nombre: true,
            apellido: true,
            dni: true,
            tipoMiembro: true,
            vinculoFamiliar: true,
            fotoArchivoId: true,
            saldoAFavor: true,
            asignaciones: {
              where: { activo: true },
              orderBy: [{ esPrincipal: 'desc' }, { id: 'asc' }],
              select: {
                unidad: { select: { id: true, nombre: true } },
                rol: { select: { nombre: true } },
              },
            },
          },
        },
      },
    });
    if (!grupo) return null;

    const actorEsAdulto = !esProtagonistaEnFamilia(actor);
    const protagonistas = grupo.miembros.filter((m) => esProtagonistaEnFamilia(m));
    const visibles = actorEsAdulto
      ? protagonistas.filter((m) => m.id !== actor.id)
      : protagonistas;

    // Si un protagonista es el único protagonista (p. ej. solo vinculado con padre/madre Cooperadora),
    // no necesita panel familiar para verse a sí mismo ni debe ver datos administrativos del adulto.
    if (visibles.length === 0 || (!actorEsAdulto && visibles.length <= 1)) {
      return null;
    }

    const ciclo =
      cicloAnioParam && cicloAnioParam >= 2000 && cicloAnioParam <= 2100
        ? cicloAnioParam
        : anioActual();
    const hoyIso = fechaIsoArgentinaHoy();
    const hoy = hoyUtc();
    const ahora = new Date();
    const visiblesIds = visibles.map((v) => v.id);

    const [cargos, entregas, inscripciones, avisosDest, asistencias] = await Promise.all([
      this.prisma.cargoMiembro?.findMany
        ? this.prisma.cargoMiembro.findMany({
            where: { usuarioId: { in: visiblesIds }, estado: { not: EstadoCargo.ANULADO } },
            select: {
              id: true,
              usuarioId: true,
              montoFinal: true,
              montoPagado: true,
              estado: true,
              concepto: { select: { fechaVencimiento: true } },
            },
          })
        : Promise.resolve([]),
      this.prisma.entregaFormulario?.findMany
        ? this.prisma.entregaFormulario.findMany({
            where: { usuarioId: { in: visiblesIds }, cicloAnio: ciclo },
            select: { usuarioId: true, estado: true },
          })
        : Promise.resolve([]),
      this.prisma.campamentoInscripcion?.findMany
        ? this.prisma.campamentoInscripcion.findMany({
            where: {
              usuarioId: { in: visiblesIds },
              campamento: { estado: 'PUBLICADO', fechaFin: { gte: hoy } },
            },
            orderBy: { campamento: { fechaInicio: 'asc' } },
            select: {
              id: true,
              usuarioId: true,
              estado: true,
              cargo: { select: { estado: true, montoPagado: true } },
              campamento: {
                select: {
                  id: true,
                  titulo: true,
                  lugar: true,
                  fechaInicio: true,
                  fechaFin: true,
                  fechaLimiteConfirmacion: true,
                  costoBase: true,
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.avisoDestinatario?.findMany
        ? this.prisma.avisoDestinatario.findMany({
            where: {
              usuarioId: { in: visiblesIds },
              leidoAt: null,
              aviso: { OR: [{ fechaExpiracion: null }, { fechaExpiracion: { gte: ahora } }] },
            },
            orderBy: { aviso: { createdAt: 'desc' } },
            take: 20,
            select: {
              usuarioId: true,
              aviso: {
                select: {
                  id: true,
                  titulo: true,
                  prioridad: true,
                  createdAt: true,
                  unidad: { select: { nombre: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.asistenciaRegistro?.findMany
        ? this.prisma.asistenciaRegistro.findMany({
            where: {
              usuarioId: { in: visiblesIds },
              reunion: {
                fecha: {
                  gte: new Date(`${ciclo}-01-01T00:00:00.000Z`),
                  lte: new Date(`${hoyIso < `${ciclo}-12-31` ? hoyIso : `${ciclo}-12-31`}T23:59:59.999Z`),
                },
              },
            },
            select: { usuarioId: true, presente: true },
          })
        : Promise.resolve([]),
    ]);

    const prioridadFicha: Record<string, number> = {
      VALIDADO_FISICAMENTE: 4,
      PENDIENTE_FIRMA_FISICA: 3,
      DESACTUALIZADO_REQUIERE_REIMPRESION: 2,
      BORRADOR: 1,
      SIN_FICHA: 0,
    };

    const primerNombrePorId = new Map<number, string>(
      visibles.map((v) => [v.id, v.nombre.split(/\s+/)[0] || v.nombre]),
    );

    const avisosMap = new Map<
      number,
      {
        id: number;
        titulo: string;
        prioridad: string;
        createdAt: Date;
        unidadNombre: string | null;
        paraNombres: string[];
      }
    >();
    for (const ad of avisosDest) {
      const nombre = primerNombrePorId.get(ad.usuarioId);
      const existente = avisosMap.get(ad.aviso.id);
      if (existente) {
        if (nombre && !existente.paraNombres.includes(nombre)) {
          existente.paraNombres.push(nombre);
        }
      } else {
        avisosMap.set(ad.aviso.id, {
          id: ad.aviso.id,
          titulo: ad.aviso.titulo,
          prioridad: ad.aviso.prioridad,
          createdAt: ad.aviso.createdAt,
          unidadNombre: ad.aviso.unidad?.nombre ?? null,
          paraNombres: nombre ? [nombre] : [],
        });
      }
    }
    const avisosRecientes = [...avisosMap.values()].slice(0, 6);

    let totalVencidoCts = 0;
    let totalProximoCts = 0;
    let totalFavorCts = 0;
    const totalCargosVencidosIds: number[] = [];
    let legajosPendientes = 0;
    let campamentosSinConfirmar = 0;

    const integrantes = visibles.map((m) => {
      let saldoVencidoCts = 0;
      let saldoProximoCts = 0;
      const cargosVencidosIds: number[] = [];

      for (const c of cargos) {
        if (c.usuarioId !== m.id) continue;
        if (c.estado !== EstadoCargo.PENDIENTE && c.estado !== EstadoCargo.PARCIAL) continue;
        const restanteCts = Math.max(0, aCentavos(c.montoFinal) - aCentavos(c.montoPagado));
        if (restanteCts <= 0) continue;
        if (esCuotaVencida(c.concepto?.fechaVencimiento, hoyIso)) {
          saldoVencidoCts += restanteCts;
          cargosVencidosIds.push(c.id);
          totalCargosVencidosIds.push(c.id);
        } else {
          saldoProximoCts += restanteCts;
        }
      }

      const saldoAFavorCts = Math.max(0, aCentavos(m.saldoAFavor ?? 0));
      totalVencidoCts += saldoVencidoCts;
      totalProximoCts += saldoProximoCts;
      totalFavorCts += saldoAFavorCts;

      let estadoFicha = 'SIN_FICHA';
      for (const e of entregas) {
        if (e.usuarioId !== m.id) continue;
        if ((prioridadFicha[e.estado] ?? 0) > (prioridadFicha[estadoFicha] ?? 0)) {
          estadoFicha = e.estado;
        }
      }
      if (estadoFicha !== 'VALIDADO_FISICAMENTE') legajosPendientes += 1;

      const campamentos = inscripciones
        .filter((ins) => ins.usuarioId === m.id)
        .map((ins) => {
          const camp = ins.campamento;
          const limiteVencido = Boolean(
            camp.fechaLimiteConfirmacion && camp.fechaLimiteConfirmacion < ahora,
          );
          const montoPagado =
            ins.cargo && ins.cargo.estado !== EstadoCargo.ANULADO
              ? Number(ins.cargo.montoPagado ?? 0)
              : 0;
          if (ins.estado === 'PENDIENTE' && !limiteVencido) campamentosSinConfirmar += 1;
          return {
            inscripcionId: ins.id,
            campamentoId: camp.id,
            titulo: camp.titulo,
            lugar: camp.lugar,
            fechaInicio: camp.fechaInicio,
            fechaFin: camp.fechaFin,
            fechaLimiteConfirmacion: camp.fechaLimiteConfirmacion,
            costoBase: Number(camp.costoBase ?? 0),
            estadoInscripcion: ins.estado,
            limiteVencido,
            puedeConfirmar: !limiteVencido && ins.estado !== 'CANCELADO',
            puedeCancelar: !limiteVencido && ins.estado !== 'CANCELADO' && montoPagado === 0,
          };
        });

      const asisM = asistencias.filter((a) => a.usuarioId === m.id);
      const presentes = asisM.filter((a) => a.presente).length;

      return {
        id: m.id,
        nombre: m.nombre,
        apellido: m.apellido,
        dni: m.dni,
        fotoArchivoId: m.fotoArchivoId ?? null,
        unidadNombre: m.asignaciones[0]?.unidad?.nombre ?? null,
        rolNombre: m.asignaciones[0]?.rol?.nombre ?? null,
        esPropio: m.id === actor.id,
        saldoVencido: deCentavos(saldoVencidoCts),
        saldoProximo: deCentavos(saldoProximoCts),
        saldoAFavor: deCentavos(saldoAFavorCts),
        cargosVencidosIds,
        estadoFicha,
        campamentos,
        asistenciaResumen: {
          presentes,
          total: asisM.length,
        },
      };
    });

    const protagonistasActivos = contarProtagonistasActivosEnFamilia(grupo.miembros) ?? protagonistas.length;

    return {
      grupoFamiliar: {
        id: grupo.id,
        nombreFamilia: grupo.nombreFamilia,
        porcentajeDescuentoHermanos: Number(grupo.porcentajeDescuentoHermanos ?? 0),
        protagonistasActivos,
        aplicaDescuentoHermanos: protagonistasActivos >= 2,
      },
      actorEsAdulto,
      cicloAnio: ciclo,
      totales: {
        saldoVencido: deCentavos(totalVencidoCts),
        saldoProximo: deCentavos(totalProximoCts),
        saldoAFavor: deCentavos(totalFavorCts),
        cargosVencidosIds: totalCargosVencidosIds,
        legajosPendientes,
        campamentosSinConfirmar,
        avisosSinLeer: avisosMap.size,
      },
      integrantes,
      avisosRecientes,
    };
  }

  async obtenerMiCredencial(usuarioId: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        dni: true,
        activo: true,
        tipoMiembro: true,
        fotoArchivoId: true,
        datosFijosJson: true,
        asignaciones: {
          where: { activo: true },
          orderBy: [{ esPrincipal: 'desc' }, { fechaInicio: 'desc' }, { id: 'asc' }],
          select: {
            esPrincipal: true,
            unidad: { select: { id: true, nombre: true, rama: { select: { id: true, nombre: true } } } },
            rol: { select: { nombre: true } },
          },
        },
      },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');

    const cicloAnio = Number(fechaIsoArgentinaHoy().slice(0, 4));
    const entregas = await this.prisma.entregaFormulario.findMany({
      where: { usuarioId, cicloAnio },
      select: { estado: true },
    });

    const fichaValidada = entregas.some((e) => e.estado === 'VALIDADO_FISICAMENTE');
    const estadoFicha = fichaValidada
      ? 'VALIDADO_FISICAMENTE'
      : (entregas[0]?.estado ?? 'SIN_FICHA');

    const datos =
      usuario.datosFijosJson && typeof usuario.datosFijosJson === 'object' && !Array.isArray(usuario.datosFijosJson)
        ? (usuario.datosFijosJson as Record<string, unknown>)
        : {};
    const grupoBase =
      typeof datos.grupo_sanguineo === 'string' && datos.grupo_sanguineo.trim()
        ? datos.grupo_sanguineo.trim()
        : null;
    const factorRh =
      typeof datos.factor_rh === 'string' && datos.factor_rh.trim()
        ? datos.factor_rh.trim()
        : '';
    const grupoSanguineo = grupoBase
      ? factorRh && !/[+-]$/.test(grupoBase)
        ? `${grupoBase}${factorRh}`
        : grupoBase
      : null;
    const obraSocial =
      typeof datos.obra_social === 'string' && datos.obra_social.trim()
        ? datos.obra_social.trim()
        : null;

    const asigPrincipal = usuario.asignaciones[0] ?? null;
    const tokenQr = generateCredencialToken({
      usuarioId: usuario.id,
      dni: usuario.dni,
      cicloAnio,
    });

    return {
      usuarioId: usuario.id,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      dni: usuario.dni,
      activo: usuario.activo,
      tipoMiembro: usuario.tipoMiembro,
      fotoArchivoId: usuario.fotoArchivoId,
      unidadNombre: asigPrincipal?.unidad?.nombre ?? null,
      ramaNombre: asigPrincipal?.unidad?.rama?.nombre ?? null,
      rolNombre: asigPrincipal?.rol?.nombre ?? null,
      cicloAnio,
      grupoSanguineo,
      obraSocial,
      fichaValidada,
      estadoFicha,
      emitidaEn: new Date().toISOString(),
      tokenQr,
    };
  }

  async verificarCredencialQr(actor: AuthUser, alcance: AlcanceAcceso, tokenQr: string) {
    const ver = verifyCredencialToken(tokenQr);
    if (!ver.valid || !ver.usuarioId || !ver.dni || !ver.cicloAnio) {
      return {
        valida: false,
        motivo: 'Código QR inválido o adulterado',
        cicloAnio: null,
        fueraDeAlcance: false,
        miembro: null,
      };
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: ver.usuarioId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        dni: true,
        activo: true,
        tipoMiembro: true,
        fotoArchivoId: true,
        datosFijosJson: true,
        asignaciones: {
          where: { activo: true },
          orderBy: [{ esPrincipal: 'desc' }, { fechaInicio: 'desc' }, { id: 'asc' }],
          select: {
            unidadId: true,
            unidad: { select: { id: true, nombre: true, rama: { select: { id: true, nombre: true } } } },
            rol: { select: { nombre: true } },
          },
        },
      },
    });

    if (!usuario || usuario.dni.trim() !== ver.dni) {
      return {
        valida: false,
        motivo: 'La credencial no coincide con ningún miembro registrado',
        cicloAnio: ver.cicloAnio,
        fueraDeAlcance: false,
        miembro: null,
      };
    }

    const enAlcance =
      usuario.id === actor.sub ||
      alcance.tipo === 'GLOBAL' ||
      (alcance.tipo === 'UNIDAD' &&
        usuario.asignaciones.some((a) => alcance.unidadIds.includes(a.unidadId)));

    if (!enAlcance && alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permiso para verificar credenciales de otros miembros');
    }

    const alcancePadron = resolverAlcance(actor, 'padron.ver');
    const puedeVerDni =
      usuario.id === actor.sub ||
      alcancePadron?.tipo === 'GLOBAL' ||
      (alcancePadron?.tipo === 'UNIDAD' &&
        usuario.asignaciones.some((a) => alcancePadron.unidadIds.includes(a.unidadId)));

    const alcanceLegajos = resolverAlcance(actor, 'legajos.ver');
    const puedeVerSalud =
      usuario.id === actor.sub ||
      alcanceLegajos?.tipo === 'GLOBAL' ||
      (alcanceLegajos?.tipo === 'UNIDAD' &&
        usuario.asignaciones.some((a) => alcanceLegajos.unidadIds.includes(a.unidadId)));

    let fichaValidada: boolean | null = null;
    let estadoFicha: string | null = null;
    if (enAlcance && puedeVerSalud) {
      const entregas = await this.prisma.entregaFormulario.findMany({
        where: { usuarioId: usuario.id, cicloAnio: ver.cicloAnio },
        select: { estado: true },
      });
      fichaValidada = entregas.some((e) => e.estado === 'VALIDADO_FISICAMENTE');
      estadoFicha = fichaValidada
        ? 'VALIDADO_FISICAMENTE'
        : (entregas[0]?.estado ?? 'SIN_FICHA');
    }

    const datos =
      usuario.datosFijosJson && typeof usuario.datosFijosJson === 'object' && !Array.isArray(usuario.datosFijosJson)
        ? (usuario.datosFijosJson as Record<string, unknown>)
        : {};
    const grupoBase =
      typeof datos.grupo_sanguineo === 'string' && datos.grupo_sanguineo.trim()
        ? datos.grupo_sanguineo.trim()
        : null;
    const factorRh =
      typeof datos.factor_rh === 'string' && datos.factor_rh.trim()
        ? datos.factor_rh.trim()
        : '';
    const grupoSanguineo =
      enAlcance && puedeVerSalud && grupoBase
        ? factorRh && !/[+-]$/.test(grupoBase)
          ? `${grupoBase}${factorRh}`
          : grupoBase
        : null;

    const asigPrincipal = usuario.asignaciones[0] ?? null;

    return {
      valida: usuario.activo,
      motivo: usuario.activo ? null : 'Miembro inactivo',
      cicloAnio: ver.cicloAnio,
      fueraDeAlcance: !enAlcance,
      miembro: !enAlcance
        ? null
        : {
            id: usuario.id,
            nombre: usuario.nombre,
            apellido: usuario.apellido,
            activo: usuario.activo,
            tipoMiembro: usuario.tipoMiembro,
            fotoArchivoId: usuario.fotoArchivoId,
            unidadNombre: asigPrincipal?.unidad?.nombre ?? null,
            ramaNombre: asigPrincipal?.unidad?.rama?.nombre ?? null,
            rolNombre: asigPrincipal?.rol?.nombre ?? null,
            dni: puedeVerDni ? usuario.dni : null,
            fichaValidada,
            estadoFicha,
            grupoSanguineo,
          },
    };
  }
}
