import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AlcanceCumpleanosCalendario,
  AlcanceRol,
  DestinatarioAvisoTipo,
  EstadoCampamento,
  EstadoCargo,
  EstadoEvento,
  ModoCumpleanosUsuario,
  Prisma,
  TipoActividadCalendario,
  TipoUnidad,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { AvisosService } from '../avisos/avisos.service.js';
import { assertUnidadEnAlcance, resolverAlcance } from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AsignacionToken, AuthUser } from '../common/types/auth.types.js';
import {
  describirFechaArgentina,
  fechaIsoArgentinaHoy,
  finDelDiaArgentina,
  validarFechaCalendarioIso,
} from '../common/utils/fechas.util.js';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CATEGORIAS_FEED_CALENDARIO,
  type ActualizarConfiguracionCalendarioDto,
  type ActualizarPreferenciaCumpleanosDto,
  type CategoriaFeedCalendario,
  type ConsultarCalendarioDto,
  type CrearActividadCalendarioDto,
  type EditarActividadCalendarioDto,
} from './calendario.dto.js';
import { construirFeedIcs } from './ics.util.js';

export type OrigenCalendario =
  | 'ACTIVIDAD'
  | 'CAMPAMENTO'
  | 'CAMPAMENTO_LIMITE'
  | 'EVENTO'
  | 'VENCIMIENTO_CUOTA'
  | 'CUMPLEANOS';

export interface ItemCalendario {
  id: string;
  entidadId: number;
  origen: OrigenCalendario;
  subtipo: string;
  titulo: string;
  descripcion: string | null;
  fechaInicio: string;
  fechaFin: string | null;
  fechaInicioLocal: string;
  fechaFinLocal: string;
  todoElDia: boolean;
  lugar: string | null;
  unidadId: number | null;
  unidadNombre: string | null;
  destinatarioTipo: DestinatarioAvisoTipo | null;
  rutaInterna: string | null;
  puedeEditar: boolean;
}

const MAX_DIAS_RANGO = 400;
const FEED_TOKEN_REGEX = /^[A-Za-z0-9_-]{20,80}$/;

const CATEGORIAS_FEED_DEFAULT: readonly CategoriaFeedCalendario[] = [
  'ACTIVIDAD',
  'CAMPAMENTO',
  'EVENTO',
];

export interface ConfiguracionCalendarioDto {
  alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario;
  alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario;
  alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario;
  mostrarEdadAProtagonistas: boolean;
}

export interface UnidadCumpleanosOpcion {
  id: number;
  nombre: string;
  tipo: TipoUnidad;
  ramaNombre: string | null;
}

export interface PreferenciaCumpleanosUsuarioDto {
  /** null si usa la regla por defecto del grupo para su rol. */
  modo: ModoCumpleanosUsuario | null;
  /** Modo efectivamente aplicado al calendario del usuario. */
  modoEfectivo: ModoCumpleanosUsuario;
  /** Regla por defecto del grupo para su rol (si no personalizó). */
  modoPorDefecto: AlcanceCumpleanosCalendario;
  /** Secciones/unidades seleccionadas cuando modo === 'SECCIONES'. */
  unidadIds: number[];
  /** Unidades activas disponibles para elegir en modo 'SECCIONES'. */
  unidadesDisponibles: UnidadCumpleanosOpcion[];
}

interface PreferenciaCumpleanosRaw {
  modo: ModoCumpleanosUsuario | null;
  unidadIds: number[];
}

const CONFIG_CALENDARIO_DEFAULT: ConfiguracionCalendarioDto = {
  alcanceCumpleanosProtagonistas: AlcanceCumpleanosCalendario.UNIDAD,
  alcanceCumpleanosEducadores: AlcanceCumpleanosCalendario.UNIDAD,
  alcanceCumpleanosGlobales: AlcanceCumpleanosCalendario.GLOBAL,
  mostrarEdadAProtagonistas: false,
};

function normalizarUnidadIdsCumpleanos(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const ids = raw
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
  return Array.from(new Set(ids));
}

function alcanceAModoCumpleanos(alcance: AlcanceCumpleanosCalendario): ModoCumpleanosUsuario {
  switch (alcance) {
    case AlcanceCumpleanosCalendario.NADIE:
      return ModoCumpleanosUsuario.NADIE;
    case AlcanceCumpleanosCalendario.PROPIO:
      return ModoCumpleanosUsuario.PROPIO;
    case AlcanceCumpleanosCalendario.UNIDAD:
      return ModoCumpleanosUsuario.UNIDAD;
    case AlcanceCumpleanosCalendario.GLOBAL:
      return ModoCumpleanosUsuario.GLOBAL;
  }
}

export interface EstadoSuscripcionCalendario {
  activo: boolean;
  url: string | null;
  urlWebcal: string | null;
  urlGoogleCalendar: string | null;
  categorias: CategoriaFeedCalendario[];
  puedeVerCumpleanos: boolean;
  puedeVerEventos: boolean;
  puedeVerVencimientos: boolean;
}

function normalizarCategoriasFeed(raw: unknown): CategoriaFeedCalendario[] {
  if (!Array.isArray(raw)) return [...CATEGORIAS_FEED_DEFAULT];
  const validas = new Set<string>(CATEGORIAS_FEED_CALENDARIO);
  const res = Array.from(
    new Set(raw.filter((v): v is CategoriaFeedCalendario => typeof v === 'string' && validas.has(v))),
  );
  return res.length > 0 ? res : [...CATEGORIAS_FEED_DEFAULT];
}

