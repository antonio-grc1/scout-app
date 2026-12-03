import { z } from 'zod';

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
  enviarPush: z.boolean(),
  enviarEmail: z.boolean(),
});
export type GuardarConfigRecordatoriosDto = z.infer<typeof GuardarConfigRecordatoriosSchema>;
