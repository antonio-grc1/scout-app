import { Injectable, Logger, Optional } from '@nestjs/common';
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
  describirFechaArgentina,
  fechaIsoArgentinaHoy,
  finDelDiaArgentina,
} from '../common/utils/fechas.util.js';
import { StorageService } from '../common/storage/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  TIPOS_RECORDATORIO,
  type CanalesPorTipo,
  type CanalesRecordatorio,
  type GuardarConfigRecordatoriosDto,
  type TipoRecordatorioClave,
} from './recordatorios.dto.js';

function normalizarCanalesPorTipo(
  raw: unknown,
  fallback: CanalesRecordatorio,
): CanalesPorTipo {
  const fuente =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const resultado = {} as CanalesPorTipo;
  for (const tipo of TIPOS_RECORDATORIO) {
    const item = fuente[tipo];
    const obj =
      item && typeof item === 'object' && !Array.isArray(item)
        ? (item as Record<string, unknown>)
        : {};
    resultado[tipo] = {
      enviarPush:
        typeof obj.enviarPush === 'boolean' ? obj.enviarPush : fallback.enviarPush,
      enviarEmail:
        typeof obj.enviarEmail === 'boolean' ? obj.enviarEmail : fallback.enviarEmail,
    };
  }
  return resultado;
}

const TIPO_CUOTA = 'CUOTA_POR_VENCER';
const TIPO_LEGAJO = 'LEGAJO_PENDIENTE';
const TIPO_CUOTA_VENCIDA = 'CUOTA_VENCIDA';
const TIPO_CAMPAMENTO = 'CAMPAMENTO_SIN_CONFIRMAR';
const TIPO_COMPROBANTES = 'COMPROBANTES_PENDIENTES';
const TIPO_ACTIVIDAD = 'ACTIVIDAD_PROXIMA';
const TIPO_RESUMEN_CUMPLEANOS = 'RESUMEN_CUMPLEANOS';
const TIPO_SALUDO_CUMPLEANOS = 'SALUDO_CUMPLEANOS';
const TIPO_FALTAS_SEGUIDAS = 'FALTAS_SEGUIDAS';
const TIPO_DOC_EDUCADOR = 'DOC_EDUCADOR_VENCIMIENTO';
const TIPO_FALLA = 'FALLA_RECORDATORIOS';
/** Reuniones que se miran hacia atrás para armar las rachas de faltas. */
const VENTANA_FALTAS_DIAS = 180;
/** Solo se avisan rachas cuya última falta es reciente (evita avisos viejos al activarlo). */
const FALTA_RECIENTE_DIAS = 30;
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
  asistencia?: { miembros: number; educadores: number };
  docsEducadores?: { documentos: number; educadores: number; jefatura: number };
  errores?: string[];
  /** Problemas de configuración que no frenan la ejecución (p. ej. canal elegido sin configurar). */
  advertencias?: string[];
  /** Administradores avisados de errores o advertencias. */
  administradoresAvisados?: number;
  /** Limpieza automática de registros antiguos y archivos huérfanos. */
  mantenimiento?: { recordatoriosPurgados: number; archivosHuerfanosEliminados: number };
}

