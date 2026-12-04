/**
 * Reemplaza la clave inicial de las cuentas que todavía la tienen igual al DNI.
 *
 * Hasta el 2026-12 el alta de miembros usaba el DNI como contraseña inicial. Una cuenta que nunca
 * entró sigue así: cualquiera que conozca ese DNI puede ingresar antes que la persona y elegir su
 * propia contraseña. Este script detecta esas cuentas y les asigna una clave aleatoria.
 *
 * Por defecto NO cambia nada: solo cuenta cuántas cuentas están expuestas.
 *
 *   npx tsx scripts/rotar-claves-dni.ts                       → solo informa
 *   npx tsx scripts/rotar-claves-dni.ts --aplicar             → rota y envía la clave nueva por correo
 *   npx tsx scripts/rotar-claves-dni.ts --aplicar --incluir-sin-correo
 *        → además rota las cuentas sin correo (quedan sin poder entrar hasta que un educador
 *          les restablezca la clave desde la app)
 *
 * Con correo: primero se envía el mail y solo si salió se cambia la clave, así nadie queda afuera
 * por un fallo de SMTP. Usa la configuración de correo guardada en la app (o la del .env).
 */
import 'dotenv/config';
import * as bcrypt from 'bcrypt';
import { generarClaveTemporal } from '../src/common/utils/password.util.js';
import { MailerService } from '../src/mailer/mailer.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

const BCRYPT_ROUNDS = 10;
const aplicar = process.argv.includes('--aplicar');
const incluirSinCorreo = process.argv.includes('--incluir-sin-correo');

async function main(): Promise<void> {
  const prisma = new PrismaService();
  const mailer = new MailerService(prisma);
  try {
    const pendientes = await prisma.usuario.findMany({
      where: { activo: true, requiereCambioClave: true },
      select: {
        id: true,
        dni: true,
        nombre: true,
        apellido: true,
        emailContacto: true,
        passwordHash: true,
      },
      orderBy: { id: 'asc' },
    });

    const expuestas: typeof pendientes = [];
    for (const u of pendientes) {
      if (await bcrypt.compare(u.dni.trim(), u.passwordHash)) expuestas.push(u);
    }
    const conCorreo = expuestas.filter((u) => u.emailContacto?.trim());
    const sinCorreo = expuestas.filter((u) => !u.emailContacto?.trim());

    console.log(`Cuentas que nunca cambiaron la clave inicial: ${pendientes.length}`);
    console.log(`  con la clave igual al DNI: ${expuestas.length}`);
    console.log(`    con correo registrado: ${conCorreo.length}`);
    console.log(`    sin correo registrado: ${sinCorreo.length}`);

    if (!aplicar) {
      console.log('\nNo se cambió nada. Para rotar las claves, volvé a correrlo con --aplicar.');
      return;
    }

    if (conCorreo.length > 0 && !(await mailer.estaDisponibleParaEnvio())) {
      throw new Error('El correo no está configurado o está deshabilitado: no se puede enviar la clave nueva.');
    }

    let rotadas = 0;
    let fallasCorreo = 0;
    for (const u of conCorreo) {
      const claveTemporal = generarClaveTemporal();
      const enviado = await mailer.enviarNuevaClaveTemporal({
        destinatario: u.emailContacto!.trim(),
        nombre: u.nombre,
        apellido: u.apellido,
        dni: u.dni,
        claveTemporal,
      });
      if (!enviado) {
        fallasCorreo++;
        console.warn(`  No se pudo enviar el correo a la cuenta #${u.id}: su clave no se cambió.`);
        continue;
      }
      await prisma.usuario.update({
        where: { id: u.id },
        data: {
          passwordHash: await bcrypt.hash(claveTemporal, BCRYPT_ROUNDS),
          requiereCambioClave: true,
          tokenVersion: { increment: 1 },
        },
      });
      rotadas++;
    }

    let rotadasSinCorreo = 0;
    if (incluirSinCorreo) {
      for (const u of sinCorreo) {
        await prisma.usuario.update({
          where: { id: u.id },
          data: {
            passwordHash: await bcrypt.hash(generarClaveTemporal(), BCRYPT_ROUNDS),
            requiereCambioClave: true,
            tokenVersion: { increment: 1 },
          },
        });
        rotadasSinCorreo++;
      }
    }

    console.log(`\nClaves rotadas y enviadas por correo: ${rotadas}`);
    if (fallasCorreo > 0) console.log(`Correos que fallaron (clave sin cambiar): ${fallasCorreo}`);
    if (incluirSinCorreo) {
      console.log(`Claves rotadas sin correo (necesitan que un educador las restablezca): ${rotadasSinCorreo}`);
    } else if (sinCorreo.length > 0) {
      console.log(
        `Quedan ${sinCorreo.length} cuentas sin correo con la clave igual al DNI: restablecelas desde la app ` +
          'o volvé a correr con --incluir-sin-correo.',
      );
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error('Error:', e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
