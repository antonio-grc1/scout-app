import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { AlcanceRol } from '@prisma/client';
import bcrypt from 'bcrypt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  invalidarCacheUsuarioAuth,
  JwtAuthGuard,
  setCacheAuthHabilitadoEnTest,
} from '../common/guards/jwt-auth.guard.js';
import type { AuthUser } from '../common/types/auth.types.js';
import { AuthService } from './auth.service.js';
import {
  MAX_CUENTAS_NAVEGADOR,
  normalizarCuentasBundle,
  quitarCuentaDeBundle,
  upsertCuentaEnBundle,
} from './cuentas-bundle.util.js';

describe('Multi-cuenta (cuentas-bundle.util + AuthService) y caché de JwtAuthGuard', () => {
  afterEach(() => {
    setCacheAuthHabilitadoEnTest(null);
  });

  it('normaliza, deduplica, recorta vencidas y respeta límite de 5 cuentas', () => {
    const ahoraS = Math.floor(Date.now() / 1000);
    const vencida = ahoraS - 40 * 24 * 60 * 60;
    const raw = [
      { sub: 1, dni: '1', tokenVersion: 1, sesionDesde: ahoraS },
      { sub: 1, dni: '1', tokenVersion: 2, sesionDesde: ahoraS }, // duplicada
      { sub: 2, dni: '2', tokenVersion: 1, sesionDesde: vencida }, // vencida
      { sub: 3, dni: '3', tokenVersion: 1, sesionDesde: ahoraS },
      { sub: 4, dni: '4', tokenVersion: 1, sesionDesde: ahoraS },
      { sub: 5, dni: '5', tokenVersion: 1, sesionDesde: ahoraS },
      { sub: 6, dni: '6', tokenVersion: 1, sesionDesde: ahoraS },
      { sub: 7, dni: '7', tokenVersion: 1, sesionDesde: ahoraS },
    ];
    const norm = normalizarCuentasBundle(raw);
    expect(norm).toHaveLength(MAX_CUENTAS_NAVEGADOR);
    expect(norm.map((c) => c.sub)).toEqual([1, 3, 4, 5, 6]);

    const lleno = upsertCuentaEnBundle(norm, {
      sub: 99,
      dni: '99',
      tokenVersion: 1,
      sesionDesde: ahoraS,
    });
    expect(lleno.excedeLimite).toBe(true);

    const desplazado = upsertCuentaEnBundle(
      norm,
      { sub: 99, dni: '99', tokenVersion: 1, sesionDesde: ahoraS },
      true,
    );
    expect(desplazado.excedeLimite).toBe(false);
    expect(desplazado.cuentas.map((c) => c.sub)).toEqual([99, 1, 3, 4, 5]);
    expect(quitarCuentaDeBundle(desplazado.cuentas, 3).map((c) => c.sub)).toEqual([99, 1, 4, 5]);
  });

  it('AuthService agrega, lista, cambia y quita cuentas sin revocar otros dispositivos', async () => {
    const hash = await bcrypt.hash('scout1234', 4);
    const ahoraS = Math.floor(Date.now() / 1000);
    const mkUser = (id: number, dni: string, nombre: string, fotoArchivoId: number | null = null) => ({
      id,
      dni,
      nombre,
      apellido: 'Scout',
      passwordHash: hash,
      activo: true,
      requiereCambioClave: false,
      tokenVersion: 1,
      fotoArchivoId,
      asignaciones: [
        {
          unidadId: 10,
          esPrincipal: true,
          unidad: { id: 10, nombre: 'Manada', activa: true },
          rol: {
            id: 2,
            nombre: 'Protagonista',
            tipoMiembro: 'PROTAGONISTA',
            requiereRama: true,
            tipoUnidad: 'SECCION_RAMA',
            activo: true,
            alcancePorDefecto: AlcanceRol.PROPIO,
            permisos: [],
          },
        },
      ],
    });
    const u1 = mkUser(1, '11111111', 'Ana', 501);
    const u2 = mkUser(2, '22222222', 'Luis', null);
    const usuariosPorId = new Map([
      [1, u1],
      [2, u2],
    ]);

    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockImplementation(({ where }: any) => {
          if (where.dni) return Promise.resolve(where.dni === u2.dni ? u2 : u1);
          return Promise.resolve(usuariosPorId.get(where.id) ?? null);
        }),
        findMany: vi.fn().mockImplementation(({ where }: any) => {
          const ids: number[] = where?.id?.in ?? [];
          return Promise.resolve(ids.map((id) => usuariosPorId.get(id)).filter(Boolean));
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };

    const bundles = new Map<string, any>();
    const jwt: any = {
      signAsync: vi.fn().mockImplementation(async (payload: any) => {
        if (payload?.tipo === 'cuentas_bundle') {
          const k = `bundle-${bundles.size + 1}`;
          bundles.set(k, payload);
          return k;
        }
        return `tok-${payload.sub}`;
      }),
      verifyAsync: vi.fn().mockImplementation(async (token: string) => {
        const b = bundles.get(token);
        if (!b) throw new Error('invalid');
        return b;
      }),
    };

    const service = new AuthService(prisma, jwt);
    const actor1: AuthUser = {
      sub: 1,
      dni: u1.dni,
      requiereCambioClave: false,
      tokenVersion: 1,
      sesionDesde: ahoraS,
      asignaciones: [],
    };

    const agregado = await service.agregarCuentaAlBundle(
      actor1,
      { dni: u2.dni, password: 'scout1234' },
      null,
    );
    expect(agregado.sesion.usuario.id).toBe(2);

    const listado = await service.listarCuentasBundle(
      { ...actor1, sub: 2, dni: u2.dni },
      agregado.bundleToken,
    );
    expect(listado.cuentas).toHaveLength(2);
    expect(listado.cuentas.find((c) => c.id === 1)?.fotoArchivoId).toBe(501);
    expect(listado.cuentas.find((c) => c.id === 2)?.activa).toBe(true);

    const cambio = await service.cambiarCuenta(actor1, 1, agregado.bundleToken);
    expect(cambio.sesion.usuario.id).toBe(1);
    expect(cambio.sesion.usuario.fotoArchivoId).toBe(501);

    const quitoOtro = await service.quitarCuentaDelBundle(actor1, 2, cambio.bundleToken);
    expect(quitoOtro.ok).toBe(true);
    expect(quitoOtro.cambioASiguiente).toBe(false);
    expect(prisma.usuario.updateMany).not.toHaveBeenCalled();

    await expect(service.cambiarCuenta(actor1, 99, quitoOtro.bundleToken)).rejects.toThrow(
      UnauthorizedException,
    );

    // Límite de 5 cuentas al agregar: revoca el sid recién creado para no dejar sesiones huérfanas.
    const sesionCreate = vi.fn().mockResolvedValue({});
    const sesionDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    prisma.sesionUsuario = { create: sesionCreate, deleteMany: sesionDeleteMany };
    const bundle5 = await service.firmarBundle(
      [1, 2, 3, 4, 5].map((id) => ({
        sub: id,
        dni: `${id}`,
        tokenVersion: 1,
        sesionDesde: ahoraS,
      })),
    );
    prisma.usuario.findUnique.mockResolvedValueOnce(mkUser(6, '66666666', 'Sofía'));
    await expect(
      service.agregarCuentaAlBundle(actor1, { dni: '66666666', password: 'scout1234' }, bundle5),
    ).rejects.toThrow(BadRequestException);
    const sidCreado = sesionCreate.mock.calls[0]?.[0]?.data?.id;
    expect(typeof sidCreado).toBe('string');
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { id: sidCreado, usuarioId: 6 } });
  });

  it('JwtAuthGuard cachea el usuario por 20 s y se invalida al llamar invalidarCacheUsuarioAuth', async () => {
    setCacheAuthHabilitadoEnTest(true);
    const findUnique = vi.fn().mockResolvedValue({
      id: 42,
      dni: '40424242',
      tipoMiembro: 'EDUCADOR',
      activo: true,
      requiereCambioClave: false,
      tokenVersion: 1,
      asignaciones: [],
    });
    const prisma: any = { usuario: { findUnique } };
    const jwt: any = {
      verifyAsync: vi.fn().mockResolvedValue({
        sub: 42,
        dni: '40424242',
        tokenVersion: 1,
        sesionDesde: Math.floor(Date.now() / 1000),
      }),
    };
    const reflector: any = { getAllAndOverride: vi.fn().mockReturnValue(false) };
    const guard = new JwtAuthGuard(reflector, jwt, prisma);
    const mkCtx = () => ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ headers: { cookie: 'scout_access_token=abc' } }),
      }),
    });

    await guard.canActivate(mkCtx() as any);
    await guard.canActivate(mkCtx() as any);
    expect(findUnique).toHaveBeenCalledTimes(1);

    const res = await guard.canActivate(mkCtx() as any);
    expect(res).toBe(true);
    invalidarCacheUsuarioAuth(42);
    await guard.canActivate(mkCtx() as any);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });

  it('cambiarCuenta devuelve code CUENTA_OBJETIVO_INVALIDA ante cuenta ausente y login reemplaza bundle residual', async () => {
    const hash = await bcrypt.hash('scout1234', 4);
    const ahoraS = Math.floor(Date.now() / 1000);
    const { AuthController } = await import('./auth.controller.js');
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 9,
          dni: '99999999',
          nombre: 'Nuevo',
          apellido: 'Usuario',
          passwordHash: hash,
          activo: true,
          requiereCambioClave: false,
          tokenVersion: 1,
          fotoArchivoId: null,
          asignaciones: [],
        }),
      },
    };
    const firmadoPayloads: any[] = [];
    const jwt: any = {
      signAsync: vi.fn().mockImplementation(async (payload: any) => {
        firmadoPayloads.push(payload);
        return payload?.tipo === 'cuentas_bundle' ? 'nuevo-bundle' : 'access-tok';
      }),
      verifyAsync: vi.fn().mockResolvedValue({
        tipo: 'cuentas_bundle',
        cuentas: [{ sub: 1, dni: '11111111', tokenVersion: 1, sesionDesde: ahoraS }],
      }),
    };
    const service = new AuthService(prisma, jwt);
    const controller = new AuthController(service);

    const err = await service
      .cambiarCuenta(
        { sub: 9, dni: '99999999', requiereCambioClave: false, asignaciones: [] },
        777,
        null,
      )
      .catch((e) => e);
    expect(err?.getResponse?.()).toMatchObject({ code: 'CUENTA_OBJETIVO_INVALIDA' });

    const resMock: any = { cookie: vi.fn(), clearCookie: vi.fn() };
    await controller.login(
      { dni: '99999999', password: 'scout1234' },
      { headers: { cookie: 'scout_cuentas_bundle=residual-de-otro' } } as any,
      resMock,
    );
    const bundlePayload = firmadoPayloads.find((p) => p?.tipo === 'cuentas_bundle');
    expect(bundlePayload.cuentas.map((c: any) => c.sub)).toEqual([9]);
  });

  it('normalizarCuentasBundle preserva sid y multi-cuenta filtra/revoca sid sin tocar tokenVersion', async () => {
    const ahoraS = Math.floor(Date.now() / 1000);
    const norm = normalizarCuentasBundle([
      { sub: 1, dni: '1', tokenVersion: 1, sesionDesde: ahoraS, sid: 'sid-1' },
      { sub: 2, dni: '2', tokenVersion: 1, sesionDesde: ahoraS, sid: 'sid-2' },
    ]);
    expect(norm.map((c) => c.sid)).toEqual(['sid-1', 'sid-2']);

    const sesionesDb = new Map<string, number>([
      ['sid-1', 1],
      ['sid-2', 2],
    ]);
    const mkUser = (id: number, dni: string, nombre: string) => ({
      id,
      dni,
      nombre,
      apellido: 'Scout',
      activo: true,
      requiereCambioClave: false,
      tokenVersion: 1,
      asignaciones: [],
    });
    const usuarios = new Map([
      [1, mkUser(1, '1', 'Ana')],
      [2, mkUser(2, '2', 'Luis')],
    ]);
    const sesionDeleteMany = vi.fn().mockImplementation(async ({ where }: any) => {
      if (where?.id && sesionesDb.get(where.id) === where.usuarioId) sesionesDb.delete(where.id);
      return { count: 1 };
    });
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockImplementation(({ where }: any) => Promise.resolve(usuarios.get(where.id) ?? null)),
        findMany: vi.fn().mockImplementation(({ where }: any) =>
          Promise.resolve((where?.id?.in ?? []).map((id: number) => usuarios.get(id)).filter(Boolean)),
        ),
        updateMany: vi.fn(),
      },
      sesionUsuario: {
        findMany: vi.fn().mockImplementation(({ where }: any) =>
          Promise.resolve(
            (where?.id?.in ?? [])
              .filter((sid: string) => sesionesDb.has(sid))
              .map((sid: string) => ({ id: sid, usuarioId: sesionesDb.get(sid) })),
          ),
        ),
        findFirst: vi.fn().mockImplementation(({ where }: any) =>
          Promise.resolve(
            sesionesDb.get(where.id) === where.usuarioId ? { id: where.id } : null,
          ),
        ),
        deleteMany: sesionDeleteMany,
      },
    };
    const bundles = new Map<string, any>();
    const jwt: any = {
      signAsync: vi.fn().mockImplementation(async (payload: any) => {
        if (payload?.tipo === 'cuentas_bundle') {
          const k = `b-${bundles.size + 1}`;
          bundles.set(k, payload);
          return k;
        }
        return `tok-${payload.sub}-${payload.sid}`;
      }),
      verifyAsync: vi.fn().mockImplementation(async (tok: string) => bundles.get(tok)),
    };
    const service = new AuthService(prisma, jwt);
    const tokenBundle = await service.firmarBundle(norm);
    const actor1: AuthUser = {
      sub: 1,
      dni: '1',
      requiereCambioClave: false,
      tokenVersion: 1,
      sesionDesde: ahoraS,
      sid: 'sid-1',
      asignaciones: [],
    };

    // Revocar sid-2 desde fuera: listarCuentasBundle la filtra y cambiarCuenta la rechaza.
    sesionesDb.delete('sid-2');
    const listado = await service.listarCuentasBundle(actor1, tokenBundle);
    expect(listado.cuentas.map((c) => c.id)).toEqual([1]);
    expect(listado.cambioBundle).toBe(true);
    await expect(service.cambiarCuenta(actor1, 2, tokenBundle)).rejects.toThrow(
      UnauthorizedException,
    );

    // Restaurar sid-2 y quitar cuenta desde el bundle: revoca solo sid-2, sin tocar tokenVersion.
    sesionesDb.set('sid-2', 2);
    await service.quitarCuentaDelBundle(actor1, 2, tokenBundle);
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { id: 'sid-2', usuarioId: 2 } });
    expect(prisma.usuario.updateMany).not.toHaveBeenCalled();
  });

  it('JwtAuthGuard recarga desde BD cuando llega un sid nuevo aunque el usuario esté en caché', async () => {
    setCacheAuthHabilitadoEnTest(true);
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce({
        id: 77,
        dni: '40777777',
        tipoMiembro: 'EDUCADOR',
        activo: true,
        requiereCambioClave: false,
        tokenVersion: 1,
        sesiones: [{ id: 'sid-a' }],
        asignaciones: [],
      })
      .mockResolvedValueOnce({
        id: 77,
        dni: '40777777',
        tipoMiembro: 'EDUCADOR',
        activo: true,
        requiereCambioClave: false,
        tokenVersion: 1,
        sesiones: [{ id: 'sid-a' }, { id: 'sid-b' }],
        asignaciones: [],
      });
    const prisma: any = { usuario: { findUnique } };
    const jwt: any = {
      verifyAsync: vi
        .fn()
        .mockResolvedValueOnce({ sub: 77, dni: '40777777', tokenVersion: 1, sid: 'sid-a' })
        .mockResolvedValueOnce({ sub: 77, dni: '40777777', tokenVersion: 1, sid: 'sid-a' })
        .mockResolvedValueOnce({ sub: 77, dni: '40777777', tokenVersion: 1, sid: 'sid-b' }),
    };
    const reflector: any = { getAllAndOverride: vi.fn().mockReturnValue(false) };
    const guard = new JwtAuthGuard(reflector, jwt, prisma);
    const mkCtx = () => ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ headers: { cookie: 'scout_access_token=abc' } }),
      }),
    });

    await expect(guard.canActivate(mkCtx() as any)).resolves.toBe(true);
    await expect(guard.canActivate(mkCtx() as any)).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledTimes(1);

    await expect(guard.canActivate(mkCtx() as any)).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledTimes(2);
  });
});
