/**
 * Índices livianos de los 3 mazos oficiales de Scouts de Argentina (APJ):
 * - LOBATOS:    47 Rastros (códigos XX-rN, XX-oN, XX-eN)
 * - SCOUT:      53 Cartas de Exploración (códigos XX-rN, XX-oN, XX-eN)
 * - CAMINANTES: 49 Fichas (códigos XX-sN para acciones sugeridas)
 *
 * Valida números de carta y códigos de desafío en el backend sin almacenar textos en BD.
 */

export const MAZOS_CARTAS = ['LOBATOS', 'SCOUT', 'CAMINANTES'] as const;
export type MazoCartas = (typeof MAZOS_CARTAS)[number];

const DEFINICIONES_SCOUT: readonly (readonly [number, number, number, number])[] = [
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

const DEFINICIONES_LOBATOS: readonly (readonly [number, number, number, number])[] = [
  // Salud y bienestar — Bagheera (01 – 10)
  [1, 4, 2, 1],
  [2, 4, 3, 0],
  [3, 3, 2, 0],
  [4, 4, 0, 0],
  [5, 3, 1, 1],
  [6, 3, 0, 0],
  [7, 6, 2, 0],
  [8, 4, 2, 1],
  [9, 3, 4, 1],
  [10, 3, 1, 0],

  // Paz y Desarrollo — Baloo (11 – 23)
  [11, 3, 2, 1],
  [12, 3, 2, 1],
  [13, 3, 2, 0],
  [14, 4, 2, 0],
  [15, 3, 2, 0],
  [16, 4, 0, 0],
  [17, 5, 2, 0],
  [18, 3, 1, 0],
  [19, 2, 1, 1],
  [20, 3, 0, 0],
  [21, 3, 1, 0],
  [22, 3, 0, 1],
  [23, 5, 2, 0],

  // Ambiente — Hermano Gris (24 – 31)
  [24, 4, 2, 1],
  [25, 2, 0, 1],
  [26, 2, 1, 0],
  [27, 2, 1, 0],
  [28, 3, 2, 0],
  [29, 3, 5, 1],
  [30, 6, 3, 1],
  [31, 4, 4, 0],

  // Habilidades para la vida — Kaa (32 – 47)
  [32, 3, 4, 1],
  [33, 2, 2, 0],
  [34, 3, 1, 0],
  [35, 2, 3, 0],
  [36, 2, 1, 0],
  [37, 3, 3, 0],
  [38, 3, 0, 0],
  [39, 2, 1, 1],
  [40, 3, 1, 1],
  [41, 3, 2, 0],
  [42, 3, 2, 0],
  [43, 3, 4, 0],
  [44, 2, 2, 0],
  [45, 3, 3, 1],
  [46, 3, 2, 1],
  [47, 3, 2, 1],
];

const DEFINICIONES_CAMINANTES: readonly (readonly [number, number])[] = [
  // Salud y bienestar (01 – 14)
  [1, 8],
  [2, 5],
  [3, 4],
  [4, 4],
  [5, 3],
  [6, 3],
  [7, 3],
  [8, 4],
  [9, 3],
  [10, 5],
  [11, 5],
  [12, 5],
  [13, 5],
  [14, 5],

  // Paz y Desarrollo (15 – 28)
  [15, 5],
  [16, 8],
  [17, 5],
  [18, 6],
  [19, 6],
  [20, 4],
  [21, 5],
  [22, 3],
  [23, 4],
  [24, 4],
  [25, 4],
  [26, 4],
  [27, 4],
  [28, 5],

  // Ambiente (29 – 35)
  [29, 5],
  [30, 3],
  [31, 4],
  [32, 3],
  [33, 3],
  [34, 5],
  [35, 4],

  // Habilidades para la vida (36 – 49)
  [36, 7],
  [37, 4],
  [38, 5],
  [39, 5],
  [40, 4],
  [41, 6],
  [42, 4],
  [43, 5],
  [44, 6],
  [45, 4],
  [46, 3],
  [47, 3],
  [48, 4],
  [49, 5],
];

function construirIndiceTresBandas(
  definiciones: readonly (readonly [number, number, number, number])[],
): ReadonlyMap<number, ReadonlySet<string>> {
  const mapa = new Map<number, ReadonlySet<string>>();
  for (const [numero, req, opc, esp] of definiciones) {
    const prefijo = String(numero).padStart(2, '0');
    const codigos = new Set<string>();
    for (let i = 1; i <= req; i++) codigos.add(`${prefijo}-r${i}`);
    for (let i = 1; i <= opc; i++) codigos.add(`${prefijo}-o${i}`);
    for (let i = 1; i <= esp; i++) codigos.add(`${prefijo}-e${i}`);
    mapa.set(numero, codigos);
  }
  return mapa;
}

function construirIndiceSugeridas(
  definiciones: readonly (readonly [number, number])[],
): ReadonlyMap<number, ReadonlySet<string>> {
  const mapa = new Map<number, ReadonlySet<string>>();
  for (const [numero, cant] of definiciones) {
    const prefijo = String(numero).padStart(2, '0');
    const codigos = new Set<string>();
    for (let i = 1; i <= cant; i++) codigos.add(`${prefijo}-s${i}`);
    mapa.set(numero, codigos);
  }
  return mapa;
}

export const INDICES_MAZOS: Readonly<Record<MazoCartas, ReadonlyMap<number, ReadonlySet<string>>>> =
  {
    LOBATOS: construirIndiceTresBandas(DEFINICIONES_LOBATOS),
    SCOUT: construirIndiceTresBandas(DEFINICIONES_SCOUT),
    CAMINANTES: construirIndiceSugeridas(DEFINICIONES_CAMINANTES),
  };

export const CARTAS_EXPLORACION_INDICE = INDICES_MAZOS.SCOUT;

export function esCartaValida(cartaNumero: number, mazo: MazoCartas = 'SCOUT'): boolean {
  return INDICES_MAZOS[mazo].has(cartaNumero);
}

export function esDesafioValido(
  cartaNumero: number,
  desafioCodigo: string,
  mazo: MazoCartas = 'SCOUT',
): boolean {
  return INDICES_MAZOS[mazo].get(cartaNumero)?.has(desafioCodigo) ?? false;
}

export const RUTAS_ROVER = [
  'corporalidad',
  'creatividad',
  'afectividad',
  'caracter',
  'sociabilidad',
  'espiritualidad',
] as const;

export const ETAPAS_ROVER = [
  'AMBIENTACION',
  'ENCUENTRO',
  'COMPROMISO',
  'REFLEXION_RUTA',
  'PROYECCION',
  'PARTIDA',
] as const;

export const RAMAS_EXPERIENCIA = ['CAMINANTES', 'ROVERS'] as const;

export const TIPOS_EXPERIENCIA_RAMA = [
  'PROYECTO',
  'DESCUBIERTA',
  'RALLY_AVENTURA',
  'RALLY_DESCUBIERTA',
  'RAID_DESCUBRIMIENTO',
  'RAID_DESAFIO',
  'RAID_COMPROMISO',
  'TUTORIA',
] as const;

export const CAMPOS_ACCION_EXPERIENCIA = [
  'SOLIDARIDAD',
  'NATURALEZA',
  'VIAJE',
  'TRABAJO',
  'CULTURA',
  'VIAJE_AVENTURA',
  'ARTE_CULTURA',
  'VOCACION',
] as const;

export const ROLES_EXPERIENCIA = ['PARTICIPANTE', 'LIDER'] as const;

export const ETAPAS_PROYECTO = [
  'SONAR',
  'ELEGIR',
  'ORGANIZAR',
  'REALIZAR',
  'EVALUAR',
  'CELEBRAR',
] as const;

export const TIPOS_INSIGNIA = [
  'PROMESA',
  'ETAPA',
  'ESPECIALIDAD',
  'MUNDO_MEJOR',
  'MAXIMA',
  'OTRA',
] as const;

export const FASES_ESPECIALIDAD = ['EXPLORACION', 'TALLER', 'DESAFIO', 'COMPLETADA'] as const;
