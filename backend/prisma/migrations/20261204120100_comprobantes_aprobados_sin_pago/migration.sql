-- Un comprobante APROBADO sin pago figuraba como acreditado sin estarlo: quedaba así si su pago se
-- revertía o si la aprobación fallaba a mitad de camino. Desde ahora revertir el pago lo reabre;
-- los que ya quedaron así vuelven a pendiente para que tesorería los apruebe o rechace.
UPDATE "comprobantes_transferencia"
SET "estado" = 'PENDIENTE',
    "revisado_por_id" = NULL,
    "revisado_at" = NULL
WHERE "estado" = 'APROBADO'
  AND "pago_id" IS NULL;
