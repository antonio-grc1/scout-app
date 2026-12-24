-- AlterTable
ALTER TABLE "configuracion_recordatorios"
ADD COLUMN "canales_por_tipo_json" JSONB NOT NULL DEFAULT '{}';

-- Backfill retrocompatible con los canales globales actuales
UPDATE "configuracion_recordatorios"
SET "canales_por_tipo_json" = jsonb_build_object(
  'cuotas', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'cuotasVencidas', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'legajos', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'campamentos', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'comprobantes', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'actividades', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'cumpleanos', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email"),
  'asistencia', jsonb_build_object('enviarPush', "enviar_push", 'enviarEmail', "enviar_email")
);
