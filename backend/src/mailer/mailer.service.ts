import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import * as crypto from 'node:crypto';
import * as dns from 'node:dns';
import * as net from 'node:net';
import * as nodemailer from 'nodemailer';
import { crearVerificadorOrigen, normalizarOrigen } from '../common/http/origenes.js';
import { env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { GuardarConfigCorreoDto } from './mailer.dto.js';

export interface DatosEmailBienvenida {
  destinatario: string;
  nombre: string;
  apellido: string;
  dni: string;
  claveTemporal?: string;
  unidadNombre?: string;
  rolNombre?: string;
}

export interface DatosEmailNuevaClave {
  destinatario: string;
  nombre: string;
  apellido: string;
  dni: string;
  claveTemporal: string;
}

export interface DatosEmailEnlaceRecuperacion {
  destinatario: string;
  nombre: string;
  apellido: string;
  token: string;
  vigenciaMinutos: number;
}

export interface DatosEmailRecibo {
  destinatario: string;
  nombre: string;
  numero: string;
  monto: string;
  conceptos: string;
  nombreArchivo: string;
  pdf: Buffer;
}

export interface DatosEmailAviso {
  titulo: string;
  mensaje: string;
  prioridad: 'NORMAL' | 'IMPORTANTE' | 'URGENTE';
  unidadNombre?: string | null;
  remitenteNombre: string;
}

export interface ConfiguracionCorreoPublica {
  habilitado: boolean;
  host: string;
  port: number;
  user: string;
  tienePassword: boolean;
  from: string;
  appUrl: string;
  fuente: 'db' | 'env' | 'sin_configurar';
}

interface ConfiguracionCorreoInterna {
  habilitado: boolean;
  host?: string;
  port: number;
  user?: string;
  pass?: string;
  from?: string;
  appUrl: string;
  fuente: 'db' | 'env' | 'sin_configurar';
}

function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizarAsuntoTextoPlano(text?: string | null): string {
  return String(text ?? '')
    .replace(/[\r\n]+/g, ' ')
    .trim();
}

function esIpPrivadaOInterna(ip: string): boolean {
  const limpio = ip.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!net.isIP(limpio)) return false;
  if (limpio.startsWith('::ffff:')) {
    const resto = limpio.slice(7);
    if (net.isIPv4(resto)) return esIpPrivadaOInterna(resto);
    // Formato hexadecimal ::ffff:XXXX:XXXX (ej. ::ffff:7f00:1 o ::ffff:a9fe:a9fe)
    const m = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(resto);
    if (m) {
      const hi = parseInt(m[1], 16);
      const lo = parseInt(m[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return esIpPrivadaOInterna(ipv4);
    }
    return true;
  }
  if (net.isIPv4(limpio)) {
    const [a, b] = limpio.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  return (
    limpio === '::' ||
    limpio === '::1' ||
    /^fe[89ab][0-9a-f]:/.test(limpio) ||
    limpio.startsWith('fc') ||
    limpio.startsWith('fd')
  );
}

function esHostSmtpInterno(rawHost?: string | null): boolean {
  const host = rawHost?.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return false;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }
  return esIpPrivadaOInterna(host);
}

function appUrlPermitida(url: string): boolean {
  const origen = normalizarOrigen(url);
  if (!origen) return false;
  return crearVerificadorOrigen({
    corsOrigin: process.env.CORS_ORIGIN ?? env.CORS_ORIGIN,
    appUrl: process.env.APP_URL ?? env.APP_URL,
    produccion: process.env.NODE_ENV === 'production',
  })(origen);
}

function validarHttpUrl(rawUrl?: string | null): string {
  const candidate = rawUrl?.trim();
  if (!candidate) return 'http://localhost:5173';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return candidate;
    }
  } catch {
    // Fallback a localhost por URL malformada
  }
  return 'http://localhost:5173';
}

/**
 * Clave para cifrar secretos en BD. Con ENCRYPTION_KEY, rotar JWT_SECRET ya no rompe el correo;
 * sin ella se mantiene la clave derivada de JWT_SECRET de siempre.
 */
function derivarClaveCifrado(): Buffer {
  return crypto.createHash('sha256').update(env.ENCRYPTION_KEY ?? env.JWT_SECRET).digest();
}

/** Clave anterior (derivada de JWT_SECRET), para leer lo cifrado antes de configurar ENCRYPTION_KEY. */
function derivarClaveCifradoAnterior(): Buffer | null {
  return env.ENCRYPTION_KEY ? crypto.createHash('sha256').update(env.JWT_SECRET).digest() : null;
}

