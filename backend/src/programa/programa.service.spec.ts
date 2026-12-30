import { ForbiddenException } from '@nestjs/common';
import { AlcanceRol, EstadoCicloPrograma, EstadoPlanReunion, PrioridadNecesidadInventario, TipoBloquePrograma, TipoNecesidadInventario } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { calcularSabadosEntre, ProgramaService } from './programa.service.js';

function crearActor(asignaciones: AuthUser['asignaciones'], sub = 10): AuthUser {
  return {
    sub,
    dni: '30000000',
    requiereCambioClave: false,
    asignaciones,
  };
}

const jefaturaPura = crearActor(
  [
    {
      unidadId: 6,
      unidadNombre: 'Jefatura de Grupo',
      rol: 'Jefe de Grupo',
      tipoMiembro: 'EDUCADOR',
      alcance: AlcanceRol.GLOBAL,
      permisos: ['programa.ver', 'programa.editar'],
    },
  ],
  1,
);

const educadorScout = crearActor(
  [
    {
      unidadId: 2,
      unidadNombre: 'Rama Scout Cura Brochero',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: AlcanceRol.UNIDAD,
      permisos: ['programa.ver', 'programa.editar', 'inventario.editar', 'avisos.editar'],
    },
  ],
  2,
);

const dobleRol = crearActor(
  [
    {
      unidadId: 6,
      unidadNombre: 'Jefatura de Grupo',
      rol: 'Jefe de Grupo',
      tipoMiembro: 'EDUCADOR',
      alcance: AlcanceRol.GLOBAL,
      permisos: ['programa.ver', 'programa.editar'],
    },
    {
      unidadId: 2,
      unidadNombre: 'Rama Scout Cura Brochero',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: AlcanceRol.UNIDAD,
      permisos: ['programa.ver', 'programa.editar'],
    },
  ],
  3,
);

