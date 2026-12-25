-- CreateEnum
CREATE TYPE "EstadoSeguimientoMorosidad" AS ENUM ('SIN_GESTION', 'CONTACTADO', 'ACUERDO_PAGO', 'EN_BECA', 'RESUELTO');

-- CreateTable
CREATE TABLE "becas_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "ciclo_anio" INTEGER NOT NULL,
    "porcentaje" DECIMAL(5,2) NOT NULL,
    "aplica_a_cuotas" BOOLEAN NOT NULL DEFAULT true,
    "aplica_a_campamentos" BOOLEAN NOT NULL DEFAULT false,
    "motivo" VARCHAR(500),
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "otorgada_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "becas_miembro_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seguimientos_morosidad" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "ciclo_anio" INTEGER NOT NULL,
    "estado" "EstadoSeguimientoMorosidad" NOT NULL DEFAULT 'SIN_GESTION',
    "nota" VARCHAR(600),
    "fecha_compromiso" DATE,
    "responsable_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seguimientos_morosidad_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "becas_miembro_ciclo_anio_activa_idx" ON "becas_miembro"("ciclo_anio", "activa");

-- CreateIndex
CREATE UNIQUE INDEX "becas_miembro_usuario_id_ciclo_anio_key" ON "becas_miembro"("usuario_id", "ciclo_anio");

-- CreateIndex
CREATE INDEX "seguimientos_morosidad_ciclo_anio_estado_idx" ON "seguimientos_morosidad"("ciclo_anio", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "seguimientos_morosidad_usuario_id_ciclo_anio_key" ON "seguimientos_morosidad"("usuario_id", "ciclo_anio");

-- AddForeignKey
ALTER TABLE "becas_miembro" ADD CONSTRAINT "becas_miembro_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "becas_miembro" ADD CONSTRAINT "becas_miembro_otorgada_por_id_fkey" FOREIGN KEY ("otorgada_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seguimientos_morosidad" ADD CONSTRAINT "seguimientos_morosidad_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seguimientos_morosidad" ADD CONSTRAINT "seguimientos_morosidad_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "becas_miembro" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "seguimientos_morosidad" ENABLE ROW LEVEL SECURITY;
