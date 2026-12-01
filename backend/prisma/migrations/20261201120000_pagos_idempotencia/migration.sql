-- Clave de idempotencia por cobro: si el navegador reintenta un cobro que ya se registró
-- (por ejemplo, después de un timeout), se devuelve el pago existente en vez de duplicarlo.
ALTER TABLE "pagos" ADD COLUMN "clave_idempotencia" VARCHAR(64);

CREATE UNIQUE INDEX "pagos_clave_idempotencia_key" ON "pagos"("clave_idempotencia");
