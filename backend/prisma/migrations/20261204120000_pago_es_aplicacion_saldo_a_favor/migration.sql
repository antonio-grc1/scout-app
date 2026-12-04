-- Marca propia para los pagos internos que aplican saldo a favor. Antes se distinguían solo por el
-- texto de `referencia_comprobante`, que se podía editar: cambiarlo y revertir el pago acreditaba
-- saldo a favor que nunca existió y borraba el movimiento de caja.
ALTER TABLE "pagos" ADD COLUMN "es_aplicacion_saldo_a_favor" BOOLEAN NOT NULL DEFAULT false;

UPDATE "pagos" SET "es_aplicacion_saldo_a_favor" = true
WHERE "referencia_comprobante" = 'APLICACION_SALDO_A_FAVOR';
