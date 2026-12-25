import { z } from 'zod';
import {
  DestinatarioAvisoTipo,
  EstadoCicloPrograma,
  PrioridadNecesidadInventario,
  TipoBloquePrograma,
  TipoNecesidadInventario,
} from '@prisma/client';

const FECHA_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const HORA_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const ListarCiclosProgramaQuerySchema = z.object({
  unidadId: z.coerce.number().int().positive().optional(),
  cicloAnio: z.coerce.number().int().min(2020).max(2100).optional(),
});
export type ListarCiclosProgramaQueryDto = z.infer<typeof ListarCiclosProgramaQuerySchema>;

export const CrearCicloProgramaSchema = z
  .object({
    unidadId: z.coerce.number().int().positive(),
    cicloAnio: z.coerce.number().int().min(2020).max(2100),
    titulo: z.string().trim().min(2, 'Ingresá un título para el ciclo').max(160),
    objetivo: z.string().trim().min(3, 'Ingresá el objetivo del ciclo').max(2000),
    marcoSimbolico: z.string().trim().max(200).nullable().optional(),
    fechaInicio: z.string().regex(FECHA_ISO_REGEX, 'Fecha de inicio inválida (YYYY-MM-DD)'),
    fechaFin: z.string().regex(FECHA_ISO_REGEX, 'Fecha de fin inválida (YYYY-MM-DD)'),
    estado: z.nativeEnum(EstadoCicloPrograma).optional(),
    generarSabados: z.boolean().optional(),
    horaInicioDefecto: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    horaFinDefecto: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    lugarDefecto: z.string().trim().max(160).nullable().optional(),
  })
  .refine((d) => d.fechaInicio <= d.fechaFin, {
    message: 'La fecha de inicio debe ser anterior o igual a la fecha de fin',
    path: ['fechaFin'],
  })
  .refine(
    (d) => !d.horaInicioDefecto || !d.horaFinDefecto || d.horaInicioDefecto < d.horaFinDefecto,
    {
      message: 'La hora de fin debe ser posterior a la hora de inicio',
      path: ['horaFinDefecto'],
    },
  );
export type CrearCicloProgramaDto = z.infer<typeof CrearCicloProgramaSchema>;

export const ActualizarCicloProgramaSchema = z
  .object({
    titulo: z.string().trim().min(2).max(160).optional(),
    objetivo: z.string().trim().min(3).max(2000).optional(),
    marcoSimbolico: z.string().trim().max(200).nullable().optional(),
    fechaInicio: z.string().regex(FECHA_ISO_REGEX, 'Fecha de inicio inválida (YYYY-MM-DD)').optional(),
    fechaFin: z.string().regex(FECHA_ISO_REGEX, 'Fecha de fin inválida (YYYY-MM-DD)').optional(),
    estado: z.nativeEnum(EstadoCicloPrograma).optional(),
  })
  .refine((d) => !d.fechaInicio || !d.fechaFin || d.fechaInicio <= d.fechaFin, {
    message: 'La fecha de inicio debe ser anterior o igual a la fecha de fin',
    path: ['fechaFin'],
  });
export type ActualizarCicloProgramaDto = z.infer<typeof ActualizarCicloProgramaSchema>;

export const CrearPlanReunionSchema = z
  .object({
    fecha: z.string().regex(FECHA_ISO_REGEX, 'Fecha inválida (YYYY-MM-DD)'),
    horaInicio: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    horaFin: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    titulo: z.string().trim().min(2, 'Ingresá un título').max(160),
    objetivoReunion: z.string().trim().max(500).nullable().optional(),
    lugar: z.string().trim().max(160).nullable().optional(),
    materialesTraerFamilias: z.string().trim().max(500).nullable().optional(),
    evaluacion: z.string().trim().max(3000).nullable().optional(),
  })
  .refine((d) => !d.horaInicio || !d.horaFin || d.horaInicio < d.horaFin, {
    message: 'La hora de fin debe ser posterior a la hora de inicio',
    path: ['horaFin'],
  });
export type CrearPlanReunionDto = z.infer<typeof CrearPlanReunionSchema>;

