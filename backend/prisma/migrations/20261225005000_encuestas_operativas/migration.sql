-- CreateEnum
CREATE TYPE "EstadoEncuesta" AS ENUM ('ABIERTA', 'CERRADA');

-- CreateTable
CREATE TABLE "encuestas" (
    "id" SERIAL NOT NULL,
    "titulo" VARCHAR(180) NOT NULL,
    "descripcion" VARCHAR(800),
    "unidad_id" INTEGER,
    "destinatario_tipo" "DestinatarioAvisoTipo" NOT NULL DEFAULT 'TODOS',
    "permite_multiples" BOOLEAN NOT NULL DEFAULT false,
    "anonima" BOOLEAN NOT NULL DEFAULT false,
    "estado" "EstadoEncuesta" NOT NULL DEFAULT 'ABIERTA',
    "fecha_cierre" TIMESTAMP(3),
    "creado_por_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "encuestas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encuesta_opciones" (
    "id" SERIAL NOT NULL,
    "encuesta_id" INTEGER NOT NULL,
    "texto" VARCHAR(160) NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "encuesta_opciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encuesta_votos" (
    "id" SERIAL NOT NULL,
    "encuesta_id" INTEGER NOT NULL,
    "opcion_id" INTEGER NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "encuesta_votos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "encuestas_unidad_id_estado_idx" ON "encuestas"("unidad_id", "estado");

-- CreateIndex
CREATE INDEX "encuestas_estado_created_at_idx" ON "encuestas"("estado", "created_at");

-- CreateIndex
CREATE INDEX "encuesta_opciones_encuesta_id_orden_idx" ON "encuesta_opciones"("encuesta_id", "orden");

-- CreateIndex
CREATE INDEX "encuesta_votos_encuesta_id_usuario_id_idx" ON "encuesta_votos"("encuesta_id", "usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "encuesta_votos_encuesta_id_opcion_id_usuario_id_key" ON "encuesta_votos"("encuesta_id", "opcion_id", "usuario_id");

-- AddForeignKey
ALTER TABLE "encuestas" ADD CONSTRAINT "encuestas_unidad_id_fkey" FOREIGN KEY ("unidad_id") REFERENCES "unidades_organizativas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuestas" ADD CONSTRAINT "encuestas_creado_por_id_fkey" FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuesta_opciones" ADD CONSTRAINT "encuesta_opciones_encuesta_id_fkey" FOREIGN KEY ("encuesta_id") REFERENCES "encuestas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuesta_votos" ADD CONSTRAINT "encuesta_votos_encuesta_id_fkey" FOREIGN KEY ("encuesta_id") REFERENCES "encuestas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuesta_votos" ADD CONSTRAINT "encuesta_votos_opcion_id_fkey" FOREIGN KEY ("opcion_id") REFERENCES "encuesta_opciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encuesta_votos" ADD CONSTRAINT "encuesta_votos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "encuestas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encuesta_opciones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "encuesta_votos" ENABLE ROW LEVEL SECURITY;
