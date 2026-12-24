-- CreateTable
CREATE TABLE "concepto_cuota_unidades" (
    "concepto_id" INTEGER NOT NULL,
    "unidad_id" INTEGER NOT NULL,

    CONSTRAINT "concepto_cuota_unidades_pkey" PRIMARY KEY ("concepto_id","unidad_id")
);

-- CreateIndex
CREATE INDEX "concepto_cuota_unidades_unidad_id_idx" ON "concepto_cuota_unidades"("unidad_id");

-- AddForeignKey
ALTER TABLE "concepto_cuota_unidades" ADD CONSTRAINT "concepto_cuota_unidades_concepto_id_fkey" FOREIGN KEY ("concepto_id") REFERENCES "conceptos_cuota"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "concepto_cuota_unidades" ADD CONSTRAINT "concepto_cuota_unidades_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill unidades existentes desde conceptos_cuota.unidad_id (solo cobros puntuales)
INSERT INTO "concepto_cuota_unidades" ("concepto_id", "unidad_id")
SELECT "id", "unidad_id"
FROM "conceptos_cuota"
WHERE "unidad_id" IS NOT NULL AND "plan_cuota_mensual_id" IS NULL
ON CONFLICT DO NOTHING;

-- Habilitar Row Level Security
ALTER TABLE "concepto_cuota_unidades" ENABLE ROW LEVEL SECURITY;
