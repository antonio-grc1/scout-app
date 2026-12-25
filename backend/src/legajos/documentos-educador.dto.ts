import { TipoDocumentoEducador } from '@prisma/client';
import { z } from 'zod';
import { MIMES_ADJUNTOS_PERMITIDOS } from '../common/storage/storage.service.js';

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

const archivoAdjuntoSchema = z.object({
  nombreOriginal: z.string().trim().min(1, 'Indicá el nombre del archivo').max(255),
  mimeType: z.enum(MIMES_ADJUNTOS_PERMITIDOS),
  contenidoBase64: z.string().min(10, 'Adjuntá un archivo válido').max(3_200_000),
});

export const ListarDocumentosEducadorQuerySchema = z.object({
  usuarioId: z.coerce.number().int().positive().optional(),
  unidadId: z.coerce.number().int().positive().optional(),
  tipo: z.nativeEnum(TipoDocumentoEducador).optional(),
  estado: z
    .enum(['TODOS', 'VENCIDO', 'POR_VENCER', 'VIGENTE', 'EN_TRAMITE'])
    .default('TODOS'),
});
export type ListarDocumentosEducadorQueryDto = z.infer<
  typeof ListarDocumentosEducadorQuerySchema
>;

export const CrearDocumentoEducadorSchema = z
  .object({
    usuarioId: z.number().int().positive().optional(),
    tipo: z.nativeEnum(TipoDocumentoEducador),
    titulo: z.string().trim().min(2, 'Ingresá un título de al menos 2 caracteres').max(160),
    fechaEmision: fechaIso.nullish(),
    fechaVencimiento: fechaIso.nullish(),
    enTramite: z.boolean().default(false),
    observaciones: z.string().trim().max(500).nullish(),
    archivo: archivoAdjuntoSchema.optional(),
  })
  .strict();
export type CrearDocumentoEducadorDto = z.infer<typeof CrearDocumentoEducadorSchema>;

export const ActualizarDocumentoEducadorSchema = z
  .object({
    tipo: z.nativeEnum(TipoDocumentoEducador).optional(),
    titulo: z.string().trim().min(2, 'Ingresá un título de al menos 2 caracteres').max(160).optional(),
    fechaEmision: fechaIso.nullish(),
    fechaVencimiento: fechaIso.nullish(),
    enTramite: z.boolean().optional(),
    observaciones: z.string().trim().max(500).nullish(),
    archivo: archivoAdjuntoSchema.optional(),
    eliminarArchivo: z.boolean().optional(),
  })
  .strict();
export type ActualizarDocumentoEducadorDto = z.infer<typeof ActualizarDocumentoEducadorSchema>;
