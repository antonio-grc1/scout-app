-- Nuevos recordatorios automáticos: cuota vencida, campamento sin confirmar y comprobantes para revisar.
ALTER TABLE "configuracion_recordatorios"
    ADD COLUMN "cuotas_vencidas_activo" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "cuotas_vencidas_dias_despues" INTEGER NOT NULL DEFAULT 3,
    ADD COLUMN "campamentos_activo" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "campamentos_dias_antes" INTEGER NOT NULL DEFAULT 2,
    ADD COLUMN "comprobantes_activo" BOOLEAN NOT NULL DEFAULT false;
