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
  EstadoCampamento,
  EstadoCargo,
  TipoRubro,
  type CargoMiembro,
  type Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import {
  assertUnidadEnAlcance,
  filtroUsuariosPorAlcance,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { fechaIsoArgentinaHoy, finDelDiaArgentina, parsearDiaCalendario } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  aCentavos,
  calcularMontosCargo,
  deCentavos,
  esProtagonistaEnFamilia,
  liberarMontoPagadoDeCargoEnTx,
  lockFilasPorIds,
  prepararGrupoFamiliarCalculo,
  SELECT_GRUPO_FAMILIAR_CALCULO,
  TX_MASIVA,
} from '../tesoreria/tesoreria-shared.js';
import type {
  CheckinCampamentoDto,
  CrearCampamentoDto,
  EditarCampamentoDto,
  GestionarInscripcionDto,
  ListarCampamentosQueryDto,
  ResponderCampamentoDto,
  RetiroCampamentoDto,
} from './campamentos.dto.js';

export type CrearCampamentoInput = Omit<
  CrearCampamentoDto,
  | 'estado'
  | 'destinatarioTipo'
  | 'costoBase'
  | 'permiteDescuentoHermanos'
  | 'notificarAviso'
  | 'notificarPush'
  | 'notificarEmail'
> & {
  estado?: 'BORRADOR' | 'PUBLICADO';
  destinatarioTipo?: 'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES' | 'USUARIOS';
  costoBase?: number;
  permiteDescuentoHermanos?: boolean;
  notificarAviso?: boolean;
  notificarPush?: boolean;
  notificarEmail?: boolean;
};

@Injectable()
export class CampamentosService {
  private readonly logger = new Logger(CampamentosService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  private runInTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction
      ? this.prisma.$transaction(fn, TX_MASIVA)
      : fn(this.prisma as unknown as Prisma.TransactionClient);
  }

  /**
   * Toma el campamento en exclusiva dentro de la transacción: dos operaciones sobre el mismo
   * campamento (editar, dar de baja, responder, eliminar) se ejecutan una después de la otra.
   * Sin esto, dos bajas simultáneas (un doble toque alcanza) leían el mismo monto pagado y lo
   * acreditaban dos veces como saldo a favor.
   */
  private async bloquearCampamentoEnTx(tx: Prisma.TransactionClient, campamentoId: number): Promise<void> {
    await lockFilasPorIds(tx, 'campamentos', [campamentoId]);
  }

  /**
   * Bloquea los cargos y los vuelve a leer: un cobro registrado entre la lectura previa y la
   * transacción cambia `montoPagado`, y anular con el dato viejo perdía ese pago.
   */
  private async releerCargosBloqueadosEnTx(
    tx: Prisma.TransactionClient,
    cargoIds: Array<number | null | undefined>,
  ): Promise<Map<number, { id: number; montoPagado: Prisma.Decimal | number; estado: EstadoCargo }>> {
    const ids = [...new Set(cargoIds.filter((id): id is number => typeof id === 'number'))];
    const res = new Map<number, { id: number; montoPagado: Prisma.Decimal | number; estado: EstadoCargo }>();
    if (ids.length === 0) return res;
    await lockFilasPorIds(tx, 'cargos_miembro', ids);
    if (!tx.cargoMiembro?.findMany) return res;
    const cargos = await tx.cargoMiembro.findMany({
      where: { id: { in: ids } },
      select: { id: true, montoPagado: true, estado: true },
    });
    for (const c of Array.isArray(cargos) ? cargos : []) res.set(c.id, c);
    return res;
  }

