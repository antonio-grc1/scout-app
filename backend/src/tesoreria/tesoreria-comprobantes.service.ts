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
  MetodoPago,
  PrioridadAviso,
  TipoCuenta,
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
import { fechaIsoArgentinaHoy, validarFechaCalendarioIso } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AprobarComprobanteDto,
  InformarComprobanteDto,
  ListarComprobantesQueryDto,
  RechazarComprobanteDto,
} from './tesoreria-comprobantes.dto.js';
import { TesoreriaCuotasService } from './tesoreria-cuotas.service.js';
import { aCentavos, deCentavos, esCuotaVencida } from './tesoreria-shared.js';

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

    const targetUsuarioId = dto.usuarioId ?? actor.sub;
    let grupoFamiliarId = actorDb.grupoFamiliarId;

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

    const cargosIdsUnicos = [...new Set(dto.cargosIds ?? [])];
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
          montoInformado: dto.montoInformado,
          fechaTransferencia,
          referencia: dto.referencia?.trim() || null,
          observaciones: dto.observaciones?.trim() || null,
          cargosSugeridosJson: cargosIdsUnicos,
          archivoId: archivo.id,
          estado: EstadoComprobanteTransferencia.PENDIENTE,
        },
        include: {
          archivo: {
            select: { id: true, nombreOriginal: true, mimeType: true, tamanoBytes: true },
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
   * Cuentas con alias o CBU cargado (las del grupo y las de las secciones de la familia) y cuotas
   * impagas propias y de los hermanos activos, para informar una sola transferencia por todas.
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

    const [cuentas, cargos, enRevision] = await Promise.all([
      this.prisma.cuentaFinanciera.findMany({
        where: {
          activa: true,
          tipo: TipoCuenta.BANCO,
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
      },
    });
    return items.map((c) => ({
      ...c,
      montoInformado: Number(c.montoInformado),
      cargosSugeridosIds: normalizarCargosSugeridos(c.cargosSugeridosJson),
      pago: c.pago
        ? { ...c.pago, montoTotal: Number(c.pago.montoTotal) }
        : null,
    }));
  }

  async listarGestion(alcance: AlcanceAcceso, q: ListarComprobantesQueryDto) {
    if (alcance.tipo === 'PROPIO') {
      throw new ForbiddenException('No tiene permisos para revisar comprobantes');
    }
    if (q.unidadId !== undefined) {
      assertUnidadEnAlcance(alcance, q.unidadId);
    }

    const filtroUsuario: Prisma.UsuarioWhereInput = {
      AND: [
        filtroUsuariosPorAlcance(alcance),
        q.unidadId !== undefined
          ? { asignaciones: { some: { activo: true, unidadId: q.unidadId } } }
          : {},
      ],
    };

    const wherePendientes: Prisma.ComprobanteTransferenciaWhereInput = {
      estado: EstadoComprobanteTransferencia.PENDIENTE,
      usuario: filtroUsuario,
    };

    const whereLista: Prisma.ComprobanteTransferenciaWhereInput = {
      ...(q.estado !== 'TODOS' ? { estado: q.estado } : {}),
      usuario: filtroUsuario,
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
        },
      }),
    ]);

    // Para los pendientes, traemos los cargos pendientes del titular (y su familia) para que
    // Tesorería pueda verificar o ajustar imputaciones al instante sin un segundo viaje.
    const pendientes = registros.filter(
      (r) => r.estado === EstadoComprobanteTransferencia.PENDIENTE,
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
      const alcanceLectura =
        alcance.tipo === 'PROPIO'
          ? resolverAlcance(actor, ['cobranzas.ver', 'caja.ver'])
          : alcance;
      if (!alcanceLectura || alcanceLectura.tipo === 'PROPIO') {
        throw new ForbiddenException('No tiene permiso para ver este comprobante');
      }
      this.assertTitularEnAlcance(
        alcanceLectura,
        comp.usuario.asignaciones.map((a) => a.unidadId),
      );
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

    this.assertTitularEnAlcance(
      alcance,
      comp.usuario.asignaciones.map((a) => a.unidadId),
    );

    if (comp.estado !== EstadoComprobanteTransferencia.PENDIENTE) {
      throw new ConflictException('Este comprobante ya fue procesado anteriormente');
    }

    // Quien informó la transferencia (o es su titular) no puede acreditarla: la revisa otra persona.
    if (comp.enviadoPorUsuarioId === actor.sub || comp.usuarioId === actor.sub) {
      throw new ForbiddenException(
        'No podés aprobar un comprobante que enviaste vos o que es de tu cuenta: tiene que aprobarlo otra persona de tesorería.',
      );
    }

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
        alcance,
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

    this.assertTitularEnAlcance(
      alcance,
      comp.usuario.asignaciones.map((a) => a.unidadId),
    );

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
