-- Cartas de Exploración interactivas (Rama Scout): selección de cartas, notas de bitácora y progreso por desafío.
CREATE TABLE "cartas_exploracion_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "carta_numero" INTEGER NOT NULL,
    "elegida" BOOLEAN NOT NULL DEFAULT false,
    "notas" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cartas_exploracion_miembro_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cartas_exploracion_miembro_carta_numero_check" CHECK ("carta_numero" >= 1 AND "carta_numero" <= 53)
);

CREATE TABLE "progreso_desafios_carta" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "carta_numero" INTEGER NOT NULL,
    "desafio_codigo" VARCHAR(24) NOT NULL,
    "cumplido_por_miembro" BOOLEAN NOT NULL DEFAULT false,
    "fecha_cumplido" DATE,
    "validado_por_id" INTEGER,
    "fecha_validacion" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "progreso_desafios_carta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "progreso_desafios_carta_carta_numero_check" CHECK ("carta_numero" >= 1 AND "carta_numero" <= 53)
);

CREATE UNIQUE INDEX "cartas_exploracion_miembro_usuario_id_carta_numero_key" ON "cartas_exploracion_miembro"("usuario_id", "carta_numero");
CREATE INDEX "cartas_exploracion_miembro_usuario_id_elegida_idx" ON "cartas_exploracion_miembro"("usuario_id", "elegida");

CREATE UNIQUE INDEX "progreso_desafios_carta_usuario_id_desafio_codigo_key" ON "progreso_desafios_carta"("usuario_id", "desafio_codigo");
CREATE INDEX "progreso_desafios_carta_usuario_id_carta_numero_idx" ON "progreso_desafios_carta"("usuario_id", "carta_numero");

ALTER TABLE "cartas_exploracion_miembro" ADD CONSTRAINT "cartas_exploracion_miembro_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "progreso_desafios_carta" ADD CONSTRAINT "progreso_desafios_carta_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "progreso_desafios_carta" ADD CONSTRAINT "progreso_desafios_carta_validado_por_id_fkey" FOREIGN KEY ("validado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security (consistente con el resto del esquema)
ALTER TABLE "cartas_exploracion_miembro" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "progreso_desafios_carta" ENABLE ROW LEVEL SECURITY;