  private assertGestionPermitida(alcance: AlcanceAcceso, mensaje: string): void {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException(mensaje);
    }
  }

  private normalizarUnidadesIds(
    unidadesIds?: readonly number[],
    unidadId?: number | null,
  ): number[] {
    if (unidadesIds !== undefined) {
      return [...new Set(unidadesIds)];
    }
    if (unidadId != null) {
      return [unidadId];
    }
    return [];
  }

  private mapearUnidadesCampamento(camp: {
    unidadId: number | null;
    unidad?: { id: number; nombre: string } | null;
    unidades?: Array<{ unidadId?: number; unidad?: { id: number; nombre: string } | null }>;
  }): {
    unidades: Array<{ id: number; nombre: string }>;
    unidadesIds: number[];
    unidadNombre: string | null;
  } {
    const desdeRelacion = (camp.unidades ?? [])
      .map((u) => u.unidad)
      .filter((u): u is { id: number; nombre: string } => Boolean(u));
    const unidades =
      desdeRelacion.length > 0 ? desdeRelacion : camp.unidad ? [camp.unidad] : [];
    const unidadesIds =
      unidades.length > 0
        ? unidades.map((u) => u.id)
        : (camp.unidades ?? [])
              .map((u) => u.unidadId)
              .filter((id): id is number => typeof id === 'number').length > 0
          ? (camp.unidades ?? [])
              .map((u) => u.unidadId)
              .filter((id): id is number => typeof id === 'number')
          : camp.unidadId != null
            ? [camp.unidadId]
            : [];
    const unidadNombre =
      unidades.length > 0
        ? unidades.map((u) => u.nombre).join(', ')
        : (camp.unidad?.nombre ?? null);
    return { unidades, unidadesIds, unidadNombre };
  }

  /**
   * Acceso a un campamento según las unidades a las que está dirigido:
   * - `TOTAL`: alcance global, o una unidad que cubre todas las del campamento. Puede editarlo y borrarlo.
   * - `PARCIAL`: cubre solo algunas. Ve y gestiona únicamente a los inscriptos de sus unidades.
   * Quien lo creó ya no conserva acceso por eso: si cambia de unidad, lo pierde. La única excepción
   * es un campamento por invitación sin unidades, que no tiene otra unidad que lo gestione.
   */
  private accesoCampamento(
    alcance: AlcanceAcceso,
    actorId: number,
    camp: {
      unidadId: number | null;
      creadoPorUsuarioId: number;
      destinatarioTipo?: DestinatarioAvisoTipo;
      unidades?: Array<{ unidadId?: number; unidad?: { id: number } | null }>;
    },
  ): 'TOTAL' | 'PARCIAL' {
    if (alcance.tipo === 'GLOBAL') return 'TOTAL';
    if (alcance.tipo === 'UNIDAD') {
      const ids = [
        ...new Set<number>([
          ...(camp.unidadId != null ? [camp.unidadId] : []),
          ...(camp.unidades ?? [])
            .map((u) => u.unidadId ?? u.unidad?.id)
            .filter((id): id is number => typeof id === 'number'),
        ]),
      ];
      if (ids.length === 0) {
        if (camp.destinatarioTipo !== DestinatarioAvisoTipo.USUARIOS) {
          // Campamento de todo el grupo: cada unidad ve y gestiona solo a sus propios miembros.
          return 'PARCIAL';
        }
        if (camp.creadoPorUsuarioId === actorId) {
          return 'TOTAL';
        }
      } else {
        const cubiertas = ids.filter((id) => alcance.unidadIds.includes(id)).length;
        if (cubiertas === ids.length) return 'TOTAL';
        if (cubiertas > 0) return 'PARCIAL';
      }
    }
    throw new ForbiddenException('Este campamento está fuera de su alcance');
  }

  private assertAccesoTotalCampamento(
    alcance: AlcanceAcceso,
    actorId: number,
    camp: Parameters<CampamentosService['accesoCampamento']>[2],
  ): void {
    if (this.accesoCampamento(alcance, actorId, camp) !== 'TOTAL') {
      throw new ForbiddenException(
        'Este campamento incluye otras unidades: editarlo o eliminarlo le corresponde a la jefatura de grupo.',
      );
    }
  }

  private async validarRubroCampamento(
    alcance: AlcanceAcceso,
    rubroId: number | null | undefined,
  ): Promise<void> {
    if (rubroId == null || !this.prisma.rubroContable?.findUnique) return;
    const rubro = await this.prisma.rubroContable.findUnique({
      where: { id: rubroId },
      select: { id: true, tipo: true, activo: true, unidadId: true },
    });
    if (!rubro || !rubro.activo) {
      throw new BadRequestException('El rubro seleccionado no existe o está inactivo');
    }
    if (rubro.tipo !== TipoRubro.INGRESO) {
      throw new BadRequestException('El rubro del campamento debe ser de tipo ingreso');
    }
    if (rubro.unidadId != null) {
      assertUnidadEnAlcance(alcance, rubro.unidadId);
    }
  }

  /** Inscriptos visibles para el actor: sin alcance global, solo los de sus unidades (y él mismo). */
  private filtroInscripcionesVisibles(alcance: AlcanceAcceso): Prisma.CampamentoInscripcionWhereInput | undefined {
    return alcance.tipo === 'GLOBAL' ? undefined : { usuario: filtroUsuariosPorAlcance(alcance) };
  }

  private parsearFechaLimite(fechaIso?: string | null): Date | null {
    if (!fechaIso) return null;
    return finDelDiaArgentina(fechaIso);
  }

  /** El cobro vence el mismo día que la fecha límite (que se guarda como el último instante de ese día). */
  private vencimientoDelCobro(fechaLimite: Date | null, fechaInicio: Date): Date {
    return fechaLimite ? parsearDiaCalendario(fechaIsoArgentinaHoy(fechaLimite)) : fechaInicio;
  }

  private formatearFechaCorta(fecha: Date): string {
    const d = fecha.toISOString().slice(0, 10);
    const [y, m, day] = d.split('-');
    return `${day}/${m}/${y}`;
  }

  private async validarYResolverInvitados(
    alcance: AlcanceAcceso,
    params: {
      destinatarioTipo: 'TODOS' | 'PROTAGONISTAS' | 'EDUCADORES' | 'USUARIOS';
      unidadesIds: number[];
      usuariosIds?: number[];
      excepcionesIds?: number[];
    },
  ): Promise<number[]> {
    const { destinatarioTipo, unidadesIds, usuariosIds, excepcionesIds } = params;

    if (alcance.tipo === 'UNIDAD') {
      if (destinatarioTipo !== 'USUARIOS') {
        if (unidadesIds.length === 0) {
          throw new ForbiddenException(
            'Solo un perfil global puede crear campamentos para todo el grupo',
          );
        }
        for (const uid of unidadesIds) {
          assertUnidadEnAlcance(alcance, uid);
        }
      } else {
        for (const uid of unidadesIds) {
          assertUnidadEnAlcance(alcance, uid);
        }
      }
    }

    if (unidadesIds.length > 0) {
      const activas = await this.prisma.unidadOrganizativa.findMany({
        where: { id: { in: unidadesIds }, activa: true },
        select: { id: true },
      });
      if (activas.length !== unidadesIds.length) {
        throw new BadRequestException('Una o más secciones seleccionadas no existen o están inactivas');
      }
    }

    let idsInvitados: number[] = [];
    if (destinatarioTipo === 'USUARIOS') {
      const idsUnicos = [...new Set(usuariosIds ?? [])];
      if (idsUnicos.length === 0) {
        throw new BadRequestException('Debés seleccionar al menos una persona invitada');
      }

      if (alcance.tipo === 'UNIDAD') {
        const enAlcance = await this.prisma.usuario.findMany({
          where: {
            AND: [{ id: { in: idsUnicos }, activo: true }, filtroUsuariosPorAlcance(alcance)],
          },
          select: { id: true },
        });
        if (enAlcance.length !== idsUnicos.length) {
          const permitidosSet = new Set(enAlcance.map((u) => u.id));
          const faltantes = idsUnicos.filter((id) => !permitidosSet.has(id));
          const fueraDeAlcance = await this.prisma.usuario.count({
            where: { id: { in: faltantes }, activo: true },
          });
          if (fueraDeAlcance > 0) {
            throw new ForbiddenException(
              'Uno o más miembros seleccionados están fuera de su alcance',
            );
          }
        }
        idsInvitados = enAlcance.map((u) => u.id);
      } else {
        const encontrados = await this.prisma.usuario.findMany({
          where: { id: { in: idsUnicos }, activo: true },
          select: { id: true },
        });
        idsInvitados = encontrados.map((u) => u.id);
      }
    } else {
      const excepciones = excepcionesIds?.length ? [...new Set(excepcionesIds)] : [];
      const whereUsuarios: Prisma.UsuarioWhereInput = {
        activo: true,
        ...(destinatarioTipo === 'PROTAGONISTAS' ? { tipoMiembro: 'PROTAGONISTA' } : {}),
        ...(destinatarioTipo === 'EDUCADORES' ? { tipoMiembro: 'EDUCADOR' } : {}),
        ...(excepciones.length > 0 ? { id: { notIn: excepciones } } : {}),
        asignaciones: {
          some: {
            activo: true,
            ...(unidadesIds.length > 0 ? { unidadId: { in: unidadesIds } } : {}),
          },
        },
      };
      const encontrados = await this.prisma.usuario.findMany({
        where: whereUsuarios,
        select: { id: true },
      });
      idsInvitados = encontrados.map((u) => u.id);
    }

    if (idsInvitados.length === 0) {
      throw new BadRequestException(
        'No se encontraron miembros activos para el criterio seleccionado',
      );
    }

    return idsInvitados;
  }

  private async notificarCampamentoPublicado(
    camp: {
      id: number;
      titulo: string;
      lugar: string;
      fechaInicio: Date;
      fechaFin: Date;
      costoBase: Prisma.Decimal | number | string;
      unidadId: number | null;
    },
    usuariosIds: number[],
    notificarPush: boolean,
    notificarEmail: boolean,
  ) {
    if (!this.avisos || usuariosIds.length === 0) return;
    const costo = Number(camp.costoBase);
    const textoCosto = costo > 0 ? `$${costo.toLocaleString('es-AR')}` : 'Sin costo';
    const mensaje = [
      `Lugar: ${camp.lugar}`,
      `Fechas: ${this.formatearFechaCorta(camp.fechaInicio)} al ${this.formatearFechaCorta(camp.fechaFin)}`,
      `Costo base: ${textoCosto}`,
      '',
      'Ingresá a la sección Campamentos de la app para confirmar tu asistencia.',
    ].join('\n');

    try {
      // Sale a nombre del sistema: los invitados ya los validó el alcance de campamentos.
      await this.avisos.crearDelSistema({
        titulo: `Campamento: ${camp.titulo}`.slice(0, 150),
        mensaje,
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        unidadId: camp.unidadId,
        usuariosIds,
        enviarPush: notificarPush,
        enviarEmail: notificarEmail,
        campamentoId: camp.id,
      });
    } catch (err) {
      this.logger.warn(
        `No se pudo enviar aviso del campamento "${camp.titulo}": ${String((err as Error | undefined)?.message ?? err)}`,
      );
    }
  }

  /**
   * Devuelve el cargo vigente de la inscripción o, si el campamento tiene costo, crea uno nuevo
   * y lo vincula. El vínculo solo se aplica si `cargoId` sigue igual al leído: si dos
   * confirmaciones llegan a la vez, la segunda falla y su transacción descarta el cargo duplicado.
   */
  private async asegurarCargoDeConfirmacionEnTx(
    tx: Prisma.TransactionClient,
    inscripcion: {
      id: number;
      usuarioId: number;
      cargoId: number | null;
      cargo: CargoMiembro | null;
    },
    camp: {
      cicloAnio: number;
      costoBase: Prisma.Decimal | number | string;
      conceptoCuotaId: number | null;
      permiteDescuentoHermanos: boolean;
      porcentajeDescuentoHermanos: Prisma.Decimal | number | null;
    },
  ) {
    if (inscripcion.cargo && inscripcion.cargo.estado !== EstadoCargo.ANULADO) {
      return inscripcion.cargo;
    }
    if (!(Number(camp.costoBase) > 0) || !camp.conceptoCuotaId) {
      return null;
    }

    const usuario = await tx.usuario.findUnique({
      where: { id: inscripcion.usuarioId },
      select: {
        tipoMiembro: true,
        vinculoFamiliar: true,
        grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
      },
    });
    const beca = tx.becaMiembro?.findFirst
      ? await tx.becaMiembro.findFirst({
          where: {
            usuarioId: inscripcion.usuarioId,
            cicloAnio: camp.cicloAnio,
            activa: true,
            aplicaACampamentos: true,
          },
          select: { porcentaje: true },
        })
      : null;
    const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
      usuario,
      usuario?.grupoFamiliar,
    );
    const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
      camp.costoBase,
      camp.permiteDescuentoHermanos,
      camp.porcentajeDescuentoHermanos,
      grupoCalculo,
      aplicaDescuentoAlMiembro,
      beca?.porcentaje,
    );
    const creado = await tx.cargoMiembro.create({
      data: {
        usuarioId: inscripcion.usuarioId,
        conceptoId: camp.conceptoCuotaId,
        montoOriginal,
        montoDescuento,
        montoFinal,
        montoPagado: 0,
        estado: Number(montoFinal) > 0 ? EstadoCargo.PENDIENTE : EstadoCargo.PAGADO,
      },
    });

    const vinculo = await tx.campamentoInscripcion.updateMany({
      where: { id: inscripcion.id, cargoId: inscripcion.cargoId },
      data: { cargoId: creado.id },
    });
    if (vinculo.count !== 1) {
      throw new ConflictException(
        'La asistencia ya se estaba registrando en otra solicitud. Actualizá la página.',
      );
    }
    return creado;
  }

  async listarMios(usuarioId: number) {
    const ahora = new Date();
    const [inscripciones, usuario] = await Promise.all([
      this.prisma.campamentoInscripcion.findMany({
        where: {
          usuarioId,
          campamento: { estado: { not: 'BORRADOR' } },
        },
        orderBy: [{ campamento: { fechaInicio: 'desc' } }, { id: 'desc' }],
        include: {
          campamento: {
            include: {
              unidad: { select: { id: true, nombre: true } },
              unidades: { include: { unidad: { select: { id: true, nombre: true } } } },
              creadoPor: { select: { id: true, nombre: true, apellido: true } },
            },
          },
          cargo: {
            select: {
              id: true,
              montoOriginal: true,
              montoDescuento: true,
              montoFinal: true,
              montoPagado: true,
              estado: true,
            },
          },
        },
      }),
      this.prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: {
          id: true,
          tipoMiembro: true,
          vinculoFamiliar: true,
          grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
        },
      }),
    ]);

    const ciclos = [...new Set(inscripciones.map((i) => i.campamento.cicloAnio))];
    const entregas =
      ciclos.length > 0
        ? await this.prisma.entregaFormulario.findMany({
            where: { usuarioId, cicloAnio: { in: ciclos } },
            select: { cicloAnio: true, estado: true },
          })
        : [];

    const estadoFichaPorCiclo = new Map<number, string>();
    for (const ent of entregas) {
      const actual = estadoFichaPorCiclo.get(ent.cicloAnio);
      if (actual === 'VALIDADO_FISICAMENTE') continue;
      if (ent.estado === 'VALIDADO_FISICAMENTE' || !actual) {
        estadoFichaPorCiclo.set(ent.cicloAnio, ent.estado);
      }
    }

    const becaPorCiclo = new Map<number, Prisma.Decimal>();
    if (ciclos.length > 0 && this.prisma.becaMiembro?.findMany) {
      const becas = await this.prisma.becaMiembro.findMany({
        where: {
          usuarioId,
          cicloAnio: { in: ciclos },
          activa: true,
          aplicaACampamentos: true,
        },
        select: { cicloAnio: true, porcentaje: true },
      });
      for (const b of Array.isArray(becas) ? becas : []) {
        becaPorCiclo.set(b.cicloAnio, b.porcentaje);
      }
    }

    return inscripciones.map((ins) => {
      const camp = ins.campamento;
      const { unidades, unidadesIds, unidadNombre } = this.mapearUnidadesCampamento(camp);
      const cargoActivo = ins.cargo && ins.cargo.estado !== EstadoCargo.ANULADO ? ins.cargo : null;
      const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
        usuario,
        usuario?.grupoFamiliar,
      );
      const montoEstimado = cargoActivo
        ? {
            montoOriginal: Number(cargoActivo.montoOriginal),
            montoDescuento: Number(cargoActivo.montoDescuento),
            montoFinal: Number(cargoActivo.montoFinal),
          }
        : calcularMontosCargo(
            camp.costoBase,
            camp.permiteDescuentoHermanos,
            camp.porcentajeDescuentoHermanos,
            grupoCalculo,
            aplicaDescuentoAlMiembro,
            becaPorCiclo.get(camp.cicloAnio),
          );

      const estadoFicha = estadoFichaPorCiclo.get(camp.cicloAnio) ?? 'SIN_FICHA';
      const fichaValidada = estadoFicha === 'VALIDADO_FISICAMENTE';
      const limiteVencido = Boolean(
        camp.fechaLimiteConfirmacion && camp.fechaLimiteConfirmacion < ahora,
      );
      const montoPagado = Number(cargoActivo?.montoPagado ?? 0);
      const bajaPorEducador = ins.estado === 'CANCELADO';

      return {
        inscripcionId: ins.id,
        estadoInscripcion: ins.estado,
        observaciones: ins.observaciones,
        confirmadoAt: ins.confirmadoAt,
        fichaValidada,
        estadoFicha,
        limiteVencido,
        puedeConfirmar: camp.estado === 'PUBLICADO' && !limiteVencido && !bajaPorEducador,
        puedeCancelar:
          camp.estado === 'PUBLICADO' && !limiteVencido && !bajaPorEducador && montoPagado === 0,
        montoEstimado,
        cargo: cargoActivo
          ? {
              id: cargoActivo.id,
              montoOriginal: Number(cargoActivo.montoOriginal),
              montoDescuento: Number(cargoActivo.montoDescuento),
              montoFinal: Number(cargoActivo.montoFinal),
              montoPagado,
              estado: cargoActivo.estado,
            }
          : null,
        campamento: {
          id: camp.id,
          titulo: camp.titulo,
          descripcion: camp.descripcion,
          lugar: camp.lugar,
          fechaInicio: camp.fechaInicio,
          fechaFin: camp.fechaFin,
          fechaLimiteConfirmacion: camp.fechaLimiteConfirmacion,
          estado: camp.estado,
          cicloAnio: camp.cicloAnio,
          costoBase: Number(camp.costoBase),
          permiteDescuentoHermanos: camp.permiteDescuentoHermanos,
          porcentajeDescuentoHermanos:
            camp.porcentajeDescuentoHermanos !== null
              ? Number(camp.porcentajeDescuentoHermanos)
              : null,
          unidadId: camp.unidadId,
          unidadNombre,
          unidades,
          unidadesIds,
          creadoPor: camp.creadoPor,
        },
      };
    });
  }

  async responder(actorId: number, campamentoId: number, dto: ResponderCampamentoDto) {
    const ahora = new Date();
    const targetUsuarioId = dto.usuarioId ?? actorId;

    return this.runInTx(async (tx) => {
      if (targetUsuarioId !== actorId) {
        const [actor, objetivo] = await Promise.all([
          tx.usuario.findUnique({
            where: { id: actorId },
            select: {
              id: true,
              activo: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              grupoFamiliarId: true,
            },
          }),
          tx.usuario.findUnique({
            where: { id: targetUsuarioId },
            select: {
              id: true,
              activo: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              grupoFamiliarId: true,
            },
          }),
        ]);
        const autorizado =
          Boolean(actor?.activo && objetivo?.activo) &&
          actor?.grupoFamiliarId != null &&
          actor.grupoFamiliarId === objetivo?.grupoFamiliarId &&
          !esProtagonistaEnFamilia(actor) &&
          esProtagonistaEnFamilia(objetivo);
        if (!autorizado) {
          throw new ForbiddenException(
            'Solo un adulto responsable vinculado al mismo grupo familiar puede responder por este integrante.',
          );
        }
      }

      await this.bloquearCampamentoEnTx(tx, campamentoId);
      const inscripcion = await tx.campamentoInscripcion.findUnique({
        where: { campamentoId_usuarioId: { campamentoId, usuarioId: targetUsuarioId } },
        include: {
          campamento: true,
          cargo: true,
        },
      });

      if (!inscripcion || inscripcion.campamento.estado === 'BORRADOR') {
        throw new NotFoundException('No estás invitado a este campamento o no está disponible.');
      }

      const camp = inscripcion.campamento;
      if (camp.estado !== 'PUBLICADO') {
        throw new BadRequestException('Este campamento ya no acepta cambios de asistencia.');
      }
      if (inscripcion.estado === 'CANCELADO') {
        throw new ForbiddenException(
          'Tu educador registró tu baja en este campamento. Hablá con tu educador si querés volver a anotarte.',
        );
      }
      if (camp.fechaLimiteConfirmacion && camp.fechaLimiteConfirmacion < ahora) {
        throw new BadRequestException(
          'El plazo para confirmar o cancelar asistencia a este campamento ya venció.',
        );
      }

      const entregaValidada = await tx.entregaFormulario.findFirst({
        where: { usuarioId: targetUsuarioId, cicloAnio: camp.cicloAnio, estado: 'VALIDADO_FISICAMENTE' },
        select: { id: true },
      });
      const fichaValidada = Boolean(entregaValidada);

      if (dto.accion === 'CONFIRMAR') {
        const cargoResultado = await this.asegurarCargoDeConfirmacionEnTx(tx, inscripcion, camp);

        const act = await tx.campamentoInscripcion.update({
          where: { id: inscripcion.id },
          data: {
            estado: 'CONFIRMADO',
            confirmadoAt: ahora,
            confirmadoPorUsuarioId: actorId,
            cargoId: cargoResultado?.id ?? null,
            ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
          },
        });

        return {
          inscripcionId: act.id,
          estado: act.estado,
          confirmadoAt: act.confirmadoAt,
          fichaValidada,
          cargo: cargoResultado
            ? {
                id: cargoResultado.id,
                montoFinal: Number(cargoResultado.montoFinal),
                montoPagado: Number(cargoResultado.montoPagado),
                estado: cargoResultado.estado,
              }
            : null,
        };
      }

      if (inscripcion.cargo && inscripcion.cargo.estado !== EstadoCargo.ANULADO) {
        const cargoActual =
          (await this.releerCargosBloqueadosEnTx(tx, [inscripcion.cargo.id])).get(inscripcion.cargo.id) ??
          inscripcion.cargo;
        if (Number(cargoActual.montoPagado) > 0) {
          throw new BadRequestException(
            'Ya registrás pagos para este campamento. Pedile a tu educador o tesorería que gestione la baja.',
          );
        }
        if (cargoActual.estado !== EstadoCargo.ANULADO) {
          await tx.cargoMiembro.update({
            where: { id: inscripcion.cargo.id },
            data: { estado: EstadoCargo.ANULADO },
          });
        }
      }

      const act = await tx.campamentoInscripcion.update({
        where: { id: inscripcion.id },
        data: {
          estado: 'NO_ASISTE',
          cargoId: null,
          ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
        },
      });

      return {
        inscripcionId: act.id,
        estado: act.estado,
        confirmadoAt: act.confirmadoAt,
        fichaValidada,
        cargo: null,
      };
    });
  }

  async listarGestion(
    alcance: AlcanceAcceso,
    actorId: number,
    query: ListarCampamentosQueryDto,
    actor?: AuthUser,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para gestionar campamentos');
    const alcancePadron = actor ? resolverAlcance(actor, 'padron.ver') : null;

    if (query.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, query.unidadId);
    }

    const filtroPorUnidades = (ids: number[]): Prisma.CampamentoWhereInput => ({
      OR: [
        { unidadId: { in: ids } },
        { unidades: { some: { unidadId: { in: ids } } } },
      ],
    });

    const where: Prisma.CampamentoWhereInput = {
      ...(query.cicloAnio !== undefined
        ? { cicloAnio: query.incluirPosteriores ? { gte: query.cicloAnio } : query.cicloAnio }
        : {}),
      ...(query.estado !== undefined ? { estado: query.estado } : {}),
      ...(alcance.tipo === 'GLOBAL'
        ? query.unidadId !== undefined
          ? filtroPorUnidades([query.unidadId])
          : {}
        : query.unidadId !== undefined
          ? {
              OR: [
                filtroPorUnidades([query.unidadId]),
                {
                  unidadId: null,
                  unidades: { none: {} },
                  destinatarioTipo: { not: DestinatarioAvisoTipo.USUARIOS },
                },
              ],
            }
          : {
              OR: [
                filtroPorUnidades((alcance as Extract<AlcanceAcceso, { tipo: 'UNIDAD' }>).unidadIds),
                // Campamento de todo el grupo: acceso parcial para ver/gestionar sus propios miembros.
                {
                  unidadId: null,
                  unidades: { none: {} },
                  destinatarioTipo: { not: DestinatarioAvisoTipo.USUARIOS },
                },
                // Por invitación y sin unidades: solo lo gestiona quien lo creó.
                {
                  creadoPorUsuarioId: actorId,
                  unidadId: null,
                  unidades: { none: {} },
                  destinatarioTipo: DestinatarioAvisoTipo.USUARIOS,
                },
              ],
            }),
    };

    const campamentos = await this.prisma.campamento.findMany({
      where,
      orderBy: [{ fechaInicio: 'desc' }, { id: 'desc' }],
      include: {
        unidad: { select: { id: true, nombre: true } },
        unidades: { include: { unidad: { select: { id: true, nombre: true } } } },
        rubro: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        inscripciones: {
          where: this.filtroInscripcionesVisibles(alcance),
          select: {
            estado: true,
            usuario: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                dni: true,
                asignaciones: { where: { activo: true }, select: { unidadId: true } },
              },
            },
            cargo: { select: { montoFinal: true, montoPagado: true, estado: true } },
          },
        },
      },
    });

    return campamentos.map((c) => {
      const { unidades, unidadesIds, unidadNombre } = this.mapearUnidadesCampamento(c);
      let confirmados = 0;
      let pendientes = 0;
      let noAsisten = 0;
      let cancelados = 0;
      let facturadoCts = 0;
      let recaudadoCts = 0;

      for (const ins of c.inscripciones) {
        if (ins.estado === 'CONFIRMADO') confirmados += 1;
        else if (ins.estado === 'PENDIENTE') pendientes += 1;
        else if (ins.estado === 'NO_ASISTE') noAsisten += 1;
        else if (ins.estado === 'CANCELADO') cancelados += 1;

        if (ins.cargo && ins.cargo.estado !== EstadoCargo.ANULADO) {
          facturadoCts += aCentavos(ins.cargo.montoFinal);
          recaudadoCts += aCentavos(ins.cargo.montoPagado);
        }
      }

      const usuariosInvitados =
        c.destinatarioTipo === 'USUARIOS'
          ? c.inscripciones
              .map((i) => {
                if (!i.usuario) return null;
                const puedeVerDniMiembro =
                  i.usuario.id === actorId ||
                  alcancePadron?.tipo === 'GLOBAL' ||
                  (alcancePadron?.tipo === 'UNIDAD' &&
                    (i.usuario.asignaciones ?? []).some((a) =>
                      alcancePadron.unidadIds.includes(a.unidadId),
                    ));
                return {
                  id: i.usuario.id,
                  nombre: i.usuario.nombre,
                  apellido: i.usuario.apellido,
                  dni: puedeVerDniMiembro ? i.usuario.dni : null,
                };
              })
              .filter(
                (u): u is { id: number; nombre: string; apellido: string; dni: string | null } =>
                  Boolean(u),
              )
          : undefined;

      return {
        id: c.id,
        titulo: c.titulo,
        descripcion: c.descripcion,
        lugar: c.lugar,
        fechaInicio: c.fechaInicio,
        fechaFin: c.fechaFin,
        fechaLimiteConfirmacion: c.fechaLimiteConfirmacion,
        estado: c.estado,
        destinatarioTipo: c.destinatarioTipo,
        unidadId: c.unidadId,
        unidadNombre,
        unidades,
        unidadesIds,
        usuariosInvitados,
        cicloAnio: c.cicloAnio,
        costoBase: Number(c.costoBase),
        permiteDescuentoHermanos: c.permiteDescuentoHermanos,
        porcentajeDescuentoHermanos:
          c.porcentajeDescuentoHermanos !== null ? Number(c.porcentajeDescuentoHermanos) : null,
        rubroId: c.rubroId,
        rubroNombre: c.rubro?.nombre ?? null,
        creadoPor: c.creadoPor,
        createdAt: c.createdAt,
        puedeEditar: this.accesoCampamento(alcance, actorId, c) === 'TOTAL',
        resumen: {
          totalInvitados: c.inscripciones.length,
          confirmados,
          pendientes,
          noAsisten,
          cancelados,
          totalFacturado: deCentavos(facturadoCts),
          totalRecaudado: deCentavos(recaudadoCts),
        },
      };
    });
  }

  async obtenerDetalle(
    alcance: AlcanceAcceso,
    actorId: number,
    campamentoId: number,
    actor?: AuthUser,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para consultar el detalle del campamento');
    const alcancePadron = actor ? resolverAlcance(actor, 'padron.ver') : null;
    const alcanceLegajos = actor ? resolverAlcance(actor, 'legajos.ver') : null;
    const alcanceCaja = actor ? resolverAlcance(actor, 'caja.ver') : null;
    const puedeVerGastos = Boolean(alcanceCaja && alcanceCaja.tipo !== 'PROPIO');

    const camp = await this.prisma.campamento.findUnique({
      where: { id: campamentoId },
      include: {
        unidad: { select: { id: true, nombre: true } },
        unidades: { include: { unidad: { select: { id: true, nombre: true } } } },
        rubro: { select: { id: true, nombre: true } },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        inscripciones: {
          where: this.filtroInscripcionesVisibles(alcance),
          include: {
            usuario: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                dni: true,
                telefonoContacto: true,
                datosFijosJson: true,
                tipoMiembro: true,
                asignaciones: {
                  where: { activo: true },
                  select: { unidad: { select: { id: true, nombre: true } } },
                },
              },
            },
            checkinSalidaPor: { select: { id: true, nombre: true, apellido: true } },
            retiroPor: { select: { id: true, nombre: true, apellido: true } },
            cargo: {
              select: {
                id: true,
                montoOriginal: true,
                montoDescuento: true,
                montoFinal: true,
                montoPagado: true,
                estado: true,
              },
            },
          },
          orderBy: [{ usuario: { apellido: 'asc' } }, { usuario: { nombre: 'asc' } }],
        },
      },
    });

    if (!camp) {
      throw new NotFoundException('Campamento no encontrado');
    }

    const acceso = this.accesoCampamento(alcance, actorId, camp);

    const { unidades, unidadesIds, unidadNombre } = this.mapearUnidadesCampamento(camp);

    const usuarioIds = camp.inscripciones.map((i) => i.usuarioId);
    const entregas =
      usuarioIds.length > 0
        ? await this.prisma.entregaFormulario.findMany({
            where: { usuarioId: { in: usuarioIds }, cicloAnio: camp.cicloAnio },
            orderBy: { id: 'asc' } satisfies Prisma.EntregaFormularioOrderByWithRelationInput,
            select: {
              usuarioId: true,
              estado: true,
              ...(alcanceLegajos !== null
                ? {
                    respuestasSnapshotJson: true,
                    plantilla: { select: { esquemaCamposJson: true } },
                  }
                : {}),
            },
          })
        : [];
    const fichaPorUsuario = new Map<number, string>();
    const snapshotSaludPorUsuario = new Map<number, Record<string, unknown>>();
    const prioridadPorUsuario = new Map<number, number>();
    for (const ent of entregas as Array<{
      usuarioId: number;
      estado: string;
      respuestasSnapshotJson?: unknown;
      plantilla?: { esquemaCamposJson?: unknown } | null;
    }>) {
      const actual = fichaPorUsuario.get(ent.usuarioId);
      if (actual !== 'VALIDADO_FISICAMENTE') {
        if (ent.estado === 'VALIDADO_FISICAMENTE' || !actual) {
          fichaPorUsuario.set(ent.usuarioId, ent.estado);
        }
      }
      if (
        alcanceLegajos !== null &&
        ent.respuestasSnapshotJson &&
        typeof ent.respuestasSnapshotJson === 'object' &&
        !Array.isArray(ent.respuestasSnapshotJson)
      ) {
        const esPrincipal =
          ent.plantilla?.esquemaCamposJson &&
          typeof ent.plantilla.esquemaCamposJson === 'object' &&
          !Array.isArray(ent.plantilla.esquemaCamposJson) &&
          (ent.plantilla.esquemaCamposJson as Record<string, unknown>).esPrincipal === true;
        const puntaje =
          (esPrincipal ? 10 : 0) + (ent.estado === 'VALIDADO_FISICAMENTE' ? 5 : 1);
        const snap = ent.respuestasSnapshotJson as Record<string, unknown>;
        const previoSnap = snapshotSaludPorUsuario.get(ent.usuarioId);
        const previo = prioridadPorUsuario.get(ent.usuarioId) ?? -1;
        const esVacio = (v: unknown) =>
          v === undefined ||
          v === null ||
          (typeof v === 'string' && v.trim() === '') ||
          (Array.isArray(v) && v.length === 0);

        if (!previoSnap) {
          prioridadPorUsuario.set(ent.usuarioId, puntaje);
          snapshotSaludPorUsuario.set(ent.usuarioId, { ...snap });
        } else if (puntaje >= previo) {
          const merged: Record<string, unknown> = { ...previoSnap };
          for (const [k, v] of Object.entries(snap)) {
            if (!esVacio(v) || !(k in merged)) {
              merged[k] = v;
            }
          }
          prioridadPorUsuario.set(ent.usuarioId, puntaje);
          snapshotSaludPorUsuario.set(ent.usuarioId, merged);
        } else {
          const merged: Record<string, unknown> = { ...previoSnap };
          for (const [k, v] of Object.entries(snap)) {
            if (esVacio(merged[k]) && !esVacio(v)) {
              merged[k] = v;
            }
          }
          snapshotSaludPorUsuario.set(ent.usuarioId, merged);
        }
      }
    }

    let confirmados = 0;
    let pendientes = 0;
    let noAsisten = 0;
    let cancelados = 0;
    let facturadoCts = 0;
    let recaudadoCts = 0;

    const inscripciones = camp.inscripciones.map((ins) => {
      if (ins.estado === 'CONFIRMADO') confirmados += 1;
      else if (ins.estado === 'PENDIENTE') pendientes += 1;
      else if (ins.estado === 'NO_ASISTE') noAsisten += 1;
      else if (ins.estado === 'CANCELADO') cancelados += 1;

      const cargoActivo = ins.cargo && ins.cargo.estado !== EstadoCargo.ANULADO ? ins.cargo : null;
      if (cargoActivo) {
        facturadoCts += aCentavos(cargoActivo.montoFinal);
        recaudadoCts += aCentavos(cargoActivo.montoPagado);
      }

      const estadoFicha = fichaPorUsuario.get(ins.usuarioId) ?? 'SIN_FICHA';
      const puedeVerPadronMiembro =
        ins.usuarioId === actorId ||
        alcancePadron?.tipo === 'GLOBAL' ||
        (alcancePadron?.tipo === 'UNIDAD' &&
          ins.usuario.asignaciones.some((a) => alcancePadron.unidadIds.includes(a.unidad.id)));
      const puedeVerSalud =
        ins.usuarioId === actorId ||
        alcanceLegajos?.tipo === 'GLOBAL' ||
        (alcanceLegajos?.tipo === 'UNIDAD' &&
          ins.usuario.asignaciones.some((a) => alcanceLegajos.unidadIds.includes(a.unidad.id)));
      return {
        id: ins.id,
        usuarioId: ins.usuarioId,
        estado: ins.estado,
        observaciones: ins.observaciones,
        confirmadoAt: ins.confirmadoAt,
        checkinSalidaAt: ins.checkinSalidaAt ?? null,
        checkinSalidaPor: ins.checkinSalidaPor ?? null,
        retiroAt: ins.retiroAt ?? null,
        retiroPor: ins.retiroPor ?? null,
        retiroResponsableNombre: ins.retiroResponsableNombre ?? null,
        retiroResponsableDni: ins.retiroResponsableDni ?? null,
        retiroResponsableVinculo: ins.retiroResponsableVinculo ?? null,
        retiroVerificadoAutorizado: Boolean(ins.retiroVerificadoAutorizado),
        fichaValidada: estadoFicha === 'VALIDADO_FISICAMENTE',
        estadoFicha,
        usuario: {
          id: ins.usuario.id,
          nombre: ins.usuario.nombre,
          apellido: ins.usuario.apellido,
          dni: puedeVerPadronMiembro ? ins.usuario.dni : null,
          telefonoContacto: puedeVerPadronMiembro ? ins.usuario.telefonoContacto : null,
          datosFijosJson: puedeVerSalud ? ins.usuario.datosFijosJson : null,
          snapshotLegajo: puedeVerSalud ? (snapshotSaludPorUsuario.get(ins.usuarioId) ?? null) : null,
          tipoMiembro: ins.usuario.tipoMiembro,
          unidadNombre: ins.usuario.asignaciones[0]?.unidad?.nombre ?? null,
        },
        cargo: cargoActivo
          ? {
              id: cargoActivo.id,
              montoOriginal: Number(cargoActivo.montoOriginal),
              montoDescuento: Number(cargoActivo.montoDescuento),
              montoFinal: Number(cargoActivo.montoFinal),
              montoPagado: Number(cargoActivo.montoPagado),
              estado: cargoActivo.estado,
            }
          : null,
      };
    });

    const gastosDb =
      puedeVerGastos && alcanceCaja && this.prisma.gasto?.findMany
        ? await this.prisma.gasto.findMany({
            where: {
              campamentoId,
              anulado: false,
              ...(alcanceCaja.tipo === 'UNIDAD'
                ? { cuenta: { unidadId: { in: alcanceCaja.unidadIds } } }
                : {}),
            },
            orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
            include: {
              rubro: { select: { id: true, nombre: true } },
              cuenta: { select: { id: true, nombre: true, tipo: true } },
              registradoPor: { select: { id: true, nombre: true, apellido: true } },
            },
          })
        : [];

    let totalGastosCts = 0;
    const gastosMapeados = gastosDb.map((g) => {
      totalGastosCts += aCentavos(g.monto);
      return {
        id: g.id,
        fecha: g.fecha,
        monto: Number(g.monto),
        descripcion: g.descripcion,
        comprobanteNro: g.comprobanteNro,
        rubro: g.rubro,
        cuenta: g.cuenta,
        registradoPor: g.registradoPor,
      };
    });
    const pendienteCobroCts = Math.max(0, facturadoCts - recaudadoCts);
    const resultadoNetoCts = recaudadoCts - totalGastosCts;

    return {
      campamento: {
        id: camp.id,
        titulo: camp.titulo,
        descripcion: camp.descripcion,
        lugar: camp.lugar,
        fechaInicio: camp.fechaInicio,
        fechaFin: camp.fechaFin,
        fechaLimiteConfirmacion: camp.fechaLimiteConfirmacion,
        estado: camp.estado,
        destinatarioTipo: camp.destinatarioTipo,
        unidadId: camp.unidadId,
        unidadNombre,
        unidades,
        unidadesIds,
        cicloAnio: camp.cicloAnio,
        costoBase: Number(camp.costoBase),
        permiteDescuentoHermanos: camp.permiteDescuentoHermanos,
        porcentajeDescuentoHermanos:
          camp.porcentajeDescuentoHermanos !== null
            ? Number(camp.porcentajeDescuentoHermanos)
            : null,
        rubroId: camp.rubroId,
        rubroNombre: camp.rubro?.nombre ?? null,
        creadoPor: camp.creadoPor,
        puedeEditar: acceso === 'TOTAL',
      },
      resumen: {
        totalInvitados: inscripciones.length,
        confirmados,
        pendientes,
        noAsisten,
        cancelados,
        totalFacturado: deCentavos(facturadoCts),
        totalRecaudado: deCentavos(recaudadoCts),
      },
      balance: {
        totalFacturado: deCentavos(facturadoCts),
        totalRecaudado: deCentavos(recaudadoCts),
        pendienteCobro: deCentavos(pendienteCobroCts),
        totalGastos: puedeVerGastos ? deCentavos(totalGastosCts) : null,
        resultadoNeto: puedeVerGastos ? deCentavos(resultadoNetoCts) : null,
        puedeVerGastos,
        gastos: puedeVerGastos ? gastosMapeados : [],
      },
      inscripciones,
    };
  }

  async crear(alcance: AlcanceAcceso, actor: AuthUser, dto: CrearCampamentoInput) {
    this.assertGestionPermitida(alcance, 'No posee permiso para crear campamentos');

    const fechaInicio = parsearDiaCalendario(dto.fechaInicio);
    const fechaFin = parsearDiaCalendario(dto.fechaFin);
    if (fechaFin < fechaInicio) {
      throw new BadRequestException('La fecha de fin debe ser igual o posterior al inicio');
    }
    const fechaLimite = this.parsearFechaLimite(dto.fechaLimiteConfirmacion);

    const destinatarioTipo = dto.destinatarioTipo ?? 'PROTAGONISTAS';
    const unidadesIds = this.normalizarUnidadesIds(dto.unidadesIds, dto.unidadId);
    const unidadPrincipalId = unidadesIds.length === 1 ? unidadesIds[0] : null;

    const idsInvitados = await this.validarYResolverInvitados(alcance, {
      destinatarioTipo,
      unidadesIds,
      usuariosIds: dto.usuariosIds,
      excepcionesIds: dto.excepcionesIds,
    });

    const cicloAnio = dto.cicloAnio ?? fechaInicio.getUTCFullYear();
    await this.validarRubroCampamento(alcance, dto.rubroId);
    const costoBase = Number(dto.costoBase ?? 0);
    const permiteDescuentoHermanos = dto.permiteDescuentoHermanos ?? true;
    const porcentajeDescuentoHermanos =
      permiteDescuentoHermanos && dto.porcentajeDescuentoHermanos != null
        ? dto.porcentajeDescuentoHermanos
        : null;
    const estado = dto.estado ?? 'PUBLICADO';

    const creado = await this.runInTx(async (tx) => {
      let conceptoCuotaId: number | null = null;
      if (costoBase > 0) {
        const concepto = await tx.conceptoCuota.create({
          data: {
            nombre: `Campamento: ${dto.titulo}`.slice(0, 120),
            tipo: 'CAMPAMENTO',
            montoBase: costoBase,
            cicloAnio,
            fechaVencimiento: this.vencimientoDelCobro(fechaLimite, fechaInicio),
            permiteDescuentoHermanos,
            porcentajeDescuentoHermanos,
            esParaEducadores: destinatarioTipo === 'EDUCADORES',
            destinatarioTipo: 'POR_CONFIRMACION',
            unidadId: unidadPrincipalId,
            rubroId: dto.rubroId ?? null,
            ...(unidadesIds.length > 1
              ? {
                  unidades: {
                    createMany: {
                      data: unidadesIds.map((unidadId) => ({ unidadId })),
                      skipDuplicates: true,
                    },
                  },
                }
              : {}),
          },
          select: { id: true },
        });
        conceptoCuotaId = concepto.id;
      }

      return tx.campamento.create({
        data: {
          titulo: dto.titulo,
          descripcion: dto.descripcion ?? null,
          lugar: dto.lugar,
          fechaInicio,
          fechaFin,
          fechaLimiteConfirmacion: fechaLimite,
          estado,
          destinatarioTipo,
          unidadId: unidadPrincipalId,
          cicloAnio,
          costoBase,
          permiteDescuentoHermanos,
          porcentajeDescuentoHermanos,
          rubroId: dto.rubroId ?? null,
          conceptoCuotaId,
          creadoPorUsuarioId: actor.sub,
          ...(unidadesIds.length > 0
            ? {
                unidades: {
                  createMany: {
                    data: unidadesIds.map((unidadId) => ({ unidadId })),
                    skipDuplicates: true,
                  },
                },
              }
            : {}),
          inscripciones: {
            createMany: {
              data: idsInvitados.map((usuarioId) => ({
                usuarioId,
                estado: 'PENDIENTE',
              })),
              skipDuplicates: true,
            },
          },
        },
        include: {
          unidad: { select: { id: true, nombre: true } },
          creadoPor: { select: { id: true, nombre: true, apellido: true } },
        },
      });
    });

    if (dto.notificarAviso && estado === 'PUBLICADO') {
      await this.notificarCampamentoPublicado(
        creado,
        idsInvitados,
        dto.notificarPush ?? true,
        dto.notificarEmail ?? false,
      );
    }

    return {
      id: creado.id,
      titulo: creado.titulo,
      estado: creado.estado,
      totalInvitados: idsInvitados.length,
    };
  }

  async editar(
    alcance: AlcanceAcceso,
    actor: AuthUser,
    campamentoId: number,
    dto: EditarCampamentoDto,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para editar campamentos');

    const actual = await this.prisma.campamento.findUnique({
      where: { id: campamentoId },
      include: {
        unidades: { select: { unidadId: true } },
        inscripciones: {
          select: {
            id: true,
            usuarioId: true,
            estado: true,
            cargoId: true,
            cargo: { select: { id: true, montoPagado: true, estado: true } },
          },
        },
      },
    });
    if (!actual) {
      throw new NotFoundException('Campamento no encontrado');
    }

    this.assertAccesoTotalCampamento(alcance, actor.sub, actual);

    if (actual.estado === 'CANCELADO' && dto.estado !== undefined && dto.estado !== 'CANCELADO') {
      throw new ConflictException(
        'Un campamento cancelado no se puede reactivar porque sus deudas ya fueron anuladas. Creá un campamento nuevo.',
      );
    }
    const pasaACancelado = dto.estado === 'CANCELADO' && actual.estado !== 'CANCELADO';

    const nuevaFechaInicio = dto.fechaInicio
      ? parsearDiaCalendario(dto.fechaInicio)
      : actual.fechaInicio;
    const nuevaFechaFin = dto.fechaFin ? parsearDiaCalendario(dto.fechaFin) : actual.fechaFin;
    if (nuevaFechaFin < nuevaFechaInicio) {
      throw new BadRequestException('La fecha de fin debe ser igual o posterior al inicio');
    }

    const nuevaFechaLimite =
      dto.fechaLimiteConfirmacion !== undefined
        ? this.parsearFechaLimite(dto.fechaLimiteConfirmacion)
        : actual.fechaLimiteConfirmacion;

    const nuevoDestTipo = dto.destinatarioTipo ?? actual.destinatarioTipo;
    const unidadesActuales =
      actual.unidades.length > 0
        ? actual.unidades.map((u) => u.unidadId)
        : actual.unidadId != null
          ? [actual.unidadId]
          : [];
    const nuevasUnidadesIds =
      dto.unidadesIds !== undefined || dto.unidadId !== undefined
        ? this.normalizarUnidadesIds(dto.unidadesIds, dto.unidadId)
        : unidadesActuales;

    // El formulario reenvía siempre los destinatarios: solo se re-sincronizan invitados
    // si difieren de lo guardado, para no borrar inscripciones al editar otros campos.
    const mismosIds = (a: readonly number[], b: readonly number[]) => {
      const sa = new Set(a);
      const sb = new Set(b);
      return sa.size === sb.size && [...sa].every((id) => sb.has(id));
    };
    const cambiaDestinatarios =
      nuevoDestTipo !== actual.destinatarioTipo ||
      !mismosIds(nuevasUnidadesIds, unidadesActuales) ||
      (dto.usuariosIds !== undefined &&
        !mismosIds(
          dto.usuariosIds,
          actual.inscripciones.map((i) => i.usuarioId),
        )) ||
      (dto.excepcionesIds?.length ?? 0) > 0;
    const nuevaUnidadPrincipalId =
      nuevasUnidadesIds.length === 1 ? nuevasUnidadesIds[0] : null;

    let nuevosInvitadosIds: number[] = actual.inscripciones.map((i) => i.usuarioId);
    if (cambiaDestinatarios) {
      const usuariosIdsEntrada =
        dto.usuariosIds !== undefined
          ? dto.usuariosIds
          : nuevoDestTipo === 'USUARIOS'
            ? actual.inscripciones.map((i) => i.usuarioId)
            : undefined;

      nuevosInvitadosIds = await this.validarYResolverInvitados(alcance, {
        destinatarioTipo: nuevoDestTipo,
        unidadesIds: nuevasUnidadesIds,
        usuariosIds: usuariosIdsEntrada,
        excepcionesIds: dto.excepcionesIds,
      });

      const nuevosSet = new Set(nuevosInvitadosIds);
      const aQuitar = actual.inscripciones.filter((i) => !nuevosSet.has(i.usuarioId));
      const conPagos = aQuitar.some(
        (i) => i.cargo && i.cargo.estado !== EstadoCargo.ANULADO && Number(i.cargo.montoPagado) > 0,
      );
      if (conPagos) {
        throw new ConflictException(
          'Hay miembros confirmados con pagos registrados en las ramas o personas que intentás quitar. Dalos de baja primero desde "Asistentes" para pasar sus pagos a Saldo a favor.',
        );
      }
    }

    const nuevoCostoBase =
      dto.costoBase !== undefined ? dto.costoBase : Number(actual.costoBase);
    const nuevoPermiteDto =
      dto.permiteDescuentoHermanos !== undefined
        ? dto.permiteDescuentoHermanos
        : actual.permiteDescuentoHermanos;
    const nuevoPorcentajeDto = !nuevoPermiteDto
      ? null
      : dto.porcentajeDescuentoHermanos !== undefined
        ? dto.porcentajeDescuentoHermanos
        : actual.porcentajeDescuentoHermanos !== null
          ? Number(actual.porcentajeDescuentoHermanos)
          : null;
    const nuevoRubroId = dto.rubroId !== undefined ? dto.rubroId : actual.rubroId;
    if (dto.rubroId !== undefined && dto.rubroId !== actual.rubroId) {
      await this.validarRubroCampamento(alcance, dto.rubroId);
    }
    const nuevoTitulo = dto.titulo ?? actual.titulo;

    const resultadoTx = await this.runInTx(async (tx) => {
      await this.bloquearCampamentoEnTx(tx, campamentoId);
      // Lo leído antes de la transacción puede estar viejo: inscripciones y cargos se releen acá.
      const releidas = tx.campamentoInscripcion?.findMany
        ? await tx.campamentoInscripcion.findMany({
            where: { campamentoId },
            select: {
              id: true,
              usuarioId: true,
              estado: true,
              cargoId: true,
              cargo: { select: { id: true, montoPagado: true, estado: true } },
            },
          })
        : null;
      const inscripcionesTx = Array.isArray(releidas) ? releidas : actual.inscripciones;
      const cargosTx = await this.releerCargosBloqueadosEnTx(
        tx,
        inscripcionesTx.map((i) => i.cargo?.id),
      );
      const inscripciones = inscripcionesTx.map((i) => ({
        ...i,
        cargo: i.cargo ? (cargosTx.get(i.cargo.id) ?? i.cargo) : null,
      }));
      let conceptoCuotaId = actual.conceptoCuotaId;

      if (conceptoCuotaId) {
        await tx.conceptoCuota.update({
          where: { id: conceptoCuotaId },
          data: {
            nombre: `Campamento: ${nuevoTitulo}`.slice(0, 120),
            montoBase: nuevoCostoBase,
            fechaVencimiento: this.vencimientoDelCobro(nuevaFechaLimite, nuevaFechaInicio),
            permiteDescuentoHermanos: nuevoPermiteDto,
            porcentajeDescuentoHermanos: nuevoPorcentajeDto,
            esParaEducadores: nuevoDestTipo === 'EDUCADORES',
            unidadId: nuevaUnidadPrincipalId,
            rubroId: nuevoRubroId,
          },
        });
        if (cambiaDestinatarios && tx.conceptoCuotaUnidad?.deleteMany) {
          await tx.conceptoCuotaUnidad.deleteMany({ where: { conceptoId: conceptoCuotaId } });
          if (nuevasUnidadesIds.length > 1 && tx.conceptoCuotaUnidad.createMany) {
            await tx.conceptoCuotaUnidad.createMany({
              data: nuevasUnidadesIds.map((unidadId) => ({
                conceptoId: conceptoCuotaId!,
                unidadId,
              })),
              skipDuplicates: true,
            });
          }
        }
      } else if (nuevoCostoBase > 0) {
        const concepto = await tx.conceptoCuota.create({
          data: {
            nombre: `Campamento: ${nuevoTitulo}`.slice(0, 120),
            tipo: 'CAMPAMENTO',
            montoBase: nuevoCostoBase,
            cicloAnio: actual.cicloAnio,
            fechaVencimiento: this.vencimientoDelCobro(nuevaFechaLimite, nuevaFechaInicio),
            permiteDescuentoHermanos: nuevoPermiteDto,
            porcentajeDescuentoHermanos: nuevoPorcentajeDto,
            esParaEducadores: nuevoDestTipo === 'EDUCADORES',
            destinatarioTipo: 'POR_CONFIRMACION',
            unidadId: nuevaUnidadPrincipalId,
            rubroId: nuevoRubroId,
            ...(nuevasUnidadesIds.length > 1
              ? {
                  unidades: {
                    createMany: {
                      data: nuevasUnidadesIds.map((unidadId) => ({ unidadId })),
                      skipDuplicates: true,
                    },
                  },
                }
              : {}),
          },
          select: { id: true },
        });
        conceptoCuotaId = concepto.id;
      }

      if (cambiaDestinatarios) {
        const existentesIds = new Set(inscripciones.map((i) => i.usuarioId));
        const nuevosSet = new Set(nuevosInvitadosIds);
        const aAgregar = nuevosInvitadosIds.filter((uid) => !existentesIds.has(uid));
        const aQuitar = inscripciones.filter((i) => !nuevosSet.has(i.usuarioId));
        if (
          aQuitar.some(
            (i) => i.cargo && i.cargo.estado !== EstadoCargo.ANULADO && Number(i.cargo.montoPagado) > 0,
          )
        ) {
          throw new ConflictException(
            'Hay miembros confirmados con pagos registrados en las ramas o personas que intentás quitar. Dalos de baja primero desde "Asistentes" para pasar sus pagos a Saldo a favor.',
          );
        }

        if (aQuitar.length > 0) {
          const cargoIdsAAnular = aQuitar
            .map((i) => (i.cargo && i.cargo.estado !== EstadoCargo.ANULADO ? i.cargo.id : null))
            .filter((id): id is number => id !== null);
          if (cargoIdsAAnular.length > 0 && tx.cargoMiembro?.updateMany) {
            await tx.cargoMiembro.updateMany({
              where: { id: { in: cargoIdsAAnular }, montoPagado: 0 },
              data: { estado: EstadoCargo.ANULADO },
            });
          }
          if (tx.campamentoInscripcion?.deleteMany) {
            await tx.campamentoInscripcion.deleteMany({
              where: { id: { in: aQuitar.map((i) => i.id) } },
            });
          }
        }

        if (aAgregar.length > 0 && tx.campamentoInscripcion?.createMany) {
          await tx.campamentoInscripcion.createMany({
            data: aAgregar.map((usuarioId) => ({
              campamentoId,
              usuarioId,
              estado: 'PENDIENTE',
            })),
            skipDuplicates: true,
          });
        }

        if (tx.campamentoUnidad?.deleteMany) {
          await tx.campamentoUnidad.deleteMany({ where: { campamentoId } });
        }
        if (nuevasUnidadesIds.length > 0 && tx.campamentoUnidad?.createMany) {
          await tx.campamentoUnidad.createMany({
            data: nuevasUnidadesIds.map((unidadId) => ({ campamentoId, unidadId })),
            skipDuplicates: true,
          });
        }
      }

      if (pasaACancelado) {
        // Al cancelar: se anulan las deudas vigentes y lo pagado pasa a Saldo a favor.
        const vigentesIds = new Set(nuevosInvitadosIds);
        for (const ins of inscripciones) {
          if (!vigentesIds.has(ins.usuarioId)) continue;
          if (!ins.cargo || ins.cargo.estado === EstadoCargo.ANULADO) continue;
          const pagado = Number(ins.cargo.montoPagado);
          if (pagado > 0) {
            await liberarMontoPagadoDeCargoEnTx(tx, ins.cargo.id, ins.usuarioId, pagado);
          }
          await tx.cargoMiembro.update({
            where: { id: ins.cargo.id },
            data: { montoPagado: 0, estado: EstadoCargo.ANULADO },
          });
        }
      }

      // El formulario manda siempre el costo y el descuento: se compara con lo guardado para no
      // recalcular (y pisar becas) cuando solo se edita el título, el lugar o las fechas.
      const porcentajePrevio =
        actual.permiteDescuentoHermanos && actual.porcentajeDescuentoHermanos != null
          ? Number(actual.porcentajeDescuentoHermanos)
          : null;
      const cambiosEconomicos =
        aCentavos(nuevoCostoBase) !== aCentavos(actual.costoBase) ||
        nuevoPermiteDto !== actual.permiteDescuentoHermanos ||
        (nuevoPorcentajeDto ?? null) !== porcentajePrevio;

      if (cambiosEconomicos && conceptoCuotaId && !pasaACancelado && actual.estado !== 'CANCELADO' && tx.cargoMiembro?.findMany) {
        const cargosActivos = await tx.cargoMiembro.findMany({
          where: {
            conceptoId: conceptoCuotaId,
            estado: { not: EstadoCargo.ANULADO },
          },
          include: {
            usuario: {
              select: {
                tipoMiembro: true,
                vinculoFamiliar: true,
                grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
              },
            },
          },
        });
        const becaCampPorUsuario = new Map<number, Prisma.Decimal>();
        if (cargosActivos.length > 0 && tx.becaMiembro?.findMany) {
          const becas = await tx.becaMiembro.findMany({
            where: {
              usuarioId: { in: cargosActivos.map((c) => c.usuarioId) },
              cicloAnio: actual.cicloAnio,
              activa: true,
              aplicaACampamentos: true,
            },
            select: { usuarioId: true, porcentaje: true },
          });
          for (const b of Array.isArray(becas) ? becas : []) {
            becaCampPorUsuario.set(b.usuarioId, b.porcentaje);
          }
        }
        for (const cargo of cargosActivos) {
          const pagadoCts = aCentavos(cargo.montoPagado ?? 0);
          // Una beca puesta a mano se mantiene, salvo que el campamento pase a ser gratis.
          if (cargo.montoManual && nuevoCostoBase > 0) continue;
          const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
            cargo.usuario,
            cargo.usuario?.grupoFamiliar,
          );
          const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
            nuevoCostoBase,
            nuevoPermiteDto,
            nuevoPorcentajeDto,
            grupoCalculo,
            aplicaDescuentoAlMiembro,
            becaCampPorUsuario.get(cargo.usuarioId),
          );
          const finalCts = aCentavos(montoFinal);
          // Quien ya pagó todo no paga un aumento. Si el costo BAJÓ (finalCts < pagadoCts),
          // se ajusta y se acredita la diferencia a Saldo a favor.
          if (cargo.estado === EstadoCargo.PAGADO && pagadoCts > 0 && finalCts >= pagadoCts) continue;
          let nuevoPagadoCts = pagadoCts;
          if (pagadoCts > finalCts) {
            await liberarMontoPagadoDeCargoEnTx(
              tx,
              cargo.id,
              cargo.usuarioId,
              deCentavos(pagadoCts - finalCts),
            );
            nuevoPagadoCts = finalCts;
          }
          const nuevoEstado =
            nuevoPagadoCts >= finalCts
              ? EstadoCargo.PAGADO
              : nuevoPagadoCts > 0
                ? EstadoCargo.PARCIAL
                : EstadoCargo.PENDIENTE;
          await tx.cargoMiembro.update({
            where: { id: cargo.id },
            data: {
              montoOriginal,
              montoDescuento,
              montoFinal,
              montoPagado: deCentavos(nuevoPagadoCts),
              estado: nuevoEstado,
            },
          });
        }
      }

      // Si el campamento pasa de gratis a tener costo, los que ya confirmaron (sin cargo) deben recibirlo.
      if (
        Number(actual.costoBase) <= 0 &&
        nuevoCostoBase > 0 &&
        conceptoCuotaId &&
        !pasaACancelado &&
        actual.estado !== 'CANCELADO'
      ) {
        const vigentesIds = new Set(nuevosInvitadosIds);
        const confirmadosSinCargo = inscripciones.filter(
          (i) => vigentesIds.has(i.usuarioId) && i.estado === 'CONFIRMADO' && !i.cargo,
        );
        if (confirmadosSinCargo.length > 0) {
          const usuarios = await tx.usuario.findMany({
            where: { id: { in: confirmadosSinCargo.map((i) => i.usuarioId) } },
            select: {
              id: true,
              tipoMiembro: true,
              vinculoFamiliar: true,
              grupoFamiliar: { select: SELECT_GRUPO_FAMILIAR_CALCULO },
            },
          });
          const usuarioPorId = new Map(usuarios.map((u) => [u.id, u]));
          const becaNuevosPorUsuario = new Map<number, Prisma.Decimal>();
          if (tx.becaMiembro?.findMany) {
            const becas = await tx.becaMiembro.findMany({
              where: {
                usuarioId: { in: confirmadosSinCargo.map((i) => i.usuarioId) },
                cicloAnio: actual.cicloAnio,
                activa: true,
                aplicaACampamentos: true,
              },
              select: { usuarioId: true, porcentaje: true },
            });
            for (const b of Array.isArray(becas) ? becas : []) {
              becaNuevosPorUsuario.set(b.usuarioId, b.porcentaje);
            }
          }
          for (const ins of confirmadosSinCargo) {
            const usuarioIns = usuarioPorId.get(ins.usuarioId);
            const { grupoCalculo, aplicaDescuentoAlMiembro } = prepararGrupoFamiliarCalculo(
              usuarioIns,
              usuarioIns?.grupoFamiliar,
            );
            const { montoOriginal, montoDescuento, montoFinal } = calcularMontosCargo(
              nuevoCostoBase,
              nuevoPermiteDto,
              nuevoPorcentajeDto,
              grupoCalculo,
              aplicaDescuentoAlMiembro,
              becaNuevosPorUsuario.get(ins.usuarioId),
            );
            const cargo = await tx.cargoMiembro.create({
              data: {
                usuarioId: ins.usuarioId,
                conceptoId: conceptoCuotaId,
                montoOriginal,
                montoDescuento,
                montoFinal,
                montoPagado: 0,
                estado: Number(montoFinal) > 0 ? EstadoCargo.PENDIENTE : EstadoCargo.PAGADO,
              },
            });
            await tx.campamentoInscripcion.update({
              where: { id: ins.id },
              data: { cargoId: cargo.id },
            });
          }
        }
      }

      const actualizadoTx = await tx.campamento.update({
        where: { id: campamentoId },
        data: {
          titulo: dto.titulo,
          descripcion: dto.descripcion,
          lugar: dto.lugar,
          fechaInicio: dto.fechaInicio ? nuevaFechaInicio : undefined,
          fechaFin: dto.fechaFin ? nuevaFechaFin : undefined,
          fechaLimiteConfirmacion:
            dto.fechaLimiteConfirmacion !== undefined ? nuevaFechaLimite : undefined,
          estado: dto.estado,
          destinatarioTipo: cambiaDestinatarios ? nuevoDestTipo : undefined,
          unidadId: cambiaDestinatarios ? nuevaUnidadPrincipalId : undefined,
          costoBase: dto.costoBase,
          permiteDescuentoHermanos: dto.permiteDescuentoHermanos,
          porcentajeDescuentoHermanos: !nuevoPermiteDto
            ? null
            : dto.porcentajeDescuentoHermanos,
          rubroId: dto.rubroId,
          conceptoCuotaId,
        },
      });
      return { actualizado: actualizadoTx, inscripcionesTx: inscripciones };
    });
    const { actualizado, inscripcionesTx } = resultadoTx;

    if (
      actual.estado === 'BORRADOR' &&
      actualizado.estado === 'PUBLICADO' &&
      dto.notificarAviso
    ) {
      await this.notificarCampamentoPublicado(
        actualizado,
        nuevosInvitadosIds,
        dto.notificarPush ?? true,
        dto.notificarEmail ?? false,
      );
    }

    // Quienes ya conocían el campamento (publicado o cerrado) se enteran si se cancela o cambia
    // cuándo o dónde es. Solo a los que no dijeron "No asisto".
    if (this.avisos && (actual.estado === 'PUBLICADO' || actual.estado === 'CERRADO')) {
      const vigentes = new Set(nuevosInvitadosIds);
      const afectados = inscripcionesTx
        .filter((i) => vigentes.has(i.usuarioId) && (i.estado === 'PENDIENTE' || i.estado === 'CONFIRMADO'))
        .map((i) => i.usuarioId);
      const cuando = `${this.formatearFechaCorta(actualizado.fechaInicio)} al ${this.formatearFechaCorta(actualizado.fechaFin)}`;
      if (pasaACancelado) {
        await this.avisarInscriptos(
          actualizado,
          afectados,
          `Campamento cancelado: ${actualizado.titulo}`,
          `Se canceló el campamento «${actualizado.titulo}» (${actualizado.lugar}, ${cuando}).` +
            (Number(actualizado.costoBase) > 0
              ? '\nLo pendiente de pago quedó anulado y lo que ya se había pagado pasó a saldo a favor.'
              : ''),
        );
      } else if (
        actualizado.estado !== 'CANCELADO' &&
        (actualizado.fechaInicio.getTime() !== actual.fechaInicio.getTime() ||
          actualizado.fechaFin.getTime() !== actual.fechaFin.getTime() ||
          actualizado.lugar !== actual.lugar)
      ) {
        await this.avisarInscriptos(
          actualizado,
          afectados,
          `Cambios en el campamento: ${actualizado.titulo}`,
          `Cambiaron los datos del campamento «${actualizado.titulo}».\nLugar: ${actualizado.lugar}\nFechas: ${cuando}\n` +
            'Revisá los detalles en la sección Campamentos de la app.',
        );
      }
    }

    return {
      id: actualizado.id,
      titulo: actualizado.titulo,
      estado: actualizado.estado,
      totalInvitados: nuevosInvitadosIds.length,
    };
  }

  private async avisarInscriptos(camp: { id: number; titulo: string }, usuariosIds: number[], titulo: string, mensaje: string) {
    if (!this.avisos || usuariosIds.length === 0) return;
    try {
      await this.avisos.crearDelSistema({
        titulo: titulo.slice(0, 150),
        mensaje,
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        usuariosIds,
        enviarPush: true,
        enviarEmail: false,
        campamentoId: camp.id,
      });
    } catch (err) {
      this.logger.warn(`No se pudo avisar a los inscriptos del campamento "${camp.titulo}": ${(err as Error).message}`);
    }
  }

  async gestionarInscripcion(
    alcance: AlcanceAcceso,
    actor: AuthUser,
    campamentoId: number,
    usuarioId: number,
    dto: GestionarInscripcionDto,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para gestionar inscripciones');

    return this.runInTx(async (tx) => {
      await this.bloquearCampamentoEnTx(tx, campamentoId);
      const inscripcion = await tx.campamentoInscripcion.findUnique({
        where: { campamentoId_usuarioId: { campamentoId, usuarioId } },
        include: {
          campamento: {
            include: { unidades: { select: { unidadId: true } } },
          },
          cargo: true,
          usuario: { select: { asignaciones: { where: { activo: true }, select: { unidadId: true } } } },
        },
      });
      if (!inscripcion) {
        throw new NotFoundException('Inscripción de campamento no encontrada');
      }

      const camp = inscripcion.campamento;
      this.accesoCampamento(alcance, actor.sub, camp);
      if (camp.estado === EstadoCampamento.CANCELADO || camp.estado === EstadoCampamento.BORRADOR) {
        throw new BadRequestException(
          'No se pueden gestionar inscripciones de un campamento en borrador o cancelado',
        );
      }
      // En un campamento compartido cada unidad gestiona solo a sus miembros.
      if (alcance.tipo === 'UNIDAD' && usuarioId !== alcance.usuarioIdPropio) {
        const unidadesMiembro = (inscripcion.usuario?.asignaciones ?? []).map((a) => a.unidadId);
        if (!unidadesMiembro.some((id) => alcance.unidadIds.includes(id))) {
          throw new ForbiddenException('Este miembro no pertenece a sus unidades');
        }
      }

      if (dto.estado === 'CONFIRMADO') {
        const cargo = await this.asegurarCargoDeConfirmacionEnTx(tx, inscripcion, camp);

        const act = await tx.campamentoInscripcion.update({
          where: { id: inscripcion.id },
          data: {
            estado: 'CONFIRMADO',
            confirmadoAt: inscripcion.confirmadoAt ?? new Date(),
            confirmadoPorUsuarioId: actor.sub,
            cargoId: cargo?.id ?? null,
            ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
          },
        });
        return { inscripcion: act, saldoLiberado: 0 };
      }

      let saldoLiberado = 0;
      const cargoActual = inscripcion.cargo
        ? ((await this.releerCargosBloqueadosEnTx(tx, [inscripcion.cargo.id])).get(inscripcion.cargo.id) ??
          inscripcion.cargo)
        : null;
      if (inscripcion.cargo && cargoActual && cargoActual.estado !== EstadoCargo.ANULADO) {
        const pagado = Number(cargoActual.montoPagado);
        if (pagado > 0) {
          await liberarMontoPagadoDeCargoEnTx(tx, inscripcion.cargo.id, usuarioId, pagado);
          saldoLiberado = pagado;
        }
        await tx.cargoMiembro.update({
          where: { id: inscripcion.cargo.id },
          data: { montoPagado: 0, estado: EstadoCargo.ANULADO },
        });
      }

      const act = await tx.campamentoInscripcion.update({
        where: { id: inscripcion.id },
        data: {
          estado: dto.estado,
          cargoId: null,
          ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
        },
      });
      return { inscripcion: act, saldoLiberado };
    });
  }

  async eliminar(alcance: AlcanceAcceso, actorId: number, campamentoId: number) {
    this.assertGestionPermitida(alcance, 'No posee permiso para eliminar campamentos');

    const camp = await this.prisma.campamento.findUnique({
      where: { id: campamentoId },
      include: {
        unidades: { select: { unidadId: true } },
        inscripciones: {
          select: {
            cargo: { select: { id: true, montoPagado: true, estado: true } },
          },
        },
      },
    });
    if (!camp) {
      throw new NotFoundException('Campamento no encontrado');
    }

    this.assertAccesoTotalCampamento(alcance, actorId, camp);

    // Se revisan todos los cargos del concepto, no solo los vinculados: tras una baja o un
    // "No asisto" el cargo anulado queda desvinculado de la inscripción.
    const tienePagos =
      camp.inscripciones.some(
        (i) => i.cargo && i.cargo.estado !== EstadoCargo.ANULADO && Number(i.cargo.montoPagado) > 0,
      ) ||
      (camp.conceptoCuotaId != null &&
        (await this.prisma.cargoMiembro.count({
          where: { conceptoId: camp.conceptoCuotaId, montoPagado: { gt: 0 } },
        })) > 0);
    if (tienePagos) {
      throw new ConflictException(
        'No se puede eliminar un campamento que ya tiene pagos registrados. Cambiá su estado a CANCELADO.',
      );
    }

    const tieneGastosActivos =
      this.prisma.gasto?.count
        ? (await this.prisma.gasto.count({
            where: { campamentoId, anulado: false },
          })) > 0
        : false;
    if (tieneGastosActivos) {
      throw new ConflictException(
        'No se puede eliminar un campamento que tiene gastos de caja asociados. Anulá los gastos primero o cambiá el estado a CANCELADO.',
      );
    }

    await this.runInTx(async (tx) => {
      await this.bloquearCampamentoEnTx(tx, campamentoId);
      // Se vuelve a revisar con los cargos bloqueados: un cobro pudo entrar después del chequeo de arriba.
      if (camp.conceptoCuotaId != null && tx.cargoMiembro?.findMany) {
        const cargosConcepto = await tx.cargoMiembro.findMany({
          where: { conceptoId: camp.conceptoCuotaId },
          select: { id: true },
        });
        const cargosTx = await this.releerCargosBloqueadosEnTx(
          tx,
          (Array.isArray(cargosConcepto) ? cargosConcepto : []).map((c) => c.id),
        );
        if ([...cargosTx.values()].some((c) => Number(c.montoPagado) > 0)) {
          throw new ConflictException(
            'No se puede eliminar un campamento que ya tiene pagos registrados. Cambiá su estado a CANCELADO.',
          );
        }
      }
      if (camp.conceptoCuotaId != null && tx.cargoMiembro?.deleteMany) {
        await tx.cargoMiembro.deleteMany({
          where: { conceptoId: camp.conceptoCuotaId, montoPagado: 0 },
        });
      }

      if (tx.aviso?.deleteMany) {
        await tx.aviso.deleteMany({ where: { campamentoId } });
      }

      await tx.campamento.delete({ where: { id: campamentoId } });

      if (camp.conceptoCuotaId && tx.conceptoCuota?.deleteMany) {
        await tx.conceptoCuota.deleteMany({
          where: { id: camp.conceptoCuotaId, cargos: { none: {} } },
        });
      }
    });

    return { eliminado: true, id: campamentoId };
  }

  async registrarCheckinSalida(
    alcance: AlcanceAcceso,
    actor: AuthUser,
    campamentoId: number,
    usuarioId: number,
    dto: CheckinCampamentoDto,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para registrar check-in de campamento');

    const camp = await this.prisma.campamento.findUnique({
      where: { id: campamentoId },
      select: {
        id: true,
        estado: true,
        unidadId: true,
        creadoPorUsuarioId: true,
        destinatarioTipo: true,
        unidades: { select: { unidadId: true } },
      },
    });
    if (!camp) throw new NotFoundException('Campamento no encontrado');
    this.accesoCampamento(alcance, actor.sub, camp);
    if (camp.estado === EstadoCampamento.CANCELADO || camp.estado === EstadoCampamento.BORRADOR) {
      throw new BadRequestException(
        'No se puede registrar check-in en un campamento en borrador o cancelado',
      );
    }

    const inscripcion = await this.prisma.campamentoInscripcion.findFirst({
      where: {
        campamentoId,
        usuarioId,
        ...this.filtroInscripcionesVisibles(alcance),
      },
      select: { id: true, estado: true },
    });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada o fuera de tu alcance');
    if (inscripcion.estado !== 'CONFIRMADO') {
      throw new BadRequestException('Solo se puede registrar check-in de personas confirmadas');
    }

    const actualizada = await this.prisma.campamentoInscripcion.update({
      where: { id: inscripcion.id },
      data: {
        checkinSalidaAt: dto.presente ? new Date() : null,
        checkinSalidaPorId: dto.presente ? actor.sub : null,
      },
      select: {
        id: true,
        usuarioId: true,
        checkinSalidaAt: true,
        checkinSalidaPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return actualizada;
  }

  async registrarRetiro(
    alcance: AlcanceAcceso,
    actor: AuthUser,
    campamentoId: number,
    usuarioId: number,
    dto: RetiroCampamentoDto,
  ) {
    this.assertGestionPermitida(alcance, 'No posee permiso para registrar retiros de campamento');

    const camp = await this.prisma.campamento.findUnique({
      where: { id: campamentoId },
      select: {
        id: true,
        estado: true,
        unidadId: true,
        creadoPorUsuarioId: true,
        destinatarioTipo: true,
        unidades: { select: { unidadId: true } },
      },
    });
    if (!camp) throw new NotFoundException('Campamento no encontrado');
    this.accesoCampamento(alcance, actor.sub, camp);
    if (camp.estado === EstadoCampamento.CANCELADO || camp.estado === EstadoCampamento.BORRADOR) {
      throw new BadRequestException(
        'No se puede registrar retiros en un campamento en borrador o cancelado',
      );
    }

    const inscripcion = await this.prisma.campamentoInscripcion.findFirst({
      where: {
        campamentoId,
        usuarioId,
        ...this.filtroInscripcionesVisibles(alcance),
      },
      select: { id: true, estado: true },
    });
    if (!inscripcion) throw new NotFoundException('Inscripción no encontrada o fuera de tu alcance');
    if (inscripcion.estado !== 'CONFIRMADO') {
      throw new BadRequestException('Solo se puede registrar retiro de personas confirmadas');
    }

    const actualizada = await this.prisma.campamentoInscripcion.update({
      where: { id: inscripcion.id },
      data: dto.retirado
        ? {
            retiroAt: new Date(),
            retiroPorId: actor.sub,
            retiroResponsableNombre: dto.responsableNombre?.trim() ?? null,
            retiroResponsableDni: dto.responsableDni?.trim() || null,
            retiroResponsableVinculo: dto.responsableVinculo?.trim() || null,
            retiroVerificadoAutorizado: Boolean(dto.verificadoAutorizado),
          }
        : {
            retiroAt: null,
            retiroPorId: null,
            retiroResponsableNombre: null,
            retiroResponsableDni: null,
            retiroResponsableVinculo: null,
            retiroVerificadoAutorizado: false,
          },
      select: {
        id: true,
        usuarioId: true,
        retiroAt: true,
        retiroResponsableNombre: true,
        retiroResponsableDni: true,
        retiroResponsableVinculo: true,
        retiroVerificadoAutorizado: true,
        retiroPor: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    return actualizada;
  }
}
