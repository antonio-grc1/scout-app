import { z } from 'zod';
import { queryBooleanOptionalSchema } from '../common/utils/plantillas.util.js';
import {
  CAMPOS_ACCION_EXPERIENCIA,
  ETAPAS_PROYECTO,
  ETAPAS_ROVER,
  FASES_ESPECIALIDAD,
  MAZOS_CARTAS,
  RAMAS_EXPERIENCIA,
  ROLES_EXPERIENCIA,
  RUTAS_ROVER,
  TIPOS_EXPERIENCIA_RAMA,
  TIPOS_INSIGNIA,
} from './cartas-exploracion.catalogo.js';

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const MazoQuerySchema = z.object({
  mazo: z.enum(MAZOS_CARTAS).default('SCOUT'),
});
export type MazoQueryDto = z.infer<typeof MazoQuerySchema>;

export const ListarCatalogoProgresionQuerySchema = z.object({
  ramaId: z.coerce.number().int().positive().optional(),
  incluirInactivas: queryBooleanOptionalSchema,
});
export type ListarCatalogoProgresionQueryDto = z.infer<
  typeof ListarCatalogoProgresionQuerySchema
>;

export const PanelProgresionQuerySchema = z.object({
  unidadId: z.coerce.number().int().positive().optional(),
});
export type PanelProgresionQueryDto = z.infer<typeof PanelProgresionQuerySchema>;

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

// ---------------- Acciones propias por carta (Caminantes / Lobatos) ----------------

export const CrearAccionPropiaCartaSchema = z
  .object({
    texto: z.string().trim().min(1, 'Escribí la acción propuesta').max(400),
  })
  .strict();
export type CrearAccionPropiaCartaDto = z.infer<typeof CrearAccionPropiaCartaSchema>;

export const ActualizarAccionPropiaCartaSchema = z
  .object({
    texto: z.string().trim().min(1).max(400).optional(),
    cumplido: z.boolean().optional(),
    validado: z.boolean().optional(),
  })
  .strict()
  .refine(
    (v) => v.texto !== undefined || v.cumplido !== undefined || v.validado !== undefined,
    { message: 'Debe enviar texto, cumplido o validado para actualizar la acción' },
  );
export type ActualizarAccionPropiaCartaDto = z.infer<typeof ActualizarAccionPropiaCartaSchema>;

// ---------------- Plan Personal Rover y Metas por Ruta ----------------

export const ActualizarPlanPersonalRoverSchema = z
  .object({
    visionFuturo: z.string().max(4000).nullable().optional(),
    etapaActual: z.enum(ETAPAS_ROVER).optional(),
    fechaCompromisoRover: fechaIso.nullable().optional(),
    fechaReflexionRuta: fechaIso.nullable().optional(),
    fechaPartida: fechaIso.nullable().optional(),
    notasReflexion: z.string().max(4000).nullable().optional(),
  })
  .strict();
export type ActualizarPlanPersonalRoverDto = z.infer<typeof ActualizarPlanPersonalRoverSchema>;

export const CrearMetaPlanPersonalSchema = z
  .object({
    ruta: z.enum(RUTAS_ROVER),
    competenciaCodigo: z.string().trim().max(32).nullish(),
    titulo: z.string().trim().min(1, 'El título de la meta es obligatorio').max(400),
    acciones: z.string().max(2000).nullish(),
    plazo: z.string().trim().max(120).nullish(),
    recursos: z.string().trim().max(300).nullish(),
  })
  .strict();
export type CrearMetaPlanPersonalDto = z.infer<typeof CrearMetaPlanPersonalSchema>;

export const ActualizarMetaPlanPersonalSchema = z
  .object({
    ruta: z.enum(RUTAS_ROVER).optional(),
    titulo: z.string().trim().min(1).max(400).optional(),
    acciones: z.string().max(2000).nullable().optional(),
    plazo: z.string().trim().max(120).nullable().optional(),
    recursos: z.string().trim().max(300).nullable().optional(),
    estado: z.enum(['EN_CURSO', 'LOGRADA', 'PAUSADA']).optional(),
    autoevaluacion: z.string().max(2000).nullable().optional(),
    devolucionEducador: z.string().max(2000).nullable().optional(),
    fechaLogro: fechaIso.nullable().optional(),
    validado: z.boolean().optional(),
  })
  .strict();
export type ActualizarMetaPlanPersonalDto = z.infer<typeof ActualizarMetaPlanPersonalSchema>;

// ---------------- Experiencias de Rama (Caminantes y Rovers) ----------------

export const ListarExperienciasQuerySchema = z.object({
  ramaCodigo: z.enum(RAMAS_EXPERIENCIA).optional(),
});
export type ListarExperienciasQueryDto = z.infer<typeof ListarExperienciasQuerySchema>;

