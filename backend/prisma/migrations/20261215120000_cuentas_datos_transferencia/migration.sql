-- Alias, CBU/CVU y titular para que las familias sepan a dónde transferir.
ALTER TABLE "cuentas_financieras"
  ADD COLUMN "alias" VARCHAR(20),
  ADD COLUMN "cbu" VARCHAR(22),
  ADD COLUMN "titular" VARCHAR(150);
