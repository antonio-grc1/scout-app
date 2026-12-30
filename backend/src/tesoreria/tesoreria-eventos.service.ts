import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  EstadoEvento,
  EstadoPedidoEvento,
  EstadoTicketEvento,
  MetodoPago,
  Prisma,
  TipoCuenta,
  TipoEvento,
  TipoMovimientoFinanciero,
} from '@prisma/client';
import { generateTokenQR, verifyTokenQR } from '../common/utils/qr-token.util.js';
import { describirFechaArgentina, parsearFechaOperacion } from '../common/utils/fechas.util.js';
import {
  assertUnidadEnAlcance,
  filtroUsuariosPorAlcance,
  resolverAlcance,
} from '../common/scope/alcance.util.js';
import type { AlcanceAcceso, AuthUser } from '../common/types/auth.types.js';
import type {
  AcreditarGananciasEventoDto,
  ActualizarEventoDto,
  ActualizarPedidoEventoDto,
  CrearEventoDto,
  CrearPedidoEventoDto,
  ValidarTicketQrDto,
} from './tesoreria.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  aCentavos,
  assertSaldoCuentaDisponibleEnTx,
  centavosADecimal,
  deCentavos,
  lockFilasPorIds,
  runInTransaction,
  truncarConceptoTexto,
  type MontoDecimal,
} from './tesoreria-shared.js';

/** Respuesta del canje de un QR de evento (validación, selección de unidades o rechazo). */
export interface ResultadoValidacionQr {
  ok: boolean;
  estado: string;
  mensaje: string;
  alertaPagoPendiente?: boolean;
  montoPendiente?: number;
  pedidoId?: number;
  /** Lo que queda por retirar tras una entrega parcial */
  pendiente?: string | null;
  /** Con estado SELECCION: productos del QR para elegir qué se entrega */
  vales?: Array<{ ticketId: number; producto: string; cantidad: number; retirada: number; pendiente: number }>;
  ticket?: {
    id: number;
    pedidoId: number;
    producto: string;
    cantidad: number;
    detalle: string;
    comprador: string;
    vendedor: string | null;
    evento: string;
    pedidoEstado: EstadoPedidoEvento;
    pedidoTotal: number;
    pedidoMetodoPago: MetodoPago | null;
    fechaUso: Date | null;
  };
}

/** Un vale cuenta como retirado si se entregó alguna de sus unidades (retiro parcial incluido). */
const tieneRetiro = (t: { estado: EstadoTicketEvento; cantidadRetirada?: number | null }) =>
  t.estado === EstadoTicketEvento.UTILIZADO || (t.cantidadRetirada ?? 0) > 0;

interface MetricasEventoCts {
  cantidadPedidos: number;
  totalVentaCts: number;
  totalGananciaCts: number;
  totalTickets: number;
  ticketsRetirados: number;
}

/**
 * Suma las métricas de un evento a partir de sus pedidos. Cuenta todos los
 * pedidos, pero los cancelados no suman venta, ganancia ni vales.
 */
function acumularMetricasPedidos(
  pedidos: Array<{
    estado: EstadoPedidoEvento;
    total: MontoDecimal;
    totalGanancia: MontoDecimal;
    tickets?: Array<{ cantidad: number; cantidadRetirada: number | null }>;
  }>,
): MetricasEventoCts {
  const m: MetricasEventoCts = {
    cantidadPedidos: pedidos.length,
    totalVentaCts: 0,
    totalGananciaCts: 0,
    totalTickets: 0,
    ticketsRetirados: 0,
  };
  for (const p of pedidos) {
    if (p.estado === EstadoPedidoEvento.CANCELADO) continue;
    m.totalVentaCts += aCentavos(p.total);
    m.totalGananciaCts += aCentavos(p.totalGanancia);
    for (const t of p.tickets ?? []) {
      m.totalTickets += t.cantidad;
      // Unidades entregadas, incluidos los retiros parciales
      m.ticketsRetirados += t.cantidadRetirada ?? 0;
    }
  }
  return m;
}

function formatearMetricas(m: MetricasEventoCts) {
  return {
    cantidadPedidos: m.cantidadPedidos,
    totalVenta: deCentavos(m.totalVentaCts),
    totalGanancia: deCentavos(m.totalGananciaCts),
    totalTickets: m.totalTickets,
    ticketsRetirados: m.ticketsRetirados,
    porcentajeRetirado:
      m.totalTickets > 0 ? Math.round((m.ticketsRetirados / m.totalTickets) * 10000) / 100 : 0,
  };
}

@Injectable()
export class TesoreriaEventosService {
  constructor(private readonly prisma: PrismaService) {}

  // ===========================================================================
  // EVENTOS ECONÓMICOS, PEDIDOS Y TICKETS QR (FASE 4)
  // ===========================================================================

  /**
   * Las rutas de pedidos se abren con `eventos.ver`, pero escribir (vender, modificar, borrar,
   * validar QR) depende del alcance de `eventos.editar` / `caja.editar`. Devuelve la intersección
   * de ambos alcances: quien tiene la escritura solo sobre lo propio opera como PROPIO y quien la
   * tiene en otras unidades no la usa en las que solo puede ver.
   */
  private alcanceEscrituraEvento(actor: AuthUser, alcance: AlcanceAcceso, message: string): AlcanceAcceso {
    if (alcance.tipo === 'PROPIO') return alcance;
    const escritura = resolverAlcance(actor, ['eventos.editar', 'caja.editar']);
    if (!escritura) {
      if (resolverAlcance(actor, 'eventos.ver')) {
        return { tipo: 'PROPIO', usuarioId: actor.sub };
      }
      throw new ForbiddenException(message);
    }
    if (escritura.tipo === 'PROPIO' || alcance.tipo === 'GLOBAL') return escritura;
    if (escritura.tipo === 'GLOBAL') return alcance;
    const comunes = alcance.unidadIds.filter((id) => escritura.unidadIds.includes(id));
    if (comunes.length === 0) throw new ForbiddenException(message);
    return { ...alcance, unidadIds: comunes };
  }

  private esGestorDeEvento(
    alcance: AlcanceAcceso,
    evento: { unidadId?: number | null },
    actor?: AuthUser,
  ): boolean {
    const alcanceBase = actor
      ? resolverAlcance(actor, ['eventos.editar', 'caja.editar'])
      : alcance;
    if (!alcanceBase || alcanceBase.tipo === 'PROPIO') return false;
    if (alcanceBase.tipo === 'GLOBAL') return true;
    if (alcanceBase.tipo === 'UNIDAD' && evento.unidadId != null) {
      return alcanceBase.unidadIds.includes(evento.unidadId);
    }
    return false;
  }

  private assertCuentaEventoEnAlcance(
    alcance: AlcanceAcceso,
    cuenta: { unidadId?: number | null },
  ): void {
    if (alcance.tipo === 'GLOBAL') return;
    if (
      alcance.tipo === 'UNIDAD' &&
      cuenta.unidadId != null &&
      alcance.unidadIds.includes(cuenta.unidadId)
    ) {
      return;
    }
    throw new ForbiddenException('Solo podés usar cuentas financieras de tu propia rama');
  }

  private cuentaPagoPublica(
    cuenta?: {
      id: number;
      nombre: string;
      alias?: string | null;
      cbu?: string | null;
      titular?: string | null;
    } | null,
  ) {
    if (!cuenta || (!cuenta.alias && !cuenta.cbu)) return null;
    return {
      id: cuenta.id,
      nombre: cuenta.nombre,
      alias: cuenta.alias ?? null,
      cbu: cuenta.cbu ?? null,
      titular: cuenta.titular ?? null,
    };
  }

  private unidadesDelActor(actor?: AuthUser): number[] {
    if (!actor?.asignaciones) return [];
    return [...new Set(actor.asignaciones.map((a) => a.unidadId).filter((id) => Number.isInteger(id) && id > 0))];
  }

  private sanitizeItemsEventoParaPropio<T extends Record<string, any>>(items: T[]): Omit<T, 'costoUnitario' | 'stockTotal'>[] {
    return items.map(({ costoUnitario: _c, stockTotal: _st, ...publico }) => publico);
  }

  private calcularPreciosItemEvento(it: {
    precioVenta: number | string;
    costoUnitario?: number | string;
    gananciaUnitaria?: number | string;
  }) {
    const precioCts = aCentavos(it.precioVenta);
    const costoCts = aCentavos(it.costoUnitario ?? 0);
    const gananciaCts =
      it.gananciaUnitaria !== undefined ? aCentavos(it.gananciaUnitaria) : precioCts - costoCts;
    return {
      precioVenta: centavosADecimal(precioCts),
      costoUnitario: centavosADecimal(costoCts),
      gananciaUnitaria: centavosADecimal(gananciaCts),
    };
  }

  private calcularItemsPedido<
    T extends {
      id: number;
      nombre: string;
      precioVenta: Prisma.Decimal | number | string;
      gananciaUnitaria: Prisma.Decimal | number | string;
      stockDisponible: number | null;
    },
  >(
    itemsDto: Array<{ itemId: number; cantidad: number }>,
    itemsMap: Map<number, T>,
  ) {
    let totalVentaCts = 0;
    let totalGananciaCts = 0;

    const itemsCalculados: Array<{
      item: T;
      cantidad: number;
      precioUnitario: Prisma.Decimal;
      subtotal: Prisma.Decimal;
      gananciaUnitaria: Prisma.Decimal;
      subtotalGanancia: Prisma.Decimal;
    }> = [];

    for (const pItem of itemsDto) {
      const dbItem = itemsMap.get(pItem.itemId);
      if (!dbItem) {
        throw new BadRequestException(`El producto con ID ${pItem.itemId} no pertenece a este evento`);
      }
      if (dbItem.stockDisponible !== null && dbItem.stockDisponible < pItem.cantidad) {
        throw new BadRequestException(
          `Stock insuficiente para "${dbItem.nombre}". Disponibles: ${dbItem.stockDisponible}`,
        );
      }

      const pUnitCts = aCentavos(dbItem.precioVenta);
      const subCts = pUnitCts * pItem.cantidad;
      const gUnitCts = aCentavos(dbItem.gananciaUnitaria);
      const subGCts = gUnitCts * pItem.cantidad;

      totalVentaCts += subCts;
      totalGananciaCts += subGCts;

      itemsCalculados.push({
        item: dbItem,
        cantidad: pItem.cantidad,
        precioUnitario: centavosADecimal(pUnitCts),
        subtotal: centavosADecimal(subCts),
        gananciaUnitaria: centavosADecimal(gUnitCts),
        subtotalGanancia: centavosADecimal(subGCts),
      });
    }

    return { itemsCalculados, totalVentaCts, totalGananciaCts };
  }

