import { ForbiddenException } from '@nestjs/common';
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
      permisos: ['progresion.ver', 'progresion.editar'],
    },
  ],
};

describe('ProgresionService', () => {
  const crearPrisma = () => ({
    rama: { findMany: vi.fn(), findUnique: vi.fn() },
    unidadOrganizativa: { findFirst: vi.fn() },
    etapaProgresion: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    hitoProgresion: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    usuario: { findUnique: vi.fn() },
    progresoMiembro: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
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
});
