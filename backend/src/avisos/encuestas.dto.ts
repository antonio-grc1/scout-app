import { DestinatarioAvisoTipo, EstadoEncuesta } from '@prisma/client';
import { z } from 'zod';

const fechaIso = z.iso.date('Fecha de cierre inválida (AAAA-MM-DD)');

export const ListarEncuestasQuerySchema = z.object({
  estado: z.enum(['ABIERTA', 'CERRADA', 'TODAS']).default('TODAS'),
  unidadId: z.coerce.number().int().positive().optional(),
});
export type ListarEncuestasQueryDto = z.infer<typeof ListarEncuestasQuerySchema>;

export const CrearEncuestaSchema = z
  .object({
    titulo: z.string().trim().min(3, 'Ingresá un título de al menos 3 caracteres').max(180),
    descripcion: z.string().trim().max(800).nullish(),
    unidadId: z.number().int().positive().nullable().default(null),
    destinatarioTipo: z
      .enum([
        DestinatarioAvisoTipo.TODOS,
        DestinatarioAvisoTipo.PROTAGONISTAS,
        DestinatarioAvisoTipo.EDUCADORES,
      ])
      .default(DestinatarioAvisoTipo.TODOS),
    permiteMultiples: z.boolean().default(false),
    anonima: z.boolean().default(false),
    fechaCierre: fechaIso.nullish(),
    opciones: z
      .array(z.string().trim().min(1, 'La opción no puede estar vacía').max(160))
      .min(2, 'Agregá al menos 2 opciones')
      .max(12, 'Máximo 12 opciones'),
    notificarAviso: z.boolean().default(true),
  })
  .strict();
export type CrearEncuestaDto = z.infer<typeof CrearEncuestaSchema>;

export const VotarEncuestaSchema = z
  .object({
    opcionesIds: z
      .array(z.number().int().positive())
      .min(1, 'Elegí al menos una opción')
      .max(12),
  })
  .strict();
export type VotarEncuestaDto = z.infer<typeof VotarEncuestaSchema>;

export const CambiarEstadoEncuestaSchema = z
  .object({
    estado: z.nativeEnum(EstadoEncuesta),
  })
  .strict();
export type CambiarEstadoEncuestaDto = z.infer<typeof CambiarEstadoEncuestaSchema>;
