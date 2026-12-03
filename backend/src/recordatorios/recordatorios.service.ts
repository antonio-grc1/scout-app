import { Injectable, Logger } from '@nestjs/common';
import {
  DestinatarioAvisoTipo,
  EstadoCampamento,
  EstadoCargo,
  EstadoComprobanteTransferencia,
  EstadoEntrega,
  EstadoInscripcionCampamento,
  Prisma,
} from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import { filtroUsuariosPorAlcance } from '../common/scope/alcance.util.js';
import { usuariosConPermiso } from '../common/scope/usuarios-con-permiso.js';
import {
  anioActual,
  calcularEdad,
  describirFechaArgentina,
  fechaIsoArgentinaHoy,
  finDelDiaArgentina,
} from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GuardarConfigRecordatoriosDto } from './recordatorios.dto.js';

const TIPO_CUOTA = 'CUOTA_POR_VENCER';
const TIPO_LEGAJO = 'LEGAJO_PENDIENTE';
const TIPO_CUOTA_VENCIDA = 'CUOTA_VENCIDA';
const TIPO_CAMPAMENTO = 'CAMPAMENTO_SIN_CONFIRMAR';
const TIPO_COMPROBANTES = 'COMPROBANTES_PENDIENTES';
const TIPO_ACTIVIDAD = 'ACTIVIDAD_PROXIMA';
const TIPO_RESUMEN_CUMPLEANOS = 'RESUMEN_CUMPLEANOS';
const TIPO_SALUDO_CUMPLEANOS = 'SALUDO_CUMPLEANOS';
/** Evita que dos ejecuciones (cron + botón, o reintentos) se pisen y manden avisos repetidos. */
const PAUSA_ENTRE_EJECUCIONES_MS = 5 * 60 * 1000;
const DIA_MS = 86_400_000;

const sumarDiasIso = (iso: string, dias: number) =>
  new Date(Date.parse(`${iso}T00:00:00.000Z`) + dias * DIA_MS).toISOString().slice(0, 10);
const fechaCorta = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');

export interface ResultadoRecordatorios {
  ejecutadoEn: string;
  omitido?: string;
  cuotas?: { avisos: number; destinatarios: number };
  cuotasVencidas?: { avisos: number; destinatarios: number };
  legajos?: { destinatarios: number };
  campamentos?: { avisos: number; destinatarios: number };
  comprobantes?: { destinatarios: number };
  actividades?: { avisos: number; destinatarios: number };
  cumpleanos?: { cumpleaneros: number; educadores: number };
  errores?: string[];
}

@Injectable()
export class RecordatoriosService {
  private readonly logger = new Logger(RecordatoriosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
  ) {}

