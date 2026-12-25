-- CreateEnum
CREATE TYPE "EstadoPreinscripcion" AS ENUM ('NUEVA', 'EN_LISTA_ESPERA', 'CONTACTADA', 'CONVERTIDA', 'DESCARTADA');

-- CreateTable
CREATE TABLE "preinscripciones" (
    "id" SERIAL NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "apellido" VARCHAR(100) NOT NULL,
    "dni" VARCHAR(20),
    "fecha_nacimiento" DATE NOT NULL,
    "nombre_responsable" VARCHAR(150) NOT NULL,
    "telefono_contacto" VARCHAR(50) NOT NULL,
    "email_contacto" VARCHAR(150),
    "rama_sugerida_id" INTEGER,
    "unidad_sugerida_id" INTEGER,
    "observaciones_familia" VARCHAR(600),
    "estado" "EstadoPreinscripcion" NOT NULL DEFAULT 'NUEVA',
    "notas_internas" VARCHAR(600),
    "usuario_creado_id" INTEGER,
    "gestionado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preinscripciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "preinscripciones_usuario_creado_id_key" ON "preinscripciones"("usuario_creado_id");

-- CreateIndex
CREATE INDEX "preinscripciones_estado_created_at_idx" ON "preinscripciones"("estado", "created_at");

-- CreateIndex
CREATE INDEX "preinscripciones_unidad_sugerida_id_estado_idx" ON "preinscripciones"("unidad_sugerida_id", "estado");

-- AddForeignKey
ALTER TABLE "preinscripciones" ADD CONSTRAINT "preinscripciones_rama_sugerida_id_fkey" FOREIGN KEY ("rama_sugerida_id") REFERENCES "ramas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preinscripciones" ADD CONSTRAINT "preinscripciones_unidad_sugerida_id_fkey" FOREIGN KEY ("unidad_sugerida_id") REFERENCES "unidades_organizativas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preinscripciones" ADD CONSTRAINT "preinscripciones_usuario_creado_id_fkey" FOREIGN KEY ("usuario_creado_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "preinscripciones" ADD CONSTRAINT "preinscripciones_gestionado_por_id_fkey" FOREIGN KEY ("gestionado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "preinscripciones" ENABLE ROW LEVEL SECURITY;
