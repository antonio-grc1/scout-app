/**
 * Catálogo oficial de Insignias por Rama, Marco Mundo Mejor y Especialidades
 * (65 básicas en 4 áreas, SAAC APJ Cap. 9 de Lobatos, Scouts, Caminantes y Rovers).
 */

export type RamaInsigniaClave = 'LOBATOS' | 'SCOUT' | 'CAMINANTES' | 'ROVERS';

export interface InsigniaCatalogoItem {
  readonly nombre: string;
  readonly tipo: 'PROMESA' | 'ETAPA' | 'MUNDO_MEJOR' | 'MAXIMA';
  readonly color?: string;
  readonly subtitulo?: string;
  readonly descripcion: string;
}

export interface CatalogoInsigniasRama {
  readonly clave: RamaInsigniaClave;
  readonly nombre: string;
  readonly resumen: string;
  readonly colorAcento: string;
  readonly items: readonly InsigniaCatalogoItem[];
}

export function detectarRamaInsignia(ramaNombre?: string | null): RamaInsigniaClave | null {
  if (!ramaNombre) return null;
  const n = ramaNombre.toLowerCase();
  if (n.includes('lobat') || n.includes('manada')) return 'LOBATOS';
  if (n.includes('scout')) return 'SCOUT';
  if (n.includes('caminant')) return 'CAMINANTES';
  if (n.includes('rover')) return 'ROVERS';
  return null;
}

export const INSIGNIAS_OFICIALES_POR_RAMA: Readonly<
  Record<RamaInsigniaClave, CatalogoInsigniasRama>