function esAnioBisiesto(anio: number): boolean {
  return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

function origenPerteneceACategorias(
  origen: OrigenCalendario,
  categorias: ReadonlySet<CategoriaFeedCalendario>,
): boolean {
  if (origen === 'CAMPAMENTO' || origen === 'CAMPAMENTO_LIMITE') {
    return categorias.has('CAMPAMENTO');
  }
  return categorias.has(origen);
}

function construirUrlsSuscripcion(
  token: string,
  meta: Pick<
    EstadoSuscripcionCalendario,
    'categorias' | 'puedeVerCumpleanos' | 'puedeVerEventos' | 'puedeVerVencimientos'
  >,
): EstadoSuscripcionCalendario {
  const base = env.APP_URL.trim().replace(/\/+$/, '');
  const url = `${base}/api/calendario/feed/${token}.ics`;
  const urlWebcal = url.replace(/^https?:\/\//i, 'webcal://');
  const urlGoogleCalendar = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(urlWebcal)}`;
  return {
    activo: true,
    url,
    urlWebcal,
    urlGoogleCalendar,
    ...meta,
  };
}

function sumarDiasFechaIso(fechaIso: string, dias: number): string {
  const [anio, mes, dia] = fechaIso.split('-').map(Number);
  const d = new Date(Date.UTC(anio, mes - 1, dia + dias));
  return d.toISOString().slice(0, 10);
}

function inicioDelDiaArgentina(fechaIso: string): Date {
  validarFechaCalendarioIso(fechaIso);
  return new Date(`${fechaIso}T00:00:00.000-03:00`);
}

function rangoMesActualArgentina(): { desde: string; hasta: string } {
  const hoy = fechaIsoArgentinaHoy();
  const [anioStr, mesStr] = hoy.split('-');
  const anio = Number(anioStr);
  const mes = Number(mesStr);
  const ultimoDia = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  return {
    desde: `${anioStr}-${mesStr}-01`,
    hasta: `${anioStr}-${mesStr}-${String(ultimoDia).padStart(2, '0')}`,
  };
}

function parsearFechaActividad(
  valor: string,
  todoElDia: boolean,
  esFin: boolean,
): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    validarFechaCalendarioIso(valor);
    if (todoElDia) {
      return esFin
        ? new Date(`${valor}T23:59:59.000-03:00`)
        : new Date(`${valor}T00:00:00.000-03:00`);
    }
    return new Date(`${valor}T${esFin ? '23:59:00' : '09:00:00'}.000-03:00`);
  }

  // YYYY-MM-DDTHH:mm (sin zona explícita) → horario oficial de Argentina GMT-3
  const mLocal = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2}))?$/.exec(valor);
  if (mLocal) {
    validarFechaCalendarioIso(mLocal[1]);
    const hhmm = mLocal[2];
    const [hh, mm] = hhmm.split(':').map(Number);
    if (hh > 23 || mm > 59) {
      throw new BadRequestException(`Hora inválida: "${valor}"`);
    }
    const ss = mLocal[3] ?? '00';
    if (todoElDia) {
      return esFin
        ? new Date(`${mLocal[1]}T23:59:59.000-03:00`)
        : new Date(`${mLocal[1]}T00:00:00.000-03:00`);
    }
    return new Date(`${mLocal[1]}T${hhmm}:${ss}.000-03:00`);
  }

  const parsed = new Date(valor);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException(`Fecha inválida: "${valor}"`);
  }
  if (todoElDia) {
    const isoAr = fechaIsoArgentinaHoy(parsed);
    return esFin
      ? new Date(`${isoAr}T23:59:59.000-03:00`)
      : new Date(`${isoAr}T00:00:00.000-03:00`);
  }
  return parsed;
}

function aFechaDateUtc(fechaIso: string): Date {
  const { anio, mes, dia } = validarFechaCalendarioIso(fechaIso);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function isoDateColumn(d: Date): string {
  return d.toISOString().slice(0, 10);
}

@Injectable()
export class CalendarioService {
  private readonly logger = new Logger(CalendarioService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly avisos?: AvisosService,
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

  private async obtenerConfiguracionInterna(): Promise<ConfiguracionCalendarioDto> {
    if (!this.prisma.configuracionCalendario?.findUnique) {
      return { ...CONFIG_CALENDARIO_DEFAULT };
    }
    const row = await this.prisma.configuracionCalendario.findUnique({ where: { id: 1 } });
    if (!row) return { ...CONFIG_CALENDARIO_DEFAULT };
    return {
      alcanceCumpleanosProtagonistas: row.alcanceCumpleanosProtagonistas,
      alcanceCumpleanosEducadores: row.alcanceCumpleanosEducadores,
      alcanceCumpleanosGlobales: row.alcanceCumpleanosGlobales,
      mostrarEdadAProtagonistas: row.mostrarEdadAProtagonistas,
    };
  }

  private resolverAlcanceCumpleanos(
    alcance: AlcanceAcceso,
    config: ConfiguracionCalendarioDto,
  ): AlcanceCumpleanosCalendario {
    if (alcance.tipo === 'GLOBAL') return config.alcanceCumpleanosGlobales;
    if (alcance.tipo === 'UNIDAD') return config.alcanceCumpleanosEducadores;
    return config.alcanceCumpleanosProtagonistas;
  }

  /**
   * Modo de cumpleaños que se aplica. Sin preferencia personal rige la configuración del grupo.
   * Para protagonistas y familias (alcance PROPIO) esa configuración es además un tope: son fechas
   * de nacimiento de menores, y la preferencia personal solo puede achicar lo que se ve, nunca
   * ampliarlo. Educadores y jefatura eligen libremente.
   */
  private resolverPreferenciaCumpleanosEfectiva(
    alcance: AlcanceAcceso,
    config: ConfiguracionCalendarioDto,
    pref: PreferenciaCumpleanosRaw,
    user: AuthUser,
  ): { modo: ModoCumpleanosUsuario; unidadIds: number[] } {
    const porDefecto = alcanceAModoCumpleanos(this.resolverAlcanceCumpleanos(alcance, config));
    if (pref.modo === null) return { modo: porDefecto, unidadIds: [] };
    const pedido = {
      modo: pref.modo,
      unidadIds: pref.modo === ModoCumpleanosUsuario.SECCIONES ? pref.unidadIds : [],
    };
    if (alcance.tipo === 'GLOBAL') return pedido;

    const tope =
      alcance.tipo === 'UNIDAD'
        ? config.alcanceCumpleanosEducadores
        : config.alcanceCumpleanosProtagonistas;
    const unidadesPermitidas =
      alcance.tipo === 'UNIDAD'
        ? new Set(alcance.unidadIds)
        : new Set(user.asignaciones.map((a) => a.unidadId));

    switch (tope) {
      case AlcanceCumpleanosCalendario.GLOBAL:
        return pedido;
      case AlcanceCumpleanosCalendario.NADIE:
        return { modo: ModoCumpleanosUsuario.NADIE, unidadIds: [] };
      case AlcanceCumpleanosCalendario.PROPIO:
        return pedido.modo === ModoCumpleanosUsuario.NADIE
          ? pedido
          : { modo: ModoCumpleanosUsuario.PROPIO, unidadIds: [] };
      case AlcanceCumpleanosCalendario.UNIDAD: {
        if (pedido.modo === ModoCumpleanosUsuario.GLOBAL) {
          return { modo: ModoCumpleanosUsuario.UNIDAD, unidadIds: [] };
        }
        if (pedido.modo === ModoCumpleanosUsuario.SECCIONES) {
          return {
            modo: pedido.modo,
            unidadIds: pedido.unidadIds.filter((id) => unidadesPermitidas.has(id)),
          };
        }
        return pedido;
      }
    }
  }

  private async obtenerPreferenciaCumpleanosRaw(
    usuarioId: number,
  ): Promise<PreferenciaCumpleanosRaw> {
    if (!this.prisma.usuario?.findUnique) {
      return { modo: null, unidadIds: [] };
    }
    const row = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
    if (!row) return { modo: null, unidadIds: [] };
    return {
      modo: row.calendarioCumpleanosModo ?? null,
      unidadIds: normalizarUnidadIdsCumpleanos(row.calendarioCumpleanosUnidadIds),
    };
  }

  private async listarUnidadesActivasCumpleanos(): Promise<UnidadCumpleanosOpcion[]> {
    if (!this.prisma.unidadOrganizativa?.findMany) {
      return [];
    }
    const unidades = await this.prisma.unidadOrganizativa.findMany({
      where: { activa: true },
      select: {
        id: true,
        nombre: true,
        tipo: true,
        rama: { select: { nombre: true, ordenProgresion: true } },
      },
      orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }],
    });

    const ordenTipo = (tipo: TipoUnidad) =>
      tipo === TipoUnidad.SECCION_RAMA ? 0 : tipo === TipoUnidad.JEFATURA ? 1 : 2;

    return [...unidades]
      .sort((a, b) => {
        const dt = ordenTipo(a.tipo) - ordenTipo(b.tipo);
        if (dt !== 0) return dt;
        const oa = a.rama?.ordenProgresion ?? 999;
        const ob = b.rama?.ordenProgresion ?? 999;
        if (oa !== ob) return oa - ob;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
      .map((u) => ({
        id: u.id,
        nombre: u.nombre,
        tipo: u.tipo,
        ramaNombre: u.rama?.nombre ?? null,
      }));
  }

  private puedeEditarActividad(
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

  async listarUnificado(
    user: AuthUser,
    alcance: AlcanceAcceso,
    q: ConsultarCalendarioDto,
    preferenciaCumpleanosPrevia?: PreferenciaCumpleanosRaw,
  ): Promise<{ desde: string; hasta: string; items: ItemCalendario[] }> {
    const def = rangoMesActualArgentina();
    const desde = q.desde ?? def.desde;
    const hasta = q.hasta ?? def.hasta;

    const desdeUtc = aFechaDateUtc(desde);
    const hastaUtc = aFechaDateUtc(hasta);
    if (hastaUtc.getTime() < desdeUtc.getTime()) {
      throw new BadRequestException('La fecha "hasta" debe ser igual o posterior a "desde"');
    }
    const diffDias = (hastaUtc.getTime() - desdeUtc.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDias > MAX_DIAS_RANGO) {
      throw new BadRequestException(`El rango máximo de consulta es de ${MAX_DIAS_RANGO} días`);
    }

    const inicioRangoAr = inicioDelDiaArgentina(desde);
    const finRangoAr = finDelDiaArgentina(hasta);

    const unidadesUsuario = [
      ...new Set(user.asignaciones.map((a) => a.unidadId).filter((id) => Number.isInteger(id))),
    ];
    const unidadesVisibles =
      alcance.tipo === 'UNIDAD'
        ? [...new Set([...alcance.unidadIds, ...unidadesUsuario])]
        : unidadesUsuario;

    if (q.unidadId !== undefined && alcance.tipo !== 'GLOBAL') {
      if (!unidadesVisibles.includes(q.unidadId)) {
        throw new ForbiddenException('No tiene acceso al calendario de la unidad solicitada');
      }
    }

    const destinatarios = this.destinatariosDelUsuario(user);
    const alcanceEdicion = resolverAlcance(user, 'calendario.editar');
    const puedeVerEventos = resolverAlcance(user, 'eventos.ver') !== null;
    const alcanceTesoreria = resolverAlcance(user, ['cobranzas.ver', 'planes.ver']);
    const alcancePadron = resolverAlcance(user, 'padron.ver');
    const incluirVencimientos = q.incluirVencimientos !== false;
    const incluirCumpleanos = q.incluirCumpleanos !== false;
    const [configCalendario, prefCumpleanosRaw] = incluirCumpleanos
      ? await Promise.all([
          this.obtenerConfiguracionInterna(),
          preferenciaCumpleanosPrevia
            ? Promise.resolve(preferenciaCumpleanosPrevia)
            : this.obtenerPreferenciaCumpleanosRaw(user.sub),
        ])
      : [CONFIG_CALENDARIO_DEFAULT, { modo: null, unidadIds: [] }];
    const cumpleanosEfectivo = incluirCumpleanos
      ? this.resolverPreferenciaCumpleanosEfectiva(alcance, configCalendario, prefCumpleanosRaw, user)
      : { modo: ModoCumpleanosUsuario.NADIE, unidadIds: [] };

    // 1. Actividades propias del calendario
    const filtrosActividadExtra = (unidades: number[]): Prisma.ActividadCalendarioWhereInput[] =>
      unidades.map((uid) => ({
        unidadId: uid,
        destinatarioTipo: { in: this.destinatariosEnUnidad(user, uid) },
      }));

    const filtroVisibilidadActividad: Prisma.ActividadCalendarioWhereInput = (() => {
      if (alcance.tipo === 'GLOBAL') {
        return q.unidadId !== undefined
          ? { OR: [{ unidadId: q.unidadId }, { unidadId: null }] }
          : {};
      }
      if (alcance.tipo === 'UNIDAD') {
        const unidadesAlcance = alcance.unidadIds;
        if (q.unidadId !== undefined) {
          const branchUnidad: Prisma.ActividadCalendarioWhereInput = unidadesAlcance.includes(
            q.unidadId,
          )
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
            ...filtrosActividadExtra(extraUnidades),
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
          ...filtrosActividadExtra(unidadesUsuario),
          { unidadId: null, destinatarioTipo: { in: destinatarios } },
        ],
      };
    })();

    const actividadesPromise = this.prisma.actividadCalendario.findMany({
      where: {
        AND: [
          filtroVisibilidadActividad,
          { fechaInicio: { lte: finRangoAr } },
          {
            OR: [
              { fechaFin: { gte: inicioRangoAr } },
              { fechaFin: null, fechaInicio: { gte: inicioRangoAr } },
            ],
          },
        ],
      },
      include: {
        unidad: { select: { id: true, nombre: true } },
      },
      orderBy: [{ fechaInicio: 'asc' }, { id: 'asc' }],
    });

    // 2. Campamentos publicados / cerrados / finalizados
    const filtrosCampamentoExtra = (unidades: number[]): Prisma.CampamentoWhereInput[] =>
      unidades.map((uid) => ({
        destinatarioTipo: { in: this.destinatariosEnUnidad(user, uid) },
        OR: [{ unidadId: uid }, { unidades: { some: { unidadId: uid } } }],
      }));

    const filtroVisibilidadCampamento: Prisma.CampamentoWhereInput = (() => {
      if (alcance.tipo === 'GLOBAL') {
        return q.unidadId !== undefined
          ? {
              OR: [
                { unidadId: q.unidadId },
                { unidades: { some: { unidadId: q.unidadId } } },
                { unidadId: null, unidades: { none: {} } },
              ],
            }
          : {};
      }
      if (alcance.tipo === 'UNIDAD') {
        const unidadesAlcance = alcance.unidadIds;
        if (q.unidadId !== undefined) {
          const branchesUnidad: Prisma.CampamentoWhereInput[] = unidadesAlcance.includes(
            q.unidadId,
          )
            ? [{ unidadId: q.unidadId }, { unidades: { some: { unidadId: q.unidadId } } }]
            : [
                ...filtrosCampamentoExtra([q.unidadId]),
                {
                  inscripciones: { some: { usuarioId: user.sub } },
                  OR: [{ unidadId: q.unidadId }, { unidades: { some: { unidadId: q.unidadId } } }],
                },
              ];
          return {
            OR: [
              ...branchesUnidad,
              {
                unidadId: null,
                unidades: { none: {} },
                OR: [
                  { destinatarioTipo: { in: destinatarios } },
                  { inscripciones: { some: { usuarioId: user.sub } } },
                ],
              },
            ],
          };
        }
        const extraUnidades = unidadesUsuario.filter((uid) => !unidadesAlcance.includes(uid));
        return {
          OR: [
            { inscripciones: { some: { usuarioId: user.sub } } },
            ...(unidadesAlcance.length > 0
              ? [
                  { unidadId: { in: unidadesAlcance } },
                  { unidades: { some: { unidadId: { in: unidadesAlcance } } } },
                ]
              : []),
            ...filtrosCampamentoExtra(extraUnidades),
            {
              unidadId: null,
              unidades: { none: {} },
              destinatarioTipo: { in: destinatarios },
            },
          ],
        };
      }
      if (q.unidadId !== undefined) {
        return {
          OR: [
            ...filtrosCampamentoExtra([q.unidadId]),
            {
              inscripciones: { some: { usuarioId: user.sub } },
              OR: [
                { unidadId: q.unidadId },
                { unidades: { some: { unidadId: q.unidadId } } },
                { unidadId: null, unidades: { none: {} } },
              ],
            },
            {
              destinatarioTipo: { in: destinatarios },
              unidadId: null,
              unidades: { none: {} },
            },
          ],
        };
      }
      return {
        OR: [
          { inscripciones: { some: { usuarioId: user.sub } } },
          ...filtrosCampamentoExtra(unidadesUsuario),
          {
            destinatarioTipo: { in: destinatarios },
            unidadId: null,
            unidades: { none: {} },
          },
        ],
      };
    })();

    const campamentosPromise = this.prisma.campamento.findMany({
      where: {
        AND: [
          {
            estado: {
              in: [
                EstadoCampamento.PUBLICADO,
                EstadoCampamento.CERRADO,
                EstadoCampamento.FINALIZADO,
              ],
            },
          },
          filtroVisibilidadCampamento,
          {
            OR: [
              { fechaInicio: { lte: hastaUtc }, fechaFin: { gte: desdeUtc } },
              {
                estado: EstadoCampamento.PUBLICADO,
                fechaLimiteConfirmacion: { gte: inicioRangoAr, lte: finRangoAr },
              },
            ],
          },
        ],
      },
      select: {
        id: true,
        titulo: true,
        descripcion: true,
        lugar: true,
        fechaInicio: true,
        fechaFin: true,
        fechaLimiteConfirmacion: true,
        estado: true,
        destinatarioTipo: true,
        unidadId: true,
        unidad: { select: { id: true, nombre: true } },
        unidades: { select: { unidad: { select: { id: true, nombre: true } } } },
      },
      orderBy: [{ fechaInicio: 'asc' }, { id: 'asc' }],
    });

    // 3. Eventos económicos publicados
    const alcanceEventos = resolverAlcance(user, ['eventos.ver', 'eventos.editar', 'caja.editar']);
    const filtroEventosUnidad: Prisma.EventoWhereInput =
      alcanceEventos?.tipo === 'GLOBAL'
        ? q.unidadId !== undefined
          ? { OR: [{ unidadId: q.unidadId }, { unidadId: null }] }
          : {}
        : alcanceEventos?.tipo === 'UNIDAD'
          ? q.unidadId !== undefined
            ? {
                OR: [
                  { unidadId: null },
                  ...(alcanceEventos.unidadIds.includes(q.unidadId) ? [{ unidadId: q.unidadId }] : []),
                ],
              }
            : { OR: [{ unidadId: null }, { unidadId: { in: alcanceEventos.unidadIds } }] }
          : q.unidadId !== undefined
            ? {
                OR: [
                  { unidadId: null },
                  ...(unidadesVisibles.includes(q.unidadId) ? [{ unidadId: q.unidadId }] : []),
                ],
              }
            : { OR: [{ unidadId: null }, { unidadId: { in: unidadesVisibles } }] };

    const eventosPromise = puedeVerEventos
      ? this.prisma.evento.findMany({
          where: {
            estado: EstadoEvento.PUBLICADO,
            fechaEvento: { lte: finRangoAr },
            AND: [
              filtroEventosUnidad,
              {
                OR: [
                  { fechaFin: { gte: inicioRangoAr } },
                  { fechaFin: null, fechaEvento: { gte: inicioRangoAr } },
                ],
              },
            ],
          },
          select: {
            id: true,
            titulo: true,
            descripcion: true,
            tipo: true,
            fechaEvento: true,
            fechaFin: true,
            lugarEntrega: true,
            unidadId: true,
            unidad: { select: { id: true, nombre: true } },
          },
          orderBy: [{ fechaEvento: 'asc' }, { id: 'asc' }],
        })
      : Promise.resolve([]);

    // 4. Vencimientos de cuotas propios y (si gestiona tesorería) conceptos del alcance
    const cargosPropiosPromise = incluirVencimientos
      ? this.prisma.cargoMiembro.findMany({
          where: {
            usuarioId: user.sub,
            estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
            concepto: {
              fechaVencimiento: { gte: desdeUtc, lte: hastaUtc },
            },
          },
          select: {
            id: true,
            conceptoId: true,
            montoFinal: true,
            montoPagado: true,
            concepto: {
              select: {
                id: true,
                nombre: true,
                fechaVencimiento: true,
                unidadId: true,
                unidad: { select: { id: true, nombre: true } },
              },
            },
          },
        })
      : Promise.resolve([]);

    const conceptoGlobalWhere: Prisma.ConceptoCuotaWhereInput = {
      unidadId: null,
      unidades: { none: {} },
      OR: [{ campamento: null }, { campamento: { unidades: { none: {} } } }],
    };
    const conceptoEnUnidades = (ids: number[]): Prisma.ConceptoCuotaWhereInput => ({
      OR: [
        { unidadId: { in: ids } },
        { unidades: { some: { unidadId: { in: ids } } } },
        { campamento: { unidades: { some: { unidadId: { in: ids } } } } },
      ],
    });

    const conceptosGestionPromise =
      incluirVencimientos &&
      (alcanceTesoreria?.tipo === 'GLOBAL' || alcanceTesoreria?.tipo === 'UNIDAD')
        ? this.prisma.conceptoCuota.findMany({
            where: {
              fechaVencimiento: { gte: desdeUtc, lte: hastaUtc },
              destinatarioTipo: { not: 'INDIVIDUAL' },
              ...(alcanceTesoreria.tipo === 'GLOBAL'
                ? q.unidadId !== undefined
                  ? { OR: [conceptoEnUnidades([q.unidadId]), conceptoGlobalWhere] }
                  : {}
                : // La unidad pedida ya se validó contra calendario.ver; acá también tiene que estar
                  // en el alcance de tesorería, que puede ser más chico.
                  q.unidadId !== undefined
                  ? alcanceTesoreria.unidadIds.includes(q.unidadId)
                    ? { OR: [conceptoEnUnidades([q.unidadId]), conceptoGlobalWhere] }
                    : { id: { in: [] } }
                  : { OR: [conceptoEnUnidades(alcanceTesoreria.unidadIds), conceptoGlobalWhere] }),
            },
            select: {
              id: true,
              nombre: true,
              fechaVencimiento: true,
              unidadId: true,
              unidad: { select: { id: true, nombre: true } },
            },
            orderBy: [{ fechaVencimiento: 'asc' }, { id: 'asc' }],
          })
        : Promise.resolve([]);

    // 5. Cumpleaños de miembros activos según preferencia personal (o regla por defecto del grupo)
    const cumpleanosMiembrosPromise = (() => {
      if (
        !incluirCumpleanos ||
        cumpleanosEfectivo.modo === ModoCumpleanosUsuario.NADIE ||
        !this.prisma.usuario?.findMany
      ) {
        return Promise.resolve([]);
      }

      let whereMiembros: Prisma.UsuarioWhereInput | null = null;
      if (cumpleanosEfectivo.modo === ModoCumpleanosUsuario.PROPIO) {
        whereMiembros = { id: user.sub, activo: true };
      } else if (cumpleanosEfectivo.modo === ModoCumpleanosUsuario.UNIDAD) {
        const unidadesFiltro = q.unidadId !== undefined ? [q.unidadId] : unidadesVisibles;
        if (unidadesFiltro.length === 0) return Promise.resolve([]);
        whereMiembros = {
          activo: true,
          asignaciones: {
            some: {
              activo: true,
              unidadId: { in: unidadesFiltro },
            },
          },
        };
      } else if (cumpleanosEfectivo.modo === ModoCumpleanosUsuario.SECCIONES) {
        const unidadesFiltro =
          q.unidadId !== undefined
            ? cumpleanosEfectivo.unidadIds.includes(q.unidadId)
              ? [q.unidadId]
              : []
            : cumpleanosEfectivo.unidadIds;
        if (unidadesFiltro.length === 0) return Promise.resolve([]);
        whereMiembros = {
          activo: true,
          asignaciones: {
            some: {
              activo: true,
              unidadId: { in: unidadesFiltro },
            },
          },
        };
      } else {
        // GLOBAL (todos los miembros activos del grupo)
        whereMiembros = {
          activo: true,
          ...(q.unidadId !== undefined
            ? {
                asignaciones: {
                  some: { activo: true, unidadId: q.unidadId },
                },
              }
            : {}),
        };
      }

      return this.prisma.usuario.findMany({
        where: whereMiembros,
        select: {
          id: true,
          nombre: true,
          apellido: true,
          fechaNacimiento: true,
          asignaciones: {
            where: { activo: true },
            select: {
              unidadId: true,
              esPrincipal: true,
              unidad: { select: { id: true, nombre: true, tipo: true } },
            },
          },
        },
        orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
      });
    })();

    const [actividades, campamentos, eventos, cargosPropios, conceptosGestion, cumpleanosMiembros] =
      await Promise.all([
        actividadesPromise,
        campamentosPromise,
        eventosPromise,
        cargosPropiosPromise,
        conceptosGestionPromise,
        cumpleanosMiembrosPromise,
      ]);

    const items: ItemCalendario[] = [];

    for (const act of actividades) {
      const inicioLocal = fechaIsoArgentinaHoy(act.fechaInicio);
      const finLocal = act.fechaFin ? fechaIsoArgentinaHoy(act.fechaFin) : inicioLocal;
      items.push({
        id: `actividad-${act.id}`,
        entidadId: act.id,
        origen: 'ACTIVIDAD',
        subtipo: act.tipo,
        titulo: act.titulo,
        descripcion: act.descripcion,
        fechaInicio: act.fechaInicio.toISOString(),
        fechaFin: act.fechaFin ? act.fechaFin.toISOString() : null,
        fechaInicioLocal: inicioLocal,
        fechaFinLocal: finLocal,
        todoElDia: act.todoElDia,
        lugar: act.lugar,
        unidadId: act.unidadId,
        unidadNombre: act.unidad?.nombre ?? null,
        destinatarioTipo: act.destinatarioTipo,
        rutaInterna: null,
        puedeEditar: this.puedeEditarActividad(alcanceEdicion, act.unidadId),
      });
    }

    for (const camp of campamentos) {
      const inicioLocal = isoDateColumn(camp.fechaInicio);
      const finLocal = isoDateColumn(camp.fechaFin);
      const nombresUnidades = camp.unidades.map((u) => u.unidad.nombre);
      const unidadNombre =
        camp.unidad?.nombre ??
        (nombresUnidades.length > 0 ? nombresUnidades.join(', ') : null);

      const solapaCampamento =
        camp.fechaInicio.getTime() <= hastaUtc.getTime() &&
        camp.fechaFin.getTime() >= desdeUtc.getTime();
      if (solapaCampamento) {
        items.push({
          id: `campamento-${camp.id}`,
          entidadId: camp.id,
          origen: 'CAMPAMENTO',
          subtipo: camp.estado,
          titulo: camp.titulo,
          descripcion: camp.descripcion,
          fechaInicio: `${inicioLocal}T00:00:00.000-03:00`,
          fechaFin: `${finLocal}T23:59:59.000-03:00`,
          fechaInicioLocal: inicioLocal,
          fechaFinLocal: finLocal,
          todoElDia: true,
          lugar: camp.lugar,
          unidadId: camp.unidadId,
          unidadNombre,
          destinatarioTipo: camp.destinatarioTipo,
          rutaInterna: '/campamentos',
          puedeEditar: false,
        });
      }

      if (
        camp.estado === EstadoCampamento.PUBLICADO &&
        camp.fechaLimiteConfirmacion &&
        camp.fechaLimiteConfirmacion.getTime() >= inicioRangoAr.getTime() &&
        camp.fechaLimiteConfirmacion.getTime() <= finRangoAr.getTime()
      ) {
        const limiteLocal = fechaIsoArgentinaHoy(camp.fechaLimiteConfirmacion);
        items.push({
          id: `campamento-limite-${camp.id}`,
          entidadId: camp.id,
          origen: 'CAMPAMENTO_LIMITE',
          subtipo: 'LIMITE_CONFIRMACION',
          titulo: `Límite confirmación: ${camp.titulo}`,
          descripcion: `Último plazo para confirmar asistencia al campamento en ${camp.lugar}.`,
          fechaInicio: `${limiteLocal}T00:00:00.000-03:00`,
          fechaFin: null,
          fechaInicioLocal: limiteLocal,
          fechaFinLocal: limiteLocal,
          todoElDia: true,
          lugar: camp.lugar,
          unidadId: camp.unidadId,
          unidadNombre,
          destinatarioTipo: camp.destinatarioTipo,
          rutaInterna: '/campamentos',
          puedeEditar: false,
        });
      }
    }

    for (const ev of eventos) {
      const inicioLocal = fechaIsoArgentinaHoy(ev.fechaEvento);
      const finLocal = ev.fechaFin ? fechaIsoArgentinaHoy(ev.fechaFin) : inicioLocal;
      items.push({
        id: `evento-${ev.id}`,
        entidadId: ev.id,
        origen: 'EVENTO',
        subtipo: ev.tipo,
        titulo: ev.titulo,
        descripcion: ev.descripcion,
        fechaInicio: ev.fechaEvento.toISOString(),
        fechaFin: ev.fechaFin ? ev.fechaFin.toISOString() : null,
        fechaInicioLocal: inicioLocal,
        fechaFinLocal: finLocal,
        todoElDia: false,
        lugar: ev.lugarEntrega,
        unidadId: ev.unidadId ?? null,
        unidadNombre: ev.unidad?.nombre ?? null,
        destinatarioTipo: DestinatarioAvisoTipo.TODOS,
        rutaInterna: `/eventos/${ev.id}`,
        puedeEditar: false,
      });
    }

    const conceptosYaIncluidos = new Set<number>();
    for (const cargo of cargosPropios) {
      if (!cargo.concepto.fechaVencimiento) continue;
      conceptosYaIncluidos.add(cargo.conceptoId);
      const fechaLocal = isoDateColumn(cargo.concepto.fechaVencimiento);
      const pendiente = Math.max(0, Number(cargo.montoFinal) - Number(cargo.montoPagado));
      items.push({
        id: `vencimiento-cargo-${cargo.id}`,
        entidadId: cargo.conceptoId,
        origen: 'VENCIMIENTO_CUOTA',
        subtipo: 'CUOTA_PROPIA',
        titulo: `Vence: ${cargo.concepto.nombre}`,
        descripcion:
          pendiente > 0
            ? `Saldo pendiente: $${pendiente.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
            : null,
        fechaInicio: `${fechaLocal}T00:00:00.000-03:00`,
        fechaFin: null,
        fechaInicioLocal: fechaLocal,
        fechaFinLocal: fechaLocal,
        todoElDia: true,
        lugar: null,
        unidadId: cargo.concepto.unidadId,
        unidadNombre: cargo.concepto.unidad?.nombre ?? null,
        destinatarioTipo: null,
        rutaInterna: '/mi-espacio?tab=cuotas',
        puedeEditar: false,
      });
    }

    for (const concepto of conceptosGestion) {
      if (!concepto.fechaVencimiento || conceptosYaIncluidos.has(concepto.id)) continue;
      const fechaLocal = isoDateColumn(concepto.fechaVencimiento);
      items.push({
        id: `vencimiento-concepto-${concepto.id}`,
        entidadId: concepto.id,
        origen: 'VENCIMIENTO_CUOTA',
        subtipo: 'CUOTA_GESTION',
        titulo: `Vencimiento: ${concepto.nombre}`,
        descripcion: 'Fecha de vencimiento configurada en Tesorería.',
        fechaInicio: `${fechaLocal}T00:00:00.000-03:00`,
        fechaFin: null,
        fechaInicioLocal: fechaLocal,
        fechaFinLocal: fechaLocal,
        todoElDia: true,
        lugar: null,
        unidadId: concepto.unidadId,
        unidadNombre: concepto.unidad?.nombre ?? null,
        destinatarioTipo: null,
        rutaInterna: '/tesoreria?sub=planes',
        puedeEditar: false,
      });
    }

    const anioDesde = Number(desde.slice(0, 4));
    const anioHasta = Number(hasta.slice(0, 4));
    for (const miembro of cumpleanosMiembros) {
      if (!miembro.fechaNacimiento) continue;
      const nacAnio = miembro.fechaNacimiento.getUTCFullYear();
      const nacMes = miembro.fechaNacimiento.getUTCMonth() + 1;
      const nacDia = miembro.fechaNacimiento.getUTCDate();

      const asigPrincipal =
        miembro.asignaciones.find((a) => a.esPrincipal) ??
        miembro.asignaciones.find((a) => a.unidad.tipo === TipoUnidad.SECCION_RAMA) ??
        miembro.asignaciones[0] ??
        null;
      const unidadIdsMiembro = miembro.asignaciones.map((a) => a.unidadId);
      const puedeVerExpediente =
        alcancePadron?.tipo === 'GLOBAL' ||
        (alcancePadron?.tipo === 'UNIDAD' &&
          unidadIdsMiembro.some((uid) => alcancePadron.unidadIds.includes(uid)));
      const enUnidadDeAlcance =
        alcance.tipo === 'GLOBAL' ||
        (alcance.tipo === 'UNIDAD' &&
          unidadIdsMiembro.some((uid) => alcance.unidadIds.includes(uid)));
      const mostrarEdad =
        enUnidadDeAlcance ||
        configCalendario.mostrarEdadAProtagonistas ||
        miembro.id === user.sub;

      for (let anio = anioDesde; anio <= anioHasta; anio++) {
        const diaEfectivo = nacMes === 2 && nacDia === 29 && !esAnioBisiesto(anio) ? 28 : nacDia;
        const cumpleIso = `${anio}-${String(nacMes).padStart(2, '0')}-${String(diaEfectivo).padStart(2, '0')}`;
        if (cumpleIso < desde || cumpleIso > hasta) continue;

        const edad = anio - nacAnio;
        const unidadNombre = asigPrincipal?.unidad.nombre ?? null;
        const partesDesc: string[] = [];
        if (mostrarEdad && edad > 0) {
          partesDesc.push(`Cumple ${edad} años`);
        }
        if (unidadNombre) {
          partesDesc.push(unidadNombre);
        }

        items.push({
          id: `cumpleanos-${miembro.id}-${anio}`,
          entidadId: miembro.id,
          origen: 'CUMPLEANOS',
          subtipo: 'CUMPLEANOS',
          titulo: `Cumpleaños de ${miembro.nombre} ${miembro.apellido}`.trim(),
          descripcion: partesDesc.length > 0 ? partesDesc.join(' · ') : null,
          fechaInicio: `${cumpleIso}T00:00:00.000-03:00`,
          fechaFin: `${cumpleIso}T23:59:59.000-03:00`,
          fechaInicioLocal: cumpleIso,
          fechaFinLocal: cumpleIso,
          todoElDia: true,
          lugar: null,
          unidadId: asigPrincipal?.unidadId ?? null,
          unidadNombre,
          destinatarioTipo: null,
          rutaInterna: puedeVerExpediente ? `/miembros/${miembro.id}` : null,
          puedeEditar: false,
        });
      }
    }

    items.sort(
      (a, b) =>
        a.fechaInicioLocal.localeCompare(b.fechaInicioLocal) ||
        a.fechaInicio.localeCompare(b.fechaInicio) ||
        a.titulo.localeCompare(b.titulo, 'es'),
    );

    return { desde, hasta, items };
  }

  async crearActividad(
    user: AuthUser,
    alcance: AlcanceAcceso,
    dto: CrearActividadCalendarioDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para crear actividades en el calendario');
    }

    let unidadId: number | null = dto.unidadId ?? null;
    if (alcance.tipo === 'UNIDAD') {
      if (unidadId === null) {
        if (alcance.unidadIds.length === 1) {
          unidadId = alcance.unidadIds[0];
        } else {
          throw new ForbiddenException(
            'Solo jefatura con alcance global puede crear actividades para todo el grupo; elegí una de tus unidades.',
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

    if (dto.notificarAviso) {
      // Avisar a los destinatarios es mandar un aviso (con push): exige poder enviar avisos a ellos.
      const alcanceAvisos = resolverAlcance(user, 'avisos.editar');
      const puedeAvisar =
        alcanceAvisos !== null &&
        (alcanceAvisos.tipo === 'GLOBAL' ||
          (alcanceAvisos.tipo === 'UNIDAD' && unidadId !== null && alcanceAvisos.unidadIds.includes(unidadId)));
      if (!puedeAvisar) {
        throw new ForbiddenException('No tenés permiso para enviar avisos a los destinatarios de esta actividad');
      }
    }

    const todoElDia = Boolean(dto.todoElDia);
    const fechaInicio = parsearFechaActividad(dto.fechaInicio, todoElDia, false);
    const fechaFin = dto.fechaFin
      ? parsearFechaActividad(dto.fechaFin, todoElDia, true)
      : null;

    if (fechaFin && fechaFin.getTime() < fechaInicio.getTime()) {
      throw new BadRequestException('La fecha de fin no puede ser anterior a la fecha de inicio');
    }

    const creada = await this.prisma.actividadCalendario.create({
      data: {
        titulo: dto.titulo,
        descripcion: dto.descripcion?.trim() || null,
        tipo: dto.tipo ?? TipoActividadCalendario.REUNION_ESPECIAL,
        fechaInicio,
        fechaFin,
        todoElDia,
        lugar: dto.lugar?.trim() || null,
        unidadId,
        destinatarioTipo: dto.destinatarioTipo ?? DestinatarioAvisoTipo.TODOS,
        creadoPorUsuarioId: user.sub,
      },
      include: {
        unidad: { select: { id: true, nombre: true } },
      },
    });
    if (dto.notificarAviso) await this.avisarActividadNueva(user, creada);
    return creada;
  }

  /** Aviso a los destinatarios de una actividad recién creada (menos quien la creó). */
  private async avisarActividadNueva(
    user: AuthUser,
    act: {
      titulo: string;
      descripcion: string | null;
      fechaInicio: Date;
      todoElDia: boolean;
      lugar: string | null;
      unidadId: number | null;
      destinatarioTipo: DestinatarioAvisoTipo;
    },
  ) {
    if (!this.avisos) return;
    const lineas = [
      `Cuándo: ${describirFechaArgentina(act.fechaInicio, !act.todoElDia)}`,
      ...(act.lugar ? [`Dónde: ${act.lugar}`] : []),
      ...(act.descripcion ? ['', act.descripcion.slice(0, 1000)] : []),
      '',
      'Mirala en el Calendario de la app.',
    ];
    try {
      await this.avisos.crearDelSistema({
        titulo: `Nueva actividad: ${act.titulo}`.slice(0, 150),
        mensaje: lineas.join('\n'),
        prioridad: 'NORMAL',
        destinatarioTipo: act.destinatarioTipo,
        unidadId: act.unidadId,
        excepcionesIds: [user.sub],
        enviarPush: true,
        enviarEmail: false,
      });
    } catch (err) {
      this.logger.warn(`No se pudo avisar la actividad "${act.titulo}": ${(err as Error).message}`);
    }
  }

  async editarActividad(
    alcance: AlcanceAcceso,
    id: number,
    dto: EditarActividadCalendarioDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para editar actividades');
    }

    const existente = await this.prisma.actividadCalendario.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundException('Actividad no encontrada');
    }

    if (alcance.tipo === 'UNIDAD') {
      if (existente.unidadId === null) {
        throw new ForbiddenException('Solo alcance global puede editar actividades de todo el grupo');
      }
      assertUnidadEnAlcance(alcance, existente.unidadId);
    }

    let unidadId = existente.unidadId;
    if (dto.unidadId !== undefined) {
      if (alcance.tipo === 'UNIDAD') {
        if (dto.unidadId === null) {
          throw new ForbiddenException('Solo alcance global puede asignar una actividad a todo el grupo');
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

    const todoElDia = dto.todoElDia ?? existente.todoElDia;
    const fechaInicio = dto.fechaInicio
      ? parsearFechaActividad(dto.fechaInicio, todoElDia, false)
      : existente.fechaInicio;
    const fechaFin =
      dto.fechaFin === null
        ? null
        : dto.fechaFin !== undefined
          ? parsearFechaActividad(dto.fechaFin, todoElDia, true)
          : existente.fechaFin;

    if (fechaFin && fechaFin.getTime() < fechaInicio.getTime()) {
      throw new BadRequestException('La fecha de fin no puede ser anterior a la fecha de inicio');
    }

    return this.prisma.actividadCalendario.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
        ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
        fechaInicio,
        fechaFin,
        todoElDia,
        ...(dto.lugar !== undefined ? { lugar: dto.lugar?.trim() || null } : {}),
        unidadId,
        ...(dto.destinatarioTipo !== undefined ? { destinatarioTipo: dto.destinatarioTipo } : {}),
      },
      include: {
        unidad: { select: { id: true, nombre: true } },
      },
    });
  }

  async eliminarActividad(alcance: AlcanceAcceso, id: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para eliminar actividades');
    }
    const existente = await this.prisma.actividadCalendario.findUnique({ where: { id } });
    if (!existente) {
      throw new NotFoundException('Actividad no encontrada');
    }
    if (alcance.tipo === 'UNIDAD') {
      if (existente.unidadId === null) {
        throw new ForbiddenException('Solo alcance global puede eliminar actividades de todo el grupo');
      }
      assertUnidadEnAlcance(alcance, existente.unidadId);
    }

    await this.prisma.actividadCalendario.delete({ where: { id } });
    return { id, eliminada: true };
  }

  // ---------------- Configuración global de cumpleaños ----------------

  async obtenerConfiguracion(): Promise<ConfiguracionCalendarioDto> {
    return this.obtenerConfiguracionInterna();
  }

  async actualizarConfiguracion(
    alcance: AlcanceAcceso,
    dto: ActualizarConfiguracionCalendarioDto,
  ): Promise<ConfiguracionCalendarioDto> {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException(
        'Solo usuarios con alcance global pueden configurar el calendario del grupo',
      );
    }

    const actual = await this.obtenerConfiguracionInterna();
    const datos: ConfiguracionCalendarioDto = {
      alcanceCumpleanosProtagonistas:
        dto.alcanceCumpleanosProtagonistas ?? actual.alcanceCumpleanosProtagonistas,
      alcanceCumpleanosEducadores:
        dto.alcanceCumpleanosEducadores ?? actual.alcanceCumpleanosEducadores,
      alcanceCumpleanosGlobales:
        dto.alcanceCumpleanosGlobales ?? actual.alcanceCumpleanosGlobales,
      mostrarEdadAProtagonistas:
        dto.mostrarEdadAProtagonistas ?? actual.mostrarEdadAProtagonistas,
    };

    const guardada = await this.prisma.configuracionCalendario.upsert({
      where: { id: 1 },
      create: { id: 1, ...datos },
      update: datos,
    });

    return {
      alcanceCumpleanosProtagonistas: guardada.alcanceCumpleanosProtagonistas,
      alcanceCumpleanosEducadores: guardada.alcanceCumpleanosEducadores,
      alcanceCumpleanosGlobales: guardada.alcanceCumpleanosGlobales,
      mostrarEdadAProtagonistas: guardada.mostrarEdadAProtagonistas,
    };
  }

  // ---------------- Preferencia personal de cumpleaños ----------------

  async obtenerPreferenciaCumpleanos(
    user: AuthUser,
    alcance: AlcanceAcceso,
  ): Promise<PreferenciaCumpleanosUsuarioDto> {
    const [config, prefRaw, todasUnidades] = await Promise.all([
      this.obtenerConfiguracionInterna(),
      this.obtenerPreferenciaCumpleanosRaw(user.sub),
      this.listarUnidadesActivasCumpleanos(),
    ]);
    const modoPorDefecto = this.resolverAlcanceCumpleanos(alcance, config);

    let unidadesDisponibles = todasUnidades;
    if (alcance.tipo !== 'GLOBAL') {
      const tope =
        alcance.tipo === 'UNIDAD'
          ? config.alcanceCumpleanosEducadores
          : config.alcanceCumpleanosProtagonistas;
      if (tope === AlcanceCumpleanosCalendario.NADIE || tope === AlcanceCumpleanosCalendario.PROPIO) {
        unidadesDisponibles = [];
      } else if (tope === AlcanceCumpleanosCalendario.UNIDAD) {
        const permitidas =
          alcance.tipo === 'UNIDAD'
            ? new Set(alcance.unidadIds)
            : new Set(user.asignaciones.map((a) => a.unidadId));
        unidadesDisponibles = todasUnidades.filter((u) => permitidas.has(u.id));
      }
    }

    const idsActivos = new Set(todasUnidades.map((u) => u.id));
    const unidadIds = prefRaw.unidadIds.filter((id) => idsActivos.size === 0 || idsActivos.has(id));
    const efectivo = this.resolverPreferenciaCumpleanosEfectiva(
      alcance,
      config,
      { modo: prefRaw.modo, unidadIds },
      user,
    );

    return {
      modo: prefRaw.modo,
      modoEfectivo: efectivo.modo,
      modoPorDefecto,
      unidadIds,
      unidadesDisponibles,
    };
  }

  async actualizarPreferenciaCumpleanos(
    user: AuthUser,
    alcance: AlcanceAcceso,
    dto: ActualizarPreferenciaCumpleanosDto,
  ): Promise<PreferenciaCumpleanosUsuarioDto> {
    const [config, unidadesDisponibles] = await Promise.all([
      this.obtenerConfiguracionInterna(),
      this.listarUnidadesActivasCumpleanos(),
    ]);

    let unidadIdsFinales: number[] = [];
    if (dto.modo === ModoCumpleanosUsuario.SECCIONES) {
      const solicitados = Array.from(new Set(dto.unidadIds ?? []));
      if (solicitados.length === 0) {
        throw new BadRequestException('Elegí al menos una sección para ver sus cumpleaños');
      }
      if (unidadesDisponibles.length > 0) {
        const activasSet = new Set(unidadesDisponibles.map((u) => u.id));
        const invalidas = solicitados.filter((id) => !activasSet.has(id));
        if (invalidas.length > 0) {
          throw new BadRequestException(
            'Alguna de las secciones seleccionadas no existe o está inactiva',
          );
        }
      }
      unidadIdsFinales = solicitados;
    }

    await this.prisma.usuario.update({
      where: { id: user.sub },
      data: {
        calendarioCumpleanosModo: dto.modo,
        calendarioCumpleanosUnidadIds:
          dto.modo === ModoCumpleanosUsuario.SECCIONES ? unidadIdsFinales : Prisma.DbNull,
      },
    });

    const modoPorDefecto = this.resolverAlcanceCumpleanos(alcance, config);
    const efectivo = this.resolverPreferenciaCumpleanosEfectiva(
      alcance,
      config,
      { modo: dto.modo, unidadIds: unidadIdsFinales },
      user,
    );

    return {
      modo: dto.modo,
      modoEfectivo: efectivo.modo,
      modoPorDefecto,
      unidadIds: unidadIdsFinales,
      unidadesDisponibles,
    };
  }

  // ---------------- Suscripción iCal / Google Calendar ----------------

  private async metaSuscripcionUsuario(
    user: AuthUser,
    alcance: AlcanceAcceso,
    rawOrigenes: unknown,
    prefCumpleanos: PreferenciaCumpleanosRaw,
  ) {
    const config = await this.obtenerConfiguracionInterna();
    const cumpleanosEfectivo = this.resolverPreferenciaCumpleanosEfectiva(
      alcance,
      config,
      prefCumpleanos,
      user,
    );
    const puedeVerCumpleanos = cumpleanosEfectivo.modo !== ModoCumpleanosUsuario.NADIE;
    const puedeVerEventos = resolverAlcance(user, 'eventos.ver') !== null;
    const puedeVerVencimientos = true;
    return {
      categorias: normalizarCategoriasFeed(rawOrigenes),
      puedeVerCumpleanos,
      puedeVerEventos,
      puedeVerVencimientos,
    };
  }

  async obtenerSuscripcion(
    user: AuthUser,
    alcance: AlcanceAcceso,
  ): Promise<EstadoSuscripcionCalendario> {
    const u = await this.prisma.usuario.findUnique({
      where: { id: user.sub },
      select: {
        activo: true,
        calendarioFeedToken: true,
        calendarioFeedOrigenes: true,
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
    if (!u || !u.activo) {
      throw new NotFoundException('Usuario no encontrado');
    }
    const meta = await this.metaSuscripcionUsuario(user, alcance, u.calendarioFeedOrigenes, {
      modo: u.calendarioCumpleanosModo ?? null,
      unidadIds: normalizarUnidadIdsCumpleanos(u.calendarioCumpleanosUnidadIds),
    });
    if (!u.calendarioFeedToken) {
      return { activo: false, url: null, urlWebcal: null, urlGoogleCalendar: null, ...meta };
    }
    return construirUrlsSuscripcion(u.calendarioFeedToken, meta);
  }

  async activarSuscripcion(
    user: AuthUser,
    alcance: AlcanceAcceso,
    opts: { regenerar?: boolean; categorias?: readonly CategoriaFeedCalendario[] } = {},
  ): Promise<EstadoSuscripcionCalendario> {
    const u = await this.prisma.usuario.findUnique({
      where: { id: user.sub },
      select: {
        activo: true,
        calendarioFeedToken: true,
        calendarioFeedOrigenes: true,
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
    if (!u || !u.activo) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const categoriasFinales = opts.categorias
      ? normalizarCategoriasFeed(opts.categorias)
      : normalizarCategoriasFeed(u.calendarioFeedOrigenes);
    const meta = await this.metaSuscripcionUsuario(user, alcance, categoriasFinales, {
      modo: u.calendarioCumpleanosModo ?? null,
      unidadIds: normalizarUnidadIdsCumpleanos(u.calendarioCumpleanosUnidadIds),
    });

    if (u.calendarioFeedToken && !opts.regenerar) {
      if (opts.categorias) {
        await this.prisma.usuario.update({
          where: { id: user.sub },
          data: { calendarioFeedOrigenes: categoriasFinales },
        });
      }
      return construirUrlsSuscripcion(u.calendarioFeedToken, meta);
    }

    const nuevoToken = randomBytes(32).toString('base64url');
    await this.prisma.usuario.update({
      where: { id: user.sub },
      data: {
        calendarioFeedToken: nuevoToken,
        calendarioFeedOrigenes: categoriasFinales,
      },
    });
    return construirUrlsSuscripcion(nuevoToken, meta);
  }

  async actualizarCategoriasSuscripcion(
    user: AuthUser,
    alcance: AlcanceAcceso,
    categorias: readonly CategoriaFeedCalendario[],
  ): Promise<EstadoSuscripcionCalendario> {
    const u = await this.prisma.usuario.findUnique({
      where: { id: user.sub },
      select: {
        activo: true,
        calendarioFeedToken: true,
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
    if (!u || !u.activo) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const categoriasFinales = normalizarCategoriasFeed(categorias);
    await this.prisma.usuario.update({
      where: { id: user.sub },
      data: { calendarioFeedOrigenes: categoriasFinales },
    });

    const meta = await this.metaSuscripcionUsuario(user, alcance, categoriasFinales, {
      modo: u.calendarioCumpleanosModo ?? null,
      unidadIds: normalizarUnidadIdsCumpleanos(u.calendarioCumpleanosUnidadIds),
    });
    if (!u.calendarioFeedToken) {
      return { activo: false, url: null, urlWebcal: null, urlGoogleCalendar: null, ...meta };
    }
    return construirUrlsSuscripcion(u.calendarioFeedToken, meta);
  }

  async revocarSuscripcion(
    user: AuthUser,
    alcance: AlcanceAcceso,
  ): Promise<EstadoSuscripcionCalendario> {
    const actualizado = await this.prisma.usuario.update({
      where: { id: user.sub },
      data: { calendarioFeedToken: null },
      select: {
        calendarioFeedOrigenes: true,
        calendarioCumpleanosModo: true,
        calendarioCumpleanosUnidadIds: true,
      },
    });
    const meta = await this.metaSuscripcionUsuario(
      user,
      alcance,
      actualizado?.calendarioFeedOrigenes,
      {
        modo: actualizado?.calendarioCumpleanosModo ?? null,
        unidadIds: normalizarUnidadIdsCumpleanos(actualizado?.calendarioCumpleanosUnidadIds),
      },
    );
    return { activo: false, url: null, urlWebcal: null, urlGoogleCalendar: null, ...meta };
  }

  async generarFeedIcsPorToken(rawToken: string): Promise<string> {
    const token = rawToken.replace(/\.ics$/i, '').trim();
    if (!FEED_TOKEN_REGEX.test(token)) {
      throw new NotFoundException('Calendario no encontrado');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { calendarioFeedToken: token },
      include: {
        asignaciones: {
          where: { activo: true },
          include: {
            unidad: true,
            rol: { include: { permisos: { include: { permiso: true } } } },
          },
        },
      },
    });
    if (!usuario || !usuario.activo) {
      throw new NotFoundException('Calendario no encontrado');
    }

    const asignaciones: AsignacionToken[] = usuario.asignaciones
      .filter((a) => a.unidad.activa && a.rol.activo !== false)
      .map((a) => {
        const permisos = a.rol.permisos.map((rp) => rp.permiso.clave);
        const permisosAlcance = Object.fromEntries(
          a.rol.permisos.map((rp) => [
            rp.permiso.clave,
            (rp as { alcance?: AlcanceRol | null }).alcance ?? a.rol.alcancePorDefecto,
          ]),
        ) as Record<string, AlcanceRol>;
        return {
          unidadId: a.unidadId,
          unidadNombre: a.unidad.nombre,
          rolId: a.rol.id,
          rol: a.rol.nombre,
          tipoMiembro: usuario.tipoMiembro ?? a.rol.tipoMiembro ?? 'EDUCADOR',
          requiereRama: a.rol.requiereRama ?? true,
          tipoUnidad: a.rol.tipoUnidad,
          alcance: a.rol.alcancePorDefecto,
          permisos,
          permisosAlcance,
        };
      });

    // El feed es público (solo el token): responde lo mismo que respondería la app. Sin
    // asignaciones vigentes, o con la clave inicial todavía sin cambiar, la app no deja entrar;
    // el feed tampoco entrega datos.
    if (asignaciones.length === 0 || usuario.requiereCambioClave) {
      throw new NotFoundException('Calendario no encontrado');
    }

    const authUser: AuthUser = {
      sub: usuario.id,
      dni: usuario.dni,
      requiereCambioClave: usuario.requiereCambioClave,
      asignaciones,
    };

    const alcance: AlcanceAcceso = resolverAlcance(authUser, 'calendario.ver') ?? {
      tipo: 'PROPIO',
      usuarioId: usuario.id,
    };

    const categorias = new Set<CategoriaFeedCalendario>(
      normalizarCategoriasFeed(usuario.calendarioFeedOrigenes),
    );
    const hoy = fechaIsoArgentinaHoy();
    const desde = sumarDiasFechaIso(hoy, -30);
    const hasta = sumarDiasFechaIso(hoy, 365);

    const { items } = await this.listarUnificado(
      authUser,
      alcance,
      {
        desde,
        hasta,
        incluirVencimientos: categorias.has('VENCIMIENTO_CUOTA'),
        incluirCumpleanos: categorias.has('CUMPLEANOS'),
      },
      {
        modo: usuario.calendarioCumpleanosModo ?? null,
        unidadIds: normalizarUnidadIdsCumpleanos(usuario.calendarioCumpleanosUnidadIds),
      },
    );

    // El feed lo lee un calendario externo (Google, Apple): no lleva montos de deuda.
    const filtrados = items
      .filter((item) => origenPerteneceACategorias(item.origen, categorias))
      .map((item) =>
        item.origen === 'VENCIMIENTO_CUOTA' && item.descripcion
          ? { ...item, descripcion: 'Mirá el monto y tus recibos en la app.' }
          : item,
      );
    return construirFeedIcs(filtrados, 'Grupo Scout Juan XXIII');
  }
}
