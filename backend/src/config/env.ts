import 'dotenv/config';
import { z } from 'zod';

const optionalNonEmpty = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  z.string().trim().min(1).optional(),
);

/** Variables de entorno validadas al arrancar. Si falta algo, la app no inicia. */
const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET debe tener al menos 32 caracteres'),
  JWT_EXPIRES_IN: z.string().min(1).default('8h'),
  QR_HMAC_SECRET: z.string().min(32, 'QR_HMAC_SECRET debe tener al menos 32 caracteres'),
  /** Cifra secretos guardados en BD (clave SMTP/Brevo). Opcional: sin ella se usa JWT_SECRET, como antes. */
  ENCRYPTION_KEY: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(32, 'ENCRYPTION_KEY debe tener al menos 32 caracteres').optional(),
  ),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGIN: z.string().optional(),
  APP_URL: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .trim()
      .refine((v) => /^https?:\/\//i.test(v), 'APP_URL debe comenzar con http:// o https://')
      .default('http://localhost:5173'),
  ),
  SMTP_HOST: optionalNonEmpty,
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_USER: optionalNonEmpty,
  SMTP_PASS: z.preprocess(
    (v) => (typeof v === 'string' && v === '' ? undefined : v),
    z.string().min(1).optional(),
  ),
  SMTP_FROM: optionalNonEmpty,
  /** Secreto que manda el cron diario (header X-Cron-Secret). Sin él, el endpoint de tareas queda apagado. */
  CRON_SECRET: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().min(32, 'CRON_SECRET debe tener al menos 32 caracteres').optional(),
  ),
  VAPID_PUBLIC_KEY: optionalNonEmpty,
  VAPID_PRIVATE_KEY: optionalNonEmpty,
  VAPID_SUBJECT: optionalNonEmpty,
  /** Almacenamiento externo opcional compatible con S3 (p. ej. Cloudflare R2). */
  STORAGE_ENDPOINT: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .trim()
      .refine((v) => /^https?:\/\//i.test(v), 'STORAGE_ENDPOINT debe comenzar con http:// o https://')
      .optional(),
  ),
  STORAGE_BUCKET: optionalNonEmpty,
  STORAGE_ACCESS_KEY: optionalNonEmpty,
  STORAGE_SECRET_KEY: optionalNonEmpty,
  STORAGE_REGION: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().min(1).default('auto'),
  ),
});

export const env = EnvSchema.parse(process.env);
export type Env = z.infer<typeof EnvSchema>;
