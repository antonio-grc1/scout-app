-- Recordatorios automáticos: actividades del día siguiente y cumpleaños.
ALTER TABLE "configuracion_recordatorios"
    ADD COLUMN "actividades_activo" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "cumpleanos_activo" BOOLEAN NOT NULL DEFAULT false;
