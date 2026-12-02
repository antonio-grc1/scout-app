import { z } from 'zod';
import { queryBooleanOptionalSchema } from '../common/utils/plantillas.util.js';

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const ListarCatalogoProgresionQuerySchema = z.object({
  ramaId: z.coerce.number().int().positive().optional(),
  incluirInactivas: queryBooleanOptionalSchema,
});
export type ListarCatalogoProgresionQueryDto = z.infer<
  typeof ListarCatalogoProgresionQuerySchema
>;

export const CrearEtapaProgresionSchema = z
  .object({
    ramaId: z.number().int().positive('Elegí una rama'),
    nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(120),
    descripcion: z.string().trim().max(1000).nullish(),
    orden: z.number().int().min(1).max(999).default(1),
    color: z.string().trim().max(30).nullish(),
  })
  .strict();
export type CrearEtapaProgresionDto = z.infer<typeof CrearEtapaProgresionSchema>;

export const EditarEtapaProgresionSchema = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    descripcion: z.string().trim().max(1000).nullable(),
    orden: z.number().int().min(1).max(999),
    color: z.string().trim().max(30).nullable(),
    activa: z.boolean(),
  })
  .partial()
  .strict();
export type EditarEtapaProgresionDto = z.infer<typeof EditarEtapaProgresionSchema>;

export const CrearHitoProgresionSchema = z
  .object({
    etapaId: z.number().int().positive('Elegí una etapa'),
    titulo: z.string().trim().min(1, 'El título es obligatorio').max(160),
    areaCrecimiento: z.string().trim().max(80).nullish(),
    descripcion: z.string().trim().max(1000).nullish(),
    orden: z.number().int().min(1).max(999).default(1),
  })
  .strict();
export type CrearHitoProgresionDto = z.infer<typeof CrearHitoProgresionSchema>;

export const EditarHitoProgresionSchema = z
  .object({
    titulo: z.string().trim().min(1).max(160),
    areaCrecimiento: z.string().trim().max(80).nullable(),
    descripcion: z.string().trim().max(1000).nullable(),
    orden: z.number().int().min(1).max(999),
    activo: z.boolean(),
  })
  .partial()
  .strict();
export type EditarHitoProgresionDto = z.infer<typeof EditarHitoProgresionSchema>;

export const ActualizarProgresoMiembroSchema = z
  .object({
    estado: z.enum(['PENDIENTE', 'EN_PROGRESO', 'LOGRADO']),
    fechaLogro: fechaIso.nullish(),
    observaciones: z.string().trim().max(500).nullish(),
  })
  .strict();
export type ActualizarProgresoMiembroDto = z.infer<typeof ActualizarProgresoMiembroSchema>;

export const ActualizarCartaMiembroSchema = z
  .object({
    elegida: z.boolean().optional(),
    notas: z.string().max(4000, 'Las notas admiten hasta 4000 caracteres').nullable().optional(),
  })
  .strict()
  .refine((v) => v.elegida !== undefined || v.notas !== undefined, {
    message: 'Debe enviar elegida o notas para actualizar la carta',
  });
export type ActualizarCartaMiembroDto = z.infer<typeof ActualizarCartaMiembroSchema>;

export const ActualizarDesafioCartaSchema = z
  .object({
    cumplido: z.boolean().optional(),
    validado: z.boolean().optional(),
  })
  .strict()
  .refine((v) => v.cumplido !== undefined || v.validado !== undefined, {
    message: 'Debe enviar cumplido o validado para actualizar el desafío',
  });
export type ActualizarDesafioCartaDto = z.infer<typeof ActualizarDesafioCartaSchema>;
