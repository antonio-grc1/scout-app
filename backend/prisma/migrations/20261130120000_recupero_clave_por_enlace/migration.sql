-- Recuperación de contraseña por enlace de un solo uso: se guarda solo el hash SHA-256 del token
-- y su vencimiento; la contraseña no cambia hasta que la persona usa el enlace.
ALTER TABLE "usuarios" ADD COLUMN "recupero_token_hash" VARCHAR(64);
ALTER TABLE "usuarios" ADD COLUMN "recupero_expira_en" TIMESTAMP(3);

CREATE UNIQUE INDEX "usuarios_recupero_token_hash_key" ON "usuarios"("recupero_token_hash");
