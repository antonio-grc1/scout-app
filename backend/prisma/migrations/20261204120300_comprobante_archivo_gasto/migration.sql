-- Foto o PDF del comprobante de un gasto de caja (ticket, factura), guardado en archivos_adjuntos.
ALTER TABLE "gastos" ADD COLUMN "comprobante_archivo_id" INTEGER;

CREATE UNIQUE INDEX "gastos_comprobante_archivo_id_key" ON "gastos"("comprobante_archivo_id");

ALTER TABLE "gastos" ADD CONSTRAINT "gastos_comprobante_archivo_id_fkey" FOREIGN KEY ("comprobante_archivo_id") REFERENCES "archivos_adjuntos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
