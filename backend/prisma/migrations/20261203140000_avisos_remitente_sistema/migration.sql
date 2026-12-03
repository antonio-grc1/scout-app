-- Los avisos automáticos salen a nombre del sistema (sin usuario creador).
ALTER TABLE "avisos" ALTER COLUMN "creado_por_usuario_id" DROP NOT NULL;

-- Los recordatorios ya no salen a nombre de quien guardó la configuración.
ALTER TABLE "configuracion_recordatorios" DROP CONSTRAINT "configuracion_recordatorios_remitente_usuario_id_fkey";
ALTER TABLE "configuracion_recordatorios" DROP COLUMN "remitente_usuario_id";
