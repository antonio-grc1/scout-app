-- CreateEnum
CREATE TYPE "EstadoEntregaInsignia" AS ENUM ('PENDIENTE_ENTREGA', 'ENTREGADA');

-- AlterTable
ALTER TABLE "insignias_miembro"
  ADD COLUMN "estado_entrega" "EstadoEntregaInsignia" NOT NULL DEFAULT 'ENTREGADA';

-- CreateIndex
CREATE INDEX "insignias_miembro_estado_entrega_idx" ON "insignias_miembro"("estado_entrega");
