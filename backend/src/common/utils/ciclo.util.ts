import { BadRequestException } from '@nestjs/common';
import { anioActual } from './fechas.util.js';

/** Reemplaza el año suelto en un texto ("Cuota 2026" → "Cuota 2027"), sin tocar números más largos. */
export function reemplazarAnio(texto: string, desde: number, hacia: number): string {
  return texto.replace(new RegExp(`(?<!\\d)${desde}(?!\\d)`, 'g'), String(hacia));
}

/** True si el texto menciona ese año como número suelto. */
export function mencionaAnio(texto: unknown, anio: number): boolean {
  return typeof texto === 'string' && new RegExp(`(?<!\\d)${anio}(?!\\d)`).test(texto);
}

/**
 * Solo se prepara el ciclo en curso (si quedó sin armar) o el siguiente, siempre copiando del año
 * anterior a ese. Devuelve el ciclo de origen.
 */
export function cicloOrigenDePreparacion(cicloDestino: number): number {
  const actual = anioActual();
  if (cicloDestino !== actual && cicloDestino !== actual + 1) {
    throw new BadRequestException(`Solo se puede preparar el ciclo ${actual} o el ${actual + 1}`);
  }
  return cicloDestino - 1;
}
