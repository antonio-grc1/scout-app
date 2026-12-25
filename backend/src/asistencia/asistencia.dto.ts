import { z } from 'zod';

const fecha = z.iso.date('Fecha inválida (AAAA-MM-DD)');

const tituloOpcional = z
  .union([
    z
      .string()
      .trim()
      .max(150, 'El título no puede superar los 150 caracteres')
      .transform((v) => (v.length > 0 ? v : null)),
    z.null(),
  ])
  .optional();

export const GrillaQuerySchema = z
  .object({ desde: fecha, hasta: fecha })
  .refine((q) => q.desde <= q.hasta, { message: '"Desde" no puede ser posterior a "Hasta"', path: ['desde'] })
  .refine((q) => Date.parse(q.hasta) - Date.parse(q.desde) <= 400 * 86_400_000, {
    message: 'El rango no puede superar un año',
    path: ['hasta'],
  });
export type GrillaQueryDto = z.infer<typeof GrillaQuerySchema>;

export const EstadoAsistenciaSchema = z.enum(['PRESENTE', 'AUSENTE', 'AUSENTE_CON_AVISO']);

/** Cambios de la planilla: por cada fecha, título opcional y la lista completa marcada (sin marcas ni título = borrar ese día). */
export const GuardarGrillaSchema = z.object({
  cambios: z
    .array(
      z.object({
        fecha,
        titulo: tituloOpcional,
        registros: z
          .array(
            z
              .object({
                usuarioId: z.number().int().positive(),
                presente: z.boolean().optional(),
                estado: EstadoAsistenciaSchema.optional(),
                motivoAviso: z.string().trim().max(200).nullable().optional(),
              })
              .refine(
                (r) => r.estado !== undefined || r.presente !== undefined,
                'Debe indicar estado o presente',
              ),
          )
          .max(300)
          .refine((r) => new Set(r.map((x) => x.usuarioId)).size === r.length, 'Hay personas repetidas'),
      }),
    )
    .min(1, 'No hay cambios para guardar')
    .max(60)
    .refine((c) => new Set(c.map((x) => x.fecha)).size === c.length, 'Hay fechas repetidas'),
});
export type GuardarGrillaDto = z.infer<typeof GuardarGrillaSchema>;

export const AvisarInasistenciaSchema = z.object({
  fecha,
  motivo: z.string().trim().max(200).nullable().optional(),
  usuarioId: z.number().int().positive().optional(),
  cancelar: z.boolean().optional(),
});
export type AvisarInasistenciaDto = z.infer<typeof AvisarInasistenciaSchema>;
