-- AlterTable gastos
ALTER TABLE "gastos"
  ADD COLUMN "campamento_id" INTEGER;

CREATE INDEX "gastos_campamento_id_idx" ON "gastos"("campamento_id");

ALTER TABLE "gastos"
  ADD CONSTRAINT "gastos_campamento_id_fkey"
  FOREIGN KEY ("campamento_id") REFERENCES "campamentos"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable campamento_inscripciones
ALTER TABLE "campamento_inscripciones"
  ADD COLUMN "checkin_salida_at" TIMESTAMP(3),
  ADD COLUMN "checkin_salida_por_id" INTEGER,
  ADD COLUMN "retiro_at" TIMESTAMP(3),
  ADD COLUMN "retiro_por_id" INTEGER,
  ADD COLUMN "retiro_responsable_nombre" VARCHAR(160),
  ADD COLUMN "retiro_responsable_dni" VARCHAR(30),
  ADD COLUMN "retiro_responsable_vinculo" VARCHAR(80),
  ADD COLUMN "retiro_verificado_autorizado" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "campamento_inscripciones"
  ADD CONSTRAINT "campamento_inscripciones_checkin_salida_por_id_fkey"
  FOREIGN KEY ("checkin_salida_por_id") REFERENCES "usuarios"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "campamento_inscripciones"
  ADD CONSTRAINT "campamento_inscripciones_retiro_por_id_fkey"
  FOREIGN KEY ("retiro_por_id") REFERENCES "usuarios"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
