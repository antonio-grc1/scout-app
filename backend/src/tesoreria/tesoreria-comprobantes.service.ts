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
  EstadoCargo,
  EstadoComprobanteTransferencia,
  EstadoEvento,
  EstadoPedidoEvento,
  MetodoPago,
  PrioridadAviso,
  TipoCuenta,
  TipoMovimientoFinanciero,
  type Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import {
  assertUnidadEnAlcance,
  filtroUsuariosPorAlcance,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import { StorageService } from '../common/storage/storage.service.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import { fechaIsoArgentinaHoy, parsearFechaOperacion, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AprobarComprobanteDto,
  InformarComprobanteDto,
  ListarComprobantesQueryDto,
  RechazarComprobanteDto,
} from './tesoreria-comprobantes.dto.js';
import { TesoreriaCuotasService } from './tesoreria-cuotas.service.js';
import { aCentavos, deCentavos, esCuotaVencida, lockFilasPorIds, truncarConceptoTexto } from './tesoreria-shared.js';

function normalizarCargosSugeridos(json: Prisma.JsonValue): number[] {
  if (!Array.isArray(json)) return [];
  return json
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** Comprobantes sin revisar que puede tener a la vez quien los envía. */
export const MAX_COMPROBANTES_PENDIENTES_POR_USUARIO = 10;

@Injectable()
export class TesoreriaComprobantesService {
  private readonly logger = new Logger(TesoreriaComprobantesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly cuotas: TesoreriaCuotasService,
    @Optional() private readonly avisos?: AvisosService,
  ) {}

  private assertTitularEnAlcance(
    alcance: AlcanceAcceso,
    unidadesTitular: readonly number[],
  ): void {
    if (alcance.tipo === 'GLOBAL') return;
    if (alcance.tipo === 'UNIDAD') {
      const coincide = unidadesTitular.some((id) => alcance.unidadIds.includes(id));
      if (coincide) return;
    }
    throw new ForbiddenException('Este comprobante corresponde a un miembro fuera de su unidad');
  }

  private async notificarFamiliaMejorEsfuerzo(
    destinatarioUsuarioId: number,
    titulo: string,
    mensaje: string,
    prioridad: PrioridadAviso,
  ): Promise<void> {
    if (!this.avisos) return;
    try {
      await this.avisos.crearDelSistema({
        titulo,
        mensaje,
        prioridad,
        destinatarioTipo: DestinatarioAvisoTipo.USUARIOS,
        usuariosIds: [destinatarioUsuarioId],
        enviarPush: true,
        enviarEmail: false,
      });
    } catch (err) {
      this.logger.warn(
        `No se pudo enviar aviso de comprobante al usuario #${destinatarioUsuarioId}: ${(err as Error).message}`,
      );
    }
  }

  async informar(actor: AuthUser, dto: InformarComprobanteDto) {
    if (dto.fechaTransferencia > fechaIsoArgentinaHoy()) {
      throw new BadRequestException('La fecha de la transferencia no puede ser futura');
    }
    const { anio, mes, dia } = validarFechaCalendarioIso(dto.fechaTransferencia);
    const fechaTransferencia = new Date(Date.UTC(anio, mes - 1, dia));

    const actorDb = await this.prisma.usuario.findUnique({
      where: { id: actor.sub },
      select: { id: true, activo: true, grupoFamiliarId: true },
    });
    if (!actorDb || !actorDb.activo) {
      throw new ForbiddenException('Usuario inactivo');
    }

    const cargosIdsUnicos = [...new Set(dto.cargosIds ?? [])];
    if (dto.pedidoEventoId && cargosIdsUnicos.length > 0) {
      throw new BadRequestException(
        'Un comprobante no puede combinar cuotas y un pedido de evento',
      );
    }

    let targetUsuarioId = dto.usuarioId ?? actor.sub;
    let grupoFamiliarId = actorDb.grupoFamiliarId;

    if (dto.pedidoEventoId) {
      const pedido = await this.prisma.pedidoEvento.findUnique({
        where: { id: dto.pedidoEventoId },
        include: {
          evento: {
            select: { id: true, titulo: true, estado: true, unidadId: true, cuentaId: true },
          },
          vendedorUsuario: {
            select: { id: true, grupoFamiliarId: true },
          },
        },
      });
      if (!pedido) {
        throw new NotFoundException('El pedido de evento indicado no existe');
      }
      if (pedido.evento.estado === EstadoEvento.CANCELADO) {
        throw new BadRequestException('No se pueden informar transferencias para un evento cancelado');
      }
      if (pedido.estado !== EstadoPedidoEvento.PENDIENTE) {
        throw new BadRequestException('Este pedido de evento ya no se encuentra pendiente de pago');
      }
      const esVendedor = pedido.vendedorUsuarioId === actor.sub;
      const esRegistrador = pedido.registradoPorUsuarioId === actor.sub;
      const mismaFamiliaVendedor =
        Boolean(actorDb.grupoFamiliarId) &&
        pedido.vendedorUsuario?.grupoFamiliarId === actorDb.grupoFamiliarId;
      if (!esVendedor && !esRegistrador && !mismaFamiliaVendedor) {
        throw new ForbiddenException(
          'Solo podés informar transferencias de pedidos propios o de tu familia',
        );
      }

      const duplicado = await this.prisma.comprobanteTransferencia.findFirst({
        where: {
          pedidoEventoId: pedido.id,
          estado: EstadoComprobanteTransferencia.PENDIENTE,
        },
        select: { id: true },
      });
      if (duplicado) {
        throw new ConflictException(
          'Ya existe un comprobante pendiente de revisión para este pedido',
        );
      }

      targetUsuarioId = pedido.vendedorUsuarioId ?? actor.sub;
    } else {
      if (targetUsuarioId !== actor.sub) {
        const target = await this.prisma.usuario.findUnique({
          where: { id: targetUsuarioId },
          select: { id: true, activo: true, grupoFamiliarId: true },
        });
        if (!target || !target.activo) {
          throw new NotFoundException('Miembro titular no encontrado');
        }
        if (!actorDb.grupoFamiliarId || target.grupoFamiliarId !== actorDb.grupoFamiliarId) {
          throw new ForbiddenException(
            'Solo podés informar transferencias propias o de integrantes de tu grupo familiar',
          );
        }
        grupoFamiliarId = target.grupoFamiliarId;
      }

      if (cargosIdsUnicos.length > 0) {
        const cargos = await this.prisma.cargoMiembro.findMany({
          where: { id: { in: cargosIdsUnicos } },
          select: {
            id: true,
            estado: true,
            usuarioId: true,
            usuario: { select: { grupoFamiliarId: true } },
          },
        });
        if (cargos.length !== cargosIdsUnicos.length) {
          throw new BadRequestException('Algunas de las cuotas seleccionadas no existen');
        }
        for (const c of cargos) {
          const mismoTitular = c.usuarioId === targetUsuarioId;
          const mismaFamilia =
            Boolean(grupoFamiliarId) && c.usuario.grupoFamiliarId === grupoFamiliarId;
          if (!mismoTitular && !mismaFamilia) {
            throw new ForbiddenException('No podés asociar cuotas que no pertenecen a tu familia');
          }
          if (c.estado !== EstadoCargo.PENDIENTE && c.estado !== EstadoCargo.PARCIAL) {
            throw new BadRequestException(
              `La cuota #${c.id} ya no se encuentra pendiente de pago`,
            );
          }
        }
      }
    }

    // Cada comprobante guarda un archivo de hasta 2 MB en la base: sin tope, cualquier miembro podía
    // llenarla subiendo comprobantes en loop. Tesorería los revisa y libera el cupo.
    const pendientes = await this.prisma.comprobanteTransferencia.count({
      where: { enviadoPorUsuarioId: actor.sub, estado: EstadoComprobanteTransferencia.PENDIENTE },
    });
    if (pendientes >= MAX_COMPROBANTES_PENDIENTES_POR_USUARIO) {
      throw new ConflictException(
        `Ya tenés ${pendientes} comprobantes esperando revisión. Cuando tesorería los revise vas a poder informar más.`,
      );
    }

    const archivo = await this.storage.guardarBase64({
      nombreOriginal: dto.archivo.nombreOriginal,
      mimeType: dto.archivo.mimeType,
      contenidoBase64: dto.archivo.contenidoBase64,
      subidoPorId: actor.sub,
    });

    try {
      const creado = await this.prisma.comprobanteTransferencia.create({
        data: {
          usuarioId: targetUsuarioId,
          enviadoPorUsuarioId: actor.sub,
          pedidoEventoId: dto.pedidoEventoId ?? null,
          montoInformado: dto.montoInformado,
          fechaTransferencia,
          referencia: dto.referencia?.trim() || null,
          observaciones: dto.observaciones?.trim() || null,
          cargosSugeridosJson: dto.pedidoEventoId ? [] : cargosIdsUnicos,
          archivoId: archivo.id,
          estado: EstadoComprobanteTransferencia.PENDIENTE,
        },
        include: {
          archivo: {
            select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
          },
          pedidoEvento: {
            select: {
              id: true,
              compradorNombre: true,
              total: true,
              estado: true,
              evento: { select: { id: true, titulo: true, unidadId: true } },
            },
          },
        },
      });
      return creado;
    } catch (err) {
      await this.storage.eliminar(archivo.id);
      throw err;
    }
  }

  /**
   * Cuentas bancarias visibles en Mis cuotas (`mostrarEnMisCuotas: true`) con alias o CBU cargado
   * (las del grupo y las de las secciones de la familia) y cuotas impagas propias y de los hermanos
   * activos, para informar una sola transferencia por todas.
   */
  async datosParaPagar(actorId: number) {
    const actor = await this.prisma.usuario.findUnique({
      where: { id: actorId },
      select: { id: true, activo: true, grupoFamiliarId: true },
    });
    if (!actor || !actor.activo) throw new ForbiddenException('Usuario inactivo');

    const familia = await this.prisma.usuario.findMany({
      where: {
        activo: true,
        ...(actor.grupoFamiliarId ? { grupoFamiliarId: actor.grupoFamiliarId } : { id: actorId }),
      },
      select: { id: true, asignaciones: { where: { activo: true }, select: { unidadId: true } } },
    });
    const usuarioIds = familia.map((m) => m.id);
    const unidadIds = [...new Set(familia.flatMap((m) => m.asignaciones.map((a) => a.unidadId)))];

    const [cuentas, cargos, enRevision, pedidosEventoPendientesDb] = await Promise.all([
      this.prisma.cuentaFinanciera.findMany({
        where: {
          activa: true,
          tipo: TipoCuenta.BANCO,
          mostrarEnMisCuotas: true,
          AND: [
            { OR: [{ alias: { not: null } }, { cbu: { not: null } }] },
            { OR: [{ unidadId: null }, { unidadId: { in: unidadIds } }] },
          ],
        },
        orderBy: [{ unidadId: { sort: 'asc', nulls: 'first' } }, { id: 'asc' }],
        select: {
          id: true,
          nombre: true,
          alias: true,
          cbu: true,
          titular: true,
          unidad: { select: { nombre: true } },
        },
      }),
      this.prisma.cargoMiembro.findMany({
        where: {
          usuarioId: { in: usuarioIds },
          estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
        },
        orderBy: [{ concepto: { fechaVencimiento: { sort: 'asc', nulls: 'first' } } }, { id: 'asc' }],
        select: {
          id: true,
          usuarioId: true,
          montoFinal: true,
          montoPagado: true,
          usuario: { select: { nombre: true, apellido: true } },
          concepto: { select: { nombre: true, fechaVencimiento: true } },
        },
      }),
      this.prisma.comprobanteTransferencia.findMany({
        where: { usuarioId: { in: usuarioIds }, estado: EstadoComprobanteTransferencia.PENDIENTE },
        select: { cargosSugeridosJson: true },
      }),
      this.prisma.pedidoEvento?.findMany
        ? this.prisma.pedidoEvento.findMany({
            where: {
              estado: EstadoPedidoEvento.PENDIENTE,
              evento: { estado: { in: [EstadoEvento.PUBLICADO, EstadoEvento.FINALIZADO] } },
              OR: [
                { vendedorUsuarioId: { in: usuarioIds } },
                { registradoPorUsuarioId: actorId },
              ],
            },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              eventoId: true,
              compradorNombre: true,
              total: true,
              evento: {
                select: {
                  id: true,
                  titulo: true,
                  unidad: { select: { nombre: true } },
                  cuenta: {
                    select: { id: true, nombre: true, alias: true, cbu: true, titular: true },
                  },
                },
              },
              comprobantes: {
                where: { estado: EstadoComprobanteTransferencia.PENDIENTE },
                select: { id: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const yaInformados = new Set(enRevision.flatMap((c) => normalizarCargosSugeridos(c.cargosSugeridosJson)));
    const hoyIso = fechaIsoArgentinaHoy();
    return {
      cuentas: cuentas.map(({ unidad, ...c }) => ({ ...c, unidadNombre: unidad?.nombre ?? null })),
      cargos: cargos
        .map((c) => ({
          id: c.id,
          usuarioId: c.usuarioId,
          esPropio: c.usuarioId === actorId,
          miembroNombre: `${c.usuario.nombre} ${c.usuario.apellido}`,
          conceptoNombre: c.concepto.nombre,
          fechaVencimiento: c.concepto.fechaVencimiento?.toISOString().slice(0, 10) ?? null,
          vencido: esCuotaVencida(c.concepto.fechaVencimiento, hoyIso),
          saldoPendiente: deCentavos(Math.max(0, aCentavos(c.montoFinal) - aCentavos(c.montoPagado))),
          /** Figura en un comprobante que Tesorería todavía no revisó. */
          enRevision: yaInformados.has(c.id),
        }))
        .filter((c) => c.saldoPendiente > 0),
      pedidosEventoPendientes: pedidosEventoPendientesDb.map((p) => {
        const cuentaEv = p.evento?.cuenta;
        const cuentaPago =
          cuentaEv && (cuentaEv.alias || cuentaEv.cbu)
            ? {
                id: cuentaEv.id,
                nombre: cuentaEv.nombre,
                alias: cuentaEv.alias ?? null,
                cbu: cuentaEv.cbu ?? null,
                titular: cuentaEv.titular ?? null,
              }
            : null;
        return {
          id: p.id,
          eventoId: p.eventoId,
          eventoTitulo: p.evento?.titulo ?? 'Evento',
          unidadNombre: p.evento?.unidad?.nombre ?? null,
          compradorNombre: p.compradorNombre,
          total: Number(p.total),
          enRevision: (p.comprobantes?.length ?? 0) > 0,
          cuentaPago,
        };
      }),
    };
  }

  async listarMios(actorId: number) {
    const items = await this.prisma.comprobanteTransferencia.findMany({
      where: {
        OR: [{ usuarioId: actorId }, { enviadoPorUsuarioId: actorId }],
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      include: {
        archivo: {
          select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
        },
        usuario: { select: { id: true, nombre: true, apellido: true } },
        revisadoPor: { select: { id: true, nombre: true, apellido: true } },
        pago: { select: { id: true, fechaPago: true, montoTotal: true } },
        pedidoEvento: {
          select: {
            id: true,
            compradorNombre: true,
            total: true,
            estado: true,
            evento: { select: { id: true, titulo: true, unidadId: true } },
          },
        },
      },
    });
    return items.map((c) => ({
      ...c,
      montoInformado: Number(c.montoInformado),
      cargosSugeridosIds: normalizarCargosSugeridos(c.cargosSugeridosJson),
      pago: c.pago
        ? { ...c.pago, montoTotal: Number(c.pago.montoTotal) }
        : null,
      pedidoEvento: c.pedidoEvento
        ? { ...c.pedidoEvento, total: Number(c.pedidoEvento.total) }
        : null,
    }));
  }

  async listarGestion(alcance: AlcanceAcceso, q: ListarComprobantesQueryDto, actor?: AuthUser) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para revisar comprobantes');
    }
    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
    }

    const tieneTesoreria = actor
      ? resolverAlcance(actor, ['cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar']) !== null
      : true;

    const filtroUsuario: Prisma.UsuarioWhereInput = {
      AND: [
        filtroUsuariosPorAlcance(alcance),
        q.unidadId !== undefined
          ? { asignaciones: { some: { activo: true, unidadId: q.unidadId } } }
          : {},
      ],
    };

    const filtroOrigen: Prisma.ComprobanteTransferenciaWhereInput =
      q.origen === 'CUOTAS'
        ? { pedidoEventoId: null }
        : q.origen === 'EVENTOS'
          ? { pedidoEventoId: { not: null } }
          : {};

    const whereAlcance: Prisma.ComprobanteTransferenciaWhereInput = !tieneTesoreria
      ? {
          pedidoEventoId: { not: null },
          ...(alcance.tipo === 'UNIDAD'
            ? {
                pedidoEvento: {
                  evento: {
                    unidadId: q.unidadId !== undefined ? q.unidadId : { in: alcance.unidadIds },
                  },
                },
              }
            : q.unidadId !== undefined
              ? { pedidoEvento: { evento: { unidadId: q.unidadId } } }
              : {}),
        }
      : alcance.tipo === 'UNIDAD'
        ? {
            OR: [
              { pedidoEventoId: null, usuario: filtroUsuario },
              {
                pedidoEvento: {
                  evento: {
                    unidadId: q.unidadId !== undefined ? q.unidadId : { in: alcance.unidadIds },
                  },
                },
              },
            ],
          }
        : {
            OR: [
              { pedidoEventoId: null, usuario: filtroUsuario },
              {
                pedidoEventoId: { not: null },
                ...(q.unidadId !== undefined ? { pedidoEvento: { evento: { unidadId: q.unidadId } } } : {}),
              },
            ],
          };

    const wherePendientes: Prisma.ComprobanteTransferenciaWhereInput = {
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      ...whereAlcance,
      ...filtroOrigen,
    };

    const whereLista: Prisma.ComprobanteTransferenciaWhereInput = {
      ...(q.estado !== 'TODOS' ? { estado: q.estado } : {}),
      ...whereAlcance,
      ...filtroOrigen,
    };

    const [pendientesCount, registros] = await Promise.all([
      this.prisma.comprobanteTransferencia.count({ where: wherePendientes }),
      this.prisma.comprobanteTransferencia.findMany({
        where: whereLista,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 150,
        include: {
          archivo: {
            select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
          },
          usuario: {
            select: {
              id: true,
              nombre: true,
              apellido: true,
              dni: true,
              grupoFamiliarId: true,
              saldoAFavor: true,
              asignaciones: {
                where: { activo: true },
                select: {
                  unidadId: true,
                  unidad: { select: { id: true, nombre: true, tipo: true } },
                },
              },
            },
          },
          enviadoPor: { select: { id: true, nombre: true, apellido: true } },
          revisadoPor: { select: { id: true, nombre: true, apellido: true } },
          pago: { select: { id: true, fechaPago: true, montoTotal: true } },
          pedidoEvento: {
            select: {
              id: true,
              compradorNombre: true,
              total: true,
              estado: true,
              evento: {
                select: {
                  id: true,
                  titulo: true,
                  unidadId: true,
                  cuentaId: true,
                  cuenta: { select: { id: true, nombre: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    // Para los pendientes de cuotas, traemos los cargos pendientes del titular (y su familia)
    const pendientes = registros.filter(
      (r) => r.estado === EstadoComprobanteTransferencia.PENDIENTE && !r.pedidoEventoId,
    );
    const titularIdsPendientes = [...new Set(pendientes.map((r) => r.usuarioId))];
    const familiaIdsPendientes = [
      ...new Set(
        pendientes
          .map((r) => r.usuario.grupoFamiliarId)
          .filter((id): id is number => id !== null),
      ),
    ];

    const cargosPendientesTodos =
      titularIdsPendientes.length > 0
        ? await this.prisma.cargoMiembro.findMany({
            where: {
              estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
              AND: [
                {
                  OR: [
                    { usuarioId: { in: titularIdsPendientes } },
                    ...(familiaIdsPendientes.length > 0
                      ? [{ usuario: { grupoFamiliarId: { in: familiaIdsPendientes } } }]
                      : []),
                  ],
                },
                ...(alcance.tipo !== 'GLOBAL' ? [{ usuario: filtroUsuariosPorAlcance(alcance) }] : []),
              ],
            },
            orderBy: [{ concepto: { fechaVencimiento: 'asc' } }, { id: 'asc' }],
            select: {
              id: true,
              usuarioId: true,
              montoFinal: true,
              montoPagado: true,
              estado: true,
              usuario: { select: { id: true, nombre: true, apellido: true, grupoFamiliarId: true } },
              concepto: { select: { id: true, nombre: true, fechaVencimiento: true } },
            },
          })
        : [];

    const items = registros.map((c) => {
      const asigSeccion =
        c.usuario.asignaciones.find((a) => a.unidad.tipo === 'SECCION_RAMA') ??
        c.usuario.asignaciones[0];
      const cargosSugeridosIds = normalizarCargosSugeridos(c.cargosSugeridosJson);
      const cargosDisponibles =
        c.estado === EstadoComprobanteTransferencia.PENDIENTE
          ? cargosPendientesTodos
              .filter(
                (cg) =>
                  cg.usuarioId === c.usuarioId ||
                  (c.usuario.grupoFamiliarId !== null &&
                    cg.usuario.grupoFamiliarId === c.usuario.grupoFamiliarId),
              )
              .map((cg) => ({
                id: cg.id,
                usuarioId: cg.usuarioId,
                miembroNombre: `${cg.usuario.apellido}, ${cg.usuario.nombre}`,
                conceptoNombre: cg.concepto.nombre,
                fechaVencimiento: cg.concepto.fechaVencimiento
                  ? cg.concepto.fechaVencimiento.toISOString().slice(0, 10)
                  : null,
                montoFinal: Number(cg.montoFinal),
                montoPagado: Number(cg.montoPagado),
                saldoPendiente: deCentavos(
                  Math.max(0, aCentavos(cg.montoFinal) - aCentavos(cg.montoPagado)),
                ),
                sugerido: cargosSugeridosIds.includes(cg.id),
              }))
          : [];

      return {
        id: c.id,
        usuarioId: c.usuarioId,
        titular: {
          id: c.usuario.id,
          nombre: c.usuario.nombre,
          apellido: c.usuario.apellido,
          dni: c.usuario.dni,
          unidadNombre: asigSeccion?.unidad.nombre ?? null,
          saldoAFavor: Number(c.usuario.saldoAFavor),
        },
        enviadoPor: c.enviadoPor,
        revisadoPor: c.revisadoPor,
        montoInformado: Number(c.montoInformado),
        fechaTransferencia: c.fechaTransferencia.toISOString().slice(0, 10),
        referencia: c.referencia,
        observaciones: c.observaciones,
        cargosSugeridosIds,
        cargosDisponibles,
        archivo: c.archivo,
        estado: c.estado,
        motivoRechazo: c.motivoRechazo,
        revisadoAt: c.revisadoAt,
        pagoId: c.pagoId,
        pago: c.pago ? { ...c.pago, montoTotal: Number(c.pago.montoTotal) } : null,
        pedidoEventoId: c.pedidoEventoId ?? null,
        pedidoEvento: c.pedidoEvento
          ? { ...c.pedidoEvento, total: Number(c.pedidoEvento.total) }
          : null,
        createdAt: c.createdAt,
      };
    });

    return { pendientesCount, items };
  }

  async obtenerArchivo(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    const comp = await this.prisma.comprobanteTransferencia.findUnique({
      where: { id },
      select: {
        id: true,
        usuarioId: true,
        enviadoPorUsuarioId: true,
        archivoId: true,
        pedidoEvento: {
          select: { evento: { select: { unidadId: true } } },
        },
        usuario: {
          select: {
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!comp) {
      throw new NotFoundException('Comprobante no encontrado');
    }

    const esPropio = comp.usuarioId === actor.sub || comp.enviadoPorUsuarioId === actor.sub;
    if (!esPropio) {
      if (comp.pedidoEvento) {
        const alcanceEvento = resolverAlcance(actor, ['eventos.editar', 'caja.ver', 'caja.editar']);
        const evUnidadId = comp.pedidoEvento.evento?.unidadId ?? null;
        const permitido =
          alcanceEvento?.tipo === 'GLOBAL' ||
          (alcanceEvento?.tipo === 'UNIDAD' &&
            evUnidadId !== null &&
            alcanceEvento.unidadIds.includes(evUnidadId));
        if (!permitido) {
          throw new ForbiddenException('No tiene permiso para ver este comprobante de evento');
        }
      } else {
        const alcanceCuotas = resolverAlcance(actor, ['cobranzas.ver', 'cobranzas.editar', 'caja.ver', 'caja.editar']);
        if (!alcanceCuotas || alcanceCuotas.tipo === 'PROPIO') {
          throw new ForbiddenException('No tiene permiso para ver este comprobante');
        }
        this.assertTitularEnAlcance(
          alcanceCuotas,
          comp.usuario.asignaciones.map((a) => a.unidadId),
        );
      }
    }

    return this.storage.obtener(comp.archivoId);
  }

  async aprobar(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: AprobarComprobanteDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para aprobar comprobantes');
    }

    const comp = await this.prisma.comprobanteTransferencia.findUnique({
      where: { id },
      include: {
        pedidoEvento: {
          include: {
            evento: {
              select: { id: true, titulo: true, estado: true, unidadId: true, rubroId: true, cuentaId: true },
            },
          },
        },
        usuario: {
          select: {
            id: true,
            nombre: true,
            apellido: true,
            grupoFamiliarId: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!comp) {
      throw new NotFoundException('Comprobante no encontrado');
    }

    // Quien informó la transferencia (o es su titular) no puede acreditarla: la revisa otra persona.
    if (comp.enviadoPorUsuarioId === actor.sub || comp.usuarioId === actor.sub) {
      throw new ForbiddenException(
        'No podés aprobar un comprobante que enviaste vos o que es de tu cuenta: tiene que aprobarlo otra persona.',
      );
    }

    if (comp.estado !== EstadoComprobanteTransferencia.PENDIENTE) {
      throw new ConflictException('Este comprobante ya fue procesado anteriormente');
    }

    // Rama A: Comprobante de un pedido de Evento económico
    if (comp.pedidoEventoId && comp.pedidoEvento) {
      const alcanceEvento = resolverAlcance(actor, ['eventos.editar', 'caja.editar']);
      if (!alcanceEvento || alcanceEvento.tipo === 'PROPIO') {
        throw new ForbiddenException('No tiene permisos para aprobar comprobantes de eventos');
      }
      const ev = comp.pedidoEvento.evento;
      if (ev.estado === EstadoEvento.CANCELADO) {
        throw new BadRequestException('No se puede aprobar una transferencia de un evento cancelado');
      }
      if (alcanceEvento.tipo === 'UNIDAD') {
        if (ev.unidadId == null || !alcanceEvento.unidadIds.includes(ev.unidadId)) {
          throw new ForbiddenException(
            'Solo podés aprobar transferencias de eventos propios de tu rama',
          );
        }
      }

      const cuentaDestinoId = dto.cuentaId ?? ev.cuentaId;
      if (!cuentaDestinoId) {
        throw new BadRequestException(
          'Elegí la cuenta bancaria donde ingresó la transferencia',
        );
      }

      const fechaAcreditacionIso =
        dto.fechaPago ??
        (comp.fechaTransferencia instanceof Date
          ? comp.fechaTransferencia.toISOString().slice(0, 10)
          : String(comp.fechaTransferencia).slice(0, 10));
      const fechaMovimiento = parsearFechaOperacion(fechaAcreditacionIso);

      const pedidoActualizado = await this.prisma.$transaction(async (tx) => {
        await lockFilasPorIds(tx, 'pedidos_evento', [comp.pedidoEventoId!]);
        const pedidoTx = await tx.pedidoEvento.findUnique({ where: { id: comp.pedidoEventoId! } });
        if (!pedidoTx) throw new NotFoundException('Pedido de evento no encontrado');
        if (pedidoTx.estado !== EstadoPedidoEvento.PENDIENTE) {
          throw new ConflictException('Este pedido de evento ya no está pendiente de pago');
        }

        const cuenta = await tx.cuentaFinanciera.findUnique({ where: { id: cuentaDestinoId } });
        if (!cuenta || !cuenta.activa) {
          throw new BadRequestException('La cuenta bancaria seleccionada no existe o está inactiva');
        }
        if (cuenta.tipo !== TipoCuenta.BANCO) {
          throw new BadRequestException('Las transferencias de eventos deben acreditarse en una cuenta bancaria');
        }
        if (
          alcanceEvento.tipo === 'UNIDAD' &&
          (cuenta.unidadId == null || !alcanceEvento.unidadIds.includes(cuenta.unidadId))
        ) {
          throw new ForbiddenException(
            'Solo podés acreditar en cuentas financieras de tu propia rama',
          );
        }

        const claimed = await tx.comprobanteTransferencia.updateMany({
          where: { id, estado: EstadoComprobanteTransferencia.PENDIENTE },
          data: {
            estado: EstadoComprobanteTransferencia.APROBADO,
            revisadoPorId: actor.sub,
            revisadoAt: new Date(),
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException('Este comprobante ya fue procesado anteriormente');
        }

        const pUpd = await tx.pedidoEvento.update({
          where: { id: pedidoTx.id },
          data: {
            estado: EstadoPedidoEvento.PAGADO,
            metodoPago: MetodoPago.TRANSFERENCIA,
            cuentaId: cuentaDestinoId,
          },
        });

        await tx.movimientoFinanciero.create({
          data: {
            cuentaId: cuentaDestinoId,
            fecha: fechaMovimiento,
            tipo: TipoMovimientoFinanciero.INGRESO_COBRANZA,
            montoIngreso: pedidoTx.total,
            montoEgreso: 0,
            conceptoTexto: truncarConceptoTexto(
              `Evento ${ev.titulo}: Transferencia aprobada pedido #${pedidoTx.id} (${pedidoTx.compradorNombre})`,
            ),
            pedidoEventoId: pedidoTx.id,
            rubroId: ev.rubroId ?? null,
            creadoPorUsuarioId: actor.sub,
          },
        });

        return pUpd;
      });

      const actualizado = await this.prisma.comprobanteTransferencia.findUniqueOrThrow({
        where: { id },
        include: {
          archivo: {
            select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
          },
          pedidoEvento: {
            select: {
              id: true,
              compradorNombre: true,
              total: true,
              estado: true,
              evento: { select: { id: true, titulo: true, unidadId: true } },
            },
          },
        },
      });

      await this.notificarFamiliaMejorEsfuerzo(
        comp.usuarioId,
        'Transferencia de evento aprobada',
        `Tu transferencia por $${Number(comp.pedidoEvento.total).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} para "${ev.titulo}" fue aprobada.`,
        PrioridadAviso.NORMAL,
      );

      return {
        comprobante: {
          ...actualizado,
          montoInformado: Number(actualizado.montoInformado),
        },
        pedidoEvento: pedidoActualizado,
      };
    }

    const alcanceCobranzas = resolverAlcance(actor, ['cobranzas.editar', 'caja.editar']);
    if (!alcanceCobranzas || alcanceCobranzas.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para aprobar comprobantes de cuotas');
    }

    this.assertTitularEnAlcance(
      alcanceCobranzas,
      comp.usuario.asignaciones.map((a) => a.unidadId),
    );

    const montoAprobado = dto.montoAprobado ?? Number(comp.montoInformado);
    const montoAprobadoCts = aCentavos(montoAprobado);

    // Si el tesorero no envía imputaciones explícitas, resolvemos automáticamente a partir
    // de las cuotas sugeridas por la familia (el excedente va a saldo a favor).
    let imputaciones = dto.imputaciones;
    if (imputaciones === undefined) {
      const sugeridos = normalizarCargosSugeridos(comp.cargosSugeridosJson);
      imputaciones = [];
      if (sugeridos.length > 0) {
        const cargos = await this.prisma.cargoMiembro.findMany({
          where: {
            id: { in: sugeridos },
            estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
          },
          select: { id: true, montoFinal: true, montoPagado: true },
        });
        const porId = new Map(cargos.map((c) => [c.id, c]));
        let restanteCts = montoAprobadoCts;
        for (const cargoId of sugeridos) {
          if (restanteCts <= 0) break;
          const cargo = porId.get(cargoId);
          if (!cargo) continue;
          const saldoCts = Math.max(0, aCentavos(cargo.montoFinal) - aCentavos(cargo.montoPagado));
          if (saldoCts <= 0) continue;
          const aplicarCts = Math.min(restanteCts, saldoCts);
          imputaciones.push({ cargoId, monto: deCentavos(aplicarCts) });
          restanteCts -= aplicarCts;
        }
      }
    }

    const sumaImputacionesCts = imputaciones.reduce((acc, i) => acc + aCentavos(i.monto), 0);
    if (sumaImputacionesCts > montoAprobadoCts) {
      throw new BadRequestException(
        'La suma de cuotas a imputar no puede superar el monto aprobado de la transferencia',
      );
    }

    const referencia =
      dto.referenciaComprobante?.trim() ||
      comp.referencia?.trim() ||
      `COMP-${comp.id}`;
    const observaciones =
      dto.observaciones?.trim() ||
      comp.observaciones?.trim() ||
      `Transferencia informada (#${comp.id})`;

    // El cobro y el paso a APROBADO se guardan en la misma transacción: si cualquiera de los dos
    // falla no queda ninguno (antes podía quedar APROBADO sin pago, o un pago sin comprobante).
    // El updateMany condicionado a PENDIENTE toma la fila: de dos aprobaciones simultáneas, la
    // segunda espera a la primera, ya no encuentra el comprobante pendiente y se deshace entera.
    const fechaPago =
      dto.fechaPago ??
      (comp.fechaTransferencia instanceof Date
        ? comp.fechaTransferencia.toISOString().slice(0, 10)
        : String(comp.fechaTransferencia).slice(0, 10));

    const pagoCreado: { id: number; repetido?: boolean; [key: string]: unknown } =
      await this.cuotas.registrarPago(
        actor,
        alcanceCobranzas,
        {
          usuarioId: comp.usuarioId,
          cuentaId: dto.cuentaId,
          montoTotal: montoAprobado,
          metodoPago: MetodoPago.TRANSFERENCIA,
          fechaPago,
          referenciaComprobante: referencia,
          observaciones,
          imputaciones,
          claveIdempotencia: `comprobante-aprob-${String(comp.id).padStart(6, '0')}`,
        },
        {
          alRegistrarEnTx: async (tx, pago) => {
            const claimed = await tx.comprobanteTransferencia.updateMany({
              where: { id, estado: EstadoComprobanteTransferencia.PENDIENTE },
              data: {
                estado: EstadoComprobanteTransferencia.APROBADO,
                revisadoPorId: actor.sub,
                revisadoAt: new Date(),
                pagoId: pago.id,
              },
            });
            if (claimed.count === 0) {
              throw new ConflictException('Este comprobante ya fue procesado anteriormente');
            }
          },
        },
      );
    // Con la clave de idempotencia ya usada, registrarPago devuelve el pago existente sin correr
    // el paso extra: significa que otra aprobación de este comprobante ya se guardó.
    if (pagoCreado.repetido) {
      throw new ConflictException('Este comprobante ya fue procesado anteriormente');
    }

    const actualizado = await this.prisma.comprobanteTransferencia.findUniqueOrThrow({
      where: { id },
      include: {
        archivo: {
          select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
        },
        pago: { select: { id: true, fechaPago: true, montoTotal: true } },
      },
    });

    await this.notificarFamiliaMejorEsfuerzo(
      comp.usuarioId,
      'Transferencia aprobada',
      `Tu transferencia por $${montoAprobado.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} fue aprobada y acreditada. Ya podés descargar tu recibo en Mi espacio > Mis cuotas.`,
      PrioridadAviso.NORMAL,
    );

    return {
      comprobante: {
        ...actualizado,
        montoInformado: Number(actualizado.montoInformado),
      },
      pago: pagoCreado,
    };
  }

  async rechazar(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: RechazarComprobanteDto,
  ) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para rechazar comprobantes');
    }

    const comp = await this.prisma.comprobanteTransferencia.findUnique({
      where: { id },
      include: {
        pedidoEvento: {
          select: { evento: { select: { unidadId: true } } },
        },
        usuario: {
          select: {
            id: true,
            asignaciones: { where: { activo: true }, select: { unidadId: true } },
          },
        },
      },
    });
    if (!comp) {
      throw new NotFoundException('Comprobante no encontrado');
    }

    if (comp.pedidoEvento) {
      const alcanceEvento = resolverAlcance(actor, ['eventos.editar', 'caja.editar']);
      const evUnidadId = comp.pedidoEvento.evento?.unidadId ?? null;
      const permitido =
        alcanceEvento?.tipo === 'GLOBAL' ||
        (alcanceEvento?.tipo === 'UNIDAD' && evUnidadId !== null && alcanceEvento.unidadIds.includes(evUnidadId));
      if (!permitido) {
        throw new ForbiddenException('No tiene permisos para rechazar este comprobante de evento');
      }
    } else {
      const alcanceCobranzas = resolverAlcance(actor, ['cobranzas.editar', 'caja.editar']);
      if (!alcanceCobranzas || alcanceCobranzas.tipo === 'PROPIO') {
        throw new ForbiddenException('No tiene permisos para rechazar comprobantes de cuotas');
      }
      this.assertTitularEnAlcance(
        alcanceCobranzas,
        comp.usuario.asignaciones.map((a) => a.unidadId),
      );
    }

    const updated = await this.prisma.comprobanteTransferencia.updateMany({
      where: { id, estado: EstadoComprobanteTransferencia.PENDIENTE },
      data: {
        estado: EstadoComprobanteTransferencia.RECHAZADO,
        motivoRechazo: dto.motivoRechazo.trim(),
        revisadoPorId: actor.sub,
        revisadoAt: new Date(),
      },
    });
    if (updated.count === 0) {
      throw new ConflictException('Este comprobante ya fue procesado anteriormente');
    }

    await this.notificarFamiliaMejorEsfuerzo(
      comp.usuarioId,
      'Comprobante de transferencia rechazado',
      `No pudimos validar tu comprobante por $${Number(comp.montoInformado).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. Motivo: ${dto.motivoRechazo.trim()}. Podés volver a enviarlo desde Mi espacio > Mis cuotas.`,
      PrioridadAviso.IMPORTANTE,
    );

    return {
      id,
      estado: EstadoComprobanteTransferencia.RECHAZADO,
      motivoRechazo: dto.motivoRechazo.trim(),
    };
  }

  async cancelarMio(actor: AuthUser, id: number) {
    const comp = await this.prisma.comprobanteTransferencia.findUnique({
      where: { id },
      select: {
        id: true,
        usuarioId: true,
        enviadoPorUsuarioId: true,
        archivoId: true,
        estado: true,
      },
    });
    if (!comp) {
      throw new NotFoundException('Comprobante no encontrado');
    }
    if (comp.enviadoPorUsuarioId !== actor.sub && comp.usuarioId !== actor.sub) {
      throw new ForbiddenException('No podés cancelar un comprobante ajeno');
    }
    if (comp.estado !== EstadoComprobanteTransferencia.PENDIENTE) {
      throw new BadRequestException('Solo podés cancelar comprobantes que todavía están en revisión');
    }

    await this.prisma.$transaction(async (tx) => {
      const borrado = await tx.comprobanteTransferencia.deleteMany({
        where: { id, estado: EstadoComprobanteTransferencia.PENDIENTE },
      });
      if (borrado.count === 0) {
        throw new ConflictException('Este comprobante ya fue procesado anteriormente');
      }
      if (!this.storage && comp.archivoId && tx.archivoAdjunto?.deleteMany) {
        await tx.archivoAdjunto.deleteMany({ where: { id: comp.archivoId } });
      }
    });

    if (this.storage && comp.archivoId) {
      await this.storage.eliminar(comp.archivoId).catch((e: unknown) => {
        this.logger.warn(
          `No se pudo eliminar archivo del comprobante cancelado #${id}: ${(e as Error).message}`,
        );
      });
    }

    return { ok: true, id };
  }
}
