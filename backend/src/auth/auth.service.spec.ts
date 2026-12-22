import { BadRequestException, HttpException } from '@nestjs/common';
import { AlcanceRol } from '@prisma/client';
import bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../common/types/auth.types.js';
import { MailerService } from '../mailer/mailer.service.js';
import { AuthController } from './auth.controller.js';
import { CambiarClaveSchema } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { huellaDni, valorCookieConDni } from './dispositivo-conocido.js';
import { LoginRateLimitGuard } from './login-rate-limit.guard.js';

/** SMTP de prueba propio: no depender del .env de quien corre los tests (en CI no hay). */
function stubSmtpDePrueba(): void {
  vi.stubEnv('SMTP_HOST', process.env.SMTP_HOST || 'smtp.test.local');
  vi.stubEnv('SMTP_USER', process.env.SMTP_USER || 'usuario@test.local');
  vi.stubEnv('SMTP_PASS', process.env.SMTP_PASS || 'clave-de-prueba');
  vi.stubEnv('SMTP_FROM', process.env.SMTP_FROM || 'Grupo <usuario@test.local>');
}

describe('AuthService - Cambio y Reset de Clave', () => {
  const crearMockPrisma = (usuario: any) => {
    const mock: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue(usuario),
        findFirst: vi.fn().mockResolvedValue(usuario),
        update: vi.fn().mockImplementation((args: any) =>
          Promise.resolve({ ...usuario, ...args.data, asignaciones: [] }),
        ),
      },
    };
    return mock;
  };

  const mockJwt: any = {
    signAsync: vi.fn().mockResolvedValue('jwt-mock-token'),
  };

  it('CambiarClaveSchema acepta tanto claveActual/claveNueva como passwordActual/passwordNueva', () => {
    const r1 = CambiarClaveSchema.safeParse({
      claveActual: 'actual1234',
      claveNueva: 'nuevaClave1234',
    });
    expect(r1.success).toBe(true);
    if (r1.success) {
      expect(r1.data.claveActual).toBe('actual1234');
      expect(r1.data.claveNueva).toBe('nuevaClave1234');
    }

    const r2 = CambiarClaveSchema.safeParse({
      passwordActual: 'actual1234',
      passwordNueva: 'nuevaClave1234',
    });
    expect(r2.success).toBe(true);
    if (r2.success) {
      expect(r2.data.claveActual).toBe('actual1234');
      expect(r2.data.claveNueva).toBe('nuevaClave1234');
    }
  });

  it('CambiarClaveSchema rechaza si la clave nueva es menor a 8 caracteres o igual a la actual', () => {
    const rCorto = CambiarClaveSchema.safeParse({
      claveActual: 'actual1234',
      claveNueva: 'corta',
    });
    expect(rCorto.success).toBe(false);

    const rIgual = CambiarClaveSchema.safeParse({
      claveActual: 'claveMisma1234',
      claveNueva: 'claveMisma1234',
    });
    expect(rIgual.success).toBe(false);
  });

  it('cambiarClave rechaza si la clave actual es incorrecta', async () => {
    const hash = await bcrypt.hash('claveVieja123', 6);
    const usuarioMock = {
      id: 5,
      dni: '40111222',
      passwordHash: hash,
      activo: true,
      requiereCambioClave: true,
      asignaciones: [],
    };

    const prisma = crearMockPrisma(usuarioMock);
    const service = new AuthService(prisma, mockJwt);

    const actor: AuthUser = {
      sub: 5,
      dni: '40111222',
      requiereCambioClave: false,
      asignaciones: [],
    };

    await expect(
      service.cambiarClave(actor, {
        claveActual: 'claveIncorrecta',
        claveNueva: 'nuevaClaveSegura88',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.cambiarClave(actor, {
        claveActual: 'claveIncorrecta',
        claveNueva: 'nuevaClaveSegura88',
      }),
    ).rejects.toThrow('La contraseña actual es incorrecta');
  });

  it('cambiarClave rechaza si la nueva clave es igual al DNI', async () => {
    const hash = await bcrypt.hash('claveVieja123', 6);
    const usuarioMock = {
      id: 5,
      dni: '40111222',
      passwordHash: hash,
      activo: true,
      requiereCambioClave: true,
      asignaciones: [],
    };

    const prisma = crearMockPrisma(usuarioMock);
    const service = new AuthService(prisma, mockJwt);

    const actor: AuthUser = {
      sub: 5,
      dni: '40111222',
      requiereCambioClave: false,
      asignaciones: [],
    };

    await expect(
      service.cambiarClave(actor, {
        claveActual: 'claveVieja123',
        claveNueva: '40111222',
      }),
    ).rejects.toThrow('La nueva contraseña no puede ser igual al DNI');
  });

  it('cambiarClave actualiza passwordHash y devuelve nueva sesión con requiereCambioClave: false', async () => {
    const hash = await bcrypt.hash('claveVieja123', 6);
    const usuarioMock = {
      id: 5,
      dni: '40111222',
      passwordHash: hash,
      nombre: 'Juan',
      apellido: 'Pérez',
      activo: true,
      requiereCambioClave: true,
      asignaciones: [],
    };

    const prisma = crearMockPrisma(usuarioMock);
    const service = new AuthService(prisma, mockJwt);

    const actor: AuthUser = {
      sub: 5,
      dni: '40111222',
      requiereCambioClave: false,
      asignaciones: [],
    };

    const res = await service.cambiarClave(actor, {
      claveActual: 'claveVieja123',
      claveNueva: 'claveSuperSecreta88',
    });

    expect(prisma.usuario.update).toHaveBeenCalled();
    expect(res.accessToken).toBe('jwt-mock-token');
    expect(res.requiereCambioClave).toBe(false);
  });

  it('cambiarClave permite omitir claveActual solo cuando requiereCambioClave=true y exige claveActual si es false', async () => {
    const hash = await bcrypt.hash('TempPass123', 6);
    const actor: AuthUser = {
      sub: 5,
      dni: '40111222',
      requiereCambioClave: false,
      asignaciones: [],
    };

    const prismaInicial = crearMockPrisma({
      id: 5,
      dni: '40111222',
      passwordHash: hash,
      nombre: 'Juan',
      apellido: 'Pérez',
      activo: true,
      requiereCambioClave: true,
      asignaciones: [],
    });
    const serviceInicial = new AuthService(prismaInicial, mockJwt);

    expect(CambiarClaveSchema.safeParse({ claveNueva: 'NuevaClave123' }).success).toBe(true);

    await expect(
      serviceInicial.cambiarClave(actor, { claveActual: '', claveNueva: 'TempPass123' }),
    ).rejects.toThrow('La nueva contraseña debe ser distinta de la actual');

    const resOk = await serviceInicial.cambiarClave(actor, {
      claveActual: '',
      claveNueva: 'MiClavePersonal88',
    });
    expect(resOk.requiereCambioClave).toBe(false);

    const prismaVoluntario = crearMockPrisma({
      id: 5,
      dni: '40111222',
      passwordHash: hash,
      nombre: 'Juan',
      apellido: 'Pérez',
      activo: true,
      requiereCambioClave: false,
      asignaciones: [],
    });
    const serviceVoluntario = new AuthService(prismaVoluntario, mockJwt);
    await expect(
      serviceVoluntario.cambiarClave(actor, { claveActual: '', claveNueva: 'MiClavePersonal88' }),
    ).rejects.toThrow('Debe ingresar su contraseña actual');
  });
});