function crearMocks() {
  const prisma = {
    unidadOrganizativa: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    cicloPrograma: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    planReunion: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      delete: vi.fn(),
    },
    reunionAsistencia: {
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    actividadPlanReunion: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      createMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    tipoActividadPrograma: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    actividadCalendario: {
      create: vi.fn(),
      update: vi.fn(),
    },
    necesidadInventario: {
      create: vi.fn(),
    },
    usuario: { findFirst: vi.fn(), findMany: vi.fn() },
    elementoInventario: { findFirst: vi.fn(), findMany: vi.fn() },
    recursoBiblioteca: { findFirst: vi.fn(), findMany: vi.fn() },
    hitoProgresion: { findFirst: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(async (arg: any) => {
      if (typeof arg === 'function') return arg(prisma);
      return Promise.all(arg);
    }),
  };
  const avisos = {
    crear: vi.fn(),
  };
  const service = new ProgramaService(prisma as any, avisos as any);
  return { prisma, avisos, service };
}

describe('ProgramaService', () => {
  it('calcularSabadosEntre genera los sábados exactos dentro del rango', () => {
    const sabados = calcularSabadosEntre('2026-04-01', '2026-04-30').map((d) =>
      d.toISOString().slice(0, 10),
    );
    expect(sabados).toEqual(['2026-04-04', '2026-04-11', '2026-04-18', '2026-04-25']);
  });

  it('Jefatura pura (GLOBAL) puede ver ciclos de cualquier rama con puedeEditar=false pero NO editar', async () => {
    const { prisma, service } = crearMocks();
    prisma.cicloPrograma.findMany.mockResolvedValue([
      {
        id: 1,
        unidadId: 2,
        unidad: { id: 2, nombre: 'Rama Scout', tipo: 'SECCION_RAMA' },
        cicloAnio: 2026,
        titulo: 'Ciclo 1',
        objetivo: 'Campamento de otoño',
        marcoSimbolico: null,
        fechaInicio: new Date('2026-04-01T00:00:00Z'),
        fechaFin: new Date('2026-04-30T00:00:00Z'),
        estado: EstadoCicloPrograma.ACTIVO,
        creadoPor: null,
        reuniones: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const lista = await service.listarCiclos({ tipo: 'GLOBAL' }, jefaturaPura, {});
    expect(lista).toHaveLength(1);
    expect(lista[0].puedeEditar).toBe(false);

    prisma.cicloPrograma.findUnique.mockResolvedValue({
      id: 1,
      unidadId: 2,
      cicloAnio: 2026,
      titulo: 'Ciclo 1',
      objetivo: 'Obj',
      marcoSimbolico: null,
      fechaInicio: new Date('2026-04-01T00:00:00Z'),
      fechaFin: new Date('2026-04-30T00:00:00Z'),
      estado: EstadoCicloPrograma.ACTIVO,
    });

    await expect(
      service.crearCiclo(jefaturaPura, {
        unidadId: 2,
        cicloAnio: 2026,
        titulo: 'Intento Jefatura',
        objetivo: 'No permitido',
        fechaInicio: '2026-04-01',
        fechaFin: '2026-04-30',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.actualizarCiclo(jefaturaPura, 1, { titulo: 'Editado' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Doble rol (Jefatura + Educador en unidad 2) edita unidad 2 pero solo lee unidad 3', () => {
    const { service } = crearMocks();
    expect(service.puedeEditarUnidad(dobleRol, 2)).toBe(true);
    expect(service.puedeEditarUnidad(dobleRol, 3)).toBe(false);
  });

  it('Educador de rama crea ciclo con generación automática de sábados y queda bloqueado en otra sección', async () => {
    const { prisma, service } = crearMocks();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 2, activa: true });
    prisma.cicloPrograma.create.mockImplementation(async ({ data }: any) => ({
      ...data,
      id: 99,
      _count: { reuniones: data.reuniones.createMany.data.length },
    }));

    const creado = await service.crearCiclo(educadorScout, {
      unidadId: 2,
      cicloAnio: 2026,
      titulo: 'Exploración de otoño',
      objetivo: 'Trabajar campismo',
      fechaInicio: '2026-04-01',
      fechaFin: '2026-04-30',
      generarSabados: true,
    });

    expect(creado.reunionesGeneradas).toBe(4);
    expect(prisma.cicloPrograma.create).toHaveBeenCalledTimes(1);

    await expect(
      service.listarCiclos({ tipo: 'UNIDAD', unidadIds: [2] }, educadorScout, { unidadId: 3 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('obtenerCalendarioPropio devuelve ciclos y reuniones propias sin tocar el calendario general', async () => {
    const { prisma, service } = crearMocks();
    prisma.cicloPrograma.findMany.mockResolvedValue([
      {
        id: 1,
        titulo: 'Ciclo Otoño',
        estado: EstadoCicloPrograma.ACTIVO,
        fechaInicio: new Date('2026-04-01T00:00:00Z'),
        fechaFin: new Date('2026-04-30T00:00:00Z'),
        marcoSimbolico: 'Bosque',
        reuniones: [
          {
            id: 50,
            fecha: new Date('2026-04-04T00:00:00Z'),
            horaInicio: '14:30',
            horaFin: '18:00',
            titulo: 'Gran juego',
            estado: EstadoPlanReunion.PLANIFICADA,
            lugar: 'Sede',
            objetivoReunion: 'Integrar',
            materialesTraerFamilias: 'Agua',
            bloques: [
              { id: 1, duracionMinutos: 30 },
              { id: 2, duracionMinutos: 60 },
            ],
          },
        ],
      },
    ]);

    const resJef = await service.obtenerCalendarioPropio({ tipo: 'GLOBAL' }, jefaturaPura, 2, 2026);
    expect(resJef.puedeEditar).toBe(false);
    expect(resJef.ciclos).toHaveLength(1);
    expect(resJef.reuniones).toHaveLength(1);
    expect(resJef.reuniones[0].duracionTotalMinutos).toBe(90);
    expect(resJef.reuniones[0].bloquesCount).toBe(2);
    expect(prisma.actividadCalendario.create).not.toHaveBeenCalled();

    await expect(
      service.obtenerCalendarioPropio({ tipo: 'UNIDAD', unidadIds: [2] }, educadorScout, 3, 2026),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Mandar bloque a Inventario respeta ámbito GRUPO (null) vs SECCION (unidadId)', async () => {
    const { prisma, service } = crearMocks();
    prisma.actividadPlanReunion.findUnique.mockResolvedValue({
      id: 12,
      elementoInventario: { id: 5, nombre: 'Sogas', unidadId: 2, estado: 'EN_REPARACION' },
      planReunion: {
        id: 50,
        fecha: new Date('2026-04-04T00:00:00Z'),
        titulo: 'Taller de nudos',
        cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo Otoño' },
      },
    });
    prisma.necesidadInventario.create.mockImplementation(async ({ data }: any) => ({ id: 1, ...data }));

    await service.mandarBloqueAInventario(educadorScout, 12, {
      ambito: 'GRUPO',
      tipo: TipoNecesidadInventario.COMPRAR,
      titulo: 'Sogas de sisal',
      cantidad: 3,
      prioridad: PrioridadNecesidadInventario.ALTA,
    });
    expect(prisma.necesidadInventario.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ unidadId: null, elementoId: null }),
      }),
    );

    await service.mandarBloqueAInventario(educadorScout, 12, {
      ambito: 'SECCION',
      tipo: TipoNecesidadInventario.ARREGLAR,
      titulo: 'Sogas deshilachadas',
      cantidad: 2,
      prioridad: PrioridadNecesidadInventario.MEDIA,
    });
    expect(prisma.necesidadInventario.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ unidadId: 2, elementoId: 5 }),
      }),
    );
  });

  it('Avisar familias desde reunión delega en AvisosService con la unidad del ciclo', async () => {
    const { prisma, avisos, service } = crearMocks();
    prisma.planReunion.findUnique.mockResolvedValue({
      id: 50,
      cicloProgramaId: 1,
      fecha: new Date('2026-04-04T00:00:00Z'),
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: 'Salida al parque',
      cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo Otoño', cicloAnio: 2026 },
      actividadCalendario: null,
    });
    avisos.crear.mockResolvedValue({ id: 33, totalDestinatarios: 20 });

    const res = await service.avisarFamiliasReunion(educadorScout, 50, {
      destinatarioTipo: 'TODOS',
      titulo: 'Recordatorio sábado',
      mensaje: 'Traer agua y gorra',
      enviarPush: true,
    });
    expect(res.totalDestinatarios).toBe(20);
    expect(avisos.crear).toHaveBeenCalledWith(
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: educadorScout.sub },
      educadorScout,
      expect.objectContaining({ unidadId: 2, titulo: 'Recordatorio sábado' }),
    );
  });

  it('Bloquear creación de bloque de tipo inválido no aplica; valida Jefatura sin editar bloque', async () => {
    const { prisma, service } = crearMocks();
    prisma.planReunion.findUnique.mockResolvedValue({
      id: 50,
      cicloProgramaId: 1,
      fecha: new Date('2026-04-04T00:00:00Z'),
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: 'Reunión',
      cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo', cicloAnio: 2026 },
      actividadCalendario: null,
    });

    await expect(
      service.crearBloque(jefaturaPura, 50, {
        tipo: TipoBloquePrograma.JUEGO,
        titulo: 'Juego',
        duracionMinutos: 30,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Permite crear tipos de actividad personalizados en su sección y bloquea a Jefatura', async () => {
    const { prisma, service } = crearMocks();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 2, activa: true });
    prisma.tipoActividadPrograma.findFirst.mockResolvedValue(null);
    prisma.tipoActividadPrograma.create.mockResolvedValue({
      id: 7,
      unidadId: 2,
      nombre: 'Fogón nocturno',
      color: 'amber',
    });

    const creado = await service.crearTipoActividad(educadorScout, 2, {
      nombre: 'Fogón nocturno',
      color: 'amber',
    });
    expect(creado.nombre).toBe('Fogón nocturno');

    await expect(
      service.crearTipoActividad(jefaturaPura, 2, { nombre: 'Otro', color: 'sky' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('Crea bloque con múltiples educadores organizadores y tipo personalizado', async () => {
    const { prisma, service } = crearMocks();
    prisma.planReunion.findUnique.mockResolvedValue({
      id: 50,
      cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo', cicloAnio: 2026 },
      actividadCalendario: null,
    });
    prisma.tipoActividadPrograma.findFirst.mockResolvedValue({ id: 7 });
    prisma.usuario.findMany.mockResolvedValue([{ id: 11 }, { id: 12 }]);
    prisma.actividadPlanReunion.findFirst.mockResolvedValue({ orden: 1 });
    prisma.actividadPlanReunion.create.mockImplementation(async ({ data }: any) => ({
      ...data,
      id: 88,
      tipoPersonalizado: { id: 7, nombre: 'Fogón nocturno', color: 'amber' },
      responsables: [
        { usuario: { id: 11, nombre: 'Ana', apellido: 'Paz' } },
        { usuario: { id: 12, nombre: 'Luis', apellido: 'Ríos' } },
      ],
    }));

    const res = await service.crearBloque(educadorScout, 50, {
      tipo: TipoBloquePrograma.OTRO,
      tipoPersonalizadoId: 7,
      titulo: 'Fogón de cierre',
      duracionMinutos: 45,
      responsablesIds: [11, 12],
    });

    expect(res.responsables).toHaveLength(2);
    expect(res.tipoPersonalizado?.nombre).toBe('Fogón nocturno');
    expect(prisma.actividadPlanReunion.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          responsableId: 11,
          tipoPersonalizadoId: 7,
          responsables: {
            createMany: {
              data: [{ usuarioId: 11 }, { usuarioId: 12 }],
              skipDuplicates: true,
            },
          },
        }),
      }),
    );
  });

  it('Duplicar bloque desplaza el orden posterior y conserva responsables y tipo personalizado', async () => {
    const { prisma, service } = crearMocks();
    prisma.actividadPlanReunion.findUnique.mockResolvedValue({
      id: 10,
      planReunionId: 50,
      orden: 1,
      tipo: TipoBloquePrograma.JUEGO,
      tipoPersonalizadoId: 7,
      titulo: 'Búsqueda del tesoro',
      descripcion: 'Con pistas',
      duracionMinutos: 40,
      responsableId: 11,
      responsables: [{ usuarioId: 11 }, { usuarioId: 12 }],
      encargadosTexto: null,
      materialesTexto: 'Brújulas',
      elementoInventarioId: null,
      recursoBibliotecaId: null,
      hitoProgresionId: null,
      planReunion: {
        id: 50,
        fecha: new Date('2026-04-04T00:00:00Z'),
        titulo: 'Reunión',
        cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo' },
      },
    });
    prisma.actividadPlanReunion.updateMany.mockResolvedValue({ count: 2 });
    prisma.actividadPlanReunion.create.mockImplementation(async ({ data }: any) => ({
      ...data,
      id: 99,
      responsables: [
        { usuario: { id: 11, nombre: 'Ana', apellido: 'Paz' } },
        { usuario: { id: 12, nombre: 'Luis', apellido: 'Ríos' } },
      ],
    }));

    const copia = await service.duplicarBloque(educadorScout, 10);
    expect(copia.orden).toBe(2);
    expect(copia.titulo).toContain('(copia)');
    expect(copia.responsables).toHaveLength(2);
    expect(prisma.actividadPlanReunion.updateMany).toHaveBeenCalledWith({
      where: { planReunionId: 50, orden: { gt: 1 } },
      data: { orden: { increment: 1 } },
    });
  });

  it('Cargar plantilla base agrega 6 bloques estándar y copiar bloques clona desde otra reunión', async () => {
    const { prisma, service } = crearMocks();
    prisma.planReunion.findUnique
      .mockResolvedValueOnce({
        id: 50,
        cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo', cicloAnio: 2026 },
        actividadCalendario: null,
      })
      .mockResolvedValueOnce({
        id: 51,
        cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo', cicloAnio: 2026 },
        actividadCalendario: null,
      })
      .mockResolvedValueOnce({
        id: 50,
        cicloPrograma: { id: 1, unidadId: 2 },
        bloques: [
          {
            tipo: TipoBloquePrograma.APERTURA,
            tipoPersonalizadoId: null,
            titulo: 'Izamiento',
            descripcion: null,
            duracionMinutos: 15,
            responsableId: 11,
            responsables: [{ usuarioId: 11 }],
            encargadosTexto: null,
            materialesTexto: null,
            elementoInventarioId: null,
            recursoBibliotecaId: null,
            hitoProgresionId: null,
          },
        ],
      });
    prisma.actividadPlanReunion.findFirst.mockResolvedValue(null);
    prisma.actividadPlanReunion.createMany.mockResolvedValue({ count: 6 });
    prisma.actividadPlanReunion.create.mockResolvedValue({ id: 200 });

    const base = await service.cargarPlantillaBaseReunion(educadorScout, 50);
    expect(base.agregadas).toBe(6);

    const copied = await service.copiarBloquesDesdeReunion(educadorScout, 51, 50);
    expect(copied.copiadas).toBe(1);
  });

  it('crearCiclo hereda títulos existentes de Asistencia y deja en null los sábados sin nombre', async () => {
    const { prisma, service } = crearMocks();
    prisma.unidadOrganizativa.findUnique.mockResolvedValue({ id: 2, activa: true });
    prisma.reunionAsistencia.findMany.mockResolvedValue([
      { fecha: new Date('2026-04-04T00:00:00.000Z'), titulo: 'Inicio de año' },
    ]);
    prisma.cicloPrograma.create.mockImplementation(async ({ data }: any) => ({
      ...data,
      id: 101,
      _count: { reuniones: data.reuniones.createMany.data.length },
    }));

    await service.crearCiclo(educadorScout, {
      unidadId: 2,
      cicloAnio: 2026,
      titulo: 'Ciclo Abril',
      objetivo: 'Comenzar actividades',
      fechaInicio: '2026-04-01',
      fechaFin: '2026-04-30',
      generarSabados: true,
    });

    const dataArg = prisma.cicloPrograma.create.mock.calls[0][0].data;
    expect(dataArg.reuniones.createMany.data).toEqual([
      expect.objectContaining({ fecha: new Date('2026-04-04T00:00:00.000Z'), titulo: 'Inicio de año' }),
      expect.objectContaining({ fecha: new Date('2026-04-11T00:00:00.000Z'), titulo: null }),
      expect.objectContaining({ fecha: new Date('2026-04-18T00:00:00.000Z'), titulo: null }),
      expect.objectContaining({ fecha: new Date('2026-04-25T00:00:00.000Z'), titulo: null }),
    ]);
  });

  it('crearReunion sincroniza título hacia Asistencia y hereda de Asistencia si se omite', async () => {
    const { prisma, service } = crearMocks();
    prisma.cicloPrograma.findUnique.mockResolvedValue({
      id: 1,
      unidadId: 2,
      cicloAnio: 2026,
      titulo: 'Ciclo',
      objetivo: 'Obj',
      marcoSimbolico: null,
      fechaInicio: new Date('2026-04-01T00:00:00.000Z'),
      fechaFin: new Date('2026-04-30T00:00:00.000Z'),
      estado: EstadoCicloPrograma.ACTIVO,
    });
    prisma.planReunion.findFirst.mockResolvedValue(null);
    prisma.planReunion.findMany.mockResolvedValue([]);
    prisma.planReunion.updateMany.mockResolvedValue({ count: 0 });
    prisma.reunionAsistencia.updateMany.mockResolvedValue({ count: 1 });
    prisma.planReunion.create.mockImplementation(async ({ data }: any) => ({
      id: 60,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    // Con título explícito: sincroniza hacia Asistencia y planes hermanos
    await service.crearReunion(educadorScout, 1, {
      fecha: '2026-04-04',
      titulo: 'Día de campismo',
    });
    expect(prisma.reunionAsistencia.updateMany).toHaveBeenCalledWith({
      where: { unidadId: 2, fecha: new Date('2026-04-04T00:00:00.000Z') },
      data: { titulo: 'Día de campismo' },
    });
    expect(prisma.planReunion.updateMany).toHaveBeenCalledWith({
      where: {
        fecha: new Date('2026-04-04T00:00:00.000Z'),
        cicloPrograma: { unidadId: 2 },
        id: { not: 60 },
      },
      data: { titulo: 'Día de campismo' },
    });

    // Sin título explícito: hereda el de Asistencia sin pisarlo
    prisma.reunionAsistencia.updateMany.mockClear();
    prisma.reunionAsistencia.findMany.mockResolvedValue([
      { fecha: new Date('2026-04-11T00:00:00.000Z'), titulo: 'Ya en Asistencia' },
    ]);
    const creadaSinTitulo = await service.crearReunion(educadorScout, 1, {
      fecha: '2026-04-11',
      titulo: null,
    });
    expect(creadaSinTitulo.titulo).toBe('Ya en Asistencia');
    expect(prisma.reunionAsistencia.updateMany).not.toHaveBeenCalled();
  });

  it('actualizarReunion sincroniza renombrado y borrado (null) hacia Asistencia y planes hermanos', async () => {
    const { prisma, service } = crearMocks();
    const fecha = new Date('2026-04-04T00:00:00.000Z');
    prisma.planReunion.findUnique.mockResolvedValue({
      id: 50,
      cicloProgramaId: 1,
      fecha,
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: 'Nombre viejo',
      cicloPrograma: { id: 1, unidadId: 2, titulo: 'Ciclo', cicloAnio: 2026 },
      actividadCalendario: null,
    });
    prisma.planReunion.update.mockImplementation(async ({ data }: any) => ({
      id: 50,
      cicloProgramaId: 1,
      fecha,
      horaInicio: '14:30',
      horaFin: '18:00',
      titulo: data.titulo,
      estado: EstadoPlanReunion.PLANIFICADA,
      bloques: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    }));
    prisma.planReunion.updateMany.mockResolvedValue({ count: 1 });
    prisma.reunionAsistencia.updateMany.mockResolvedValue({ count: 1 });
    prisma.reunionAsistencia.deleteMany.mockResolvedValue({ count: 1 });

    // Renombrar
    await service.actualizarReunion(educadorScout, 50, { titulo: 'Nombre nuevo' });
    expect(prisma.reunionAsistencia.updateMany).toHaveBeenCalledWith({
      where: { unidadId: 2, fecha },
      data: { titulo: 'Nombre nuevo' },
    });
    expect(prisma.planReunion.updateMany).toHaveBeenCalledWith({
      where: { fecha, cicloPrograma: { unidadId: 2 }, id: { not: 50 } },
      data: { titulo: 'Nombre nuevo' },
    });

    // Limpiar título (null)
    await service.actualizarReunion(educadorScout, 50, { titulo: null });
    expect(prisma.reunionAsistencia.deleteMany).toHaveBeenCalledWith({
      where: { unidadId: 2, fecha, registros: { none: {} } },
    });
    expect(prisma.reunionAsistencia.updateMany).toHaveBeenLastCalledWith({
      where: { unidadId: 2, fecha },
      data: { titulo: null },
    });
    expect(prisma.planReunion.updateMany).toHaveBeenLastCalledWith({
      where: { fecha, cicloPrograma: { unidadId: 2 }, id: { not: 50 } },
      data: { titulo: null },
    });
  });
});
