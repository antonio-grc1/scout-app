-- Permite decidir en tesorería si una cuenta bancaria se muestra en el panel Mis cuotas.
ALTER TABLE "cuentas_financieras"
  ADD COLUMN "mostrar_en_mis_cuotas" BOOLEAN NOT NULL DEFAULT true;