  async listarEventos(alcance: AlcanceAcceso, tipo?: TipoEvento, actor?: AuthUser) {
    const esPropio = alcance.tipo === 'PROPIO';
    const esGlobal = alcance.tipo === 'GLOBAL';
    const usarAgregadoSql =
      esGlobal &&
      typeof (this.prisma as { $queryRaw?: unknown }).$queryRaw === 'function' &&
      typeof this.prisma.pedidoEvento?.groupBy === 'function';

    const unidadesActor = this.unidadesDelActor(actor);
    const filtroUnidad: Prisma.EventoWhereInput =
      alcance.tipo === 'UNIDAD'
        ? { OR: [{ unidadId: null }, { unidadId: { in: alcance.unidadIds } }] }
        : esPropio && actor
          ? unidadesActor.length > 0
            ? { OR: [{ unidadId: null }, { unidadId: { in: unidadesActor } }] }
            : { unidadId: null }
          : {};

    const where: Prisma.EventoWhereInput = {
      ...(tipo ? { tipo } : {}),
      ...(esPropio
        ? { estado: { in: [EstadoEvento.PUBLICADO, EstadoEvento.FINALIZADO] } }
        : {}),
      ...filtroUnidad,
    };

    const eventos = await this.prisma.evento.findMany({
      where,
      take: 200,
      include: {
        rubro: { select: { id: true, nombre: true } },
        unidad: { select: { id: true, nombre: true } },
        cuenta: {
          select: { id: true, nombre: true, tipo: true, unidadId: true, alias: true, cbu: true, titular: true },
        },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        items: { orderBy: { id: 'asc' } },
        ...(!esPropio && !usarAgregadoSql
          ? {
              pedidos: {
                ...(alcance.tipo === 'UNIDAD'
                  ? {
                      where: {
                        OR: [
                          { vendedorUsuario: filtroUsuariosPorAlcance(alcance) },
                          { evento: { unidadId: { in: alcance.unidadIds } } },
                        ],
                      },
                    }
                  : {}),
                select: {
                  id: true,
                  vendedorUsuarioId: true,
                  total: true,
                  totalGanancia: true,
                  gananciaAcreditada: true,
                  estado: true,
                  tickets: {
                    select: { id: true, estado: true, cantidad: true, cantidadRetirada: true },
                  },
                },
              },
            }
          : {}),
      },
      orderBy: { fechaEvento: 'desc' },
    });

    const metricasSqlMap = new Map<
      number,
      {
        cantidadPedidos: number;
        totalVentaCts: number;
        totalGananciaCts: number;
        totalTickets: number;
        ticketsRetirados: number;
      }
    >();

    if (usarAgregadoSql && eventos.length > 0) {
      const eventoIds = eventos.map((e) => e.id);
      const [pedidosAgg, ticketsAgg] = await Promise.all([
        this.prisma.pedidoEvento.groupBy({
          by: ['eventoId', 'estado'],
          where: { eventoId: { in: eventoIds } },
          _count: { id: true },
          _sum: { total: true, totalGanancia: true },
        }),
        this.prisma.$queryRaw<
          Array<{
            eventoId: number;
            estado: string;
            cantidad: number;
            retirada: number;
          }>
        >`
          SELECT
            pe."evento_id" AS "eventoId",
            te."estado"::text AS estado,
            COALESCE(SUM(te."cantidad"), 0)::int AS cantidad,
            COALESCE(SUM(te."cantidad_retirada"), 0)::int AS retirada
          FROM "tickets_evento" te
          INNER JOIN "pedidos_evento" pe ON pe."id" = te."pedido_id"
          WHERE pe."evento_id" IN (${Prisma.join(eventoIds)})
            AND pe."estado" <> 'CANCELADO'::"EstadoPedidoEvento"
          GROUP BY pe."evento_id", te."estado"
        `,
      ]);

      const ensureMetric = (eventoId: number) => {
        if (!metricasSqlMap.has(eventoId)) {
          metricasSqlMap.set(eventoId, {
            cantidadPedidos: 0,
            totalVentaCts: 0,
            totalGananciaCts: 0,
            totalTickets: 0,
            ticketsRetirados: 0,
          });
        }
        return metricasSqlMap.get(eventoId)!;
      };

      for (const row of pedidosAgg) {
        const m = ensureMetric(row.eventoId);
        m.cantidadPedidos += row._count.id;
        if (row.estado !== EstadoPedidoEvento.CANCELADO) {
          m.totalVentaCts += aCentavos(row._sum.total ?? 0);
          m.totalGananciaCts += aCentavos(row._sum.totalGanancia ?? 0);
        }
      }

      for (const tRow of ticketsAgg) {
        const m = ensureMetric(Number(tRow.eventoId));
        m.totalTickets += Number(tRow.cantidad);
        // Cuenta unidades entregadas, incluidos los retiros parciales
        m.ticketsRetirados += Number(tRow.retirada);
      }
    }

    return eventos.map((ev: any) => {
      const puedeGestionar = this.esGestorDeEvento(alcance, ev, actor);
      let cantidadPedidos = 0;
      let totalVentaCts = 0;
      let totalGananciaCts = 0;
      let totalTickets = 0;
      let ticketsRetirados = 0;

      if (!esPropio) {
        if (usarAgregadoSql) {
          const m = metricasSqlMap.get(ev.id);
          if (m) {
            cantidadPedidos = m.cantidadPedidos;
            totalVentaCts = m.totalVentaCts;
            totalGananciaCts = m.totalGananciaCts;
            totalTickets = m.totalTickets;
            ticketsRetirados = m.ticketsRetirados;
          }
        } else {
          ({ cantidadPedidos, totalVentaCts, totalGananciaCts, totalTickets, ticketsRetirados } =
            acumularMetricasPedidos(Array.isArray(ev.pedidos) ? ev.pedidos : []));
        }
      }

      return {
        id: ev.id,
        titulo: ev.titulo,
        descripcion: ev.descripcion,
        tipo: ev.tipo,
        estado: ev.estado,
        fechaEvento: ev.fechaEvento,
        fechaFin: ev.fechaFin,
        lugarEntrega: ev.lugarEntrega,
        rubro: ev.rubro,
        rubroId: ev.rubroId,
        unidadId: ev.unidadId ?? null,
        unidad: ev.unidad ?? null,
        puedeGestionar,
        cuenta: puedeGestionar ? ev.cuenta : null,
        cuentaId: puedeGestionar ? ev.cuentaId : null,
        cuentaPago: this.cuentaPagoPublica(ev.cuenta),
        creadoPor: ev.creadoPor,
        items: esPropio ? this.sanitizeItemsEventoParaPropio(ev.items) : ev.items,
        ...(esPropio
          ? {}
          : {
              metricas: formatearMetricas({
                cantidadPedidos,
                totalVentaCts,
                totalGananciaCts,
                totalTickets,
                ticketsRetirados,
              }),
            }),
      };
    });
  }