> = {
  LOBATOS: {
    clave: 'LOBATOS',
    nombre: 'Lobatos y Lobeznas',
    resumen:
      'Las 4 etapas forman una huella acumulativa en la Manada y se entregan al comenzar cada tramo como estímulo.',
    colorAcento: '#F59E0B',
    items: [
      {
        nombre: 'Promesa de Lobato / Lobezna',
        tipo: 'PROMESA',
        color: '#D97706',
        subtitulo: 'Momento de Promesa',
        descripcion:
          'Compromiso voluntario con la Ley de la Manada; puede formularse en cualquier etapa tras finalizar la Ambientación.',
      },
      {
        nombre: 'Lobo / Loba Pata Tierna',
        tipo: 'ETAPA',
        color: '#F59E0B',
        subtitulo: '1ª etapa · ~25% Rastros',
        descripcion:
          'Primer cuadrante de la huella: integración a la Manada y la seisena, primeros Rastros e inicio de Especialidades.',
      },
      {
        nombre: 'Lobo Saltador / Loba Saltadora',
        tipo: 'ETAPA',
        color: '#0EA5E9',
        subtitulo: '2ª etapa · ~50% Rastros',
        descripcion:
          'Segundo cuadrante acumulativo: desarrolla un nuevo grupo de Rastros y participa al menos de una Descubierta.',
      },
      {
        nombre: 'Lobo Rastreador / Loba Rastreadora',
        tipo: 'ETAPA',
        color: '#8B5CF6',
        subtitulo: '3ª etapa · ~75% Rastros',
        descripcion:
          'Tercer cuadrante de la huella: mayor protagonismo en la Manada, tercer grupo de Rastros y al menos una Cacería.',
      },
      {
        nombre: 'Lobo Cazador / Loba Cazadora',
        tipo: 'ETAPA',
        color: '#10B981',
        subtitulo: '4ª etapa · ~100% Rastros',
        descripcion:
          'Cuarto cuadrante que completa la huella: rol de Seisenero/a, ayuda a pares e Interrama hacia Scouts.',
      },
    ],
  },
  SCOUT: {
    clave: 'SCOUT',
    nombre: 'Scout',
    resumen:
      'Las 4 etapas arman el rombo Scout y se entregan al iniciar cada tramo; culminan con la Exploración de Travesía.',
    colorAcento: '#0D7A5F',
    items: [
      {
        nombre: 'Promesa Scout',
        tipo: 'PROMESA',
        color: '#0D7A5F',
        subtitulo: 'Momento de Promesa',
        descripcion:
          'Adhesión voluntaria a la Ley y los valores del Movimiento Scout; puede formularse tras completar la Ambientación.',
      },
      {
        nombre: 'Pistas',
        tipo: 'ETAPA',
        color: '#0D7A5F',
        subtitulo: '1ª etapa · ~25% Cartas',
        descripcion:
          'Primer tramo del rombo: comenzar la exploración con 12–14 Cartas y asumir el primer rol en la Patrulla.',
      },
      {
        nombre: 'Senda',
        tipo: 'ETAPA',
        color: '#B91C1C',
        subtitulo: '2ª etapa · ~50% Cartas',
        descripcion:
          'Segundo tramo del rombo: nuevo grupo de 12–14 Cartas, un rol distinto de Patrulla y al menos una Descubierta.',
      },
      {
        nombre: 'Rumbo',
        tipo: 'ETAPA',
        color: '#D97706',
        subtitulo: '3ª etapa · ~75% Cartas',
        descripcion:
          'Tercer tramo del rombo: trazar la propia ruta participando en al menos un Proyecto de Patrulla y uno de Unidad.',
      },
      {
        nombre: 'Travesía',
        tipo: 'ETAPA',
        color: '#1D4ED8',
        subtitulo: '4ª etapa · ~100% Cartas',
        descripcion:
          'Cuarto tramo bajo la Cruz del Sur: 3 o más roles de Patrulla, acompañar a un/a scout y preparar el pase.',
      },
      {
        nombre: 'Exploración de Travesía',
        tipo: 'MAXIMA',
        color: '#1E40AF',
        subtitulo: 'Cierre de Unidad Scout',
        descripcion:
          'Excursión final con campamento que pone en práctica lo aprendido y celebra el cierre antes de pasar a Caminantes.',
      },
    ],
  },
  CAMINANTES: {
    clave: 'CAMINANTES',
    nombre: 'Caminantes',
    resumen:
      'Los 4 Elementos se eligen en el orden que decida cada caminante y arman la insignia circular alrededor del Sol de Mayo.',
    colorAcento: '#0288D1',
    items: [
      {
        nombre: 'Compromiso Caminante',
        tipo: 'PROMESA',
        color: '#0288D1',
        subtitulo: 'Tras Ambientación',
        descripcion:
          'Adhesión voluntaria a los valores del Movimiento y la Carta de Comunidad al finalizar el Momento de Ambientación.',
      },
      {
        nombre: 'Elemento Tierra',
        tipo: 'ETAPA',
        color: '#2E7D32',
        subtitulo: 'Rumbo Sur · orden libre',
        descripcion:
          'Simboliza las raíces, el entorno natural y la construcción concreta. Cada caminante decide en qué tramo elegirlo.',
      },
      {
        nombre: 'Elemento Agua',
        tipo: 'ETAPA',
        color: '#0288D1',
        subtitulo: 'Rumbo Este · orden libre',
        descripcion:
          'Simboliza la fluidez, la escucha, las emociones y la capacidad de adaptarse en el camino con su equipo.',
      },
      {
        nombre: 'Elemento Fuego',
        tipo: 'ETAPA',
        color: '#C62828',
        subtitulo: 'Rumbo Norte · orden libre',
        descripcion:
          'Simboliza la energía, el servicio solidario, el compromiso y la transformación comunitaria.',
      },
      {
        nombre: 'Elemento Aire',
        tipo: 'ETAPA',
        color: '#5E35B1',
        subtitulo: 'Rumbo Oeste · orden libre',
        descripcion:
          'Simboliza la libertad, las ideas, la autonomía personal y la mirada hacia el futuro.',
      },
      {
        nombre: '4 Elementos Completos (Sol de Mayo)',
        tipo: 'MAXIMA',
        color: '#0369A1',
        subtitulo: 'Cierre de Comunidad',
        descripcion:
          'Reconoce haber transitado los 4 Elementos del Diario de Marcha y proyectos en al menos 4 de los 5 campos prioritarios.',
      },
    ],
  },
  ROVERS: {
    clave: 'ROVERS',
    nombre: 'Rovers',
    resumen:
      'Las insignias de etapa se entregan al comenzar cada etapa y el recorrido culmina en la Partida con la Insignia de Ciudadanía.',
    colorAcento: '#DC2626',
    items: [
      {
        nombre: 'Compromiso Rover',
        tipo: 'PROMESA',
        color: '#DC2626',
        subtitulo: 'Tras primer Plan Personal',
        descripcion:
          'Compromiso voluntario con los valores de la Comunidad Rover y el lema «Servir», habilitado al presentar el primer Plan Personal.',
      },
      {
        nombre: 'Insignia Encuentro',
        tipo: 'ETAPA',
        color: '#DC2626',
        subtitulo: '1ª etapa · 9–12 meses',
        descripcion:
          'Se entrega al iniciar Encuentro: trabajo en Plan Personal, Proyecto en Solidaridad, Descubierta y Derechos Asociativos.',
      },
      {
        nombre: 'Insignia Compromiso',
        tipo: 'ETAPA',
        color: '#B91C1C',
        subtitulo: '2ª etapa · 9–12 meses',
        descripcion:
          'Se entrega al iniciar Compromiso: avances en Plan Personal, Proyecto en Trabajo, Descubierta y al menos una Tutoría.',
      },
      {
        nombre: 'Insignia Proyección',
        tipo: 'ETAPA',
        color: '#991B1B',
        subtitulo: '3ª etapa · 9–12 meses',
        descripcion:
          'Se entrega al iniciar Proyección tras la Reflexión de la Ruta: liderar un Proyecto, Proyecto en Viaje y tutoría.',
      },
      {
        nombre: 'Insignia de Ciudadanía',
        tipo: 'MAXIMA',
        color: '#0284C7',
        subtitulo: 'Momento de Partida',
        descripcion:
          'Escarapela con Sol de Mayo entregada en la Partida Rover al completar ≥4 de 5 campos prioritarios y consolidar el Plan Personal.',
      },
    ],
  },
};

