-- Progresión personal liviana: catálogo de etapas/hitos por rama y avances por protagonista.
CREATE TYPE "EstadoProgresoMiembro" AS ENUM (
  'EN_PROGRESO',
  'LOGRADO'
);

CREATE TABLE "etapas_progresion" (
    "id" SERIAL NOT NULL,
    "rama_id" INTEGER NOT NULL,
    "nombre" VARCHAR(120) NOT NULL,
    "descripcion" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 1,
    "color" VARCHAR(30),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "etapas_progresion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "hitos_progresion" (
    "id" SERIAL NOT NULL,
    "etapa_id" INTEGER NOT NULL,
    "titulo" VARCHAR(160) NOT NULL,
    "area_crecimiento" VARCHAR(80),
    "descripcion" TEXT,
    "orden" INTEGER NOT NULL DEFAULT 1,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "hitos_progresion_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "progreso_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "hito_id" INTEGER NOT NULL,
    "estado" "EstadoProgresoMiembro" NOT NULL DEFAULT 'EN_PROGRESO',
    "fecha_logro" DATE,
    "validado_por_id" INTEGER,
    "observaciones" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "progreso_miembro_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "etapas_progresion_rama_id_orden_idx" ON "etapas_progresion"("rama_id", "orden");
CREATE INDEX "hitos_progresion_etapa_id_orden_idx" ON "hitos_progresion"("etapa_id", "orden");
CREATE UNIQUE INDEX "progreso_miembro_usuario_id_hito_id_key" ON "progreso_miembro"("usuario_id", "hito_id");
CREATE INDEX "progreso_miembro_usuario_id_estado_idx" ON "progreso_miembro"("usuario_id", "estado");
CREATE INDEX "progreso_miembro_hito_id_idx" ON "progreso_miembro"("hito_id");

ALTER TABLE "etapas_progresion" ADD CONSTRAINT "etapas_progresion_rama_id_fkey" FOREIGN KEY ("rama_id") REFERENCES "ramas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "hitos_progresion" ADD CONSTRAINT "hitos_progresion_etapa_id_fkey" FOREIGN KEY ("etapa_id") REFERENCES "etapas_progresion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "progreso_miembro" ADD CONSTRAINT "progreso_miembro_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "progreso_miembro" ADD CONSTRAINT "progreso_miembro_hito_id_fkey" FOREIGN KEY ("hito_id") REFERENCES "hitos_progresion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "progreso_miembro" ADD CONSTRAINT "progreso_miembro_validado_por_id_fkey" FOREIGN KEY ("validado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "etapas_progresion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "hitos_progresion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "progreso_miembro" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de progresión
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('progresion.ver', 'Progresión: Consultar avance personal, etapas e insignias por rama'),
  ('progresion.editar', 'Progresión: Registrar logros de protagonistas y configurar etapas/hitos de su alcance')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles reciben progresion.ver con su alcance por defecto
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'progresion.ver'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Backfill: roles pedagógicos / de gestión (no PROPIO) reciben progresion.editar
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p_prog."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p_prog ON p_prog."clave" = 'progresion.editar'
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p ON p."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p."clave" IN (
        'asistencia.editar',
        'campamentos.editar',
        'pases.editar',
        'organizacion.editar',
        'roles.editar'
      )
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
