-- Historial de cambios sensibles (cobros, cargos, caja, roles, asignaciones, reseteos de clave).
CREATE TABLE "registros_auditoria" (
    "id" SERIAL NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usuario_id" INTEGER,
    "accion" VARCHAR(30) NOT NULL,
    "entidad" VARCHAR(40) NOT NULL,
    "entidad_id" INTEGER,
    "ruta" VARCHAR(200) NOT NULL,
    "detalle_json" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "registros_auditoria_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "registros_auditoria_fecha_idx" ON "registros_auditoria"("fecha");
CREATE INDEX "registros_auditoria_entidad_entidad_id_idx" ON "registros_auditoria"("entidad", "entidad_id");
CREATE INDEX "registros_auditoria_usuario_id_fecha_idx" ON "registros_auditoria"("usuario_id", "fecha");

ALTER TABLE "registros_auditoria" ADD CONSTRAINT "registros_auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security (igual que el resto de las tablas de public)
ALTER TABLE "registros_auditoria" ENABLE ROW LEVEL SECURITY;

-- Permiso para consultar el historial (solo alcance global)
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('auditoria.ver', 'Historial de cambios: Consultar quién creó, editó o eliminó cobros, cargos, movimientos de caja y roles')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: roles globales que administran roles u organización (Jefatura) reciben auditoria.ver
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p_aud."id", 'GLOBAL'::"AlcanceRol"
FROM "roles" r
JOIN "permisos" p_aud ON p_aud."clave" = 'auditoria.ver'
WHERE r."alcance_por_defecto" = 'GLOBAL'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p ON p."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p."clave" IN ('roles.editar', 'organizacion.editar')
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