  async obtenerEventoPorId(alcance: AlcanceAcceso, id: number, actor?: AuthUser) {
    const ev = await this.prisma.evento.findUnique({
      where: { id },
      include: {
        rubro: { select: { id: true, nombre: true } },
        unidad: { select: { id: true, nombre: true } },
        cuenta: {
          select: { id: true, nombre: true, tipo: true, unidadId: true, alias: true, cbu: true, titular: true },
        },
        creadoPor: { select: { id: true, nombre: true, apellido: true } },
        items: { orderBy: { id: 'asc' } },
        pedidos: {
          where:
            alcance.tipo === 'PROPIO'
              ? { vendedorUsuarioId: alcance.usuarioId }
              : alcance.tipo === 'UNIDAD'
                ? {
                    OR: [
                      { vendedorUsuario: filtroUsuariosPorAlcance(alcance) },
                      { evento: { unidadId: { in: alcance.unidadIds } } },
                    ],
                  }
                : {},
          include: {
            vendedorUsuario: {
              select: {
                id: true,
                nombre: true,
                apellido: true,
                dni: true,
                // Rama del vendedor, para filtrar y exportar las ventas por rama
                asignaciones: {
                  where: { activo: true },
                  select: {
                    unidadId: true,
                    unidad: {
                      select: {
                        nombre: true,
                        rama: { select: { nombre: true, ordenProgresion: true } },
                      },
                    },
                  },
                },
              },
            },
            registradoPor: { select: { id: true, nombre: true, apellido: true } },
            detalles: { include: { item: true } },
            tickets: {
              include: {
                item: true,
                validador: { select: { id: true, nombre: true, apellido: true } },
              },
              orderBy: { id: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!ev) throw new NotFoundException('Evento no encontrado');

    const unidadesActor = this.unidadesDelActor(actor);
    if (ev.unidadId != null) {
      if (alcance.tipo === 'UNIDAD' && !alcance.unidadIds.includes(ev.unidadId)) {
        throw new ForbiddenException('Este evento pertenece a otra rama o sección');
      }
      if (alcance.tipo === 'PROPIO' && actor && !unidadesActor.includes(ev.unidadId)) {
        throw new ForbiddenException('Este evento pertenece a otra rama o sección');
      }
    }

    if (
      alcance.tipo === 'PROPIO' &&
      ev.estado !== EstadoEvento.PUBLICADO &&
      ev.estado !== EstadoEvento.FINALIZADO
    ) {
      throw new NotFoundException('Evento no encontrado');
    }

    const puedeGestionar = this.esGestorDeEvento(alcance, ev, actor);
    const cuentaPago = this.cuentaPagoPublica(ev.cuenta);

    if (alcance.tipo === 'PROPIO') {
      const pedidosPropios = (ev.pedidos ?? []).filter((p: any) => p.vendedorUsuarioId === alcance.usuarioId);
      return {
        ...sinCostosInternos({ ...ev, pedidos: pedidosPropios }),
        puedeGestionar: false,
        cuenta: null,
        cuentaId: null,
        cuentaPago,
        items: this.sanitizeItemsEventoParaPropio(ev.items),
      };
    }

    // Mismas métricas que el listado, sobre los pedidos ya filtrados por alcance en Prisma.
    const metricas = formatearMetricas(acumularMetricasPedidos(ev.pedidos ?? []));
    if (!puedeGestionar) {
      return {
        ...ev,
        puedeGestionar: false,
        cuenta: null,
        cuentaId: null,
        cuentaPago,
        metricas,
      };
    }
    return { ...ev, puedeGestionar: true, cuentaPago, metricas };
  }

  async crearEvento(actor: AuthUser, alcance: AlcanceAcceso, dto: CrearEventoDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tienes permisos para crear eventos económicos');
    }

    let unidadIdFinal: number | null = dto.unidadId ?? null;
    if (alcance.tipo === 'UNIDAD') {
      if (dto.unidadId === null) {
        throw new ForbiddenException('Solo usuarios con alcance global pueden crear eventos para todo el grupo');
      }
      if (dto.unidadId !== undefined) {
        assertUnidadEnAlcance(alcance, dto.unidadId);
        unidadIdFinal = dto.unidadId;
      } else if (alcance.unidadIds.length === 1) {
        unidadIdFinal = alcance.unidadIds[0];
      } else {
        throw new BadRequestException('Elegí la rama o sección para este evento');
      }
    }

    if (unidadIdFinal != null && this.prisma.unidadOrganizativa?.findUnique) {
      const unidad = await this.prisma.unidadOrganizativa.findUnique({ where: { id: unidadIdFinal } });
      if (!unidad || !unidad.activa) {
        throw new BadRequestException('La rama o sección seleccionada no existe o está inactiva');
      }
    }

    if (dto.rubroId) {
      const rubro = await this.prisma.rubroContable.findUnique({ where: { id: dto.rubroId } });
      if (!rubro) throw new NotFoundException('El rubro contable indicado no existe');
      if ('activo' in rubro && !(rubro as { activo?: boolean }).activo) {
        throw new BadRequestException('El rubro contable seleccionado está inactivo');
      }
      if ('tipo' in rubro && rubro.tipo && rubro.tipo !== 'INGRESO') {
        throw new BadRequestException('El rubro de un evento económico debe ser de tipo INGRESO');
      }
      if (rubro.unidadId != null) {
        assertUnidadEnAlcance(alcance, rubro.unidadId);
      }
    }

    if (dto.cuentaId) {
      const cuenta = await this.prisma.cuentaFinanciera.findUnique({ where: { id: dto.cuentaId } });
      if (!cuenta) throw new NotFoundException('La cuenta financiera indicada no existe');
      if (!cuenta.activa) throw new BadRequestException('La cuenta financiera se encuentra inactiva');
      this.assertCuentaEventoEnAlcance(alcance, cuenta);
    }

    return this.prisma.evento.create({
      data: {
        titulo: dto.titulo,
        descripcion: dto.descripcion,
        tipo: dto.tipo as TipoEvento,
        estado: (dto.estado || EstadoEvento.PUBLICADO) as EstadoEvento,
        fechaEvento: parsearFechaOperacion(dto.fechaEvento),
        fechaFin: dto.fechaFin ? parsearFechaOperacion(dto.fechaFin) : null,
        lugarEntrega: dto.lugarEntrega,
        rubroId: dto.rubroId ?? null,
        cuentaId: dto.cuentaId ?? null,
        unidadId: unidadIdFinal,
        creadoPorUsuarioId: actor.sub,
        items: {
          create: dto.items.map((it) => ({
            nombre: it.nombre,
            descripcion: it.descripcion,
            ...this.calcularPreciosItemEvento(it),
            stockTotal: it.stockTotal ?? null,
            stockDisponible: it.stockTotal ?? null,
          })),
        },
      },
      include: {
        items: true,
        rubro: true,
        unidad: { select: { id: true, nombre: true } },
        cuenta: true,
      },
    });
  }

  async actualizarEvento(actor: AuthUser, alcance: AlcanceAcceso, id: number, dto: ActualizarEventoDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tienes permisos para editar eventos económicos');
    }

    return runInTransaction(this.prisma, async (tx) => {
      await lockFilasPorIds(tx, 'eventos', [id]);

      const evento = await tx.evento.findUnique({ where: { id } });
      if (!evento) throw new NotFoundException('Evento no encontrado');
      if (!this.esGestorDeEvento(alcance, evento)) {
        throw new ForbiddenException('Solo podés editar eventos propios de tu rama');
      }

      if (dto.unidadId !== undefined && alcance.tipo === 'UNIDAD') {
        if (dto.unidadId === null) {
          throw new ForbiddenException('Solo usuarios con alcance global pueden pasar un evento a todo el grupo');
        }
        assertUnidadEnAlcance(alcance, dto.unidadId);
      }
      if (dto.unidadId != null && tx.unidadOrganizativa?.findUnique) {
        const unidadNueva = await tx.unidadOrganizativa.findUnique({ where: { id: dto.unidadId } });
        if (!unidadNueva || !unidadNueva.activa) {
          throw new BadRequestException('La rama o sección seleccionada no existe o está inactiva');
        }
      }

      if (
        evento.estado === EstadoEvento.CANCELADO &&
        dto.estado &&
        dto.estado !== EstadoEvento.CANCELADO
      ) {
        throw new BadRequestException('No se puede reactivar un evento ya cancelado');
      }

      if (dto.rubroId) {
        const rubro = await tx.rubroContable.findUnique({ where: { id: dto.rubroId } });
        if (!rubro) throw new NotFoundException('El rubro contable indicado no existe');
        if ('activo' in rubro && !(rubro as { activo?: boolean }).activo) {
          throw new BadRequestException('El rubro contable seleccionado está inactivo');
        }
        if ('tipo' in rubro && rubro.tipo && rubro.tipo !== 'INGRESO') {
          throw new BadRequestException('El rubro de un evento económico debe ser de tipo INGRESO');
        }
        if (rubro.unidadId != null) {
          assertUnidadEnAlcance(alcance, rubro.unidadId);
        }
      }

      if (dto.cuentaId) {
        const cuenta = await tx.cuentaFinanciera.findUnique({ where: { id: dto.cuentaId } });
        if (!cuenta) throw new NotFoundException('La cuenta financiera indicada no existe');
        if (!cuenta.activa) throw new BadRequestException('La cuenta financiera se encuentra inactiva');
        this.assertCuentaEventoEnAlcance(alcance, cuenta);
      }

      if (dto.items && dto.items.length > 0) {
        if (evento.estado === EstadoEvento.FINALIZADO || evento.estado === EstadoEvento.CANCELADO) {
          throw new BadRequestException('No se pueden reemplazar los productos de un evento finalizado o cancelado');
        }
        const tienePedidos = await tx.pedidoEvento.count({ where: { eventoId: id } });
        if (tienePedidos > 0) {
          throw new ConflictException(
            'No se pueden reemplazar los productos de un evento que ya posee pedidos registrados',
          );
        }
        await tx.itemEvento.deleteMany({ where: { eventoId: id } });
        await tx.itemEvento.createMany({
          data: dto.items.map((it) => ({
            eventoId: id,
            nombre: it.nombre,
            descripcion: it.descripcion,
            ...this.calcularPreciosItemEvento(it),
            stockTotal: it.stockTotal ?? null,
            stockDisponible: it.stockTotal ?? null,
          })),
        });
      }

      return tx.evento.update({
        where: { id },
        data: {
          ...(dto.titulo ? { titulo: dto.titulo } : {}),
          ...(dto.descripcion !== undefined ? { descripcion: dto.descripcion } : {}),
          ...(dto.tipo ? { tipo: dto.tipo as TipoEvento } : {}),
          ...(dto.estado ? { estado: dto.estado as EstadoEvento } : {}),
          ...(dto.fechaEvento ? { fechaEvento: parsearFechaOperacion(dto.fechaEvento) } : {}),
          ...(dto.fechaFin !== undefined ? { fechaFin: dto.fechaFin ? parsearFechaOperacion(dto.fechaFin) : null } : {}),
          ...(dto.lugarEntrega !== undefined ? { lugarEntrega: dto.lugarEntrega } : {}),
          ...(dto.rubroId !== undefined ? { rubroId: dto.rubroId } : {}),
          ...(dto.cuentaId !== undefined ? { cuentaId: dto.cuentaId } : {}),
          ...(dto.unidadId !== undefined ? { unidadId: dto.unidadId } : {}),
        },
        include: {
          items: true,
          rubro: true,
          unidad: { select: { id: true, nombre: true } },
          cuenta: true,
        },
      });
    });
  }

  async eliminarEvento(alcance: AlcanceAcceso, id: number, actorId?: number) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tienes permisos para eliminar eventos económicos');
    }

    return runInTransaction(this.prisma, async (tx) => {
      await lockFilasPorIds(tx, 'eventos', [id]);
      const findEvento = (tx as any).evento?.findUnique
        ? (tx as any).evento.findUnique.bind((tx as any).evento)
        : this.prisma.evento.findUnique.bind(this.prisma.evento);

      const evento = await findEvento({
        where: { id },
        include: {
          pedidos: {
            include: {
              tickets: true,
            },
          },
        },
      });

      if (!evento) {
        throw new NotFoundException(`Evento con ID ${id} no encontrado`);
      }
      if (!this.esGestorDeEvento(alcance, evento)) {
        throw new ForbiddenException('Solo podés eliminar eventos propios de tu rama');
      }

      const tieneGananciasAcreditadas = evento.pedidos.some((p: any) => p.gananciaAcreditada);
      if (tieneGananciasAcreditadas) {
        throw new BadRequestException(
          'No se puede eliminar un evento que ya tiene pedidos con ganancias liquidadas a las familias. Puede marcarlo como CANCELADO o FINALIZADO.',
        );
      }

      const tieneTicketsUtilizados = evento.pedidos.some((p: any) =>
        p.tickets.some(tieneRetiro),
      );
      if (tieneTicketsUtilizados) {
        throw new BadRequestException(
          'No se puede eliminar un evento con vales o entradas ya canjeadas/utilizadas. Puede cambiar su estado a CANCELADO.',
        );
      }

      const movs = tx.movimientoFinanciero?.findMany
        ? await tx.movimientoFinanciero.findMany({
            where: { pedidoEvento: { eventoId: id } },
            include: { cuenta: true },
          })
        : [];
      if (Array.isArray(movs) && movs.length > 0) {
        for (const m of movs) {
          if (m.cuenta) {
            this.assertCuentaEventoEnAlcance(alcance, m.cuenta);
          }
        }
        await lockFilasPorIds(
          tx,
          'cuentas_financieras',
          movs.map((m: any) => m.cuentaId),
        );
        const totalPorCuentaCts = new Map<number, number>();
        for (const mov of movs as any[]) {
          if (mov.cuenta && 'activa' in mov.cuenta && !mov.cuenta.activa) {
            throw new BadRequestException(
              `No se puede eliminar el evento porque la cuenta ${mov.cuenta.nombre} se encuentra inactiva`,
            );
          }
          totalPorCuentaCts.set(
            mov.cuentaId,
            (totalPorCuentaCts.get(mov.cuentaId) ?? 0) + aCentavos(mov.montoIngreso),
          );
        }
        for (const [cuentaId, montoCts] of totalPorCuentaCts) {
          if (montoCts > 0) {
            const monto = deCentavos(montoCts);
            await assertSaldoCuentaDisponibleEnTx(
              tx,
              cuentaId,
              monto,
              (saldoDisp) =>
                `Saldo insuficiente en la cuenta #${cuentaId} para revertir los cobros del evento ($${saldoDisp} disponibles vs $${monto} a revertir).`,
            );
          }
        }
      }

      if (tx.comprobanteTransferencia?.updateMany) {
        await tx.comprobanteTransferencia.updateMany({
          where: {
            pedidoEvento: { eventoId: id },
            estado: 'PENDIENTE',
          },
          data: {
            estado: 'RECHAZADO',
            motivoRechazo: 'El evento fue eliminado',
            revisadoPorId: actorId ?? null,
            revisadoAt: new Date(),
          },
        });
      }

      await tx.movimientoFinanciero.deleteMany({
        where: { pedidoEvento: { eventoId: id } },
      });

      await tx.ticketEvento.deleteMany({
        where: { pedido: { eventoId: id } },
      });

      await tx.detallePedidoEvento.deleteMany({
        where: { pedido: { eventoId: id } },
      });

      await tx.pedidoEvento.deleteMany({
        where: { eventoId: id },
      });

      await tx.itemEvento.deleteMany({
        where: { eventoId: id },
      });

      return tx.evento.delete({
        where: { id },
      });
    });
  }

  async crearPedidoEvento(actor: AuthUser, alcance: AlcanceAcceso, dto: CrearPedidoEventoDto) {
    alcance = this.alcanceEscrituraEvento(actor, alcance, 'No tienes permisos para registrar ventas en este alcance');

    if (alcance.tipo === 'PROPIO') {
      if (dto.vendedorUsuarioId && dto.vendedorUsuarioId !== actor.sub) {
        throw new ForbiddenException('Solo puedes cargar pedidos a tu propio nombre');
      }
      if (dto.cuentaId !== undefined && dto.cuentaId !== null) {
        throw new ForbiddenException('No tienes permisos para imputar cobros a cuentas financieras');
      }
      dto.vendedorUsuarioId = actor.sub;
      dto.cuentaId = undefined;
    }

    const evento = await this.prisma.evento.findUnique({
      where: { id: dto.eventoId },
      include: { items: true },
    });
    if (!evento) throw new NotFoundException('Evento no encontrado');
    if (evento.estado !== EstadoEvento.PUBLICADO) {
      throw new BadRequestException('El evento no está habilitado para recibir nuevos pedidos');
    }

    const esGestorEvento = this.esGestorDeEvento(alcance, evento);
    if (alcance.tipo === 'UNIDAD' && !esGestorEvento) {
      if (dto.cuentaId !== undefined && dto.cuentaId !== null) {
        throw new ForbiddenException('Solo un usuario con alcance global puede imputar cobros a cuentas financieras');
      }
      if (!dto.vendedorUsuarioId) {
        throw new ForbiddenException('Solo un usuario con alcance global puede registrar pedidos de Venta General');
      }
      const vendedor = await this.prisma.usuario.findFirst({
        where: { AND: [{ id: dto.vendedorUsuarioId }, filtroUsuariosPorAlcance(alcance)] },
      });
      if (!vendedor) {
        throw new ForbiddenException('El vendedor asignado no pertenece a su unidad');
      }
      dto.cuentaId = undefined;
    }

    const itemsMap = new Map(evento.items.map((i) => [i.id, i]));
    const { itemsCalculados, totalVentaCts, totalGananciaCts } = this.calcularItemsPedido(
      dto.items,
      itemsMap,
    );

    return this.prisma.$transaction(async (tx) => {
      if (dto.cuentaId && tx.cuentaFinanciera?.findUnique) {
        const cuentaCobro = await tx.cuentaFinanciera.findUnique({ where: { id: dto.cuentaId } });
        if (!cuentaCobro) throw new NotFoundException('La cuenta financiera seleccionada no existe');
        if ('activa' in cuentaCobro && !cuentaCobro.activa) throw new BadRequestException('La cuenta financiera seleccionada se encuentra inactiva');
        this.assertCuentaEventoEnAlcance(alcance, cuentaCobro);
        if (dto.metodoPago === MetodoPago.EFECTIVO && cuentaCobro.tipo !== TipoCuenta.CAJA_EFECTIVO) {
          throw new BadRequestException('Los cobros en efectivo deben imputarse a una cuenta de Caja en efectivo');
        }
        if (dto.metodoPago === MetodoPago.TRANSFERENCIA && cuentaCobro.tipo !== TipoCuenta.BANCO) {
          throw new BadRequestException('Las transferencias deben imputarse a una cuenta bancaria');
        }
      }

      // 1. Crear Pedido
      const pedido = await tx.pedidoEvento.create({
        data: {
          eventoId: evento.id,
          compradorNombre: dto.compradorNombre,
          compradorContacto: dto.compradorContacto,
          vendedorUsuarioId: dto.vendedorUsuarioId ?? null,
          total: centavosADecimal(totalVentaCts),
          totalGanancia: centavosADecimal(totalGananciaCts),
          estado: dto.cuentaId ? EstadoPedidoEvento.PAGADO : EstadoPedidoEvento.PENDIENTE,
          metodoPago: (dto.metodoPago as MetodoPago) ?? null,
          cuentaId: dto.cuentaId ?? null,
          registradoPorUsuarioId: actor.sub,
          observaciones: dto.observaciones,
          detalles: {
            create: itemsCalculados.map((it) => ({
              itemId: it.item.id,
              cantidad: it.cantidad,
              precioUnitario: it.precioUnitario,
              subtotal: it.subtotal,
              gananciaUnitaria: it.gananciaUnitaria,
              subtotalGanancia: it.subtotalGanancia,
            })),
          },
        },
      });

      // 2. Generar Tickets QR (un único QR compartido por toda la compra) y descontar stock de forma atómica
      const tokenQr = generateTokenQR({ eventoId: evento.id, pedidoId: pedido.id });
      for (const it of itemsCalculados) {
        await tx.ticketEvento.create({
          data: {
            pedidoId: pedido.id,
            itemId: it.item.id,
            tokenQr,
            cantidad: it.cantidad,
            estado: EstadoTicketEvento.ACTIVO,
          },
        });

        // Actualizar stock atómicamente si correspondiese
        if (it.item.stockDisponible !== null) {
          if (tx.itemEvento?.updateMany) {
            const resStock = await tx.itemEvento.updateMany({
              where: {
                id: it.item.id,
                stockDisponible: { gte: it.cantidad },
              },
              data: {
                stockDisponible: { decrement: it.cantidad },
              },
            });
            if (resStock.count === 0) {
              throw new BadRequestException(
                `Stock insuficiente para "${it.item.nombre}". No hay suficiente disponibilidad para completar el pedido.`,
              );
            }
          } else if (tx.itemEvento?.update) {
            await tx.itemEvento.update({
              where: { id: it.item.id },
              data: { stockDisponible: { decrement: it.cantidad } },
            });
          }
        }
      }

      // 3. Si se cobra en el acto en Caja o Banco, asentar en libro diario
      if (dto.cuentaId && totalVentaCts > 0) {
        await tx.movimientoFinanciero.create({
          data: {
            cuentaId: dto.cuentaId,
            fecha: new Date(),
            tipo: TipoMovimientoFinanciero.INGRESO_COBRANZA,
            montoIngreso: centavosADecimal(totalVentaCts),
            montoEgreso: 0,
            conceptoTexto: truncarConceptoTexto(`Cobro Pedido #${pedido.id} (${evento.titulo}) - ${dto.compradorNombre}`),
            pedidoEventoId: pedido.id,
            rubroId: evento.rubroId ?? null,
            creadoPorUsuarioId: actor.sub,
          },
        });
      }

      const completo = await tx.pedidoEvento.findUnique({
        where: { id: pedido.id },
        include: {
          detalles: { include: { item: true } },
          tickets: { include: { item: true } },
          vendedorUsuario: { select: { id: true, nombre: true, apellido: true } },
        },
      });
      return sinCostosInternos(completo);
    });
  }

  async actualizarPedidoEvento(
    actor: AuthUser,
    alcance: AlcanceAcceso,
    id: number,
    dto: ActualizarPedidoEventoDto,
  ) {
    alcance = this.alcanceEscrituraEvento(actor, alcance, 'No tienes permisos para modificar pedidos en este alcance');
    return runInTransaction(this.prisma, async (tx) => {
      await lockFilasPorIds(tx, 'pedidos_evento', [id]);

      const findPedido = tx.pedidoEvento?.findUnique
        ? tx.pedidoEvento.findUnique.bind(tx.pedidoEvento)
        : this.prisma.pedidoEvento.findUnique.bind(this.prisma.pedidoEvento);

      const pedido = await findPedido({
        where: { id },
        include: {
          evento: { include: { items: true } },
          detalles: true,
          tickets: true,
        },
      });
      if (!pedido) throw new NotFoundException('Pedido no encontrado');
      if (pedido.estado === EstadoPedidoEvento.CANCELADO) {
        throw new BadRequestException('No se puede modificar un pedido cancelado');
      }
      if (pedido.evento.estado === EstadoEvento.CANCELADO) {
        throw new BadRequestException('No se pueden modificar pedidos de un evento cancelado');
      }
      const esGestorEvento = this.esGestorDeEvento(alcance, pedido.evento);
      if (pedido.evento.estado === EstadoEvento.FINALIZADO) {
        const tieneItemsDistintos = (() => {
          if (!dto.items || dto.items.length === 0) return false;
          const detallesMap = new Map(pedido.detalles.map((d: any) => [d.itemId, d.cantidad]));
          return (
            dto.items.length !== pedido.detalles.length ||
            dto.items.some((it) => detallesMap.get(it.itemId) !== it.cantidad)
          );
        })();
        const cambiaDatosCompra =
          tieneItemsDistintos ||
          (dto.compradorNombre !== undefined && dto.compradorNombre !== pedido.compradorNombre) ||
          (dto.compradorContacto !== undefined && dto.compradorContacto !== pedido.compradorContacto) ||
          (dto.vendedorUsuarioId !== undefined && dto.vendedorUsuarioId !== pedido.vendedorUsuarioId);
        const esCobroPendiente =
          esGestorEvento &&
          pedido.estado === EstadoPedidoEvento.PENDIENTE &&
          dto.cuentaId !== undefined &&
          dto.cuentaId !== null &&
          !cambiaDatosCompra;
        if (!esCobroPendiente) {
          throw new BadRequestException(
            'En un evento finalizado solo quien administra el evento puede cobrar saldos pendientes',
          );
        }
      }

      if (alcance.tipo === 'PROPIO') {
        if (pedido.vendedorUsuarioId !== actor.sub) {
          throw new ForbiddenException('No tienes permisos para modificar este pedido');
        }
        if (pedido.estado === EstadoPedidoEvento.PAGADO) {
          throw new ForbiddenException('No tienes permisos para modificar un pedido ya cobrado');
        }
        if (dto.vendedorUsuarioId !== undefined && dto.vendedorUsuarioId !== actor.sub) {
          throw new ForbiddenException('Solo puedes asignar pedidos a tu propio usuario');
        }
        if (dto.cuentaId !== undefined && dto.cuentaId !== null) {
          throw new ForbiddenException('No tienes permisos para imputar cobros a cuentas financieras');
        }
        dto.cuentaId = undefined;
      } else if (alcance.tipo === 'UNIDAD' && !esGestorEvento) {
        if (pedido.estado === EstadoPedidoEvento.PAGADO) {
          throw new ForbiddenException('Solo un usuario con alcance global puede modificar un pedido ya cobrado');
        }
        if (dto.cuentaId !== undefined && dto.cuentaId !== null) {
          throw new ForbiddenException('Solo un usuario con alcance global puede imputar cobros a cuentas financieras');
        }
        if (!pedido.vendedorUsuarioId) {
          throw new ForbiddenException('Solo un usuario con alcance global puede modificar pedidos de Venta General');
        }
        const findUsuario = tx.usuario?.findFirst
          ? tx.usuario.findFirst.bind(tx.usuario)
          : this.prisma.usuario.findFirst.bind(this.prisma.usuario);
        const vendedorActual = await findUsuario({
          where: { AND: [{ id: pedido.vendedorUsuarioId }, filtroUsuariosPorAlcance(alcance)] },
        });
        if (!vendedorActual) {
          throw new ForbiddenException('El pedido pertenece a un miembro fuera de su unidad');
        }
        if (dto.vendedorUsuarioId === null) {
          throw new ForbiddenException('Solo un usuario con alcance global puede convertir un pedido a Venta General');
        }
        if (dto.vendedorUsuarioId) {
          const nuevoVendedor = await findUsuario({
            where: { AND: [{ id: dto.vendedorUsuarioId }, filtroUsuariosPorAlcance(alcance)] },
          });
          if (!nuevoVendedor) {
            throw new ForbiddenException('El vendedor asignado no pertenece a su unidad');
          }
        }
        dto.cuentaId = undefined;
      }

      if (dto.cuentaId && tx.cuentaFinanciera?.findUnique) {
        const cuentaCheck = await tx.cuentaFinanciera.findUnique({ where: { id: dto.cuentaId } });
        if (cuentaCheck) this.assertCuentaEventoEnAlcance(alcance, cuentaCheck);
      }

      const tieneTicketUtilizado = pedido.tickets.some(tieneRetiro);
      if (dto.items && dto.items.length > 0) {
        const detallesMap = new Map(pedido.detalles.map((d: any) => [d.itemId, d.cantidad]));
        const cambiaronItems =
          dto.items.length !== pedido.detalles.length ||
          dto.items.some((it) => detallesMap.get(it.itemId) !== it.cantidad);

        if (tieneTicketUtilizado && cambiaronItems) {
          throw new BadRequestException('No se pueden modificar los productos ni cantidades de un pedido cuyos vales QR ya fueron retirados');
        }

        if (!cambiaronItems) {
          dto.items = undefined;
        }
      }

      if (pedido.gananciaAcreditada) {
        throw new BadRequestException('No se puede modificar un pedido cuyas ganancias ya fueron acreditadas');
      }

      let totalVentaCts = aCentavos(pedido.total);
      let totalGananciaCts = aCentavos(pedido.totalGanancia);

      if (dto.items && dto.items.length > 0) {
        // 1. Restaurar stock anterior si correspondía
        for (const det of pedido.detalles) {
          const itDb = pedido.evento.items.find((i: any) => i.id === det.itemId);
          if (itDb && itDb.stockTotal !== null) {
            await tx.itemEvento.update({
              where: { id: det.itemId },
              data: { stockDisponible: { increment: det.cantidad } },
            });
          }
        }

        // 2. Eliminar tickets y detalles existentes
        await tx.ticketEvento.deleteMany({ where: { pedidoId: pedido.id } });
        await tx.detallePedidoEvento.deleteMany({ where: { pedidoId: pedido.id } });

        // 3. Obtener items actualizados con su stock actual en DB
        const itemsDb = await tx.itemEvento.findMany({
          where: { eventoId: pedido.eventoId },
        });
        const itemsMap = new Map<number, any>(itemsDb.map((i: any) => [i.id, i]));

        const calc = this.calcularItemsPedido(dto.items, itemsMap);
        totalVentaCts = calc.totalVentaCts;
        totalGananciaCts = calc.totalGananciaCts;

        // 4. Crear nuevos detalles y tickets (un único QR compartido por toda la compra)
        const tokenQr = generateTokenQR({ eventoId: pedido.eventoId, pedidoId: pedido.id });
        for (const it of calc.itemsCalculados) {
          await tx.detallePedidoEvento.create({
            data: {
              pedidoId: pedido.id,
              itemId: it.item.id,
              cantidad: it.cantidad,
              precioUnitario: it.precioUnitario,
              subtotal: it.subtotal,
              gananciaUnitaria: it.gananciaUnitaria,
              subtotalGanancia: it.subtotalGanancia,
            },
          });

          await tx.ticketEvento.create({
            data: {
              pedidoId: pedido.id,
              itemId: it.item.id,
              tokenQr,
              cantidad: it.cantidad,
              estado: EstadoTicketEvento.ACTIVO,
            },
          });

          if (it.item.stockDisponible !== null) {
            if (tx.itemEvento?.updateMany) {
              const resStock = await tx.itemEvento.updateMany({
                where: {
                  id: it.item.id,
                  stockDisponible: { gte: it.cantidad },
                },
                data: {
                  stockDisponible: { decrement: it.cantidad },
                },
              });
              if (resStock.count === 0) {
                throw new BadRequestException(
                  `Stock insuficiente para "${it.item.nombre}". No hay suficiente disponibilidad para completar el pedido.`,
                );
              }
            } else if (tx.itemEvento?.update) {
              await tx.itemEvento.update({
                where: { id: it.item.id },
                data: { stockDisponible: { decrement: it.cantidad } },
              });
            }
          }
        }
      }

      const nuevaCuentaId = dto.cuentaId !== undefined ? dto.cuentaId : pedido.cuentaId;
      if (!nuevaCuentaId && pedido.estado === EstadoPedidoEvento.PAGADO && pedido.gananciaAcreditada) {
        // Revertir el cobro dejaría acreditada en saldo a favor una ganancia de un pedido no pagado.
        throw new BadRequestException(
          'La ganancia de este pedido ya fue acreditada al vendedor: no se puede revertir el cobro.',
        );
      }
      const nuevoTotal = dto.items ? centavosADecimal(totalVentaCts) : centavosADecimal(aCentavos(pedido.total));
      const nuevoEstado = nuevaCuentaId ? EstadoPedidoEvento.PAGADO : EstadoPedidoEvento.PENDIENTE;

      // Sincronizar MovimientoFinanciero si el pedido fue cobrado o se le quitó la cuenta
      const movExistente = await tx.movimientoFinanciero.findFirst({
        where: { pedidoEventoId: pedido.id },
        include: { cuenta: true },
      });
      if (movExistente?.cuenta) {
        this.assertCuentaEventoEnAlcance(alcance, movExistente.cuenta);
      }

      if (nuevaCuentaId) {
        if (tx.cuentaFinanciera?.findUnique) {
          const cuentaDestino = await tx.cuentaFinanciera.findUnique({ where: { id: nuevaCuentaId } });
          if (!cuentaDestino) throw new NotFoundException('Cuenta seleccionada no encontrada');
          if ('activa' in cuentaDestino && !cuentaDestino.activa) throw new BadRequestException('La cuenta seleccionada está inactiva');
          const metodoPagoFinal = (dto.metodoPago ?? pedido.metodoPago) as MetodoPago | null;
          if (metodoPagoFinal === MetodoPago.EFECTIVO && cuentaDestino.tipo !== TipoCuenta.CAJA_EFECTIVO) {
            throw new BadRequestException('Los cobros en efectivo deben imputarse a una cuenta de Caja en efectivo');
          }
          if (metodoPagoFinal === MetodoPago.TRANSFERENCIA && cuentaDestino.tipo !== TipoCuenta.BANCO) {
            throw new BadRequestException('Las transferencias deben imputarse a una cuenta bancaria');
          }
        }

        if (movExistente) {
          await lockFilasPorIds(tx, 'cuentas_financieras', [movExistente.cuentaId, nuevaCuentaId]);
          if (movExistente.cuentaId !== nuevaCuentaId) {
            const impOld = deCentavos(aCentavos(movExistente.montoIngreso));
            await assertSaldoCuentaDisponibleEnTx(
              tx,
              movExistente.cuentaId,
              impOld,
              (saldoOld) =>
                `Saldo insuficiente en la cuenta para transferir el cobro del pedido ($${saldoOld} disponibles vs $${impOld} requeridos).`,
            );
          } else {
            const deltaReduccionCts = aCentavos(movExistente.montoIngreso) - aCentavos(nuevoTotal);
            if (deltaReduccionCts > 0) {
              const deltaReduccion = deCentavos(deltaReduccionCts);
              await assertSaldoCuentaDisponibleEnTx(
                tx,
                movExistente.cuentaId,
                deltaReduccion,
                (saldoDisp) =>
                  `Saldo insuficiente en la cuenta para reducir el cobro del pedido ($${saldoDisp} disponibles vs $${deltaReduccion} de reducción).`,
              );
            }
          }

          await tx.movimientoFinanciero.update({
            where: { id: movExistente.id },
            data: {
              cuentaId: nuevaCuentaId,
              montoIngreso: nuevoTotal,
              conceptoTexto: truncarConceptoTexto(`Cobro Venta Evento: ${pedido.evento.titulo} (Pedido #${pedido.id})`),
              rubroId: pedido.evento.rubroId || undefined,
            },
          });
        } else {
          await tx.movimientoFinanciero.create({
            data: {
              cuentaId: nuevaCuentaId,
              tipo: TipoMovimientoFinanciero.INGRESO_COBRANZA,
              montoIngreso: nuevoTotal,
              montoEgreso: 0,
              conceptoTexto: truncarConceptoTexto(`Cobro Venta Evento: ${pedido.evento.titulo} (Pedido #${pedido.id})`),
              rubroId: pedido.evento.rubroId || undefined,
              pedidoEventoId: pedido.id,
              creadoPorUsuarioId: actor.sub,
            },
          });
        }
      } else if (movExistente) {
        if (movExistente.cuenta && 'activa' in movExistente.cuenta && !movExistente.cuenta.activa) {
          throw new BadRequestException(
            `La cuenta financiera ${movExistente.cuenta.nombre} se encuentra inactiva.`,
          );
        }
        const impOld = Number(movExistente.montoIngreso);
        await assertSaldoCuentaDisponibleEnTx(
          tx,
          movExistente.cuentaId,
          impOld,
          (saldoOld) =>
            `Saldo insuficiente en la cuenta para desasociar el pago del pedido ($${saldoOld} disponibles vs $${impOld} a revertir).`,
        );

        if (tx.movimientoFinanciero.delete) {
          await tx.movimientoFinanciero.delete({
            where: { id: movExistente.id },
          });
        }
        if (tx.comprobanteTransferencia?.updateMany) {
          await tx.comprobanteTransferencia.updateMany({
            where: { pedidoEventoId: pedido.id, estado: 'APROBADO' },
            data: {
              estado: 'PENDIENTE',
              revisadoPorId: null,
              revisadoAt: null,
            },
          });
        }
      }

      // 5. Actualizar cabecera del pedido
      const actualizado = await tx.pedidoEvento.update({
        where: { id: pedido.id },
        data: {
          estado: nuevoEstado,
          ...(dto.compradorNombre ? { compradorNombre: dto.compradorNombre } : {}),
          ...(dto.compradorContacto !== undefined ? { compradorContacto: dto.compradorContacto } : {}),
          ...(dto.vendedorUsuarioId !== undefined ? { vendedorUsuarioId: dto.vendedorUsuarioId } : {}),
          ...(dto.observaciones !== undefined ? { observaciones: dto.observaciones } : {}),
          ...(dto.metodoPago !== undefined ? { metodoPago: dto.metodoPago as MetodoPago } : {}),
          ...(dto.cuentaId !== undefined ? { cuentaId: dto.cuentaId } : {}),
          ...(dto.items ? {
            total: nuevoTotal,
            totalGanancia: centavosADecimal(totalGananciaCts),
          } : {}),
        },
        include: {
          detalles: { include: { item: true } },
          tickets: { include: { item: true } },
          vendedorUsuario: { select: { id: true, nombre: true, apellido: true } },
        },
      });
      return sinCostosInternos(actualizado);
    });
  }

  async eliminarPedidoEvento(actor: AuthUser, alcance: AlcanceAcceso, id: number) {
    alcance = this.alcanceEscrituraEvento(actor, alcance, 'No tienes permisos para eliminar pedidos en este alcance');
    return runInTransaction(this.prisma, async (tx) => {
      await lockFilasPorIds(tx, 'pedidos_evento', [id]);

      const findPedido = tx.pedidoEvento?.findUnique
        ? tx.pedidoEvento.findUnique.bind(tx.pedidoEvento)
        : this.prisma.pedidoEvento.findUnique.bind(this.prisma.pedidoEvento);

      const pedido = await findPedido({
        where: { id },
        include: {
          evento: { include: { items: true } },
          detalles: true,
          tickets: true,
        },
      });
      if (!pedido) throw new NotFoundException('Pedido no encontrado');
      const esGestorEvento = this.esGestorDeEvento(alcance, pedido.evento);
      // Un evento finalizado ya rindió cuentas: borrar sus pedidos cambia el balance cerrado.
      if (pedido.evento.estado === EstadoEvento.FINALIZADO && !esGestorEvento) {
        throw new ForbiddenException('Solo quien administra el evento puede eliminar pedidos de un evento finalizado');
      }

      if (alcance.tipo === 'PROPIO') {
        if (pedido.vendedorUsuarioId !== actor.sub) {
          throw new ForbiddenException('No tienes permisos para eliminar este pedido');
        }
        if (pedido.estado === EstadoPedidoEvento.PAGADO) {
          throw new ForbiddenException('No tienes permisos para eliminar un pedido ya cobrado');
        }
      } else if (alcance.tipo === 'UNIDAD' && !esGestorEvento) {
        if (pedido.estado === EstadoPedidoEvento.PAGADO) {
          throw new ForbiddenException('Solo un usuario con alcance global puede eliminar un pedido ya cobrado');
        }
        if (!pedido.vendedorUsuarioId) {
          throw new ForbiddenException('Solo un usuario con alcance global puede eliminar pedidos de Venta General');
        }
        const findUsuario = tx.usuario?.findFirst
          ? tx.usuario.findFirst.bind(tx.usuario)
          : this.prisma.usuario.findFirst.bind(this.prisma.usuario);
        const vendedorActual = await findUsuario({
          where: { AND: [{ id: pedido.vendedorUsuarioId }, filtroUsuariosPorAlcance(alcance)] },
        });
        if (!vendedorActual) {
          throw new ForbiddenException('El pedido pertenece a un miembro fuera de su unidad');
        }
      }

      const tieneTicketUtilizado = pedido.tickets.some(tieneRetiro);
      if (tieneTicketUtilizado) {
        throw new BadRequestException('No se puede eliminar un pedido cuyos vales QR ya fueron utilizados');
      }

      if (pedido.gananciaAcreditada) {
        throw new BadRequestException('No se puede eliminar un pedido cuyas ganancias ya fueron acreditadas');
      }

      // 1. Restaurar stock si correspondía (un pedido cancelado ya no lo tenía reservado)
      for (const det of pedido.estado === EstadoPedidoEvento.CANCELADO ? [] : pedido.detalles) {
        const itDb = pedido.evento.items.find((i: any) => i.id === det.itemId);
        if (itDb && itDb.stockTotal !== null) {
          await tx.itemEvento.update({
            where: { id: det.itemId },
            data: { stockDisponible: { increment: det.cantidad } },
          });
        }
      }

      // 2. Validar saldo disponible y cuenta activa antes de eliminar movimientos financieros asociados
      if (tx.movimientoFinanciero?.findMany) {
        const movsFinancieros = await tx.movimientoFinanciero.findMany({
          where: { pedidoEventoId: pedido.id },
          include: { cuenta: true },
        });
        await lockFilasPorIds(
          tx,
          'cuentas_financieras',
          movsFinancieros.map((m: any) => m.cuentaId),
        );
        for (const mov of movsFinancieros) {
          if (mov.cuenta) {
            this.assertCuentaEventoEnAlcance(alcance, mov.cuenta);
          }
          if (mov.cuenta && 'activa' in mov.cuenta && !mov.cuenta.activa) {
            throw new BadRequestException(`La cuenta financiera ${mov.cuenta.nombre} se encuentra inactiva.`);
          }
          const impacto = Number(mov.montoIngreso);
          await assertSaldoCuentaDisponibleEnTx(
            tx,
            mov.cuentaId,
            impacto,
            (saldoDisponible) =>
              `Saldo insuficiente en ${mov.cuenta?.nombre ?? mov.cuentaId} para revertir el cobro del pedido ($${saldoDisponible} disponibles vs $${impacto} a revertir).`,
          );
        }
      }

      if (tx.comprobanteTransferencia?.updateMany) {
        await tx.comprobanteTransferencia.updateMany({
          where: { pedidoEventoId: pedido.id, estado: 'PENDIENTE' },
          data: {
            estado: 'RECHAZADO',
            motivoRechazo: 'El pedido fue eliminado',
            revisadoPorId: actor.sub,
            revisadoAt: new Date(),
          },
        });
      }

      if (tx.movimientoFinanciero?.deleteMany) {
        await tx.movimientoFinanciero.deleteMany({
          where: { pedidoEventoId: pedido.id },
        });
      }

      // 3. Eliminar tickets y detalles
      await tx.ticketEvento.deleteMany({
        where: { pedidoId: pedido.id },
      });

      await tx.detallePedidoEvento.deleteMany({
        where: { pedidoId: pedido.id },
      });

      return tx.pedidoEvento.delete({
        where: { id: pedido.id },
      });
    });
  }

  async validarTicketQr(actor: AuthUser, alcance: AlcanceAcceso, dto: ValidarTicketQrDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para validar entradas QR');
    }
    alcance = this.alcanceEscrituraEvento(actor, alcance, 'No tienes permisos para validar entradas QR en este alcance');
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para validar entradas QR');
    }

    const verification = verifyTokenQR(dto.tokenQr);
    if (!verification.valid) {
      throw new BadRequestException('El código QR es inválido o no corresponde a una auténtica');
    }

    return this.prisma.$transaction(async (tx): Promise<ResultadoValidacionQr> => {
      // Bloquear el pedido antes de leer los vales: leídos antes del lock, dos escaneos simultáneos
      // veían la misma cantidad pendiente y entregaban dos veces.
      const ref = await tx.ticketEvento.findFirst({
        where: { tokenQr: dto.tokenQr },
        orderBy: { id: 'asc' },
        select: { pedidoId: true },
      });
      if (ref?.pedidoId) await lockFilasPorIds(tx, 'pedidos_evento', [ref.pedidoId]);

      const ticket = await tx.ticketEvento.findFirst({
        where: { tokenQr: dto.tokenQr },
        orderBy: { id: 'asc' },
        include: {
          item: true,
          pedido: {
            include: {
              evento: true,
              // Todos los vales de la compra que comparten este QR
              tickets: { where: { tokenQr: dto.tokenQr }, include: { item: true }, orderBy: { id: 'asc' } },
              vendedorUsuario: {
                select: {
                  id: true,
                  nombre: true,
                  apellido: true,
                  asignaciones: { where: { activo: true }, select: { unidadId: true } },
                },
              },
            },
          },
        },
      });

      if (!ticket) {
        throw new NotFoundException('Vale o entrada no encontrada en el sistema');
      }

      const pedidoIdReal = ticket.pedidoId ?? ticket.pedido?.id;
      const eventoIdReal = ticket.pedido?.eventoId ?? ticket.pedido?.evento?.id;
      if (
        (verification.eventoId !== undefined &&
          eventoIdReal !== undefined &&
          verification.eventoId !== eventoIdReal) ||
        (verification.pedidoId !== undefined &&
          pedidoIdReal !== undefined &&
          verification.pedidoId !== pedidoIdReal)
      ) {
        throw new BadRequestException('El código QR no coincide con el evento o pedido asociado');
      }

      if (pedidoIdReal !== ref?.pedidoId) await lockFilasPorIds(tx, 'pedidos_evento', [pedidoIdReal]);

      if (alcance.tipo === 'UNIDAD' && !this.esGestorDeEvento(alcance, ticket.pedido.evento)) {
        if (!ticket.pedido.vendedorUsuarioId) {
          throw new ForbiddenException('Solo un usuario con alcance global puede validar vales de Venta General');
        }
        const uIds = ticket.pedido.vendedorUsuario?.asignaciones?.map((a: any) => a.unidadId) ?? [];
        const perteneceUnidad =
          ticket.pedido.vendedorUsuarioId === actor.sub ||
          uIds.some((uid: number) => alcance.unidadIds.includes(uid));
        if (!perteneceUnidad) {
          throw new ForbiddenException('El vale pertenece a un pedido fuera de su unidad');
        }
      }

      if (ticket.pedido.estado === EstadoPedidoEvento.CANCELADO || ticket.pedido.evento.estado === EstadoEvento.CANCELADO) {
        return {
          ok: false,
          estado: 'CANCELADO',
          mensaje: 'El pedido o el evento asociado se encuentra cancelado.',
        };
      }

      if (
        ticket.pedido.evento?.estado &&
        ticket.pedido.evento.estado !== EstadoEvento.PUBLICADO &&
        ticket.pedido.evento.estado !== EstadoEvento.FINALIZADO
      ) {
        return {
          ok: false,
          estado: ticket.pedido.evento.estado,
          mensaje: `El evento no se encuentra abierto para entregas (Estado: ${ticket.pedido.evento.estado}).`,
        };
      }

      const valesDelQr = ticket.pedido.tickets?.length ? ticket.pedido.tickets : [ticket];
      const retiradaDe = (t: (typeof valesDelQr)[number]) => t.cantidadRetirada ?? 0;
      const pendienteDe = (t: (typeof valesDelQr)[number]) =>
        t.estado === EstadoTicketEvento.ACTIVO ? Math.max(0, t.cantidad - retiradaDe(t)) : 0;
      const detalleDe = (lineas: Array<{ cantidad: number; nombre: string }>) =>
        lineas
          .filter((l) => l.cantidad > 0)
          .map((l) => `${l.cantidad}x ${l.nombre}`)
          .join(' + ');
      const detallePendiente = () =>
        detalleDe(valesDelQr.map((t) => ({ cantidad: pendienteDe(t), nombre: t.item.nombre })));

      const esPagoPendiente = ticket.pedido.estado === EstadoPedidoEvento.PENDIENTE;
      const montoTotalPedido = Number(ticket.pedido.total);
      const resolvedPedidoId = ticket.pedido?.id ?? ticket.pedidoId;
      const datosPedido = (detalle: string, fechaUso: Date | null) => ({
        id: ticket.id,
        pedidoId: resolvedPedidoId,
        producto: ticket.item.nombre,
        cantidad: ticket.cantidad,
        detalle,
        comprador: ticket.pedido.compradorNombre,
        vendedor: ticket.pedido.vendedorUsuario
          ? `${ticket.pedido.vendedorUsuario.nombre} ${ticket.pedido.vendedorUsuario.apellido}`
          : null,
        evento: ticket.pedido.evento.titulo,
        pedidoEstado: ticket.pedido.estado,
        pedidoTotal: montoTotalPedido,
        pedidoMetodoPago: ticket.pedido.metodoPago,
        fechaUso,
      });
      const alertaPago = {
        alertaPagoPendiente: esPagoPendiente,
        montoPendiente: esPagoPendiente ? montoTotalPedido : 0,
        pedidoId: resolvedPedidoId,
      };

      const valesPendientes = valesDelQr.filter((t) => pendienteDe(t) > 0);

      if (valesPendientes.length === 0 && valesDelQr.some(tieneRetiro)) {
        const detalleTotal = detalleDe(valesDelQr.map((t) => ({ cantidad: t.cantidad, nombre: t.item.nombre })));
        return {
          ok: false,
          estado: 'YA_UTILIZADO',
          ...alertaPago,
          mensaje: `Este vale ya fue retirado/utilizado el ${ticket.fechaUso ? describirFechaArgentina(ticket.fechaUso, true) : 'previamente'}. (${detalleTotal})`,
          ticket: datosPedido(detalleTotal, ticket.fechaUso),
        };
      }

      if (valesPendientes.length === 0) {
        return {
          ok: false,
          estado: ticket.estado,
          mensaje: `El vale no se encuentra activo (Estado actual: ${ticket.estado}).`,
        };
      }

      // Cobrar ANTES de entregar: si el pedido está PENDIENTE de pago y no se confirmó entrega sin cobro,
      // frenar antes de mutar ningún vale.
      if (esPagoPendiente && !dto.confirmarEntregaSinPago) {
        return {
          ok: false,
          estado: 'PAGO_PENDIENTE',
          ...alertaPago,
          mensaje: 'Este pedido todavía está PENDIENTE de pago. Cobralo antes de entregar o confirmá la entrega sin cobro.',
          vales: valesDelQr.map((t) => ({
            ticketId: t.id,
            producto: t.item.nombre,
            cantidad: t.cantidad,
            retirada: t.estado === EstadoTicketEvento.UTILIZADO ? t.cantidad : retiradaDe(t),
            pendiente: pendienteDe(t),
          })),
          ticket: datosPedido(detallePendiente(), null),
        };
      }

      // Sin elección explícita: con una sola unidad pendiente se entrega directo; si hay más,
      // se devuelve la lista para elegir qué productos y cuántas unidades se llevan.
      let entregas = dto.entregas;
      if (!entregas) {
        const unidadesPendientes = valesPendientes.reduce((acc, t) => acc + pendienteDe(t), 0);
        if (unidadesPendientes > 1) {
          return {
            ok: false,
            estado: 'SELECCION',
            ...alertaPago,
            mensaje: 'Elegí qué se entrega ahora',
            vales: valesDelQr.map((t) => ({
              ticketId: t.id,
              producto: t.item.nombre,
              cantidad: t.cantidad,
              retirada: t.estado === EstadoTicketEvento.UTILIZADO ? t.cantidad : retiradaDe(t),
              pendiente: pendienteDe(t),
            })),
            ticket: datosPedido(detallePendiente(), null),
          };
        }
        entregas = [{ ticketId: valesPendientes[0].id, cantidad: 1 }];
      }

      const valesPorId = new Map(valesDelQr.map((t) => [t.id, t]));
      const idsVistos = new Set<number>();
      for (const e of entregas) {
        const vale = valesPorId.get(e.ticketId);
        if (!vale || idsVistos.has(e.ticketId)) {
          throw new BadRequestException('La entrega incluye un producto que no corresponde a este vale');
        }
        idsVistos.add(e.ticketId);
        if (e.cantidad > pendienteDe(vale)) {
          throw new BadRequestException(
            `Solo quedan ${pendienteDe(vale)} unidad(es) pendientes de "${vale.item.nombre}"`,
          );
        }
      }

      // Actualización atómica con control de concurrencia: cada vale se actualiza solo si nadie
      // lo modificó desde la lectura; si alguno falla, se revierte toda la entrega.
      const fechaUso = new Date();
      for (const e of entregas) {
        const vale = valesPorId.get(e.ticketId)!;
        const nuevaRetirada = retiradaDe(vale) + e.cantidad;
        const updateRes = await tx.ticketEvento.updateMany({
          where: { id: vale.id, estado: EstadoTicketEvento.ACTIVO, cantidadRetirada: retiradaDe(vale) },
          data: {
            cantidadRetirada: nuevaRetirada,
            estado: nuevaRetirada >= vale.cantidad ? EstadoTicketEvento.UTILIZADO : EstadoTicketEvento.ACTIVO,
            fechaUso,
            validadorUsuarioId: actor.sub,
          },
        });
        if (updateRes.count !== 1) {
          throw new ConflictException('El vale acaba de ser escaneado y procesado por otro dispositivo.');
        }
        vale.cantidadRetirada = nuevaRetirada;
        if (nuevaRetirada >= vale.cantidad) vale.estado = EstadoTicketEvento.UTILIZADO;
      }

      const detalleEntrega = detalleDe(
        entregas.map((e) => ({ cantidad: e.cantidad, nombre: valesPorId.get(e.ticketId)!.item.nombre })),
      );
      const quedaPendiente = detallePendiente();
      const avisoPendiente = quedaPendiente ? ` Queda por retirar: ${quedaPendiente}.` : '';

      return {
        ok: true,
        estado: 'VALIDADO',
        ...alertaPago,
        pendiente: quedaPendiente || null,
        mensaje: esPagoPendiente
          ? `¡Entrega confirmada! (ATENCIÓN: Pago PENDIENTE de $${montoTotalPedido.toLocaleString('es-AR')} en puerta). Entregar: ${detalleEntrega}.${avisoPendiente}`
          : `¡Entrega confirmada! Entregar: ${detalleEntrega}.${avisoPendiente}`,
        ticket: datosPedido(detalleEntrega, fechaUso),
      };
    });
  }

