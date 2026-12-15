/**
 * Sincroniza SOLO las plantillas oficiales de legajos (idempotente).
 * Se ejecuta en cada arranque (start:render): crea las que falten y actualiza las que quedaron en
 * una versión oficial anterior. No borra, pausa ni pisa plantillas creadas o editadas desde la app.
 *
 * Ejecutar con: npm run prisma:seed:plantillas
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedPlantillaOficial } from './plantilla-oficial-2026.js';

const prisma = new PrismaClient();

seedPlantillaOficial(prisma)
  .then(() => console.log('✅ Plantillas oficiales sincronizadas'))
  .catch((e) => {
    console.error('❌ Error sincronizando plantillas:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
