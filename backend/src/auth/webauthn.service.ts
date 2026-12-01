import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { TipoWebAuthnChallenge } from '@prisma/client';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import type { AuthUser } from '../common/types/auth.types.js';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService, type SesionResponse } from './auth.service.js';
import type {
  OpcionesLoginPasskeyDto,
  VerificarLoginPasskeyDto,
  VerificarRegistroPasskeyDto,
} from './webauthn.dto.js';

const CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutos

export interface WebAuthnVerificadores {
  verifyRegistration: typeof verifyRegistrationResponse;
  verifyAuthentication: typeof verifyAuthenticationResponse;
}

function normalizarTransports(json: unknown): AuthenticatorTransport[] | undefined {
  if (!Array.isArray(json)) return undefined;
  const validos = json.filter((v): v is AuthenticatorTransport => typeof v === 'string');
  return validos.length > 0 ? validos : undefined;
}

@Injectable()
export class WebAuthnService {
  private readonly verificadores: WebAuthnVerificadores = {
    verifyRegistration: verifyRegistrationResponse,
    verifyAuthentication: verifyAuthenticationResponse,
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /** Permite inyectar verificadores simulados en tests unitarios. */
  setVerificadoresParaTest(verificadores: Partial<WebAuthnVerificadores>): void {
    Object.assign(this.verificadores, verificadores);
  }

  private resolverConfigRp(): { rpID: string; rpName: string; expectedOrigins: string[] } {
    const appUrl = new URL(env.APP_URL);
    const rpName = env.WEBAUTHN_RP_NAME ?? 'Grupo Scout Juan XXIII';
    const rpID = env.WEBAUTHN_RP_ID ?? appUrl.hostname;

    const origenes = new Set<string>([appUrl.origin]);
    if (env.WEBAUTHN_ORIGINS) {
      for (const raw of env.WEBAUTHN_ORIGINS.split(',')) {
        const limpio = raw.trim().replace(/\/+$/, '');
        if (limpio) origenes.add(limpio);
      }
    } else if (env.CORS_ORIGIN && env.CORS_ORIGIN !== '*') {
      for (const raw of env.CORS_ORIGIN.split(',')) {
        const limpio = raw.trim().replace(/\/+$/, '');
        if (limpio) origenes.add(limpio);
      }
    }

    return { rpID, rpName, expectedOrigins: [...origenes] };
  }

  private async limpiarChallengesExpirados(): Promise<void> {
    await this.prisma.webAuthnChallenge
      .deleteMany({ where: { expiraEn: { lt: new Date() } } })
      .catch(() => undefined);
  }

  async listarCredenciales(usuarioId: number) {
    return this.prisma.credencialWebAuthn.findMany({
      where: { usuarioId },
      orderBy: [{ ultimoUsoAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        nombreDispositivo: true,
        createdAt: true,
        ultimoUsoAt: true,
      },
    });
  }

  async revocarCredencial(usuarioId: number, credencialId: number) {
    const res = await this.prisma.credencialWebAuthn.deleteMany({
      where: { id: credencialId, usuarioId },
    });
    if (res.count === 0) {
      throw new NotFoundException('Dispositivo biométrico no encontrado');
    }
    return { id: credencialId, revocada: true };
  }

  async generarOpcionesRegistro(user: AuthUser) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: user.sub },
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        activo: true,
        credencialesWebAuthn: {
          select: { credentialId: true, transportsJson: true },
        },
      },
    });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException();
    }

    const { rpID, rpName } = this.resolverConfigRp();
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new TextEncoder().encode(`scout-user-${usuario.id}`),
      userName: usuario.dni,
      userDisplayName: `${usuario.nombre} ${usuario.apellido}`.trim(),
      attestationType: 'none',
      excludeCredentials: usuario.credencialesWebAuthn.map((c) => ({
        id: c.credentialId,
        transports: normalizarTransports(c.transportsJson),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });

    await this.limpiarChallengesExpirados();
    const guardado = await this.prisma.webAuthnChallenge.create({
      data: {
        challenge: options.challenge,
        usuarioId: usuario.id,
        tipo: TipoWebAuthnChallenge.REGISTRO,
        expiraEn: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
      select: { id: true },
    });

    return {
      challengeId: guardado.id,
      options,
    };
  }

  async verificarRegistro(user: AuthUser, dto: VerificarRegistroPasskeyDto) {
    const ahora = new Date();
    const challengeRow = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        id: dto.challengeId,
        usuarioId: user.sub,
        tipo: TipoWebAuthnChallenge.REGISTRO,
      },
    });
    if (!challengeRow || challengeRow.expiraEn.getTime() <= ahora.getTime()) {
      throw new UnauthorizedException('La solicitud biométrica expiró. Volvé a intentarlo.');
    }

    // Consumo atómico de un solo uso
    const consumido = await this.prisma.webAuthnChallenge.deleteMany({
      where: { id: challengeRow.id, expiraEn: { gt: ahora } },
    });
    if (consumido.count === 0) {
      throw new UnauthorizedException('La solicitud biométrica ya fue utilizada o expiró.');
    }

    const { rpID, expectedOrigins } = this.resolverConfigRp();
    let verificacion: Awaited<ReturnType<typeof verifyRegistrationResponse>>;
    try {
      verificacion = await this.verificadores.verifyRegistration({
        response: dto.response as unknown as RegistrationResponseJSON,
        expectedChallenge: challengeRow.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch {
      throw new BadRequestException('No se pudo verificar el dispositivo biométrico.');
    }

    if (!verificacion.verified || !verificacion.registrationInfo) {
      throw new BadRequestException('No se pudo validar el registro biométrico.');
    }

    const { credential } = verificacion.registrationInfo;
    const publicKeyBytes = new Uint8Array(
      credential.publicKey.buffer,
      credential.publicKey.byteOffset,
      credential.publicKey.byteLength,
    ) as Uint8Array<ArrayBuffer>;

    const nombreDispositivo = dto.nombreDispositivo?.trim() || 'Este dispositivo';

    return this.prisma.credencialWebAuthn.create({
      data: {
        usuarioId: user.sub,
        credentialId: credential.id,
        publicKey: publicKeyBytes,
        counter: BigInt(credential.counter),
        transportsJson: credential.transports ?? [],
        nombreDispositivo,
      },
      select: {
        id: true,
        nombreDispositivo: true,
        createdAt: true,
        ultimoUsoAt: true,
      },
    });
  }

  async generarOpcionesLogin(dto: OpcionesLoginPasskeyDto) {
    const { rpID } = this.resolverConfigRp();
    let allowCredentials:
      | Array<{ id: string; transports?: AuthenticatorTransport[] }>
      | undefined;

    const dniLimpio = dto.dni?.trim();
    if (dniLimpio) {
      const usuario = await this.prisma.usuario.findUnique({
        where: { dni: dniLimpio },
        select: {
          activo: true,
          credencialesWebAuthn: {
            select: { credentialId: true, transportsJson: true },
          },
        },
      });
      if (usuario?.activo && usuario.credencialesWebAuthn.length > 0) {
        allowCredentials = usuario.credencialesWebAuthn.map((c) => ({
          id: c.credentialId,
          transports: normalizarTransports(c.transportsJson),
        }));
      }
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: 'preferred',
    });

    await this.limpiarChallengesExpirados();
    const guardado = await this.prisma.webAuthnChallenge.create({
      data: {
        challenge: options.challenge,
        usuarioId: null,
        tipo: TipoWebAuthnChallenge.LOGIN,
        expiraEn: new Date(Date.now() + CHALLENGE_TTL_MS),
      },
      select: { id: true },
    });

    return {
      challengeId: guardado.id,
      options,
    };
  }

  async verificarLogin(dto: VerificarLoginPasskeyDto): Promise<SesionResponse> {
    const ahora = new Date();
    const challengeRow = await this.prisma.webAuthnChallenge.findFirst({
      where: {
        id: dto.challengeId,
        tipo: TipoWebAuthnChallenge.LOGIN,
      },
    });
    if (!challengeRow || challengeRow.expiraEn.getTime() <= ahora.getTime()) {
      throw new UnauthorizedException('La solicitud biométrica expiró. Volvé a intentarlo.');
    }

    const consumido = await this.prisma.webAuthnChallenge.deleteMany({
      where: { id: challengeRow.id, expiraEn: { gt: ahora } },
    });
    if (consumido.count === 0) {
      throw new UnauthorizedException('La solicitud biométrica ya fue utilizada o expiró.');
    }

    const resp = dto.response as unknown as AuthenticationResponseJSON;
    if (!resp || typeof resp.id !== 'string' || resp.id.length === 0) {
      throw new UnauthorizedException('Respuesta biométrica inválida.');
    }

    const cred = await this.prisma.credencialWebAuthn.findUnique({
      where: { credentialId: resp.id },
      include: {
        usuario: { select: { id: true, activo: true } },
      },
    });
    if (!cred || !cred.usuario || !cred.usuario.activo) {
      throw new UnauthorizedException('No se pudo validar el acceso biométrico.');
    }

    const { rpID, expectedOrigins } = this.resolverConfigRp();
    let verificacion: Awaited<ReturnType<typeof verifyAuthenticationResponse>>;
    try {
      verificacion = await this.verificadores.verifyAuthentication({
        response: resp,
        expectedChallenge: challengeRow.challenge,
        expectedOrigin: expectedOrigins,
        expectedRPID: rpID,
        credential: {
          id: cred.credentialId,
          publicKey: new Uint8Array(cred.publicKey),
          counter: Number(cred.counter),
          transports: normalizarTransports(cred.transportsJson),
        },
        requireUserVerification: false,
      });
    } catch {
      throw new UnauthorizedException('No se pudo validar el acceso biométrico.');
    }

    if (!verificacion.verified) {
      throw new UnauthorizedException('No se pudo validar el acceso biométrico.');
    }

    await this.prisma.credencialWebAuthn.update({
      where: { id: cred.id },
      data: {
        counter: BigInt(verificacion.authenticationInfo.newCounter),
        ultimoUsoAt: new Date(),
      },
    });

    return this.auth.emitirSesionPorUsuarioId(cred.usuarioId);
  }
}
