-- Notas internas en el perfil de cada miembro (visibles solo con permiso de padrón UNIDAD/GLOBAL).
CREATE TABLE "notas_miembro" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "autor_id" INTEGER,
    "contenido" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notas_miembro_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notas_miembro_usuario_id_created_at_idx" ON "notas_miembro"("usuario_id", "created_at" DESC);

ALTER TABLE "notas_miembro" ADD CONSTRAINT "notas_miembro_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notas_miembro" ADD CONSTRAINT "notas_miembro_autor_id_fkey" FOREIGN KEY ("autor_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "notas_miembro" ENABLE ROW LEVEL SECURITY;
