-- Acceso biométrico en la PWA mediante Passkeys / WebAuthn.
CREATE TYPE "TipoWebAuthnChallenge" AS ENUM (
  'REGISTRO',
  'LOGIN'
);

CREATE TABLE "credenciales_webauthn" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "credential_id" VARCHAR(512) NOT NULL,
    "public_key" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports_json" JSONB NOT NULL DEFAULT '[]',
    "nombre_dispositivo" VARCHAR(120) NOT NULL DEFAULT 'Dispositivo',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ultimo_uso_at" TIMESTAMP(3),

    CONSTRAINT "credenciales_webauthn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "webauthn_challenges" (
    "id" UUID NOT NULL,
    "challenge" VARCHAR(255) NOT NULL,
    "usuario_id" INTEGER,
    "tipo" "TipoWebAuthnChallenge" NOT NULL,
    "expira_en" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webauthn_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "credenciales_webauthn_credential_id_key" ON "credenciales_webauthn"("credential_id");
CREATE INDEX "credenciales_webauthn_usuario_id_idx" ON "credenciales_webauthn"("usuario_id");
CREATE UNIQUE INDEX "webauthn_challenges_challenge_key" ON "webauthn_challenges"("challenge");
CREATE INDEX "webauthn_challenges_expira_en_idx" ON "webauthn_challenges"("expira_en");
CREATE INDEX "webauthn_challenges_usuario_id_tipo_idx" ON "webauthn_challenges"("usuario_id", "tipo");

ALTER TABLE "credenciales_webauthn" ADD CONSTRAINT "credenciales_webauthn_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "webauthn_challenges" ADD CONSTRAINT "webauthn_challenges_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "credenciales_webauthn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "webauthn_challenges" ENABLE ROW LEVEL SECURITY;
