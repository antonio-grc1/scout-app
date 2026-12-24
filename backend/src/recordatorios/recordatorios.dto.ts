import { z } from 'zod';

export const TIPOS_RECORDATORIO = [
  'cuotas',
  'cuotasVencidas',
  'legajos',
  'campamentos',
  'comprobantes',
  'actividades',
  'cumpleanos',
  'asistencia',
] as const;
export type TipoRecordatorioClave = (typeof TIPOS_RECORDATORIO)[number];

export const CanalesRecordatorioSchema = z.object({
  enviarPush: z.boolean(),
  enviarEmail: z.boolean(),
});
export type CanalesRecordatorio = z.infer<typeof CanalesRecordatorioSchema>;

export const CanalesPorTipoSchema = z.object({
  cuotas: CanalesRecordatorioSchema,
  cuotasVencidas: CanalesRecordatorioSchema,
  legajos: CanalesRecordatorioSchema,
  campamentos: CanalesRecordatorioSchema,
  comprobantes: CanalesRecordatorioSchema,
  actividades: CanalesRecordatorioSchema,
  cumpleanos: CanalesRecordatorioSchema,
  asistencia: CanalesRecordatorioSchema,
});
export type CanalesPorTipo = z.infer<typeof CanalesPorTipoSchema>;

export const GuardarConfigRecordatoriosSchema = z.object({
  cuotasActivo: z.boolean(),
  cuotasDiasAntes: z.number().int().min(0).max(30),
  cuotasVencidasActivo: z.boolean(),
  cuotasVencidasDiasDespues: z.number().int().min(1).max(60),
  legajosActivo: z.boolean(),
  legajosCadaDias: z.number().int().min(1).max(90),
  campamentosActivo: z.boolean(),
  campamentosDiasAntes: z.number().int().min(0).max(30),
  comprobantesActivo: z.boolean(),
  actividadesActivo: z.boolean(),
  cumpleanosActivo: z.boolean(),
  asistenciaActivo: z.boolean(),
  asistenciaFaltasSeguidas: z.number().int().min(2).max(10),
  enviarPush: z.boolean().optional(),
  enviarEmail: z.boolean().optional(),
  canalesPorTipo: CanalesPorTipoSchema.optional(),
});
export type GuardarConfigRecordatoriosDto = z.infer<typeof GuardarConfigRecordatoriosSchema>;