function cifrarSecreto(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivarClaveCifrado(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/** Descifra con la clave actual y, si falla, con la anterior (indica cuál sirvió para poder migrarlo). */
function descifrarSecretoConMigracion(
  payload?: string | null,
): { valor?: string; conClaveAnterior: boolean } {
  const valor = descifrarSecreto(payload, derivarClaveCifrado());
  if (valor !== undefined) return { valor, conClaveAnterior: false };
  const anterior = derivarClaveCifradoAnterior();
  const valorAnterior = anterior ? descifrarSecreto(payload, anterior) : undefined;
  return { valor: valorAnterior, conClaveAnterior: valorAnterior !== undefined };
}

function descifrarSecreto(payload: string | null | undefined, clave: Buffer): string | undefined {
  if (!payload) return undefined;
  const parts = payload.split(':');
  if (parts.length !== 3) return undefined;
  try {
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      clave,
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return undefined;
  }
}

const BREVO_API_URL = 'https://api.brevo.com/v3/smtp/email';

function esModoBrevoApi(config: Pick<ConfiguracionCorreoInterna, 'host' | 'pass'>): boolean {
  const host = config.host?.trim().toLowerCase();
  const pass = config.pass?.trim();
  return Boolean(pass && (host === 'api.brevo.com' || pass.startsWith('xkeysib-')));
}

function parsearRemitenteBrevo(rawFrom: string): { name?: string; email: string } {
  const trimmed = rawFrom.trim();
  const match = /^(?:"?([^"<]+?)"?\s*)?<([^<>@\s]+@[^<>@\s]+)>$/.exec(trimmed);
  if (match) {
    const name = match[1]?.trim();
    const email = match[2].trim();
    return name ? { name, email } : { email };
  }
  return { email: trimmed };
}

/** Error de configuración armado por este servicio: su mensaje es seguro para mostrarle al admin. */
class ErrorConfiguracionCorreo extends Error {}

/**
 * Motivo de una falla de envío para mostrar en la app. El mensaje crudo de la conexión (direcciones,
 * puertos, respuestas del servidor) queda solo en el log: devolverlo convertía la prueba de correo
 * en un escáner de la red interna.
 */
export function motivoFallaCorreo(err: unknown): string {
  if (err instanceof ErrorConfiguracionCorreo) return err.message;
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case 'EAUTH':
      return 'el servidor rechazó el usuario o la contraseña.';
    case 'EENVELOPE':
      return 'el servidor rechazó el remitente o el destinatario.';
    case 'ECONNECTION':
    case 'ETIMEDOUT':
    case 'ESOCKET':
    case 'EDNS':
    case 'ECONNREFUSED':
    case 'ENOTFOUND':
      return 'no se pudo conectar con el servidor de correo. Revisá el servidor y el puerto.';
    case 'ETLS':
      return 'falló la conexión segura (TLS) con el servidor de correo. Revisá el puerto.';
    default:
      return 'error con el servidor de correo.';
  }
}

function tieneCredencialesEnvio(
  config: Pick<ConfiguracionCorreoInterna, 'host' | 'user' | 'pass' | 'from'>,
): boolean {
  if (esModoBrevoApi(config)) {
    const remitente = parsearRemitenteBrevo(config.from?.trim() || config.user?.trim() || '');
    return Boolean(config.pass?.trim() && remitente.email.includes('@'));
  }
  return Boolean(config.host?.trim() && config.user?.trim() && config.pass);
}

