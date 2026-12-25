-- CreateEnum
CREATE TYPE "EstadoPlanReunion" AS ENUM ('BORRADOR', 'PLANIFICADA', 'REALIZADA', 'SUSPENDIDA');

-- AlterTable planes_reunion: agregar estado
ALTER TABLE "planes_reunion"
  ADD COLUMN "estado" "EstadoPlanReunion" NOT NULL DEFAULT 'PLANIFICADA';

-- CreateTable tipos_actividad_programa
CREATE TABLE "tipos_actividad_programa" (
    "id" SERIAL NOT NULL,
    "unidad_id" INTEGER NOT NULL,
    "nombre" VARCHAR(60) NOT NULL,
    "color" VARCHAR(20) NOT NULL DEFAULT 'brand',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tipos_actividad_programa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tipos_actividad_programa_unidad_id_idx" ON "tipos_actividad_programa"("unidad_id");

-- CreateIndex
CREATE UNIQUE INDEX "tipos_actividad_programa_unidad_id_nombre_key" ON "tipos_actividad_programa"("unidad_id", "nombre");

-- AddForeignKey
ALTER TABLE "tipos_actividad_programa" ADD CONSTRAINT "tipos_actividad_programa_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable actividades_plan_reunion: agregar tipo_personalizado_id
ALTER TABLE "actividades_plan_reunion"
  ADD COLUMN "tipo_personalizado_id" INTEGER;

-- CreateIndex
CREATE INDEX "actividades_plan_reunion_tipo_personalizado_id_idx" ON "actividades_plan_reunion"("tipo_personalizado_id");

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_tipo_personalizado_id_fkey" FOREIGN KEY ("tipo_personalizado_id") REFERENCES "tipos_actividad_programa"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable actividades_plan_responsables (múltiples educadores organizadores por actividad)
CREATE TABLE "actividades_plan_responsables" (
    "actividad_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,

    CONSTRAINT "actividades_plan_responsables_pkey" PRIMARY KEY ("actividad_id","usuario_id")
);

-- CreateIndex
CREATE INDEX "actividades_plan_responsables_usuario_id_idx" ON "actividades_plan_responsables"("usuario_id");

-- AddForeignKey
ALTER TABLE "actividades_plan_responsables" ADD CONSTRAINT "actividades_plan_responsables_actividad_id_fkey" FOREIGN KEY ("actividad_id") REFERENCES "actividades_plan_reunion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_responsables" ADD CONSTRAINT "actividades_plan_responsables_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: migrar responsable_id existente a la tabla de múltiples responsables
INSERT INTO "actividades_plan_responsables" ("actividad_id", "usuario_id")
SELECT "id", "responsable_id"
FROM "actividades_plan_reunion"
WHERE "responsable_id" IS NOT NULL
ON CONFLICT ("actividad_id", "usuario_id") DO NOTHING;

-- Habilitar Row Level Security en las nuevas tablas
ALTER TABLE "tipos_actividad_programa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "actividades_plan_responsables" ENABLE ROW LEVEL SECURITY;
