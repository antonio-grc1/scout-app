import { z } from 'zod';

const fecha = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const GrillaQuerySchema = z
  .object({ desde: fecha, hasta: fecha })
  .refine((q) => q.desde <= q.hasta, { message: '"Desde" no puede ser posterior a "Hasta"', path: ['desde'] })
  .refine((q) => Date.parse(q.hasta) - Date.parse(q.desde) <= 400 * 86_400_000, {
    message: 'El rango no puede superar un año',
    path: ['hasta'],
  });
export type GrillaQueryDto = z.infer<typeof GrillaQuerySchema>;

/** Cambios de la planilla: por cada fecha, la lista completa marcada (vacía = borrar ese día). */
export const GuardarGrillaSchema = z.object({
  cambios: z
    .array(
      z.object({
        fecha,
        registros: z
          .array(z.object({ usuarioId: z.number().int().positive(), presente: z.boolean() }))
          .max(300)
          .refine((r) => new Set(r.map((x) => x.usuarioId)).size === r.length, 'Hay personas repetidas'),
      }),
    )
    .min(1, 'No hay cambios para guardar')
    .max(60)
    .refine((c) => new Set(c.map((x) => x.fecha)).size === c.length, 'Hay fechas repetidas'),
});
export type GuardarGrillaDto = z.infer<typeof GuardarGrillaSchema>;