@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);
  private cachedTransporter: nodemailer.Transporter | null = null;
  private cachedConfigKey = '';

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  private leerConfigEnv(): ConfiguracionCorreoInterna {
    const host = (env.SMTP_HOST ?? process.env.SMTP_HOST)?.trim() || undefined;
    const port = Number(env.SMTP_PORT || process.env.SMTP_PORT || 587);
    const user = (env.SMTP_USER ?? process.env.SMTP_USER)?.trim() || undefined;
    const pass = env.SMTP_PASS ?? process.env.SMTP_PASS ?? undefined;
    const from = (env.SMTP_FROM ?? process.env.SMTP_FROM)?.trim() || undefined;
    const appUrl = validarHttpUrl(process.env.APP_URL ?? env.APP_URL);
    const configurada = tieneCredencialesEnvio({ host, user, pass, from });
    return {
      habilitado: true,
      host,
      port,
      user,
      pass,
      from,
      appUrl,
      fuente: configurada ? 'env' : 'sin_configurar',
    };
  }

  private async resolverConfiguracionActiva(): Promise<ConfiguracionCorreoInterna> {
    const fallbackEnv = this.leerConfigEnv();

    if (typeof this.prisma?.configuracionCorreo?.findUnique !== 'function') {
      return fallbackEnv;
    }

    try {
      const db = await this.prisma.configuracionCorreo.findUnique({ where: { id: 1 } });
      if (!db) return fallbackEnv;

      const dbHost = db.host?.trim() || undefined;
      const dbUser = db.user?.trim() || undefined;
      const { valor: dbPass, conClaveAnterior } = descifrarSecretoConMigracion(db.passEncrypted);
      if (dbPass && conClaveAnterior) {
        // Se configuró ENCRYPTION_KEY: se re-cifra una sola vez para no depender más de JWT_SECRET.
        await this.prisma.configuracionCorreo
          .update({ where: { id: 1 }, data: { passEncrypted: cifrarSecreto(dbPass) } })
          .catch(() => undefined);
      }
      const dbFrom = db.from?.trim() || undefined;
      const dbAppUrl = db.appUrl?.trim() ? validarHttpUrl(db.appUrl) : fallbackEnv.appUrl;

      if (
        tieneCredencialesEnvio({
          host: dbHost,
          user: dbUser,
          pass: dbPass,
          from: dbFrom || fallbackEnv.from,
        })
      ) {
        return {
          habilitado: db.habilitado,
          host: dbHost,
          port: db.port || 587,
          user: dbUser,
          pass: dbPass,
          from: dbFrom || fallbackEnv.from,
          appUrl: dbAppUrl,
          fuente: 'db',
        };
      }

      // Una configuración de servidor guardada en la BD, aunque esté incompleta, nunca se completa con
      // las credenciales del entorno: si no, un host cargado desde la app recibiría el usuario y la
      // clave SMTP del servidor. Las del entorno se usan solo si la BD no define servidor alguno.
      if (dbHost || dbUser || dbPass) {
        return {
          habilitado: db.habilitado,
          host: dbHost,
          port: db.port || 587,
          user: dbUser,
          pass: dbPass,
          from: dbFrom || fallbackEnv.from,
          appUrl: dbAppUrl,
          fuente: 'sin_configurar',
        };
      }
      return {
        ...fallbackEnv,
        habilitado: db.habilitado,
        from: dbFrom ?? fallbackEnv.from,
        appUrl: dbAppUrl,
      };
    } catch (err: any) {
      this.logger.warn(`No se pudo leer configuracion_correo de BD: ${err?.message || err}`);
      return fallbackEnv;
    }
  }

  private async resolverHostSmtpSeguro(host: string): Promise<string> {
    if (esHostSmtpInterno(host)) {
      throw new ErrorConfiguracionCorreo('El servidor SMTP apunta a una dirección interna no permitida.');
    }
    const sinCorchetes = host.trim().replace(/^\[|\]$/g, '');
    if (net.isIP(sinCorchetes)) {
      if (esIpPrivadaOInterna(sinCorchetes)) {
        throw new ErrorConfiguracionCorreo('El servidor SMTP apunta a una dirección interna no permitida.');
      }
      return sinCorchetes;
    }
    let direcciones: dns.LookupAddress[];
    try {
      direcciones = await dns.promises.lookup(host, { all: true });
    } catch {
      throw new ErrorConfiguracionCorreo('No se pudo resolver el servidor SMTP configurado.');
    }
    if (!Array.isArray(direcciones) || direcciones.length === 0) {
      throw new ErrorConfiguracionCorreo('No se pudo resolver el servidor SMTP configurado.');
    }
    if (direcciones.some((d) => esIpPrivadaOInterna(d.address))) {
      throw new ErrorConfiguracionCorreo('El servidor SMTP resuelve a una IP interna no permitida.');
    }
    // IPv4 primero: el DNS suele listar antes la IPv6 y el hosting puede no tener salida IPv6.
    return (direcciones.find((d) => d.family === 4) ?? direcciones[0]).address;
  }

  private async obtenerTransporter(config?: ConfiguracionCorreoInterna): Promise<nodemailer.Transporter | null> {
    const resolved = config ?? this.leerConfigEnv();
    const host = resolved.host?.trim();
    const port = Number(resolved.port || 587);
    const user = resolved.user?.trim();
    const pass = resolved.pass;

    if (!resolved.habilitado || !host || !user || !pass) {
      return null;
    }

    const ipValidada = await this.resolverHostSmtpSeguro(host);
    const passDigest = crypto.createHash('sha256').update(pass).digest('hex').slice(0, 12);
    const configKey = `${host}:${ipValidada}:${port}:${user}:${passDigest}`;
    if (this.cachedTransporter && this.cachedConfigKey === configKey) {
      return this.cachedTransporter;
    }

    this.cachedTransporter = nodemailer.createTransport({
      host: ipValidada,
      port,
      secure: port === 465,
      auth: { user, pass },
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      ...(ipValidada !== host ? { tls: { servername: host } } : {}),
    });
    this.cachedConfigKey = configKey;
    return this.cachedTransporter;
  }

  private async enviarViaBrevoApi(
    config: ConfiguracionCorreoInterna,
    params: {
      from: string;
      to: string;
      subject: string;
      html: string;
      adjuntos?: { filename: string; content: Buffer; contentType: string }[];
    },
  ): Promise<void> {
    const sender = parsearRemitenteBrevo(params.from);
    if (!sender.email || !sender.email.includes('@')) {
      throw new ErrorConfiguracionCorreo('Falta configurar un Remitente (From) con email verificado en Brevo.');
    }

    const apiKey = config.pass!.trim();
    if (apiKey.startsWith('xsmtpsib-')) {
      throw new ErrorConfiguracionCorreo(
        'La clave guardada es una clave SMTP (xsmtpsib-...). Para Brevo API HTTPS necesitás una API Key (xkeysib-...) de la pestaña "Claves API".',
      );
    }

    const body: Record<string, unknown> = {
      sender,
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
    };
    if (params.adjuntos?.length) {
      body.attachment = params.adjuntos.map((adj) => ({
        name: adj.filename,
        content: adj.content.toString('base64'),
      }));
    }

    const response = await fetch(BREVO_API_URL, {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      let detalle = `HTTP ${response.status}`;
      try {
        const data = (await response.json()) as { message?: string; code?: string };
        if (data?.message) {
          detalle = data.code ? `${data.code}: ${data.message}` : data.message;
        }
      } catch {
        // Ignorar si el cuerpo no es JSON válido
      }
      if (response.status === 401) {
        throw new ErrorConfiguracionCorreo(
          `Brevo rechazó la API Key (${detalle}). Verificá haber pegado una API Key válida (xkeysib-...) de la pestaña "Claves API".`,
        );
      }
      throw new ErrorConfiguracionCorreo(`Brevo API rechazó el envío (${detalle})`);
    }
  }

  private async despacharCorreo(
    config: ConfiguracionCorreoInterna,
    params: {
      from: string;
      to: string;
      subject: string;
      html: string;
      adjuntos?: { filename: string; content: Buffer; contentType: string }[];
    },
  ): Promise<void> {
    if (esModoBrevoApi(config)) {
      await this.enviarViaBrevoApi(config, params);
      return;
    }

    const transporter = await this.obtenerTransporter(config);
    if (!transporter) {
      throw new ErrorConfiguracionCorreo('Configuración SMTP incompleta.');
    }

    await transporter.sendMail({
      from: params.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(params.adjuntos?.length ? { attachments: params.adjuntos } : {}),
    });
  }

  async estaDisponibleParaEnvio(): Promise<boolean> {
    const config = await this.resolverConfiguracionActiva();
    return Boolean(config.habilitado && tieneCredencialesEnvio(config));
  }

  async obtenerConfiguracionPublica(): Promise<ConfiguracionCorreoPublica> {
    const config = await this.resolverConfiguracionActiva();
    return {
      habilitado: config.habilitado,
      host: config.host ?? '',
      port: config.port,
      user: config.user ?? '',
      tienePassword: Boolean(config.pass),
      from: config.from ?? '',
      appUrl: config.appUrl,
      fuente: config.fuente,
    };
  }

  async guardarConfiguracion(dto: GuardarConfigCorreoDto): Promise<ConfiguracionCorreoPublica> {
    if (!this.prisma?.configuracionCorreo) {
      throw new BadRequestException('Servicio de base de datos no disponible');
    }

    const actual = await this.prisma.configuracionCorreo.findUnique({ where: { id: 1 } });
    if (esHostSmtpInterno(dto.host)) {
      throw new BadRequestException('El servidor SMTP no puede apuntar a direcciones locales o internas.');
    }
    const cambioHost = (dto.host?.trim() || null) !== (actual?.host?.trim() || null);
    const cambioUser = (dto.user?.trim() || null) !== (actual?.user?.trim() || null);
    if (
      (cambioHost || cambioUser) &&
      actual?.passEncrypted &&
      dto.pass !== null &&
      !(typeof dto.pass === 'string' && dto.pass.length > 0)
    ) {
      throw new BadRequestException(
        'Al cambiar el servidor o usuario SMTP debés volver a ingresar la contraseña.',
      );
    }
    // Los correos de recuperación llevan el enlace con el token a APP_URL: cambiarla a un dominio
    // ajeno permitiría robar cuentas. Solo se acepta uno de los orígenes configurados en el servidor.
    const appUrlNueva = dto.appUrl?.trim() || null;
    if (appUrlNueva && appUrlNueva !== (actual?.appUrl?.trim() || null) && !appUrlPermitida(appUrlNueva)) {
      throw new BadRequestException(
        'La URL de la app debe ser uno de los dominios configurados en el servidor (APP_URL o CORS_ORIGIN)',
      );
    }
    const passEncrypted =
      dto.pass === null
        ? null
        : typeof dto.pass === 'string' && dto.pass.length > 0
          ? cifrarSecreto(dto.pass)
          : (actual?.passEncrypted ?? null);

    await this.prisma.configuracionCorreo.upsert({
      where: { id: 1 },
      create: {
        id: 1,
        habilitado: dto.habilitado,
        host: dto.host ?? null,
        port: dto.port,
        user: dto.user ?? null,
        passEncrypted,
        from: dto.from ?? null,
        appUrl: dto.appUrl ?? null,
      },
      update: {
        habilitado: dto.habilitado,
        host: dto.host ?? null,
        port: dto.port,
        user: dto.user ?? null,
        passEncrypted,
        from: dto.from ?? null,
        appUrl: dto.appUrl ?? null,
      },
    });

    this.cachedTransporter = null;
    this.cachedConfigKey = '';
    return this.obtenerConfiguracionPublica();
  }

  async enviarCorreoPrueba(destinatario: string): Promise<{ ok: true; mensaje: string }> {
    const destino = destinatario.trim();
    const config = await this.resolverConfiguracionActiva();
    if (!config.habilitado) {
      throw new BadRequestException('El envío automático de correos está deshabilitado.');
    }

    const configActiva = { ...config, habilitado: true };
    if (!tieneCredencialesEnvio(configActiva)) {
      const msg = esModoBrevoApi(configActiva)
        ? 'Falta configurar la API Key de Brevo (xkeysib-...) y un Remitente (From) con email verificado antes de enviar un correo de prueba.'
        : 'Falta configurar Servidor SMTP (host), Usuario o Contraseña SMTP antes de enviar un correo de prueba.';
      throw new BadRequestException(msg);
    }

    const remitente =
      config.from?.trim() ||
      `"Grupo Scout Juan XXIII" <${config.user ?? 'no-reply@scoutjuanxxiii.org'}>`;
    const html = this.renderizarPlantillaHtml(`
      <p style="margin-top: 0;">Este es un <strong>correo de prueba</strong> enviado desde la configuración de Scout App.</p>
      <p>Si recibiste este mensaje, el servicio de correo está configurado correctamente para enviar contraseñas temporales y avisos de bienvenida.</p>
      <p style="font-size: 12px; color: #475569;">URL configurada: <code>${escapeHtml(config.appUrl)}</code></p>
    `);

    try {
      await this.despacharCorreo(configActiva, {
        from: remitente,
        to: destino,
        subject: 'Grupo Scout Juan XXIII - Correo de prueba',
        html,
      });
      this.logger.log(`Correo de prueba enviado correctamente a ${destino}`);
      return {
        ok: true,
        mensaje: `Correo de prueba enviado correctamente a ${destino}.`,
      };
    } catch (err: any) {
      this.logger.warn(`Error enviando correo de prueba a ${destino}: ${err?.message || err}`);
      throw new BadRequestException(`No se pudo enviar el correo de prueba: ${motivoFallaCorreo(err)}`);
    }
  }

  private renderizarPlantillaHtml(contenidoHtml: string): string {
    return `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; background-color: #ffffff; color: #0f172a;">
        <div style="background-color: #18181b; padding: 24px; text-align: center; border-bottom: 4px solid #eab308;">
          <div style="font-size: 28px; margin-bottom: 6px;">⚜</div>
          <h1 style="margin: 0; font-size: 20px; color: #facc15; font-weight: 800;">Grupo Scout Juan XXIII</h1>
          <p style="margin: 4px 0 0; font-size: 12px; color: #d4d4d8;">Sistema de Gestión Institucional</p>
        </div>
        <div style="padding: 24px; line-height: 1.6; font-size: 14px;">
          ${contenidoHtml}
        </div>
        <div style="background-color: #f8fafc; padding: 14px 24px; text-align: center; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0;">
          Siempre Listo • Grupo Scout San Juan XXIII
        </div>
      </div>
    `;
  }

  private async enviarCorreoHtml(params: {
    destinatario?: string | null;
    asunto: string;
    buildHtml: (appUrl: string) => string;
    contextoLog: string;
    adjuntos?: { filename: string; content: Buffer; contentType: string }[];
  }): Promise<boolean> {
    const destinatario = params.destinatario?.trim();
    if (!destinatario) return false;

    const config = await this.resolverConfiguracionActiva();
    if (!config.habilitado) {
      this.logger.log(`[Correo deshabilitado] Se omitió ${params.contextoLog} para ${destinatario}.`);
      return false;
    }

    if (!tieneCredencialesEnvio(config)) {
      this.logger.log(
        `[Correo no configurado] ${params.contextoLog} preparado para ${destinatario}. Configure el correo en Panel de Gestión o en variables de entorno.`,
      );
      return false;
    }

    const remitente =
      config.from?.trim() ||
      `"Grupo Scout Juan XXIII" <${config.user ?? 'no-reply@scoutjuanxxiii.org'}>`;
    const html = params.buildHtml(escapeHtml(config.appUrl));

    try {
      await this.despacharCorreo(config, {
        from: remitente,
        to: destinatario,
        subject: params.asunto,
        html,
        adjuntos: params.adjuntos,
      });
      this.logger.log(`${params.contextoLog} enviado a ${destinatario}`);
      return true;
    } catch (err: any) {
      this.logger.warn(
        `No se pudo enviar ${params.contextoLog} a ${destinatario}: ${err?.message || err}`,
      );
      return false;
    }
  }

  async enviarBienvenidaAlta(datos: DatosEmailBienvenida): Promise<boolean> {
    const safeNombre = escapeHtml(datos.nombre);
    const safeApellido = escapeHtml(datos.apellido);
    const safeUnidad = escapeHtml(datos.unidadNombre);
    const safeRol = escapeHtml(datos.rolNombre);
    const safeDni = escapeHtml(datos.dni);
    const safeClaveTemporal = datos.claveTemporal ? escapeHtml(datos.claveTemporal) : null;

    const asunto = `¡Bienvenido/a al Grupo Scout Juan XXIII! - Alta de ${sanitizarAsuntoTextoPlano(datos.nombre)} ${sanitizarAsuntoTextoPlano(datos.apellido)}`;

    return this.enviarCorreoHtml({
      destinatario: datos.destinatario,
      asunto,
      contextoLog: `Correo de bienvenida (DNI ${datos.dni})`,
      buildHtml: (appUrl) =>
        this.renderizarPlantillaHtml(`
          <p style="margin-top: 0;">¡Hola <strong>${safeNombre} ${safeApellido}</strong> (y familia)!</p>
          <p>Te informamos que se ha registrado tu alta en el padrón oficial del <strong>Grupo Scout Juan XXIII</strong>${
            safeUnidad ? ` en la sección <strong>${safeUnidad}</strong>` : ''
          }${safeRol ? ` (${safeRol})` : ''}.</p>
          
          <div style="background-color: #fefce8; border: 1px solid #fde047; border-radius: 12px; padding: 16px; margin: 20px 0;">
            <p style="margin: 0 0 8px; font-weight: 700; color: #854d0e; font-size: 13px; text-transform: uppercase;">Tus credenciales de ingreso:</p>
            <p style="margin: 4px 0; font-size: 14px;"><strong>Usuario (DNI):</strong> <code style="background: #fff; padding: 2px 6px; border-radius: 4px;">${safeDni}</code></p>
            ${
              safeClaveTemporal
                ? `<p style="margin: 4px 0; font-size: 14px;"><strong>Contraseña temporal inicial:</strong> <code style="background: #fff; padding: 2px 6px; border-radius: 4px;">${safeClaveTemporal}</code></p>`
                : `<p style="margin: 4px 0; font-size: 14px;"><strong>Contraseña temporal inicial:</strong> solicitá la contraseña generada al momento del alta a tu educador/a.</p>`
            }
          </div>

          <p style="font-size: 13px; color: #475569;">Al ingresar por primera vez, el sistema te solicitará elegir una contraseña personal segura. Desde la aplicación podrás completar tu ficha médica anual y consultar el estado de tus cuotas.</p>

          <div style="text-align: center; margin: 24px 0 12px;">
            <a href="${appUrl}" style="display: inline-block; background-color: #eab308; color: #09090b; font-weight: 800; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-size: 14px;">Ingresar a la Plataforma</a>
          </div>
        `),
    });
  }

  /** Envía el recibo de un pago en PDF adjunto. */
  async enviarReciboPago(datos: DatosEmailRecibo): Promise<boolean> {
    const safeNombre = escapeHtml(datos.nombre);
    const safeNumero = escapeHtml(datos.numero);
    const safeMonto = escapeHtml(datos.monto);
    const safeConceptos = escapeHtml(datos.conceptos);

    return this.enviarCorreoHtml({
      destinatario: datos.destinatario,
      asunto: `Grupo Scout Juan XXIII - Recibo N° ${sanitizarAsuntoTextoPlano(datos.numero)}`,
      contextoLog: `Recibo N° ${datos.numero}`,
      adjuntos: [{ filename: datos.nombreArchivo, content: datos.pdf, contentType: 'application/pdf' }],
      buildHtml: (appUrl) =>
        this.renderizarPlantillaHtml(`
          <p style="margin-top: 0;">¡Hola <strong>${safeNombre}</strong>!</p>
          <p>Te enviamos el recibo <strong>N° ${safeNumero}</strong> por <strong>${safeMonto}</strong>${
            safeConceptos ? ` (${safeConceptos})` : ''
          }. Lo encontrás adjunto en PDF.</p>
          <p style="font-size: 13px; color: #475569;">También podés ver todos tus pagos y descargar los recibos desde tu usuario, en "Mis cuotas".</p>
          <div style="text-align: center; margin: 24px 0 12px;">
            <a href="${appUrl}" style="display: inline-block; background-color: #eab308; color: #09090b; font-weight: 800; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-size: 14px;">Ingresar a la Plataforma</a>
          </div>
        `),
    });
  }

  /** Envía por correo la nueva contraseña temporal generada al restablecer la clave de un usuario. */
  async enviarNuevaClaveTemporal(datos: DatosEmailNuevaClave): Promise<boolean> {
    const safeNombre = escapeHtml(datos.nombre);
    const safeApellido = escapeHtml(datos.apellido);
    const safeDni = escapeHtml(datos.dni);
    const safeClaveTemporal = escapeHtml(datos.claveTemporal);

    const asunto = `Grupo Scout Juan XXIII - Nueva contraseña temporal para ${sanitizarAsuntoTextoPlano(datos.nombre)} ${sanitizarAsuntoTextoPlano(datos.apellido)}`;

    return this.enviarCorreoHtml({
      destinatario: datos.destinatario,
      asunto,
      contextoLog: `Correo de nueva clave temporal (DNI ${datos.dni})`,
      buildHtml: (appUrl) =>
        this.renderizarPlantillaHtml(`
          <p style="margin-top: 0;">¡Hola <strong>${safeNombre} ${safeApellido}</strong>!</p>
          <p>Se generó una nueva contraseña temporal para tu cuenta en el sistema del <strong>Grupo Scout Juan XXIII</strong>.</p>

          <div style="background-color: #fefce8; border: 1px solid #fde047; border-radius: 12px; padding: 16px; margin: 20px 0;">
            <p style="margin: 0 0 8px; font-weight: 700; color: #854d0e; font-size: 13px; text-transform: uppercase;">Tus nuevas credenciales de ingreso:</p>
            <p style="margin: 4px 0; font-size: 14px;"><strong>Usuario (DNI):</strong> <code style="background: #fff; padding: 2px 6px; border-radius: 4px;">${safeDni}</code></p>
            <p style="margin: 4px 0; font-size: 14px;"><strong>Nueva contraseña temporal:</strong> <code style="background: #fff; padding: 2px 6px; border-radius: 4px;">${safeClaveTemporal}</code></p>
          </div>

          <p style="font-size: 13px; color: #475569;">Al iniciar sesión con esta clave temporal, el sistema te pedirá definir una nueva contraseña personal.</p>

          <div style="text-align: center; margin: 24px 0 12px;">
            <a href="${appUrl}" style="display: inline-block; background-color: #eab308; color: #09090b; font-weight: 800; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-size: 14px;">Ingresar a la Plataforma</a>
          </div>
        `),
    });
  }

  /** Envía el enlace de un solo uso para elegir una nueva contraseña (recuperación desde el login). */
  async enviarEnlaceRecuperacion(datos: DatosEmailEnlaceRecuperacion): Promise<boolean> {
    const safeNombre = escapeHtml(datos.nombre);
    const safeApellido = escapeHtml(datos.apellido);
    const tokenUrl = encodeURIComponent(datos.token);

    return this.enviarCorreoHtml({
      destinatario: datos.destinatario,
      asunto: 'Grupo Scout Juan XXIII - Restablecer tu contraseña',
      contextoLog: 'Correo de enlace de recuperación de contraseña',
      buildHtml: (appUrl) => {
        const enlace = `${appUrl.replace(/\/$/, '')}/restablecer-clave?token=${tokenUrl}`;
        return this.renderizarPlantillaHtml(`
          <p style="margin-top: 0;">¡Hola <strong>${safeNombre} ${safeApellido}</strong>!</p>
          <p>Recibimos un pedido para restablecer la contraseña de tu cuenta en el sistema del <strong>Grupo Scout Juan XXIII</strong>.</p>

          <div style="text-align: center; margin: 24px 0 12px;">
            <a href="${enlace}" style="display: inline-block; background-color: #eab308; color: #09090b; font-weight: 800; text-decoration: none; padding: 12px 24px; border-radius: 10px; font-size: 14px;">Elegir nueva contraseña</a>
          </div>

          <p style="font-size: 13px; color: #475569;">El enlace sirve una sola vez y vence en ${datos.vigenciaMinutos} minutos.</p>
          <p style="font-size: 13px; color: #475569;">Si no lo pediste, ignorá este correo: tu contraseña actual sigue funcionando.</p>
        `);
      },
    });
  }

  /**
   * Envía copia de un aviso institucional a una lista de emails deduplicados
   * (si hermanos comparten correo, se envía un único mensaje).
   */
  async enviarAvisoMasivo(
    emails: readonly (string | null | undefined)[],
    datos: DatosEmailAviso,
  ): Promise<{ enviados: number; fallidos: number; destinatariosUnicos: number }> {
    const unicos = [
      ...new Set(
        emails
          .map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : ''))
          .filter((e) => e.length > 3 && e.includes('@')),
      ),
    ];

    if (unicos.length === 0) {
      return { enviados: 0, fallidos: 0, destinatariosUnicos: 0 };
    }

    const config = await this.resolverConfiguracionActiva();
    if (!config.habilitado) {
      this.logger.log('[Correo deshabilitado] Se omitió envío masivo de aviso.');
      return { enviados: 0, fallidos: 0, destinatariosUnicos: unicos.length };
    }

    if (!tieneCredencialesEnvio(config)) {
      this.logger.log('[Correo no configurado] Se omitió envío masivo de aviso.');
      return { enviados: 0, fallidos: 0, destinatariosUnicos: unicos.length };
    }

    const remitente =
      config.from?.trim() ||
      `"Grupo Scout Juan XXIII" <${config.user ?? 'no-reply@scoutjuanxxiii.org'}>`;
    const prefijo =
      datos.prioridad === 'URGENTE'
        ? '[URGENTE] '
        : datos.prioridad === 'IMPORTANTE'
          ? '[IMPORTANTE] '
          : '';
    const asunto = `${prefijo}Grupo Scout Juan XXIII - ${sanitizarAsuntoTextoPlano(datos.titulo)}`;
    const appUrlSafe = escapeHtml(config.appUrl.replace(/\/$/, ''));
    const safeTitulo = escapeHtml(datos.titulo);
    const safeMensaje = escapeHtml(datos.mensaje).replace(/\r?\n/g, '<br />');
    const safeUnidad = escapeHtml(datos.unidadNombre?.trim() || 'Todo el grupo');
    const safeRemitente = escapeHtml(datos.remitenteNombre);

    const badgeStyle =
      datos.prioridad === 'URGENTE'
        ? 'background-color: #fee2e2; color: #991b1b; border: 1px solid #fecaca;'
        : datos.prioridad === 'IMPORTANTE'
          ? 'background-color: #fef3c7; color: #92400e; border: 1px solid #fde68a;'
          : 'background-color: #f1f5f9; color: #334155; border: 1px solid #cbd5e1;';
    const prioridadLabel =
      datos.prioridad === 'URGENTE'
        ? 'Urgente'
        : datos.prioridad === 'IMPORTANTE'
          ? 'Importante'
          : 'Aviso';

    const html = this.renderizarPlantillaHtml(`
      <div style="margin-bottom: 14px;">
        <span style="display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; ${badgeStyle}">${prioridadLabel}</span>
        <span style="display: inline-block; margin-left: 6px; font-size: 12px; color: #64748b; font-weight: 600;">${safeUnidad}</span>
      </div>
      <h2 style="margin: 0 0 12px; font-size: 18px; color: #0f172a; line-height: 1.3;">${safeTitulo}</h2>
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; color: #1e293b; font-size: 14px; line-height: 1.6;">
        ${safeMensaje}
      </div>
      <p style="margin: 14px 0 0; font-size: 12px; color: #64748b;">Enviado por <strong>${safeRemitente}</strong></p>
      <div style="text-align: center; margin: 22px 0 8px;">
        <a href="${appUrlSafe}/avisos" style="display: inline-block; background-color: #eab308; color: #09090b; font-weight: 800; text-decoration: none; padding: 11px 22px; border-radius: 10px; font-size: 14px;">Ver aviso en la plataforma</a>
      </div>
    `);

    let enviados = 0;
    let fallidos = 0;
    const LOTE = 5;
    for (let i = 0; i < unicos.length; i += LOTE) {
      const bloque = unicos.slice(i, i + LOTE);
      const resultados = await Promise.allSettled(
        bloque.map((to) =>
          this.despacharCorreo(config, {
            from: remitente,
            to,
            subject: asunto,
            html,
          }),
        ),
      );
      for (const r of resultados) {
        if (r.status === 'fulfilled') enviados += 1;
        else fallidos += 1;
      }
    }

    this.logger.log(
      `Aviso masivo "${sanitizarAsuntoTextoPlano(datos.titulo)}": ${enviados} enviados, ${fallidos} fallidos (${unicos.length} únicos).`,
    );
    return { enviados, fallidos, destinatariosUnicos: unicos.length };
  }
}
