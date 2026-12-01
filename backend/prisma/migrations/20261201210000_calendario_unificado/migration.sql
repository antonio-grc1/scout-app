-- Calendario unificado de actividades del grupo y de cada rama.
CREATE TYPE "TipoActividadCalendario" AS ENUM (
  'REUNION_ESPECIAL',
  'SALIDA',
  'CEREMONIA',
  'REUNION_FAMILIAS',
  'OTRO'
);

CREATE TABLE "actividades_calendario" (
    "id" SERIAL NOT NULL,
    "titulo" VARCHAR(150) NOT NULL,
    "descripcion" TEXT,
    "tipo" "TipoActividadCalendario" NOT NULL DEFAULT 'REUNION_ESPECIAL',
    "fecha_inicio" TIMESTAMP(3) NOT NULL,
    "fecha_fin" TIMESTAMP(3),
    "todo_el_dia" BOOLEAN NOT NULL DEFAULT false,
    "lugar" VARCHAR(200),
    "unidad_id" INTEGER,
    "destinatario_tipo" "DestinatarioAvisoTipo" NOT NULL DEFAULT 'TODOS',
    "creado_por_usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "actividades_calendario_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "actividades_calendario_fecha_inicio_fecha_fin_idx" ON "actividades_calendario"("fecha_inicio", "fecha_fin");
CREATE INDEX "actividades_calendario_unidad_id_fecha_inicio_idx" ON "actividades_calendario"("unidad_id", "fecha_inicio");

ALTER TABLE "actividades_calendario" ADD CONSTRAINT "actividades_calendario_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "actividades_calendario" ADD CONSTRAINT "actividades_calendario_creado_por_usuario_id_fkey" FOREIGN KEY ("creado_por_usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "actividades_calendario" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de calendario
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('calendario.ver', 'Calendario: Consultar actividades, campamentos, eventos y vencimientos de su alcance'),
  ('calendario.editar', 'Calendario: Crear, editar y eliminar actividades para su sección o todo el grupo')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles reciben calendario.ver con su alcance por defecto
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'calendario.ver'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Backfill: roles de gestión/educadores (no PROPIO) reciben calendario.editar
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p_cal."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p_cal ON p_cal."clave" = 'calendario.editar'
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p ON p."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p."clave" IN (
        'campamentos.editar',
        'avisos.editar',
        'organizacion.editar',
        'roles.editar'
      )
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
