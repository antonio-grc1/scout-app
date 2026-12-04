import { z } from 'zod';

const optionalTrimmed = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().trim().max(255).nullable().optional(),
);

/** Puertos SMTP estándar, el alternativo 2525 y 443 (modo Brevo API HTTPS): el servidor no se conecta a otros. */
export const PUERTOS_SMTP_PERMITIDOS = [25, 443, 465, 587, 2525] as const;

export const GuardarConfigCorreoSchema = z.object({
  habilitado: z.boolean().default(true),
  host: optionalTrimmed,
  port: z.coerce
    .number()
    .int()
    .default(587)
    .refine((p) => (PUERTOS_SMTP_PERMITIDOS as readonly number[]).includes(p), {
      message: `El puerto SMTP debe ser ${PUERTOS_SMTP_PERMITIDOS.join(', ')}`,
    }),
  user: optionalTrimmed,
  /** Si se omite o viene undefined, mantiene la contraseña guardada; si viene null, la borra. */
  pass: z.preprocess(
    (v) => (typeof v === 'string' && v === '' ? undefined : v),
    z.string().max(500).nullable().optional(),
  ),
  from: optionalTrimmed,
  appUrl: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
    z
      .string()
      .trim()
      .max(255)
      .refine((v) => /^https?:\/\//i.test(v), 'APP_URL debe comenzar con http:// o https://')
      .nullable()
      .optional(),
  ),
});
export type GuardarConfigCorreoDto = z.infer<typeof GuardarConfigCorreoSchema>;

export const ProbarCorreoSchema = z.object({
  destinatario: z.email('Email destinatario inválido').max(150),
});
export type ProbarCorreoDto = z.infer<typeof ProbarCorreoSchema>;
