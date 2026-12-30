-- Unificar límite (160) y opcionalidad del nombre del día de actividad entre Programa y Asistencia.
ALTER TABLE "reuniones_asistencia"
  ALTER COLUMN "titulo" TYPE VARCHAR(160);

ALTER TABLE "planes_reunion"
  ALTER COLUMN "titulo" DROP NOT NULL;

-- Backfill 1: si Asistencia ya tenía un nombre para esa fecha y Programa tenía el genérico "Reunión #N" (o vacío),
-- adoptar el nombre de Asistencia en Programa.
UPDATE "planes_reunion" pr
SET "titulo" = ra."titulo"
FROM "ciclos_programa" cp
JOIN "reuniones_asistencia" ra
  ON ra."unidad_id" = cp."unidad_id"
WHERE pr."ciclo_programa_id" = cp."id"
  AND ra."fecha" = pr."fecha"
  AND ra."titulo" IS NOT NULL
  AND BTRIM(ra."titulo") <> ''
  AND (pr."titulo" IS NULL OR BTRIM(pr."titulo") = '' OR pr."titulo" ~ '^Reunión #[0-9]+$');

-- Backfill 2: si Asistencia no tenía nombre para esa fecha y Programa sí, copiarlo a Asistencia
-- priorizando ciclos ACTIVO > FINALIZADO > BORRADOR y la actualización más reciente.
UPDATE "reuniones_asistencia" ra
SET "titulo" = sub."titulo"
FROM (
  SELECT DISTINCT ON (cp."unidad_id", pr."fecha")
    cp."unidad_id",
    pr."fecha",
    pr."titulo"
  FROM "planes_reunion" pr
  JOIN "ciclos_programa" cp ON cp."id" = pr."ciclo_programa_id"
  WHERE pr."titulo" IS NOT NULL
    AND BTRIM(pr."titulo") <> ''
  ORDER BY
    cp."unidad_id",
    pr."fecha",
    CASE cp."estado"
      WHEN 'ACTIVO' THEN 0
      WHEN 'FINALIZADO' THEN 1
      ELSE 2
    END,
    pr."updated_at" DESC,
    pr."id" DESC
) sub
WHERE ra."unidad_id" = sub."unidad_id"
  AND ra."fecha" = sub."fecha"
  AND (ra."titulo" IS NULL OR BTRIM(ra."titulo") = '');