export const ActualizarPlanReunionSchema = z
  .object({
    fecha: z.string().regex(FECHA_ISO_REGEX, 'Fecha inválida (YYYY-MM-DD)').optional(),
    horaInicio: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    horaFin: z.string().regex(HORA_HHMM_REGEX, 'Hora inválida (HH:mm)').optional(),
    titulo: z.string().trim().min(2).max(160).optional(),
    objetivoReunion: z.string().trim().max(500).nullable().optional(),
    lugar: z.string().trim().max(160).nullable().optional(),
    materialesTraerFamilias: z.string().trim().max(500).nullable().optional(),
    evaluacion: z.string().trim().max(3000).nullable().optional(),
  })
  .refine((d) => !d.horaInicio || !d.horaFin || d.horaInicio < d.horaFin, {
    message: 'La hora de fin debe ser posterior a la hora de inicio',
    path: ['horaFin'],
  });
export type ActualizarPlanReunionDto = z.infer<typeof ActualizarPlanReunionSchema>;

export const CrearBloqueProgramaSchema = z.object({
  tipo: z.nativeEnum(TipoBloquePrograma).optional(),
  titulo: z.string().trim().min(2, 'Ingresá un título para la actividad').max(160),
  descripcion: z.string().trim().max(3000).nullable().optional(),
  duracionMinutos: z.coerce.number().int().min(1).max(600).default(30),
  responsableId: z.coerce.number().int().positive().nullable().optional(),
  encargadosTexto: z.string().trim().max(160).nullable().optional(),
  materialesTexto: z.string().trim().max(400).nullable().optional(),
  elementoInventarioId: z.coerce.number().int().positive().nullable().optional(),
  recursoBibliotecaId: z.coerce.number().int().positive().nullable().optional(),
  hitoProgresionId: z.coerce.number().int().positive().nullable().optional(),
});
export type CrearBloqueProgramaDto = z.infer<typeof CrearBloqueProgramaSchema>;

export const ActualizarBloqueProgramaSchema = z.object({
  tipo: z.nativeEnum(TipoBloquePrograma).optional(),
  titulo: z.string().trim().min(2).max(160).optional(),
  descripcion: z.string().trim().max(3000).nullable().optional(),
  duracionMinutos: z.coerce.number().int().min(1).max(600).optional(),
  responsableId: z.coerce.number().int().positive().nullable().optional(),
  encargadosTexto: z.string().trim().max(160).nullable().optional(),
  materialesTexto: z.string().trim().max(400).nullable().optional(),
  elementoInventarioId: z.coerce.number().int().positive().nullable().optional(),
  recursoBibliotecaId: z.coerce.number().int().positive().nullable().optional(),
  hitoProgresionId: z.coerce.number().int().positive().nullable().optional(),
});
export type ActualizarBloqueProgramaDto = z.infer<typeof ActualizarBloqueProgramaSchema>;

export const ReordenarBloquesSchema = z.object({
  ordenIds: z.array(z.coerce.number().int().positive()).min(1),
});
export type ReordenarBloquesDto = z.infer<typeof ReordenarBloquesSchema>;

export const MandarBloqueInventarioSchema = z.object({
  ambito: z.enum(['GRUPO', 'SECCION']),
  tipo: z.nativeEnum(TipoNecesidadInventario),
  titulo: z.string().trim().min(2, 'Indicá qué necesitás comprar, reponer o arreglar').max(180),
  cantidad: z.coerce.number().int().min(1).max(9999).default(1),
  prioridad: z.nativeEnum(PrioridadNecesidadInventario).default(PrioridadNecesidadInventario.MEDIA),
  notas: z.string().trim().max(500).nullable().optional(),
});
export type MandarBloqueInventarioDto = z.infer<typeof MandarBloqueInventarioSchema>;

export const AvisarFamiliasReunionSchema = z.object({
  destinatarioTipo: z
    .enum([DestinatarioAvisoTipo.TODOS, DestinatarioAvisoTipo.PROTAGONISTAS])
    .default(DestinatarioAvisoTipo.TODOS),
  titulo: z.string().trim().min(3, 'Ingresá un título para el aviso').max(120),
  mensaje: z.string().trim().min(5, 'Ingresá el mensaje del aviso').max(4000),
  enviarPush: z.boolean().optional(),
  enviarEmail: z.boolean().optional(),
});
export type AvisarFamiliasReunionDto = z.infer<typeof AvisarFamiliasReunionSchema>;