export const RAMAS_INSIGNIA_ORDEN: readonly RamaInsigniaClave[] = [
  'LOBATOS',
  'SCOUT',
  'CAMINANTES',
  'ROVERS',
];

export const INSIGNIAS_MUNDO_MEJOR_CATALOGO: readonly InsigniaCatalogoItem[] = [
  {
    nombre: 'Reconocimiento Scouts del Mundo',
    tipo: 'MUNDO_MEJOR',
    color: '#0284C7',
    subtitulo: 'Caminantes / Rovers',
    descripcion:
      'Iniciativa mundial enfocada en proyectos de servicio comunitario en medio ambiente, desarrollo y paz.',
  },
  {
    nombre: 'Mensajeros de la Paz',
    tipo: 'MUNDO_MEJOR',
    color: '#7C3AED',
    subtitulo: 'Todas las ramas',
    descripcion:
      'Reconoce acciones y proyectos comunitarios que promueven la solidaridad, la justicia y una cultura de paz.',
  },
  {
    nombre: 'Diálogo para la Paz',
    tipo: 'MUNDO_MEJOR',
    color: '#2563EB',
    subtitulo: 'Todas las ramas',
    descripcion:
      'Fortalece la escucha activa, el respeto a la diversidad, el entendimiento intercultural y la resolución pacífica de conflictos.',
  },
  {
    nombre: 'Tribu Tierra',
    tipo: 'MUNDO_MEJOR',
    color: '#16A34A',
    subtitulo: 'Todas las ramas',
    descripcion:
      'Reúne los desafíos ambientales de la OMMS sobre sostenibilidad, energías limpias, biodiversidad y reducción de plásticos.',
  },
  {
    nombre: 'Insignia del Cono Sur',
    tipo: 'MUNDO_MEJOR',
    color: '#0D9488',
    subtitulo: 'Iniciativa regional',
    descripcion:
      'Promueve la integración cultural, el intercambio y la hermandad scout entre jóvenes de los países del Cono Sur.',
  },
];

export const ESPECIALIDADES_OFICIALES_POR_AREA: ReadonlyArray<{
  readonly area: string;
  readonly items: readonly string[];
}> = [
  {
    area: 'Ambiente',
    items: [
      'Naturalista',
      'Montañismo',
      'Pesca',
      'Astronomía',
      'Meteorología',
      'Ornitología',
      'Orientación',
      'Cocina rústica',
      'Pionerismo',
      'Senderismo',
      'Geología',
      'Habilidades de supervivencia',
      'Espeleología',
      'Conservación ambiental',
      'Horticultura y jardinería',
      'Forestal',
    ],
  },
  {
    area: 'Habilidades para la vida',
    items: [
      'Cocina',
      'Albañilería',
      'Electrónica',
      'Electricidad',
      'Hojalatería',
      'Reparaciones',
      'Puericultura',
      'Costura',
      'Carpintería',
      'Fotografía',
      'Informática',
      'Tallado',
      'Mecánica',
      'Química',
      'Diseño gráfico',
      'Videos',
      'Redes sociales',
      'Cuidado de mascotas',
      'Economía doméstica',
    ],
  },
  {
    area: 'Salud y bienestar',
    items: [
      'Deportes',
      'Atletismo',
      'Natación',
      'Coleccionismo',
      'Primeros auxilios',
      'Seguridad',
      'Defensa Civil',
      'Modelismo',
      'Higiene y salud pública',
      'Seguridad vial',
      'Navegación',
      'Artes marciales',
      'Hobbies',
    ],
  },
  {
    area: 'Paz y Desarrollo',
    items: [
      'Culturas originarias',
      'Interpretación',
      'Orientación urbana',
      'Cívica',
      'Comunicación',
      'Mediación',
      'Alfabetización',
      'Animación espiritual',
      'Folclore',
      'Lector/a',
      'Teatro',
      'Bellas artes',
      'Cerámica',
      'Música',
      'Circo',
      'Escritura',
      'Periodismo',
    ],
  },
];

