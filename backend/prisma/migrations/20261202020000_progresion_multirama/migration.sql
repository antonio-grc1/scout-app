-- Progresión Personal Multi-Rama (SAAC APJ):
-- 1. Generaliza cartas/desafíos por mazo (LOBATOS, SCOUT, CAMINANTES) preservando datos existentes de SCOUT.
-- 2. Agrega acciones propias por carta (Caminantes "Propongo estas acciones..." / Lobatos).
-- 3. Agrega Plan Personal Rover y Metas por Ruta (6 Rutas / 36 competencias terminales).
-- 4. Agrega Experiencias de Rama (Proyectos, Rallys, Raids, Descubiertas y Tutorías) para Caminantes y Rovers.
-- 5. Agrega Insignias y Reconocimientos transversales (Promesa, Etapas, Especialidades, Mundo Mejor, Máximas).

-- 1. Generalizar tablas de cartas por mazo
ALTER TABLE "cartas_exploracion_miembro"
    ADD COLUMN "mazo" VARCHAR(24) NOT NULL DEFAULT 'SCOUT';

ALTER TABLE "cartas_exploracion_miembro"
    ADD CONSTRAINT "cartas_exploracion_miembro_mazo_check"
    CHECK ("mazo" IN ('LOBATOS', 'SCOUT', 'CAMINANTES'));

DROP INDEX "cartas_exploracion_miembro_usuario_id_carta_numero_key";
DROP INDEX "cartas_exploracion_miembro_usuario_id_elegida_idx";

CREATE UNIQUE INDEX "cartas_exploracion_miembro_usuario_id_mazo_carta_numero_key"
    ON "cartas_exploracion_miembro"("usuario_id", "mazo", "carta_numero");
CREATE INDEX "cartas_exploracion_miembro_usuario_id_mazo_elegida_idx"
    ON "cartas_exploracion_miembro"("usuario_id", "mazo", "elegida");

ALTER TABLE "progreso_desafios_carta"
    ADD COLUMN "mazo" VARCHAR(24) NOT NULL DEFAULT 'SCOUT';

ALTER TABLE "progreso_desafios_carta"
    ADD CONSTRAINT "progreso_desafios_carta_mazo_check"
    CHECK ("mazo" IN ('LOBATOS', 'SCOUT', 'CAMINANTES'));

DROP INDEX "progreso_desafios_carta_usuario_id_desafio_codigo_key";
DROP INDEX "progreso_desafios_carta_usuario_id_carta_numero_idx";

CREATE UNIQUE INDEX "progreso_desafios_carta_usuario_id_mazo_desafio_codigo_key"
    ON "progreso_desafios_carta"("usuario_id", "mazo", "desafio_codigo");
CREATE INDEX "progreso_desafios_carta_usuario_id_mazo_carta_numero_idx"
    ON "progreso_desafios_carta"("usuario_id", "mazo", "carta_numero");

-- 2. Acciones propias por carta (Caminantes / Lobatos)
CREATE TABLE "acciones_propias_carta" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "mazo" VARCHAR(24) NOT NULL DEFAULT 'CAMINANTES',
    "carta_numero" INTEGER NOT NULL,
    "texto" VARCHAR(400) NOT NULL,
    "cumplido_por_miembro" BOOLEAN NOT NULL DEFAULT false,
    "fecha_cumplido" DATE,
    "validado_por_id" INTEGER,
    "fecha_validacion" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acciones_propias_carta_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "acciones_propias_carta_mazo_check" CHECK ("mazo" IN ('LOBATOS', 'SCOUT', 'CAMINANTES')),
    CONSTRAINT "acciones_propias_carta_carta_numero_check" CHECK ("carta_numero" >= 1 AND "carta_numero" <= 53)
);

CREATE INDEX "acciones_propias_carta_usuario_id_mazo_carta_numero_idx"
    ON "acciones_propias_carta"("usuario_id", "mazo", "carta_numero");

