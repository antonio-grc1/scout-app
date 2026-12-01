import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import { api } from '../api/client';

export interface PasskeyDispositivoItem {
  id: number;
  nombreDispositivo: string;
  createdAt: string;
  ultimoUsoAt: string | null;
}

export function soportaBiometria(): boolean {
  if (typeof window === 'undefined') return false;
  if (!window.isSecureContext) return false;
  return browserSupportsWebAuthn();
}

export function sugerirNombreDispositivo(): string {
  if (typeof navigator === 'undefined') return 'Este dispositivo';
  const ua = navigator.userAgent;
  const so = /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Mac OS/i.test(ua)
          ? 'Mac'
          : /Windows/i.test(ua)
            ? 'Windows'
            : /Linux/i.test(ua)
              ? 'Linux'
              : 'Dispositivo';
  const nav = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : '';
  return nav ? `${so} · ${nav}` : so;
}

export function traducirErrorBiometria(err: unknown): string {
  if (err && typeof err === 'object') {
    const e = err as { name?: string; code?: string; message?: string };
    if (e.name === 'NotAllowedError') {
      return 'Operación cancelada o tiempo agotado. Probá nuevamente cuando estés listo.';
    }
    if (e.name === 'InvalidStateError' || e.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
      return 'Este dispositivo ya tiene el acceso biométrico activado para tu cuenta.';
    }
    if (e.name === 'SecurityError') {
      return 'El dominio actual no permite usar biometría (requiere HTTPS y dominio configurado).';
    }
  }
  return '';
}

export async function listarMisPasskeys(): Promise<PasskeyDispositivoItem[]> {
  const res = await api.get<PasskeyDispositivoItem[]>('/auth/passkeys');
  return Array.isArray(res.data) ? res.data : [];
}

export async function revocarPasskey(id: number): Promise<void> {
  await api.delete(`/auth/passkeys/${id}`);
}

export async function registrarNuevaPasskey(
  nombreDispositivo?: string,
): Promise<PasskeyDispositivoItem> {
  const { data } = await api.post<{
    challengeId: string;
    options: PublicKeyCredentialCreationOptionsJSON;
  }>('/auth/passkeys/registro/opciones', {});

  const response = await startRegistration({ optionsJSON: data.options });

  const verif = await api.post<PasskeyDispositivoItem>('/auth/passkeys/registro/verificar', {
    challengeId: data.challengeId,
    nombreDispositivo: nombreDispositivo?.trim() || sugerirNombreDispositivo(),
    response,
  });
  return verif.data;
}

export async function iniciarSesionConPasskey(dniOpcional?: string) {
  const dniLimpio = dniOpcional?.trim();
  const { data } = await api.post<{
    challengeId: string;
    options: PublicKeyCredentialRequestOptionsJSON;
  }>(
    '/auth/passkeys/login/opciones',
    dniLimpio ? { dni: dniLimpio } : {},
    { timeout: 45000 },
  );

  const response = await startAuthentication({ optionsJSON: data.options });

  const verif = await api.post(
    '/auth/passkeys/login/verificar',
    {
      challengeId: data.challengeId,
      response,
    },
    { timeout: 45000 },
  );
  return verif.data;
}
