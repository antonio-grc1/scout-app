import { z } from 'zod';
import { queryBooleanOptionalSchema } from '../common/utils/plantillas.util.js';

/** Se guarda sin puntos, espacios ni guiones: el login y las búsquedas comparan contra ese formato. */
const dni = z
  .string()
  .overwrite((v) => v.replace(/[.\s-]/g, ''))
  .regex(/^[0-9A-Za-z]{6,20}$/, 'DNI inválido');
const fecha = z.iso.date('Fecha inválida (AAAA-MM-DD)');
/** Tope de `datosFijosJson` serializado: alineado con el guardado de legajos (256 KB y hasta 250 claves). */
export const MAX_BYTES_DATOS_FIJOS = 256 * 1024;
const datosJson = z
  .record(z.string().max(100), z.unknown())
  .refine((obj) => Object.keys(obj).length <= 250, 'Demasiadas claves en datosFijosJson')
  .refine(
    (obj) => Buffer.byteLength(JSON.stringify(obj), 'utf8') <= MAX_BYTES_DATOS_FIJOS,
    'Los datos del perfil son demasiado extensos',
  );
const email = z.email('Email inválido').max(150);

export const TipoMiembroSchema = z.enum(['PROTAGONISTA', 'EDUCADOR']);
export const VinculoFamiliarSchema = z.enum(['PROTAGONISTA', 'ADULTO_RESPONSABLE']);

export const CrearMiembroSchema = z.object({
  dni,
  nombre: z.string().trim().min(1).max(100),
  apellido: z.string().trim().min(1).max(100),
  fechaNacimiento: fecha,
  /** Fecha de ingreso al grupo (por defecto, hoy): las cuotas mensuales se cobran desde ese mes. */
  fechaIngreso: fecha.optional(),
  emailContacto: email.nullish(),
  telefonoContacto: z.string().trim().max(50).nullish(),
  tipoMiembro: TipoMiembroSchema.optional(),
  vinculoFamiliar: VinculoFamiliarSchema.optional(),
  datosFijosJson: datosJson.optional(),
  unidadId: z.number().int().positive().optional(),
  rolId: z.number().int().positive(),
  cicloAnio: z.number().int().min(2000).max(2100).optional(),
  /** DNI de un hermano ya registrado: vincula el grupo familiar y copia datos compartidos. */
  hermanoDni: dni.optional(),
  copiarDatosHermano: z.boolean().default(true),
  /** Si es true, envía las credenciales por correo y omite `claveTemporal` en la respuesta HTTP. */
  soloEnviarPorCorreo: z.boolean().optional().default(false),
});
export type CrearMiembroDto = z.infer<typeof CrearMiembroSchema>;

/** Campos que puede editar el propio miembro (alcance PROPIO). */
export const CAMPOS_EDITABLES_PROPIOS = ['emailContacto', 'telefonoContacto', 'datosFijosJson'] as const;

export const EditarMiembroSchema = z
  .object({
    dni,
    nombre: z.string().trim().min(1).max(100),
    apellido: z.string().trim().min(1).max(100),
    fechaNacimiento: fecha,
    fechaIngreso: fecha.nullable(),
    emailContacto: email.nullable(),
    telefonoContacto: z.string().trim().max(50).nullable(),
    tipoMiembro: TipoMiembroSchema,
    /** Se fusiona con el JSON existente; una clave con `null` la elimina. */
    datosFijosJson: datosJson,
    activo: z.boolean(),
  })
  .partial()
  .strict();
export type EditarMiembroDto = z.infer<typeof EditarMiembroSchema>;

export const ActualizarMiPerfilSchema = EditarMiembroSchema.pick({
  emailContacto: true,
  telefonoContacto: true,
  datosFijosJson: true,
}).strict();
export type ActualizarMiPerfilDto = z.infer<typeof ActualizarMiPerfilSchema>;

export const ListarMiembrosSchema = z
  .object({
    unidadId: z.coerce.number().int().positive().optional(),
    rolId: z.coerce.number().int().positive().optional(),
    q: z.string().trim().max(100).optional(),
    busqueda: z.string().trim().max(100).optional(),
    ids: z
      .union([z.string(), z.array(z.coerce.number().int().positive())])
      .optional()
      .transform((val) => {
        if (!val) return undefined;
        const arr = Array.isArray(val)
          ? val
          : val
              .split(',')
              .map((s) => Number(s.trim()))
              .filter((n) => Number.isInteger(n) && n > 0);
        const unicos = [...new Set(arr)].slice(0, 200);
        return unicos.length > 0 ? unicos : undefined;
      }),
    incluirInactivos: queryBooleanOptionalSchema,
    cicloAnio: z.coerce.number().int().min(2000).max(2100).optional(),
    pagina: z.coerce.number().int().min(1).default(1),
    porPagina: z.coerce.number().int().min(1).max(200).default(50),
    limite: z.coerce.number().int().min(1).max(200).optional(),
  })
  .transform((data) => ({
    ...data,
    q: data.q || data.busqueda || undefined,
    porPagina: data.limite || data.porPagina,
  }));
export type ListarMiembrosDto = z.infer<typeof ListarMiembrosSchema>;

export const CrearAsignacionSchema = z.object({
  unidadId: z.number().int().positive().optional(),
  rolId: z.number().int().positive(),
  cicloAnio: z.number().int().min(2000).max(2100).optional(),
});
export type CrearAsignacionDto = z.infer<typeof CrearAsignacionSchema>;

export const CrearNotaMiembroSchema = z
  .object({
    contenido: z
      .string()
      .trim()
      .min(1, 'La nota no puede estar vacía')
      .max(2000, 'La nota no puede superar los 2000 caracteres'),
  })
  .strict();
export type CrearNotaMiembroDto = z.infer<typeof CrearNotaMiembroSchema>;

/** Tope de la foto de perfil ya recortada y comprimida en el navegador (cuadrada, ~400 px). */
export const LIMITE_FOTO_PERFIL_BYTES = 200 * 1024;

export const SubirFotoPerfilSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  /** Base64 de la imagen (con o sin prefijo `data:`). 200 KB en base64 son ~273 000 caracteres. */
  contenidoBase64: z.string().min(10, 'Elegí una foto válida').max(280_000, 'La foto es demasiado pesada'),
});
export type SubirFotoPerfilDto = z.infer<typeof SubirFotoPerfilSchema>;

export const VerificarCredencialQrSchema = z
  .object({
    tokenQr: z.string().trim().min(5, 'Código QR inválido').max(200),
  })
  .strict();
export type VerificarCredencialQrDto = z.infer<typeof VerificarCredencialQrSchema>;
