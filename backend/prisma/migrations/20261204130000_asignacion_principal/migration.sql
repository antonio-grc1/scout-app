-- Rol principal elegible por miembro: una asignación activa marcada por persona.
ALTER TABLE "asignaciones_miembro" ADD COLUMN "es_principal" BOOLEAN NOT NULL DEFAULT false;

-- Carga inicial con el mismo criterio que usaba la app: sección de rama o rol protagonista primero; si empatan, la más antigua.
WITH ranked AS (
  SELECT a.id,
         ROW_NUMBER() OVER (
           PARTITION BY a.usuario_id
           ORDER BY CASE WHEN u.tipo = 'SECCION_RAMA' OR r.tipo_miembro = 'PROTAGONISTA' THEN 0 ELSE 1 END,
                    a.fecha_inicio ASC, a.id ASC
         ) AS rn
  FROM "asignaciones_miembro" a
  JOIN "unidades_organizativas" u ON u.id = a.unidad_id
  JOIN "roles" r ON r.id = a.rol_id
  WHERE a.activo = true
)
UPDATE "asignaciones_miembro" am SET "es_principal" = true
FROM ranked WHERE am.id = ranked.id AND ranked.rn = 1;
