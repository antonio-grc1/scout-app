import {
  EstadoElementoInventario,
  EstadoNecesidadInventario,
  PrioridadNecesidadInventario,
  TipoNecesidadInventario,
} from '@prisma/client';
import { z } from 'zod';

const montoOpcional = z.coerce
  .number()
  .min(0, 'El costo estimado no puede ser negativo')
  .max(999_999_999.99, 'El costo estimado excede el límite permitido')
  .refine((n) => Number.isFinite(n), 'Monto inválido')
  .refine(
    (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
    'El costo puede tener como máximo 2 decimales',
  );

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const ListarElementosInventarioQuerySchema = z.object({
  ambito: z.enum(['GRUPO', 'UNIDAD', 'TODOS']).optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  estado: z.nativeEnum(EstadoElementoInventario).optional(),
  categoria: z.string().trim().max(80).optional(),
});
export type ListarElementosInventarioQueryDto = z.infer<
  typeof ListarElementosInventarioQuerySchema
>;

export const CrearElementoInventarioSchema = z
  .object({
    unidadId: z.number().int().positive().nullable().default(null),
    nombre: z.string().trim().min(2, 'Ingresá un nombre de al menos 2 caracteres').max(160),
    categoria: z.string().trim().min(1, 'Indicá una categoría').max(80),
    cantidad: z.coerce.number().int().min(0, 'La cantidad no puede ser negativa').max(99999).default(1),
    estado: z.nativeEnum(EstadoElementoInventario).default(EstadoElementoInventario.DISPONIBLE),
    ubicacion: z.string().trim().max(160).nullish(),
    responsableId: z.number().int().positive().nullish(),
    responsableExterno: z.string().trim().max(120).nullish(),
    fechaDevolucionEstimada: fechaIso.nullish(),
    observaciones: z.string().trim().max(600).nullish(),
  })
  .strict();
export type CrearElementoInventarioDto = z.infer<typeof CrearElementoInventarioSchema>;

export const ActualizarElementoInventarioSchema = CrearElementoInventarioSchema.partial().strict();
export type ActualizarElementoInventarioDto = z.infer<typeof ActualizarElementoInventarioSchema>;

export const ListarNecesidadesInventarioQuerySchema = z.object({
  ambito: z.enum(['GRUPO', 'UNIDAD', 'TODOS']).optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  tipo: z.nativeEnum(TipoNecesidadInventario).optional(),
  estado: z.nativeEnum(EstadoNecesidadInventario).optional(),
});
export type ListarNecesidadesInventarioQueryDto = z.infer<
  typeof ListarNecesidadesInventarioQuerySchema
>;

export const CrearNecesidadInventarioSchema = z
  .object({
    unidadId: z.number().int().positive().nullable().default(null),
    elementoId: z.number().int().positive().nullish(),
    tipo: z.nativeEnum(TipoNecesidadInventario),
    titulo: z.string().trim().min(2, 'Ingresá un título de al menos 2 caracteres').max(180),
    cantidad: z.coerce.number().int().min(1, 'La cantidad debe ser al menos 1').max(99999).default(1),
    prioridad: z.nativeEnum(PrioridadNecesidadInventario).default(PrioridadNecesidadInventario.MEDIA),
    estado: z.nativeEnum(EstadoNecesidadInventario).default(EstadoNecesidadInventario.PENDIENTE),
    costoEstimado: montoOpcional.nullish(),
    notas: z.string().trim().max(600).nullish(),
  })
  .strict();
export type CrearNecesidadInventarioDto = z.infer<typeof CrearNecesidadInventarioSchema>;

export const ActualizarNecesidadInventarioSchema = CrearNecesidadInventarioSchema.partial().strict();
export type ActualizarNecesidadInventarioDto = z.infer<typeof ActualizarNecesidadInventarioSchema>;
