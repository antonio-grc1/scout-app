-- El nombre visible pasa a ser "Cuota" (sin "Social"): rubro base, planes y conceptos ya creados.
UPDATE "rubros_contables" r
SET "nombre" = 'Cuota'
WHERE r."nombre" ILIKE 'Cuota Social'
  AND NOT EXISTS (
    SELECT 1 FROM "rubros_contables" o WHERE o."nombre" = 'Cuota' AND o."tipo" = r."tipo"
  );

UPDATE "planes_cuota_mensual"
SET "nombre" = regexp_replace("nombre", 'Cuota Social', 'Cuota', 'gi')
WHERE "nombre" ILIKE '%Cuota Social%';

UPDATE "conceptos_cuota"
SET "nombre" = regexp_replace("nombre", 'Cuota Social', 'Cuota', 'gi')
WHERE "nombre" ILIKE '%Cuota Social%';
