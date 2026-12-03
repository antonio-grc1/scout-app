-- Recordatorio a educadores cuando un miembro falta N reuniones seguidas.
ALTER TABLE "configuracion_recordatorios"
  ADD COLUMN "asistencia_activo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "asistencia_faltas_seguidas" INTEGER NOT NULL DEFAULT 3;
