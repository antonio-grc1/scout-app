-- CreateEnum
CREATE TYPE "EstadoElementoInventario" AS ENUM ('DISPONIBLE', 'PRESTADO', 'EN_REPARACION', 'BAJA');

-- CreateEnum
CREATE TYPE "TipoNecesidadInventario" AS ENUM ('COMPRAR', 'REPONER', 'ARREGLAR');

-- CreateEnum
CREATE TYPE "PrioridadNecesidadInventario" AS ENUM ('BAJA', 'MEDIA', 'ALTA');

-- CreateEnum
CREATE TYPE "EstadoNecesidadInventario" AS ENUM ('PENDIENTE', 'EN_PROGRESO', 'RESUELTO');

-- CreateTable
CREATE TABLE "elementos_inventario" (
    "id" SERIAL NOT NULL,
    "unidad_id" INTEGER,
    "nombre" VARCHAR(160) NOT NULL,
    "categoria" VARCHAR(80) NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "estado" "EstadoElementoInventario" NOT NULL DEFAULT 'DISPONIBLE',
    "ubicacion" VARCHAR(160),
    "responsable_id" INTEGER,
    "responsable_externo" VARCHAR(120),
    "fecha_devolucion_estimada" DATE,
    "observaciones" VARCHAR(600),
    "creado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "elementos_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "necesidades_inventario" (
    "id" SERIAL NOT NULL,
    "unidad_id" INTEGER,
    "elemento_id" INTEGER,
    "tipo" "TipoNecesidadInventario" NOT NULL,
    "titulo" VARCHAR(180) NOT NULL,
    "cantidad" INTEGER NOT NULL DEFAULT 1,
    "prioridad" "PrioridadNecesidadInventario" NOT NULL DEFAULT 'MEDIA',
    "estado" "EstadoNecesidadInventario" NOT NULL DEFAULT 'PENDIENTE',
    "costo_estimado" DECIMAL(12,2),
    "notas" VARCHAR(600),
    "creado_por_id" INTEGER,
    "resuelto_por_id" INTEGER,
    "resuelto_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "necesidades_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "elementos_inventario_unidad_id_estado_idx" ON "elementos_inventario"("unidad_id", "estado");

-- CreateIndex
CREATE INDEX "elementos_inventario_categoria_idx" ON "elementos_inventario"("categoria");

-- CreateIndex
CREATE INDEX "necesidades_inventario_unidad_id_estado_idx" ON "necesidades_inventario"("unidad_id", "estado");

-- CreateIndex
CREATE INDEX "necesidades_inventario_tipo_estado_idx" ON "necesidades_inventario"("tipo", "estado");

-- AddForeignKey
ALTER TABLE "elementos_inventario" ADD CONSTRAINT "elementos_inventario_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elementos_inventario" ADD CONSTRAINT "elementos_inventario_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "elementos_inventario" ADD CONSTRAINT "elementos_inventario_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "necesidades_inventario" ADD CONSTRAINT "necesidades_inventario_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "necesidades_inventario" ADD CONSTRAINT "necesidades_inventario_elemento_id_fkey" FOREIGN KEY ("elemento_id") REFERENCES "elementos_inventario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "necesidades_inventario" ADD CONSTRAINT "necesidades_inventario_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "necesidades_inventario" ADD CONSTRAINT "necesidades_inventario_resuelto_por_id_fkey" FOREIGN KEY ("resuelto_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "elementos_inventario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "necesidades_inventario" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de inventario e intendencia
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('inventario.ver', 'Inventario e Intendencia: Consultar materiales y necesidades del grupo y de su sección'),
  ('inventario.editar', 'Inventario e Intendencia: Gestionar materiales y lista de compras/reposiciones/arreglos del grupo y de su sección')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles de educadores/gestión (alcance <> PROPIO) reciben inventario.ver e inventario.editar
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" IN ('inventario.ver', 'inventario.editar')
WHERE r."alcance_por_defecto" <> 'PROPIO'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
