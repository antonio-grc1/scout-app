import { EstadoPreinscripcion } from '@prisma/client';
import { z } from 'zod';

const dniOpcional = z
  .string()
  .trim()
  .overwrite((v) => v.replace(/[.\s-]/g, ''))
  .refine((v) => v === '' || /^\d{6,11}$/.test(v), 'El DNI debe tener entre 6 y 11 dígitos')
  .transform((v) => (v === '' ? null : v));

const dniRequerido = z
  .string()
  .trim()
  .overwrite((v) => v.replace(/[.\s-]/g, ''))
  .regex(/^\d{6,11}$/, 'El DNI debe tener entre 6 y 11 dígitos');

const emailOpcional = z
  .string()
  .trim()
  .transform((v) => (v === '' ? null : v))
  .refine((v) => v === null || z.string().email().max(150).safeParse(v).success, 'Email inválido');

export const CrearPreinscripcionPublicaSchema = z
  .object({
    nombre: z.string().trim().min(2, 'Ingresá el nombre').max(100),
    apellido: z.string().trim().min(2, 'Ingresá el apellido').max(100),
    dni: dniOpcional.nullish(),
    fechaNacimiento: z.iso.date('Fecha de nacimiento inválida (AAAA-MM-DD)'),
    nombreResponsable: z
      .string()
      .trim()
      .min(2, 'Ingresá el nombre del adulto responsable')
      .max(150),
    telefonoContacto: z
      .string()
      .trim()
      .min(6, 'Ingresá un teléfono de contacto válido')
      .max(50),
    emailContacto: emailOpcional.nullish(),
    observacionesFamilia: z.string().trim().max(600).nullish(),
    /** Campo trampa anti-bots (debe llegar vacío). */
    sitioWeb: z.string().max(200).optional(),
  })
  .strict();
export type CrearPreinscripcionPublicaDto = z.infer<typeof CrearPreinscripcionPublicaSchema>;

export const ListarPreinscripcionesQuerySchema = z.object({
  estado: z.nativeEnum(EstadoPreinscripcion).optional(),
  unidadId: z.coerce.number().int().positive().optional(),
});
export type ListarPreinscripcionesQueryDto = z.infer<typeof ListarPreinscripcionesQuerySchema>;

export const ActualizarPreinscripcionSchema = z
  .object({
    estado: z
      .enum([
        EstadoPreinscripcion.NUEVA,
        EstadoPreinscripcion.EN_LISTA_ESPERA,
        EstadoPreinscripcion.CONTACTADA,
        EstadoPreinscripcion.DESCARTADA,
      ])
      .optional(),
    unidadSugeridaId: z.number().int().positive().nullable().optional(),
    notasInternas: z.string().trim().max(600).nullable().optional(),
    dni: dniOpcional.nullish(),
  })
  .strict();
export type ActualizarPreinscripcionDto = z.infer<typeof ActualizarPreinscripcionSchema>;

export const ConvertirPreinscripcionSchema = z
  .object({
    dni: dniRequerido,
    unidadId: z.number().int().positive('Elegí la sección'),
    rolId: z.number().int().positive('Elegí el rol'),
    soloEnviarPorCorreo: z.boolean().optional(),
  })
  .strict();
export type ConvertirPreinscripcionDto = z.infer<typeof ConvertirPreinscripcionSchema>;