describe('LoginRateLimitGuard (P1-6) y MailerService (P3-1)', () => {
  it('LoginRateLimitGuard bloquea tras 10 intentos seguidos para el mismo IP+DNI con 429', () => {
    const guard = new LoginRateLimitGuard();
    const mkCtx = (ip: string, dni: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ ip, headers: {}, body: { dni } }),
        }),
      }) as any;

    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(mkCtx('10.0.0.1', '30111222'))).toBe(true);
    }
    expect(() => guard.canActivate(mkCtx('10.0.0.1', '30111222'))).toThrow(HttpException);
    expect(guard.canActivate(mkCtx('10.0.0.1', '40999888'))).toBe(true);
  });

  const mkCtxRuta = (path: string, forwardedFor: string, dni: string) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ path, ip: '127.0.0.1', headers: { 'x-forwarded-for': forwardedFor }, body: { dni } }),
      }),
    }) as any;

  it('LoginRateLimitGuard frena por DNI aunque cada intento falsifique una IP distinta', () => {
    const guard = new LoginRateLimitGuard();
    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(mkCtxRuta('/api/auth/login', `1.2.3.${i}`, '30111222'))).toBe(true);
    }
    expect(() => guard.canActivate(mkCtxRuta('/api/auth/login', '9.9.9.9', '30111222'))).toThrow(
      /Demasiados intentos para este DNI/,
    );
  });

  it('LoginRateLimitGuard no junta en un mismo límite a personas que llegan por los mismos proxies', () => {
    const guard = new LoginRateLimitGuard();
    for (let i = 0; i < 40; i++) {
      const cadena = `200.1.1.${i}, 76.76.21.9, 172.70.1.1, 10.2.3.4`;
      expect(guard.canActivate(mkCtxRuta('/api/auth/login', cadena, `301112${i + 10}`))).toBe(true);
    }
  });

  it('LoginRateLimitGuard no se evade cambiando mayúsculas o agregando barra final a la ruta', () => {
    const guard = new LoginRateLimitGuard();
    const rutas = ['/api/auth/login', '/api/auth/LOGIN', '/api/auth/Login/', '/api/auth/login/'];
    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(mkCtxRuta(rutas[i % rutas.length], `7.7.7.${i}`, '30111222'))).toBe(true);
    }
    expect(() => guard.canActivate(mkCtxRuta('/api/auth/LoGiN/', '8.8.8.8', '30111222'))).toThrow(HttpException);
  });

  it('LoginRateLimitGuard identifica el endpoint por handler cuando Nest lo provee', () => {
    const guard = new LoginRateLimitGuard();
    class AuthController {}
    function login() {}
    const ctx = (path: string, ip: string) =>
      ({
        getClass: () => AuthController,
        getHandler: () => login,
        switchToHttp: () => ({
          getRequest: () => ({ path, ip: '127.0.0.1', headers: { 'x-forwarded-for': ip }, body: { dni: '30111222' } }),
        }),
      }) as any;
    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(ctx(i % 2 ? '/api/auth/LOGIN' : '/api/auth/login', `3.3.3.${i}`))).toBe(true);
    }
    expect(() => guard.canActivate(ctx('/api/auth/login', '4.4.4.4'))).toThrow(HttpException);
  });

  it('LoginRateLimitGuard deja entrar desde un dispositivo conocido aunque terceros agoten el límite del DNI', () => {
    const guard = new LoginRateLimitGuard();
    for (let i = 0; i < 10; i++) {
      expect(guard.canActivate(mkCtxRuta('/api/auth/login', `1.1.1.${i}`, '30111222'))).toBe(true);
    }
    expect(() => guard.canActivate(mkCtxRuta('/api/auth/login', '2.2.2.2', '30111222'))).toThrow(HttpException);

    const conCookie = (cookie: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({
            path: '/api/auth/login',
            ip: '127.0.0.1',
            headers: { 'x-forwarded-for': '200.1.1.1', cookie: `scout_dispositivo=${cookie}` },
            body: { dni: '30111222' },
          }),
        }),
      }) as any;
    expect(guard.canActivate(conCookie(valorCookieConDni(null, '30111222')))).toBe(true);
    // La huella de otro DNI, o una inventada, no sirven.
    expect(() => guard.canActivate(conCookie(valorCookieConDni(null, '99888777')))).toThrow(HttpException);
    expect(() => guard.canActivate(conCookie('a'.repeat(32)))).toThrow(HttpException);
  });

  it('LoginRateLimitGuard recorta DNI enormes y no crece por encima del tope de claves', () => {
    const guard = new LoginRateLimitGuard();
    expect(guard.canActivate(mkCtxRuta('/api/auth/login', '1.1.1.1', '9'.repeat(1_000_000)))).toBe(true);
    const mapa = (guard as any).intentosPorClave as Map<string, number[]>;
    for (const k of mapa.keys()) expect(k.length).toBeLessThan(200);
    for (let i = 0; i < 12_000; i++) {
      guard.canActivate(mkCtxRuta('/api/auth/login', `10.${i >> 8}.${i & 255}.1`, ''));
    }
    expect(mapa.size).toBeLessThanOrEqual(10_000);
  });

  it('valorCookieConDni guarda hasta 5 huellas sin repetir, la última primero', () => {
    let valor: string | null = null;
    for (const dni of ['1', '2', '3', '4', '5', '6', '2']) valor = valorCookieConDni(valor, dni);
    const huellas = valor!.split('.');
    expect(huellas).toHaveLength(5);
    expect(huellas[0]).toBe(huellaDni('2'));
    expect(new Set(huellas).size).toBe(5);
  });

  it('LoginRateLimitGuard limita a 30 intentos por DNI cada 15 minutos', () => {
    vi.useFakeTimers();
    try {
      const guard = new LoginRateLimitGuard();
      for (let tanda = 0; tanda < 3; tanda++) {
        for (let i = 0; i < 10; i++) {
          expect(guard.canActivate(mkCtxRuta('/api/auth/login', `5.5.${tanda}.${i}`, '30111222'))).toBe(true);
        }
        vi.advanceTimersByTime(61_000);
      }
      expect(() => guard.canActivate(mkCtxRuta('/api/auth/login', '6.6.6.6', '30111222'))).toThrow(HttpException);
      vi.advanceTimersByTime(15 * 60_000);
      expect(guard.canActivate(mkCtxRuta('/api/auth/login', '6.6.6.6', '30111222'))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('LoginRateLimitGuard cuenta cada endpoint por separado (bloquear el login no impide recuperar)', () => {
    const guard = new LoginRateLimitGuard();
    for (let i = 0; i < 10; i++) guard.canActivate(mkCtxRuta('/api/auth/login', '1.1.1.1', '30111222'));
    expect(() => guard.canActivate(mkCtxRuta('/api/auth/login', '1.1.1.1', '30111222'))).toThrow(HttpException);
    expect(guard.canActivate(mkCtxRuta('/api/auth/recuperar-clave', '1.1.1.1', '30111222'))).toBe(true);
  });

  it('LoginRateLimitGuard aísla intentosPorDni frente a inundación de IPs falsas', () => {
    const guard = new LoginRateLimitGuard();
    for (let i = 0; i < 5; i++) {
      expect(guard.canActivate(mkCtxRuta('/api/auth/login', `2.2.2.${i}`, '30999888'))).toBe(true);
    }
    const mapaIps = (guard as any).intentosPorClave as Map<string, number[]>;
    const mapaDni = (guard as any).intentosPorDni as Map<string, number[]>;
    for (let i = 0; i < 10_500; i++) {
      guard.canActivate(mkCtxRuta('/api/auth/login', `198.${(i >> 8) & 255}.${i & 255}.1`, ''));
    }
    expect(mapaIps.size).toBeLessThanOrEqual(10_000);
    expect(mapaDni.get('/api/auth/login|dni-15m:30999888')).toHaveLength(5);
  });

  it('LoginRateLimitGuard usa el último salto de X-Forwarded-For para evitar IP spoofing', () => {
    const guard = new LoginRateLimitGuard();
    // Si cambia la primera IP (falsificada por el cliente) pero el último salto del proxy es el mismo,
    // debe compartir el cubo ip-dni y bloquear al intento 11.
    for (let i = 0; i < 10; i++) {
      expect(
        guard.canActivate(mkCtxRuta('/api/auth/login', `198.51.100.${i}, 203.0.113.5`, '30555666')),
      ).toBe(true);
    }
    expect(() =>
      guard.canActivate(mkCtxRuta('/api/auth/login', '192.0.2.99, 203.0.113.5', '30555666')),
    ).toThrow(HttpException);
  });

  it('MailerService no escapa entidades HTML en el subject y valida protocolo de APP_URL', async () => {
    stubSmtpDePrueba();
    const sendMail = vi.fn().mockResolvedValue({});
    const mailer = new MailerService();
    (mailer as any).obtenerTransporter = () => ({ sendMail });
    vi.stubEnv('APP_URL', 'javascript:alert(1)');

    try {
      const ok = await mailer.enviarBienvenidaAlta({
        destinatario: 'familia@test.com',
        nombre: "O'Connor & Cía",
        apellido: 'Test\r\nInyectado',
        dni: '40111222',
      });
      expect(ok).toBe(true);
      const sent = sendMail.mock.calls[0][0];
      expect(sent.subject).toBe("¡Bienvenido/a al Grupo Scout Juan XXIII! - Alta de O'Connor & Cía Test Inyectado");
      expect(sent.subject).not.toContain('&#039;');
      expect(sent.subject).not.toContain('&amp;');
      expect(sent.html).toContain('href="http://localhost:5173"');
      expect(sent.html).not.toContain('javascript:');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('P1-6: cambiarClave y resetearClave incrementan tokenVersion y anulan enlaces de recuperación pendientes', async () => {
    const hash = await bcrypt.hash('ClaveVieja123', 4);
    const updateMock = vi.fn().mockResolvedValue({
      id: 7,
      dni: '40111222',
      nombre: 'Ana',
      apellido: 'Scout',
      requiereCambioClave: false,
      tokenVersion: 2,
      asignaciones: [],
    });
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 7,
          dni: '40111222',
          passwordHash: hash,
          activo: true,
        }),
        findFirst: vi.fn().mockResolvedValue({
          id: 7,
          dni: '40111222',
          nombre: 'Ana',
          apellido: 'Scout',
          asignaciones: [],
        }),
        update: updateMock,
      },
    };
    const jwt: any = { signAsync: vi.fn().mockResolvedValue('jwt-v2') };
    const service = new AuthService(prisma, jwt);

    await service.cambiarClave(
      { sub: 7, dni: '40111222', requiereCambioClave: true, asignaciones: [] },
      { claveActual: 'ClaveVieja123', claveNueva: 'NuevaClaveSegura1' },
    );
    expect(updateMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          tokenVersion: { increment: 1 },
          recuperoTokenHash: null,
          recuperoExpiraEn: null,
        }),
      }),
    );
    expect(jwt.signAsync).toHaveBeenCalledWith(expect.objectContaining({ tokenVersion: 2 }));

    const actorAdminReset: AuthUser = {
      sub: 1,
      dni: '11111111',
      requiereCambioClave: false,
      asignaciones: [
        {
          unidadId: 1,
          unidadNombre: 'Jefatura',
          rol: 'Admin',
          alcance: AlcanceRol.GLOBAL,
          permisos: ['padron.editar'],
        },
      ],
    };
    const resReset = await service.resetearClave(actorAdminReset, { tipo: 'GLOBAL' }, 7);
    expect(resReset.claveTemporal).toBeDefined();
    expect(resReset.claveTemporal).not.toBe('40111222');
    expect(resReset.claveTemporal?.length).toBeGreaterThanOrEqual(8);
    expect(updateMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          requiereCambioClave: true,
          tokenVersion: { increment: 1 },
          recuperoTokenHash: null,
          recuperoExpiraEn: null,
        }),
      }),
    );
  });

  it('MailerService.enviarNuevaClaveTemporal envía la nueva clave temporal escapando HTML', async () => {
    stubSmtpDePrueba();
    try {
      const sendMail = vi.fn().mockResolvedValue({});
      const mailer = new MailerService();
      (mailer as any).obtenerTransporter = () => ({ sendMail });

      const ok = await mailer.enviarNuevaClaveTemporal({
        destinatario: 'scout@test.com',
        nombre: 'Juan <script>',
        apellido: 'Pérez',
        dni: '40111222',
        claveTemporal: 'Temp#1234',
      });

      expect(ok).toBe(true);
      const sent = sendMail.mock.calls[0][0];
      expect(sent.to).toBe('scout@test.com');
      expect(sent.html).toContain('Temp#1234');
      expect(sent.html).toContain('40111222');
      expect(sent.html).not.toContain('<script>');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  const actorAdminReset: AuthUser = {
    sub: 1,
    dni: '11111111',
    requiereCambioClave: false,
    asignaciones: [
      {
        unidadId: 1,
        unidadNombre: 'Jefatura',
        rol: 'Admin',
        alcance: AlcanceRol.GLOBAL,
        permisos: ['padron.editar'],
      },
    ],
  };

  it('AuthService.resetearClave envía la nueva clave temporal por correo cuando el usuario tiene emailContacto', async () => {
    const prisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 7,
          dni: '40111222',
          nombre: 'Ana',
          apellido: 'Scout',
          emailContacto: 'ana@test.com',
          asignaciones: [],
        }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
    };
    const jwt: any = { signAsync: vi.fn() };
    const mailer: any = {
      enviarNuevaClaveTemporal: vi.fn().mockResolvedValue(true),
    };
    const service = new AuthService(prisma, jwt, mailer);

    const res = await service.resetearClave(
      actorAdminReset,
      { tipo: 'GLOBAL' },
      7,
    );

    expect(res.emailEnviado).toBe(true);
    expect(res.emailDestino).toBe('ana@test.com');
    expect(mailer.enviarNuevaClaveTemporal).toHaveBeenCalledWith({
      destinatario: 'ana@test.com',
      nombre: 'Ana',
      apellido: 'Scout',
      dni: '40111222',
      claveTemporal: res.claveTemporal,
    });
  });

  it('AuthService.resetearClave con soloPorCorreo=true omite claveTemporal y exige email y SMTP operativo', async () => {
    const prisma: any = {
      usuario: {
        findFirst: vi.fn().mockResolvedValue({
          id: 7,
          dni: '40111222',
          nombre: 'Ana',
          apellido: 'Scout',
          emailContacto: 'ana@test.com',
          asignaciones: [],
        }),
        update: vi.fn().mockResolvedValue({ id: 7 }),
      },
    };
    const jwt: any = { signAsync: vi.fn() };
    const mailer: any = {
      estaDisponibleParaEnvio: vi.fn().mockResolvedValue(true),
      enviarNuevaClaveTemporal: vi.fn().mockResolvedValue(true),
    };
    const service = new AuthService(prisma, jwt, mailer);

    const res = await service.resetearClave(
      actorAdminReset,
      { tipo: 'GLOBAL' },
      7,
      { soloPorCorreo: true },
    );

    expect(res.claveTemporal).toBeUndefined();
    expect(res.emailEnviado).toBe(true);
    expect(res.emailDestino).toBe('ana@test.com');
    expect(prisma.usuario.update).toHaveBeenCalledTimes(1);

    mailer.estaDisponibleParaEnvio.mockResolvedValue(false);
    await expect(
      service.resetearClave(
        actorAdminReset,
        { tipo: 'GLOBAL' },
        7,
        { soloPorCorreo: true },
      ),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.usuario.update).toHaveBeenCalledTimes(1);
  });

  it('AuthService.recuperarClave envía un enlace y NO cambia la contraseña ni cierra sesiones', async () => {
    const updateMock = vi.fn().mockResolvedValue({ id: 7 });
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 7,
          dni: '40111222',
          nombre: 'Ana',
          apellido: 'Scout',
          emailContacto: 'ana@test.com',
          activo: true,
        }),
        update: updateMock,
      },
    };
    const jwt: any = { signAsync: vi.fn() };
    const mailer: any = {
      estaDisponibleParaEnvio: vi.fn().mockResolvedValue(true),
      enviarEnlaceRecuperacion: vi.fn().mockResolvedValue(true),
    };
    const service = new AuthService(prisma, jwt, mailer);

    const res = await service.recuperarClave({ dni: '40111222' });
    expect(res.mensaje).toContain('Si el DNI corresponde');

    const data = updateMock.mock.calls[0][0].data;
    expect(Object.keys(data).sort()).toEqual(['recuperoExpiraEn', 'recuperoTokenHash']);
    expect(data.recuperoTokenHash).toMatch(/^[0-9a-f]{64}$/);
    const vigenciaMs = data.recuperoExpiraEn.getTime() - Date.now();
    expect(vigenciaMs).toBeGreaterThan(29 * 60_000);
    expect(vigenciaMs).toBeLessThanOrEqual(30 * 60_000);

    // El correo lleva el token en claro; en BD solo queda su hash.
    const { token } = mailer.enviarEnlaceRecuperacion.mock.calls[0][0];
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(createHash('sha256').update(token).digest('hex')).toBe(data.recuperoTokenHash);
  });

  it('AuthService.recuperarClave responde igual si el DNI no existe o no tiene correo, sin tocar la BD', async () => {
    const updateMock = vi.fn();
    const findUnique = vi.fn().mockResolvedValue(null);
    const prisma: any = { usuario: { findUnique, update: updateMock } };
    const mailer: any = {
      estaDisponibleParaEnvio: vi.fn().mockResolvedValue(true),
      enviarEnlaceRecuperacion: vi.fn(),
    };
    const service = new AuthService(prisma, { signAsync: vi.fn() } as any, mailer);

    const resInexistente = await service.recuperarClave({ dni: '99999999' });
    findUnique.mockResolvedValue({ id: 7, dni: '40111222', nombre: 'A', apellido: 'B', emailContacto: null, activo: true });
    const resSinCorreo = await service.recuperarClave({ dni: '40111222' });

    expect(resSinCorreo.mensaje).toBe(resInexistente.mensaje);
    expect(updateMock).not.toHaveBeenCalled();
    expect(mailer.enviarEnlaceRecuperacion).not.toHaveBeenCalled();
  });

  describe('AuthService.restablecerClave', () => {
    const token = 'token-de-prueba-suficientemente-largo-123';
    const hash = createHash('sha256').update(token).digest('hex');
    const usuarioBase = {
      id: 7,
      dni: '40111222',
      nombre: 'Ana',
      apellido: 'Scout',
      activo: true,
      tokenVersion: 3,
      requiereCambioClave: false,
      recuperoTokenHash: hash,
      recuperoExpiraEn: new Date(Date.now() + 10 * 60_000),
      asignaciones: [],
    };
    const crear = (usuario: any, count = 1) => {
      const prisma: any = {
        usuario: {
          findUnique: vi.fn().mockResolvedValue(usuario),
          updateMany: vi.fn().mockResolvedValue({ count }),
          findUniqueOrThrow: vi.fn().mockResolvedValue({ ...usuario, tokenVersion: 4 }),
        },
      };
      const jwt: any = { signAsync: vi.fn().mockResolvedValue('jwt-mock-token') };
      return { prisma, service: new AuthService(prisma, jwt) };
    };

    it('guarda la nueva clave, consume el enlace, cierra otras sesiones e inicia sesión', async () => {
      const { prisma, service } = crear(usuarioBase);
      const sesion = await service.restablecerClave({ token, claveNueva: 'NuevaClave123' });

      expect(prisma.usuario.findUnique).toHaveBeenCalledWith({ where: { recuperoTokenHash: hash } });
      const args = prisma.usuario.updateMany.mock.calls[0][0];
      expect(args.where).toEqual({ id: 7, recuperoTokenHash: hash });
      expect(args.data).toMatchObject({
        requiereCambioClave: false,
        tokenVersion: { increment: 1 },
        recuperoTokenHash: null,
        recuperoExpiraEn: null,
      });
      expect(await bcrypt.compare('NuevaClave123', args.data.passwordHash)).toBe(true);
      expect(sesion.accessToken).toBe('jwt-mock-token');
      expect(sesion.usuario.id).toBe(7);
    });

    it('rechaza enlaces inexistentes, vencidos, de usuarios inactivos o ya usados', async () => {
      const casos = [
        crear(null),
        crear({ ...usuarioBase, recuperoExpiraEn: new Date(Date.now() - 1000) }),
        crear({ ...usuarioBase, activo: false }),
        crear(usuarioBase, 0), // otro pedido lo consumió en paralelo
      ];
      for (const { service } of casos) {
        await expect(service.restablecerClave({ token, claveNueva: 'NuevaClave123' })).rejects.toThrow(
          /no es válido o ya venció/,
        );
      }
      expect(casos[0].prisma.usuario.updateMany).not.toHaveBeenCalled();
      expect(casos[1].prisma.usuario.updateMany).not.toHaveBeenCalled();
    });

    it('no permite usar el DNI como contraseña', async () => {
      const { prisma, service } = crear(usuarioBase);
      await expect(service.restablecerClave({ token, claveNueva: '40111222' })).rejects.toThrow(/DNI/);
      expect(prisma.usuario.updateMany).not.toHaveBeenCalled();
    });
  });

  it('MailerService cifra la contraseña SMTP en BD y nunca expone el secreto en obtenerConfiguracionPublica', async () => {
    let guardado: any = null;
    const prismaMock: any = {
      configuracionCorreo: {
        findUnique: vi.fn().mockImplementation(async () => guardado),
        upsert: vi.fn().mockImplementation(async ({ create }: any) => {
          guardado = { id: 1, ...create, updatedAt: new Date() };
          return guardado;
        }),
      },
    };
    const mailer = new MailerService(prismaMock);
    vi.stubEnv('CORS_ORIGIN', 'https://scout.test');

    const publica = await mailer.guardarConfiguracion({
      habilitado: true,
      host: 'smtp.gmail.com',
      port: 587,
      user: 'grupo@gmail.com',
      pass: 'secreto-smtp-1234',
      from: '"Grupo" <grupo@gmail.com>',
      appUrl: 'https://scout.test',
    });

    expect(guardado.passEncrypted).toBeTruthy();
    expect(guardado.passEncrypted).not.toContain('secreto-smtp-1234');
    expect(publica).toEqual({
      habilitado: true,
      host: 'smtp.gmail.com',
      port: 587,
      user: 'grupo@gmail.com',
      tienePassword: true,
      from: '"Grupo" <grupo@gmail.com>',
      appUrl: 'https://scout.test',
      fuente: 'db',
    });
    expect(await mailer.estaDisponibleParaEnvio()).toBe(true);
    vi.unstubAllEnvs();
  });
});

