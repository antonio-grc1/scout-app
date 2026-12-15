-- La fecha límite de un campamento se guarda como el último instante del día en Argentina, que en UTC
-- ya es el día siguiente: el cobro quedaba venciendo un día después. Se corrigen los ya creados.
UPDATE "conceptos_cuota" k
SET "fecha_vencimiento" = (c."fecha_limite_confirmacion" - INTERVAL '3 hours')::date
FROM "campamentos" c
WHERE c."concepto_cuota_id" = k."id"
  AND c."fecha_limite_confirmacion" IS NOT NULL
  AND k."fecha_vencimiento" = c."fecha_limite_confirmacion"::date;
