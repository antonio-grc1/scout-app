-- Configuración global de alcance de cumpleaños y selección de categorías por usuario en el feed iCal.
CREATE TYPE "AlcanceCumpleanosCalendario" AS ENUM (
  'NADIE',
  'PROPIO',
  'UNIDAD',
  'GLOBAL'
);

CREATE TABLE "configuracion_calendario" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "alcance_cumpleanos_protagonistas" "AlcanceCumpleanosCalendario" NOT NULL DEFAULT 'UNIDAD',
    "alcance_cumpleanos_educadores" "AlcanceCumpleanosCalendario" NOT NULL DEFAULT 'UNIDAD',
    "alcance_cumpleanos_globales" "AlcanceCumpleanosCalendario" NOT NULL DEFAULT 'GLOBAL',
    "mostrar_edad_a_protagonistas" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "configuracion_calendario_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "configuracion_calendario" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "usuarios"
  ADD COLUMN "calendario_feed_origenes" JSONB;