export const CrearExperienciaRamaSchema = z
  .object({
    ramaCodigo: z.enum(RAMAS_EXPERIENCIA),
    tipo: z.enum(TIPOS_EXPERIENCIA_RAMA),
    campoAccion: z.enum(CAMPOS_ACCION_EXPERIENCIA).nullish(),
    titulo: z.string().trim().min(1, 'El título es obligatorio').max(200),
    rol: z.enum(ROLES_EXPERIENCIA).default('PARTICIPANTE'),
    etapaProyecto: z.enum(ETAPAS_PROYECTO).nullish(),
    fechaInicio: fechaIso.nullish(),
    fechaFin: fechaIso.nullish(),
    notas: z.string().max(2000).nullish(),
  })
  .strict();
export type CrearExperienciaRamaDto = z.infer<typeof CrearExperienciaRamaSchema>;

export const ActualizarExperienciaRamaSchema = z
  .object({
    tipo: z.enum(TIPOS_EXPERIENCIA_RAMA).optional(),
    campoAccion: z.enum(CAMPOS_ACCION_EXPERIENCIA).nullable().optional(),
    titulo: z.string().trim().min(1).max(200).optional(),
    rol: z.enum(ROLES_EXPERIENCIA).optional(),
    etapaProyecto: z.enum(ETAPAS_PROYECTO).nullable().optional(),
    fechaInicio: fechaIso.nullable().optional(),
    fechaFin: fechaIso.nullable().optional(),
    notas: z.string().max(2000).nullable().optional(),
    validado: z.boolean().optional(),
  })
  .strict();
export type ActualizarExperienciaRamaDto = z.infer<typeof ActualizarExperienciaRamaSchema>;

// ---------------- Insignias, Promesa, Especialidades y Reconocimientos ----------------

export const EstadoEntregaInsigniaSchema = z.enum(['PENDIENTE_ENTREGA', 'ENTREGADA']);
export type EstadoEntregaInsigniaDto = z.infer<typeof EstadoEntregaInsigniaSchema>;

export const CrearInsigniaMiembroSchema = z
  .object({
    ramaId: z.number().int().positive().nullish(),
    tipo: z.enum(TIPOS_INSIGNIA),
    nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(160),
    area: z.string().trim().max(80).nullish(),
    fase: z.enum(FASES_ESPECIALIDAD).nullish(),
    personaExperta: z.string().trim().max(120).nullish(),
    estadoEntrega: EstadoEntregaInsigniaSchema.optional(),
    fechaEntrega: fechaIso.nullish(),
    observaciones: z.string().trim().max(500).nullish(),
  })
  .strict();
export type CrearInsigniaMiembroDto = z.infer<typeof CrearInsigniaMiembroSchema>;

export const ActualizarInsigniaMiembroSchema = z
  .object({
    ramaId: z.number().int().positive().nullable().optional(),
    tipo: z.enum(TIPOS_INSIGNIA).optional(),
    nombre: z.string().trim().min(1).max(160).optional(),
    area: z.string().trim().max(80).nullable().optional(),
    fase: z.enum(FASES_ESPECIALIDAD).nullable().optional(),
    personaExperta: z.string().trim().max(120).nullable().optional(),
    estadoEntrega: EstadoEntregaInsigniaSchema.optional(),
    fechaEntrega: fechaIso.nullable().optional(),
    observaciones: z.string().trim().max(500).nullable().optional(),
  })
  .strict();
export type ActualizarInsigniaMiembroDto = z.infer<typeof ActualizarInsigniaMiembroSchema>;

const idsUnicosSchema = (mensajeVacio: string) =>
  z
    .array(z.number().int().positive())
    .min(1, mensajeVacio)
    .max(200, 'Máximo 200 registros por operación')
    .transform((ids) => [...new Set(ids)]);

export const CrearInsigniasLoteSchema = z
  .object({
    usuariosIds: idsUnicosSchema('Seleccioná al menos un protagonista'),
    ramaId: z.number().int().positive().nullish(),
    tipo: z.enum(TIPOS_INSIGNIA),
    nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(160),
    area: z.string().trim().max(80).nullish(),
    fase: z.enum(FASES_ESPECIALIDAD).nullish(),
    personaExperta: z.string().trim().max(120).nullish(),
    estadoEntrega: EstadoEntregaInsigniaSchema.default('ENTREGADA'),
    fechaEntrega: fechaIso.nullish(),
    observaciones: z.string().trim().max(500).nullish(),
  })
  .strict();
export type CrearInsigniasLoteDto = z.infer<typeof CrearInsigniasLoteSchema>;

export const EntregarInsigniasLoteSchema = z
  .object({
    insigniasIds: idsUnicosSchema('Seleccioná al menos una insignia'),
    fechaEntrega: fechaIso.nullish(),
  })
  .strict();
export type EntregarInsigniasLoteDto = z.infer<typeof EntregarInsigniasLoteSchema>;

export const ActualizarHitoLoteSchema = z
  .object({
    usuariosIds: idsUnicosSchema('Seleccioná al menos un protagonista'),
    hitoId: z.number().int().positive('Elegí un hito'),
    estado: z.enum(['PENDIENTE', 'EN_PROGRESO', 'LOGRADO']),
    fechaLogro: fechaIso.nullish(),
    observaciones: z.string().trim().max(500).nullish(),
  })
  .strict();
export type ActualizarHitoLoteDto = z.infer<typeof ActualizarHitoLoteSchema>;
