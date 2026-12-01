import { z } from 'zod';

export const GuardarConfigRecordatoriosSchema = z.object({
  cuotasActivo: z.boolean(),
  cuotasDiasAntes: z.number().int().min(0).max(30),
  legajosActivo: z.boolean(),
  legajosCadaDias: z.number().int().min(1).max(90),
  enviarPush: z.boolean(),
  enviarEmail: z.boolean(),
});
export type GuardarConfigRecordatoriosDto = z.infer<typeof GuardarConfigRecordatoriosSchema>;
