-- Asistencia a las reuniones semanales: una reunión por unidad y fecha, Presente/Ausente por protagonista.
CREATE TABLE "reuniones_asistencia" (
    "id" SERIAL NOT NULL,
    "unidad_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "creado_por_usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reuniones_asistencia_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "asistencia_registros" (
    "id" SERIAL NOT NULL,
    "reunion_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "presente" BOOLEAN NOT NULL,

    CONSTRAINT "asistencia_registros_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reuniones_asistencia_unidad_id_fecha_key" ON "reuniones_asistencia"("unidad_id", "fecha");
CREATE UNIQUE INDEX "asistencia_registros_reunion_id_usuario_id_key" ON "asistencia_registros"("reunion_id", "usuario_id");
CREATE INDEX "asistencia_registros_usuario_id_idx" ON "asistencia_registros"("usuario_id");

ALTER TABLE "reuniones_asistencia" ADD CONSTRAINT "reuniones_asistencia_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reuniones_asistencia" ADD CONSTRAINT "reuniones_asistencia_creado_por_usuario_id_fkey" FOREIGN KEY ("creado_por_usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "asistencia_registros" ADD CONSTRAINT "asistencia_registros_reunion_id_fkey" FOREIGN KEY ("reunion_id") REFERENCES "reuniones_asistencia"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "asistencia_registros" ADD CONSTRAINT "asistencia_registros_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "reuniones_asistencia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "asistencia_registros" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de asistencia
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('asistencia.ver', 'Asistencia: Ver la asistencia propia y el resumen de las unidades de su alcance'),
  ('asistencia.editar', 'Asistencia: Tomar lista en las reuniones de su unidad y corregirla')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles reciben asistencia.ver con su alcance por defecto (cada familia ve lo suyo)
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'asistencia.ver'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Backfill: roles de educadores (no PROPIO) con algún permiso de gestión pueden tomar lista
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p_asis."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p_asis ON p_asis."clave" = 'asistencia.editar'
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p ON p."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p."clave" IN (
        'padron.editar',
        'legajos.editar',
        'pases.editar',
        'campamentos.editar',
        'organizacion.editar',
        'roles.editar'
      )
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
