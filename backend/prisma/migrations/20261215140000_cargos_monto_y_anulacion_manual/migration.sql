-- Marca los cargos que alguien ajustó o anuló a mano, para que los recálculos automáticos no los pisen.
ALTER TABLE "cargos_miembro"
  ADD COLUMN "monto_manual" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "anulado_manual" BOOLEAN NOT NULL DEFAULT false;

-- Montos ajustados antes de este cambio: los que difieren del monto general y figuran editados en el
-- historial, o los que tienen el precio general con más descuento que el que les tocaba (beca).
UPDATE "cargos_miembro" cm
SET "monto_manual" = true
FROM (
  SELECT
    c."id",
    (c."monto_original" = k."monto_base") AS precio_general,
    c."monto_descuento" - (
      CASE
        WHEN k."permite_descuento_hermanos" AND g."id" IS NOT NULL
        THEN ROUND(k."monto_base" * COALESCE(k."porcentaje_descuento_hermanos", g."porcentaje_descuento_hermanos", 0) / 100, 2)
        ELSE 0
      END
    ) AS descuento_de_mas,
    EXISTS (
      SELECT 1 FROM "registros_auditoria" r
      WHERE r."entidad" = 'Cargo' AND r."accion" IN ('EDITAR', 'CREAR') AND r."entidad_id" = c."id"
    ) AS figura_editado
  FROM "cargos_miembro" c
  JOIN "conceptos_cuota" k ON k."id" = c."concepto_id"
  JOIN "usuarios" u ON u."id" = c."usuario_id"
  LEFT JOIN "grupos_familiares" g ON g."id" = u."grupo_familiar_id"
  WHERE k."destinatario_tipo" <> 'INDIVIDUAL'
) x
WHERE x."id" = cm."id"
  AND (
    (x.figura_editado AND (NOT x.precio_general OR ABS(x.descuento_de_mas) > 0.01))
    OR (x.precio_general AND x.descuento_de_mas > 0.01)
  );

-- Anulados a mano antes de este cambio: los que figuran así en el historial y no se reactivaron después.
UPDATE "cargos_miembro" cm
SET "anulado_manual" = true
WHERE cm."estado" = 'ANULADO'
  AND (
    SELECT r."accion" FROM "registros_auditoria" r
    WHERE r."entidad" = 'Cargo' AND r."accion" IN ('ANULAR', 'REACTIVAR') AND r."entidad_id" = cm."id"
    ORDER BY r."id" DESC
    LIMIT 1
  ) = 'ANULAR';
