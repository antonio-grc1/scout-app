-- Operaciones ya recibidas por clave: si el navegador reintenta porque no le llegó la respuesta,
-- el servidor devuelve el resultado guardado en vez de registrar el movimiento dos veces.
CREATE TABLE "operaciones_idempotentes" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "clave" VARCHAR(64) NOT NULL,
    "ruta" VARCHAR(200) NOT NULL,
    "completada" BOOLEAN NOT NULL DEFAULT false,
    "respuesta_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operaciones_idempotentes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "operaciones_idempotentes_usuario_id_clave_key" ON "operaciones_idempotentes"("usuario_id", "clave");
CREATE INDEX "operaciones_idempotentes_created_at_idx" ON "operaciones_idempotentes"("created_at");

ALTER TABLE "operaciones_idempotentes" ADD CONSTRAINT "operaciones_idempotentes_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "operaciones_idempotentes" ENABLE ROW LEVEL SECURITY;
