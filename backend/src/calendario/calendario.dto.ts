import {
  AlcanceCumpleanosCalendario,
  DestinatarioAvisoTipo,
  ModoCumpleanosUsuario,
  TipoActividadCalendario,
} from '@prisma/client';
import { z } from 'zod';
import { queryBooleanOptionalSchema } from '../common/utils/plantillas.util.js';

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

const fechaOFechaHora = z
  .string()
  .trim()
  .refine(
    (v) =>
      /^\d{4}-\d{2}-\d{2}$/.test(v) ||
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/.test(v),
    'Fecha u hora inválida (usá AAAA-MM-DD o AAAA-MM-DDTHH:mm)',
  );

export const DESTINATARIOS_CALENDARIO = [
  DestinatarioAvisoTipo.TODOS,
  DestinatarioAvisoTipo.PROTAGONISTAS,
  DestinatarioAvisoTipo.EDUCADORES,
] as const;

export const CATEGORIAS_FEED_CALENDARIO = [
  'ACTIVIDAD',
  'CAMPAMENTO',
  'EVENTO',
  'CUMPLEANOS',
  'VENCIMIENTO_CUOTA',
] as const;
export type CategoriaFeedCalendario = (typeof CATEGORIAS_FEED_CALENDARIO)[number];

export const ConsultarCalendarioSchema = z.object({
  desde: fechaIso.optional(),
  hasta: fechaIso.optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  incluirVencimientos: queryBooleanOptionalSchema,
  incluirCumpleanos: queryBooleanOptionalSchema,
});
export type ConsultarCalendarioDto = z.infer<typeof ConsultarCalendarioSchema>;

const ActividadCalendarioBaseSchema = z.object({
    titulo: z.string().trim().min(1, 'El título es obligatorio').max(150),
    descripcion: z.string().trim().max(2000).nullish(),
    tipo: z.nativeEnum(TipoActividadCalendario),
    fechaInicio: fechaOFechaHora,
    fechaFin: fechaOFechaHora.nullish(),
    todoElDia: z.boolean(),
    lugar: z.string().trim().max(200).nullish(),
    /** null = actividad para todo el grupo (requiere alcance GLOBAL). */
    unidadId: z.number().int().positive().nullish(),
    destinatarioTipo: z.enum(DESTINATARIOS_CALENDARIO),
});

// Los valores por defecto van solo en el alta: con `.partial()` pisarían lo que la edición no manda.
export const CrearActividadCalendarioSchema = ActividadCalendarioBaseSchema.extend({
  tipo: ActividadCalendarioBaseSchema.shape.tipo.default(TipoActividadCalendario.REUNION_ESPECIAL),
  todoElDia: z.boolean().default(false),
  destinatarioTipo: ActividadCalendarioBaseSchema.shape.destinatarioTipo.default(DestinatarioAvisoTipo.TODOS),
  /** Avisar a los destinatarios de la actividad apenas se crea. */
  notificarAviso: z.boolean().optional(),
}).strict();
export type CrearActividadCalendarioDto = z.infer<typeof CrearActividadCalendarioSchema>;

export const EditarActividadCalendarioSchema = ActividadCalendarioBaseSchema.partial().strict();
export type EditarActividadCalendarioDto = z.infer<typeof EditarActividadCalendarioSchema>;

export const ActivarSuscripcionCalendarioSchema = z
  .object({
    regenerar: z.boolean().optional(),
    categorias: z
      .array(z.enum(CATEGORIAS_FEED_CALENDARIO))
      .min(1, 'Elegí al menos un tipo de evento para sincronizar')
      .max(CATEGORIAS_FEED_CALENDARIO.length)
      .optional(),
  })
  .strict();
export type ActivarSuscripcionCalendarioDto = z.infer<typeof ActivarSuscripcionCalendarioSchema>;

export const ActualizarSuscripcionCalendarioSchema = z
  .object({
    categorias: z
      .array(z.enum(CATEGORIAS_FEED_CALENDARIO))
      .min(1, 'Elegí al menos un tipo de evento para sincronizar')
      .max(CATEGORIAS_FEED_CALENDARIO.length),
  })
  .strict();
export type ActualizarSuscripcionCalendarioDto = z.infer<
  typeof ActualizarSuscripcionCalendarioSchema
>;

export const ActualizarConfiguracionCalendarioSchema = z
  .object({
    alcanceCumpleanosProtagonistas: z.nativeEnum(AlcanceCumpleanosCalendario),
    alcanceCumpleanosEducadores: z.nativeEnum(AlcanceCumpleanosCalendario),
    alcanceCumpleanosGlobales: z.nativeEnum(AlcanceCumpleanosCalendario),
    mostrarEdadAProtagonistas: z.boolean(),
  })
  .partial()
  .strict();
export type ActualizarConfiguracionCalendarioDto = z.infer<
  typeof ActualizarConfiguracionCalendarioSchema
>;

export const ActualizarPreferenciaCumpleanosSchema = z
  .object({
    /** null = volver a usar la regla por defecto del grupo. */
    modo: z.nativeEnum(ModoCumpleanosUsuario).nullable(),
    unidadIds: z.array(z.number().int().positive()).max(50).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.modo === ModoCumpleanosUsuario.SECCIONES &&
      (!data.unidadIds || data.unidadIds.length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unidadIds'],
        message: 'Elegí al menos una sección para ver sus cumpleaños',
      });
    }
  });
export type ActualizarPreferenciaCumpleanosDto = z.infer<
  typeof ActualizarPreferenciaCumpleanosSchema
>;