  async obtenerConfig() {
    const config = await this.prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });
    return config;
  }

  async guardarConfig(dto: GuardarConfigRecordatoriosDto) {
    await this.prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1, ...dto },
      update: dto,
    });
    return this.obtenerConfig();
  }

  /** Ejecuta los recordatorios del día. Se llama una vez por día (cron) o a mano desde la app. */
  async ejecutar(): Promise<ResultadoRecordatorios> {
    const ahora = new Date();
    const resultado: ResultadoRecordatorios = { ejecutadoEn: ahora.toISOString() };

    const config = await this.obtenerConfig();
    if (
      !config.cuotasActivo &&
      !config.cuotasVencidasActivo &&
      !config.legajosActivo &&
      !config.campamentosActivo &&
      !config.comprobantesActivo &&
      !config.actividadesActivo &&
      !config.cumpleanosActivo
    ) {
      return { ...resultado, omitido: 'Los recordatorios están desactivados.' };
    }

    // Toma la ejecución solo si no hubo otra en los últimos minutos.
    const { count } = await this.prisma.configuracionRecordatorios.updateMany({
      where: {
        id: 1,
        OR: [{ ultimaEjecucion: null }, { ultimaEjecucion: { lt: new Date(ahora.getTime() - PAUSA_ENTRE_EJECUCIONES_MS) } }],
      },
      data: { ultimaEjecucion: ahora },
    });
    if (count === 0) {
      return { ...resultado, omitido: 'Ya se ejecutaron hace menos de 5 minutos.' };
    }

    const canales = { enviarPush: config.enviarPush, enviarEmail: config.enviarEmail };
    const errores: string[] = [];

    if (config.cuotasActivo) {
      try {
        resultado.cuotas = await this.recordarCuotasPorVencer(canales, config.cuotasDiasAntes);
      } catch (e) {
        errores.push(`Cuotas: ${(e as Error).message}`);
      }
    }
    if (config.cuotasVencidasActivo) {
      try {
        resultado.cuotasVencidas = await this.recordarCuotasVencidas(canales, config.cuotasVencidasDiasDespues);
      } catch (e) {
        errores.push(`Cuotas vencidas: ${(e as Error).message}`);
      }
    }
    if (config.legajosActivo) {
      try {
        resultado.legajos = await this.recordarLegajosPendientes(canales, config.legajosCadaDias);
      } catch (e) {
        errores.push(`Legajos: ${(e as Error).message}`);
      }
    }
    if (config.campamentosActivo) {
      try {
        resultado.campamentos = await this.recordarCampamentosSinConfirmar(canales, config.campamentosDiasAntes);
      } catch (e) {
        errores.push(`Campamentos: ${(e as Error).message}`);
      }
    }
    if (config.comprobantesActivo) {
      try {
        resultado.comprobantes = await this.resumirComprobantesPendientes(canales);
      } catch (e) {
        errores.push(`Comprobantes: ${(e as Error).message}`);
      }
    }
    if (config.actividadesActivo) {
      try {
        resultado.actividades = await this.recordarActividadesDeManiana(canales);
      } catch (e) {
        errores.push(`Actividades: ${(e as Error).message}`);
      }
    }
    if (config.cumpleanosActivo) {
      try {
        resultado.cumpleanos = await this.avisarCumpleanos(canales);
      } catch (e) {
        errores.push(`Cumpleaños: ${(e as Error).message}`);
      }
    }
    if (errores.length > 0) {
      resultado.errores = errores;
      this.logger.warn(`Recordatorios con errores: ${errores.join(' | ')}`);
    }

    await this.prisma.configuracionRecordatorios.update({
      where: { id: 1 },
      data: { ultimoResultadoJson: resultado as unknown as Prisma.InputJsonObject },
    });
    return resultado;
  }

  /** Un aviso por cuota que vence entre hoy y dentro de N días, a quienes todavía la deben (una sola vez). */
  private async recordarCuotasPorVencer(
    canales: { enviarPush: boolean; enviarEmail: boolean },
    diasAntes: number,
  ) {
    const hoy = fechaIsoArgentinaHoy();
    const cargos = await this.prisma.cargoMiembro.findMany({
      where: {
        estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
        usuario: { activo: true },
        concepto: {
          fechaVencimiento: {
            gte: new Date(`${hoy}T00:00:00.000Z`),
            lte: new Date(`${sumarDiasIso(hoy, diasAntes)}T00:00:00.000Z`),
          },
        },
      },
      select: {
        usuarioId: true,
        montoFinal: true,
        montoPagado: true,
        concepto: { select: { id: true, nombre: true, fechaVencimiento: true } },
      },
    });

    const porConcepto = new Map<number, { nombre: string; vence: Date; usuarios: Set<number> }>();
    for (const c of cargos) {
      if (Number(c.montoPagado) >= Number(c.montoFinal) || !c.concepto.fechaVencimiento) continue;
      const grupo = porConcepto.get(c.concepto.id) ?? {
        nombre: c.concepto.nombre,
        vence: c.concepto.fechaVencimiento,
        usuarios: new Set<number>(),
      };
      grupo.usuarios.add(c.usuarioId);
      porConcepto.set(c.concepto.id, grupo);
    }

    let avisos = 0;
    let destinatarios = 0;
    for (const [conceptoId, grupo] of porConcepto) {
      const clave = `concepto:${conceptoId}`;
      const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
        where: { tipo: TIPO_CUOTA, clave, usuarioId: { in: [...grupo.usuarios] } },
        select: { usuarioId: true },
      });
      const avisados = new Set(yaAvisados.map((r) => r.usuarioId));
      const pendientes = [...grupo.usuarios].filter((id) => !avisados.has(id));
      if (pendientes.length === 0) continue;

      await this.avisos.crearDelSistema({
        titulo: `Recordatorio: «${grupo.nombre}» vence el ${fechaCorta(grupo.vence)}`.slice(0, 150),
        mensaje:
          `Te recordamos que la cuota «${grupo.nombre}» vence el ${fechaCorta(grupo.vence)}.\n` +
          'Podés ver el monto y tus recibos en Mi espacio > Mis cuotas. Si ya la pagaste, ignorá este mensaje.',
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: pendientes,
        ...canales,
      });
      await this.prisma.recordatorioEnviado.createMany({
        data: pendientes.map((usuarioId) => ({ tipo: TIPO_CUOTA, clave, usuarioId })),
        skipDuplicates: true,
      });
      avisos += 1;
      destinatarios += pendientes.length;
    }
    return { avisos, destinatarios };
  }

  /** Avisa a quienes no completaron ningún legajo del ciclo, como mucho cada N días. */
  private async recordarLegajosPendientes(
    canales: { enviarPush: boolean; enviarEmail: boolean },
    cadaDias: number,
  ) {
    const ciclo = anioActual();
    const hayPlantillas = await this.prisma.plantillaFormulario.count({ where: { activa: true, cicloAnio: ciclo } });
    if (hayPlantillas === 0) return { destinatarios: 0 };

    const sinLegajo = await this.prisma.usuario.findMany({
      where: {
        activo: true,
        asignaciones: { some: { activo: true } },
        entregas: { none: { cicloAnio: ciclo, estado: { not: EstadoEntrega.BORRADOR } } },
      },
      select: { id: true },
    });
    if (sinLegajo.length === 0) return { destinatarios: 0 };

    const clave = `ciclo:${ciclo}`;
    const recientes = await this.prisma.recordatorioEnviado.findMany({
      where: {
        tipo: TIPO_LEGAJO,
        clave,
        usuarioId: { in: sinLegajo.map((u) => u.id) },
        enviadoAt: { gt: new Date(Date.now() - cadaDias * DIA_MS + 60 * 60 * 1000) },
      },
      select: { usuarioId: true },
    });
    const recientesSet = new Set(recientes.map((r) => r.usuarioId));
    const pendientes = sinLegajo.map((u) => u.id).filter((id) => !recientesSet.has(id));
    if (pendientes.length === 0) return { destinatarios: 0 };

    await this.avisos.crearDelSistema({
      titulo: `Recordatorio: completá el legajo ${ciclo}`,
      mensaje:
        `Todavía no completaste el legajo y la ficha del ciclo ${ciclo}.\n` +
        'Podés hacerlo desde Mi espacio > Mi legajo. Si ya lo entregaste en papel, avisale a tu educador.',
      prioridad: 'NORMAL',
      destinatarioTipo: 'USUARIOS',
      usuariosIds: pendientes,
      ...canales,
    });
    const enviadoAt = new Date();
    await this.prisma.$transaction(
      pendientes.map((usuarioId) =>
        this.prisma.recordatorioEnviado.upsert({
          where: { tipo_clave_usuarioId: { tipo: TIPO_LEGAJO, clave, usuarioId } },
          create: { tipo: TIPO_LEGAJO, clave, usuarioId, enviadoAt },
          update: { enviadoAt },
        }),
      ),
    );
    return { destinatarios: pendientes.length };
  }

  /**
   * Un aviso, una sola vez por cuota, a quien la sigue debiendo N días después del vencimiento.
   * Quienes deben exactamente las mismas cuotas reciben el mismo aviso (así, al activarlo, cada
   * persona recibe un solo aviso con todas sus cuotas vencidas, no uno por cuota).
   */
  private async recordarCuotasVencidas(
    canales: { enviarPush: boolean; enviarEmail: boolean },
    diasDespues: number,
  ) {
    const limite = sumarDiasIso(fechaIsoArgentinaHoy(), -diasDespues);
    const cargos = await this.prisma.cargoMiembro.findMany({
      where: {
        estado: { in: [EstadoCargo.PENDIENTE, EstadoCargo.PARCIAL] },
        usuario: { activo: true },
        concepto: { fechaVencimiento: { lte: new Date(`${limite}T00:00:00.000Z`) } },
      },
      select: {
        usuarioId: true,
        montoFinal: true,
        montoPagado: true,
        concepto: { select: { id: true, nombre: true, fechaVencimiento: true } },
      },
    });
    const deudas = cargos.filter((c) => Number(c.montoPagado) < Number(c.montoFinal) && c.concepto.fechaVencimiento);
    if (deudas.length === 0) return { avisos: 0, destinatarios: 0 };

    const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
      where: {
        tipo: TIPO_CUOTA_VENCIDA,
        clave: { in: [...new Set(deudas.map((c) => `concepto:${c.concepto.id}`))] },
        usuarioId: { in: [...new Set(deudas.map((c) => c.usuarioId))] },
      },
      select: { clave: true, usuarioId: true },
    });
    const avisado = new Set(yaAvisados.map((r) => `${r.usuarioId}|${r.clave}`));

    const conceptosPorUsuario = new Map<number, Map<number, { nombre: string; vence: Date }>>();
    for (const c of deudas) {
      if (avisado.has(`${c.usuarioId}|concepto:${c.concepto.id}`)) continue;
      const conceptos = conceptosPorUsuario.get(c.usuarioId) ?? new Map();
      conceptos.set(c.concepto.id, { nombre: c.concepto.nombre, vence: c.concepto.fechaVencimiento! });
      conceptosPorUsuario.set(c.usuarioId, conceptos);
    }

    const grupos = new Map<string, { conceptos: Map<number, { nombre: string; vence: Date }>; usuarios: number[] }>();
    for (const [usuarioId, conceptos] of conceptosPorUsuario) {
      const clave = [...conceptos.keys()].sort((a, b) => a - b).join(',');
      const grupo = grupos.get(clave) ?? { conceptos, usuarios: [] };
      grupo.usuarios.push(usuarioId);
      grupos.set(clave, grupo);
    }

    let avisos = 0;
    let destinatarios = 0;
    for (const { conceptos, usuarios } of grupos.values()) {
      const lista = [...conceptos.values()].sort((a, b) => a.vence.getTime() - b.vence.getTime());
      const titulo =
        lista.length === 1
          ? `Cuota vencida: «${lista[0].nombre}»`
          : `Tenés ${lista.length} cuotas vencidas`;
      await this.avisos.crearDelSistema({
        titulo: titulo.slice(0, 150),
        mensaje: (
          'Según nuestros registros, todavía no se pagó:\n' +
          lista.map((c) => `• «${c.nombre}» (venció el ${fechaCorta(c.vence)})`).join('\n') +
          '\nPodés ver el monto y pagar desde Mi espacio > Mis cuotas. Si ya la pagaste, ignorá este mensaje.'
        ).slice(0, 4000),
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: usuarios,
        ...canales,
      });
      await this.prisma.recordatorioEnviado.createMany({
        data: usuarios.flatMap((usuarioId) =>
          [...conceptos.keys()].map((id) => ({ tipo: TIPO_CUOTA_VENCIDA, clave: `concepto:${id}`, usuarioId })),
        ),
        skipDuplicates: true,
      });
      avisos += 1;
      destinatarios += usuarios.length;
    }
    return { avisos, destinatarios };
  }

  /** Un aviso, una sola vez, a los invitados que no confirmaron cuando faltan N días para la fecha límite. */
  private async recordarCampamentosSinConfirmar(
    canales: { enviarPush: boolean; enviarEmail: boolean },
    diasAntes: number,
  ) {
    const ahora = new Date();
    const campamentos = await this.prisma.campamento.findMany({
      where: {
        estado: EstadoCampamento.PUBLICADO,
        fechaLimiteConfirmacion: {
          gte: ahora,
          lte: finDelDiaArgentina(sumarDiasIso(fechaIsoArgentinaHoy(ahora), diasAntes)),
        },
      },
      select: {
        id: true,
        titulo: true,
        lugar: true,
        fechaInicio: true,
        fechaLimiteConfirmacion: true,
        inscripciones: {
          where: { estado: EstadoInscripcionCampamento.PENDIENTE, usuario: { activo: true } },
          select: { usuarioId: true },
        },
      },
    });

    let avisos = 0;
    let destinatarios = 0;
    for (const camp of campamentos) {
      if (camp.inscripciones.length === 0 || !camp.fechaLimiteConfirmacion) continue;
      const clave = `campamento:${camp.id}`;
      const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
        where: { tipo: TIPO_CAMPAMENTO, clave, usuarioId: { in: camp.inscripciones.map((i) => i.usuarioId) } },
        select: { usuarioId: true },
      });
      const avisados = new Set(yaAvisados.map((r) => r.usuarioId));
      const pendientes = camp.inscripciones.map((i) => i.usuarioId).filter((id) => !avisados.has(id));
      if (pendientes.length === 0) continue;

      const limite = fechaIsoArgentinaHoy(camp.fechaLimiteConfirmacion).split('-').reverse().join('/');
      await this.avisos.crearDelSistema({
        titulo: `Confirmá tu asistencia: ${camp.titulo}`.slice(0, 150),
        mensaje:
          `Todavía no confirmaste si vas al campamento «${camp.titulo}» (${camp.lugar}, desde el ${fechaCorta(camp.fechaInicio)}).\n` +
          `Tenés tiempo hasta el ${limite}. Confirmalo desde la sección Campamentos de la app.`,
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: pendientes,
        campamentoId: camp.id,
        ...canales,
      });
      await this.prisma.recordatorioEnviado.createMany({
        data: pendientes.map((usuarioId) => ({ tipo: TIPO_CAMPAMENTO, clave, usuarioId })),
        skipDuplicates: true,
      });
      avisos += 1;
      destinatarios += pendientes.length;
    }
    return { avisos, destinatarios };
  }

  /**
   * Resumen diario a quienes pueden aprobar comprobantes de transferencia: cuántos esperan
   * revisión dentro de su alcance. Nada si no hay pendientes; como mucho uno por día.
   */
  private async resumirComprobantesPendientes(canales: { enviarPush: boolean; enviarEmail: boolean }) {
    const revisores = (await usuariosConPermiso(this.prisma, ['cobranzas.editar', 'caja.editar'])).filter(
      (r) => r.alcance.tipo !== 'PROPIO',
    );
    if (revisores.length === 0) return { destinatarios: 0 };

    const clave = 'resumen';
    const recientes = await this.prisma.recordatorioEnviado.findMany({
      where: {
        tipo: TIPO_COMPROBANTES,
        clave,
        usuarioId: { in: revisores.map((r) => r.usuarioId) },
        enviadoAt: { gt: new Date(Date.now() - DIA_MS + 60 * 60 * 1000) },
      },
      select: { usuarioId: true },
    });
    const recientesSet = new Set(recientes.map((r) => r.usuarioId));

    const porCantidad = new Map<number, number[]>();
    for (const r of revisores) {
      if (recientesSet.has(r.usuarioId)) continue;
      const cantidad = await this.prisma.comprobanteTransferencia.count({
        where: { estado: EstadoComprobanteTransferencia.PENDIENTE, usuario: filtroUsuariosPorAlcance(r.alcance) },
      });
      if (cantidad === 0) continue;
      porCantidad.set(cantidad, [...(porCantidad.get(cantidad) ?? []), r.usuarioId]);
    }

    let destinatarios = 0;
    const enviadoAt = new Date();
    for (const [cantidad, usuarios] of porCantidad) {
      await this.avisos.crearDelSistema({
        titulo:
          cantidad === 1
            ? 'Hay 1 comprobante de transferencia para revisar'
            : `Hay ${cantidad} comprobantes de transferencia para revisar`,
        mensaje:
          'Hay familias que informaron transferencias y esperan que se aprueben para ver acreditado su pago.\n' +
          'Revisalos en Tesorería > Comprobantes.',
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: usuarios,
        ...canales,
      });
      await this.prisma.$transaction(
        usuarios.map((usuarioId) =>
          this.prisma.recordatorioEnviado.upsert({
            where: { tipo_clave_usuarioId: { tipo: TIPO_COMPROBANTES, clave, usuarioId } },
            create: { tipo: TIPO_COMPROBANTES, clave, usuarioId, enviadoAt },
            update: { enviadoAt },
          }),
        ),
      );
      destinatarios += usuarios.length;
    }
    return { destinatarios };
  }

  /** Un aviso, una sola vez, a quienes reciben cada actividad del calendario que empieza mañana. */
  private async recordarActividadesDeManiana(canales: { enviarPush: boolean; enviarEmail: boolean }) {
    const maniana = sumarDiasIso(fechaIsoArgentinaHoy(), 1);
    const actividades = await this.prisma.actividadCalendario.findMany({
      where: {
        fechaInicio: { gte: new Date(`${maniana}T00:00:00.000-03:00`), lte: finDelDiaArgentina(maniana) },
      },
      select: {
        id: true,
        titulo: true,
        descripcion: true,
        fechaInicio: true,
        todoElDia: true,
        lugar: true,
        unidadId: true,
        destinatarioTipo: true,
      },
    });

    let avisos = 0;
    let destinatarios = 0;
    for (const act of actividades) {
      // Mismo criterio que los avisos a una unidad o a todo el grupo.
      const usuarios = await this.prisma.usuario.findMany({
        where: {
          activo: true,
          ...(act.destinatarioTipo === DestinatarioAvisoTipo.PROTAGONISTAS ? { tipoMiembro: 'PROTAGONISTA' } : {}),
          ...(act.destinatarioTipo === DestinatarioAvisoTipo.EDUCADORES ? { tipoMiembro: 'EDUCADOR' } : {}),
          asignaciones: { some: { activo: true, ...(act.unidadId !== null ? { unidadId: act.unidadId } : {}) } },
        },
        select: { id: true },
      });
      if (usuarios.length === 0) continue;

      const clave = `actividad:${act.id}`;
      const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
        where: { tipo: TIPO_ACTIVIDAD, clave, usuarioId: { in: usuarios.map((u) => u.id) } },
        select: { usuarioId: true },
      });
      const avisados = new Set(yaAvisados.map((r) => r.usuarioId));
      const pendientes = usuarios.map((u) => u.id).filter((id) => !avisados.has(id));
      if (pendientes.length === 0) continue;

      const lineas = [
        `Cuándo: ${describirFechaArgentina(act.fechaInicio, !act.todoElDia)}`,
        ...(act.lugar ? [`Dónde: ${act.lugar}`] : []),
        ...(act.descripcion ? ['', act.descripcion.slice(0, 1000)] : []),
        '',
        'Mirala en el Calendario de la app.',
      ];
      await this.avisos.crearDelSistema({
        titulo: `Mañana: ${act.titulo}`.slice(0, 150),
        mensaje: lineas.join('\n'),
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: pendientes,
        ...canales,
      });
      await this.prisma.recordatorioEnviado.createMany({
        data: pendientes.map((usuarioId) => ({ tipo: TIPO_ACTIVIDAD, clave, usuarioId })),
        skipDuplicates: true,
      });
      avisos += 1;
      destinatarios += pendientes.length;
    }
    return { avisos, destinatarios };
  }

  /**
   * Saluda a quienes cumplen años hoy (una vez por año) y manda a los educadores de su unidad
   * un resumen "Hoy cumple…" (como mucho uno por día). Quien eligió no ver cumpleaños en el
   * calendario no recibe el resumen.
   */
  private async avisarCumpleanos(canales: { enviarPush: boolean; enviarEmail: boolean }) {
    const hoy = fechaIsoArgentinaHoy();
    const [anio, mes, dia] = hoy.split('-').map(Number);
    const esBisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;

    const miembros = await this.prisma.usuario.findMany({
      where: { activo: true, asignaciones: { some: { activo: true } } },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        fechaNacimiento: true,
        asignaciones: { where: { activo: true }, select: { unidadId: true, unidad: { select: { nombre: true } } } },
      },
    });
    const cumpleaneros = miembros.filter((m) => {
      const m2 = m.fechaNacimiento.getUTCMonth() + 1;
      const d2 = m.fechaNacimiento.getUTCDate();
      // Quien nació un 29/02 lo festeja el 28/02 en los años no bisiestos.
      if (m2 === 2 && d2 === 29 && !esBisiesto) return mes === 2 && dia === 28;
      return m2 === mes && d2 === dia;
    });
    if (cumpleaneros.length === 0) return { cumpleaneros: 0, educadores: 0 };

    // Saludo al cumpleañero.
    const claveAnio = `anio:${anio}`;
    const saludados = new Set(
      (
        await this.prisma.recordatorioEnviado.findMany({
          where: { tipo: TIPO_SALUDO_CUMPLEANOS, clave: claveAnio, usuarioId: { in: cumpleaneros.map((c) => c.id) } },
          select: { usuarioId: true },
        })
      ).map((r) => r.usuarioId),
    );
    for (const c of cumpleaneros.filter((x) => !saludados.has(x.id))) {
      await this.avisos.crearDelSistema({
        titulo: `¡Feliz cumpleaños, ${c.nombre}!`.slice(0, 150),
        mensaje: 'Todo el grupo te desea un muy feliz cumpleaños. ¡Que tengas un gran día!',
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: [c.id],
        ...canales,
      });
      await this.prisma.recordatorioEnviado.createMany({
        data: [{ tipo: TIPO_SALUDO_CUMPLEANOS, clave: claveAnio, usuarioId: c.id }],
        skipDuplicates: true,
      });
    }

    // Resumen a educadores con alcance de unidad sobre la unidad del cumpleañero.
    const educadores = (await usuariosConPermiso(this.prisma, ['padron.ver'])).flatMap((r) =>
      r.alcance.tipo === 'UNIDAD' ? [{ usuarioId: r.usuarioId, unidadIds: r.alcance.unidadIds }] : [],
    );
    if (educadores.length === 0) return { cumpleaneros: cumpleaneros.length, educadores: 0 };

    const [noQuieren, recientes] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { id: { in: educadores.map((e) => e.usuarioId) }, calendarioCumpleanosModo: 'NADIE' },
        select: { id: true },
      }),
      this.prisma.recordatorioEnviado.findMany({
        where: {
          tipo: TIPO_RESUMEN_CUMPLEANOS,
          clave: 'resumen',
          usuarioId: { in: educadores.map((e) => e.usuarioId) },
          enviadoAt: { gt: new Date(Date.now() - DIA_MS + 60 * 60 * 1000) },
        },
        select: { usuarioId: true },
      }),
    ]);
    const omitir = new Set([...noQuieren.map((u) => u.id), ...recientes.map((r) => r.usuarioId)]);

    const porLista = new Map<string, { lineas: string[]; nombres: string[]; usuarios: number[] }>();
    for (const e of educadores) {
      if (omitir.has(e.usuarioId)) continue;
      const suyos = cumpleaneros.filter(
        (c) => c.id !== e.usuarioId && c.asignaciones.some((a) => e.unidadIds.includes(a.unidadId)),
      );
      if (suyos.length === 0) continue;
      const clave = suyos.map((c) => c.id).join(',');
      const grupo = porLista.get(clave) ?? {
        nombres: suyos.map((c) => `${c.nombre} ${c.apellido}`),
        lineas: suyos.map((c) => {
          const unidades = c.asignaciones
            .filter((a) => e.unidadIds.includes(a.unidadId))
            .map((a) => a.unidad.nombre)
            .join(', ');
          return `• ${c.nombre} ${c.apellido} (${unidades}): cumple ${calcularEdad(c.fechaNacimiento)}`;
        }),
        usuarios: [],
      };
      grupo.usuarios.push(e.usuarioId);
      porLista.set(clave, grupo);
    }

    let notificados = 0;
    const enviadoAt = new Date();
    for (const grupo of porLista.values()) {
      await this.avisos.crearDelSistema({
        titulo: (grupo.nombres.length === 1
          ? `Hoy cumple años ${grupo.nombres[0]}`
          : `Hoy cumplen años ${grupo.nombres.length} miembros`
        ).slice(0, 150),
        mensaje: [...grupo.lineas, '', '¡No te olvides de saludar!'].join('\n').slice(0, 4000),
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: grupo.usuarios,
        ...canales,
      });
      await this.prisma.$transaction(
        grupo.usuarios.map((usuarioId) =>
          this.prisma.recordatorioEnviado.upsert({
            where: { tipo_clave_usuarioId: { tipo: TIPO_RESUMEN_CUMPLEANOS, clave: 'resumen', usuarioId } },
            create: { tipo: TIPO_RESUMEN_CUMPLEANOS, clave: 'resumen', usuarioId, enviadoAt },
            update: { enviadoAt },
          }),
        ),
      );
      notificados += grupo.usuarios.length;
    }
    return { cumpleaneros: cumpleaneros.length, educadores: notificados };
  }
}
