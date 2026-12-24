import 'dotenv/config';
import { EstadoCargo, Prisma } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AvisosService } from '../src/avisos/avisos.service.js';
import { usuariosConPermiso } from '../src/common/scope/usuarios-con-permiso.js';
import { anioActual, fechaIsoArgentinaHoy } from '../src/common/utils/fechas.util.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { RecordatoriosService } from '../src/recordatorios/recordatorios.service.js';

describe('Recordatorios automáticos (PostgreSQL real)', () => {
  const prisma = new PrismaService();
  const service = new RecordatoriosService(prisma, new AvisosService(prisma));
  const tag = `REC_${Date.now()}`;
  let configOriginal: Awaited<ReturnType<typeof prisma.configuracionRecordatorios.findUnique>>;
  let socioId: number;
  let conceptoId: number;
  let conceptoVencidoId: number;
  let campamentoId: number;
  let comprobanteId: number;
  let archivoId: number;
  let actividadId: number;
  let adminId: number;
  let unidadId: number;
  let educadorId: number | undefined;
  const reunionesIds: number[] = [];
  const avisosAntes = { ids: [] as number[] };
  // El recordatorio de legajos alcanza a todos los que no lo completaron (no solo al socio de prueba):
  // al terminar se borra todo lo registrado durante el test.
  let ultimoRecordatorioAntes = 0;

  beforeAll(async () => {
    await prisma.$connect();
    configOriginal = await prisma.configuracionRecordatorios.findUnique({ where: { id: 1 } });
    ultimoRecordatorioAntes = (await prisma.recordatorioEnviado.aggregate({ _max: { id: true } }))._max.id ?? 0;
    const admin = await prisma.usuario.findFirst({ where: { activo: true }, orderBy: { id: 'asc' } });
    const asignacion = await prisma.asignacionMiembro.findFirst({ where: { activo: true } });
    if (!admin || !asignacion) throw new Error('Requiere seed básico');
    adminId = admin.id;
    avisosAntes.ids = (await prisma.aviso.findMany({ select: { id: true } })).map((a) => a.id);

    const socio = await prisma.usuario.create({
      data: {
        dni: `96${String(Date.now()).slice(-6)}`,
        passwordHash: 'hash',
        nombre: 'Rita',
        apellido: tag,
        fechaNacimiento: new Date('2013-02-02'),
      },
    });
    socioId = socio.id;
    await prisma.asignacionMiembro.create({
      data: { usuarioId: socio.id, unidadId: asignacion.unidadId, rolId: asignacion.rolId, cicloAnio: anioActual() },
    });
    const vence = new Date(Date.parse(`${fechaIsoArgentinaHoy()}T00:00:00.000Z`) + 2 * 86_400_000);
    const concepto = await prisma.conceptoCuota.create({
      data: {
        nombre: `${tag} Cuota`,
        tipo: 'CUOTA_MENSUAL',
        montoBase: new Prisma.Decimal('1000'),
        cicloAnio: anioActual(),
        fechaVencimiento: vence,
      },
    });
    conceptoId = concepto.id;
    await prisma.cargoMiembro.create({
      data: {
        usuarioId: socio.id,
        conceptoId,
        montoOriginal: new Prisma.Decimal('1000'),
        montoFinal: new Prisma.Decimal('1000'),
        estado: EstadoCargo.PENDIENTE,
      },
    });

    const vencido = await prisma.conceptoCuota.create({
      data: {
        nombre: `${tag} Vencida`,
        tipo: 'CUOTA_MENSUAL',
        montoBase: new Prisma.Decimal('500'),
        cicloAnio: anioActual(),
        fechaVencimiento: new Date(Date.parse(`${fechaIsoArgentinaHoy()}T00:00:00.000Z`) - 5 * 86_400_000),
      },
    });
    conceptoVencidoId = vencido.id;
    await prisma.cargoMiembro.create({
      data: {
        usuarioId: socio.id,
        conceptoId: conceptoVencidoId,
        montoOriginal: new Prisma.Decimal('500'),
        montoFinal: new Prisma.Decimal('500'),
        estado: EstadoCargo.PENDIENTE,
      },
    });

    const campamento = await prisma.campamento.create({
      data: {
        titulo: `${tag} Campa`,
        lugar: 'Sierra',
        fechaInicio: new Date(Date.now() + 20 * 86_400_000),
        fechaFin: new Date(Date.now() + 22 * 86_400_000),
        fechaLimiteConfirmacion: new Date(Date.now() + 86_400_000),
        cicloAnio: anioActual(),
        creadoPorUsuarioId: adminId,
        inscripciones: { create: { usuarioId: socio.id } },
      },
    });
    campamentoId = campamento.id;

    const maniana = new Date(Date.parse(`${fechaIsoArgentinaHoy()}T15:00:00.000-03:00`) + 86_400_000);
    const actividad = await prisma.actividadCalendario.create({
      data: {
        titulo: `${tag} Act`,
        fechaInicio: maniana,
        unidadId: asignacion.unidadId,
        creadoPorUsuarioId: adminId,
      },
    });
    actividadId = actividad.id;

    const archivo = await prisma.archivoAdjunto.create({
      data: { nombreOriginal: 'c.pdf', mimeType: 'application/pdf', tamanoBytes: 1, contenido: Buffer.from('x') },
    });
    archivoId = archivo.id;
    const comprobante = await prisma.comprobanteTransferencia.create({
      data: {
        usuarioId: socio.id,
        enviadoPorUsuarioId: socio.id,
        montoInformado: new Prisma.Decimal('500'),
        fechaTransferencia: new Date(`${fechaIsoArgentinaHoy()}T00:00:00.000Z`),
        archivoId,
      },
    });
    comprobanteId = comprobante.id;
  });

  afterAll(async () => {
    const nuevos = await prisma.aviso.findMany({ where: { id: { notIn: avisosAntes.ids } }, select: { id: true } });
    await prisma.avisoDestinatario.deleteMany({ where: { avisoId: { in: nuevos.map((a) => a.id) } } });
    await prisma.aviso.deleteMany({ where: { id: { in: nuevos.map((a) => a.id) } } });
    await prisma.recordatorioEnviado.deleteMany({ where: { id: { gt: ultimoRecordatorioAntes } } });
    await prisma.comprobanteTransferencia.deleteMany({ where: { id: comprobanteId } });
    await prisma.archivoAdjunto.deleteMany({ where: { id: archivoId } });
    await prisma.campamento.deleteMany({ where: { id: campamentoId } });
    await prisma.actividadCalendario.deleteMany({ where: { id: actividadId } });
    await prisma.reunionAsistencia.deleteMany({ where: { id: { in: reunionesIds } } });
    await prisma.cargoMiembro.deleteMany({ where: { usuarioId: socioId } });
    await prisma.conceptoCuota.deleteMany({ where: { id: { in: [conceptoId, conceptoVencidoId] } } });
    await prisma.asignacionMiembro.deleteMany({ where: { usuarioId: { in: [socioId, educadorId ?? -1] } } });
    await prisma.usuario.deleteMany({ where: { id: { in: [socioId, educadorId ?? -1] } } });
    if (configOriginal) {
      const { id: _id, updatedAt: _u, ...resto } = configOriginal;
      await prisma.configuracionRecordatorios.update({
        where: { id: 1 },
        data: {
          ...resto,
          ultimoResultadoJson: resto.ultimoResultadoJson as Prisma.InputJsonValue,
          canalesPorTipoJson: resto.canalesPorTipoJson as Prisma.InputJsonValue,
        },
      });
    } else {
      await prisma.configuracionRecordatorios.deleteMany({ where: { id: 1 } });
    }
    await prisma.$disconnect();
  });

  const apagados = {
    cuotasActivo: false,
    cuotasDiasAntes: 3,
    cuotasVencidasActivo: false,
    cuotasVencidasDiasDespues: 3,
    legajosActivo: false,
    legajosCadaDias: 7,
    campamentosActivo: false,
    campamentosDiasAntes: 2,
    comprobantesActivo: false,
    actividadesActivo: false,
    cumpleanosActivo: false,
    asistenciaActivo: false,
    asistenciaFaltasSeguidas: 3,
    enviarPush: false,
    enviarEmail: false,
  };
  const ejecutarDeNuevo = async () => {
    await prisma.configuracionRecordatorios.update({ where: { id: 1 }, data: { ultimaEjecucion: null } });
    return service.ejecutar();
  };

  const avisosRecibidos = (titulo: string) =>
    prisma.avisoDestinatario.count({ where: { usuarioId: socioId, aviso: { titulo: { contains: titulo } } } });

  it('registra el envío antes de mandar el aviso y lo deshace si el aviso falla', async () => {
    const interno = service as unknown as {
      registrarYEnviar(f: { tipo: string; clave: string; usuarioId: number }[], e: () => Promise<unknown>): Promise<void>;
      renovarYEnviar(t: string, c: string, u: number[], e: () => Promise<unknown>): Promise<void>;
    };
    const tipo = 'PRUEBA_ORDEN';
    const falla = () => Promise.reject(new Error('push caído'));
    const filas = () => prisma.recordatorioEnviado.findMany({ where: { tipo, usuarioId: socioId } });

    // Una sola vez: si falla el aviso no queda registro (se reintenta); si sale, queda.
    await expect(interno.registrarYEnviar([{ tipo, clave: 'unica', usuarioId: socioId }], falla)).rejects.toThrow(
      'push caído',
    );
    expect(await filas()).toHaveLength(0);
    let registradoAlEnviar = 0;
    await interno.registrarYEnviar([{ tipo, clave: 'unica', usuarioId: socioId }], async () => {
      registradoAlEnviar = (await filas()).length;
    });
    expect(registradoAlEnviar).toBe(1);
    // Un fallo posterior no borra un registro que ya existía.
    await expect(interno.registrarYEnviar([{ tipo, clave: 'unica', usuarioId: socioId }], falla)).rejects.toThrow();
    expect(await filas()).toHaveLength(1);

    // Periódico: si falla, vuelve a la fecha anterior o se borra si no existía.
    const vieja = new Date('2026-01-01T12:00:00.000Z');
    await prisma.recordatorioEnviado.create({ data: { tipo, clave: 'periodica', usuarioId: socioId, enviadoAt: vieja } });
    await expect(interno.renovarYEnviar(tipo, 'periodica', [socioId], falla)).rejects.toThrow();
    await expect(interno.renovarYEnviar(tipo, 'nueva', [socioId], falla)).rejects.toThrow();
    const despues = await filas();
    expect(despues.find((f) => f.clave === 'periodica')?.enviadoAt.toISOString()).toBe(vieja.toISOString());
    expect(despues.some((f) => f.clave === 'nueva')).toBe(false);
    await prisma.recordatorioEnviado.deleteMany({ where: { tipo } });
  });

  it('apagados no hacen nada', async () => {
    await prisma.configuracionRecordatorios.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: { ...apagados, ultimaEjecucion: null },
    });
    expect((await service.ejecutar()).omitido).toMatch(/desactivados/);
  });

  it('avisa una sola vez por cuota que vence pronto y espacia los recordatorios de legajo', async () => {
    await service.guardarConfig({ ...apagados, cuotasActivo: true, cuotasDiasAntes: 3, legajosActivo: true, legajosCadaDias: 7 });
    await prisma.configuracionRecordatorios.update({ where: { id: 1 }, data: { ultimaEjecucion: null } });

    const primera = await service.ejecutar();
    expect(primera.omitido).toBeUndefined();
    expect(primera.errores).toBeUndefined();
    expect(await avisosRecibidos(`${tag} Cuota`)).toBe(1);
    expect(await avisosRecibidos('completá el legajo')).toBe(1);
    // Salen a nombre del sistema, no de quien guardó la configuración.
    const aviso = await prisma.aviso.findFirst({ where: { titulo: { contains: `${tag} Cuota` } } });
    expect(aviso?.creadoPorUsuarioId).toBeNull();

    // Otra ejecución enseguida queda frenada por la pausa entre ejecuciones.
    expect((await service.ejecutar()).omitido).toMatch(/menos de 5 minutos/);

    // Pasada la pausa, no se repite ni la cuota (ya avisada) ni el legajo (dentro de los 7 días).
    await prisma.configuracionRecordatorios.update({ where: { id: 1 }, data: { ultimaEjecucion: null } });
    await service.ejecutar();
    expect(await avisosRecibidos(`${tag} Cuota`)).toBe(1);
    expect(await avisosRecibidos('completá el legajo')).toBe(1);
  });

  it('avisa una sola vez por cuota vencida y por campamento sin confirmar', async () => {
    await service.guardarConfig({
      ...apagados,
      cuotasVencidasActivo: true,
      cuotasVencidasDiasDespues: 3,
      campamentosActivo: true,
      campamentosDiasAntes: 2,
    });

    const primera = await ejecutarDeNuevo();
    expect(primera.errores).toBeUndefined();
    expect(await avisosRecibidos(`${tag} Vencida`)).toBe(1);
    expect(await avisosRecibidos(`${tag} Campa`)).toBe(1);
    // La cuota que todavía no venció no entra en el aviso de vencidas.
    expect(await avisosRecibidos(`${tag} Cuota`)).toBe(1);

    await ejecutarDeNuevo();
    expect(await avisosRecibidos(`${tag} Vencida`)).toBe(1);
    expect(await avisosRecibidos(`${tag} Campa`)).toBe(1);
  });

  it('manda a quien revisa comprobantes un resumen de pendientes, como mucho uno por día', async () => {
    await service.guardarConfig({ ...apagados, comprobantesActivo: true });
    const resumenes = () =>
      prisma.avisoDestinatario.count({
        where: { aviso: { id: { notIn: avisosAntes.ids }, titulo: { contains: 'comprobante' } } },
      });

    const primera = await ejecutarDeNuevo();
    expect(primera.errores).toBeUndefined();
    expect(primera.comprobantes?.destinatarios).toBeGreaterThan(0);
    const enviados = await resumenes();
    expect(enviados).toBe(primera.comprobantes?.destinatarios);

    await ejecutarDeNuevo();
    expect(await resumenes()).toBe(enviados);
  });

  it('recuerda una sola vez las actividades de mañana y saluda una vez al cumpleañero', async () => {
    const [anio, mes, dia] = fechaIsoArgentinaHoy().split('-').map(Number);
    await prisma.usuario.update({
      where: { id: socioId },
      data: { fechaNacimiento: new Date(Date.UTC(anio - 12, mes - 1, dia)) },
    });
    await service.guardarConfig({ ...apagados, actividadesActivo: true, cumpleanosActivo: true });

    const primera = await ejecutarDeNuevo();
    expect(primera.errores).toBeUndefined();
    expect(await avisosRecibidos(`Mañana: ${tag} Act`)).toBe(1);
    expect(await avisosRecibidos('Feliz cumpleaños, Rita')).toBe(1);
    expect(primera.cumpleanos?.cumpleaneros).toBeGreaterThanOrEqual(1);

    await ejecutarDeNuevo();
    expect(await avisosRecibidos(`Mañana: ${tag} Act`)).toBe(1);
    expect(await avisosRecibidos('Feliz cumpleaños, Rita')).toBe(1);
  });

  it('avisa una sola vez a los educadores de la unidad cuando alguien falta N reuniones seguidas', async () => {
    // Una unidad con educadores que cargan asistencia, y el socio asignado a ella. El seed básico
    // (el de CI) solo trae al Jefe de Grupo: si no hay educador de rama, el test crea uno.
    let educador = (await usuariosConPermiso(prisma, ['asistencia.editar'])).find((r) => r.alcance.tipo === 'UNIDAD');
    if (!educador) {
      const rama = await prisma.unidadOrganizativa.findFirstOrThrow({
        where: { tipo: 'SECCION_RAMA', activa: true },
        orderBy: { id: 'asc' },
      });
      const rolEducador = await prisma.rol.findUniqueOrThrow({ where: { nombre: 'Educador de Rama' } });
      const nuevo = await prisma.usuario.create({
        data: {
          dni: `97${String(Date.now()).slice(-6)}`,
          passwordHash: 'hash',
          nombre: 'Educadora',
          apellido: tag,
          fechaNacimiento: new Date('1990-01-01'),
          tipoMiembro: 'EDUCADOR',
          asignaciones: { create: { unidadId: rama.id, rolId: rolEducador.id, cicloAnio: anioActual() } },
        },
      });
      educadorId = nuevo.id;
      educador = (await usuariosConPermiso(prisma, ['asistencia.editar'])).find((r) => r.usuarioId === nuevo.id);
    }
    if (educador?.alcance.tipo !== 'UNIDAD') throw new Error('No se pudo obtener un educador con alcance de unidad');
    unidadId = educador.alcance.unidadIds[0];
    const propia = await prisma.asignacionMiembro.findFirstOrThrow({ where: { usuarioId: socioId } });
    if (propia.unidadId !== unidadId) {
      await prisma.asignacionMiembro.create({
        data: { usuarioId: socioId, unidadId, rolId: propia.rolId, cicloAnio: anioActual() },
      });
    }

    // Tres reuniones recientes, en días libres de la unidad, con el socio ausente.
    const ocupadas = new Set(
      (await prisma.reunionAsistencia.findMany({ where: { unidadId }, select: { fecha: true } })).map((r) =>
        r.fecha.toISOString().slice(0, 10),
      ),
    );
    const hoyMs = Date.parse(`${fechaIsoArgentinaHoy()}T00:00:00.000Z`);
    for (let d = 1; reunionesIds.length < 3 && d < 28; d++) {
      const fecha = new Date(hoyMs - d * 86_400_000);
      if (ocupadas.has(fecha.toISOString().slice(0, 10))) continue;
      const reunion = await prisma.reunionAsistencia.create({
        data: { unidadId, fecha, creadoPorUsuarioId: adminId, registros: { create: { usuarioId: socioId, presente: false } } },
      });
      reunionesIds.push(reunion.id);
    }
    expect(reunionesIds).toHaveLength(3);

    const esperados = (await usuariosConPermiso(prisma, ['asistencia.editar'])).filter(
      (r) => r.alcance.tipo === 'UNIDAD' && r.alcance.unidadIds.includes(unidadId) && r.usuarioId !== socioId,
    ).length;
    const avisados = () =>
      prisma.avisoDestinatario.count({
        where: { aviso: { id: { notIn: avisosAntes.ids }, mensaje: { contains: `Rita ${tag}` } } },
      });

    await service.guardarConfig({ ...apagados, asistenciaActivo: true, asistenciaFaltasSeguidas: 4 });
    // Con un umbral de 4 todavía no corresponde avisar.
    await ejecutarDeNuevo();
    expect(await avisados()).toBe(0);

    await service.guardarConfig({ ...apagados, asistenciaActivo: true, asistenciaFaltasSeguidas: 3 });
    const primera = await ejecutarDeNuevo();
    expect(primera.errores).toBeUndefined();
    expect(await avisados()).toBe(esperados);

    await ejecutarDeNuevo();
    expect(await avisados()).toBe(esperados);
  });

  it('avisa a los administradores si hay un canal elegido sin configurar, como mucho uno por día', async () => {
    await service.guardarConfig({ ...apagados, legajosActivo: true, enviarEmail: true });
    const admins = (await usuariosConPermiso(prisma, ['organizacion.editar'])).filter(
      (r) => r.alcance.tipo === 'GLOBAL',
    ).length;

    const primera = await ejecutarDeNuevo();
    expect(primera.advertencias?.[0]).toMatch(/correo/);
    expect(primera.administradoresAvisados).toBe(admins);
    expect(
      await prisma.avisoDestinatario.count({
        where: { aviso: { id: { notIn: avisosAntes.ids }, titulo: 'Revisá los canales de los recordatorios' } },
      }),
    ).toBe(admins);

    expect((await ejecutarDeNuevo()).administradoresAvisados).toBe(0);
  });
});