describe('Etapa 3: JWT liviano, Cookie-Only y Revocación Real en Logout', () => {
  it('ARQ-06: emitirSesion firma solo { sub, dni, tokenVersion, sesionDesde } sin asignaciones ni permisos en el JWT', async () => {
    const hash = await bcrypt.hash('scout2026', 6);
    const signAsync = vi.fn().mockResolvedValue('jwt-liviano');
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          dni: '40111222',
          nombre: 'Juan',
          apellido: 'Pérez',
          passwordHash: hash,
          activo: true,
          requiereCambioClave: false,
          tokenVersion: 4,
          asignaciones: [
            {
              unidadId: 1,
              unidad: { id: 1, nombre: 'Manada', activa: true },
              rol: {
                id: 2,
                nombre: 'Educador de Rama',
                tipoMiembro: 'EDUCADOR',
                requiereRama: true,
                tipoUnidad: 'SECCION_RAMA',
                activo: true,
                alcancePorDefecto: AlcanceRol.UNIDAD,
                permisos: [{ permiso: { clave: 'padron.ver' } }],
              },
            },
          ],
        }),
      },
    };
    const service = new AuthService(prisma, { signAsync } as any);
    const sesion = await service.login({ dni: '40111222', password: 'scout2026' });

    expect(signAsync).toHaveBeenCalledTimes(1);
    expect(signAsync).toHaveBeenCalledWith({
      sub: 5,
      dni: '40111222',
      tokenVersion: 4,
      sesionDesde: expect.any(Number),
    });
    expect(sesion.asignaciones).toHaveLength(1);

    // Renovar desde /auth/me conserva el inicio de la sesión (no la extiende para siempre).
    await service.perfil({ sub: 5, dni: '40111222', requiereCambioClave: false, asignaciones: [], sesionDesde: 1_700_000_000 });
    expect(signAsync).toHaveBeenLastCalledWith(expect.objectContaining({ sesionDesde: 1_700_000_000 }));
  });

  it('A7 & COD-05: logout revoca solo el sid actual por defecto y todosLosDispositivos revoca tokenVersion, sesiones y push', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const sesionFindFirst = vi.fn().mockResolvedValue({ id: 'sid-activo' });
    const sesionDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const pushDeleteMany = vi.fn().mockResolvedValue({ count: 2 });
    const verifyAsync = vi
      .fn()
      .mockResolvedValueOnce({ sub: 5, dni: '40111222', tokenVersion: 4, sid: 'sid-activo' })
      .mockResolvedValueOnce({ sub: 5, dni: '40111222', tokenVersion: 4, sid: 'sid-activo' })
      .mockResolvedValueOnce({ sub: 5, dni: '40111222', tokenVersion: 4, sid: 'sid-revocado' })
      .mockResolvedValueOnce({ sub: 5, dni: '40111222', tokenVersion: 3 })
      .mockRejectedValueOnce(new Error('expired'));
    const prisma: any = {
      usuario: { updateMany },
      sesionUsuario: { findFirst: sesionFindFirst, deleteMany: sesionDeleteMany },
      suscripcionPush: { deleteMany: pushDeleteMany },
    };
    const service = new AuthService(prisma, { verifyAsync } as any);

    // Logout normal: solo cierra la sesión de este dispositivo, no incrementa tokenVersion.
    await expect(service.logout('token-valido')).resolves.toBe(5);
    expect(updateMany).not.toHaveBeenCalled();
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { id: 'sid-activo', usuarioId: 5 } });
    expect(pushDeleteMany).not.toHaveBeenCalled();

    // Logout global: valida sid activo, incrementa tokenVersion y borra todas las sesiones y push.
    await expect(
      service.logout('token-valido', { todosLosDispositivos: true }),
    ).resolves.toBe(5);
    expect(sesionFindFirst).toHaveBeenCalledWith({
      where: { id: 'sid-activo', usuarioId: 5, expiraEn: { gt: expect.any(Date) } },
      select: { id: true },
    });
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 5, tokenVersion: 4 },
      data: { tokenVersion: { increment: 1 } },
    });
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 5 } });
    expect(pushDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 5 } });

    // Logout global con sid ya revocado: no toca tokenVersion ni otras sesiones.
    sesionFindFirst.mockResolvedValueOnce(null);
    await expect(
      service.logout('token-revocado', { todosLosDispositivos: true }),
    ).resolves.toBeNull();
    expect(updateMany).toHaveBeenCalledTimes(1);

    // Logout global con token legacy (sin sid) y tokenVersion desactualizado (count: 0):
    // no borra sesiones nuevas ni suscripciones push.
    updateMany.mockResolvedValueOnce({ count: 0 });
    sesionDeleteMany.mockClear();
    pushDeleteMany.mockClear();
    await expect(
      service.logout('token-legacy-revocado', { todosLosDispositivos: true }),
    ).resolves.toBeNull();
    expect(sesionDeleteMany).not.toHaveBeenCalled();
    expect(pushDeleteMany).not.toHaveBeenCalled();

    await expect(service.logout('token-vencido')).resolves.toBeNull();
    await expect(service.logout(null)).resolves.toBeNull();
    expect(updateMany).toHaveBeenCalledTimes(2);
  });

  it('login crea un sid en sesionUsuario y lo incluye en JWT y cuentaBundle', async () => {
    const hash = await bcrypt.hash('scout2026', 6);
    const sesionCreate = vi.fn().mockResolvedValue({});
    const sesionDeleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          dni: '40111222',
          nombre: 'Juan',
          apellido: 'Pérez',
          passwordHash: hash,
          activo: true,
          requiereCambioClave: false,
          tokenVersion: 2,
          asignaciones: [],
        }),
      },
      sesionUsuario: { create: sesionCreate, deleteMany: sesionDeleteMany },
    };
    const jwt: any = { signAsync: vi.fn().mockResolvedValue('jwt-con-sid') };
    const service = new AuthService(prisma, jwt);

    const sesion = await service.login({ dni: '40111222', password: 'scout2026' });
    expect(sesionCreate).toHaveBeenCalledTimes(1);
    const sid = sesionCreate.mock.calls[0][0].data.id;
    expect(typeof sid).toBe('string');
    expect(sid.length).toBeGreaterThanOrEqual(20);
    expect(jwt.signAsync).toHaveBeenCalledWith(expect.objectContaining({ sub: 5, sid }));
    expect(sesion.cuentaBundle?.sid).toBe(sid);
  });

  it('cambiarClave, restablecerClave y resetearClave eliminan sesiones previas en sesionUsuario', async () => {
    const hash = await bcrypt.hash('ClaveVieja123', 4);
    const tokenRecupero = 'token-recupero-sesiones-123456';
    const hashRecupero = createHash('sha256').update(tokenRecupero).digest('hex');
    const sesionCreate = vi.fn().mockResolvedValue({});
    const sesionDeleteMany = vi.fn().mockResolvedValue({ count: 2 });
    const usuarioActualizado = {
      id: 7,
      dni: '40111222',
      nombre: 'Ana',
      apellido: 'Scout',
      passwordHash: hash,
      activo: true,
      requiereCambioClave: false,
      tokenVersion: 2,
      recuperoTokenHash: hashRecupero,
      recuperoExpiraEn: new Date(Date.now() + 60_000),
      asignaciones: [],
    };
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue(usuarioActualizado),
        findUniqueOrThrow: vi.fn().mockResolvedValue(usuarioActualizado),
        findFirst: vi.fn().mockResolvedValue(usuarioActualizado),
        update: vi.fn().mockResolvedValue(usuarioActualizado),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      sesionUsuario: { create: sesionCreate, deleteMany: sesionDeleteMany },
    };
    const jwt: any = { signAsync: vi.fn().mockResolvedValue('jwt-v2') };
    const service = new AuthService(prisma, jwt);

    await service.cambiarClave(
      { sub: 7, dni: '40111222', requiereCambioClave: true, asignaciones: [] },
      { claveActual: 'ClaveVieja123', claveNueva: 'NuevaClaveSegura1' },
    );
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 7 } });

    sesionDeleteMany.mockClear();
    await service.restablecerClave({ token: tokenRecupero, claveNueva: 'OtraClaveSegura1' });
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 7 } });

    sesionDeleteMany.mockClear();
    await service.resetearClave(
      {
        sub: 1,
        dni: '11111111',
        requiereCambioClave: false,
        asignaciones: [
          {
            unidadId: 1,
            unidadNombre: 'Jefatura',
            rol: 'Admin',
            alcance: AlcanceRol.GLOBAL,
            permisos: ['padron.editar'],
          },
        ],
      },
      { tipo: 'GLOBAL' },
      7,
    );
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 7 } });
  });

  it('A7: AuthController responde solo cookie HttpOnly (sin accessToken en JSON), logout normal revoca solo el dispositivo/bundle y todosLosDispositivos revoca todo', async () => {
    const hash = await bcrypt.hash('scout2026', 6);
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const sesionCreate = vi.fn().mockResolvedValue({});
    const sesionDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const sesionFindFirst = vi.fn().mockResolvedValue({ id: 'sid-1' });
    const pushDeleteMany = vi.fn().mockResolvedValue({ count: 1 });
    const prisma: any = {
      usuario: {
        findUnique: vi.fn().mockResolvedValue({
          id: 5,
          dni: '40111222',
          nombre: 'Juan',
          apellido: 'Pérez',
          passwordHash: hash,
          activo: true,
          requiereCambioClave: false,
          tokenVersion: 2,
          asignaciones: [],
        }),
        updateMany,
      },
      sesionUsuario: {
        create: sesionCreate,
        deleteMany: sesionDeleteMany,
        findFirst: sesionFindFirst,
      },
      suscripcionPush: { deleteMany: pushDeleteMany },
    };
    const nowS = Math.floor(Date.now() / 1000);
    const jwt: any = {
      signAsync: vi.fn().mockResolvedValue('cookie-jwt-secret'),
      verifyAsync: vi.fn().mockImplementation(async (tok: string) => {
        if (tok === 'bundle-jwt') {
          return {
            tipo: 'cuentas_bundle',
            cuentas: [
              { sub: 5, dni: '40111222', tokenVersion: 2, sesionDesde: nowS, sid: 'sid-1' },
              { sub: 8, dni: '40999888', tokenVersion: 1, sesionDesde: nowS, sid: 'sid-2' },
            ],
          };
        }
        return { sub: 5, dni: '40111222', tokenVersion: 2, sesionDesde: nowS, sid: 'sid-1' };
      }),
    };
    const authService = new AuthService(prisma, jwt);
    const controller = new AuthController(authService);

    const resMock: any = { cookie: vi.fn(), clearCookie: vi.fn() };
    const loginBody: any = await controller.login(
      { dni: '40111222', password: 'scout2026' },
      { headers: {} } as any,
      resMock,
    );
    expect(resMock.cookie).toHaveBeenCalledWith(
      'scout_dispositivo',
      huellaDni('40111222'),
      expect.objectContaining({ httpOnly: true, path: '/api/auth' }),
    );

    expect(resMock.cookie).toHaveBeenCalledWith(
      'scout_access_token',
      'cookie-jwt-secret',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' }),
    );
    expect(loginBody.accessToken).toBeUndefined();
    expect(loginBody.usuario).toEqual({ id: 5, dni: '40111222', nombre: 'Juan', apellido: 'Pérez' });

    const meBody: any = await controller.me(
      { sub: 5, dni: '40111222', requiereCambioClave: false, asignaciones: [], sid: 'sid-1' },
      { headers: {} } as any,
      resMock,
    );
    expect(meBody.accessToken).toBeUndefined();

    // Logout por defecto: solo revoca los sid de este navegador/bundle, no incrementa tokenVersion.
    const logoutRes = await controller.logout(
      { headers: { cookie: 'scout_access_token=cookie-jwt-secret; scout_cuentas_bundle=bundle-jwt' } } as any,
      resMock,
    );
    expect(updateMany).not.toHaveBeenCalled();
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { id: 'sid-1', usuarioId: 5 } });
    expect(sesionDeleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { id: 'sid-1', usuarioId: 5 },
          { id: 'sid-2', usuarioId: 8 },
        ],
      },
    });
    expect(resMock.clearCookie).toHaveBeenCalledWith(
      'scout_access_token',
      expect.objectContaining({ httpOnly: true, sameSite: 'lax', path: '/' }),
    );
    expect(logoutRes).toEqual({ ok: true });

    // Logout en todos los dispositivos: incrementa tokenVersion y borra todas las sesiones + push.
    const logoutTodosRes = await controller.logout(
      { headers: { cookie: 'scout_access_token=cookie-jwt-secret' } } as any,
      resMock,
      { todasLasCuentas: false, todosLosDispositivos: true, cambiarASiguiente: false },
    );
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: 5, tokenVersion: 2 },
      data: { tokenVersion: { increment: 1 } },
    });
    expect(sesionDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 5 } });
    expect(pushDeleteMany).toHaveBeenCalledWith({ where: { usuarioId: 5 } });
    expect(logoutTodosRes).toEqual({ ok: true });
  });
});
