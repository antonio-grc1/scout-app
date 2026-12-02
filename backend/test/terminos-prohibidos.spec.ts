import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * El expediente se llama solo "Expediente" y la cuota solo "Cuota": este test falla si
 * vuelve a aparecer el sufijo que tenían antes (ver PROHIBIDOS).
 * Las migraciones quedan fuera: la que renombra los datos necesita el nombre viejo.
 */
const RAIZ = resolve(__dirname, '../..');
const CARPETAS = ['backend/src', 'backend/test', 'backend/prisma', 'frontend/src', 'frontend/tests', 'frontend/scripts', 'docs'];
const EXCLUIR = [/node_modules/, /[\\/]dist[\\/]/, /backend[\\/]prisma[\\/]migrations/];
const EXTENSIONES = /\.(ts|tsx|js|mjs|cjs|json|md|html|css|sql|prisma)$/;

const PROHIBIDOS: { nombre: string; patron: RegExp }[] = [
  { nombre: 'sufijo de grados en Expediente', patron: /360\s*[°º]|expediente[\s_-]*360|Miembro360|Expediente360/i },
  { nombre: 'sufijo en Cuota', patron: /cuotas?[\s_-]*social/i },
];

function listar(dir: string): string[] {
  let salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    if (EXCLUIR.some((e) => e.test(ruta))) continue;
    if (statSync(ruta).isDirectory()) salida = salida.concat(listar(ruta));
    else if (EXTENSIONES.test(nombre) && ruta !== __filename) salida.push(ruta);
  }
  return salida;
}

describe('Términos retirados de la app', () => {
  const archivos = CARPETAS.flatMap((c) => listar(join(RAIZ, c)));

  it.each(PROHIBIDOS)('no aparece "$nombre"', ({ patron }) => {
    const hallazgos = archivos.flatMap((archivo) =>
      readFileSync(archivo, 'utf8')
        .split('\n')
        .map((linea, i) => (patron.test(linea) ? `${relative(RAIZ, archivo)}:${i + 1}: ${linea.trim()}` : null))
        .filter((h): h is string => h !== null),
    );
    expect(hallazgos).toEqual([]);
  });
});
