import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { EstadoProgresoMiembro, TipoUnidad } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { ProgresionService } from './progresion.service.js';

const protagonista: AuthUser = {
  sub: 50,
  dni: '45111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 2,
      unidadNombre: 'Rama Scout',
      rol: 'Protagonista',
      tipoMiembro: 'PROTAGONISTA',
      alcance: 'PROPIO',
      permisos: ['progresion.ver'],
    },
  ],
};

const educadorScout: AuthUser = {
  sub: 20,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [
    {
      unidadId: 2,
      unidadNombre: 'Rama Scout',
      rol: 'Educador de Rama',
      tipoMiembro: 'EDUCADOR',
      alcance: 'UNIDAD',
      permisos: ['padron.ver', 'progresion.ver', 'progresion.editar'],
    },
  ],
};

describe('ProgresionService', () => {
  const crearPrisma = () => ({
    rama: { findMany: vi.fn(), findUnique: vi.fn() },
    unidadOrganizativa: { findFirst: vi.fn(), findMany: vi.fn() },
    asignacionMiembro: { findMany: vi.fn() },
    etapaProgresion: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    hitoProgresion: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    usuario: { findUnique: vi.fn(), findMany: vi.fn() },
    progresoMiembro: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    cartaExploracionMiembro: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    progresoDesafioCarta: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    accionPropiaCarta: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    planPersonalRover: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn(),
    },
    metaPlanPersonal: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    experienciaRamaMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    insigniaMiembro: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(),
  });

  it('conserva el historial de progresión de una rama anterior tras un pase y calcula porcentajes', async () => {
    const prisma = crearPrisma();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Sofía',
      apellido: 'Alvarez',
      tipoMiembro: 'PROTAGONISTA',
      asignaciones: [
        {
          unidadId: 2,
          unidad: {
            id: 2,
            nombre: 'Rama Scout',
            tipo: TipoUnidad.SECCION_RAMA,
            ramaId: 2,
            rama: { id: 2, nombre: 'Scout', ordenProgresion: 2 },
          },
        },
      ],
    });
    // Tiene 1 logro histórico en Lobatos (ramaId 1) y 1 logro actual en Scout (ramaId 2)
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([
      {
        hitoId: 10,
        estado: EstadoProgresoMiembro.LOGRADO,
        fechaLogro: new Date('2025-11-10T00:00:00.000Z'),
        observaciones: 'Gran recorrido en Manada',
        validadoPor: { id: 15, nombre: 'Akela', apellido: 'López' },
        hito: { id: 10, etapa: { ramaId: 1 } },
      },
      {
        hitoId: 20,
        estado: EstadoProgresoMiembro.LOGRADO,
        fechaLogro: new Date('2026-05-02T00:00:00.000Z'),
        observaciones: null,
        validadoPor: { id: 20, nombre: 'Juan', apellido: 'Pérez' },
        hito: { id: 20, etapa: { ramaId: 2 } },
      },
    ]);
    prisma.rama.findMany.mockResolvedValueOnce([
      {
        id: 2,
        nombre: 'Scout',
        ordenProgresion: 2,
        etapasProgresion: [
          {
            id: 200,
            nombre: 'Pista',
            descripcion: null,
            orden: 1,
            color: null,
            activa: true,
            hitos: [
              { id: 20, titulo: 'Promesa Scout', areaCrecimiento: 'Carácter', descripcion: null, orden: 1, activo: true },
              { id: 21, titulo: 'Nudos básicos', areaCrecimiento: 'Corporalidad', descripcion: null, orden: 2, activo: true },
            ],
          },
        ],
      },
      {
        id: 1,
        nombre: 'Lobatos',
        ordenProgresion: 1,
        etapasProgresion: [
          {
            id: 100,
            nombre: 'Cazador',
            descripcion: null,
            orden: 4,
            color: null,
            activa: true,
            hitos: [
              { id: 10, titulo: 'Liderazgo en seisena', areaCrecimiento: 'Carácter', descripcion: null, orden: 1, activo: true },
            ],
          },
        ],
      },
    ]);

    const service = new ProgresionService(prisma as any);
    const res = await service.obtenerProgresoMiembro(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
    );

    expect(res.puedeEditar).toBe(false);
    expect(res.ramaActual?.nombre).toBe('Scout');
    expect(res.resumenActual).toEqual({
      totalHitos: 2,
      logrados: 1,
      enProgreso: 0,
      porcentaje: 50,
    });
    expect(res.ramas).toHaveLength(2);
    expect(res.ramas[0].esActual).toBe(true);
    expect(res.ramas[1].ramaNombre).toBe('Lobatos');
    expect(res.ramas[1].porcentaje).toBe(100);
  });

  it('un educador de unidad solo puede editar los hitos de su rama en el recorrido del miembro', async () => {
    const prisma = crearPrisma();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Lu',
      apellido: 'Scout',
      tipoMiembro: 'PROTAGONISTA',
      asignaciones: [
        {
          esPrincipal: true,
          unidadId: 2,
          rol: { tipoMiembro: 'PROTAGONISTA' },
          unidad: {
            id: 2,
            nombre: 'Rama Scout',
            tipo: TipoUnidad.SECCION_RAMA,
            ramaId: 2,
            rama: { id: 2, nombre: 'Scout', ordenProgresion: 2 },
          },
        },
      ],
    });
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([]);
    prisma.rama.findMany.mockResolvedValueOnce([
      { id: 2, nombre: 'Scout', ordenProgresion: 2, etapasProgresion: [] },
      { id: 1, nombre: 'Lobatos', ordenProgresion: 1, etapasProgresion: [] },
    ]);
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([{ ramaId: 2 }]);

    const res = await new ProgresionService(prisma as any).obtenerProgresoMiembro(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
    );
    expect(res.puedeEditar).toBe(true);
    expect(res.ramas.map((r) => [r.ramaId, r.puedeEditar])).toEqual([
      [2, true],
      [1, false],
    ]);
  });

  it('impide a un protagonista ver o editar el progreso de otro miembro y restringe educadores a su unidad', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);

    // Protagonista intentando ver el progreso de usuario #99 -> 403
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 99,
      nombre: 'Otro',
      apellido: 'Scout',
      tipoMiembro: 'PROTAGONISTA',
      asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Scout', tipo: TipoUnidad.SECCION_RAMA, ramaId: 2, rama: null } }],
    });
    await expect(
      service.obtenerProgresoMiembro(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 99),
    ).rejects.toThrow(ForbiddenException);

    // Protagonista intentando marcar su propio hito -> 403
    await expect(
      service.actualizarProgresoMiembro(
        protagonista,
        { tipo: 'PROPIO', usuarioId: 50 },
        50,
        20,
        { estado: 'LOGRADO' },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Educador de unidad 2 intentando editar miembro de unidad 1 -> 403
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 70,
      asignaciones: [{ unidadId: 1 }],
    });
    prisma.hitoProgresion.findUnique.mockResolvedValueOnce({ id: 20, activo: true });
    await expect(
      service.actualizarProgresoMiembro(
        educadorScout,
        { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
        70,
        20,
        { estado: 'LOGRADO' },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('educador puede marcar un hito como LOGRADO o revertirlo a PENDIENTE (eliminando registro)', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);

    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.hitoProgresion.findUnique.mockResolvedValue({ id: 20, activo: true });
    prisma.progresoMiembro.upsert.mockResolvedValueOnce({
      id: 1,
      usuarioId: 50,
      hitoId: 20,
      estado: EstadoProgresoMiembro.LOGRADO,
      fechaLogro: new Date('2026-06-15T00:00:00.000Z'),
      observaciones: 'Excelente',
      validadoPor: { id: 20, nombre: 'Juan', apellido: 'Pérez' },
    });

    const logrado = await service.actualizarProgresoMiembro(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      20,
      { estado: 'LOGRADO', fechaLogro: '2026-06-15', observaciones: 'Excelente' },
    );
    expect(logrado.estado).toBe('LOGRADO');
    expect(logrado.fechaLogro).toBe('2026-06-15');

    const revertido = await service.actualizarProgresoMiembro(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      20,
      { estado: 'PENDIENTE' },
    );
    expect(revertido.estado).toBe('PENDIENTE');
    expect(prisma.progresoMiembro.deleteMany).toHaveBeenCalledWith({
      where: { usuarioId: 50, hitoId: 20 },
    });
  });

  it('impide a educador de unidad crear etapas para otra rama', async () => {
    const prisma = crearPrisma();
    prisma.unidadOrganizativa.findFirst.mockResolvedValueOnce(null);
    const service = new ProgresionService(prisma as any);

    await expect(
      service.crearEtapa(
        { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
        { ramaId: 1, nombre: 'Etapa ajena', orden: 1 },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  // ---------------- Cartas de Exploración (Rama Scout) ----------------

  it('protagonista puede elegir carta, guardar notas y autoevaluar sus propios desafíos, pero no validarlos ni tocar otro miembro', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);

    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.cartaExploracionMiembro.findUnique.mockResolvedValueOnce(null);
    prisma.cartaExploracionMiembro.upsert.mockResolvedValueOnce({
      cartaNumero: 1,
      elegida: true,
      notas: 'Armé el lavabo en campamento',
      updatedAt: new Date('2026-12-01T15:00:00.000Z'),
    });

    const carta = await service.actualizarCartaMiembro(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      1,
      { elegida: true, notas: 'Armé el lavabo en campamento' },
    );
    expect(carta.elegida).toBe(true);
    expect(carta.notas).toBe('Armé el lavabo en campamento');

    // Autoevaluación propia permitida
    prisma.progresoDesafioCarta.findUnique.mockResolvedValueOnce(null);
    prisma.progresoDesafioCarta.upsert.mockResolvedValueOnce({
      cartaNumero: 1,
      desafioCodigo: '01-r1',
      cumplidoPorMiembro: true,
      fechaCumplido: new Date('2026-12-01T00:00:00.000Z'),
      validadoPor: null,
      fechaValidacion: null,
    });

    const desafio = await service.actualizarDesafioCarta(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      1,
      '01-r1',
      { cumplido: true },
    );
    expect(desafio.cumplidoPorMiembro).toBe(true);
    expect(desafio.validadoPor).toBeNull();

    // Protagonista no puede autovalidarse como educador
    await expect(
      service.actualizarDesafioCarta(
        protagonista,
        { tipo: 'PROPIO', usuarioId: 50 },
        50,
        1,
        '01-r1',
        { validado: true },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Protagonista no puede desmarcar un desafío ya validado por un educador
    prisma.progresoDesafioCarta.findUnique.mockResolvedValueOnce({
      cartaNumero: 1,
      desafioCodigo: '01-r1',
      cumplidoPorMiembro: true,
      fechaCumplido: new Date('2026-12-01T00:00:00.000Z'),
      validadoPorId: 20,
      fechaValidacion: new Date('2026-12-01T00:00:00.000Z'),
    });
    await expect(
      service.actualizarDesafioCarta(
        protagonista,
        { tipo: 'PROPIO', usuarioId: 50 },
        50,
        1,
        '01-r1',
        { cumplido: false },
      ),
    ).rejects.toThrow(ForbiddenException);

    // Protagonista no puede leer cartas de otro miembro
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 99,
      asignaciones: [{ unidadId: 2 }],
    });
    await expect(
      service.obtenerCartasMiembro(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 99),
    ).rejects.toThrow(ForbiddenException);
  });

  it('educador de unidad puede validar desafíos de un scout y rechaza códigos inválidos', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);

    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.progresoDesafioCarta.findUnique.mockResolvedValueOnce(null);
    prisma.progresoDesafioCarta.upsert.mockResolvedValueOnce({
      cartaNumero: 16,
      desafioCodigo: '16-e1',
      cumplidoPorMiembro: true,
      fechaCumplido: new Date('2026-12-01T00:00:00.000Z'),
      validadoPor: { id: 20, nombre: 'Juan', apellido: 'Pérez' },
      fechaValidacion: new Date('2026-12-01T00:00:00.000Z'),
    });

    const validado = await service.actualizarDesafioCarta(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      16,
      '16-e1',
      { validado: true },
    );
    expect(validado.cumplidoPorMiembro).toBe(true);
    expect(validado.validadoPor?.id).toBe(20);

    // Al desmarcar cumplido por el educador se elimina el registro
    prisma.progresoDesafioCarta.findUnique.mockResolvedValueOnce({
      cartaNumero: 16,
      desafioCodigo: '16-e1',
      cumplidoPorMiembro: true,
      validadoPorId: 20,
    });
    const desmarcado = await service.actualizarDesafioCarta(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      16,
      '16-e1',
      { cumplido: false },
    );
    expect(desmarcado.cumplidoPorMiembro).toBe(false);
    expect(desmarcado.validadoPor).toBeNull();
    expect(prisma.progresoDesafioCarta.deleteMany).toHaveBeenCalledWith({
      where: { usuarioId: 50, mazo: 'SCOUT', desafioCodigo: '16-e1' },
    });

    // Rechaza carta o desafío inexistente
    await expect(
      service.actualizarDesafioCarta(
        educadorScout,
        { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
        50,
        99,
        '99-r1',
        { cumplido: true },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('usuario con solo progresion.ver puede leer cartas de su alcance pero no modificarlas', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    const soloLectura: AuthUser = {
      sub: 30,
      dni: '20111222',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Educador Sin Rama',
          tipoMiembro: 'EDUCADOR',
          alcance: 'GLOBAL',
          permisos: ['padron.ver', 'progresion.ver'],
        },
      ],
    };

    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.cartaExploracionMiembro.findMany.mockResolvedValueOnce([]);
    prisma.progresoDesafioCarta.findMany.mockResolvedValueOnce([]);

    const res = await service.obtenerCartasMiembro(soloLectura, { tipo: 'GLOBAL' }, 50);
    expect(res.puedeEditar).toBe(false);
    expect(res.puedeValidar).toBe(false);

    await expect(
      service.actualizarCartaMiembro(soloLectura, { tipo: 'GLOBAL' }, 50, 1, { elegida: true }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('sin ver al miembro en el padrón no se ve su progresión, aunque progresion.ver sea global', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    const tesorero: AuthUser = {
      sub: 31,
      dni: '20111223',
      requiereCambioClave: false,
      asignaciones: [
        { unidadId: 1, unidadNombre: 'Jefatura', rol: 'Tesorero', alcance: 'GLOBAL', permisos: ['progresion.ver'] },
      ],
    };
    // Padrón solo de la Rama Scout (2) y progresión global por otro rol: un lobato (unidad 1) queda afuera.
    const educadorConOtroRol: AuthUser = {
      ...educadorScout,
      asignaciones: [
        { unidadId: 2, unidadNombre: 'Rama Scout', rol: 'x', alcance: 'UNIDAD', permisos: ['padron.ver'] },
        { unidadId: 1, unidadNombre: 'Jefatura', rol: 'y', alcance: 'GLOBAL', permisos: ['progresion.ver'] },
      ],
    };
    prisma.usuario.findUnique.mockResolvedValue({ id: 60, asignaciones: [{ unidadId: 1 }] });

    await expect(service.obtenerCartasMiembro(tesorero, { tipo: 'GLOBAL' }, 60)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      service.obtenerCartasMiembro(educadorConOtroRol, { tipo: 'GLOBAL' }, 60),
    ).rejects.toThrow(ForbiddenException);
    await expect(service.obtenerPanelRama(tesorero, { tipo: 'GLOBAL' }, {})).rejects.toThrow(
      ForbiddenException,
    );
  });

  // ---------------- Multi-mazo (Lobatos / Caminantes), Acciones Propias, Rover e Insignias ----------------

  it('valida códigos independientes por mazo (LOBATOS 47 rastros, CAMINANTES 49 fichas)', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });

    // Rastro 47 válido en LOBATOS, 48 inválido
    prisma.cartaExploracionMiembro.findUnique.mockResolvedValueOnce(null);
    prisma.cartaExploracionMiembro.upsert.mockResolvedValueOnce({
      cartaNumero: 47,
      elegida: true,
      notas: null,
      updatedAt: new Date('2026-12-02T10:00:00.000Z'),
    });
    const rastro = await service.actualizarCartaMiembro(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      47,
      { elegida: true },
      'LOBATOS',
    );
    expect(rastro.cartaNumero).toBe(47);
    await expect(
      service.actualizarCartaMiembro(
        protagonista,
        { tipo: 'PROPIO', usuarioId: 50 },
        50,
        48,
        { elegida: true },
        'LOBATOS',
      ),
    ).rejects.toThrow(BadRequestException);

    // Ficha 49 en CAMINANTES usa prefijo -sN y rechaza -r1
    prisma.progresoDesafioCarta.findUnique.mockResolvedValueOnce(null);
    prisma.progresoDesafioCarta.upsert.mockResolvedValueOnce({
      cartaNumero: 49,
      desafioCodigo: '49-s1',
      cumplidoPorMiembro: true,
      fechaCumplido: new Date('2026-12-02T00:00:00.000Z'),
      validadoPor: null,
      fechaValidacion: null,
    });
    const sug = await service.actualizarDesafioCarta(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      49,
      '49-s1',
      { cumplido: true },
      'CAMINANTES',
    );
    expect(sug.desafioCodigo).toBe('49-s1');

    await expect(
      service.actualizarDesafioCarta(
        protagonista,
        { tipo: 'PROPIO', usuarioId: 50 },
        50,
        49,
        '49-r1',
        { cumplido: true },
        'CAMINANTES',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('permite proponer acciones propias en fichas y protege validación de educador y cruce de usuarios', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });
    prisma.accionPropiaCarta.create.mockResolvedValueOnce({
      id: 10,
      cartaNumero: 12,
      texto: 'Organizar taller de RCP con bomberos',
      cumplidoPorMiembro: false,
      fechaCumplido: null,
      validadoPor: null,
      fechaValidacion: null,
    });

    const creada = await service.crearAccionPropiaCarta(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      12,
      { texto: 'Organizar taller de RCP con bomberos' },
      'CAMINANTES',
    );
    expect(creada.id).toBe(10);

    // Protagonista no puede validar su propia acción
    await expect(
      service.actualizarAccionPropiaCarta(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, 10, {
        validado: true,
      }),
    ).rejects.toThrow(ForbiddenException);

    // Protagonista no puede borrar acción ya validada por educador
    prisma.accionPropiaCarta.findUnique.mockResolvedValueOnce({
      id: 10,
      usuarioId: 50,
      validadoPorId: 20,
    });
    await expect(
      service.eliminarAccionPropiaCarta(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, 10),
    ).rejects.toThrow(ForbiddenException);
  });

  it('permite a un rover gestionar su Plan Personal y autoevaluar metas, reservando devolución y validación al educador', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    prisma.usuario.findUnique.mockResolvedValue({
      id: 50,
      asignaciones: [{ unidadId: 2 }],
    });

    prisma.metaPlanPersonal.findUnique.mockResolvedValueOnce({
      id: 7,
      usuarioId: 50,
      estado: 'EN_CURSO',
      fechaLogro: null,
      validadoPorId: null,
    });
    prisma.metaPlanPersonal.update.mockResolvedValueOnce({
      id: 7,
      ruta: 'sociabilidad',
      competenciaCodigo: 'soc-01',
      titulo: 'Promover reciclado en el barrio',
      acciones: 'Campaña mensual',
      plazo: '2026-12',
      recursos: 'Comunidad',
      estado: 'LOGRADA',
      autoevaluacion: 'Logramos sumar 15 familias',
      devolucionEducador: null,
      fechaLogro: new Date('2026-12-02T00:00:00.000Z'),
      validadoPor: null,
      updatedAt: new Date('2026-12-02T12:00:00.000Z'),
    });

    const auto = await service.actualizarMetaRover(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
      7,
      { estado: 'LOGRADA', autoevaluacion: 'Logramos sumar 15 familias' },
    );
    expect(auto.estado).toBe('LOGRADA');

    // Protagonista no puede escribir devolución del educador
    await expect(
      service.actualizarMetaRover(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, 7, {
        devolucionEducador: 'Excelente',
      }),
    ).rejects.toThrow(ForbiddenException);

    // Educador sí puede registrar insignias; protagonista no
    await expect(
      service.crearInsigniaMiembro(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, {
        tipo: 'PROMESA',
        nombre: 'Compromiso Rover',
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.insigniaMiembro.create.mockResolvedValueOnce({
      id: 3,
      ramaId: null,
      rama: null,
      tipo: 'MAXIMA',
      nombre: 'Insignia de Ciudadanía',
      area: null,
      fase: null,
      personaExperta: null,
      fechaEntrega: new Date('2026-12-02T00:00:00.000Z'),
      observaciones: 'Partida Rover',
      registradoPor: { id: 20, nombre: 'Juan', apellido: 'Pérez' },
    });
    const ins = await service.crearInsigniaMiembro(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      { tipo: 'MAXIMA', nombre: 'Insignia de Ciudadanía', fechaEntrega: '2026-12-02' },
    );
    expect(ins.nombre).toBe('Insignia de Ciudadanía');
  });

  it('obtenerPanelRama rechaza protagonistas y resume avance y pendientes de validar para educadores', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);

    await expect(
      service.obtenerPanelRama(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, {}),
    ).rejects.toThrow(ForbiddenException);

    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([
      { id: 2, nombre: 'Rama Scout Cura Brochero', ramaId: 2, rama: { id: 2, nombre: 'Scout', ordenProgresion: 2 } },
    ]);
    prisma.asignacionMiembro.findMany.mockResolvedValueOnce([
      {
        unidadId: 2,
        usuario: { id: 50, nombre: 'Sofía', apellido: 'Alvarez', dni: '45111222', tipoMiembro: 'PROTAGONISTA' },
        rol: { tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: 'PROPIO' },
      },
      {
        unidadId: 2,
        usuario: { id: 20, nombre: 'Juan', apellido: 'Pérez', dni: '30111222', tipoMiembro: 'EDUCADOR' },
        rol: { tipoMiembro: 'EDUCADOR', alcancePorDefecto: 'UNIDAD' },
      },
    ]);
    prisma.hitoProgresion.findMany.mockResolvedValueOnce([
      { id: 1, etapa: { ramaId: 2 } },
      { id: 2, etapa: { ramaId: 2 } },
    ]);
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([
      { usuarioId: 50, hito: { etapa: { ramaId: 2 } } },
    ]);
    prisma.cartaExploracionMiembro.findMany.mockResolvedValueOnce([
      { usuarioId: 50, mazo: 'SCOUT' },
      { usuarioId: 50, mazo: 'SCOUT' },
    ]);
    prisma.progresoDesafioCarta.findMany.mockResolvedValueOnce([
      { usuarioId: 50, mazo: 'SCOUT', validadoPorId: null },
      { usuarioId: 50, mazo: 'SCOUT', validadoPorId: 20 },
    ]);
    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([{ usuarioId: 50 }]);

    const panel = await service.obtenerPanelRama(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      {},
    );

    expect(panel.unidades).toHaveLength(1);
    expect(panel.miembros).toHaveLength(1);
    expect(panel.miembros[0]).toMatchObject({
      usuarioId: 50,
      hitosTotal: 2,
      hitosLogrados: 1,
      porcentajeHitos: 50,
      cartasElegidas: 2,
      desafiosCumplidos: 2,
      desafiosValidados: 1,
      pendientesValidar: 1,
      insigniasTotal: 1,
    });
  });

  it('felicita al miembro cuando otro registra un hito logrado (una vez) o una insignia', async () => {
    const prisma = crearPrisma();
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue({}) };
    const service = new ProgresionService(prisma as any, avisos as any);
    const alcance = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    prisma.usuario.findUnique.mockResolvedValue({ id: 50, asignaciones: [{ unidadId: 2 }] });
    prisma.hitoProgresion.findUnique.mockResolvedValue({ id: 20, activo: true, titulo: 'Armar una carpa' });
    prisma.progresoMiembro.upsert.mockResolvedValue({
      id: 1,
      usuarioId: 50,
      hitoId: 20,
      estado: EstadoProgresoMiembro.LOGRADO,
      fechaLogro: new Date('2026-06-15T00:00:00.000Z'),
      observaciones: null,
      validadoPor: null,
    });

    prisma.progresoMiembro.findUnique.mockResolvedValueOnce({ estado: EstadoProgresoMiembro.EN_PROGRESO });
    await service.actualizarProgresoMiembro(educadorScout, alcance, 50, 20, { estado: 'LOGRADO' });
    expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);
    expect(avisos.crearDelSistema).toHaveBeenCalledWith(
      expect.objectContaining({ usuariosIds: [50], titulo: '¡Lograste un objetivo! Armar una carpa' }),
    );

    // Volver a guardarlo como logrado (p. ej. para cambiar la fecha) no repite el aviso.
    prisma.progresoMiembro.findUnique.mockResolvedValueOnce({ estado: EstadoProgresoMiembro.LOGRADO });
    await service.actualizarProgresoMiembro(educadorScout, alcance, 50, 20, { estado: 'LOGRADO' });
    expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);

    prisma.insigniaMiembro.create.mockResolvedValueOnce({
      id: 3,
      ramaId: null,
      rama: null,
      tipo: 'ESPECIALIDAD',
      nombre: 'Primeros auxilios',
      area: null,
      fase: null,
      personaExperta: null,
      fechaEntrega: null,
      observaciones: null,
      registradoPor: null,
    });
    await service.crearInsigniaMiembro(educadorScout, alcance, 50, { tipo: 'ESPECIALIDAD', nombre: 'Primeros auxilios' });
    expect(avisos.crearDelSistema).toHaveBeenLastCalledWith(
      expect.objectContaining({ usuariosIds: [50], titulo: '¡Nueva insignia! Primeros auxilios' }),
    );
  });

  it('el panel solo cuenta logros de hitos activos, para no pasar de 100%', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    prisma.unidadOrganizativa.findMany.mockResolvedValueOnce([
      { id: 2, nombre: 'Scout', ramaId: 2, rama: { id: 2, nombre: 'Scout', ordenProgresion: 2 } },
    ]);
    prisma.asignacionMiembro.findMany.mockResolvedValueOnce([
      {
        unidadId: 2,
        usuario: { id: 50, nombre: 'Sofía', apellido: 'Alvarez', dni: '45111222', tipoMiembro: 'PROTAGONISTA' },
        rol: { tipoMiembro: 'PROTAGONISTA', alcancePorDefecto: 'PROPIO' },
      },
    ]);
    prisma.hitoProgresion.findMany.mockResolvedValueOnce([{ id: 1, etapa: { ramaId: 2 } }]);
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([]);
    prisma.cartaExploracionMiembro.findMany.mockResolvedValueOnce([]);
    prisma.progresoDesafioCarta.findMany.mockResolvedValueOnce([]);
    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([]);

    await service.obtenerPanelRama(educadorScout, { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 }, {});

    expect(prisma.progresoMiembro.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ hito: { activo: true, etapa: { activa: true } } }),
      }),
    );
  });

  it('un protagonista no edita metas ni experiencias ya validadas, y sacar una meta de LOGRADA borra la validación', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    prisma.usuario.findUnique.mockResolvedValue({ id: 50, asignaciones: [{ unidadId: 2 }] });

    prisma.metaPlanPersonal.findUnique.mockResolvedValueOnce({
      id: 7,
      usuarioId: 50,
      estado: 'LOGRADA',
      fechaLogro: new Date('2026-11-01T00:00:00.000Z'),
      validadoPorId: 20,
    });
    await expect(
      service.actualizarMetaRover(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, 7, {
        titulo: 'Otra meta',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.metaPlanPersonal.update).not.toHaveBeenCalled();

    prisma.experienciaRamaMiembro.findUnique.mockResolvedValueOnce({ id: 9, usuarioId: 50, validadoPorId: 20 });
    await expect(
      service.actualizarExperienciaRama(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, 9, {
        notas: 'cambio',
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.experienciaRamaMiembro.update).not.toHaveBeenCalled();

    prisma.metaPlanPersonal.findUnique.mockResolvedValueOnce({
      id: 7,
      usuarioId: 50,
      estado: 'LOGRADA',
      fechaLogro: new Date('2026-11-01T00:00:00.000Z'),
      validadoPorId: 20,
    });
    prisma.metaPlanPersonal.update.mockResolvedValueOnce({
      id: 7,
      titulo: 'Meta',
      estado: 'EN_CURSO',
      fechaLogro: null,
      validadoPor: null,
      updatedAt: new Date('2026-12-02T12:00:00.000Z'),
    });
    await service.actualizarMetaRover(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      50,
      7,
      { estado: 'EN_CURSO' },
    );
    expect(prisma.metaPlanPersonal.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ estado: 'EN_CURSO', validadoPorId: null, fechaLogro: null }),
      }),
    );
  });

  it('nadie se valida a sí mismo y el rover no fija su etapa ni las fechas ceremoniales', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    const alcanceEdu = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    // El educador sobre su propio perfil: puede editar, pero no darse una insignia.
    prisma.usuario.findUnique.mockResolvedValue({ id: 20, asignaciones: [{ unidadId: 2 }] });
    await expect(
      service.crearInsigniaMiembro(educadorScout, alcanceEdu, 20, { tipo: 'PROMESA', nombre: 'Promesa' }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.insigniaMiembro.create).not.toHaveBeenCalled();

    prisma.usuario.findUnique.mockResolvedValue({ id: 50, asignaciones: [{ unidadId: 2 }] });
    prisma.planPersonalRover.upsert.mockResolvedValueOnce({
      visionFuturo: 'Ser docente',
      etapaActual: 'AMBIENTACION',
      fechaCompromisoRover: null,
      fechaReflexionRuta: null,
      fechaPartida: null,
      notasReflexion: null,
      updatedAt: new Date('2026-12-02T12:00:00.000Z'),
    });
    await service.actualizarPlanRover(protagonista, { tipo: 'PROPIO', usuarioId: 50 }, 50, {
      visionFuturo: 'Ser docente',
      etapaActual: 'PARTIDA',
      fechaPartida: '2026-12-01',
    } as any);
    const args = prisma.planPersonalRover.upsert.mock.calls[0][0];
    expect(args.update).not.toHaveProperty('etapaActual');
    expect(args.update).not.toHaveProperty('fechaPartida');
    expect(args.create.etapaActual).toBe('AMBIENTACION');
    expect(args.create.fechaPartida).toBeNull();
  });

  it('actualizarProgresoMiembro rechaza autovalidación, hitos de otra rama e hitos inactivos', async () => {
    const prisma = crearPrisma();
    const service = new ProgresionService(prisma as any);
    const alcanceEdu = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    await expect(
      service.actualizarProgresoMiembro(educadorScout, alcanceEdu, 20, 1, { estado: 'LOGRADO' }),
    ).rejects.toThrow(ForbiddenException);

    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, asignaciones: [{ unidadId: 2 }] });
    prisma.hitoProgresion.findUnique.mockResolvedValueOnce({
      id: 99,
      activo: true,
      titulo: 'Otro hito',
      etapa: { id: 9, ramaId: 1, activa: true },
    });
    prisma.unidadOrganizativa.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.actualizarProgresoMiembro(educadorScout, alcanceEdu, 50, 99, { estado: 'LOGRADO' }),
    ).rejects.toThrow(ForbiddenException);

    prisma.usuario.findUnique.mockResolvedValueOnce({ id: 50, asignaciones: [{ unidadId: 2 }] });
    prisma.hitoProgresion.findUnique.mockResolvedValueOnce({
      id: 100,
      activo: true,
      titulo: 'Hito etapa inactiva',
      etapa: { id: 10, ramaId: 2, activa: false },
    });
    prisma.unidadOrganizativa.findFirst.mockResolvedValueOnce({ id: 2 });
    await expect(
      service.actualizarProgresoMiembro(educadorScout, alcanceEdu, 50, 100, { estado: 'LOGRADO' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('obtenerProgresoMiembro conserva ramas anteriores con datos de mazos/rastros aunque no haya hitos en ProgresoMiembro', async () => {
    const prisma = crearPrisma();
    prisma.usuario.findUnique.mockResolvedValueOnce({
      id: 50,
      nombre: 'Leo',
      apellido: 'Scout',
      asignaciones: [
        {
          unidadId: 2,
          unidad: { id: 2, nombre: 'Unidad Scout', rama: { id: 2, nombre: 'Scout', ordenProgresion: 2 } },
        },
      ],
    });
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([]);
    prisma.cartaExploracionMiembro.findMany.mockResolvedValueOnce([{ mazo: 'LOBATOS' }]);
    prisma.rama.findMany
      .mockResolvedValueOnce([
        { id: 1, nombre: 'Lobatos' },
        { id: 2, nombre: 'Scout' },
      ])
      .mockResolvedValueOnce([
        { id: 2, nombre: 'Scout', ordenProgresion: 2, etapasProgresion: [] },
        { id: 1, nombre: 'Lobatos', ordenProgresion: 1, etapasProgresion: [] },
      ]);

    const service = new ProgresionService(prisma as any);
    const res = await service.obtenerProgresoMiembro(
      protagonista,
      { tipo: 'PROPIO', usuarioId: 50 },
      50,
    );

    expect(res.ramas.map((r: any) => r.ramaId)).toEqual([2, 1]);
  });

  it('obtenerPendientesDetalle excluye actor.sub y unifica desafíos, acciones propias y experiencias', async () => {
    const prisma = crearPrisma();
    const fecha1 = new Date('2026-12-10T10:00:00.000Z');
    const fecha2 = new Date('2026-12-12T10:00:00.000Z');
    prisma.usuario.findMany.mockResolvedValueOnce([
      {
        id: 50,
        nombre: 'Leo',
        apellido: 'Scout',
        asignaciones: [{ unidad: { id: 2, nombre: 'Unidad Scout', rama: { id: 2, nombre: 'Scout' } } }],
      },
    ]);
    prisma.progresoDesafioCarta.findMany.mockResolvedValueOnce([
      { id: 1, usuarioId: 50, mazo: 'SCOUT', cartaNumero: 3, desafioCodigo: 'S03-A', updatedAt: fecha1 },
    ]);
    prisma.accionPropiaCarta.findMany.mockResolvedValueOnce([
      { id: 2, usuarioId: 50, mazo: 'CAMINANTES', cartaNumero: 5, texto: 'Mi acción', updatedAt: fecha2 },
    ]);
    prisma.experienciaRamaMiembro.findMany.mockResolvedValueOnce([]);

    const service = new ProgresionService(prisma as any);
    const items = await service.obtenerPendientesDetalle(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      2,
    );

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([expect.objectContaining({ id: { not: 20 } })]),
        }),
      }),
    );
    expect(items.map((i) => i.tipo)).toEqual(['ACCION_PROPIA', 'DESAFIO_CARTA']);
  });

  it('crearInsigniasLote bloquea auto-asignación y omite duplicadas pendientes', async () => {
    const prisma = crearPrisma();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    const service = new ProgresionService(prisma as any);
    const alcanceEdu = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    await expect(
      service.crearInsigniasLote(educadorScout, alcanceEdu, {
        usuariosIds: [20],
        tipo: 'PROMESA',
        nombre: 'Promesa Scout',
        estadoEntrega: 'PENDIENTE_ENTREGA',
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.usuario.findMany.mockResolvedValueOnce([
      { id: 50, nombre: 'Ana', apellido: 'Pérez', asignaciones: [{ unidadId: 2, unidad: { ramaId: 2 } }] },
      { id: 51, nombre: 'Luis', apellido: 'Gómez', asignaciones: [{ unidadId: 2, unidad: { ramaId: 2 } }] },
    ]);
    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([
      { usuarioId: 50, nombre: 'promesa scout' },
    ]);
    prisma.insigniaMiembro.create.mockResolvedValueOnce({ id: 201, usuarioId: 51 });

    const res = await service.crearInsigniasLote(educadorScout, alcanceEdu, {
      usuariosIds: [50, 51],
      tipo: 'PROMESA',
      nombre: 'Promesa Scout',
      estadoEntrega: 'PENDIENTE_ENTREGA',
    });

    expect(res).toEqual({ creadas: 1, omitidasDuplicadas: 1, ids: [201] });
    expect(prisma.insigniaMiembro.create).toHaveBeenCalledTimes(1);
    expect(prisma.insigniaMiembro.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          usuarioId: 51,
          ramaId: 2,
          estadoEntrega: 'PENDIENTE_ENTREGA',
          fechaEntrega: null,
        }),
      }),
    );
  });

  it('entregarInsigniasLote bloquea auto-entrega y marca pendientes como ENTREGADA', async () => {
    const prisma = crearPrisma();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    const avisos = { crearDelSistema: vi.fn().mockResolvedValue(undefined) };
    const service = new ProgresionService(prisma as any, avisos as any);
    const alcanceEdu = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([
      {
        id: 1,
        usuarioId: 20,
        nombre: 'Promesa Scout',
        estadoEntrega: 'PENDIENTE_ENTREGA',
        usuario: { asignaciones: [{ unidadId: 2 }] },
      },
    ]);
    await expect(
      service.entregarInsigniasLote(educadorScout, alcanceEdu, { insigniasIds: [1] }),
    ).rejects.toThrow(ForbiddenException);

    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([
      {
        id: 10,
        usuarioId: 50,
        nombre: 'Etapa Aventura',
        estadoEntrega: 'PENDIENTE_ENTREGA',
        usuario: { asignaciones: [{ unidadId: 2 }] },
      },
      {
        id: 11,
        usuarioId: 51,
        nombre: 'Etapa Aventura',
        estadoEntrega: 'ENTREGADA',
        usuario: { asignaciones: [{ unidadId: 2 }] },
      },
    ]);
    prisma.insigniaMiembro.updateMany.mockResolvedValueOnce({ count: 1 });

    const res = await service.entregarInsigniasLote(educadorScout, alcanceEdu, {
      insigniasIds: [10, 11],
      fechaEntrega: '2026-12-20',
    });

    expect(res).toEqual({ entregadas: 1, omitidas: 1, fechaEntrega: '2026-12-20' });
    expect(prisma.insigniaMiembro.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [10] }, estadoEntrega: 'PENDIENTE_ENTREGA' },
      }),
    );
    expect(avisos.crearDelSistema).toHaveBeenCalledTimes(1);
  });

  it('listarCeremoniasPendientes agrupa el resumen de compras', async () => {
    const prisma = crearPrisma();
    prisma.insigniaMiembro.findMany.mockResolvedValueOnce([
      {
        id: 1,
        usuarioId: 50,
        ramaId: 2,
        rama: { id: 2, nombre: 'Scout' },
        tipo: 'PROMESA',
        nombre: 'Promesa Scout',
        area: null,
        observaciones: null,
        createdAt: new Date('2026-12-01T12:00:00.000Z'),
        registradoPor: null,
        usuario: {
          id: 50,
          nombre: 'Ana',
          apellido: 'Pérez',
          asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Unidad Scout', rama: { nombre: 'Scout' } } }],
        },
      },
      {
        id: 2,
        usuarioId: 51,
        ramaId: 2,
        rama: { id: 2, nombre: 'Scout' },
        tipo: 'PROMESA',
        nombre: 'promesa scout',
        area: null,
        observaciones: null,
        createdAt: new Date('2026-12-02T12:00:00.000Z'),
        registradoPor: null,
        usuario: {
          id: 51,
          nombre: 'Luis',
          apellido: 'Gómez',
          asignaciones: [{ unidadId: 2, unidad: { id: 2, nombre: 'Unidad Scout', rama: { nombre: 'Scout' } } }],
        },
      },
    ]);

    const service = new ProgresionService(prisma as any);
    const res = await service.listarCeremoniasPendientes(
      educadorScout,
      { tipo: 'UNIDAD', unidadIds: [2], usuarioIdPropio: 20 },
      2,
    );

    expect(res.totalPendientes).toBe(2);
    expect(res.resumenCompras).toEqual([
      { tipo: 'PROMESA', nombre: 'Promesa Scout', ramaNombre: 'Scout', cantidad: 2 },
    ]);
  });

  it('actualizarHitoLote valida alcance, bloquea auto-validación y hace upsert en transacción', async () => {
    const prisma = crearPrisma();
    prisma.$transaction.mockImplementation(async (fn: any) => fn(prisma));
    const service = new ProgresionService(prisma as any);
    const alcanceEdu = { tipo: 'UNIDAD' as const, unidadIds: [2], usuarioIdPropio: 20 };

    await expect(
      service.actualizarHitoLote(educadorScout, alcanceEdu, {
        usuariosIds: [20],
        hitoId: 5,
        estado: 'LOGRADO',
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.usuario.findMany.mockResolvedValueOnce([
      { id: 50, asignaciones: [{ unidadId: 2 }] },
      { id: 51, asignaciones: [{ unidadId: 2 }] },
    ]);
    prisma.hitoProgresion.findUnique.mockResolvedValueOnce({
      id: 5,
      activo: true,
      titulo: 'Nudos básicos',
      etapa: { id: 1, ramaId: 2, activa: true },
    });
    prisma.unidadOrganizativa.findFirst.mockResolvedValueOnce({ id: 2 });
    prisma.progresoMiembro.findMany.mockResolvedValueOnce([{ usuarioId: 50 }]);
    prisma.progresoMiembro.upsert.mockResolvedValue({});

    const res = await service.actualizarHitoLote(educadorScout, alcanceEdu, {
      usuariosIds: [50, 51],
      hitoId: 5,
      estado: 'LOGRADO',
      fechaLogro: '2026-12-20',
    });

    expect(res).toEqual({ actualizados: 2, estado: 'LOGRADO' });
    expect(prisma.progresoMiembro.upsert).toHaveBeenCalledTimes(2);
  });
});
