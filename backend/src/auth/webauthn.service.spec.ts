import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { TipoWebAuthnChallenge } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { WebAuthnService } from './webauthn.service.js';

const userActivo: AuthUser = {
  sub: 10,
  dni: '30111222',
  requiereCambioClave: false,
  asignaciones: [],
};

describe('WebAuthnService (Passkeys / Biometría)', () => {
  const crearDeps = () => {
    const prisma: any = {
      usuario: { findUnique: vi.fn() },
      credencialWebAuthn: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        deleteMany: vi.fn(),
      },
      webAuthnChallenge: {
        create: vi.fn(),
        findFirst: vi.fn(),
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const auth: any = {
      emitirSesionPorUsuarioId: vi.fn().mockResolvedValue({
        accessToken: 'jwt-passkey-ok',
        requiereCambioClave: false,
        usuario: { id: 10, dni: '30111222', nombre: 'Juan', apellido: 'Pérez' },
        asignaciones: [],
      }),
    };
    return { prisma, auth };
  };

  it('rechaza challenge expirado o reutilizado en registro y login', async () => {
    const { prisma, auth } = crearDeps();
    const service = new WebAuthnService(prisma, auth);

    // Challenge expirado
    prisma.webAuthnChallenge.findFirst.mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      challenge: 'abc',
      usuarioId: 10,
      tipo: TipoWebAuthnChallenge.REGISTRO,
      expiraEn: new Date(Date.now() - 10_000),
    });
    await expect(
      service.verificarRegistro(userActivo, {
        challengeId: '11111111-1111-4111-8111-111111111111',
        response: {},
      }),
    ).rejects.toThrow(UnauthorizedException);

    // Challenge ya consumido (replay -> deleteMany devuelve count 0)
    prisma.webAuthnChallenge.findFirst.mockResolvedValueOnce({
      id: '22222222-2222-4222-8222-222222222222',
      challenge: 'xyz',
      usuarioId: null,
      tipo: TipoWebAuthnChallenge.LOGIN,
      expiraEn: new Date(Date.now() + 60_000),
    });
    prisma.webAuthnChallenge.deleteMany.mockResolvedValueOnce({ count: 0 });

    await expect(
      service.verificarLogin({
        challengeId: '22222222-2222-4222-8222-222222222222',
        response: { id: 'cred-1' },
      }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('registra credencial verificada y rechaza login si el usuario fue dado de baja', async () => {
    const { prisma, auth } = crearDeps();
    const service = new WebAuthnService(prisma, auth);
    service.setVerificadoresParaTest({
      verifyRegistration: vi.fn().mockResolvedValue({
        verified: true,
        registrationInfo: {
          credential: {
            id: 'cred-base64url-123',
            publicKey: new Uint8Array([1, 2, 3, 4]),
            counter: 0,
            transports: ['internal'],
          },
        },
      }) as any,
      verifyAuthentication: vi.fn().mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 1 },
      }) as any,
    });

    prisma.webAuthnChallenge.findFirst.mockResolvedValueOnce({
      id: '33333333-3333-4333-8333-333333333333',
      challenge: 'chal-reg',
      usuarioId: 10,
      tipo: TipoWebAuthnChallenge.REGISTRO,
      expiraEn: new Date(Date.now() + 60_000),
    });
    prisma.credencialWebAuthn.create.mockResolvedValueOnce({
      id: 7,
      nombreDispositivo: 'Mi Celular',
      createdAt: new Date(),
      ultimoUsoAt: null,
    });

    const registrada = await service.verificarRegistro(userActivo, {
      challengeId: '33333333-3333-4333-8333-333333333333',
      nombreDispositivo: 'Mi Celular',
      response: { id: 'cred-base64url-123' },
    });
    expect(registrada.id).toBe(7);

    // Usuario dado de baja intentando entrar con su passkey -> 401
    prisma.webAuthnChallenge.findFirst.mockResolvedValueOnce({
      id: '44444444-4444-4444-8444-444444444444',
      challenge: 'chal-login',
      usuarioId: null,
      tipo: TipoWebAuthnChallenge.LOGIN,
      expiraEn: new Date(Date.now() + 60_000),
    });
    prisma.credencialWebAuthn.findUnique.mockResolvedValueOnce({
      id: 7,
      usuarioId: 10,
      credentialId: 'cred-base64url-123',
      publicKey: Buffer.from([1, 2, 3, 4]),
      counter: BigInt(0),
      transportsJson: ['internal'],
      usuario: { id: 10, activo: false },
    });

    await expect(
      service.verificarLogin({
        challengeId: '44444444-4444-4444-8444-444444444444',
        response: { id: 'cred-base64url-123' },
      }),
    ).rejects.toThrow(UnauthorizedException);
    expect(auth.emitirSesionPorUsuarioId).not.toHaveBeenCalled();
  });

  it('emite sesión y actualiza counter cuando el login biométrico es válido', async () => {
    const { prisma, auth } = crearDeps();
    const service = new WebAuthnService(prisma, auth);
    service.setVerificadoresParaTest({
      verifyAuthentication: vi.fn().mockResolvedValue({
        verified: true,
        authenticationInfo: { newCounter: 5 },
      }) as any,
    });

    prisma.webAuthnChallenge.findFirst.mockResolvedValueOnce({
      id: '55555555-5555-4555-8555-555555555555',
      challenge: 'chal-ok',
      usuarioId: null,
      tipo: TipoWebAuthnChallenge.LOGIN,
      expiraEn: new Date(Date.now() + 60_000),
    });
    prisma.credencialWebAuthn.findUnique.mockResolvedValueOnce({
      id: 7,
      usuarioId: 10,
      credentialId: 'cred-ok',
      publicKey: Buffer.from([1, 2, 3, 4]),
      counter: BigInt(4),
      transportsJson: ['internal'],
      usuario: { id: 10, activo: true },
    });

    const sesion = await service.verificarLogin({
      challengeId: '55555555-5555-4555-8555-555555555555',
      response: { id: 'cred-ok' },
    });

    expect(sesion.accessToken).toBe('jwt-passkey-ok');
    expect(prisma.credencialWebAuthn.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 7 },
        data: expect.objectContaining({ counter: BigInt(5) }),
      }),
    );
  });

  it('revocarCredencial solo borra credenciales del propio usuario', async () => {
    const { prisma, auth } = crearDeps();
    prisma.credencialWebAuthn.deleteMany.mockResolvedValueOnce({ count: 0 });
    const service = new WebAuthnService(prisma, auth);

    await expect(service.revocarCredencial(10, 99)).rejects.toThrow(NotFoundException);
    expect(prisma.credencialWebAuthn.deleteMany).toHaveBeenCalledWith({
      where: { id: 99, usuarioId: 10 },
    });
  });
});
