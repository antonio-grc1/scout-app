/**
 * Índice liviano de las 53 Cartas de Exploración (Rama Scout) para validar
 * números de carta y códigos de desafío en el backend sin almacenar textos en BD.
 *
 * Cada entrada indica: [numeroCarta, cantRequeridos, cantOpcionales, cantEspecialidadesRoles].
 * Genera exactamente los códigos `XX-r1..rN`, `XX-o1..oM`, `XX-e1..eK` que usa el frontend.
 */
const DEFINICIONES_CARTAS: readonly (readonly [number, number, number, number])[] = [
  // Salud y bienestar (01 – 14)
  [1, 5, 2, 1],
  [2, 4, 5, 2],
  [3, 3, 3, 0],
  [4, 4, 0, 0],
  [5, 4, 0, 0],
  [6, 3, 2, 0],
  [7, 4, 2, 0],
  [8, 4, 0, 0],
  [9, 4, 1, 1],
  [10, 5, 0, 1],
  [11, 6, 1, 1],
  [12, 4, 2, 1],
  [13, 7, 2, 3],
  [14, 3, 0, 0],

  // Paz y Desarrollo (15 – 30)
  [15, 5, 3, 0],
  [16, 6, 4, 2],
  [17, 5, 2, 0],
  [18, 5, 3, 0],
  [19, 7, 4, 0],
  [20, 5, 0, 0],
  [21, 5, 1, 0],
  [22, 7, 6, 1],
  [23, 6, 0, 0],
  [24, 5, 1, 1],
  [25, 3, 0, 0],
  [26, 3, 1, 1],
  [27, 4, 1, 0],
  [28, 5, 2, 0],
  [29, 5, 2, 0],
  [30, 4, 4, 1],

  // Ambiente (31 – 39)
  [31, 7, 4, 1],
  [32, 5, 0, 0],
  [33, 3, 3, 1],
  [34, 3, 1, 0],
  [35, 5, 1, 0],
  [36, 3, 4, 0],
  [37, 8, 4, 0],
  [38, 7, 3, 1],
  [39, 6, 3, 0],

  // Habilidades para la vida (40 – 53)
  [40, 4, 1, 2],
  [41, 3, 3, 2],
  [42, 5, 2, 0],
  [43, 3, 2, 0],
  [44, 5, 0, 0],
  [45, 3, 1, 0],
  [46, 6, 2, 0],
  [47, 4, 1, 0],
  [48, 4, 2, 1],
  [49, 4, 1, 0],
  [50, 4, 1, 0],
  [51, 6, 2, 0],
  [52, 6, 1, 0],
  [53, 6, 4, 2],
];

function construirIndice(): ReadonlyMap<number, ReadonlySet<string>> {
  const mapa = new Map<number, ReadonlySet<string>>();
  for (const [numero, req, opc, esp] of DEFINICIONES_CARTAS) {
    const prefijo = String(numero).padStart(2, '0');
    const codigos = new Set<string>();
    for (let i = 1; i <= req; i++) codigos.add(`${prefijo}-r${i}`);
    for (let i = 1; i <= opc; i++) codigos.add(`${prefijo}-o${i}`);
    for (let i = 1; i <= esp; i++) codigos.add(`${prefijo}-e${i}`);
    mapa.set(numero, codigos);
  }
  return mapa;
}

export const CARTAS_EXPLORACION_INDICE: ReadonlyMap<number, ReadonlySet<string>> =
  construirIndice();

export function esCartaValida(cartaNumero: number): boolean {
  return CARTAS_EXPLORACION_INDICE.has(cartaNumero);
}

export function esDesafioValido(cartaNumero: number, desafioCodigo: string): boolean {
  return CARTAS_EXPLORACION_INDICE.get(cartaNumero)?.has(desafioCodigo) ?? false;
}
