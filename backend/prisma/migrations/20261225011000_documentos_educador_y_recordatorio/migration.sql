-- CreateEnum
CREATE TYPE "TipoDocumentoEducador" AS ENUM ('ANTECEDENTES_PENALES', 'APTO_FISICO', 'RCP_PRIMEROS_AUXILIOS', 'FORMACION_SCOUT', 'CARNET_CONDUCIR', 'OTRO');

-- AlterTable
ALTER TABLE "configuracion_recordatorios"
  ADD COLUMN "docs_educadores_activo" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "docs_educadores_dias_antes" INTEGER NOT NULL DEFAULT 30;

-- CreateTable
CREATE TABLE "documentos_educador" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "tipo" "TipoDocumentoEducador" NOT NULL,
    "titulo" VARCHAR(160) NOT NULL,
    "fecha_emision" DATE,
    "fecha_vencimiento" DATE,
    "en_tramite" BOOLEAN NOT NULL DEFAULT false,
    "archivo_id" INTEGER,
    "observaciones" VARCHAR(500),
    "registrado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documentos_educador_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "documentos_educador_archivo_id_key" ON "documentos_educador"("archivo_id");

-- CreateIndex
CREATE INDEX "documentos_educador_usuario_id_tipo_idx" ON "documentos_educador"("usuario_id", "tipo");

-- CreateIndex
CREATE INDEX "documentos_educador_fecha_vencimiento_idx" ON "documentos_educador"("fecha_vencimiento");

-- AddForeignKey
ALTER TABLE "documentos_educador" ADD CONSTRAINT "documentos_educador_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos_educador" ADD CONSTRAINT "documentos_educador_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos_educador" ADD CONSTRAINT "documentos_educador_archivo_id_fkey" FOREIGN KEY ("archivo_id") REFERENCES "archivos_adjuntos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "documentos_educador" ENABLE ROW LEVEL SECURITY;
