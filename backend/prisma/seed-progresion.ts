/**
 * Sincroniza SOLO el catálogo base de etapas/hitos de progresión (idempotente).
 * Se ejecuta en cada deploy (start:render) para que producción tenga los hitos
 * del programa sin pisar etapas que el grupo ya haya configurado.
 *
 * Ejecutar con: npm run prisma:seed:progresion
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedProgresionBase } from './progresion-base.js';

const prisma = new PrismaClient();

seedProgresionBase(prisma)
  .then((creadas) => console.log(`✅ Progresión base sincronizada (etapas nuevas: ${creadas})`))
  .catch((e) => {
    console.error('❌ Error sincronizando progresión base:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
