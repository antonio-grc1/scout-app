-- CreateEnum
CREATE TYPE "EstadoCicloPrograma" AS ENUM ('BORRADOR', 'ACTIVO', 'FINALIZADO');

-- CreateEnum
CREATE TYPE "TipoBloquePrograma" AS ENUM ('APERTURA', 'JUEGO', 'TECNICA', 'REFLEXION', 'SERVICIO', 'TALLER', 'CIERRE', 'OTRO');

-- CreateTable
CREATE TABLE "ciclos_programa" (
    "id" SERIAL NOT NULL,
    "unidad_id" INTEGER NOT NULL,
    "ciclo_anio" INTEGER NOT NULL,
    "titulo" VARCHAR(160) NOT NULL,
    "objetivo" TEXT NOT NULL,
    "marco_simbolico" VARCHAR(200),
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE NOT NULL,
    "estado" "EstadoCicloPrograma" NOT NULL DEFAULT 'BORRADOR',
    "creado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ciclos_programa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "planes_reunion" (
    "id" SERIAL NOT NULL,
    "ciclo_programa_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "hora_inicio" VARCHAR(5) NOT NULL DEFAULT '14:30',
    "hora_fin" VARCHAR(5) NOT NULL DEFAULT '18:00',
    "titulo" VARCHAR(160) NOT NULL,
    "objetivo_reunion" VARCHAR(500),
    "lugar" VARCHAR(160),
    "materiales_traer_familias" VARCHAR(500),
    "evaluacion" TEXT,
    "actividad_calendario_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "planes_reunion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "actividades_plan_reunion" (
    "id" SERIAL NOT NULL,
    "plan_reunion_id" INTEGER NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "tipo" "TipoBloquePrograma" NOT NULL DEFAULT 'JUEGO',
    "titulo" VARCHAR(160) NOT NULL,
    "descripcion" TEXT,
    "duracion_minutos" INTEGER NOT NULL DEFAULT 30,
    "responsable_id" INTEGER,
    "encargados_texto" VARCHAR(160),
    "materiales_texto" VARCHAR(400),
    "elemento_inventario_id" INTEGER,
    "recurso_biblioteca_id" INTEGER,
    "hito_progresion_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "actividades_plan_reunion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ciclos_programa_unidad_id_ciclo_anio_idx" ON "ciclos_programa"("unidad_id", "ciclo_anio");

-- CreateIndex
CREATE INDEX "ciclos_programa_unidad_id_estado_idx" ON "ciclos_programa"("unidad_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "planes_reunion_actividad_calendario_id_key" ON "planes_reunion"("actividad_calendario_id");

-- CreateIndex
CREATE INDEX "planes_reunion_fecha_idx" ON "planes_reunion"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "planes_reunion_ciclo_programa_id_fecha_key" ON "planes_reunion"("ciclo_programa_id", "fecha");

-- CreateIndex
CREATE INDEX "actividades_plan_reunion_plan_reunion_id_orden_idx" ON "actividades_plan_reunion"("plan_reunion_id", "orden");

-- AddForeignKey
ALTER TABLE "ciclos_programa" ADD CONSTRAINT "ciclos_programa_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ciclos_programa" ADD CONSTRAINT "ciclos_programa_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planes_reunion" ADD CONSTRAINT "planes_reunion_ciclo_programa_id_fkey" FOREIGN KEY ("ciclo_programa_id") REFERENCES "ciclos_programa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "planes_reunion" ADD CONSTRAINT "planes_reunion_actividad_calendario_id_fkey" FOREIGN KEY ("actividad_calendario_id") REFERENCES "actividades_calendario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_plan_reunion_id_fkey" FOREIGN KEY ("plan_reunion_id") REFERENCES "planes_reunion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_elemento_inventario_id_fkey" FOREIGN KEY ("elemento_inventario_id") REFERENCES "elementos_inventario"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_recurso_biblioteca_id_fkey" FOREIGN KEY ("recurso_biblioteca_id") REFERENCES "recursos_biblioteca"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "actividades_plan_reunion" ADD CONSTRAINT "actividades_plan_reunion_hito_progresion_id_fkey" FOREIGN KEY ("hito_progresion_id") REFERENCES "hitos_progresion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "ciclos_programa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planes_reunion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "actividades_plan_reunion" ENABLE ROW LEVEL SECURITY;

-- Catálogo de permisos de Ciclos de Programa
INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('programa.ver', 'Programa de Rama: Solo lectura de ciclos y reuniones (Jefatura ve todas en solo lectura)'),
  ('programa.editar', 'Programa de Rama: Planificar ciclos y reuniones (solo educadores asignados a la sección)')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Backfill: todos los roles no-PROPIO pueden visualizar programa
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'programa.ver'
WHERE r."alcance_por_defecto" <> 'PROPIO'
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Backfill: educadores de rama y Jefe de Grupo reciben programa.editar (el servicio exige asignación activa en la unidad)
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT r."id", p."id", r."alcance_por_defecto"
FROM "roles" r
JOIN "permisos" p ON p."clave" = 'programa.editar'
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND (r."tipo_unidad" = 'SECCION_RAMA' OR r."nombre" IN ('Educador de Rama', 'Jefe de Grupo'))
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
