-- CreateEnum
CREATE TYPE "EstadoAsistencia" AS ENUM ('PRESENTE', 'AUSENTE', 'AUSENTE_CON_AVISO');

-- AlterTable
ALTER TABLE "asistencia_registros"
  ADD COLUMN "estado" "EstadoAsistencia" NOT NULL DEFAULT 'PRESENTE',
  ADD COLUMN "motivo_aviso" VARCHAR(200),
  ADD COLUMN "avisado_por_usuario_id" INTEGER;

-- Backfill registros existentes
UPDATE "asistencia_registros"
SET "estado" = CASE WHEN "presente" THEN 'PRESENTE'::"EstadoAsistencia" ELSE 'AUSENTE'::"EstadoAsistencia" END;
