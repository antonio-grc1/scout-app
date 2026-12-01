-- Biblioteca de documentos y enlaces por rama o grupo.
CREATE TYPE "CategoriaRecursoBiblioteca" AS ENUM (
  'EQUIPO_CAMPAMENTO',
  'REGLAMENTO',
  'PEDAGOGICO',
  'CANCIONERO',
  'AUTORIZACIONES',
  'OTRO'
);

CREATE TYPE "TipoRecursoBiblioteca" AS ENUM (
  'ARCHIVO',
  'ENLACE'
);

CREATE TABLE "recursos_biblioteca" (
    "id" SERIAL NOT NULL,
    "titulo" VARCHAR(150) NOT NULL,
    "descripcion" TEXT,
    "categoria" "CategoriaRecursoBiblioteca" NOT NULL DEFAULT 'OTRO',
    "tipo" "TipoRecursoBiblioteca" NOT NULL,
    "archivo_id" INTEGER,
    "url_externa" VARCHAR(1000),
    "unidad_id" INTEGER,
    "destinatario_tipo" "DestinatarioAvisoTipo" NOT NULL DEFAULT 'TODOS',
    "destacado_offline" BOOLEAN NOT NULL DEFAULT false,
    "creado_por_id" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recursos_biblioteca_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "recursos_biblioteca_activo_unidad_id_idx" ON "recursos_biblioteca"("activo", "unidad_id");
CREATE INDEX "recursos_biblioteca_categoria_activo_idx" ON "recursos_biblioteca"("categoria", "activo");

ALTER TABLE "recursos_biblioteca" ADD CONSTRAINT "recursos_biblioteca_archivo_id_fkey" FOREIGN KEY ("archivo_id") REFERENCES "archivos_adjuntos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "recursos_biblioteca" ADD CONSTRAINT "recursos_biblioteca_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "recursos_biblioteca" ADD CONSTRAINT "recursos_biblioteca_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "recursos_biblioteca" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de biblioteca
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('biblioteca.ver', 'Biblioteca: Consultar y descargar documentos y recursos del grupo y de su rama'),
  ('biblioteca.editar', 'Biblioteca: Subir, editar y eliminar documentos y enlaces para su sección o todo el grupo')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles reciben biblioteca.ver con su alcance por defecto
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'biblioteca.ver'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Backfill: roles de gestión/educadores (no PROPIO) reciben biblioteca.editar
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p_bib."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p_bib ON p_bib."clave" = 'biblioteca.editar'
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p ON p."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p."clave" IN (
        'campamentos.editar',
        'avisos.editar',
        'legajos.editar',
        'organizacion.editar',
        'roles.editar'
      )
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