@Injectable()
export class RecordatoriosService {
  private readonly logger = new Logger(RecordatoriosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly avisos: AvisosService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  async obtenerConfig() {
    const config = await this.prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
    });
    const canalesPorTipo = normalizarCanalesPorTipo(
      (config as { canalesPorTipoJson?: unknown }).canalesPorTipoJson,
      {
        enviarPush: Boolean(config.enviarPush),
        enviarEmail: Boolean(config.enviarEmail),
      },
    );
    return {
      ...config,
      canalesPorTipo,
    };
  }

  async guardarConfig(dto: GuardarConfigRecordatoriosDto) {
    const fallback: CanalesRecordatorio = {
      enviarPush: dto.enviarPush ?? true,
      enviarEmail: dto.enviarEmail ?? false,
    };
    const canalesPorTipo = normalizarCanalesPorTipo(dto.canalesPorTipo, fallback);
    const enviarPush = TIPOS_RECORDATORIO.some((t) => canalesPorTipo[t].enviarPush);
    const enviarEmail = TIPOS_RECORDATORIO.some((t) => canalesPorTipo[t].enviarEmail);
    const { canalesPorTipo: _omit, enviarPush: _ep, enviarEmail: _ee, ...resto } = dto;
    const data = {
      ...resto,
      docsEducadoresActivo: dto.docsEducadoresActivo ?? false,
      docsEducadoresDiasAntes: dto.docsEducadoresDiasAntes ?? 30,
      enviarPush,
      enviarEmail,
      canalesPorTipoJson: canalesPorTipo as unknown as Prisma.InputJsonObject,
    };
    await this.prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });
    return this.obtenerConfig();
  }

  /** Ejecuta los recordatorios del día. Se llama una vez por día (cron) o a mano desde la app. */
  async ejecutar(): Promise<ResultadoRecordatorios> {
    const ahora = new Date();
    const resultado: ResultadoRecordatorios = { ejecutadoEn: ahora.toISOString() };

    const config = await this.obtenerConfig();
    // Toma la ejecución solo si no hubo otra en los últimos minutos (también para mantenimiento diario).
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

    if (
      !config.cuotasActivo &&
      !config.cuotasVencidasActivo &&
      !config.legajosActivo &&
      !config.campamentosActivo &&
      !config.comprobantesActivo &&
      !config.actividadesActivo &&
      !config.cumpleanosActivo &&
      !config.asistenciaActivo &&
      !config.docsEducadoresActivo
    ) {
      const mantenimiento = await this.ejecutarMantenimientoDiario(ahora);
      return {
        ...resultado,
        ...(mantenimiento ? { mantenimiento } : {}),
        omitido: 'Los recordatorios están desactivados.',
      };
    }

    const canalesPorTipo = config.canalesPorTipo;
    const activos: Array<[TipoRecordatorioClave, boolean]> = [
      ['cuotas', config.cuotasActivo],
      ['cuotasVencidas', config.cuotasVencidasActivo],
      ['legajos', config.legajosActivo],
      ['campamentos', config.campamentosActivo],
      ['comprobantes', config.comprobantesActivo],
      ['actividades', config.actividadesActivo],
      ['cumpleanos', config.cumpleanosActivo],
      ['asistencia', config.asistenciaActivo],
      ['docsEducadores', config.docsEducadoresActivo],
    ];
    const algunoUsaPush = activos.some(([k, on]) => on && canalesPorTipo[k].enviarPush);
    const algunoUsaEmail = activos.some(([k, on]) => on && canalesPorTipo[k].enviarEmail);

    const errores: string[] = [];
    const advertencias: string[] = [];
    if (algunoUsaPush || algunoUsaEmail) {
      const disponibles = await this.avisos.canalesDisponibles();
      if (algunoUsaEmail && !disponibles.email) {
        advertencias.push('El correo está elegido como canal pero no está configurado: los recordatorios no salen por mail.');
      }
      if (algunoUsaPush && !disponibles.push) {
        advertencias.push('Las notificaciones al celular están elegidas pero no están configuradas en el servidor.');
      }
    }

    if (config.cuotasActivo) {
      try {
        resultado.cuotas = await this.recordarCuotasPorVencer(canalesPorTipo.cuotas, config.cuotasDiasAntes);
      } catch (e) {
        errores.push(`Cuotas: ${(e as Error).message}`);
      }
    }
    if (config.cuotasVencidasActivo) {
      try {
        resultado.cuotasVencidas = await this.recordarCuotasVencidas(
          canalesPorTipo.cuotasVencidas,
          config.cuotasVencidasDiasDespues,
        );
      } catch (e) {
        errores.push(`Cuotas vencidas: ${(e as Error).message}`);
      }
    }
    if (config.legajosActivo) {
      try {
        resultado.legajos = await this.recordarLegajosPendientes(canalesPorTipo.legajos, config.legajosCadaDias);
      } catch (e) {
        errores.push(`Legajos: ${(e as Error).message}`);
      }
    }
    if (config.campamentosActivo) {
      try {
        resultado.campamentos = await this.recordarCampamentosSinConfirmar(
          canalesPorTipo.campamentos,
          config.campamentosDiasAntes,
        );
      } catch (e) {
        errores.push(`Campamentos: ${(e as Error).message}`);
      }
    }
    if (config.comprobantesActivo) {
      try {
        resultado.comprobantes = await this.resumirComprobantesPendientes(canalesPorTipo.comprobantes);
      } catch (e) {
        errores.push(`Comprobantes: ${(e as Error).message}`);
      }
    }
    if (config.actividadesActivo) {
      try {
        resultado.actividades = await this.recordarActividadesDeManiana(canalesPorTipo.actividades);
      } catch (e) {
        errores.push(`Actividades: ${(e as Error).message}`);
      }
    }
    if (config.cumpleanosActivo) {
      try {
        resultado.cumpleanos = await this.avisarCumpleanos(canalesPorTipo.cumpleanos);
      } catch (e) {
        errores.push(`Cumpleaños: ${(e as Error).message}`);
      }
    }
    if (config.asistenciaActivo) {
      try {
        resultado.asistencia = await this.avisarFaltasSeguidas(
          canalesPorTipo.asistencia,
          config.asistenciaFaltasSeguidas,
        );
      } catch (e) {
        errores.push(`Asistencia: ${(e as Error).message}`);
      }
    }
    if (config.docsEducadoresActivo) {
      try {
        resultado.docsEducadores = await this.recordarDocsEducadoresPorVencer(
          canalesPorTipo.docsEducadores,
          config.docsEducadoresDiasAntes,
        );
      } catch (e) {
        errores.push(`Documentación de educadores: ${(e as Error).message}`);
      }
    }
    if (errores.length > 0) {
      resultado.errores = errores;
      this.logger.warn(`Recordatorios con errores: ${errores.join(' | ')}`);
    }
    if (advertencias.length > 0) resultado.advertencias = advertencias;
    if (errores.length > 0 || advertencias.length > 0) {
      try {
        resultado.administradoresAvisados = await this.avisarFallaAAdministradores(errores, advertencias);
      } catch (e) {
        this.logger.warn(`No se pudo avisar la falla de recordatorios: ${(e as Error).message}`);
      }
    }

    // Mantenimiento diario best-effort: poda historial > 18 meses y limpia archivos huérfanos.
    const mantenimiento = await this.ejecutarMantenimientoDiario(ahora);
    if (mantenimiento) resultado.mantenimiento = mantenimiento;

    await this.prisma.configuracionRecordatorios.update({
      where: { id: 1 },
      data: { ultimoResultadoJson: resultado as unknown as Prisma.InputJsonObject },
    });
    return resultado;
  }

  private async ejecutarMantenimientoDiario(
    ahora: Date,
  ): Promise<{ recordatoriosPurgados: number; archivosHuerfanosEliminados: number } | undefined> {
    try {
      let recordatoriosPurgados = 0;
      if (typeof this.prisma.recordatorioEnviado?.deleteMany === 'function') {
        const hace18Meses = new Date(ahora.getTime() - 548 * DIA_MS);
        const borrados = await this.prisma.recordatorioEnviado.deleteMany({
          where: { enviadoAt: { lt: hace18Meses } },
        });
        recordatoriosPurgados = borrados?.count ?? 0;
      }
      let archivosHuerfanosEliminados = 0;
      if (typeof this.storage?.limpiarHuerfanos === 'function') {
        const limpios = await this.storage.limpiarHuerfanos(24);
        archivosHuerfanosEliminados = limpios.eliminados;
      }
      if (recordatoriosPurgados > 0 || archivosHuerfanosEliminados > 0) {
        return { recordatoriosPurgados, archivosHuerfanosEliminados };
      }
    } catch (e) {
      this.logger.warn(`Mantenimiento diario omitido: ${(e as Error).message}`);
    }
    return undefined;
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

      await this.registrarYEnviar(
        pendientes.map((usuarioId) => ({ tipo: TIPO_CUOTA, clave, usuarioId })),
        () =>
          this.avisos.crearDelSistema({
            titulo: `Recordatorio: «${grupo.nombre}» vence el ${fechaCorta(grupo.vence)}`.slice(0, 150),
            mensaje:
              `Te recordamos que la cuota «${grupo.nombre}» vence el ${fechaCorta(grupo.vence)}.\n` +
              'Podés ver el monto y tus recibos en Mi espacio > Mis cuotas. Si ya la pagaste, ignorá este mensaje.',
            prioridad: 'NORMAL',
            destinatarioTipo: 'USUARIOS',
            usuariosIds: pendientes,
            ...canales,
          }),
      );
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

    await this.renovarYEnviar(TIPO_LEGAJO, clave, pendientes, () =>
      this.avisos.crearDelSistema({
        titulo: `Recordatorio: completá el legajo ${ciclo}`,
        mensaje:
          `Todavía no completaste el legajo y la ficha del ciclo ${ciclo}.\n` +
          'Podés hacerlo desde Mi espacio > Mi legajo. Si ya lo entregaste en papel, avisale a tu educador.',
        prioridad: 'NORMAL',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: pendientes,
        ...canales,
      }),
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
      await this.registrarYEnviar(
        usuarios.flatMap((usuarioId) =>
          [...conceptos.keys()].map((id) => ({ tipo: TIPO_CUOTA_VENCIDA, clave: `concepto:${id}`, usuarioId })),
        ),
        () =>
          this.avisos.crearDelSistema({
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
          }),
      );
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
      await this.registrarYEnviar(
        pendientes.map((usuarioId) => ({ tipo: TIPO_CAMPAMENTO, clave, usuarioId })),
        () =>
          this.avisos.crearDelSistema({
            titulo: `Confirmá tu asistencia: ${camp.titulo}`.slice(0, 150),
            mensaje:
              `Todavía no confirmaste si vas al campamento «${camp.titulo}» (${camp.lugar}, desde el ${fechaCorta(camp.fechaInicio)}).\n` +
              `Tenés tiempo hasta el ${limite}. Confirmalo desde la sección Campamentos de la app.`,
            prioridad: 'IMPORTANTE',
            destinatarioTipo: 'USUARIOS',
            usuariosIds: pendientes,
            campamentoId: camp.id,
            ...canales,
          }),
      );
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
    const revisores = (
      await usuariosConPermiso(this.prisma, ['cobranzas.editar', 'caja.editar', 'eventos.editar'])
    ).filter((r) => r.alcance.tipo !== 'PROPIO');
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
      const whereScope: Prisma.ComprobanteTransferenciaWhereInput =
        r.alcance.tipo === 'GLOBAL'
          ? {}
          : r.alcance.tipo === 'UNIDAD'
            ? {
                OR: [
                  { pedidoEventoId: null, usuario: filtroUsuariosPorAlcance(r.alcance) },
                  { pedidoEvento: { evento: { unidadId: { in: r.alcance.unidadIds } } } },
                ],
              }
            : { id: -1 };
      const cantidad = await this.prisma.comprobanteTransferencia.count({
        where: {
          estado: EstadoComprobanteTransferencia.PENDIENTE,
          usuarioId: { not: r.usuarioId },
          enviadoPorUsuarioId: { not: r.usuarioId },
          ...whereScope,
        },
      });
      if (cantidad === 0) continue;
      porCantidad.set(cantidad, [...(porCantidad.get(cantidad) ?? []), r.usuarioId]);
    }

    let destinatarios = 0;
    for (const [cantidad, usuarios] of porCantidad) {
      await this.renovarYEnviar(TIPO_COMPROBANTES, clave, usuarios, () =>
        this.avisos.crearDelSistema({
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
        }),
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
      await this.registrarYEnviar(
        pendientes.map((usuarioId) => ({ tipo: TIPO_ACTIVIDAD, clave, usuarioId })),
        () =>
          this.avisos.crearDelSistema({
            titulo: `Mañana: ${act.titulo}`.slice(0, 150),
            mensaje: lineas.join('\n'),
            prioridad: 'NORMAL',
            destinatarioTipo: 'USUARIOS',
            usuariosIds: pendientes,
            ...canales,
          }),
      );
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
      await this.registrarYEnviar([{ tipo: TIPO_SALUDO_CUMPLEANOS, clave: claveAnio, usuarioId: c.id }], () =>
        this.avisos.crearDelSistema({
          titulo: `¡Feliz cumpleaños, ${c.nombre}!`.slice(0, 150),
          mensaje: 'Todo el grupo te desea un muy feliz cumpleaños. ¡Que tengas un gran día!',
          prioridad: 'NORMAL',
          destinatarioTipo: 'USUARIOS',
          usuariosIds: [c.id],
          ...canales,
        }),
      );
    }

    // Resumen a educadores con alcance de unidad sobre la unidad del cumpleañero.
    const configCalendario = this.prisma.configuracionCalendario?.findUnique
      ? await this.prisma.configuracionCalendario.findUnique({ where: { id: 1 } })
      : null;
    if (
      configCalendario?.alcanceCumpleanosEducadores === 'NADIE' ||
      configCalendario?.alcanceCumpleanosEducadores === 'PROPIO'
    ) {
      return { cumpleaneros: cumpleaneros.length, educadores: 0 };
    }

    const educadoresRaw = await usuariosConPermiso(this.prisma, ['padron.ver']);
    const globalesIds = educadoresRaw
      .filter((r) => r.alcance.tipo === 'GLOBAL')
      .map((r) => r.usuarioId);
    const asigsGlobales =
      globalesIds.length > 0 && this.prisma.asignacionMiembro?.findMany
        ? await this.prisma.asignacionMiembro.findMany({
            where: {
              usuarioId: { in: globalesIds },
              activo: true,
              unidad: { activa: true, tipo: 'SECCION_RAMA' },
            },
            select: { usuarioId: true, unidadId: true },
          })
        : [];
    const unidadesPorGlobal = new Map<number, number[]>();
    for (const a of Array.isArray(asigsGlobales) ? asigsGlobales : []) {
      unidadesPorGlobal.set(a.usuarioId, [
        ...(unidadesPorGlobal.get(a.usuarioId) ?? []),
        a.unidadId,
      ]);
    }
    const educadores = educadoresRaw.flatMap((r) => {
      if (r.alcance.tipo === 'UNIDAD') {
        return [{ usuarioId: r.usuarioId, unidadIds: r.alcance.unidadIds }];
      }
      if (r.alcance.tipo === 'GLOBAL') {
        const uIds = [...new Set(unidadesPorGlobal.get(r.usuarioId) ?? [])];
        if (uIds.length > 0) return [{ usuarioId: r.usuarioId, unidadIds: uIds }];
      }
      return [];
    });
    if (educadores.length === 0) return { cumpleaneros: cumpleaneros.length, educadores: 0 };

    const [noQuieren, recientes] = await Promise.all([
      this.prisma.usuario.findMany({
        where: {
          id: { in: educadores.map((e) => e.usuarioId) },
          calendarioCumpleanosModo: { in: ['NADIE', 'PROPIO'] },
        },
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
      const lineas = suyos.map((c) => {
        const unidades = c.asignaciones
          .filter((a) => e.unidadIds.includes(a.unidadId))
          .map((a) => a.unidad.nombre)
          .join(', ');
        const edadCumple = anio - c.fechaNacimiento.getUTCFullYear();
        return `• ${c.nombre} ${c.apellido} (${unidades}): cumple ${edadCumple}`;
      });
      const clave = lineas.join('\n');
      const grupo = porLista.get(clave) ?? {
        nombres: suyos.map((c) => `${c.nombre} ${c.apellido}`),
        lineas,
        usuarios: [],
      };
      grupo.usuarios.push(e.usuarioId);
      porLista.set(clave, grupo);
    }

    let notificados = 0;
    for (const grupo of porLista.values()) {
      await this.renovarYEnviar(TIPO_RESUMEN_CUMPLEANOS, 'resumen', grupo.usuarios, () =>
        this.avisos.crearDelSistema({
          titulo: (grupo.nombres.length === 1
            ? `Hoy cumple años ${grupo.nombres[0]}`
            : `Hoy cumplen años ${grupo.nombres.length} miembros`
          ).slice(0, 150),
          mensaje: [...grupo.lineas, '', '¡No te olvides de saludar!'].join('\n').slice(0, 4000),
          prioridad: 'NORMAL',
          destinatarioTipo: 'USUARIOS',
          usuariosIds: grupo.usuarios,
          ...canales,
        }),
      );
      notificados += grupo.usuarios.length;
    }
    return { cumpleaneros: cumpleaneros.length, educadores: notificados };
  }

  /**
   * Avisa a los educadores de la unidad (alcance de unidad) cuando un miembro faltó N reuniones
   * seguidas. Los días sin marca para esa persona no cuentan ni cortan la racha. Una vez por racha
   * y por educador, y solo si la última falta es de los últimos 30 días.
   */
  private async avisarFaltasSeguidas(canales: { enviarPush: boolean; enviarEmail: boolean }, faltasSeguidas: number) {
    const hoy = fechaIsoArgentinaHoy();
    const reuniones = await this.prisma.reunionAsistencia.findMany({
      where: {
        fecha: {
          gte: new Date(`${sumarDiasIso(hoy, -VENTANA_FALTAS_DIAS)}T00:00:00.000Z`),
          lte: new Date(`${hoy}T00:00:00.000Z`),
        },
        unidad: { activa: true },
      },
      orderBy: { fecha: 'desc' },
      select: {
        id: true,
        unidadId: true,
        fecha: true,
        registros: { select: { usuarioId: true, presente: true, estado: true } },
      },
    });
    if (reuniones.length === 0) return { miembros: 0, educadores: 0 };

    const asignaciones = await this.prisma.asignacionMiembro.findMany({
      where: { activo: true, usuario: { activo: true }, unidadId: { in: [...new Set(reuniones.map((r) => r.unidadId))] } },
      select: {
        unidadId: true,
        unidad: { select: { nombre: true } },
        usuario: { select: { id: true, nombre: true, apellido: true } },
      },
    });

    const faltaReciente = new Date(`${sumarDiasIso(hoy, -FALTA_RECIENTE_DIAS)}T00:00:00.000Z`);
    const rachas = new Map<string, { miembroId: number; unidadId: number; nombre: string; faltas: number; linea: string }>();
    for (const a of asignaciones) {
      let faltas = 0;
      let inicio: (typeof reuniones)[number] | null = null;
      let ultima: Date | null = null;
      // De la reunión más reciente a la más vieja.
      for (const r of reuniones) {
        if (r.unidadId !== a.unidadId) continue;
        const marca = r.registros.find((x) => x.usuarioId === a.usuario.id);
        if (!marca) continue;
        if (marca.presente || marca.estado === 'PRESENTE') break;
        if (marca.estado === 'AUSENTE_CON_AVISO') continue;
        faltas += 1;
        inicio = r;
        ultima ??= r.fecha;
      }
      if (faltas < faltasSeguidas || !inicio || !ultima || ultima < faltaReciente) continue;
      const nombre = `${a.usuario.nombre} ${a.usuario.apellido}`;
      rachas.set(`miembro:${a.usuario.id}:reunion:${inicio.id}`, {
        miembroId: a.usuario.id,
        unidadId: a.unidadId,
        nombre,
        faltas,
        linea: `• ${nombre} (${a.unidad.nombre}): faltó ${faltas} reuniones seguidas, desde el ${fechaCorta(inicio.fecha)}`,
      });
    }
    if (rachas.size === 0) return { miembros: 0, educadores: 0 };

    const educadoresAsistRaw = await usuariosConPermiso(this.prisma, ['asistencia.editar']);
    const globalesAsistIds = educadoresAsistRaw
      .filter((r) => r.alcance.tipo === 'GLOBAL')
      .map((r) => r.usuarioId);
    const asigsGlobalesAsist =
      globalesAsistIds.length > 0 && this.prisma.asignacionMiembro?.findMany
        ? await this.prisma.asignacionMiembro.findMany({
            where: {
              usuarioId: { in: globalesAsistIds },
              activo: true,
              unidad: { activa: true, tipo: 'SECCION_RAMA' },
            },
            select: { usuarioId: true, unidadId: true },
          })
        : [];
    const unidadesPorGlobalAsist = new Map<number, number[]>();
    for (const a of Array.isArray(asigsGlobalesAsist) ? asigsGlobalesAsist : []) {
      unidadesPorGlobalAsist.set(a.usuarioId, [
        ...(unidadesPorGlobalAsist.get(a.usuarioId) ?? []),
        a.unidadId,
      ]);
    }
    const educadores = educadoresAsistRaw.flatMap((r) => {
      if (r.alcance.tipo === 'UNIDAD') {
        return [{ usuarioId: r.usuarioId, unidadIds: r.alcance.unidadIds }];
      }
      if (r.alcance.tipo === 'GLOBAL') {
        const uIds = [...new Set(unidadesPorGlobalAsist.get(r.usuarioId) ?? [])];
        if (uIds.length > 0) return [{ usuarioId: r.usuarioId, unidadIds: uIds }];
      }
      return [];
    });
    if (educadores.length === 0) return { miembros: 0, educadores: 0 };
    const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
      where: {
        tipo: TIPO_FALTAS_SEGUIDAS,
        clave: { in: [...rachas.keys()] },
        usuarioId: { in: educadores.map((e) => e.usuarioId) },
      },
      select: { clave: true, usuarioId: true },
    });
    const avisado = new Set(yaAvisados.map((r) => `${r.usuarioId}|${r.clave}`));

    // Quienes tienen que recibir exactamente las mismas rachas comparten el aviso.
    const grupos = new Map<string, { claves: string[]; usuarios: number[] }>();
    for (const e of educadores) {
      const claves = [...rachas.entries()]
        .filter(
          ([clave, r]) =>
            e.unidadIds.includes(r.unidadId) && r.miembroId !== e.usuarioId && !avisado.has(`${e.usuarioId}|${clave}`),
        )
        .map(([clave]) => clave);
      if (claves.length === 0) continue;
      const grupo = grupos.get(claves.join(',')) ?? { claves, usuarios: [] };
      grupo.usuarios.push(e.usuarioId);
      grupos.set(claves.join(','), grupo);
    }

    const miembros = new Set<string>();
    let notificados = 0;
    for (const { claves, usuarios } of grupos.values()) {
      const lista = claves.map((c) => rachas.get(c)!);
      await this.registrarYEnviar(
        usuarios.flatMap((usuarioId) => claves.map((clave) => ({ tipo: TIPO_FALTAS_SEGUIDAS, clave, usuarioId }))),
        () =>
          this.avisos.crearDelSistema({
            titulo: (lista.length === 1
              ? `${lista[0].nombre} faltó ${lista[0].faltas} reuniones seguidas`
              : `${lista.length} miembros faltaron varias reuniones seguidas`
            ).slice(0, 150),
            mensaje: [
              ...lista.map((r) => r.linea),
              '',
              'Podés ver el detalle en Asistencia. Quizás valga la pena comunicarse con la familia.',
            ]
              .join('\n')
              .slice(0, 4000),
            prioridad: 'NORMAL',
            destinatarioTipo: 'USUARIOS',
            usuariosIds: usuarios,
            ...canales,
          }),
      );
      claves.forEach((c) => miembros.add(c));
      notificados += usuarios.length;
    }
    return { miembros: miembros.size, educadores: notificados };
  }

  /**
   * Avisa a quienes administran los recordatorios (perfil global) que la ejecución tuvo errores o
   * que hay un canal elegido sin configurar. Como mucho uno por día; solo por la app y push, ya
   * que el correo puede ser justamente lo que falla.
   */
  private async avisarFallaAAdministradores(errores: string[], advertencias: string[]) {
    const admins = (await usuariosConPermiso(this.prisma, ['organizacion.editar']))
      .filter((r) => r.alcance.tipo === 'GLOBAL')
      .map((r) => r.usuarioId);
    if (admins.length === 0) return 0;

    const clave = 'resumen';
    const recientes = new Set(
      (
        await this.prisma.recordatorioEnviado.findMany({
          where: {
            tipo: TIPO_FALLA,
            clave,
            usuarioId: { in: admins },
            enviadoAt: { gt: new Date(Date.now() - DIA_MS + 60 * 60 * 1000) },
          },
          select: { usuarioId: true },
        })
      ).map((r) => r.usuarioId),
    );
    const pendientes = admins.filter((id) => !recientes.has(id));
    if (pendientes.length === 0) return 0;

    await this.renovarYEnviar(TIPO_FALLA, clave, pendientes, () =>
      this.avisos.crearDelSistema({
        titulo: errores.length > 0 ? 'Los recordatorios automáticos tuvieron errores' : 'Revisá los canales de los recordatorios',
        mensaje: [...errores, ...advertencias]
          .map((t) => `• ${t}`)
          .concat(['', 'Revisalo en Organización > Recordatorios.'])
          .join('\n')
          .slice(0, 4000),
        prioridad: 'IMPORTANTE',
        destinatarioTipo: 'USUARIOS',
        usuariosIds: pendientes,
        enviarPush: true,
        enviarEmail: false,
      }),
    );
    return pendientes.length;
  }

  /**
   * Registra los envíos "una sola vez" y recién después manda el aviso. Antes se mandaba primero:
   * si el registro fallaba, la próxima ejecución repetía el aviso. Si ahora falla el aviso, se
   * deshace solo lo que esta llamada registró, para que se reintente en la próxima ejecución.
   */
  private async registrarYEnviar(
    filas: { tipo: string; clave: string; usuarioId: number }[],
    enviar: () => Promise<unknown>,
  ): Promise<void> {
    const creadas = await this.prisma.recordatorioEnviado.createManyAndReturn({
      data: filas,
      skipDuplicates: true,
      select: { id: true },
    });
    try {
      await enviar();
    } catch (e) {
      await this.prisma.recordatorioEnviado
        .deleteMany({ where: { id: { in: creadas.map((c) => c.id) } } })
        .catch((err: unknown) => this.logger.warn(`No se pudo deshacer el registro de recordatorios: ${(err as Error).message}`));
      throw e;
    }
  }

  /**
   * 9.º recordatorio: avisa a cada educador cuando un documento suyo está vencido o por vencer
   * en los próximos `diasAntes` días, y envía un resumen a jefatura (`GLOBAL` con `legajos.editar`).
   */
  private async recordarDocsEducadoresPorVencer(
    canales: CanalesRecordatorio,
    diasAntes: number,
  ): Promise<{ documentos: number; educadores: number; jefatura: number }> {
    const hoy = fechaIsoArgentinaHoy();
    const limite = new Date(`${sumarDiasIso(hoy, diasAntes)}T23:59:59.999Z`);

    const docs = await this.prisma.documentoEducador.findMany({
      where: {
        enTramite: false,
        fechaVencimiento: { not: null, lte: limite },
        usuario: { activo: true, tipoMiembro: 'EDUCADOR' },
      },
      include: {
        usuario: { select: { id: true, nombre: true, apellido: true } },
      },
      orderBy: { fechaVencimiento: 'asc' },
    });

    if (docs.length === 0) {
      return { documentos: 0, educadores: 0, jefatura: 0 };
    }

    const hoyMs = Date.parse(`${hoy}T00:00:00.000Z`);
    const items = docs.map((d) => {
      const iso = d.fechaVencimiento!.toISOString().slice(0, 10);
      const dias = Math.round((Date.parse(`${iso}T00:00:00.000Z`) - hoyMs) / DIA_MS);
      const vencido = dias <= 0;
      const estadoTxt = dias < 0 ? `venció el ${fechaCorta(d.fechaVencimiento!)}` : dias === 0 ? 'vence hoy' : `vence el ${fechaCorta(d.fechaVencimiento!)}`;
      return {
        doc: d,
        vencido,
        clave: `${vencido ? 'doc-venc' : 'doc-prox'}:${d.id}:${iso}`,
        estadoTxt,
      };
    });

    const adminsGlobal = (await usuariosConPermiso(this.prisma, ['legajos.editar']))
      .filter((r) => r.alcance.tipo === 'GLOBAL')
      .map((r) => r.usuarioId);

    const usuariosAConsultar = [
      ...new Set([...items.map((i) => i.doc.usuarioId), ...adminsGlobal]),
    ];
    const yaAvisados = await this.prisma.recordatorioEnviado.findMany({
      where: {
        tipo: TIPO_DOC_EDUCADOR,
        clave: { in: items.map((i) => i.clave) },
        usuarioId: { in: usuariosAConsultar },
      },
      select: { clave: true, usuarioId: true },
    });
    const avisado = new Set(yaAvisados.map((r) => `${r.usuarioId}|${r.clave}`));

    // 1) Aviso individual a cada educador sobre sus propios documentos
    const porEducador = new Map<number, typeof items>();
    for (const item of items) {
      if (avisado.has(`${item.doc.usuarioId}|${item.clave}`)) continue;
      const lista = porEducador.get(item.doc.usuarioId) ?? [];
      lista.push(item);
      porEducador.set(item.doc.usuarioId, lista);
    }

    const docsAvisados = new Set<number>();
    let educadoresAvisados = 0;
    for (const [usuarioId, lista] of porEducador.entries()) {
      await this.registrarYEnviar(
        lista.map((i) => ({ tipo: TIPO_DOC_EDUCADOR, clave: i.clave, usuarioId })),
        () =>
          this.avisos.crearDelSistema({
            titulo: (lista.length === 1
              ? lista[0].vencido
                ? `Documentación vencida: ${lista[0].doc.titulo}`
                : `Documentación por vencer: ${lista[0].doc.titulo}`
              : lista.some((i) => i.vencido)
                ? `Tenés ${lista.length} documentos vencidos o por vencer`
                : `Tenés ${lista.length} documentos por vencer`
            ).slice(0, 150),
            mensaje: [
              ...lista.map((i) => `• ${i.doc.titulo}: ${i.estadoTxt}`),
              '',
              'Podés actualizar tu documentación en Legajos → Docs. Educadores.',
            ]
              .join('\n')
              .slice(0, 4000),
            prioridad: 'IMPORTANTE',
            destinatarioTipo: DestinatarioAvisoTipo.USUARIOS,
            usuariosIds: [usuarioId],
            enviarPush: canales.enviarPush,
            enviarEmail: canales.enviarEmail,
          }),
      );
      educadoresAvisados += 1;
      for (const i of lista) docsAvisados.add(i.doc.id);
    }

    // 2) Resumen a jefatura (GLOBAL con legajos.editar), excluyendo los propios documentos de cada admin
    let jefaturaAvisada = 0;
    for (const adminId of adminsGlobal) {
      const pendientesAdmin = items.filter(
        (i) => i.doc.usuarioId !== adminId && !avisado.has(`${adminId}|${i.clave}`),
      );
      if (pendientesAdmin.length === 0) continue;

      await this.registrarYEnviar(
        pendientesAdmin.map((i) => ({ tipo: TIPO_DOC_EDUCADOR, clave: i.clave, usuarioId: adminId })),
        () =>
          this.avisos.crearDelSistema({
            titulo: `Documentación de educadores: ${pendientesAdmin.length} ${pendientesAdmin.length === 1 ? 'alerta' : 'alertas'}`.slice(0, 150),
            mensaje: [
              ...pendientesAdmin.map(
                (i) =>
                  `• ${i.doc.usuario.nombre} ${i.doc.usuario.apellido} — ${i.doc.titulo}: ${i.estadoTxt}`,
              ),
              '',
              'Podés revisar el detalle en Legajos → Docs. Educadores.',
            ]
              .join('\n')
              .slice(0, 4000),
            prioridad: 'NORMAL',
            destinatarioTipo: DestinatarioAvisoTipo.USUARIOS,
            usuariosIds: [adminId],
            enviarPush: canales.enviarPush,
            enviarEmail: canales.enviarEmail,
          }),
      );
      jefaturaAvisada += 1;
      for (const i of pendientesAdmin) docsAvisados.add(i.doc.id);
    }

    return {
      documentos: docsAvisados.size,
      educadores: educadoresAvisados,
      jefatura: jefaturaAvisada,
    };
  }

  /**
   * Igual que `registrarYEnviar` para los recordatorios periódicos (se renueva `enviadoAt`): si el
   * aviso falla, vuelve cada registro a su fecha anterior o lo borra si no existía.
   */
  private async renovarYEnviar(
    tipo: string,
    clave: string,
    usuarioIds: number[],
    enviar: () => Promise<unknown>,
  ): Promise<void> {
    const previas = await this.prisma.recordatorioEnviado.findMany({
      where: { tipo, clave, usuarioId: { in: usuarioIds } },
      select: { usuarioId: true, enviadoAt: true },
    });
    const enviadoAt = new Date();
    await this.prisma.$transaction(
      usuarioIds.map((usuarioId) =>
        this.prisma.recordatorioEnviado.upsert({
          where: { tipo_clave_usuarioId: { tipo, clave, usuarioId } },
          create: { tipo, clave, usuarioId, enviadoAt },
          update: { enviadoAt },
        }),
      ),
    );
    try {
      await enviar();
    } catch (e) {
      const anterior = new Map(previas.map((p) => [p.usuarioId, p.enviadoAt]));
      await this.prisma
        .$transaction(
          usuarioIds.map((usuarioId) => {
            const fecha = anterior.get(usuarioId);
            return fecha
              ? this.prisma.recordatorioEnviado.update({
                  where: { tipo_clave_usuarioId: { tipo, clave, usuarioId } },
                  data: { enviadoAt: fecha },
                })
              : this.prisma.recordatorioEnviado.deleteMany({ where: { tipo, clave, usuarioId } });
          }),
        )
        .catch((err: unknown) => this.logger.warn(`No se pudo deshacer el registro de recordatorios: ${(err as Error).message}`));
      throw e;
    }
  }
}
