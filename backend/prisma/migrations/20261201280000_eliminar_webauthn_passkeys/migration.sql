-- Eliminación del acceso biométrico (Passkeys / WebAuthn).
DROP TABLE IF EXISTS "webauthn_challenges";
DROP TABLE IF EXISTS "credenciales_webauthn";
DROP TYPE IF EXISTS "TipoWebAuthnChallenge";