ALTER TABLE "acciones_propias_carta"
    ADD CONSTRAINT "acciones_propias_carta_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acciones_propias_carta"
    ADD CONSTRAINT "acciones_propias_carta_validado_por_id_fkey"
    FOREIGN KEY ("validado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 3. Plan Personal Rover y Metas por Ruta
CREATE TYPE "EstadoMetaRover" AS ENUM ('EN_CURSO', 'LOGRADA', 'PAUSADA');

CREATE TABLE "planes_personales_rover" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "vision_futuro" TEXT,
    "etapa_actual" VARCHAR(40) NOT NULL DEFAULT 'AMBIENTACION',
    "fecha_compromiso_rover" DATE,
    "fecha_reflexion_ruta" DATE,
    "fecha_partida" DATE,
    "notas_reflexion" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "planes_personales_rover_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "planes_personales_rover_usuario_id_key"
    ON "planes_personales_rover"("usuario_id");

ALTER TABLE "planes_personales_rover"
    ADD CONSTRAINT "planes_personales_rover_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "metas_plan_personal" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "ruta" VARCHAR(40) NOT NULL,
    "competencia_codigo" VARCHAR(32),
    "titulo" VARCHAR(400) NOT NULL,
    "acciones" TEXT,
    "plazo" VARCHAR(120),
    "recursos" VARCHAR(300),
    "estado" "EstadoMetaRover" NOT NULL DEFAULT 'EN_CURSO',
    "autoevaluacion" TEXT,
    "devolucion_educador" TEXT,
    "fecha_logro" DATE,
    "validado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "metas_plan_personal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "metas_plan_personal_usuario_id_ruta_idx"
    ON "metas_plan_personal"("usuario_id", "ruta");

ALTER TABLE "metas_plan_personal"
    ADD CONSTRAINT "metas_plan_personal_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "metas_plan_personal"
    ADD CONSTRAINT "metas_plan_personal_validado_por_id_fkey"
    FOREIGN KEY ("validado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Experiencias de Rama (Proyectos, Rallys, Raids, Descubiertas y Tutorías)
CREATE TABLE "experiencias_rama_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "rama_codigo" VARCHAR(24) NOT NULL,
    "tipo" VARCHAR(32) NOT NULL,
    "campo_accion" VARCHAR(32),
    "titulo" VARCHAR(200) NOT NULL,
    "rol" VARCHAR(24) NOT NULL DEFAULT 'PARTICIPANTE',
    "etapa_proyecto" VARCHAR(24),
    "fecha_inicio" DATE,
    "fecha_fin" DATE,
    "notas" TEXT,
    "validado_por_id" INTEGER,
    "fecha_validacion" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "experiencias_rama_miembro_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "experiencias_rama_miembro_rama_codigo_check" CHECK ("rama_codigo" IN ('CAMINANTES', 'ROVERS'))
);

CREATE INDEX "experiencias_rama_miembro_usuario_id_rama_codigo_idx"
    ON "experiencias_rama_miembro"("usuario_id", "rama_codigo");

ALTER TABLE "experiencias_rama_miembro"
    ADD CONSTRAINT "experiencias_rama_miembro_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "experiencias_rama_miembro"
    ADD CONSTRAINT "experiencias_rama_miembro_validado_por_id_fkey"
    FOREIGN KEY ("validado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5. Insignias, Promesa, Especialidades y Reconocimientos
CREATE TABLE "insignias_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "rama_id" INTEGER,
    "tipo" VARCHAR(32) NOT NULL,
    "nombre" VARCHAR(160) NOT NULL,
    "area" VARCHAR(80),
    "fase" VARCHAR(24),
    "persona_experta" VARCHAR(120),
    "fecha_entrega" DATE,
    "observaciones" VARCHAR(500),
    "registrado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "insignias_miembro_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "insignias_miembro_usuario_id_tipo_idx"
    ON "insignias_miembro"("usuario_id", "tipo");
CREATE INDEX "insignias_miembro_usuario_id_rama_id_idx"
    ON "insignias_miembro"("usuario_id", "rama_id");

ALTER TABLE "insignias_miembro"
    ADD CONSTRAINT "insignias_miembro_usuario_id_fkey"
    FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "insignias_miembro"
    ADD CONSTRAINT "insignias_miembro_rama_id_fkey"
    FOREIGN KEY ("rama_id") REFERENCES "ramas"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "insignias_miembro"
    ADD CONSTRAINT "insignias_miembro_registrado_por_id_fkey"
    FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security (consistente con el resto del esquema)
ALTER TABLE "acciones_propias_carta" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "planes_personales_rover" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "metas_plan_personal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "experiencias_rama_miembro" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "insignias_miembro" ENABLE ROW LEVEL SECURITY;
