-- Foto de perfil del miembro, guardada en archivos_adjuntos.
ALTER TABLE "usuarios" ADD COLUMN "foto_archivo_id" INTEGER;

CREATE UNIQUE INDEX "usuarios_foto_archivo_id_key" ON "usuarios"("foto_archivo_id");

ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_foto_archivo_id_fkey" FOREIGN KEY ("foto_archivo_id") REFERENCES "archivos_adjuntos"("id") ON DELETE SET NULL ON UPDATE CASCADE;
