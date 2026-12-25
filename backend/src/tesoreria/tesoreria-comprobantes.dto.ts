import { EstadoComprobanteTransferencia } from '@prisma/client';
import { z } from 'zod';
import { MIMES_ADJUNTOS_PERMITIDOS } from '../common/storage/storage.service.js';
import { ImputacionItemSchema, referenciaComprobanteSchema } from './tesoreria.dto.js';

const montoPositivo = z.coerce
  .number()
  .min(0.01, 'El monto debe ser al menos $0,01')
  .max(999_999_999.99, 'El monto excede el límite permitido')
  .refine((n) => Number.isFinite(n), 'Monto inválido')
  .refine(
    (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
    'El monto puede tener como máximo 2 decimales',
  );

const fechaIso = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const InformarComprobanteSchema = z
  .object({
    /** Opcional: si lo envía un familiar para un hermano del mismo GrupoFamiliar. */
    usuarioId: z.number().int().positive().optional(),
    /** Opcional: si el comprobante paga un pedido de un evento económico en vez de cuotas. */
    pedidoEventoId: z.number().int().positive().optional(),
    montoInformado: montoPositivo,
    fechaTransferencia: fechaIso,
    referencia: referenciaComprobanteSchema.nullish(),
    observaciones: z.string().trim().max(500).nullish(),
    cargosIds: z.array(z.number().int().positive()).max(50).default([]),
    archivo: z.object({
      nombreOriginal: z.string().trim().min(1, 'Indicá el nombre del archivo').max(255),
      mimeType: z.enum(MIMES_ADJUNTOS_PERMITIDOS),
      contenidoBase64: z.string().min(10, 'Adjuntá un comprobante válido').max(3_200_000),
    }),
  })
  .strict();
export type InformarComprobanteDto = z.infer<typeof InformarComprobanteSchema>;

export const ListarComprobantesQuerySchema = z.object({
  estado: z
    .enum([
      EstadoComprobanteTransferencia.PENDIENTE,
      EstadoComprobanteTransferencia.APROBADO,
      EstadoComprobanteTransferencia.RECHAZADO,
      'TODOS',
    ])
    .default(EstadoComprobanteTransferencia.PENDIENTE),
  origen: z.enum(['TODOS', 'CUOTAS', 'EVENTOS']).optional(),
  unidadId: z.coerce.number().int().positive().optional(),
});
export type ListarComprobantesQueryDto = z.infer<typeof ListarComprobantesQuerySchema>;

export const AprobarComprobanteSchema = z
  .object({
    cuentaId: z.number().int().positive('Elegí la cuenta bancaria donde ingresó la transferencia').optional(),
    montoAprobado: montoPositivo.optional(),
    fechaPago: fechaIso.optional(),
    referenciaComprobante: referenciaComprobanteSchema.optional(),
    observaciones: z.string().trim().max(500).optional(),
    imputaciones: z.array(ImputacionItemSchema).optional(),
  })
  .strict();
export type AprobarComprobanteDto = z.infer<typeof AprobarComprobanteSchema>;

export const RechazarComprobanteSchema = z
  .object({
    motivoRechazo: z
      .string()
      .trim()
      .min(3, 'Indicá brevemente el motivo del rechazo')
      .max(300, 'El motivo no puede superar los 300 caracteres'),
  })
  .strict();
export type RechazarComprobanteDto = z.infer<typeof RechazarComprobanteSchema>;
