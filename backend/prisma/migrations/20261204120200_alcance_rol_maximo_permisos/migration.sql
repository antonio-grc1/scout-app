-- El alcance por defecto de un rol pasa a ser siempre el mayor de sus permisos. Varias guardas
-- (proteger a usuarios globales, no dejar al grupo sin administrador, pases) leen solo ese campo:
-- un rol guardado con PROPIO y algún permiso UNIDAD o GLOBAL las esquivaba. Se suben los roles que
-- quedaron por debajo; el orden del enum es PROPIO < UNIDAD < GLOBAL.
UPDATE "roles" r
SET "alcance_por_defecto" = m."maximo"
FROM (
  SELECT "rol_id", MAX("alcance") AS "maximo"
  FROM "rol_permisos"
  GROUP BY "rol_id"
) m
WHERE m."rol_id" = r."id"
  AND m."maximo" > r."alcance_por_defecto";