  async acreditarGananciasEvento(actor: AuthUser, alcance: AlcanceAcceso, dto: AcreditarGananciasEventoDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tienes permisos para liquidar ganancias de eventos');
    }

    return this.prisma.$transaction(
      async (tx) => {
        await lockFilasPorIds(tx, 'eventos', [dto.eventoId]);
        const findEvento = (tx as any).evento?.findUnique
          ? (tx as any).evento.findUnique.bind((tx as any).evento)
          : this.prisma.evento.findUnique.bind(this.prisma.evento);

        const evento = await findEvento({
          where: { id: dto.eventoId },
          include: {
            pedidos: {
              where: {
                vendedorUsuarioId: { not: null },
                gananciaAcreditada: false,
                estado: EstadoPedidoEvento.PAGADO,
              },
              include: {
                tickets: true,
                vendedorUsuario: true,
              },
            },
          },
        });

        if (!evento) throw new NotFoundException('Evento no encontrado');
        if (!this.esGestorDeEvento(alcance, evento)) {
          throw new ForbiddenException('Solo podés liquidar ganancias de eventos propios de tu rama');
        }
        if (evento.estado === EstadoEvento.CANCELADO || evento.estado === EstadoEvento.BORRADOR) {
          throw new BadRequestException('No se pueden liquidar ganancias de un evento en borrador o cancelado');
        }

        const pedidosParaAcreditarInicial = evento.pedidos.filter((p: any) => {
          if (Number(p.totalGanancia) < 0) return false;
          if (!dto.soloRetirados) return true;
          // Validar que todos sus tickets estén en estado UTILIZADO
          return p.tickets.length > 0 && p.tickets.every((t: any) => t.estado === EstadoTicketEvento.UTILIZADO);
        });

        await lockFilasPorIds(
          tx,
          'pedidos_evento',
          pedidosParaAcreditarInicial.map((p: any) => p.id),
        );
        await lockFilasPorIds(
          tx,
          'usuarios',
          pedidosParaAcreditarInicial.map((p: any) => p.vendedorUsuarioId),
        );

        let pedidosParaAcreditar = pedidosParaAcreditarInicial;
        if (
          pedidosParaAcreditarInicial.length > 0 &&
          typeof (tx as any)?.$queryRaw === 'function' &&
          (tx as any).pedidoEvento?.findMany
        ) {
          const releidos = await (tx as any).pedidoEvento.findMany({
            where: {
              id: { in: pedidosParaAcreditarInicial.map((p: any) => p.id) },
              gananciaAcreditada: false,
              estado: EstadoPedidoEvento.PAGADO,
            },
            include: { tickets: true, vendedorUsuario: true },
          });
          pedidosParaAcreditar = (Array.isArray(releidos) ? releidos : []).filter((p: any) => {
            if (Number(p.totalGanancia) < 0) return false;
            if (!dto.soloRetirados) return true;
            return p.tickets.length > 0 && p.tickets.every((t: any) => t.estado === EstadoTicketEvento.UTILIZADO);
          });
        }

        let totalGananciaAcreditadaCts = 0;
        let pedidosAcreditadosCount = 0;

        for (const pedido of pedidosParaAcreditar) {
          const gananciaCts = aCentavos(pedido.totalGanancia);
          if (!pedido.vendedorUsuarioId) continue;

          if ((tx as any).pedidoEvento?.updateMany) {
            const claim = await (tx as any).pedidoEvento.updateMany({
              where: {
                id: pedido.id,
                gananciaAcreditada: false,
                estado: EstadoPedidoEvento.PAGADO,
              },
              data: {
                gananciaAcreditada: true,
                fechaAcreditacion: new Date(),
              },
            });
            if (claim.count !== 1) {
              continue;
            }
          } else {
            await tx.pedidoEvento.update({
              where: { id: pedido.id },
              data: {
                gananciaAcreditada: true,
                fechaAcreditacion: new Date(),
              },
            });
          }

          if (gananciaCts > 0) {
            await tx.usuario.update({
              where: { id: pedido.vendedorUsuarioId },
              data: {
                saldoAFavor: { increment: centavosADecimal(gananciaCts) },
              },
            });
          }

          totalGananciaAcreditadaCts += gananciaCts;
          pedidosAcreditadosCount++;
        }

        return {
          eventoId: evento.id,
          pedidosAcreditados: pedidosAcreditadosCount,
          totalGananciaAcreditada: deCentavos(totalGananciaAcreditadaCts),
        };
      },
      { timeout: 20000 },
    );
  }

  async obtenerMisTickets(actor: AuthUser) {
    const tickets = await this.prisma.ticketEvento.findMany({
      where: {
        pedido: {
          vendedorUsuarioId: actor.sub,
        },
      },
      include: {
        item: true,
        pedido: {
          include: {
            evento: true,
            vendedorUsuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return sinCostosInternos(tickets);
  }

  async obtenerMisPedidos(actor: AuthUser) {
    const pedidos = await this.prisma.pedidoEvento.findMany({
      where: {
        vendedorUsuarioId: actor.sub,
      },
      include: {
        evento: {
          select: {
            id: true,
            titulo: true,
            fechaEvento: true,
            lugarEntrega: true,
            estado: true,
            tipo: true,
            items: true,
          },
        },
        vendedorUsuario: { select: { id: true, nombre: true, apellido: true } },
        detalles: { include: { item: true } },
        tickets: {
          include: {
            item: true,
            validador: { select: { id: true, nombre: true, apellido: true } },
          },
          orderBy: { id: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return sinCostosInternos(pedidos);
  }
}

const CLAVES_COSTO_INTERNO = new Set(['costoUnitario', 'stockTotal']);

/**
 * Los pedidos y vales los ve cualquier vendedor: sin el costo de compra ni el stock del grupo, que
 * antes viajaban en los items. La ganancia sí queda: es lo que se acredita a la familia
 * y la app se la muestra. Solo recorre arrays y objetos planos (no Decimal/Date).
 */
function sinCostosInternos<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map((v) => sinCostosInternos(v)) as T;
  if (valor && typeof valor === 'object' && Object.getPrototypeOf(valor) === Object.prototype) {
    return Object.fromEntries(
      Object.entries(valor)
        .filter(([k]) => !CLAVES_COSTO_INTERNO.has(k))
        .map(([k, v]) => [k, sinCostosInternos(v)]),
    ) as T;
  }
  return valor;
}
