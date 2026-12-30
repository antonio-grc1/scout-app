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
  EstadoEntregaInsignia,
  EstadoMetaRover,
  EstadoProgresoMiembro,
  type Prisma,
  TipoUnidad,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import {
  alcanceSobreMiembros,
  assertUnidadEnAlcance,
  esAdultoResponsableDeProtagonista,
  filtroUsuariosPorAlcance,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { hoyUtc, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  esCartaValida,
  esDesafioValido,
  type MazoCartas,
} from './cartas-exploracion.catalogo.js';
import type {
  ActualizarAccionPropiaCartaDto,
  ActualizarCartaMiembroDto,
  ActualizarDesafioCartaDto,
  ActualizarExperienciaRamaDto,
  ActualizarHitoLoteDto,
  ActualizarInsigniaMiembroDto,
  ActualizarMetaPlanPersonalDto,
  ActualizarPlanPersonalRoverDto,
  ActualizarProgresoMiembroDto,
  CrearAccionPropiaCartaDto,
  CrearEtapaProgresionDto,
  CrearExperienciaRamaDto,
  CrearHitoProgresionDto,
  CrearInsigniaMiembroDto,
  CrearInsigniasLoteDto,
  CrearMetaPlanPersonalDto,
  EditarEtapaProgresionDto,
  EditarHitoProgresionDto,
  EntregarInsigniasLoteDto,
  ListarCatalogoProgresionQueryDto,
  ListarExperienciasQueryDto,
  PanelProgresionQueryDto,
} from './progresion.dto.js';

function mazoDeRamaNombre(ramaNombre: string): MazoCartas | null {
  const n = ramaNombre.toLowerCase();
  if (n.includes('lobat') || n.includes('manada')) return 'LOBATOS';
  if (n.includes('scout')) return 'SCOUT';
  if (n.includes('caminant')) return 'CAMINANTES';
  return null;
}

function ramaExperienciaDeNombre(ramaNombre: string): 'CAMINANTES' | 'ROVERS' | null {
  const n = ramaNombre.toLowerCase();
  if (n.includes('caminant')) return 'CAMINANTES';
  if (n.includes('rover')) return 'ROVERS';
  return null;
}

function parsearFechaOpcional(valor: string | null | undefined): Date | null | undefined {
  if (valor === undefined) return undefined;
  if (valor === null || valor.trim() === '') return null;
  const { anio, mes, dia } = validarFechaCalendarioIso(valor);
  return new Date(Date.UTC(anio, mes - 1, dia));
}

function fmtFecha(fecha: Date | null | undefined): string | null {
  return fecha ? fecha.toISOString().slice(0, 10) : null;
}

@Injectable()
export class ProgresionService {
  private readonly logger = new Logger(ProgresionService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  /** Felicita al miembro por un logro que registró otra persona. Si falla, el registro igual queda. */
  private async avisarLogro(actor: AuthUser, usuarioId: number, titulo: string, mensaje: string) {
    if (!this.avisos || actor.sub === usuarioId) return;
    try {
      await this.avisos.crearDelSistema({
        titulo: titulo.slice(0, 150),
        mensaje,
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: [usuarioId],
        enviarPush: true,
        enviarEmail: false,
      });
    } catch (err) {
      this.logger.warn(`No se pudo avisar el logro al miembro #${usuarioId}: ${(err as Error).message}`);
    }
  }

  private async assertPuedeGestionarRama(alcance: AlcanceAcceso, ramaId: number): Promise<void> {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permiso para administrar el catálogo de progresión');
    }
    if (alcance.tipo === 'GLOBAL') return;

    const unidadEnRama = await this.prisma.unidadOrganizativa.findFirst({
      where: { id: { in: alcance.unidadIds }, ramaId },
      select: { id: true },
    });
    if (!unidadEnRama) {
      throw new ForbiddenException('Solo podés administrar etapas e hitos de tu propia rama');
    }
  }

  /** El miembro debe estar en el alcance del módulo y, además, en el padrón visible del actor. */
  private assertMiembroEnAlcance(
    actor: AuthUser,
    alcanceModulo: AlcanceAcceso,
    unidadesMiembro: readonly number[],
  ): void {
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    if (alcance.tipo === 'GLOBAL') return;
    if (alcance.tipo === 'UNIDAD') {
      if (unidadesMiembro.some((id) => alcance.unidadIds.includes(id))) return;
    }
    throw new ForbiddenException('Este miembro está fuera de tu alcance');
  }

  // ---------------- Panel de Rama para Educadores ----------------

  async obtenerPanelRama(actor: AuthUser, alcanceModulo: AlcanceAcceso, q: PanelProgresionQueryDto) {
    // El panel lista protagonistas: solo los de secciones que el actor también ve en el padrón.
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('El panel de progresión por rama es solo para educadores');
    }
    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
    }

    const unidadesDb = await this.prisma.unidadOrganizativa.findMany({
      where: {
        tipo: TipoUnidad.SECCION_RAMA,
        activa: true,
        ramaId: { not: null },
        ...(alcance.tipo === 'UNIDAD' ? { id: { in: alcance.unidadIds } } : {}),
      },
      orderBy: [{ rama: { ordenProgresion: 'asc' } }, { nombre: 'asc' }],
      select: {
        id: true,
        nombre: true,
        ramaId: true,
        rama: { select: { id: true, nombre: true, ordenProgresion: true } },
      },
    });

    const unidades = unidadesDb
      .filter((u) => u.rama !== null)
      .map((u) => ({
        id: u.id,
        nombre: u.nombre,
        ramaId: u.rama!.id,
        ramaNombre: u.rama!.nombre,
      }));

    const targetUnitIds = q.unidadId
      ? unidades.filter((u) => u.id === q.unidadId).map((u) => u.id)
      : unidades.map((u) => u.id);

    const alcanceEdicion = resolverAlcance(actor, 'progresion.editar');
    const puedeEditarCatalogo = Boolean(alcanceEdicion && alcanceEdicion.tipo !== 'PROPIO');

    if (targetUnitIds.length === 0) {
      return { unidades, miembros: [], puedeEditarCatalogo };
    }

    const asignaciones = await this.prisma.asignacionMiembro.findMany({
      where: {
        activo: true,
        unidadId: { in: targetUnitIds },
        usuario: { activo: true },
      },
      orderBy: [{ esPrincipal: 'desc' }, { fechaInicio: 'desc' }, { id: 'asc' }],
      select: {
        esPrincipal: true,
        unidadId: true,
        usuario: {
          select: { id: true, nombre: true, apellido: true, dni: true, tipoMiembro: true },
        },
        rol: { select: { tipoMiembro: true, alcancePorDefecto: true } },
      },
    });

    const unidadPorId = new Map(unidades.map((u) => [u.id, u]));
    // Si una persona tiene rol educador en esa sección, no la listamos como protagonista ahí
    const educadoresEnSeccion = new Set<string>();
    for (const a of asignaciones) {
      const esEducadorEnUnidad =
        a.rol?.tipoMiembro === 'EDUCADOR' ||
        (!a.rol?.tipoMiembro && a.rol?.alcancePorDefecto !== 'PROPIO');
      if (esEducadorEnUnidad) {
        educadoresEnSeccion.add(`${a.usuario.id}:${a.unidadId}`);
      }
    }

    const miembrosMap = new Map<
      number,
      {
        usuarioId: number;
        nombre: string;
        apellido: string;
        dni: string;
        unidadId: number;
        unidadNombre: string;
        ramaId: number;
        ramaNombre: string;
      }
    >();

    for (const a of asignaciones) {
      if (educadoresEnSeccion.has(`${a.usuario.id}:${a.unidadId}`)) continue;
      if (miembrosMap.has(a.usuario.id)) continue;
      const u = unidadPorId.get(a.unidadId);
      if (!u) continue;
      miembrosMap.set(a.usuario.id, {
        usuarioId: a.usuario.id,
        nombre: a.usuario.nombre,
        apellido: a.usuario.apellido,
        dni: a.usuario.dni,
        unidadId: u.id,
        unidadNombre: u.nombre,
        ramaId: u.ramaId,
        ramaNombre: u.ramaNombre,
      });
    }

    const miembrosBase = [...miembrosMap.values()].sort(
      (a, b) =>
        a.apellido.localeCompare(b.apellido, 'es') || a.nombre.localeCompare(b.nombre, 'es'),
    );

    if (miembrosBase.length === 0) {
      return { unidades, miembros: [], puedeEditarCatalogo };
    }

    const usuarioIds = miembrosBase.map((m) => m.usuarioId);
    const ramaIds = [...new Set(miembrosBase.map((m) => m.ramaId))];

    const [
      hitosActivos,
      progresosLogrados,
      cartasElegidasDb,
      desafiosCumplidosDb,
      accionesPropiasDb,
      planesRoverDb,
      metasRoverDb,
      experienciasDb,
      insigniasDb,
    ] = await Promise.all([
      this.prisma.hitoProgresion.findMany({
        where: { activo: true, etapa: { activa: true, ramaId: { in: ramaIds } } },
        select: { id: true, etapa: { select: { ramaId: true } } },
      }),
      this.prisma.progresoMiembro.findMany({
        // Mismo criterio que el denominador (hitos y etapas activos): si no, los logros en hitos
        // archivados se sumaban y el porcentaje pasaba de 100%.
        where: {
          usuarioId: { in: usuarioIds },
          estado: EstadoProgresoMiembro.LOGRADO,
          hito: { activo: true, etapa: { activa: true } },
        },
        select: { usuarioId: true, hito: { select: { etapa: { select: { ramaId: true } } } } },
      }),
      this.prisma.cartaExploracionMiembro.findMany({
        where: { usuarioId: { in: usuarioIds }, elegida: true },
        select: { usuarioId: true, mazo: true },
      }),
      this.prisma.progresoDesafioCarta.findMany({
        where: { usuarioId: { in: usuarioIds }, cumplidoPorMiembro: true },
        select: { usuarioId: true, mazo: true, validadoPorId: true },
      }),
      this.prisma.accionPropiaCarta.findMany({
        where: { usuarioId: { in: usuarioIds }, cumplidoPorMiembro: true },
        select: { usuarioId: true, mazo: true, validadoPorId: true },
      }),
      this.prisma.planPersonalRover.findMany({
        where: { usuarioId: { in: usuarioIds } },
        select: { usuarioId: true, etapaActual: true },
      }),
      this.prisma.metaPlanPersonal.findMany({
        where: { usuarioId: { in: usuarioIds } },
        select: { usuarioId: true, estado: true, validadoPorId: true },
      }),
      this.prisma.experienciaRamaMiembro.findMany({
        where: { usuarioId: { in: usuarioIds } },
        select: {
          usuarioId: true,
          ramaCodigo: true,
          tipo: true,
          campoAccion: true,
          validadoPorId: true,
        },
      }),
      this.prisma.insigniaMiembro.findMany({
        where: { usuarioId: { in: usuarioIds } },
        select: { usuarioId: true },
      }),
    ]);

    const hitosPorRama = new Map<number, number>();
    for (const h of hitosActivos) {
      hitosPorRama.set(h.etapa.ramaId, (hitosPorRama.get(h.etapa.ramaId) ?? 0) + 1);
    }

    const logradosPorUsuarioRama = new Map<string, number>();
    for (const p of progresosLogrados) {
      const k = `${p.usuarioId}:${p.hito.etapa.ramaId}`;
      logradosPorUsuarioRama.set(k, (logradosPorUsuarioRama.get(k) ?? 0) + 1);
    }

    const elegidasPorUsuarioMazo = new Map<string, number>();
    for (const c of cartasElegidasDb) {
      const k = `${c.usuarioId}:${c.mazo}`;
      elegidasPorUsuarioMazo.set(k, (elegidasPorUsuarioMazo.get(k) ?? 0) + 1);
    }

    const desafiosPorUsuarioMazo = new Map<
      string,
      { cumplidos: number; validados: number; pendientes: number }
    >();
    const sumarDesafio = (usuarioId: number, mazo: string, validado: boolean) => {
      const k = `${usuarioId}:${mazo}`;
      const acc = desafiosPorUsuarioMazo.get(k) ?? { cumplidos: 0, validados: 0, pendientes: 0 };
      acc.cumplidos++;
      if (validado) acc.validados++;
      else acc.pendientes++;
      desafiosPorUsuarioMazo.set(k, acc);
    };
    for (const d of desafiosCumplidosDb) {
      sumarDesafio(d.usuarioId, d.mazo, Boolean(d.validadoPorId));
    }
    for (const a of accionesPropiasDb) {
      sumarDesafio(a.usuarioId, a.mazo, Boolean(a.validadoPorId));
    }

    const etapaRoverPorUsuario = new Map(planesRoverDb.map((p) => [p.usuarioId, p.etapaActual]));
    const metasPorUsuario = new Map<number, { total: number; logradas: number; sinAcompanar: number }>();
    for (const m of metasRoverDb) {
      const acc = metasPorUsuario.get(m.usuarioId) ?? { total: 0, logradas: 0, sinAcompanar: 0 };
      acc.total++;
      if (m.estado === EstadoMetaRover.LOGRADA) {
        acc.logradas++;
        if (!m.validadoPorId) acc.sinAcompanar++;
      }
      metasPorUsuario.set(m.usuarioId, acc);
    }

    const camposPorUsuarioRama = new Map<string, Set<string>>();
    const expPendientesPorUsuarioRama = new Map<string, number>();
    for (const e of experienciasDb) {
      const k = `${e.usuarioId}:${e.ramaCodigo}`;
      if (e.tipo === 'PROYECTO' && e.campoAccion) {
        const set = camposPorUsuarioRama.get(k) ?? new Set<string>();
        set.add(e.campoAccion);
        camposPorUsuarioRama.set(k, set);
      }
      if (!e.validadoPorId) {
        expPendientesPorUsuarioRama.set(k, (expPendientesPorUsuarioRama.get(k) ?? 0) + 1);
      }
    }

    const insigniasPorUsuario = new Map<number, number>();
    for (const i of insigniasDb) {
      insigniasPorUsuario.set(i.usuarioId, (insigniasPorUsuario.get(i.usuarioId) ?? 0) + 1);
    }

    const miembros = miembrosBase.map((m) => {
      const hitosTotal = hitosPorRama.get(m.ramaId) ?? 0;
      const hitosLogrados = logradosPorUsuarioRama.get(`${m.usuarioId}:${m.ramaId}`) ?? 0;
      const porcentajeHitos = hitosTotal > 0 ? Math.round((hitosLogrados / hitosTotal) * 100) : 0;

      const mazo = mazoDeRamaNombre(m.ramaNombre);
      const ramaExp = ramaExperienciaDeNombre(m.ramaNombre);
      const cartasElegidas = mazo ? (elegidasPorUsuarioMazo.get(`${m.usuarioId}:${mazo}`) ?? 0) : 0;
      const des = mazo
        ? (desafiosPorUsuarioMazo.get(`${m.usuarioId}:${mazo}`) ?? {
            cumplidos: 0,
            validados: 0,
            pendientes: 0,
          })
        : { cumplidos: 0, validados: 0, pendientes: 0 };

      const metas = metasPorUsuario.get(m.usuarioId) ?? { total: 0, logradas: 0, sinAcompanar: 0 };
      const camposCubiertos = ramaExp
        ? (camposPorUsuarioRama.get(`${m.usuarioId}:${ramaExp}`)?.size ?? 0)
        : 0;
      const expPendientes = ramaExp
        ? (expPendientesPorUsuarioRama.get(`${m.usuarioId}:${ramaExp}`) ?? 0)
        : 0;

      const pendientesValidar =
        des.pendientes +
        expPendientes +
        (ramaExp === 'ROVERS' ? metas.sinAcompanar : 0);

      return {
        ...m,
        hitosTotal,
        hitosLogrados,
        porcentajeHitos,
        cartasElegidas,
        desafiosCumplidos: des.cumplidos,
        desafiosValidados: des.validados,
        pendientesValidar,
        etapaRoverActual: ramaExp === 'ROVERS' ? (etapaRoverPorUsuario.get(m.usuarioId) ?? 'AMBIENTACION') : null,
        metasRoverTotal: ramaExp === 'ROVERS' ? metas.total : 0,
        metasRoverLogradas: ramaExp === 'ROVERS' ? metas.logradas : 0,
        camposCubiertos,
        insigniasTotal: insigniasPorUsuario.get(m.usuarioId) ?? 0,
      };
    });

    return { unidades, miembros, puedeEditarCatalogo };
  }

  /**
   * Lista detallada de desafíos, acciones propias y experiencias pendientes de validación
   * para el alcance del educador (excluyendo siempre el propio usuario).
   */
  async obtenerPendientesDetalle(actor: AuthUser, alcance: AlcanceAcceso, unidadId?: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para validar progresión de otros miembros');
    }
    const alcanceMiembros = alcanceSobreMiembros(actor, alcance);
    if (alcanceMiembros.tipo === 'PROPIO') {
      throw new ForbiddenException('No tenés permisos para validar progresión de otros miembros');
    }
    if (unidadId !== undefined) {
      assertUnidadEnAlcance(alcanceMiembros, unidadId);
    }

    const whereUsuarios: Prisma.UsuarioWhereInput = {
      AND: [
        { activo: true, id: { not: actor.sub } },
        filtroUsuariosPorAlcance(alcanceMiembros),
        unidadId !== undefined
          ? { asignaciones: { some: { activo: true, unidadId } } }
          : {},
      ],
    };

    const usuarios = await this.prisma.usuario.findMany({
      where: whereUsuarios,
      select: {
        id: true,
        nombre: true,
        apellido: true,
        tipoMiembro: true,
        asignaciones: {
          where: { activo: true },
          orderBy: [{ esPrincipal: 'desc' }, { id: 'asc' }],
          select: {
            unidadId: true,
            rol: { select: { tipoMiembro: true, alcancePorDefecto: true } },
            unidad: {
              select: {
                id: true,
                nombre: true,
                rama: { select: { id: true, nombre: true } },
              },
            },
          },
        },
      },
    });

    const protagonistas = usuarios.filter((u) => {
      const asigs = Array.isArray(u.asignaciones) ? u.asignaciones : [];
      if (asigs.length === 0) return u.tipoMiembro !== 'EDUCADOR';
      const relevantes = unidadId !== undefined ? asigs.filter((a) => a.unidadId === unidadId) : asigs;
      const base = relevantes.length > 0 ? relevantes : asigs;
      const esEducadorEnSeccion = base.some(
        (a) =>
          a.rol?.tipoMiembro === 'EDUCADOR' ||
          (!a.rol?.tipoMiembro && a.rol?.alcancePorDefecto && a.rol.alcancePorDefecto !== 'PROPIO') ||
          (!a.rol && u.tipoMiembro === 'EDUCADOR'),
      );
      return !esEducadorEnSeccion;
    });

    if (protagonistas.length === 0) return [];

    const usuarioPorId = new Map(protagonistas.map((u) => [u.id, u]));
    const usuarioIds = protagonistas.map((u) => u.id);

    // Determinar mazos/ramas permitidos según alcance o unidadId para no filtrar ramas pasadas/ajenas.
    let mazosPermitidos: Set<string> | null = null;
    let ramasExpPermitidas: Set<string> | null = null;
    let incluirMetasRover = true;
    const unidadesFiltroIds =
      unidadId !== undefined
        ? [unidadId]
        : alcanceMiembros.tipo === 'UNIDAD'
          ? alcanceMiembros.unidadIds
          : null;
    if (unidadesFiltroIds && typeof this.prisma.unidadOrganizativa?.findMany === 'function') {
      const unidadesInfo =
        (await this.prisma.unidadOrganizativa.findMany({
          where: { id: { in: unidadesFiltroIds } },
          select: { rama: { select: { nombre: true } } },
        })) ?? [];
      if (unidadesInfo.length > 0) {
        mazosPermitidos = new Set<string>();
        ramasExpPermitidas = new Set<string>();
        incluirMetasRover = false;
        for (const ui of unidadesInfo) {
          const nom = ui.rama?.nombre ?? '';
          const m = mazoDeRamaNombre(nom);
          if (m) mazosPermitidos.add(m);
          const re = ramaExperienciaDeNombre(nom);
          if (re) {
            ramasExpPermitidas.add(re);
            if (re === 'ROVERS') incluirMetasRover = true;
          }
        }
      }
    }

    const [desafios, acciones, experiencias, metasRover] = await Promise.all([
      typeof this.prisma.progresoDesafioCarta?.findMany === 'function' &&
      (!mazosPermitidos || mazosPermitidos.size > 0)
        ? this.prisma.progresoDesafioCarta.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              cumplidoPorMiembro: true,
              validadoPorId: null,
              ...(mazosPermitidos ? { mazo: { in: [...mazosPermitidos] } } : {}),
            },
            orderBy: [{ updatedAt: 'desc' }],
            take: 100,
            select: {
              id: true,
              usuarioId: true,
              mazo: true,
              cartaNumero: true,
              desafioCodigo: true,
              updatedAt: true,
            },
          })
        : Promise.resolve([]),
      typeof this.prisma.accionPropiaCarta?.findMany === 'function' &&
      (!mazosPermitidos || mazosPermitidos.size > 0)
        ? this.prisma.accionPropiaCarta.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              cumplidoPorMiembro: true,
              validadoPorId: null,
              ...(mazosPermitidos ? { mazo: { in: [...mazosPermitidos] } } : {}),
            },
            orderBy: [{ updatedAt: 'desc' }],
            take: 100,
            select: {
              id: true,
              usuarioId: true,
              mazo: true,
              cartaNumero: true,
              texto: true,
              updatedAt: true,
            },
          })
        : Promise.resolve([]),
      typeof this.prisma.experienciaRamaMiembro?.findMany === 'function' &&
      (!ramasExpPermitidas || ramasExpPermitidas.size > 0)
        ? this.prisma.experienciaRamaMiembro.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              validadoPorId: null,
              ...(ramasExpPermitidas ? { ramaCodigo: { in: [...ramasExpPermitidas] } } : {}),
            },
            orderBy: [{ updatedAt: 'desc' }],
            take: 100,
            select: {
              id: true,
              usuarioId: true,
              ramaCodigo: true,
              tipo: true,
              titulo: true,
              updatedAt: true,
            },
          })
        : Promise.resolve([]),
      typeof this.prisma.metaPlanPersonal?.findMany === 'function' && incluirMetasRover
        ? this.prisma.metaPlanPersonal.findMany({
            where: {
              usuarioId: { in: usuarioIds },
              estado: EstadoMetaRover.LOGRADA,
              validadoPorId: null,
            },
            orderBy: [{ updatedAt: 'desc' }],
            take: 100,
            select: {
              id: true,
              usuarioId: true,
              titulo: true,
              ruta: true,
              updatedAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const datosPersona = (uid: number) => {
      const u = usuarioPorId.get(uid);
      const uAsig = u?.asignaciones?.[0]?.unidad;
      return {
        nombre: u?.nombre ?? '',
        apellido: u?.apellido ?? '',
        unidadNombre: uAsig?.nombre ?? null,
        ramaNombre: uAsig?.rama?.nombre ?? null,
      };
    };

    const mazoDeUsuario = (uid: number): MazoCartas | null => {
      const u = usuarioPorId.get(uid);
      const nom = u?.asignaciones?.[0]?.unidad?.rama?.nombre;
      return nom ? mazoDeRamaNombre(nom) : null;
    };
    const ramaExpDeUsuario = (uid: number): 'CAMINANTES' | 'ROVERS' | null => {
      const u = usuarioPorId.get(uid);
      const nom = u?.asignaciones?.[0]?.unidad?.rama?.nombre;
      return nom ? ramaExperienciaDeNombre(nom) : null;
    };

    const items = [
      ...(desafios ?? [])
        .filter((d) => {
          const m = mazoDeUsuario(d.usuarioId);
          return !m || m === d.mazo;
        })
        .map((d) => ({
          tipo: 'DESAFIO_CARTA' as const,
          id: d.id,
          usuarioId: d.usuarioId,
          ...datosPersona(d.usuarioId),
          mazo: d.mazo,
          cartaNumero: d.cartaNumero,
          desafioCodigo: d.desafioCodigo,
          titulo: `Desafío ${d.desafioCodigo} · Carta #${d.cartaNumero}`,
          subtitulo: `Mazo ${d.mazo}`,
          fecha: d.updatedAt.toISOString(),
        })),
      ...(acciones ?? [])
        .filter((a) => {
          const m = mazoDeUsuario(a.usuarioId);
          return !m || m === a.mazo;
        })
        .map((a) => ({
          tipo: 'ACCION_PROPIA' as const,
          id: a.id,
          usuarioId: a.usuarioId,
          ...datosPersona(a.usuarioId),
          mazo: a.mazo,
          cartaNumero: a.cartaNumero,
          titulo: a.texto,
          subtitulo: `Acción propia · ${a.mazo} #${a.cartaNumero}`,
          fecha: a.updatedAt.toISOString(),
        })),
      ...(experiencias ?? [])
        .filter((e) => {
          const re = ramaExpDeUsuario(e.usuarioId);
          return !re || re === e.ramaCodigo;
        })
        .map((e) => ({
        tipo: 'EXPERIENCIA' as const,
        id: e.id,
        usuarioId: e.usuarioId,
        ...datosPersona(e.usuarioId),
        titulo: e.titulo,
        subtitulo: `${e.tipo} · ${e.ramaCodigo}`,
        fecha: e.updatedAt.toISOString(),
      })),
      ...(metasRover ?? []).map((m) => ({
        tipo: 'META_ROVER' as const,
        id: m.id,
        usuarioId: m.usuarioId,
        ...datosPersona(m.usuarioId),
        titulo: m.titulo,
        subtitulo: `Meta Rover · ${m.ruta}`,
        fecha: m.updatedAt.toISOString(),
      })),
    ];

    return items
      .sort((a, b) => (b.fecha > a.fecha ? 1 : b.fecha < a.fecha ? -1 : 0))
      .slice(0, 150);
  }

  // ---------------- Catálogo de Etapas e Hitos ----------------

  async listarCatalogo(actor: AuthUser, q: ListarCatalogoProgresionQueryDto) {
    const soloActivas = !q.incluirInactivas;
    const alcanceEdicion = resolverAlcance(actor, 'progresion.editar');
    let ramasEditablesIds: Set<number> | null = null;
    if (alcanceEdicion?.tipo === 'UNIDAD') {
      const unidades = await this.prisma.unidadOrganizativa.findMany({
        where: { id: { in: alcanceEdicion.unidadIds }, ramaId: { not: null } },
        select: { ramaId: true },
      });
      ramasEditablesIds = new Set(
        unidades.map((u) => u.ramaId).filter((id): id is number => id !== null),
      );
    }

    const ramas = await this.prisma.rama.findMany({
      where: {
        activa: true,
        ...(q.ramaId ? { id: q.ramaId } : {}),
      },
      orderBy: [{ ordenProgresion: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        nombre: true,
        ordenProgresion: true,
        activa: true,
        etapasProgresion: {
          where: soloActivas ? { activa: true } : {},
          orderBy: [{ orden: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            ramaId: true,
            nombre: true,
            descripcion: true,
            orden: true,
            color: true,
            activa: true,
            hitos: {
              where: soloActivas ? { activo: true } : {},
              orderBy: [{ orden: 'asc' }, { id: 'asc' }],
              select: {
                id: true,
                etapaId: true,
                titulo: true,
                areaCrecimiento: true,
                descripcion: true,
                orden: true,
                activo: true,
              },
            },
          },
        },
      },
    });

    return ramas.map((r) => ({
      ...r,
      puedeEditar:
        alcanceEdicion?.tipo === 'GLOBAL' ||
        (alcanceEdicion?.tipo === 'UNIDAD' && Boolean(ramasEditablesIds?.has(r.id))),
    }));
  }

  async crearEtapa(alcance: AlcanceAcceso, dto: CrearEtapaProgresionDto) {
    await this.assertPuedeGestionarRama(alcance, dto.ramaId);
    const rama = await this.prisma.rama.findUnique({
      where: { id: dto.ramaId },
      select: { id: true },
    });
    if (!rama) throw new BadRequestException('La rama seleccionada no existe');

    return this.prisma.etapaProgresion.create({
      data: {
        ramaId: dto.ramaId,
        nombre: dto.nombre,
        descripcion: dto.descripcion?.trim() || null,
        orden: dto.orden,
        color: dto.color?.trim() || null,
        activa: true,
      },
    });
  }

  async editarEtapa(alcance: AlcanceAcceso, id: number, dto: EditarEtapaProgresionDto) {
    const existente = await this.prisma.etapaProgresion.findUnique({ where: { id } });
    if (!existente) throw new NotFoundException('Etapa de progresión no encontrada');
    await this.assertPuedeGestionarRama(alcance, existente.ramaId);

    return this.prisma.etapaProgresion.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
        ...(dto.orden !== undefined ? { orden: dto.orden } : {}),
        ...(dto.color !== undefined ? { color: dto.color?.trim() || null } : {}),
        ...(dto.activa !== undefined ? { activa: dto.activa } : {}),
      },
    });
  }

  async eliminarEtapa(alcance: AlcanceAcceso, id: number) {
    const existente = await this.prisma.etapaProgresion.findUnique({ where: { id } });
    if (!existente) throw new NotFoundException('Etapa de progresión no encontrada');
    await this.assertPuedeGestionarRama(alcance, existente.ramaId);

    if (this.prisma.progresoMiembro?.count) {
      const usados = await this.prisma.progresoMiembro.count({
        where: { hito: { etapaId: id } },
      });
      if (usados > 0) {
        throw new ConflictException(
          'No se puede eliminar una etapa que ya tiene hitos registrados por miembros. Desactivala en su lugar.',
        );
      }
    }

    await this.prisma.etapaProgresion.delete({ where: { id } });
    return { id, eliminada: true };
  }

  async crearHito(alcance: AlcanceAcceso, dto: CrearHitoProgresionDto) {
    const etapa = await this.prisma.etapaProgresion.findUnique({
      where: { id: dto.etapaId },
      select: { id: true, ramaId: true },
    });
    if (!etapa) throw new BadRequestException('La etapa seleccionada no existe');
    await this.assertPuedeGestionarRama(alcance, etapa.ramaId);

    return this.prisma.hitoProgresion.create({
      data: {
        etapaId: dto.etapaId,
        titulo: dto.titulo,
        areaCrecimiento: dto.areaCrecimiento?.trim() || null,
        descripcion: dto.descripcion?.trim() || null,
        orden: dto.orden,
        activo: true,
      },
    });
  }

  async editarHito(alcance: AlcanceAcceso, id: number, dto: EditarHitoProgresionDto) {
    const existente = await this.prisma.hitoProgresion.findUnique({
      where: { id },
      include: { etapa: { select: { ramaId: true } } },
    });
    if (!existente) throw new NotFoundException('Hito de progresión no encontrado');
    await this.assertPuedeGestionarRama(alcance, existente.etapa.ramaId);

    return this.prisma.hitoProgresion.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined ? { titulo: dto.titulo } : {}),
        ...(dto.areaCrecimiento !== undefined
          ? { areaCrecimiento: dto.areaCrecimiento?.trim() || null }
          : {}),
        ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion?.trim() || null } : {}),
        ...(dto.orden !== undefined ? { orden: dto.orden } : {}),
        ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
      },
    });
  }

  async eliminarHito(alcance: AlcanceAcceso, id: number) {
    const existente = await this.prisma.hitoProgresion.findUnique({
      where: { id },
      include: { etapa: { select: { ramaId: true } } },
    });
    if (!existente) throw new NotFoundException('Hito de progresión no encontrado');
    await this.assertPuedeGestionarRama(alcance, existente.etapa.ramaId);

    if (this.prisma.progresoMiembro?.count) {
      const usados = await this.prisma.progresoMiembro.count({
        where: { hitoId: id },
      });
      if (usados > 0) {
        throw new ConflictException(
          'No se puede eliminar un hito que ya tiene avances registrados por miembros. Desactivalo en su lugar.',
        );
      }
    }

    await this.prisma.hitoProgresion.delete({ where: { id } });
    return { id, eliminado: true };
  }

  // ---------------- Progresión por Miembro (Etapas e Hitos) ----------------

  async obtenerProgresoMiembro(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number) {
    const miembro = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        tipoMiembro: true,
        asignaciones: {
          where: { activo: true, unidad: { activa: true } },
          orderBy: [{ esPrincipal: 'desc' }, { fechaInicio: 'desc' }, { id: 'desc' }],
          select: {
            esPrincipal: true,
            unidadId: true,
            rol: { select: { tipoMiembro: true } },
            unidad: {
              select: {
                id: true,
                nombre: true,
                tipo: true,
                ramaId: true,
                rama: { select: { id: true, nombre: true, ordenProgresion: true } },
              },
            },
          },
        },
      },
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado');

    const unidadesMiembro = miembro.asignaciones.map((a) => a.unidadId);
    let esAdultoDeHijo = false;
    if (usuarioId !== actor.sub) {
      esAdultoDeHijo = await esAdultoResponsableDeProtagonista(this.prisma, actor.sub, usuarioId);
      if (!esAdultoDeHijo) {
        this.assertMiembroEnAlcance(actor, alcance, unidadesMiembro);
      }
    }

    const asigRama =
      miembro.asignaciones.find(
        (a) =>
          a.esPrincipal &&
          a.rol?.tipoMiembro !== 'EDUCADOR' &&
          a.unidad.tipo === TipoUnidad.SECCION_RAMA &&
          a.unidad.rama !== null,
      ) ??
      miembro.asignaciones.find(
        (a) =>
          a.rol?.tipoMiembro !== 'EDUCADOR' &&
          a.unidad.tipo === TipoUnidad.SECCION_RAMA &&
          a.unidad.rama !== null,
      ) ??
      miembro.asignaciones.find(
        (a) => a.unidad.tipo === TipoUnidad.SECCION_RAMA && a.unidad.rama !== null,
      );
    const ramaActual = asigRama?.unidad.rama ?? null;

    const [
      progresosGuardados,
      cartasMazos,
      desafiosMazos,
      accionesMazos,
      experienciasRamas,
      insigniasRamas,
      planRover,
      metaRover,
    ] = await Promise.all([
      this.prisma.progresoMiembro.findMany({
        where: { usuarioId },
        include: {
          validadoPor: { select: { id: true, nombre: true, apellido: true } },
          hito: {
            select: {
              id: true,
              etapa: { select: { ramaId: true } },
            },
          },
        },
      }),
      this.prisma.cartaExploracionMiembro?.findMany
        ? this.prisma.cartaExploracionMiembro.findMany({
            where: { usuarioId },
            select: { mazo: true },
            distinct: ['mazo'],
          })
        : Promise.resolve([]),
      this.prisma.progresoDesafioCarta?.findMany
        ? this.prisma.progresoDesafioCarta.findMany({
            where: { usuarioId },
            select: { mazo: true },
            distinct: ['mazo'],
          })
        : Promise.resolve([]),
      this.prisma.accionPropiaCarta?.findMany
        ? this.prisma.accionPropiaCarta.findMany({
            where: { usuarioId },
            select: { mazo: true },
            distinct: ['mazo'],
          })
        : Promise.resolve([]),
      this.prisma.experienciaRamaMiembro?.findMany
        ? this.prisma.experienciaRamaMiembro.findMany({
            where: { usuarioId },
            select: { ramaCodigo: true },
            distinct: ['ramaCodigo'],
          })
        : Promise.resolve([]),
      this.prisma.insigniaMiembro?.findMany
        ? this.prisma.insigniaMiembro.findMany({
            where: { usuarioId, ramaId: { not: null } },
            select: { ramaId: true },
            distinct: ['ramaId'],
          })
        : Promise.resolve([]),
      this.prisma.planPersonalRover?.findUnique
        ? this.prisma.planPersonalRover.findUnique({
            where: { usuarioId },
            select: { id: true },
          })
        : Promise.resolve(null),
      this.prisma.metaPlanPersonal?.findFirst
        ? this.prisma.metaPlanPersonal.findFirst({
            where: { usuarioId },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    const progresoPorHito = new Map(progresosGuardados.map((p) => [p.hitoId, p]));
    const ramaIdsConDatos = new Set<number>();
    if (ramaActual) ramaIdsConDatos.add(ramaActual.id);
    for (const p of progresosGuardados) {
      ramaIdsConDatos.add(p.hito.etapa.ramaId);
    }
    for (const ins of insigniasRamas ?? []) {
      if (ins.ramaId != null) ramaIdsConDatos.add(ins.ramaId);
    }

    const mazosConDatos = new Set<string>([
      ...(cartasMazos ?? []).map((c) => c.mazo),
      ...(desafiosMazos ?? []).map((d) => d.mazo),
      ...(accionesMazos ?? []).map((a) => a.mazo),
    ]);
    const expCodigosConDatos = new Set<string>((experienciasRamas ?? []).map((e) => e.ramaCodigo));
    const tieneDatosRover = Boolean(planRover || metaRover);

    if (mazosConDatos.size > 0 || expCodigosConDatos.size > 0 || tieneDatosRover) {
      const todasRamas = await this.prisma.rama.findMany({
        select: { id: true, nombre: true },
      });
      for (const r of todasRamas) {
        const mazoRama = mazoDeRamaNombre(r.nombre);
        const expRama = ramaExperienciaDeNombre(r.nombre);
        if (
          (mazoRama && mazosConDatos.has(mazoRama)) ||
          (expRama && expCodigosConDatos.has(expRama)) ||
          (tieneDatosRover && expRama === 'ROVERS')
        ) {
          ramaIdsConDatos.add(r.id);
        }
      }
    }

    const ramasDb =
      ramaIdsConDatos.size > 0
        ? await this.prisma.rama.findMany({
            where: { id: { in: [...ramaIdsConDatos] } },
            orderBy: [{ ordenProgresion: 'desc' }, { id: 'asc' }],
            select: {
              id: true,
              nombre: true,
              ordenProgresion: true,
              etapasProgresion: {
                orderBy: [{ orden: 'asc' }, { id: 'asc' }],
                select: {
                  id: true,
                  nombre: true,
                  descripcion: true,
                  orden: true,
                  color: true,
                  activa: true,
                  hitos: {
                    orderBy: [{ orden: 'asc' }, { id: 'asc' }],
                    select: {
                      id: true,
                      titulo: true,
                      areaCrecimiento: true,
                      descripcion: true,
                      orden: true,
                      activo: true,
                    },
                  },
                },
              },
            },
          })
        : [];

    const alcanceEdicionRaw = resolverAlcance(actor, 'progresion.editar');
    const alcanceEdicion = alcanceEdicionRaw ? alcanceSobreMiembros(actor, alcanceEdicionRaw) : null;
    const puedeEditar =
      !esAdultoDeHijo &&
      usuarioId !== actor.sub &&
      (alcanceEdicion?.tipo === 'GLOBAL' ||
        (alcanceEdicion?.tipo === 'UNIDAD' &&
          unidadesMiembro.some((id) => alcanceEdicion.unidadIds.includes(id))));
    // Con alcance de unidad solo se registran hitos de las ramas propias (misma regla que al guardar).
    const ramasPropias =
      puedeEditar && alcanceEdicion?.tipo === 'UNIDAD'
        ? new Set(
            (
              await this.prisma.unidadOrganizativa.findMany({
                where: { id: { in: alcanceEdicion.unidadIds }, ramaId: { not: null } },
                select: { ramaId: true },
              })
            ).map((u) => u.ramaId),
          )
        : null;

    const ramas = ramasDb.map((r) => {
      const esActual = ramaActual?.id === r.id;
      const etapas = r.etapasProgresion
        .filter((e) => e.activa || e.hitos.some((h) => progresoPorHito.has(h.id)))
        .map((e) => {
          const hitos = e.hitos
            .filter((h) => h.activo || progresoPorHito.has(h.id))
            .map((h) => {
              const reg = progresoPorHito.get(h.id);
              return {
                id: h.id,
                titulo: h.titulo,
                areaCrecimiento: h.areaCrecimiento,
                descripcion: h.descripcion,
                orden: h.orden,
                estado: (reg?.estado ?? 'PENDIENTE') as 'PENDIENTE' | 'EN_PROGRESO' | 'LOGRADO',
                fechaLogro: fmtFecha(reg?.fechaLogro),
                observaciones: reg?.observaciones ?? null,
                validadoPor: reg?.validadoPor ?? null,
              };
            });

          const totalHitos = hitos.length;
          const logrados = hitos.filter((h) => h.estado === 'LOGRADO').length;
          const enProgreso = hitos.filter((h) => h.estado === 'EN_PROGRESO').length;
          return {
            id: e.id,
            nombre: e.nombre,
            descripcion: e.descripcion,
            orden: e.orden,
            color: e.color,
            totalHitos,
            logrados,
            enProgreso,
            porcentaje: totalHitos > 0 ? Math.round((logrados / totalHitos) * 100) : 0,
            hitos,
          };
        });

      const totalHitos = etapas.reduce((acc, e) => acc + e.totalHitos, 0);
      const logrados = etapas.reduce((acc, e) => acc + e.logrados, 0);
      const enProgreso = etapas.reduce((acc, e) => acc + e.enProgreso, 0);
      return {
        ramaId: r.id,
        ramaNombre: r.nombre,
        esActual,
        puedeEditar: puedeEditar && (ramasPropias === null || ramasPropias.has(r.id)),
        totalHitos,
        logrados,
        enProgreso,
        porcentaje: totalHitos > 0 ? Math.round((logrados / totalHitos) * 100) : 0,
        etapas,
      };
    });

    const ramaActualResumen = ramas.find((r) => r.esActual) ?? ramas[0] ?? null;

    return {
      usuarioId: miembro.id,
      ramaActual: ramaActual ? { id: ramaActual.id, nombre: ramaActual.nombre } : null,
      puedeEditar,
      resumenActual: ramaActualResumen
        ? {
            totalHitos: ramaActualResumen.totalHitos,
            logrados: ramaActualResumen.logrados,
            enProgreso: ramaActualResumen.enProgreso,
            porcentaje: ramaActualResumen.porcentaje,
          }
        : { totalHitos: 0, logrados: 0, enProgreso: 0, porcentaje: 0 },
      ramas,
    };
  }

  async actualizarProgresoMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    hitoId: number,
    dto: ActualizarProgresoMiembroDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('Solo los educadores pueden registrar avances de progresión');
    }
    if (actor.sub === usuarioId) {
      throw new ForbiddenException('No podés validar tu propia progresión');
    }

    const [miembro, hito] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: {
          id: true,
          asignaciones: { where: { activo: true }, select: { unidadId: true } },
        },
      }),
      this.prisma.hitoProgresion.findUnique({
        where: { id: hitoId },
        select: {
          id: true,
          activo: true,
          titulo: true,
          etapa: { select: { id: true, ramaId: true, activa: true } },
        },
      }),
    ]);

    if (!miembro) throw new NotFoundException('Miembro no encontrado');
    if (!hito) throw new NotFoundException('Hito de progresión no encontrado');

    const alcanceEfectivo = alcanceSobreMiembros(actor, alcance);
    this.assertMiembroEnAlcance(
      actor,
      alcanceEfectivo,
      miembro.asignaciones.map((a) => a.unidadId),
    );
    if (alcanceEfectivo.tipo === 'UNIDAD' && hito.etapa?.ramaId != null) {
      await this.assertPuedeGestionarRama(alcanceEfectivo, hito.etapa.ramaId);
    }
    if (dto.estado !== 'PENDIENTE' && (!hito.activo || (hito.etapa && !hito.etapa.activa))) {
      throw new BadRequestException('No se puede registrar avance sobre un hito o etapa inactiva');
    }

    if (dto.estado === 'PENDIENTE') {
      await this.prisma.progresoMiembro.deleteMany({
        where: { usuarioId, hitoId },
      });
      return {
        usuarioId,
        hitoId,
        estado: 'PENDIENTE' as const,
        fechaLogro: null,
        observaciones: null,
      };
    }

    let fechaLogro: Date | null = null;
    let yaEstabaLogrado = false;
    if (dto.estado === EstadoProgresoMiembro.LOGRADO) {
      fechaLogro = dto.fechaLogro ? (parsearFechaOpcional(dto.fechaLogro) ?? hoyUtc()) : hoyUtc();
      const previo = await this.prisma.progresoMiembro.findUnique({
        where: { usuarioId_hitoId: { usuarioId, hitoId } },
        select: { estado: true },
      });
      yaEstabaLogrado = previo?.estado === EstadoProgresoMiembro.LOGRADO;
    }

    const guardado = await this.prisma.progresoMiembro.upsert({
      where: { usuarioId_hitoId: { usuarioId, hitoId } },
      create: {
        usuarioId,
        hitoId,
        estado: dto.estado,
        fechaLogro,
        validadoPorId: actor.sub,
        observaciones: dto.observaciones?.trim() || null,
      },
      update: {
        estado: dto.estado,
        fechaLogro,
        validadoPorId: actor.sub,
        ...(dto.observaciones !== undefined
          ? { observaciones: dto.observaciones?.trim() || null }
          : {}),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    if (dto.estado === EstadoProgresoMiembro.LOGRADO && !yaEstabaLogrado) {
      await this.avisarLogro(
        actor,
        usuarioId,
        `¡Lograste un objetivo! ${hito.titulo}`,
        `Tu educador registró como logrado «${hito.titulo}» en tu progresión. ¡Felicitaciones! Podés verlo en Mi espacio > Mi progresión.`,
      );
    }

    return {
      ...guardado,
      fechaLogro: fmtFecha(guardado.fechaLogro),
    };
  }

  private async assertPuedeGestionarMazoORamaCodigo(
    actor: AuthUser,
    objetivo: { mazo?: MazoCartas; ramaCodigo?: 'CAMINANTES' | 'ROVERS' },
  ): Promise<void> {
    const permisoEdicion = resolverAlcance(actor, 'progresion.editar');
    const alcanceEdicion = permisoEdicion ? alcanceSobreMiembros(actor, permisoEdicion) : null;
    if (!alcanceEdicion || alcanceEdicion.tipo !== 'UNIDAD') return;
    if (typeof this.prisma.unidadOrganizativa?.findMany !== 'function') return;

    const unidadesInfo =
      (await this.prisma.unidadOrganizativa.findMany({
        where: { id: { in: alcanceEdicion.unidadIds } },
        select: { rama: { select: { nombre: true } } },
      })) ?? [];
    if (unidadesInfo.length === 0) return;

    if (objetivo.mazo) {
      const ok = unidadesInfo.some((ui) => mazoDeRamaNombre(ui.rama?.nombre ?? '') === objetivo.mazo);
      if (!ok) {
        throw new ForbiddenException(
          'Solo educadores de esa rama pueden validar o modificar su progresión',
        );
      }
    }
    if (objetivo.ramaCodigo) {
      const ok = unidadesInfo.some(
        (ui) => ramaExperienciaDeNombre(ui.rama?.nombre ?? '') === objetivo.ramaCodigo,
      );
      if (!ok) {
        throw new ForbiddenException(
          'Solo educadores de esa rama pueden validar o modificar su progresión',
        );
      }
    }
  }

  // ---------------- Contexto compartido de permisos sobre un miembro ----------------

  private async resolverContextoMiembro(
    actor: AuthUser,
    alcanceVer: AlcanceAcceso,
    usuarioId: number,
  ): Promise<{
    esPropio: boolean;
    puedeEditar: boolean;
    puedeValidar: boolean;
    alcance: AlcanceAcceso;
    ramasActuales: Set<number>;
    mazosActuales: Set<MazoCartas>;
    ramasExpActuales: Set<'CAMINANTES' | 'ROVERS'>;
  }> {
    const miembro = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        id: true,
        asignaciones: {
          where: { activo: true },
          select: {
            unidadId: true,
            unidad: { select: { ramaId: true, rama: { select: { id: true, nombre: true } } } },
          },
        },
      },
    });
    if (!miembro) throw new NotFoundException('Miembro no encontrado');

    const unidadesMiembro = miembro.asignaciones.map((a) => a.unidadId);
    const esPropio = actor.sub === usuarioId;
    let esAdultoDeHijo = false;
    if (!esPropio) {
      esAdultoDeHijo = await esAdultoResponsableDeProtagonista(this.prisma, actor.sub, usuarioId);
      if (!esAdultoDeHijo) {
        this.assertMiembroEnAlcance(actor, alcanceVer, unidadesMiembro);
      }
    }

    const ramasActuales = new Set<number>();
    const mazosActuales = new Set<MazoCartas>();
    const ramasExpActuales = new Set<'CAMINANTES' | 'ROVERS'>();
    for (const a of miembro.asignaciones) {
      const rama = a.unidad?.rama;
      if (rama) {
        ramasActuales.add(rama.id);
        const mazo = mazoDeRamaNombre(rama.nombre);
        if (mazo) mazosActuales.add(mazo);
        const ramaExp = ramaExperienciaDeNombre(rama.nombre);
        if (ramaExp) ramasExpActuales.add(ramaExp);
      } else if (a.unidad?.ramaId != null) {
        ramasActuales.add(a.unidad.ramaId);
      }
    }

    // Validar exige `progresion.editar` sobre alguien que el actor ve en el padrón, y nunca sobre
    // uno mismo: un educador que también tiene progresión no se valida metas ni se da insignias.
    const permisoEdicion = resolverAlcance(actor, 'progresion.editar');
    const alcanceEdicion = permisoEdicion ? alcanceSobreMiembros(actor, permisoEdicion) : null;
    const puedeValidar =
      !esPropio &&
      !esAdultoDeHijo &&
      (alcanceEdicion?.tipo === 'GLOBAL' ||
        (alcanceEdicion?.tipo === 'UNIDAD' &&
          unidadesMiembro.some((id) => alcanceEdicion.unidadIds.includes(id))));

    return {
      esPropio,
      puedeEditar: esPropio || puedeValidar,
      puedeValidar,
      alcance: alcanceEdicion ?? alcanceVer,
      ramasActuales,
      mazosActuales,
      ramasExpActuales,
    };
  }

  private assertPropioEnRamaActual(
    ctx: { esPropio: boolean; mazosActuales: Set<MazoCartas>; ramasExpActuales: Set<'CAMINANTES' | 'ROVERS'> },
    target: { mazo?: MazoCartas; ramaCodigo?: 'CAMINANTES' | 'ROVERS' },
  ): void {
    if (!ctx.esPropio) return;
    if (target.mazo && ctx.mazosActuales.size > 0 && !ctx.mazosActuales.has(target.mazo)) {
      throw new ForbiddenException('Solo podés modificar la progresión de tu rama actual');
    }
    if (target.ramaCodigo && ctx.ramasExpActuales.size > 0 && !ctx.ramasExpActuales.has(target.ramaCodigo)) {
      throw new ForbiddenException('Solo podés modificar la progresión de tu rama actual');
    }
  }

  // ---------------- Mazos interactivos (Lobatos Rastros · Scout Cartas · Caminantes Fichas) ----------------

  async obtenerCartasMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    mazo: MazoCartas = 'SCOUT',
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);

    const [cartasDb, desafiosDb, accionesPropiasDb] = await Promise.all([
      this.prisma.cartaExploracionMiembro.findMany({
        where: { usuarioId, mazo },
        orderBy: { cartaNumero: 'asc' },
      }),
      this.prisma.progresoDesafioCarta.findMany({
        where: { usuarioId, mazo },
        include: {
          validadoPor: { select: { id: true, nombre: true, apellido: true } },
        },
        orderBy: [{ cartaNumero: 'asc' }, { desafioCodigo: 'asc' }],
      }),
      this.prisma.accionPropiaCarta.findMany({
        where: { usuarioId, mazo },
        include: {
          validadoPor: { select: { id: true, nombre: true, apellido: true } },
        },
        orderBy: [{ cartaNumero: 'asc' }, { id: 'asc' }],
      }),
    ]);

    return {
      usuarioId,
      mazo,
      esPropio: ctx.esPropio,
      puedeEditar: ctx.puedeEditar,
      puedeValidar: ctx.puedeValidar,
      cartas: cartasDb.map((c) => ({
        cartaNumero: c.cartaNumero,
        elegida: c.elegida,
        notas: c.notas,
        updatedAt: c.updatedAt.toISOString(),
      })),
      desafios: desafiosDb.map((d) => ({
        cartaNumero: d.cartaNumero,
        desafioCodigo: d.desafioCodigo,
        cumplidoPorMiembro: d.cumplidoPorMiembro,
        fechaCumplido: fmtFecha(d.fechaCumplido),
        validadoPor: d.validadoPor,
        fechaValidacion: fmtFecha(d.fechaValidacion),
      })),
      accionesPropias: accionesPropiasDb.map((a) => ({
        id: a.id,
        cartaNumero: a.cartaNumero,
        texto: a.texto,
        cumplidoPorMiembro: a.cumplidoPorMiembro,
        fechaCumplido: fmtFecha(a.fechaCumplido),
        validadoPor: a.validadoPor,
        fechaValidacion: fmtFecha(a.fechaValidacion),
      })),
    };
  }

  async actualizarCartaMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    cartaNumero: number,
    dto: ActualizarCartaMiembroDto,
    mazo: MazoCartas = 'SCOUT',
  ) {
    if (!esCartaValida(cartaNumero, mazo)) {
      throw new BadRequestException('Número de carta inválido para esta rama');
    }

    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para modificar las cartas de este miembro');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { mazo });
    } else {
      this.assertPropioEnRamaActual(ctx, { mazo });
    }

    const existente = await this.prisma.cartaExploracionMiembro.findUnique({
      where: { usuarioId_mazo_cartaNumero: { usuarioId, mazo, cartaNumero } },
    });

    const nuevaElegida = dto.elegida !== undefined ? dto.elegida : (existente?.elegida ?? false);
    const nuevasNotas =
      dto.notas !== undefined ? (dto.notas?.trim() ? dto.notas : null) : (existente?.notas ?? null);

    if (!nuevaElegida && nuevasNotas === null) {
      await this.prisma.cartaExploracionMiembro.deleteMany({
        where: { usuarioId, mazo, cartaNumero },
      });
      return {
        cartaNumero,
        elegida: false,
        notas: null,
        updatedAt: new Date().toISOString(),
      };
    }

    const guardada = await this.prisma.cartaExploracionMiembro.upsert({
      where: { usuarioId_mazo_cartaNumero: { usuarioId, mazo, cartaNumero } },
      create: {
        usuarioId,
        mazo,
        cartaNumero,
        elegida: nuevaElegida,
        notas: nuevasNotas,
      },
      update: {
        elegida: nuevaElegida,
        notas: nuevasNotas,
      },
    });

    return {
      cartaNumero: guardada.cartaNumero,
      elegida: guardada.elegida,
      notas: guardada.notas,
      updatedAt: guardada.updatedAt.toISOString(),
    };
  }

  async actualizarDesafioCarta(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    cartaNumero: number,
    desafioCodigo: string,
    dto: ActualizarDesafioCartaDto,
    mazo: MazoCartas = 'SCOUT',
  ) {
    if (!esCartaValida(cartaNumero, mazo) || !esDesafioValido(cartaNumero, desafioCodigo, mazo)) {
      throw new BadRequestException('Desafío inválido para esta rama');
    }

    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para actualizar desafíos de este miembro');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { mazo });
    } else {
      this.assertPropioEnRamaActual(ctx, { mazo });
    }
    if (dto.validado !== undefined && !ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden validar desafíos de progresión');
    }

    const existente = await this.prisma.progresoDesafioCarta.findUnique({
      where: { usuarioId_mazo_desafioCodigo: { usuarioId, mazo, desafioCodigo } },
    });

    if (
      !ctx.puedeValidar &&
      existente?.validadoPorId !== null &&
      existente?.validadoPorId !== undefined &&
      dto.cumplido === false
    ) {
      throw new ForbiddenException(
        'Este desafío ya fue validado por un educador y no puede desmarcarse',
      );
    }

    const nuevoCumplido =
      dto.validado === true
        ? true
        : dto.cumplido !== undefined
          ? dto.cumplido
          : (existente?.cumplidoPorMiembro ?? false);

    const nuevoValidado =
      dto.validado !== undefined
        ? dto.validado
        : dto.cumplido === false
          ? false
          : Boolean(existente?.validadoPorId);

    if (!nuevoCumplido && !nuevoValidado) {
      await this.prisma.progresoDesafioCarta.deleteMany({
        where: { usuarioId, mazo, desafioCodigo },
      });
      return {
        cartaNumero,
        desafioCodigo,
        cumplidoPorMiembro: false,
        fechaCumplido: null,
        validadoPor: null,
        fechaValidacion: null,
      };
    }

    const hoy = hoyUtc();
    const fechaCumplido = nuevoCumplido ? (existente?.fechaCumplido ?? hoy) : null;
    const validadoPorId = nuevoValidado
      ? dto.validado === true
        ? actor.sub
        : (existente?.validadoPorId ?? actor.sub)
      : null;
    const fechaValidacion = nuevoValidado ? (existente?.fechaValidacion ?? hoy) : null;

    const guardado = await this.prisma.progresoDesafioCarta.upsert({
      where: { usuarioId_mazo_desafioCodigo: { usuarioId, mazo, desafioCodigo } },
      create: {
        usuarioId,
        mazo,
        cartaNumero,
        desafioCodigo,
        cumplidoPorMiembro: nuevoCumplido,
        fechaCumplido,
        validadoPorId,
        fechaValidacion,
      },
      update: {
        cumplidoPorMiembro: nuevoCumplido,
        fechaCumplido,
        validadoPorId,
        fechaValidacion,
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      cartaNumero: guardado.cartaNumero,
      desafioCodigo: guardado.desafioCodigo,
      cumplidoPorMiembro: guardado.cumplidoPorMiembro,
      fechaCumplido: fmtFecha(guardado.fechaCumplido),
      validadoPor: guardado.validadoPor,
      fechaValidacion: fmtFecha(guardado.fechaValidacion),
    };
  }

  // ---------------- Acciones propias por carta (Caminantes / Lobatos) ----------------

  async crearAccionPropiaCarta(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    cartaNumero: number,
    dto: CrearAccionPropiaCartaDto,
    mazo: MazoCartas = 'CAMINANTES',
  ) {
    if (!esCartaValida(cartaNumero, mazo)) {
      throw new BadRequestException('Número de ficha/carta inválido para esta rama');
    }
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para proponer acciones en este perfil');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { mazo });
    } else {
      this.assertPropioEnRamaActual(ctx, { mazo });
    }

    const creada = await this.prisma.accionPropiaCarta.create({
      data: {
        usuarioId,
        mazo,
        cartaNumero,
        texto: dto.texto.trim(),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      id: creada.id,
      cartaNumero: creada.cartaNumero,
      texto: creada.texto,
      cumplidoPorMiembro: creada.cumplidoPorMiembro,
      fechaCumplido: fmtFecha(creada.fechaCumplido),
      validadoPor: creada.validadoPor,
      fechaValidacion: fmtFecha(creada.fechaValidacion),
    };
  }

  async actualizarAccionPropiaCarta(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    accionId: number,
    dto: ActualizarAccionPropiaCartaDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para actualizar acciones de este miembro');
    }
    if (dto.validado !== undefined && !ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden validar acciones propuestas');
    }

    const existente = await this.prisma.accionPropiaCarta.findUnique({ where: { id: accionId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Acción propuesta no encontrada');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, {
        mazo: existente.mazo as MazoCartas,
      });
    } else {
      this.assertPropioEnRamaActual(ctx, { mazo: existente.mazo as MazoCartas });
    }

    if (
      !ctx.puedeValidar &&
      existente.validadoPorId !== null &&
      (dto.cumplido === false || dto.texto !== undefined)
    ) {
      throw new ForbiddenException(
        'Esta acción ya fue validada por un educador y no puede modificarse',
      );
    }

    const nuevoCumplido =
      dto.validado === true
        ? true
        : dto.cumplido !== undefined
          ? dto.cumplido
          : existente.cumplidoPorMiembro;

    const nuevoValidado =
      dto.validado !== undefined
        ? dto.validado
        : dto.cumplido === false
          ? false
          : Boolean(existente.validadoPorId);

    const hoy = hoyUtc();
    const guardada = await this.prisma.accionPropiaCarta.update({
      where: { id: accionId },
      data: {
        ...(dto.texto !== undefined ? { texto: dto.texto.trim() } : {}),
        cumplidoPorMiembro: nuevoCumplido,
        fechaCumplido: nuevoCumplido ? (existente.fechaCumplido ?? hoy) : null,
        validadoPorId: nuevoValidado
          ? dto.validado === true
            ? actor.sub
            : (existente.validadoPorId ?? actor.sub)
          : null,
        fechaValidacion: nuevoValidado ? (existente.fechaValidacion ?? hoy) : null,
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      id: guardada.id,
      cartaNumero: guardada.cartaNumero,
      texto: guardada.texto,
      cumplidoPorMiembro: guardada.cumplidoPorMiembro,
      fechaCumplido: fmtFecha(guardada.fechaCumplido),
      validadoPor: guardada.validadoPor,
      fechaValidacion: fmtFecha(guardada.fechaValidacion),
    };
  }

  async eliminarAccionPropiaCarta(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    accionId: number,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para eliminar acciones de este miembro');
    }

    const existente = await this.prisma.accionPropiaCarta.findUnique({ where: { id: accionId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Acción propuesta no encontrada');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, {
        mazo: existente.mazo as MazoCartas,
      });
    } else {
      this.assertPropioEnRamaActual(ctx, { mazo: existente.mazo as MazoCartas });
    }

    if (!ctx.puedeValidar && existente.validadoPorId !== null) {
      throw new ForbiddenException(
        'Esta acción ya fue validada por un educador y no puede eliminarse',
      );
    }

    await this.prisma.accionPropiaCarta.delete({ where: { id: accionId } });
    return { id: accionId, eliminada: true };
  }

  // ---------------- Plan Personal Rover y Metas por Ruta ----------------

  async obtenerPlanRover(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);

    const [planDb, metasDb] = await Promise.all([
      this.prisma.planPersonalRover.findUnique({ where: { usuarioId } }),
      this.prisma.metaPlanPersonal.findMany({
        where: { usuarioId },
        include: {
          validadoPor: { select: { id: true, nombre: true, apellido: true } },
        },
        orderBy: [{ estado: 'asc' }, { id: 'desc' }],
      }),
    ]);

    return {
      usuarioId,
      esPropio: ctx.esPropio,
      puedeEditar: ctx.puedeEditar,
      puedeValidar: ctx.puedeValidar,
      plan: planDb
        ? {
            visionFuturo: planDb.visionFuturo,
            etapaActual: planDb.etapaActual,
            fechaCompromisoRover: fmtFecha(planDb.fechaCompromisoRover),
            fechaReflexionRuta: fmtFecha(planDb.fechaReflexionRuta),
            fechaPartida: fmtFecha(planDb.fechaPartida),
            notasReflexion: planDb.notasReflexion,
            updatedAt: planDb.updatedAt.toISOString(),
          }
        : {
            visionFuturo: null,
            etapaActual: 'AMBIENTACION',
            fechaCompromisoRover: null,
            fechaReflexionRuta: null,
            fechaPartida: null,
            notasReflexion: null,
            updatedAt: null,
          },
      metas: metasDb.map((m) => ({
        id: m.id,
        ruta: m.ruta,
        competenciaCodigo: m.competenciaCodigo,
        titulo: m.titulo,
        acciones: m.acciones,
        plazo: m.plazo,
        recursos: m.recursos,
        estado: m.estado,
        autoevaluacion: m.autoevaluacion,
        devolucionEducador: m.devolucionEducador,
        fechaLogro: fmtFecha(m.fechaLogro),
        validadoPor: m.validadoPor,
        updatedAt: m.updatedAt.toISOString(),
      })),
    };
  }

  async actualizarPlanRover(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: ActualizarPlanPersonalRoverDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para editar el Plan Personal de este miembro');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { ramaCodigo: 'ROVERS' });
    } else {
      this.assertPropioEnRamaActual(ctx, { ramaCodigo: 'ROVERS' });
    }

    // La etapa y las fechas ceremoniales (compromiso, reflexión, partida) las registra un
    // educador: si las manda el propio rover se ignoran y se conserva lo guardado.
    if (!ctx.puedeValidar) {
      dto = { ...dto, etapaActual: undefined, fechaCompromisoRover: undefined, fechaReflexionRuta: undefined, fechaPartida: undefined };
    }
    const fechaCompromisoRover = parsearFechaOpcional(dto.fechaCompromisoRover);
    const fechaReflexionRuta = parsearFechaOpcional(dto.fechaReflexionRuta);
    const fechaPartida = parsearFechaOpcional(dto.fechaPartida);

    const guardado = await this.prisma.planPersonalRover.upsert({
      where: { usuarioId },
      create: {
        usuarioId,
        visionFuturo: dto.visionFuturo?.trim() || null,
        etapaActual: dto.etapaActual ?? 'AMBIENTACION',
        fechaCompromisoRover: fechaCompromisoRover ?? null,
        fechaReflexionRuta: fechaReflexionRuta ?? null,
        fechaPartida: fechaPartida ?? null,
        notasReflexion: dto.notasReflexion?.trim() || null,
      },
      update: {
        ...(dto.visionFuturo !== undefined
          ? { visionFuturo: dto.visionFuturo?.trim() || null }
          : {}),
        ...(dto.etapaActual !== undefined ? { etapaActual: dto.etapaActual } : {}),
        ...(fechaCompromisoRover !== undefined ? { fechaCompromisoRover } : {}),
        ...(fechaReflexionRuta !== undefined ? { fechaReflexionRuta } : {}),
        ...(fechaPartida !== undefined ? { fechaPartida } : {}),
        ...(dto.notasReflexion !== undefined
          ? { notasReflexion: dto.notasReflexion?.trim() || null }
          : {}),
      },
    });

    return {
      visionFuturo: guardado.visionFuturo,
      etapaActual: guardado.etapaActual,
      fechaCompromisoRover: fmtFecha(guardado.fechaCompromisoRover),
      fechaReflexionRuta: fmtFecha(guardado.fechaReflexionRuta),
      fechaPartida: fmtFecha(guardado.fechaPartida),
      notasReflexion: guardado.notasReflexion,
      updatedAt: guardado.updatedAt.toISOString(),
    };
  }

  async crearMetaRover(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: CrearMetaPlanPersonalDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para agregar metas a este Plan Personal');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { ramaCodigo: 'ROVERS' });
    } else {
      this.assertPropioEnRamaActual(ctx, { ramaCodigo: 'ROVERS' });
    }

    const creada = await this.prisma.metaPlanPersonal.create({
      data: {
        usuarioId,
        ruta: dto.ruta,
        competenciaCodigo: dto.competenciaCodigo?.trim() || null,
        titulo: dto.titulo.trim(),
        acciones: dto.acciones?.trim() || null,
        plazo: dto.plazo?.trim() || null,
        recursos: dto.recursos?.trim() || null,
        estado: EstadoMetaRover.EN_CURSO,
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      id: creada.id,
      ruta: creada.ruta,
      competenciaCodigo: creada.competenciaCodigo,
      titulo: creada.titulo,
      acciones: creada.acciones,
      plazo: creada.plazo,
      recursos: creada.recursos,
      estado: creada.estado,
      autoevaluacion: creada.autoevaluacion,
      devolucionEducador: creada.devolucionEducador,
      fechaLogro: fmtFecha(creada.fechaLogro),
      validadoPor: creada.validadoPor,
      updatedAt: creada.updatedAt.toISOString(),
    };
  }

  async actualizarMetaRover(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    metaId: number,
    dto: ActualizarMetaPlanPersonalDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para editar metas de este Plan Personal');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { ramaCodigo: 'ROVERS' });
    } else {
      this.assertPropioEnRamaActual(ctx, { ramaCodigo: 'ROVERS' });
    }
    if ((dto.devolucionEducador !== undefined || dto.validado !== undefined) && !ctx.puedeValidar) {
      throw new ForbiddenException(
        'Solo los educadores pueden registrar devolución o validación en una meta',
      );
    }

    const existente = await this.prisma.metaPlanPersonal.findUnique({ where: { id: metaId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Meta del Plan Personal no encontrada');
    }
    if (!ctx.puedeValidar && existente.validadoPorId !== null) {
      throw new ForbiddenException('Esta meta ya fue validada por un educador');
    }

    const nuevoEstado = dto.estado ?? existente.estado;
    // La validación acompaña una meta lograda: si deja de estar LOGRADA, se cae la firma.
    const validadoPorId =
      nuevoEstado !== EstadoMetaRover.LOGRADA
        ? null
        : dto.validado !== undefined
          ? dto.validado
            ? actor.sub
            : null
          : undefined;
    let fechaLogro = parsearFechaOpcional(dto.fechaLogro);
    if (fechaLogro === undefined) {
      if (dto.estado === EstadoMetaRover.LOGRADA && !existente.fechaLogro) {
        fechaLogro = hoyUtc();
      } else if (dto.estado && dto.estado !== EstadoMetaRover.LOGRADA) {
        fechaLogro = null;
      }
    }

    const guardada = await this.prisma.metaPlanPersonal.update({
      where: { id: metaId },
      data: {
        ...(dto.ruta !== undefined ? { ruta: dto.ruta } : {}),
        ...(dto.titulo !== undefined ? { titulo: dto.titulo.trim() } : {}),
        ...(dto.acciones !== undefined ? { acciones: dto.acciones?.trim() || null } : {}),
        ...(dto.plazo !== undefined ? { plazo: dto.plazo?.trim() || null } : {}),
        ...(dto.recursos !== undefined ? { recursos: dto.recursos?.trim() || null } : {}),
        estado: nuevoEstado,
        ...(dto.autoevaluacion !== undefined
          ? { autoevaluacion: dto.autoevaluacion?.trim() || null }
          : {}),
        ...(dto.devolucionEducador !== undefined
          ? { devolucionEducador: dto.devolucionEducador?.trim() || null }
          : {}),
        ...(fechaLogro !== undefined ? { fechaLogro } : {}),
        ...(validadoPorId !== undefined ? { validadoPorId } : {}),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    if (nuevoEstado === EstadoMetaRover.LOGRADA && existente.estado !== EstadoMetaRover.LOGRADA) {
      await this.avisarLogro(
        actor,
        usuarioId,
        `¡Meta lograda! ${guardada.titulo}`,
        `Se marcó como lograda la meta «${guardada.titulo}» de tu Plan Personal. ¡Felicitaciones! Podés verla en Mi espacio > Mi progresión.`,
      );
    }

    return {
      id: guardada.id,
      ruta: guardada.ruta,
      competenciaCodigo: guardada.competenciaCodigo,
      titulo: guardada.titulo,
      acciones: guardada.acciones,
      plazo: guardada.plazo,
      recursos: guardada.recursos,
      estado: guardada.estado,
      autoevaluacion: guardada.autoevaluacion,
      devolucionEducador: guardada.devolucionEducador,
      fechaLogro: fmtFecha(guardada.fechaLogro),
      validadoPor: guardada.validadoPor,
      updatedAt: guardada.updatedAt.toISOString(),
    };
  }

  async eliminarMetaRover(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    metaId: number,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para eliminar metas de este Plan Personal');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { ramaCodigo: 'ROVERS' });
    } else {
      this.assertPropioEnRamaActual(ctx, { ramaCodigo: 'ROVERS' });
    }

    const existente = await this.prisma.metaPlanPersonal.findUnique({ where: { id: metaId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Meta del Plan Personal no encontrada');
    }
    if (!ctx.puedeValidar && existente.validadoPorId !== null) {
      throw new ForbiddenException('Esta meta ya fue validada por un educador');
    }

    await this.prisma.metaPlanPersonal.delete({ where: { id: metaId } });
    return { id: metaId, eliminada: true };
  }

  // ---------------- Experiencias de Rama (Proyectos, Rallys, Raids, Descubiertas, Tutorías) ----------------

  async listarExperienciasRama(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    q: ListarExperienciasQueryDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);

    const experienciasDb = await this.prisma.experienciaRamaMiembro.findMany({
      where: {
        usuarioId,
        ...(q.ramaCodigo ? { ramaCodigo: q.ramaCodigo } : {}),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
    });

    return {
      usuarioId,
      ramaCodigo: q.ramaCodigo ?? null,
      esPropio: ctx.esPropio,
      puedeEditar: ctx.puedeEditar,
      puedeValidar: ctx.puedeValidar,
      experiencias: experienciasDb.map((e) => ({
        id: e.id,
        ramaCodigo: e.ramaCodigo,
        tipo: e.tipo,
        campoAccion: e.campoAccion,
        titulo: e.titulo,
        rol: e.rol,
        etapaProyecto: e.etapaProyecto,
        fechaInicio: fmtFecha(e.fechaInicio),
        fechaFin: fmtFecha(e.fechaFin),
        notas: e.notas,
        validadoPor: e.validadoPor,
        fechaValidacion: fmtFecha(e.fechaValidacion),
      })),
    };
  }

  async crearExperienciaRama(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: CrearExperienciaRamaDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para registrar experiencias en este perfil');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, { ramaCodigo: dto.ramaCodigo });
    } else {
      this.assertPropioEnRamaActual(ctx, { ramaCodigo: dto.ramaCodigo });
    }

    const creada = await this.prisma.experienciaRamaMiembro.create({
      data: {
        usuarioId,
        ramaCodigo: dto.ramaCodigo,
        tipo: dto.tipo,
        campoAccion: dto.campoAccion ?? null,
        titulo: dto.titulo.trim(),
        rol: dto.rol,
        etapaProyecto: dto.etapaProyecto ?? null,
        fechaInicio: parsearFechaOpcional(dto.fechaInicio) ?? null,
        fechaFin: parsearFechaOpcional(dto.fechaFin) ?? null,
        notas: dto.notas?.trim() || null,
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      id: creada.id,
      ramaCodigo: creada.ramaCodigo,
      tipo: creada.tipo,
      campoAccion: creada.campoAccion,
      titulo: creada.titulo,
      rol: creada.rol,
      etapaProyecto: creada.etapaProyecto,
      fechaInicio: fmtFecha(creada.fechaInicio),
      fechaFin: fmtFecha(creada.fechaFin),
      notas: creada.notas,
      validadoPor: creada.validadoPor,
      fechaValidacion: fmtFecha(creada.fechaValidacion),
    };
  }

  async actualizarExperienciaRama(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    experienciaId: number,
    dto: ActualizarExperienciaRamaDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para editar experiencias de este perfil');
    }
    if (dto.validado !== undefined && !ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden validar proyectos o experiencias');
    }

    const existente = await this.prisma.experienciaRamaMiembro.findUnique({
      where: { id: experienciaId },
    });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Experiencia no encontrada');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, {
        ramaCodigo: existente.ramaCodigo as 'CAMINANTES' | 'ROVERS',
      });
    } else {
      this.assertPropioEnRamaActual(ctx, {
        ramaCodigo: existente.ramaCodigo as 'CAMINANTES' | 'ROVERS',
      });
    }
    if (!ctx.puedeValidar && existente.validadoPorId !== null) {
      throw new ForbiddenException('Esta experiencia ya fue validada por un educador');
    }

    const fechaInicio = parsearFechaOpcional(dto.fechaInicio);
    const fechaFin = parsearFechaOpcional(dto.fechaFin);

    const guardada = await this.prisma.experienciaRamaMiembro.update({
      where: { id: experienciaId },
      data: {
        ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
        ...(dto.campoAccion !== undefined ? { campoAccion: dto.campoAccion } : {}),
        ...(dto.titulo !== undefined ? { titulo: dto.titulo.trim() } : {}),
        ...(dto.rol !== undefined ? { rol: dto.rol } : {}),
        ...(dto.etapaProyecto !== undefined ? { etapaProyecto: dto.etapaProyecto } : {}),
        ...(fechaInicio !== undefined ? { fechaInicio } : {}),
        ...(fechaFin !== undefined ? { fechaFin } : {}),
        ...(dto.notas !== undefined ? { notas: dto.notas?.trim() || null } : {}),
        ...(dto.validado !== undefined
          ? {
              validadoPorId: dto.validado ? actor.sub : null,
              fechaValidacion: dto.validado ? hoyUtc() : null,
            }
          : {}),
      },
      include: {
        validadoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return {
      id: guardada.id,
      ramaCodigo: guardada.ramaCodigo,
      tipo: guardada.tipo,
      campoAccion: guardada.campoAccion,
      titulo: guardada.titulo,
      rol: guardada.rol,
      etapaProyecto: guardada.etapaProyecto,
      fechaInicio: fmtFecha(guardada.fechaInicio),
      fechaFin: fmtFecha(guardada.fechaFin),
      notas: guardada.notas,
      validadoPor: guardada.validadoPor,
      fechaValidacion: fmtFecha(guardada.fechaValidacion),
    };
  }

  async eliminarExperienciaRama(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    experienciaId: number,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeEditar) {
      throw new ForbiddenException('No tenés permiso para eliminar experiencias de este perfil');
    }

    const existente = await this.prisma.experienciaRamaMiembro.findUnique({
      where: { id: experienciaId },
    });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Experiencia no encontrada');
    }
    if (!ctx.esPropio) {
      await this.assertPuedeGestionarMazoORamaCodigo(actor, {
        ramaCodigo: existente.ramaCodigo as 'CAMINANTES' | 'ROVERS',
      });
    } else {
      this.assertPropioEnRamaActual(ctx, {
        ramaCodigo: existente.ramaCodigo as 'CAMINANTES' | 'ROVERS',
      });
    }
    if (!ctx.puedeValidar && existente.validadoPorId !== null) {
      throw new ForbiddenException(
        'Esta experiencia ya fue validada por un educador y no puede eliminarse',
      );
    }

    await this.prisma.experienciaRamaMiembro.delete({ where: { id: experienciaId } });
    return { id: experienciaId, eliminada: true };
  }

  // ---------------- Insignias, Promesa, Especialidades y Reconocimientos ----------------

  async listarInsigniasMiembro(actor: AuthUser, alcance: AlcanceAcceso, usuarioId: number) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);

    const insigniasDb = await this.prisma.insigniaMiembro.findMany({
      where: { usuarioId },
      include: {
        rama: { select: { id: true, nombre: true } },
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: [{ fechaEntrega: 'desc' }, { id: 'desc' }],
    });

    return {
      usuarioId,
      esPropio: ctx.esPropio,
      puedeEditar: ctx.puedeValidar,
      insignias: insigniasDb.map((i) => ({
        id: i.id,
        ramaId: i.ramaId,
        rama: i.rama,
        tipo: i.tipo,
        nombre: i.nombre,
        area: i.area,
        fase: i.fase,
        personaExperta: i.personaExperta,
        estadoEntrega: i.estadoEntrega ?? EstadoEntregaInsignia.ENTREGADA,
        fechaEntrega: fmtFecha(i.fechaEntrega),
        observaciones: i.observaciones,
        registradoPor: i.registradoPor,
      })),
    };
  }

  async crearInsigniaMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    dto: CrearInsigniaMiembroDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden registrar insignias o entregas');
    }

    if (dto.ramaId) {
      const rama = await this.prisma.rama.findUnique({
        where: { id: dto.ramaId },
        select: { id: true },
      });
      if (!rama) throw new BadRequestException('La rama seleccionada no existe');
      if (ctx.alcance.tipo === 'UNIDAD') {
        await this.assertPuedeGestionarRama(ctx.alcance, dto.ramaId);
      }
    }

    const estadoEntrega = dto.estadoEntrega ?? EstadoEntregaInsignia.ENTREGADA;
    const fechaEntrega =
      estadoEntrega === EstadoEntregaInsignia.PENDIENTE_ENTREGA
        ? null
        : (parsearFechaOpcional(dto.fechaEntrega) ?? null);

    const creada = await this.prisma.insigniaMiembro.create({
      data: {
        usuarioId,
        ramaId: dto.ramaId ?? null,
        tipo: dto.tipo,
        nombre: dto.nombre.trim(),
        area: dto.area?.trim() || null,
        fase: dto.fase ?? null,
        personaExperta: dto.personaExperta?.trim() || null,
        estadoEntrega,
        fechaEntrega,
        observaciones: dto.observaciones?.trim() || null,
        registradoPorId: actor.sub,
      },
      include: {
        rama: { select: { id: true, nombre: true } },
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    if (estadoEntrega === EstadoEntregaInsignia.ENTREGADA) {
      await this.avisarLogro(
        actor,
        usuarioId,
        `¡Nueva insignia! ${creada.nombre}`,
        `Se registró «${creada.nombre}» en tu progresión. ¡Felicitaciones! Podés verla en Mi espacio > Mi progresión.`,
      );
    }

    return {
      id: creada.id,
      ramaId: creada.ramaId,
      rama: creada.rama,
      tipo: creada.tipo,
      nombre: creada.nombre,
      area: creada.area,
      fase: creada.fase,
      personaExperta: creada.personaExperta,
      estadoEntrega: creada.estadoEntrega ?? estadoEntrega,
      fechaEntrega: fmtFecha(creada.fechaEntrega),
      observaciones: creada.observaciones,
      registradoPor: creada.registradoPor,
    };
  }

  async actualizarInsigniaMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    insigniaId: number,
    dto: ActualizarInsigniaMiembroDto,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden editar insignias o entregas');
    }

    const existente = await this.prisma.insigniaMiembro.findUnique({ where: { id: insigniaId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Insignia no encontrada');
    }

    if (ctx.alcance.tipo === 'UNIDAD' && existente.ramaId != null) {
      await this.assertPuedeGestionarRama(ctx.alcance, existente.ramaId);
    }

    if (dto.ramaId) {
      const rama = await this.prisma.rama.findUnique({
        where: { id: dto.ramaId },
        select: { id: true },
      });
      if (!rama) throw new BadRequestException('La rama seleccionada no existe');
      if (ctx.alcance.tipo === 'UNIDAD') {
        await this.assertPuedeGestionarRama(ctx.alcance, dto.ramaId);
      }
    }

    const pasaAEntregada =
      dto.estadoEntrega === EstadoEntregaInsignia.ENTREGADA &&
      existente.estadoEntrega !== EstadoEntregaInsignia.ENTREGADA;
    const pasaAPendiente = dto.estadoEntrega === EstadoEntregaInsignia.PENDIENTE_ENTREGA;
    const fechaParsed = parsearFechaOpcional(dto.fechaEntrega);
    const fechaEntregaData = pasaAPendiente
      ? null
      : fechaParsed !== undefined
        ? fechaParsed
        : pasaAEntregada && !existente.fechaEntrega
          ? hoyUtc()
          : undefined;

    const guardada = await this.prisma.insigniaMiembro.update({
      where: { id: insigniaId },
      data: {
        ...(dto.ramaId !== undefined ? { ramaId: dto.ramaId } : {}),
        ...(dto.tipo !== undefined ? { tipo: dto.tipo } : {}),
        ...(dto.nombre !== undefined ? { nombre: dto.nombre.trim() } : {}),
        ...(dto.area !== undefined ? { area: dto.area?.trim() || null } : {}),
        ...(dto.fase !== undefined ? { fase: dto.fase } : {}),
        ...(dto.personaExperta !== undefined
          ? { personaExperta: dto.personaExperta?.trim() || null }
          : {}),
        ...(dto.estadoEntrega !== undefined ? { estadoEntrega: dto.estadoEntrega } : {}),
        ...(fechaEntregaData !== undefined ? { fechaEntrega: fechaEntregaData } : {}),
        ...(dto.observaciones !== undefined
          ? { observaciones: dto.observaciones?.trim() || null }
          : {}),
      },
      include: {
        rama: { select: { id: true, nombre: true } },
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    if (pasaAEntregada) {
      await this.avisarLogro(
        actor,
        usuarioId,
        `¡Insignia entregada! ${guardada.nombre}`,
        `Se entregó «${guardada.nombre}» en tu progresión. ¡Felicitaciones! Podés verla en Mi espacio > Mi progresión.`,
      );
    }

    return {
      id: guardada.id,
      ramaId: guardada.ramaId,
      rama: guardada.rama,
      tipo: guardada.tipo,
      nombre: guardada.nombre,
      area: guardada.area,
      fase: guardada.fase,
      personaExperta: guardada.personaExperta,
      estadoEntrega: guardada.estadoEntrega ?? existente.estadoEntrega ?? EstadoEntregaInsignia.ENTREGADA,
      fechaEntrega: fmtFecha(guardada.fechaEntrega),
      observaciones: guardada.observaciones,
      registradoPor: guardada.registradoPor,
    };
  }

  async crearInsigniasLote(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: CrearInsigniasLoteDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('Solo los educadores pueden asignar insignias en masa');
    }
    if (dto.usuariosIds.includes(actor.sub)) {
      throw new ForbiddenException('No podés asignarte insignias a vos mismo');
    }

    const nombreLimpio = dto.nombre.trim();
    const [miembros, rama] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { id: { in: dto.usuariosIds }, activo: true },
        select: {
          id: true,
          nombre: true,
          apellido: true,
          asignaciones: {
            where: { activo: true },
            orderBy: [{ esPrincipal: 'desc' }, { id: 'asc' }],
            select: {
              unidadId: true,
              unidad: { select: { ramaId: true } },
            },
          },
        },
      }),
      dto.ramaId
        ? this.prisma.rama.findUnique({ where: { id: dto.ramaId }, select: { id: true } })
        : Promise.resolve(null),
    ]);

    if (dto.ramaId && !rama) {
      throw new BadRequestException('La rama seleccionada no existe');
    }
    if (dto.ramaId && alcance.tipo === 'UNIDAD') {
      await this.assertPuedeGestionarRama(alcance, dto.ramaId);
    }
    if (miembros.length !== dto.usuariosIds.length) {
      throw new NotFoundException('Alguno de los protagonistas seleccionados no existe o está inactivo');
    }

    for (const m of miembros) {
      this.assertMiembroEnAlcance(
        actor,
        alcance,
        m.asignaciones.map((a) => a.unidadId),
      );
    }

    const estadoEntrega = dto.estadoEntrega ?? EstadoEntregaInsignia.ENTREGADA;
    const fechaEntrega =
      estadoEntrega === EstadoEntregaInsignia.PENDIENTE_ENTREGA
        ? null
        : (parsearFechaOpcional(dto.fechaEntrega) ?? hoyUtc());

    // Evitar duplicar insignias pendientes con mismo tipo y nombre (sin distinguir mayúsculas)
    const pendientesExistentes = await this.prisma.insigniaMiembro.findMany({
      where: {
        usuarioId: { in: dto.usuariosIds },
        tipo: dto.tipo,
        estadoEntrega: EstadoEntregaInsignia.PENDIENTE_ENTREGA,
      },
      select: { usuarioId: true, nombre: true },
    });
    const nombreNorm = nombreLimpio.toLocaleLowerCase('es');
    const yaPendientes = new Set(
      pendientesExistentes
        .filter((p) => p.nombre.trim().toLocaleLowerCase('es') === nombreNorm)
        .map((p) => p.usuarioId),
    );

    const destinos = miembros.filter((m) => !yaPendientes.has(m.id));
    const omitidasDuplicadas = miembros.length - destinos.length;

    if (destinos.length === 0) {
      return { creadas: 0, omitidasDuplicadas, ids: [] as number[] };
    }

    const creadas = await this.prisma.$transaction(async (tx) => {
      const resultados: { id: number; usuarioId: number }[] = [];
      for (const m of destinos) {
        const ramaFallback = m.asignaciones.find((a) => a.unidad?.ramaId != null)?.unidad?.ramaId ?? null;
        const creada = await tx.insigniaMiembro.create({
          data: {
            usuarioId: m.id,
            ramaId: dto.ramaId ?? ramaFallback,
            tipo: dto.tipo,
            nombre: nombreLimpio,
            area: dto.area?.trim() || null,
            fase: dto.fase ?? null,
            personaExperta: dto.personaExperta?.trim() || null,
            estadoEntrega,
            fechaEntrega,
            observaciones: dto.observaciones?.trim() || null,
            registradoPorId: actor.sub,
          },
          select: { id: true, usuarioId: true },
        });
        resultados.push(creada);
      }
      return resultados;
    });

    if (estadoEntrega === EstadoEntregaInsignia.ENTREGADA) {
      for (const c of creadas) {
        await this.avisarLogro(
          actor,
          c.usuarioId,
          `¡Nueva insignia! ${nombreLimpio}`,
          `Se registró «${nombreLimpio}» en tu progresión. ¡Felicitaciones! Podés verla en Mi espacio > Mi progresión.`,
        );
      }
    }

    return {
      creadas: creadas.length,
      omitidasDuplicadas,
      ids: creadas.map((c) => c.id),
    };
  }

  async listarCeremoniasPendientes(
    actor: AuthUser,
    alcanceModulo: AlcanceAcceso,
    unidadId?: number,
  ) {
    const alcance = alcanceSobreMiembros(actor, alcanceModulo);
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('La bandeja de ceremonias es solo para educadores');
    }
    if (unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, unidadId);
    }

    const filtroUsuarios = filtroUsuariosPorAlcance(alcance);
    const whereUsuario: Prisma.UsuarioWhereInput = {
      activo: true,
      id: { not: actor.sub },
      ...filtroUsuarios,
      ...(unidadId !== undefined
        ? { asignaciones: { some: { activo: true, unidadId } } }
        : {}),
    };

    let ramaIdsPermitidas: number[] | null = null;
    if (alcance.tipo === 'UNIDAD' && typeof this.prisma.unidadOrganizativa?.findMany === 'function') {
      const unidadesFiltro = unidadId !== undefined ? [unidadId] : alcance.unidadIds;
      const uRows =
        (await this.prisma.unidadOrganizativa.findMany({
          where: { id: { in: unidadesFiltro } },
          select: { ramaId: true },
        })) ?? [];
      ramaIdsPermitidas = [...new Set(uRows.map((u) => u.ramaId).filter((r): r is number => r != null))];
    }

    const pendientes = await this.prisma.insigniaMiembro.findMany({
      where: {
        estadoEntrega: EstadoEntregaInsignia.PENDIENTE_ENTREGA,
        usuario: whereUsuario,
        ...(ramaIdsPermitidas !== null
          ? { OR: [{ ramaId: null }, ...(ramaIdsPermitidas.length > 0 ? [{ ramaId: { in: ramaIdsPermitidas } }] : [])] }
          : {}),
      },
      include: {
        rama: { select: { id: true, nombre: true } },
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            asignaciones: {
              where: { activo: true },
              orderBy: [{ esPrincipal: 'desc' }, { id: 'asc' }],
              select: {
                unidadId: true,
                unidad: { select: { id: true, nombre: true, rama: { select: { nombre: true } } } },
              },
            },
          },
        },
        registradoPor: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: [{ tipo: 'asc' }, { nombre: 'asc' }, { createdAt: 'asc' }],
    });

    const resumenMap = new Map<
      string,
      { tipo: string; nombre: string; ramaNombre: string | null; cantidad: number }
    >();

    const items = pendientes.map((p) => {
      const asig = p.usuario.asignaciones[0];
      const ramaNombre = p.rama?.nombre ?? asig?.unidad?.rama?.nombre ?? null;
      const key = `${p.tipo}::${p.nombre.trim().toLocaleLowerCase('es')}::${(ramaNombre ?? '').toLocaleLowerCase('es')}`;
      const existing = resumenMap.get(key);
      if (existing) {
        existing.cantidad += 1;
      } else {
        resumenMap.set(key, {
          tipo: p.tipo,
          nombre: p.nombre.trim(),
          ramaNombre,
          cantidad: 1,
        });
      }

      return {
        id: p.id,
        usuarioId: p.usuarioId,
        nombreMiembro: p.usuario.nombre,
        apellidoMiembro: p.usuario.apellido,
        unidadId: asig?.unidad?.id ?? null,
        unidadNombre: asig?.unidad?.nombre ?? null,
        ramaId: p.ramaId,
        ramaNombre,
        tipo: p.tipo,
        nombre: p.nombre,
        area: p.area,
        observaciones: p.observaciones,
        createdAt: p.createdAt.toISOString(),
        registradoPor: p.registradoPor,
      };
    });

    const resumenCompras = [...resumenMap.values()].sort(
      (a, b) =>
        (a.ramaNombre ?? '').localeCompare(b.ramaNombre ?? '', 'es') ||
        a.tipo.localeCompare(b.tipo) ||
        a.nombre.localeCompare(b.nombre, 'es'),
    );

    return {
      totalPendientes: items.length,
      resumenCompras,
      items,
    };
  }

  async entregarInsigniasLote(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: EntregarInsigniasLoteDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('Solo los educadores pueden registrar entregas de ceremonia');
    }

    const insignias = await this.prisma.insigniaMiembro.findMany({
      where: { id: { in: dto.insigniasIds } },
      select: {
        id: true,
        usuarioId: true,
        ramaId: true,
        nombre: true,
        estadoEntrega: true,
        usuario: {
          select: {
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });

    if (insignias.length !== dto.insigniasIds.length) {
      throw new NotFoundException('Alguna de las insignias seleccionadas no existe');
    }

    for (const ins of insignias) {
      if (ins.usuarioId === actor.sub) {
        throw new ForbiddenException('No podés entregarte insignias a vos mismo');
      }
      this.assertMiembroEnAlcance(
        actor,
        alcance,
        ins.usuario.asignaciones.map((a) => a.unidadId),
      );
      if (alcance.tipo === 'UNIDAD' && ins.ramaId != null) {
        await this.assertPuedeGestionarRama(alcance, ins.ramaId);
      }
    }

    const pendientes = insignias.filter(
      (ins) => ins.estadoEntrega === EstadoEntregaInsignia.PENDIENTE_ENTREGA,
    );
    const fechaEntrega = parsearFechaOpcional(dto.fechaEntrega) ?? hoyUtc();

    if (pendientes.length === 0) {
      return {
        entregadas: 0,
        omitidas: insignias.length,
        fechaEntrega: fmtFecha(fechaEntrega),
      };
    }

    const idsPendientes = pendientes.map((p) => p.id);
    const result = await this.prisma.$transaction(async (tx) =>
      tx.insigniaMiembro.updateMany({
        where: {
          id: { in: idsPendientes },
          estadoEntrega: EstadoEntregaInsignia.PENDIENTE_ENTREGA,
        },
        data: {
          estadoEntrega: EstadoEntregaInsignia.ENTREGADA,
          fechaEntrega,
        },
      }),
    );

    for (const ins of pendientes) {
      await this.avisarLogro(
        actor,
        ins.usuarioId,
        `¡Insignia entregada! ${ins.nombre}`,
        `Recibiste «${ins.nombre}» en ceremonia. ¡Felicitaciones! Podés verla en Mi espacio > Mi progresión.`,
      );
    }

    return {
      entregadas: result.count,
      omitidas: insignias.length - result.count,
      fechaEntrega: fmtFecha(fechaEntrega),
    };
  }

  async actualizarHitoLote(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    dto: ActualizarHitoLoteDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('Solo los educadores pueden validar hitos en masa');
    }
    if (dto.usuariosIds.includes(actor.sub)) {
      throw new ForbiddenException('No podés validar tu propia progresión');
    }

    const [miembros, hito] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { id: { in: dto.usuariosIds }, activo: true },
        select: {
          id: true,
          asignaciones: { where: { activo: true }, select: { unidadId: true } },
        },
      }),
      this.prisma.hitoProgresion.findUnique({
        where: { id: dto.hitoId },
        select: {
          id: true,
          activo: true,
          titulo: true,
          etapa: { select: { id: true, ramaId: true, activa: true } },
        },
      }),
    ]);

    if (!hito) throw new NotFoundException('Hito de progresión no encontrado');
    if (miembros.length !== dto.usuariosIds.length) {
      throw new NotFoundException('Alguno de los protagonistas seleccionados no existe o está inactivo');
    }

    for (const m of miembros) {
      this.assertMiembroEnAlcance(
        actor,
        alcance,
        m.asignaciones.map((a) => a.unidadId),
      );
    }
    if (alcance.tipo === 'UNIDAD' && hito.etapa?.ramaId != null) {
      await this.assertPuedeGestionarRama(alcance, hito.etapa.ramaId);
    }
    if (dto.estado !== 'PENDIENTE' && (!hito.activo || (hito.etapa && !hito.etapa.activa))) {
      throw new BadRequestException('No se puede registrar avance sobre un hito o etapa inactiva');
    }

    if (dto.estado === 'PENDIENTE') {
      const del = await this.prisma.$transaction(async (tx) =>
        tx.progresoMiembro.deleteMany({
          where: { usuarioId: { in: dto.usuariosIds }, hitoId: dto.hitoId },
        }),
      );
      return { actualizados: del.count, estado: 'PENDIENTE' as const };
    }

    const fechaLogro =
      dto.estado === EstadoProgresoMiembro.LOGRADO
        ? (parsearFechaOpcional(dto.fechaLogro) ?? hoyUtc())
        : null;

    const previosLogrados =
      dto.estado === EstadoProgresoMiembro.LOGRADO
        ? new Set(
            (
              await this.prisma.progresoMiembro.findMany({
                where: {
                  usuarioId: { in: dto.usuariosIds },
                  hitoId: dto.hitoId,
                  estado: EstadoProgresoMiembro.LOGRADO,
                },
                select: { usuarioId: true },
              })
            ).map((p) => p.usuarioId),
          )
        : new Set<number>();

    const nuevoEstado: EstadoProgresoMiembro = dto.estado;
    const observaciones = dto.observaciones !== undefined ? dto.observaciones?.trim() || null : undefined;

    await this.prisma.$transaction(async (tx) => {
      for (const uid of dto.usuariosIds) {
        await tx.progresoMiembro.upsert({
          where: { usuarioId_hitoId: { usuarioId: uid, hitoId: dto.hitoId } },
          create: {
            usuarioId: uid,
            hitoId: dto.hitoId,
            estado: nuevoEstado,
            fechaLogro,
            validadoPorId: actor.sub,
            observaciones: observaciones ?? null,
          },
          update: {
            estado: nuevoEstado,
            fechaLogro,
            validadoPorId: actor.sub,
            ...(observaciones !== undefined ? { observaciones } : {}),
          },
        });
      }
    });

    if (dto.estado === EstadoProgresoMiembro.LOGRADO) {
      for (const uid of dto.usuariosIds) {
        if (previosLogrados.has(uid)) continue;
        await this.avisarLogro(
          actor,
          uid,
          `¡Lograste un objetivo! ${hito.titulo}`,
          `Tu educador registró como logrado «${hito.titulo}» en tu progresión. ¡Felicitaciones! Podés verlo en Mi espacio > Mi progresión.`,
        );
      }
    }

    return { actualizados: dto.usuariosIds.length, estado: dto.estado };
  }

  async eliminarInsigniaMiembro(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    usuarioId: number,
    insigniaId: number,
  ) {
    const ctx = await this.resolverContextoMiembro(actor, alcance, usuarioId);
    if (!ctx.puedeValidar) {
      throw new ForbiddenException('Solo los educadores pueden eliminar insignias');
    }

    const existente = await this.prisma.insigniaMiembro.findUnique({ where: { id: insigniaId } });
    if (!existente || existente.usuarioId !== usuarioId) {
      throw new NotFoundException('Insignia no encontrada');
    }
    if (ctx.alcance.tipo === 'UNIDAD' && existente.ramaId != null) {
      await this.assertPuedeGestionarRama(ctx.alcance, existente.ramaId);
    }

    await this.prisma.insigniaMiembro.delete({ where: { id: insigniaId } });
    return { id: insigniaId, eliminada: true };
  }
}
