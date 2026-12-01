import { Injectable, Logger } from '@nestjs/common';
import { EstadoCargo, EstadoEntrega, Prisma } from '@prisma/client';
import { AvisosService } from '../avisos/avisos.service.js';
import type { AuthUser } from '../common/types/auth.types.js';
import { anioActual, fechaIsoArgentinaHoy } from '../common/utils/fechas.util.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GuardarConfigRecordatoriosDto } from './recordatorios.dto.js';

const TIPO_CUOTA = 'CUOTA_POR_VENCER';
const TIPO_LEGAJO = 'LEGAJO_PENDIENTE';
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
  legajos?: { destinatarios: number };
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
      include: { remitente: { select: { id: true, nombre: true, apellido: true } } },
    });
    return config;
  }

  async guardarConfig(actor: AuthUser, dto: GuardarConfigRecordatoriosDto) {
    await this.prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1, ...dto, remitenteUsuarioId: actor.sub },
      update: { ...dto, remitenteUsuarioId: actor.sub },
    });
    return this.obtenerConfig();
  }

  /** Ejecuta los recordatorios del día. Se llama una vez por día (cron) o a mano desde la app. */
  async ejecutar(): Promise<ResultadoRecordatorios> {
    const ahora = new Date();
    const resultado: ResultadoRecordatorios = { ejecutadoEn: ahora.toISOString() };

    const config = await this.obtenerConfig();
    if (!config.cuotasActivo && !config.legajosActivo) {
      return { ...resultado, omitido: 'Los recordatorios están desactivados.' };
    }
    if (!config.remitenteUsuarioId) {
      return { ...resultado, omitido: 'Falta quién envía: guardá la configuración de recordatorios.' };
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

    const remitente: AuthUser = { sub: config.remitenteUsuarioId, dni: '', requiereCambioClave: false, asignaciones: [] };
    const canales = { enviarPush: config.enviarPush, enviarEmail: config.enviarEmail };
    const errores: string[] = [];

    if (config.cuotasActivo) {
      try {
        resultado.cuotas = await this.recordarCuotasPorVencer(remitente, canales, config.cuotasDiasAntes);
      } catch (e) {
        errores.push(`Cuotas: ${(e as Error).message}`);
      }
    }
    if (config.legajosActivo) {
      try {
        resultado.legajos = await this.recordarLegajosPendientes(remitente, canales, config.legajosCadaDias);
      } catch (e) {
        errores.push(`Legajos: ${(e as Error).message}`);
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
    remitente: AuthUser,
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

      await this.avisos.crear({ tipo: 'GLOBAL' }, remitente, {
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
    remitente: AuthUser,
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

    await this.avisos.crear({ tipo: 'GLOBAL' }, remitente, {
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
}
