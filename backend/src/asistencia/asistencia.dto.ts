import { z } from 'zod';

const fecha = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const PlanillaQuerySchema = z.object({ fecha });
export type PlanillaQueryDto = z.infer<typeof PlanillaQuerySchema>;

export const GuardarAsistenciaSchema = z.object({
  fecha,
  registros: z
    .array(z.object({ usuarioId: z.number().int().positive(), presente: z.boolean() }))
    .min(1, 'La lista está vacía')
    .max(300)
    .refine((r) => new Set(r.map((x) => x.usuarioId)).size === r.length, 'Hay protagonistas repetidos'),
});
export type GuardarAsistenciaDto = z.infer<typeof GuardarAsistenciaSchema>;

export const ResumenQuerySchema = z.object({
  desde: fecha.optional(),
  hasta: fecha.optional(),
});
export type ResumenQueryDto = z.infer<typeof ResumenQuerySchema>;
