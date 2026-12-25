import { EstadoSeguimientoMorosidad } from '@prisma/client';
import { z } from 'zod';

const porcentajeBeca = z.coerce
  .number()
  .min(0, 'El porcentaje de beca no puede ser negativo')
  .max(100, 'El porcentaje de beca no puede superar el 100%')
  .refine((n) => Number.isFinite(n), 'Porcentaje inválido')
  .refine(
    (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
    'El porcentaje puede tener como máximo 2 decimales',
  );

const cicloAnioSchema = z.coerce
  .number()
  .int()
  .min(2000, 'Ciclo inválido')
  .max(2100, 'Ciclo inválido');

export const ListarBecasQuerySchema = z.object({
  cicloAnio: cicloAnioSchema,
  unidadId: z.coerce.number().int().positive().optional(),
  soloActivas: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === true || v === 'true')),
});
export type ListarBecasQueryDto = z.infer<typeof ListarBecasQuerySchema>;

export const GuardarBecaSchema = z
  .object({
    cicloAnio: cicloAnioSchema,
    porcentaje: porcentajeBeca,
    aplicaACuotas: z.boolean().default(true),
    aplicaACampamentos: z.boolean().default(false),
    motivo: z.string().trim().max(500, 'El motivo no puede superar los 500 caracteres').nullish(),
    activa: z.boolean().default(true),
    recalcularCargosPendientes: z.boolean().default(true),
  })
  .strict();
export type GuardarBecaDto = z.infer<typeof GuardarBecaSchema>;

export const ListarSeguimientosMorosidadQuerySchema = z.object({
  cicloAnio: cicloAnioSchema,
  unidadId: z.coerce.number().int().positive().optional(),
  estado: z.nativeEnum(EstadoSeguimientoMorosidad).optional(),
});
export type ListarSeguimientosMorosidadQueryDto = z.infer<
  typeof ListarSeguimientosMorosidadQuerySchema
>;

export const GuardarSeguimientoMorosidadSchema = z
  .object({
    cicloAnio: cicloAnioSchema,
    estado: z.nativeEnum(EstadoSeguimientoMorosidad),
    nota: z.string().trim().max(600, 'La nota no puede superar los 600 caracteres').nullish(),
    fechaCompromiso: z.iso.date('Fecha de compromiso inválida (AAAA-MM-DD)').nullish(),
  })
  .strict();
export type GuardarSeguimientoMorosidadDto = z.infer<typeof GuardarSeguimientoMorosidadSchema>;
