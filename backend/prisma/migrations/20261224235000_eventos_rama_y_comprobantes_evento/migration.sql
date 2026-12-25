-- AlterTable eventos
ALTER TABLE "eventos"
  ADD COLUMN "unidad_id" INTEGER;

CREATE INDEX "eventos_unidad_id_idx" ON "eventos"("unidad_id");

ALTER TABLE "eventos"
  ADD CONSTRAINT "eventos_unidad_id_fkey"
  FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable comprobantes_transferencia
ALTER TABLE "comprobantes_transferencia"
  ADD COLUMN "pedido_evento_id" INTEGER;

CREATE INDEX "comprobantes_transferencia_pedido_evento_id_idx" ON "comprobantes_transferencia"("pedido_evento_id");

ALTER TABLE "comprobantes_transferencia"
  ADD CONSTRAINT "comprobantes_transferencia_pedido_evento_id_fkey"
  FOREIGN KEY ("pedido_evento_id") REFERENCES "pedidos_evento"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
