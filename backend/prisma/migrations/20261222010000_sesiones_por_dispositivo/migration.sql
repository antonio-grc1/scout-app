-- Sesiones individuales por dispositivo/navegador para permitir cerrar sesión
-- en un equipo sin desconectar los demás, manteniendo revocación real en servidor.
CREATE TABLE "sesiones_usuario" (
    "id" VARCHAR(64) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "creada_en" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expira_en" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sesiones_usuario_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "sesiones_usuario_usuario_id_idx" ON "sesiones_usuario"("usuario_id");
CREATE INDEX "sesiones_usuario_expira_en_idx" ON "sesiones_usuario"("expira_en");

ALTER TABLE "sesiones_usuario" ADD CONSTRAINT "sesiones_usuario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "sesiones_usuario" ENABLE ROW LEVEL SECURITY;
