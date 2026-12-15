import { EstadoEntrega } from '@prisma/client';
import { z } from 'zod';
import { EsquemaCamposSchema } from '../common/utils/plantillas.util.js';

const jsonRecord = z
  .record(z.string().max(120), z.unknown())
  .refine((obj) => Object.keys(obj).length <= 500, 'Demasiadas claves en objeto JSON');

/** Tope de las respuestas de un legajo serializadas: son texto, no llevan archivos. */
export const MAX_BYTES_RESPUESTAS_LEGAJO = 256 * 1024;
const respuestasRecord = jsonRecord.refine(
  (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= MAX_BYTES_RESPUESTAS_LEGAJO,
  'Las respuestas del legajo son demasiado extensas',
);

// ---------------- Plantillas ----------------
const PlantillaBase = z.object({
  codigo: z.string().trim().min(2).max(50),
  titulo: z.string().trim().min(2).max(150),
  version: z.string().trim().min(1).max(20),
  cicloAnio: z.number().int().min(2000).max(2100),
  esquemaCamposJson: EsquemaCamposSchema,
  mapeoPdfJson: jsonRecord,
  activa: z.boolean(),
});

// Los valores por defecto van solo en el alta: con `.partial()` editar una plantilla inactiva la activaba.
export const CrearPlantillaSchema = PlantillaBase.extend({ activa: z.boolean().default(true) });
export type CrearPlantillaDto = z.infer<typeof CrearPlantillaSchema>;

export const EditarPlantillaSchema = PlantillaBase.partial();
export type EditarPlantillaDto = z.infer<typeof EditarPlantillaSchema>;

/** Copia de documentos del año anterior a `cicloAnio`. */
export const PrepararPlantillasCicloSchema = z.object({
  cicloAnio: z.number().int().min(2000).max(2100),
  plantillaIds: z.array(z.number().int().positive()).min(1, 'Elegí al menos un documento').max(200),
});
export type PrepararPlantillasCicloDto = z.infer<typeof PrepararPlantillasCicloSchema>;

// ---------------- Entregas / Formularios ----------------
export const GuardarEntregaSchema = z.object({
  usuarioId: z.number().int().positive(),
  plantillaId: z.number().int().positive(),
  cicloAnio: z.number().int().min(2000).max(2100),
  respuestas: respuestasRecord,
  /** Si es true, finaliza el borrador y genera el hash para impresión física */
  finalizarParaFirma: z.boolean().default(false),
  /** Si es true, actualiza también los datosFijosJson del usuario con las respuestas de campos coincidentes */
  actualizarDatosFijos: z.boolean().default(true),
});
export type GuardarEntregaDto = z.infer<typeof GuardarEntregaSchema>;

export const ListarEntregasQuerySchema = z.object({
  usuarioId: z.coerce.number().int().positive().optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  plantillaId: z.coerce.number().int().positive().optional(),
  cicloAnio: z.coerce.number().int().min(2000).max(2100).optional(),
  estado: z.enum(EstadoEntrega).optional(),
});
export type ListarEntregasQueryDto = z.infer<typeof ListarEntregasQuerySchema>;
