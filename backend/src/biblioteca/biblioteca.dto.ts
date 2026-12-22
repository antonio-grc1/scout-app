import {
  CategoriaRecursoBiblioteca,
  DestinatarioAvisoTipo,
  TipoRecursoBiblioteca,
} from '@prisma/client';
import { z } from 'zod';
import { MIMES_ADJUNTOS_PERMITIDOS } from '../common/storage/storage.service.js';
import { queryBooleanOptionalSchema } from '../common/utils/plantillas.util.js';

export const DESTINATARIOS_BIBLIOTECA = [
  DestinatarioAvisoTipo.TODOS,
  DestinatarioAvisoTipo.PROTAGONISTAS,
  DestinatarioAvisoTipo.EDUCADORES,
] as const;

export function esUrlHttpsSegura(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

const urlHttpsSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(esUrlHttpsSegura, 'El enlace externo debe comenzar con https:// y ser una URL válida');

const archivoEntradaSchema = z.object({
  nombreOriginal: z.string().trim().min(1, 'Indicá el nombre del archivo').max(255),
  mimeType: z.enum(MIMES_ADJUNTOS_PERMITIDOS),
  contenidoBase64: z.string().min(10, 'Adjuntá un archivo válido').max(3_200_000),
});

export const ListarRecursosBibliotecaQuerySchema = z.object({
  categoria: z.nativeEnum(CategoriaRecursoBiblioteca).optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(100).optional(),
  soloOffline: queryBooleanOptionalSchema,
});
export type ListarRecursosBibliotecaQueryDto = z.infer<
  typeof ListarRecursosBibliotecaQuerySchema
>;

export const CrearRecursoBibliotecaSchema = z
  .object({
    titulo: z.string().trim().min(1, 'El título es obligatorio').max(150),
    descripcion: z.string().trim().max(2000).nullish(),
    categoria: z.nativeEnum(CategoriaRecursoBiblioteca).default(CategoriaRecursoBiblioteca.OTRO),
    tipo: z.nativeEnum(TipoRecursoBiblioteca),
    urlExterna: urlHttpsSchema.nullish(),
    archivo: archivoEntradaSchema.nullish(),
    /** Alternativa a `archivo`: ID de un archivo recién subido vía POST /biblioteca/archivo. */
    archivoId: z.number().int().positive().nullish(),
    /** null = recurso visible para todo el grupo (solo alcance GLOBAL). */
    unidadId: z.number().int().positive().nullish(),
    destinatarioTipo: z.enum(DESTINATARIOS_BIBLIOTECA).default(DestinatarioAvisoTipo.TODOS),
    destacadoOffline: z.boolean().default(false),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.tipo === TipoRecursoBiblioteca.ENLACE && !data.urlExterna) {
      ctx.addIssue({
        code: 'custom',
        path: ['urlExterna'],
        message: 'Indicá el enlace https:// del recurso',
      });
    }
    if (data.tipo === TipoRecursoBiblioteca.ARCHIVO && !data.archivo && !data.archivoId) {
      ctx.addIssue({
        code: 'custom',
        path: ['archivo'],
        message: 'Adjuntá un archivo PDF o imagen',
      });
    }
  });
export type CrearRecursoBibliotecaDto = z.infer<typeof CrearRecursoBibliotecaSchema>;

export const EditarRecursoBibliotecaSchema = z
  .object({
    titulo: z.string().trim().min(1).max(150),
    descripcion: z.string().trim().max(2000).nullable(),
    categoria: z.nativeEnum(CategoriaRecursoBiblioteca),
    urlExterna: urlHttpsSchema.nullable(),
    archivo: archivoEntradaSchema,
    archivoId: z.number().int().positive(),
    unidadId: z.number().int().positive().nullable(),
    destinatarioTipo: z.enum(DESTINATARIOS_BIBLIOTECA),
    destacadoOffline: z.boolean(),
  })
  .partial()
  .strict();
export type EditarRecursoBibliotecaDto = z.infer<typeof EditarRecursoBibliotecaSchema>;
