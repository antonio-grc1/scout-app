-- Preferencia personal de visibilidad de cumpleaños en el calendario (por usuario).
CREATE TYPE "ModoCumpleanosUsuario" AS ENUM (
  'NADIE',
  'PROPIO',
  'UNIDAD',
  'SECCIONES',
  'GLOBAL'
);

ALTER TABLE "usuarios"
  ADD COLUMN "calendario_cumpleanos_modo" "ModoCumpleanosUsuario",
  ADD COLUMN "calendario_cumpleanos_unidad_ids" JSONB;
