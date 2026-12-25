-- CreateEnum
CREATE TYPE "VinculoFamiliar" AS ENUM ('PROTAGONISTA', 'ADULTO_RESPONSABLE');

-- AlterTable
ALTER TABLE "usuarios" ADD COLUMN "vinculo_familiar" "VinculoFamiliar";