export const FASES_ESPECIALIDAD_CATALOGO = [
  {
    id: 'EXPLORACION',
    label: '1. Exploración (conocer)',
    descripcion: 'Investiga sobre el tema, sus herramientas y técnicas con una persona experta.',
  },
  {
    id: 'TALLER',
    label: '2. Taller (hacer)',
    descripcion: 'Pone manos a la obra aplicando en la práctica lo aprendido.',
  },
  {
    id: 'DESAFIO',
    label: '3. Desafío (servir)',
    descripcion: 'Comparte su destreza al servicio de su unidad, familia o comunidad.',
  },
  {
    id: 'COMPLETADA',
    label: 'Insignia entregada',
    descripcion: 'Testimonio permanente de la actitud de servicio en su especialidad.',
  },
] as const;

export const TIPOS_INSIGNIA_CATALOGO = [
  {
    id: 'PROMESA',
    label: 'Promesa / Compromiso',
    descripcion: 'Adhesión voluntaria a la Ley y los valores de la rama.',
  },
  {
    id: 'ETAPA',
    label: 'Insignia de Etapa / Elemento',
    descripcion: 'Estímulo que se entrega al comenzar cada tramo de progresión.',
  },
  {
    id: 'ESPECIALIDAD',
    label: 'Especialidad',
    descripcion:
      'Habilidad voluntaria e individual en 3 fases (Exploración → Taller → Desafío) acompañada por una persona experta.',
  },
  {
    id: 'MUNDO_MEJOR',
    label: 'Marco Mundo Mejor',
    descripcion: 'Iniciativas globales y regionales de la OMMS y Scouts de Argentina.',
  },
  {
    id: 'MAXIMA',
    label: 'Cierre de Rama / Ciudadanía',
    descripcion: 'Reconocimiento de cierre del recorrido en la rama.',
  },
  {
    id: 'OTRA',
    label: 'Otro reconocimiento',
    descripcion: 'Reconocimiento o insignia especial definida por el grupo o la asociación.',
  },
] as const;

function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const TODAS_LAS_INSIGNIAS_CATALOGO: readonly InsigniaCatalogoItem[] = [
  ...RAMAS_INSIGNIA_ORDEN.flatMap((r) => INSIGNIAS_OFICIALES_POR_RAMA[r].items),
  ...INSIGNIAS_MUNDO_MEJOR_CATALOGO,
];

/**
 * Busca la explicación oficial de una insignia por nombre (exacto o parcial)
 * para mostrarla en las tarjetas registradas y en el formulario de carga.
 */
export function buscarInfoInsigniaOficial(
  nombre: string,
  tipo?: string,
): InsigniaCatalogoItem | null {
  const norm = normalizarTexto(nombre);
  if (!norm) return null;

  const exacta = TODAS_LAS_INSIGNIAS_CATALOGO.find((i) => normalizarTexto(i.nombre) === norm);
  if (exacta) return exacta;

  // Coincidencia flexible (ej. "Pata Tierna" o "Insignia Encuentro (Rover)")
  const parcial = TODAS_LAS_INSIGNIAS_CATALOGO.find((i) => {
    if (tipo && i.tipo !== tipo) return false;
    const iNorm = normalizarTexto(i.nombre);
    return norm.includes(iNorm) || iNorm.includes(norm);
  });
  return parcial ?? null;
}

export function coincideNombreInsignia(registrado: string, catalogo: string): boolean {
  const a = normalizarTexto(registrado);
  const b = normalizarTexto(catalogo);
  if (a === b) return true;
  if (a.includes(b) || b.includes(a)) return true;
  // Caso especial "Elemento Tierra" vs "Tierra" o "Lobo / Loba Pata Tierna" vs "Pata Tierna"
  const bCorto = b
    .replace(/^elemento\s+/, '')
    .replace(/^insignia\s+/, '')
    .replace(/^lobo\s*\/?\s*loba\s+/, '');
  return bCorto.length >= 4 && a.includes(bCorto);
}
