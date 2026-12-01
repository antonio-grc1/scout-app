import { z } from 'zod';

const uuidSchema = z.uuid('Solicitud inválida');

export const OpcionesLoginPasskeySchema = z
  .object({
    dni: z.string().trim().max(20).optional(),
  })
  .strict();
export type OpcionesLoginPasskeyDto = z.infer<typeof OpcionesLoginPasskeySchema>;

export const VerificarRegistroPasskeySchema = z
  .object({
    challengeId: uuidSchema,
    nombreDispositivo: z.string().trim().min(1).max(120).optional(),
    response: z.record(z.string(), z.unknown()),
  })
  .strict();
export type VerificarRegistroPasskeyDto = z.infer<typeof VerificarRegistroPasskeySchema>;

export const VerificarLoginPasskeySchema = z
  .object({
    challengeId: uuidSchema,
    response: z.record(z.string(), z.unknown()),
  })
  .strict();
export type VerificarLoginPasskeyDto = z.infer<typeof VerificarLoginPasskeySchema>;
