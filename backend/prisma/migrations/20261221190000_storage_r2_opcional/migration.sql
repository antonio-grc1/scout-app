-- Almacenamiento híbrido opcional en Cloudflare R2 / S3 (fallback a PostgreSQL cuando no está configurado)
ALTER TABLE "archivos_adjuntos" ALTER COLUMN "contenido" DROP NOT NULL;
ALTER TABLE "archivos_adjuntos" ADD COLUMN "storage_key" VARCHAR(255);
