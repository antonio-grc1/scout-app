/**
 * Catálogo completo en código de las 53 Cartas de Exploración — Rama Scouts (Scouts de Argentina).
 *
 * No utiliza PDFs ni imágenes pesadas: el texto y los gráficos vectoriales se renderizan
 * directamente en HTML/CSS/SVG para ocupar mínimo almacenamiento.
 *
 * Distribución por áreas:
 * - Salud y bienestar:        Cartas 01 a 14 (14 cartas)
 * - Paz y Desarrollo:         Cartas 15 a 30 (16 cartas)
 * - Ambiente:                 Cartas 31 a 39 (9 cartas)
 * - Habilidades para la vida: Cartas 40 a 53 (14 cartas)
 */

export type AreaCartaScoutId =
  | 'salud-bienestar'
  | 'paz-desarrollo'
  | 'ambiente'
  | 'habilidades-vida';

export type TipoDesafioCarta = 'requerido' | 'opcional' | 'especialidad_rol';

export interface DesafioCartaScout {
  readonly codigo: string;
  readonly tipo: TipoDesafioCarta;
  readonly texto: string;
}

export interface CartaExploracionScout {
  readonly numero: number;
  readonly area: AreaCartaScoutId;
  readonly competencia: string;
  readonly desafios: readonly DesafioCartaScout[];
}

export interface ConfigAreaCartaScout {
  readonly id: AreaCartaScoutId;
  readonly nombre: string;
  readonly resumen: string;
  readonly rangoCartas: string;
  readonly totalOficial: number;
  /** Color principal oficial del área (encabezado, píldora y bordes). */
  readonly primario: string;
  /** Variante más oscura para hover/gradiente y contraste AA en texto. */
  readonly primarioOscuro: string;
  /** Variante más luminosa para texto/acentos con contraste AA en modo oscuro. */
  readonly acentoOscuro: string;
  /** Fondo claro de la banda de desafíos opcionales (modo claro). */
  readonly opcionalBgClaro: string;
  /** Si la banda de opcionales usa texto blanco sobre fondo lleno (Salud/Paz) o texto oscuro sobre tinta suave (Ambiente/Habilidades). */
  readonly opcionalTextoBlanco: boolean;
  /** Fondo de la banda de especialidades y roles (modo claro). */
  readonly especialidadBgClaro: string;
  /** Color de texto de alto contraste sobre fondos tintados en modo claro. */
  readonly tintaOscura: string;
  /** Color de borde sutil del área. */
  readonly bordeSuave: string;
  /** Clases de chip/pill para filtros en light y dark mode. */
  readonly chipActiva: string;
  readonly badgeClases: string;
}

export const TOTAL_CARTAS_OFICIALES = 53;

export const AREAS_CARTAS_SCOUT: readonly ConfigAreaCartaScout[] = [
  {
    id: 'salud-bienestar',
    nombre: 'Salud y bienestar',
    resumen:
      '¡Cuidate por dentro y por fuera! Aprendé a comer sano, hacer ejercicio y mantener tu mente en forma.',
    rangoCartas: '01 – 14',
    totalOficial: 14,
    primario: '#2A68B1',
    primarioOscuro: '#1E4F8A',
    acentoOscuro: '#60A5FA',
    opcionalBgClaro: '#2F72C0',
    opcionalTextoBlanco: true,
    especialidadBgClaro: '#D4E4F7',
    tintaOscura: '#19457A',
    bordeSuave: '#9AC0EA',
    chipActiva: 'bg-[#2A68B1] text-white border-[#2A68B1]',
    badgeClases:
      'bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-700',
  },
  {
    id: 'paz-desarrollo',
    nombre: 'Paz y Desarrollo',
    resumen:
      '¡Ayudá a construir un mundo mejor! Descubrí cómo resolver diferencias de forma pacífica, defender la justicia y cuidar el planeta.',
    rangoCartas: '15 – 30',
    totalOficial: 16,
    primario: '#71509E',
    primarioOscuro: '#573B7F',
    acentoOscuro: '#C084FC',
    opcionalBgClaro: '#7B5AA8',
    opcionalTextoBlanco: true,
    especialidadBgClaro: '#E3DAF2',
    tintaOscura: '#462D6C',
    bordeSuave: '#BCA8DC',
    chipActiva: 'bg-[#71509E] text-white border-[#71509E]',
    badgeClases:
      'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-950/60 dark:text-purple-200 dark:border-purple-700',
  },
  {
    id: 'ambiente',
    nombre: 'Ambiente',
    resumen:
      '¡Convertite en una defensora o defensor de la naturaleza! Aprendé a explorar, orientarte, identificar plantas y animales y cuidar el ambiente.',
    rangoCartas: '31 – 39',
    totalOficial: 9,
    primario: '#5FA442',
    primarioOscuro: '#467D2F',
    acentoOscuro: '#86EFAC',
    opcionalBgClaro: '#E3F2DB',
    opcionalTextoBlanco: false,
    especialidadBgClaro: '#CEE8C0',
    tintaOscura: '#2B5918',
    bordeSuave: '#98CC80',
    chipActiva: 'bg-[#5FA442] text-white border-[#5FA442]',
    badgeClases:
      'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
  },
  {
    id: 'habilidades-vida',
    nombre: 'Habilidades para la vida',
    resumen:
      '¡Dominá las habilidades del día a día! Aprendé a cocinar, comunicarte, trabajar en equipo, hacer primeros auxilios y mucho más.',
    rangoCartas: '40 – 53',
    totalOficial: 14,
    primario: '#E85D2A',
    primarioOscuro: '#C04416',
    acentoOscuro: '#FB923C',
    opcionalBgClaro: '#FBE3D8',
    opcionalTextoBlanco: false,
    especialidadBgClaro: '#F6CCB9',
    tintaOscura: '#8D2D0B',
    bordeSuave: '#F1A180',
    chipActiva: 'bg-[#E85D2A] text-white border-[#E85D2A]',
    badgeClases:
      'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-700',
  },
] as const;

export const AREAS_CARTAS_MAP: Record<AreaCartaScoutId, ConfigAreaCartaScout> =
  Object.fromEntries(AREAS_CARTAS_SCOUT.map((a) => [a.id, a])) as Record<
    AreaCartaScoutId,
    ConfigAreaCartaScout
  >;

export const LEYENDA_TIPOS_DESAFIO: readonly {
  readonly tipo: TipoDesafioCarta;
  readonly titulo: string;
  readonly descripcion: string;
}[] = [
  {
    tipo: 'requerido',
    titulo: 'Requeridos',
    descripcion:
      'Son los desafíos mínimos que necesitás superar para lograr la competencia. Son los primeros de la lista.',
  },
  {
    tipo: 'opcional',
    titulo: 'Opcionales',
    descripcion:
      'Si te animás a más, te permiten seguir explorando. También podés reemplazar un requerido por un opcional con ayuda de tus educadores.',
  },
  {
    tipo: 'especialidad_rol',
    titulo: 'Especialidades y roles',
    descripcion:
      'Desarrollando una especialidad, iniciativa global o desempeñando un rol en tu Patrulla también podés superar desafíos y lograr competencias.',
  },
];

export const PASOS_USO_CARTAS: readonly {
  readonly numero: number;
  readonly titulo: string;
  readonly texto: string;
}[] = [
  {
    numero: 1,
    titulo: 'Elegir',
    texto:
      'Elegí entre 12 y 14 cartas de las cuatro áreas según los temas que quieras explorar en esta etapa.',
  },
  {
    numero: 2,
    titulo: 'Compartir',
    texto:
      'Compartí tu elección con tu Patrulla para pensar actividades divertidas que ayuden a todos a avanzar.',
  },
  {
    numero: 3,
    titulo: 'Actuar',
    texto:
      'Realizá actividades, proyectos, descubiertas, campamentos y excursiones junto a tu Patrulla y Unidad.',
  },
  {
    numero: 4,
    titulo: 'Evaluar',
    texto:
      'Marcá tus avances en cada carta (autoevaluación), conversalo con tu Patrulla y luego con tus educadores.',
  },
  {
    numero: 5,
    titulo: 'Reconocer',
    texto:
      'Registrá tus experiencias en el dorso de cada carta. Al completar las elegidas, elegí nuevas cartas para tu próxima etapa.',
  },
];

export function formatearNumeroCarta(numero: number): string {
  return String(numero).padStart(2, '0');
}

function crearCarta(
  numero: number,
  area: AreaCartaScoutId,
  competencia: string,
  requeridos: readonly string[],
  opcionales: readonly string[] = [],
  especialidades: readonly string[] = [],
): CartaExploracionScout {
  const prefijo = formatearNumeroCarta(numero);
  return {
    numero,
    area,
    competencia,
    desafios: [
      ...requeridos.map((texto, i) => ({
        codigo: `${prefijo}-r${i + 1}`,
        tipo: 'requerido' as const,
        texto,
      })),
      ...opcionales.map((texto, i) => ({
        codigo: `${prefijo}-o${i + 1}`,
        tipo: 'opcional' as const,
        texto,
      })),
      ...especialidades.map((texto, i) => ({
        codigo: `${prefijo}-e${i + 1}`,
        tipo: 'especialidad_rol' as const,
        texto,
      })),
    ],
  };
}

export const CARTAS_EXPLORACION_SCOUT: readonly CartaExploracionScout[] = [
  // =========================================================================
  // SALUD Y BIENESTAR (01 – 14)
  // =========================================================================
  crearCarta(
    1,
    'salud-bienestar',
    'Incorporo hábitos de higiene',
    [
      'Tengo una rutina de higiene personal saludable y responsable. (Por ejemplo: higiene dental, aseo de manos).',
      'Colaboro con el orden y la limpieza de mi habitación, de mi casa y de los lugares en los que vivo.',
      'Cuido, limpio y ordeno los lugares en los que realizo actividades, acampo y realizo excursiones.',
      'Realizo construcciones en campamentos que ayudan a mejorar la comodidad y la higiene del lugar (mesas, sillas, toldos, percheros, lavabo, etc.).',
      'Organizo correctamente mi mochila para un campamento de 3 días.',
    ],
    [
      'Uso correctamente mi indumentaria scout y la mantengo en buen estado.',
      'Cuando sea necesario lavo y mantengo mi ropa en buen estado durante los campamentos.',
    ],
    ['Desarrollo una especialidad referida a la higiene o la salud.'],
  ),

  crearCarta(
    2,
    'salud-bienestar',
    'Entiendo la importancia de alimentarme de forma saludable',
    [
      'Sé qué alimentos me ayudan a crecer y practico una alimentación saludable.',
      'Planifico un menú saludable para un campamento de Patrulla acorde a las actividades a desarrollar y la época del año.',
      'Preparo comidas sencillas y saludables en mi casa y para mi Patrulla en actividades de campamento.',
      'Conozco las técnicas de manipulación y conservación de alimentos y las aplico en la cocina.',
    ],
    [
      'Realizo un tutorial, junto a mi Patrulla, sobre cómo preparar nuestra comida favorita y la comparto con los demás.',
      'Realizo algunas recetas tradicionales de cocina rústica o sin utensilios.',
      'Preparo un menú para una excursión o campamento de 3 días.',
      'Me encargo de hacer las compras de alimentos para una actividad o campamento de Patrulla.',
      'Pruebo, junto a mi Patrulla, nuevas recetas y técnicas de cocina con la ayuda de una persona experta.',
    ],
    [
      'Desempeño el rol de cocinera o cocinero de mi Patrulla al menos por un ciclo de programa.',
      'Desarrollo la especialidad de cocina.',
    ],
  ),

  crearCarta(
    3,
    'salud-bienestar',
    'Reconozco y expreso mis emociones, entendiendo cómo me afectan a mí y a las demás personas',
    [
      'Identifico y reflexiono sobre mis emociones en las diferentes situaciones en las que me encuentro y las comparto con los demás.',
      'Escucho a los demás con atención y empatía para comprender cómo se sienten y cómo mis palabras y acciones pueden influir en ellos.',
      'Aprendo técnicas de relajación como la respiración profunda o la meditación para manejar las emociones intensas.',
    ],
    [
      'Expreso mis emociones de diversas maneras a través de diferentes formas (ya sean lúdicas, expresivas, artísticas, etc.).',
      'Dialogo con personas de mi confianza, sobre cómo me siento y lo que sucede a diario en mi vida.',
      'Aprendo a reconocer las señales físicas que acompañan mis emociones, como palpitaciones, sudoración o tensión muscular.',
    ],
  ),

  crearCarta(
    4,
    'salud-bienestar',
    'Soy crítica/o con las imágenes y mensajes que los medios de comunicación y las redes sociales nos presentan sobre los modelos corporales y las modas.',
    [
      'Investigo sobre lo que significa el estereotipo de belleza y discuto sobre el tema con mis compañeras y compañeros de Patrulla.',
      'Exploro en los medios de comunicación, en películas y series las imágenes de personas que aparecen usualmente y reflexiono con mi Patrulla sobre las imágenes y los mensajes que transmiten las redes y los medios de comunicación sobre los modelos corporales.',
      'En nuestras relaciones y actividades de Patrulla promuevo el respeto hacia mi propio cuerpo y el de los demás.',
      'Entiendo por qué no se debe hablar del cuerpo de las demás personas.',
    ],
  ),

  crearCarta(
    5,
    'salud-bienestar',
    'Busco información y tomo decisiones conscientes para cuidar mi salud y sentirme bien conmigo misma/o.',
    [
      'Busco información confiable sobre cuidados de la salud en la adolescencia.',
      'Incorporo hábitos de cuidado de mi salud para sentirme bien conmigo mismo/a, como, por ejemplo: realizar ejercicio de forma regular, comer saludable, realizar deportes o actividad física, disfrutar del aire libre, etc.',
      'Defino al menos 3 acciones para cuidar mi salud y sentirme bien, y las pongo en práctica al menos por 4 meses.',
      'Me informo sobre qué sustancias pueden dañar mi cuerpo y lo comparto con las demás personas en alguna actividad de la Unidad.',
    ],
  ),

  crearCarta(
    6,
    'salud-bienestar',
    'Acepto y valoro mi cuerpo y el de los demás, evitando comparaciones.',
    [
      'Realizo actividades, junto a mi Patrulla, de autocuidado que promuevan el bienestar emocional y físico.',
      'Entiendo por qué debemos evitar hacer comparaciones con el cuerpo de las demás personas.',
      'Me informo de los cambios que se están produciendo en mi cuerpo y en mis pensamientos, gustos y sentimientos en esta etapa de mi vida.',
    ],
    [
      'Sé cuál es mi peso ideal, cómo se produce el sobrepeso y qué hacer para que mi peso sea el adecuado.',
      'Me informo sobre los problemas que causan el alcohol y el tabaco.',
    ],
  ),

  crearCarta(
    7,
    'salud-bienestar',
    'Reconozco e identifico las particularidades, diferencias y cambios de mi cuerpo a medida que voy creciendo.',
    [
      'Investigo sobre los cambios progresivos que se están produciendo en mi cuerpo buscando información confiable.',
      'Reconozco los cambios que se están produciendo en mi cuerpo.',
      'Comparto información y experiencias con amigas o amigos que también están pasando por cambios en sus cuerpos.',
      'Identifico las diferencias anatómicas y fisiológicas de mujeres y varones en las distintas etapas de la vida.',
    ],
    [
      'Conozco las medidas de mi cuerpo y las aplico en mediciones y estimaciones (paso doble, brazos extendidos, altura, etc.).',
      'Reviso las medidas de mi cuerpo cada 5 o 6 meses para mantener actualizadas mis técnicas de medición.',
    ],
  ),

  crearCarta(
    8,
    'salud-bienestar',
    'Identifico y respeto mis emociones y sentimientos vinculados a la sexualidad y sus cambios.',
    [
      'Consulto con personas adultas de confianza (familiares, educadores, médicos, etc.) sobre temas relacionados con la sexualidad y el crecimiento biológico para aclarar dudas.',
      'Participo, junto a mi Patrulla, en charlas y talleres sobre educación sexual.',
      'Aprendo y utilizo un vocabulario apropiado para hablar sobre la sexualidad y los cambios corporales.',
      'Escucho y apoyo a mis amigas y amigos cercanos sobre sus inquietudes, preguntas y experiencias en un ambiente seguro y de confianza vinculado a la sexualidad.',
    ],
  ),

  crearCarta(
    9,
    'salud-bienestar',
    'Valoro el diálogo y el respeto mutuo en mis relaciones, expresando mi opinión de manera segura y respetuosa.',
    [
      'Expreso mis pensamientos y sentimientos de manera empática y considerada, teniendo en cuenta cómo podrían sentirse los demás.',
      'Tomo parte activa en los Consejos de Patrulla y Asambleas, escuchando atentamente las ideas de los demás y exponiendo mis ideas de forma clara, sin agresividad.',
      'Practico el diálogo respetuoso y una comunicación abierta en todos los ámbitos en los que me desenvuelvo (familia, escuela, scouts…).',
      'Participo en la evaluación de la progresión personal de mis amigas y amigos de la Patrulla y también soy evaluado en mi progresión.',
    ],
    [
      'Construyo relaciones basadas en la confianza, manteniendo mi palabra y siendo honesto en mis relaciones.',
    ],
    ['Desarrollo una especialidad relacionada con la comunicación.'],
  ),

  crearCarta(
    10,
    'salud-bienestar',
    'Conozco los recursos y lugares donde puedo obtener información y apoyo para proteger mis derechos sexuales.',
    [
      'Me informo sobre mis derechos relacionados a mi salud sexual.',
      'Conozco y sé a dónde acudir para defender mis derechos relacionados al desarrollo sano de mi sexualidad.',
      'Participo, junto a mi Patrulla, en charlas educativas sobre derechos y salud sexual.',
      'Conozco mis derechos y expreso mi disconformidad cuando entiendo que mis derechos, opiniones y necesidades personales están siendo violentadas.',
      'Entiendo que no estoy obligada/o a hacer lo que me provoque temor o incomodidad.',
    ],
    [],
    ['Desarrollo una especialidad vinculada al tema.'],
  ),

  crearCarta(
    11,
    'salud-bienestar',
    'Descubro los beneficios que tiene la actividad física y los deportes para mi bienestar físico y emocional.',
    [
      'Indago sobre los beneficios que tiene la actividad física y los deportes para mi bienestar físico y emocional.',
      'Participo en diversas actividades de mi interés que me desafíen físicamente y que me permitan superarme y mejorar.',
      'Invento juegos y desafíos físicos junto a mi Patrulla, promoviendo la creatividad y la diversión.',
      'Practico una actividad deportiva y me esfuerzo por mejorar mi rendimiento.',
      'Busco y propongo juegos y actividades físicas para hacer con mi Patrulla.',
      'Realizo actividades de senderismo junto a mi Patrulla y Unidad Scout (aplicando técnicas de marcha, alimentación e hidratación adecuada, tiempos de descanso, etc.).',
    ],
    ['Participo junto a mi Patrulla de paseos en bicicleta, en bote, en kayak.'],
    ['Desarrollo una especialidad vinculada al deporte y la actividad física.'],
  ),

  crearCarta(
    12,
    'salud-bienestar',
    'Trabajo en equipo y disfruto de las actividades físicas y deportivas, fomentando el desarrollo social y emocional.',
    [
      'Junto a mi Patrulla, construyo un circuito de obstáculos para jugar junto a mi Unidad.',
      'Trazo y sigo señales de pista en un recorrido por lo menos de un kilómetro en el campo y de 2 kilómetros en área urbana.',
      'Realizo con mi Patrulla una actividad de navegación terrestre, utilizando mapa y brújula.',
      'Con mi Patrulla invento un juego o deporte para jugar juntos y con otras amigas y amigos.',
    ],
    [
      'Organizo con mi Patrulla un campeonato de un deporte o juego para realizar con la Unidad Scout.',
      'Participo en juegos y actividades que requieran cooperación y coordinación con otros jóvenes.',
    ],
    ['Desarrollo una especialidad vinculada al deporte y la actividad física.'],
  ),

  crearCarta(
    13,
    'salud-bienestar',
    'Identifico situaciones de riesgo y adopto prácticas seguras.',
    [
      'Identifico situaciones que pueden dañar mi salud y la de mis pares en las actividades que realizo.',
      'Utilizo los elementos de seguridad adecuados para participar en actividades físicas o deportes.',
      'Sé cómo actuar en casos de insolación, deshidratación, pequeñas heridas y picaduras de insectos y hemorragias.',
      'Aplico el orden de prioridades en caso de accidentes.',
      'Conozco y aplico las técnicas de traslado de heridos.',
      'Respeto y aplico las normas de seguridad en las actividades que realizo.',
      'Conozco el Plan de Contingencia.',
    ],
    [
      'Aprendo sobre la seguridad en línea, especialmente en las redes sociales (no compartir información personal, asegurarse de que las configuraciones personales de privacidad en las plataformas de uso frecuente sean adecuadas y seguras, y comunicar cualquier problema a un adulto de confianza).',
      'Participo de simulacros de emergencias y accidentes.',
    ],
    [
      'Desarrollo una especialidad vinculada a la seguridad.',
      'Desarrollo una especialidad vinculada a la salud y los primeros auxilios.',
      'Me desempeño como enfermero/a de Patrulla durante un ciclo de programa.',
    ],
  ),

  crearCarta(
    14,
    'salud-bienestar',
    'Conozco y construyo redes de apoyo y ayuda mutua.',
    [
      'Identifico a las personas a quienes puedo pedir ayuda y apoyo en distintos ámbitos (familia, escuela, grupo scout, club, amigos, amigas…).',
      'Apoyo a una compañera o compañero de Patrulla en su progresión personal, en el logro de alguna especialidad o en otros temas de su interés.',
      'Conversamos en la Patrulla sobre aquellos temas que nos preocupan e interesan.',
    ],
  ),

  // =========================================================================
  // PAZ Y DESARROLLO (15 – 30)
  // =========================================================================
  crearCarta(
    15,
    'paz-desarrollo',
    'Colaboro en la resolución de situaciones de conflicto a través del diálogo, evitando situaciones de violencia, en los espacios donde me desenvuelvo.',
    [
      'Participo de los órganos de toma de decisiones de la Patrulla y de la Unidad, expresando mis opiniones e ideas con respeto y escuchando las opiniones y decisiones de los demás en todo momento.',
      'Colaboro en resolver problemas o conflictos entre mis compañeras y compañeros de Patrulla de manera pacífica.',
      'Identifico distintas formas de expresiones de violencia, intolerancia y exclusión en mi escuela u otros lugares que frecuento.',
      'Actúo como mediador/a en conflictos entre mis amigas, amigos, compañeros/as de escuela, alentando a escucharse y buscar soluciones pacíficas.',
      'Sé cómo actuar en situaciones de bullying y de ciberacoso.',
    ],
    [
      'Coordino un Consejo de Patrulla en el que se discuten diferentes temas.',
      'Participo de un proyecto de unidad, enmarcado en las dimensiones de la paz que reconoce el Movimiento Scout (personal, comunidad y global).',
      'Sé diferenciar entre una broma y una situación de acoso o bullying.',
    ],
  ),

  crearCarta(
    16,
    'paz-desarrollo',
    'Exploro y me identifico con la cultura de mi comunidad y de mi país proponiendo actividades y proyectos con esta temática.',
    [
      'Investigo juegos tradicionales de mi región y/o país y propongo hacerlos con mi Patrulla y Unidad Scout.',
      'Investigo relatos, narraciones, leyendas, música y danzas de mi región y mi país y las comparto en una velada de mi Patrulla o un fogón de la Unidad.',
      'Propongo actividades a mi Patrulla y a mi Unidad vinculadas a la cultura de mi comunidad.',
      'Participo junto a mi Patrulla, Unidad o en forma individual de festividades típicas de la región donde vivo, o en una en la que se celebre la cultura de mi comunidad y/o país.',
      'Participo de visitas a museos, monumentos históricos o sitios culturales para aprender sobre la historia local, provincial o nacional.',
      'Investigo y recreo junto a mi Patrulla o Unidad, algunas tradiciones culinarias, vestimenta o prácticas culturales de mi región y/o país.',
    ],
    [
      'Entrevisto a personas mayores de la comunidad para obtener historias y recuerdos de cómo era la vida en tiempos pasados y organizo charlas o presentaciones en las que estas personas puedan compartir sus experiencias.',
      'Realizo videos cortos que exploren diferentes aspectos de la cultura local, como la música, la danza, la comida, etc.',
      'Investigo sobre la historia del Movimiento Scout a nivel mundial y en nuestro país.',
      'Conozco el significado de los colores del pañuelo de mi grupo scout y de su nombre.',
    ],
    [
      'Participo en proyectos que involucren la restauración, limpieza o conservación de sitios históricos y culturales de la comunidad.',
      'Desarrollo una especialidad vinculada a la cultura.',
    ],
  ),

  crearCarta(
    17,
    'paz-desarrollo',
    'Valoro mi historia e identidad, la de mi País y respeto sus símbolos patrios.',
    [
      'Aprendo sobre la historia de mi propia familia y antepasados, y comprendo cómo esto se relaciona con la historia del país.',
      'Conozco la historia y el sentido de los principales símbolos patrios.',
      'Conozco y realizo correctamente los procedimientos de izado y arriado de la bandera nacional.',
      'Exploro la vida y los logros de figuras históricas nacionales que hayan influido en la historia de la región donde vivo y/o del país.',
      'Creo materiales visuales que destaquen aspectos importantes de la historia, la cultura y la identidad de la región donde vivo y/o del país.',
    ],
    [
      'Recopilo fotos y recuerdos familiares para crear un álbum o video que muestre la historia y las experiencias de la familia.',
      'Exploro diversas canciones que hablen de los símbolos patrios para cantar en nuestros actos y conmemoraciones.',
    ],
  ),

  crearCarta(
    18,
    'paz-desarrollo',
    'Valoro y respeto la importancia de los Derechos Humanos en la sociedad e identifico situaciones de vulneración de estos, buscando activamente ayuda en mi entorno.',
    [
      'Aprendo sobre los derechos del niño, niñas y adolescentes utilizando diferentes fuentes confiables.',
      'Tomo decisiones justas y equitativas en juegos y situaciones cotidianas.',
      'Identifico y denuncio cualquier forma de discriminación y/o vulneración de derechos que presencie o conozca.',
      'Conozco los números de teléfono de emergencia, líneas de ayuda y organizaciones que trabajan en la protección de los derechos de las niñas y los niños.',
      'Con mi Patrulla o Unidad realizo una descubierta sobre los Derechos Humanos en la comunidad en donde vivo, en mi escuela.',
    ],
    [
      'Participo en proyectos, tanto fuera como dentro del Movimiento Scout, que promueven la igualdad, la justicia y el respeto a los Derechos Humanos en la comunidad.',
      'Participo en eventos, colectas o actividades de voluntariado para apoyar a organizaciones que trabajan en defensa de los Derechos Humanos.',
      'Mantengo diálogos abiertos con personas de confianza para conocer experiencias y preocupaciones sobre situaciones de vulneración de los DD.HH.',
    ],
  ),

  crearCarta(
    19,
    'paz-desarrollo',
    'Ejercito y promuevo prácticas que fomenten la participación democrática en los diferentes contextos en donde me desenvuelvo.',
    [
      'Investigo cómo funciona la democracia en mi país y cómo se toman decisiones en los diferentes niveles de gobierno.',
      'Realizo una visita al Consejo Deliberante/ Municipal de mi ciudad y me interiorizo sobre su funcionamiento.',
      'Me informo sobre cómo se toman las decisiones en mi Grupo Scout y sobre mis deberes y derechos como miembro de Scouts de Argentina.',
      'Respeto las decisiones tomadas en forma democrática en mi Patrulla y Unidad Scout.',
      'Practico la escucha activa y el respeto hacia opiniones diferentes, incluso si no estoy de acuerdo.',
      'Realizo propuestas de actividades y proyectos teniendo en cuenta los intereses de mi Patrulla.',
      'Conozco y participo en espacios de participación ciudadana en mi barrio y de mi escuela, como por ejemplo el Centro de Estudiantes.',
    ],
    [
      'Dialogo con los representantes juveniles de mi Grupo Scout para conocer los temas que se tratan en el Consejo de Grupo.',
      'Fomento la participación de todas las personas, asegurando que se escuchen las voces de diferentes grupos y que las decisiones sean justas.',
      'Propongo reuniones para discutir temas importantes y asegurarme de que todas las personas tengan la oportunidad de hablar.',
      'Participo en debates constructivos con los demás para analizar las diferentes propuestas y llegar a un entendimiento común.',
    ],
  ),

  crearCarta(
    20,
    'paz-desarrollo',
    'Respeto los acuerdos de convivencia y las decisiones tomadas por los demás, expresando mis propias ideas y posturas de manera empática y respetuosa.',
    [
      'Conozco el funcionamiento de los órganos de gobierno de la Patrulla y la Unidad y participo de los ámbitos que me corresponden.',
      'Participo en la elaboración de los acuerdos de convivencia de mi Unidad Scout.',
      'Opino sobre lo que me gusta o no de los acuerdos de convivencia en distintos ámbitos en los que actúo.',
      'Conozco y respeto los acuerdos de convivencia de los distintos ámbitos en los que actúo, aunque no siempre esté de acuerdo.',
      'Participo en la elaboración de reglas en actividades de grupo, como juegos, deportes o proyectos.',
    ],
  ),

  crearCarta(
    21,
    'paz-desarrollo',
    'Promuevo que se garanticen los derechos de todas las personas en los ámbitos en los que participo.',
    [
      'Conozco cuáles son mis derechos y responsabilidades.',
      'Hablo con mis educadoras y educadores cuando me doy cuenta de situaciones que vulneran los derechos de algún compañero o compañera.',
      'Investigo sobre problemas de desigualdad y discriminación de géneros en mi comunidad y propongo alguna actividad al respecto.',
      'Contribuyo al clima de respeto y tolerancia en los espacios en los que participo.',
      'Participo en iniciativas y proyectos de Unidad que buscan crear conciencia sobre los Derechos Humanos y trabajar para su protección y promoción.',
    ],
    [
      'Propongo una actividad de Patrulla o de Unidad relacionada con la defensa de los derechos de las personas.',
    ],
  ),

  crearCarta(
    22,
    'paz-desarrollo',
    'Fomento el respeto a la diversidad en todas sus formas, cuestionando estereotipos y prejuicios en mis interacciones diarias.',
    [
      'Respeto a mis compañeras, compañeros y los reconozco como iguales.',
      'Ofrezco ayuda y apoyo a compañeras y compañeros que puedan estar enfrentando desafíos debido a sus diferencias.',
      'Aprendo sobre qué son los estereotipos y cómo pueden afectar a las personas.',
      'Soy consciente de cómo las palabras pueden herir a las demás personas y evito comentarios ofensivos.',
      'Realizo acciones en favor de la inclusión en los lugares en los que me desenvuelvo, y me manifiesto en contra de comentarios o actitudes prejuiciosas y estereotipadas.',
      'Trato a todas las personas con amabilidad y respeto, independientemente de su apariencia, origen o creencias.',
      'Practico la empatía imaginándome cómo se siente la otra persona en su situación.',
    ],
    [
      'Mantengo contacto con scouts de otros países y me intereso por saber cómo viven, cómo es su cultura, etc.',
      'Propongo charlas, talleres, proyectos y actividades que promuevan la inclusión y diversidad.',
      'Participo, junto con mi Patrulla, en charlas y talleres de sensibilización sobre temas de diversidad, inclusión y respeto.',
      'Reflexiono regularmente sobre mis creencias y actitudes hacia diferentes grupos de personas.',
      'Cuestiono cualquier suposición que puedan hacer sobre alguien basada en su apariencia o identidad.',
      'Promuevo espacios de diálogo para reflexionar sobre situaciones de discriminación y prejuicios tanto en mi Patrulla como Unidad.',
    ],
    ['Desarrollo la Insignia del Cono Sur.'],
  ),

  crearCarta(
    23,
    'paz-desarrollo',
    'Promuevo la participación e inclusión de todas las personas, sin discriminación alguna.',
    [
      'Ayudo a alguien que se incorpora a mi Patrulla a comprender y avanzar en su progresión personal.',
      'Propongo a mi Patrulla y a la Unidad Scout juegos y actividades diferentes pensando en la participación e inclusión de todas las personas.',
      'Propongo realizar actividades con Patrullas y Unidades de otros grupos scouts.',
      'Participo de actividades y eventos con Patrullas y Unidades de mi distrito o zona.',
      'Reconozco y respeto las decisiones y preferencias de las demás personas, incluso si son diferentes a las mías.',
      'Practico el respeto y la inclusión al jugar y compartir con amigas y amigos, asegurándome de que todas las personas se sientan incluidas.',
    ],
  ),

  crearCarta(
    24,
    'paz-desarrollo',
    'Identifico oportunidades para ayudar a alguien de manera individual y/o colectiva, sin esperar nada a cambio.',
    [
      'Siempre que tengo oportunidad, realizo buenas acciones personales en los lugares en los que me desenvuelvo.',
      'Participo de actividades solidarias y buenas acciones colectivas con mi Patrulla y mi Unidad.',
      'Realizo una descubierta en la que identifico las principales organizaciones y servicios públicos de mi comunidad, conozco a qué se dedican y las ubico en un mapa.',
      'Colaboro con las tareas en mi hogar.',
      'Propongo buenas acciones y actividades solidarias para hacer junto a mi Patrulla y colaboro en su organización.',
    ],
    ['Participo en al menos un proyecto solidario junto a mi Unidad.'],
    ['Desarrollo una especialidad vinculada al tema.'],
  ),

  crearCarta(
    25,
    'paz-desarrollo',
    'Me comprometo y animo a otras personas a trabajar en conjunto para lograr un cambio positivo en el mundo.',
    [
      'Realizo una descubierta junto a mi Patrulla o Unidad Scout en la que tomamos conocimiento de algunos problemas de la comunidad. A partir de esa descubierta, identifico un problema y propongo posibles acciones a realizar con mi Patrulla o Unidad.',
      'Identifico en mi comunidad a otros grupos de personas (además del Movimiento Scout) con quienes puedo trabajar en conjunto para lograr cambios positivos.',
      'Ante algunos problemas detectados en mi escuela o comunidad propongo algunas soluciones y animo a algunos compañeros/as a trabajar en conjunto para solucionarlos.',
    ],
  ),

  crearCarta(
    26,
    'paz-desarrollo',
    'Observo lo que pasa a mi alrededor y trato de entender las razones detrás de las desigualdades que veo, actuando de manera responsable en situaciones que afectan a la sociedad, contribuyendo a mejorar el bienestar de las personas.',
    [
      'Realizo descubiertas con mi Patrulla o Unidad con el propósito de conocer de cerca las realidades y necesidades de mi entorno.',
      'A partir de los resultados de la descubierta reflexiono desde una mirada crítica, junto a mi Patrulla, sobre las razones o causas del problema detectado y busco algunas respuestas posibles.',
      'Propongo una actividad o Proyecto de Unidad que aborde alguna problemática de mi Comunidad, dentro del campo prioritario solidaridad.',
    ],
    [
      'Exploro en los Objetivos de Desarrollo Sostenible aquellos objetivos vinculados a las desigualdades y analizo qué cosas puedo hacer.',
    ],
    ['Desarrollo una especialidad vinculada a la solidaridad.'],
  ),

  crearCarta(
    27,
    'paz-desarrollo',
    'Me pregunto sobre el origen, la grandeza, belleza y misterios de todo lo que soy, somos y nos rodea.',
    [
      'Realizo dos marchas en silencio, una de día y otra de noche, intentando captar los sonidos, los olores, colores y formas, y reflexiono sobre esto.',
      'Participo de una actividad de observación del cielo nocturno y orientación por las estrellas, me pregunto sobre el origen del universo y lo converso con mi Patrulla y/o Unidad Scout.',
      'Realizo y participo de reflexiones y de meditaciones junto a mi Patrulla o Unidad en las excursiones o campamentos.',
      'Participo en la construcción de espacios de reflexión y de meditación en un campamento de mi Unidad Scout.',
    ],
    [
      'Formulo preguntas sobre el origen, la grandeza, belleza y misterios de todo lo que soy, somos y nos rodea y busco respuestas en distintos ámbitos, como, por ejemplo, en mis creencias espirituales, en la ciencia.',
    ],
  ),

  crearCarta(
    28,
    'paz-desarrollo',
    'Dialogo con los demás sobre lo que creo y busco conocer lo que los otros creen, demostrando respeto e interés.',
    [
      'Exploro religiones u opciones espirituales diferentes a la mía.',
      'Con mi Patrulla o Unidad compartimos un día de actividades y juegos y/o una actividad solidaria con un grupo de jóvenes de alguna iglesia, mezquita, sinagoga o templo de nuestra comunidad.',
      'Con mi Patrulla o Unidad realizo descubiertas sobre las religiones y opciones espirituales presentes en mi comunidad.',
      'Confecciono un calendario en el que registro las celebraciones y festividades religiosas de las confesiones de los scouts que integran mi Patrulla o Unidad Scout.',
      'Invito a mi Patrulla a cooperar en acciones organizadas por mi comunidad religiosa en favor de las personas vulneradas.',
    ],
    [
      'Elijo un texto de mi confesión religiosa y lo comparto con mis amigas y amigos de la Patrulla, comentando por qué lo elegí.',
      'Visito los templos o lugares sagrados de las religiones presentes en la comunidad donde vivo.',
    ],
  ),

  crearCarta(
    29,
    'paz-desarrollo',
    'Adhiero a los valores expresados en la Ley y la Promesa Scout comprendiendo su importancia para mi vida.',
    [
      'Conozco y comprendo la Ley y la Promesa Scout.',
      'He prometido esforzarme por vivir la Ley y la Promesa Scout.',
      'Conozco el significado de la flor de lis como emblema del Movimiento Scout.',
      'Identifico situaciones en las que aplico la Ley y la Promesa Scout en otros ámbitos diferentes a mi Unidad (casa, escuela, la calle, etc.).',
      'Reviso los acontecimientos vividos por la Patrulla y la Unidad a la luz de la Ley Scout, participando de momentos de reflexión y evaluación en el Consejo de Patrulla y la Asamblea.',
    ],
    [
      'Ayudo a un/a compañero/a de Patrulla a comprender el significado de la Ley y la Promesa Scout.',
      'Colaboro en la organización de actividades como el Fuego de la Ley y en celebraciones donde se realice o renueve la Promesa Scout.',
    ],
  ),

  crearCarta(
    30,
    'paz-desarrollo',
    'Me pregunto sobre mis creencias, prioridades, valores y cómo se manifiesta en mi actuar cotidiano.',
    [
      'Reflexiono sobre mis creencias, valores y prioridades y trato de identificarlas en mis acciones.',
      'Confecciono una lista de acciones en las que se manifiesten aquellas cosas que enseña mi confesión religiosa o espiritualidad y me comprometo a realizarlas.',
      'Selecciono el relato de un personaje real que haya demostrado ser coherente con sus creencias espirituales y valores y lo comparto con mi Patrulla y/o Unidad.',
      'Evalúo mis acciones en el Consejo de Patrulla, entendiendo que es importante actuar de acuerdo con lo que se piensa y cree.',
    ],
    [
      'Exploro la herencia espiritual de mi familia y comunidad.',
      'Participo de celebraciones (misas, cultos, servicios religiosos, etc.) y festividades vinculadas a mi confesión religiosa o espiritualidad.',
      'Busco y selecciono un texto de confesión religiosa o creencia que sea significativo para mí y lo utilizo en mi celebración de Promesa o en otra ocasión especial.',
      'Apelo a mi religión o creencias, para expresar gratitud, una necesidad, alegría o tristeza de forma personal o comunitaria.',
    ],
    ['Desarrollo una especialidad vinculada a la espiritualidad.'],
  ),

  // =========================================================================
  // AMBIENTE (31 – 39)
  // =========================================================================
  crearCarta(
    31,
    'ambiente',
    'Reconozco mi impacto en el ambiente y en la sociedad, adoptando un estilo de vida responsable y sostenible',
    [
      'Indago sobre hábitos responsables y sostenibles para aplicarlos en mi vida diaria. (Por ejemplo, separación de residuos, tomar duchas cortas, desenchufar cargadores de celular u otros electrodomésticos si no los usas).',
      'Me informo sobre la huella de carbono y propongo actividades para aprender a reducirla.',
      'Realizo actividades de concientización para mi Patrulla, familia, escuela y lugares que frecuento sobre los hábitos responsables y sostenibles.',
      'Realizo acciones para reutilizar y reciclar materiales de manera creativa con mi Patrulla, por ejemplo: creo juegos y juguetes con materiales reutilizables junto a mi Patrulla.',
      'Planifico un menú variado y nutritivo para mi campamento de Patrulla o Unidad que contenga frutas o verduras de estación y productos locales.',
      'Construyo, junto a mi Patrulla o Unidad, un huerto y aprendo sobre la importancia de la agricultura sostenible y el cuidado del suelo.',
      'Sé cómo tratar los residuos en campamento, por ejemplo, construyo un pozo de aguas grasas para el tratamiento correcto.',
    ],
    [
      'Indago sobre actividades que fomenten la reducción de residuos y se las propongo a mi Patrulla y Unidad Scout.',
      'Realizo cultivos de plantas nativas.',
      'Reutilizo los desechos orgánicos como abono.',
      'Investigo de dónde provienen los alimentos que consumo.',
    ],
    ['Desarrollo una especialidad o iniciativa regional o global vinculada a la sostenibilidad.'],
  ),

  crearCarta(
    32,
    'ambiente',
    'Utilizo los recursos naturales de forma consciente y busco alternativas que promuevan la conservación del ambiente.',
    [
      'Me informo sobre qué son los recursos naturales e indago en los efectos que generan si no se usan correctamente.',
      'Investigo sobre los agentes contaminantes presentes en mi barrio y realizo acciones para su reducción.',
      'Reflexiono sobre el impacto en la naturaleza que tienen las actividades al aire libre que realizo e intento reducirlo.',
      'Separo los residuos (orgánicos y no orgánicos), reparo y reciclo aquello que ya no utilizo.',
      'Utilizo los desechos orgánicos de mi casa para crear abono.',
    ],
  ),

  crearCarta(
    33,
    'ambiente',
    'Participo de iniciativas para construir una sociedad más respetuosa con el planeta.',
    [
      'Propongo al menos una actividad y/o proyecto ambiental.',
      'Participo de jornadas o campañas de limpieza de espacios naturales (lagunas, lagos, ríos, mares, sierras, etc.) y espacios verdes (plazas, parques, etc.).',
      'Me sumo a iniciativas de otras organizaciones que trabajan por el ambiente.',
    ],
    [
      'Investigo, junto con mi Patrulla, sobre las energías renovables y propongo actividades sobre cómo utilizarlas.',
      'Construyo y aprendo a utilizar una cocina u horno solar.',
      'Promuevo con mi Patrulla acciones que reduzcan el cambio climático dentro de mi comunidad.',
    ],
    [
      'Participo en una de las iniciativas o desafíos ambientales que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout.',
    ],
  ),

  crearCarta(
    34,
    'ambiente',
    'Comprendo las causas y consecuencias del impacto ambiental y realizo acciones para preservar y proteger el ambiente.',
    [
      'Conozco las causas del cambio climático y las consecuencias en mi país y en el mundo.',
      'Realizo una descubierta ambiental con mi Patrulla o Unidad en la que exploramos los problemas ambientales de mi comunidad o región y sus causas.',
      'Con mi Patrulla o Unidad realizo un safari fotográfico en el que capto en imágenes los principales problemas ambientales de mi comunidad o región y organizo una muestra de fotos en un lugar público.',
    ],
    ['Calculo mi huella de carbono y busco maneras de disminuirla.'],
  ),

  crearCarta(
    35,
    'ambiente',
    'Comprendo que todo lo que le hacemos a los seres vivos y al ambiente nos afecta recíprocamente.',
    [
      'Me intereso por conocer la relación de los pueblos originarios con la naturaleza (saberes ancestrales) e identifico algunas prácticas que puedan ser aplicadas en mi comunidad.',
      'Me informo sobre las especies de flora y fauna en peligro de extinción en mi región y en el país.',
      'Aprendo sobre la importancia de reducir el consumo de plásticos de un solo uso y cómo afecta esto a la fauna y flora de mi región.',
      'Realizo la separación de los residuos en reciclables y no reciclables.',
      'Investigo sobre cómo los agroquímicos afectan nuestra vida y promuevo el uso de productos ecológicos y amigables para el ambiente en mi hogar y en los espacios donde participo.',
    ],
    [
      'Aprendo sobre abonos y fertilizantes naturales y los utilizo para mis plantas, huerta, macetas, etc.',
    ],
  ),

  crearCarta(
    36,
    'ambiente',
    'Entiendo que la Tierra es un lugar precioso y único en el universo, y que todos tenemos la responsabilidad de protegerla y mantenerla saludable.',
    [
      'Participo en actividades de reforestación plantando árboles en áreas deforestadas o en peligro.',
      'Organizo, junto a mi Patrulla, campañas de concientización sobre la importancia de reducir, reutilizar y reciclar los materiales para minimizar los desechos.',
      'Participo en actividades de limpieza comunitaria para recoger basura y promover un entorno más limpio y saludable.',
    ],
    [
      'Realizo una excursión en un curso de agua para analizar su calidad, posible contaminación y sus causas.',
      'Construyo y pruebo un filtro de agua.',
      'Construyo y utilizo un catalejo y un telescopio.',
      'Construyo hornos, cocinas y fogones conservacionistas.',
    ],
  ),

  crearCarta(
    37,
    'ambiente',
    'Exploro oportunidades junto a mis amigas y amigos para conectarme con la naturaleza, cuidándola y protegiéndola, ya sea en mi comunidad local o en lugares más lejanos.',
    [
      'Participo de al menos dos campamentos de Patrulla.',
      'Propongo y participo en la planificación de un campamento con mi Patrulla.',
      'Puedo identificar la fauna y flora de mi barrio, provincia, ecorregión y/o lugar de campamento.',
      'Llevo un registro de mis noches y lugares de campamentos.',
      'Puedo trazar y seguir una pista de al menos un kilómetro, en un medio natural, utilizando señales de pista.',
      'Realizo levantamiento de huellas, identifico las especies y rotulo las muestras.',
      'Participo de actividades donde deba utilizar mapas y croquis, uso de signos topográficos.',
      'Conozco y practico técnicas de acecho para juegos y observación de fauna.',
    ],
    [
      'Realizo actividades acuáticas (nado, uso de embarcaciones, etc.) respetando las medidas de seguridad.',
      'Realizo una colección de piedras y minerales, identificando y rotulando cada muestra.',
      'Construyo una estación meteorológica para la predicción del clima.',
      'Construyo un refugio para la observación de la fauna.',
    ],
  ),

  crearCarta(
    38,
    'ambiente',
    'Desarrollo habilidades y técnicas que me permitan el disfrute de la vida en la naturaleza.',
    [
      'Aplico técnicas de senderismo (tipo de marcha, alimentación adecuada, tiempos de descanso) en las excursiones con mi Patrulla y/o la Unidad.',
      'Realizo caminatas de diferentes niveles de dificultad para mejorar la resistencia física, la coordinación y la confianza en el entorno natural.',
      'Participo en el diseño e instalación de las construcciones básicas de un campamento de Patrulla que nos permita disfrutar de la naturaleza: ubicación y armado de la carpa y del sector de Patrulla, preparación para situaciones de tormentas, cocina, mesa…',
      'Utilizo adecuadamente algunas herramientas útiles en la vida al aire libre (cortaplumas, hacha de mano, sierra, etc.) respetando las medidas de seguridad y los cuidados para su uso.',
      'Conozco y utilizo distintos tipos de fuego, de acuerdo con mis necesidades (cocina, calor, iluminación) y circunstancias, respetando las reglas de seguridad.',
      'Organizo mi mochila para un campamento de Patrulla o de Unidad.',
      'Aplico la técnica “no dejar huellas” en los lugares en los que acampo o realizo excursiones.',
    ],
    [
      'Busco información y comparto con mi Patrulla sobre áreas naturales protegidas.',
      'Mantengo actualizada la lista de materiales y elementos personales para un campamento de Patrulla.',
      'Construyo un periscopio y un acuascopio para la observación de la naturaleza.',
    ],
    ['Obtengo una especialidad vinculada al campismo y la vida al aire libre.'],
  ),

  crearCarta(
    39,
    'ambiente',
    'Exploro y contemplo la naturaleza como un espacio que me permite el bienestar para mí, ayudándome a conectar con lo trascendente.',
    [
      'Participo de actividades de observación astronómica para aprender sobre las estrellas, planetas y otros cuerpos celestes, y apreciar la belleza del cielo nocturno en entornos naturales alejados de la contaminación lumínica.',
      'Realizo, junto a mi Patrulla, paseos en la naturaleza de manera consciente, prestando atención a los detalles, los sonidos y los aromas del entorno, percibiendo la naturaleza.',
      'Diseño y construyo un espacio de reflexión, meditación u oración para mi Patrulla o Unidad en un campamento.',
      'Participo de momentos de reflexión, meditación u oración en la naturaleza.',
      'Busco textos religiosos o espirituales que hagan referencia a la naturaleza y los comparto en las reflexiones de mi Patrulla o Unidad.',
      'Realizo una lista de las acciones que puedo realizar para cuidar nuestra “Casa Común”.',
    ],
    [
      'Me conecto con la naturaleza a través de actividades creativas como la pintura o la creación de objetos, juguetes, adornos, guirnaldas, etc. con elementos naturales.',
      'Participo de una excursión nocturna con los ojos vendados intentando captar los sonidos, aromas y sensaciones del entorno.',
      'Realizo actividades al aire libre que me permitan conectar con mi cuerpo, tales como excursiones, caminatas, juegos de Kim, etc.',
    ],
  ),

  // =========================================================================
  // HABILIDADES PARA LA VIDA (40 – 53)
  // =========================================================================
  crearCarta(
    40,
    'habilidades-vida',
    'Exploro temas de mi interés con la intención de mejorar cada día.',
    [
      'Realizo un listado de los temas sobre los que me gustaría aprender.',
      'Elijo al menos dos temas de mi lista y me propongo aprender sobre ellos.',
      'Propongo a mi Patrulla o Unidad una descubierta sobre un tema que me interese explorar.',
      'Evalúo mi progresión personal y me planteo nuevas acciones para seguir avanzando.',
    ],
    ['Investigo y aplico técnicas de estudio en los temas que deseo y necesito aprender.'],
    [
      'Desarrollo una especialidad que me interesa.',
      'Desempeño un rol en mi Patrulla de acuerdo con mis intereses al menos por un ciclo de programa.',
    ],
  ),

  crearCarta(
    41,
    'habilidades-vida',
    'Experimento diferentes medios y tecnologías que me ayuden a resolver problemas de la vida cotidiana.',
    [
      'Utilizo herramientas básicas (martillo, serrucho, destornillador, pinza, tenazas, etc.) para construir o reparar elementos de mi casa, de mi Patrulla, mi Unidad o Grupo Scout.',
      'Conozco el funcionamiento de los electrodomésticos y los utilizo para resolver tareas de mi casa.',
      'Utilizo tutoriales para resolver dudas sobre el arreglo o uso de elementos de la vida cotidiana.',
    ],
    [
      'Utilizo juegos en línea o aplicaciones educativas que involucren la resolución de problemas utilizando tecnología (por ejemplo, GPS, brújula digital, etc.).',
      'Utilizo aplicaciones útiles para medir los pasos y las distancias, realizar pronóstico del clima, etc.',
      'Conozco el uso de las estructuras, caballetes, poleas, anclajes, tensores y las aplico en las construcciones de campamento.',
    ],
    [
      'Me desempeño como intendente/a de patrulla al menos por un Ciclo de Programa.',
      'Desarrollo una especialidad o insignia especial relacionada con la tecnología.',
    ],
  ),

  crearCarta(
    42,
    'habilidades-vida',
    'Aplico mi conocimiento y habilidades para resolver los desafíos y oportunidades que se me presentan.',
    [
      'Soy capaz de hacer algunos arreglos en mi casa.',
      'Colaboro en el mantenimiento y arreglo del local de la Unidad y de los materiales de mi Patrulla.',
      'Puedo orientarme utilizando una brújula y un mapa, por indicios y medios naturales (sol, estrellas, vegetación, etc.).',
      'Utilizo mis especialidades para ayudar a otras personas o resolver problemas que se les presentan.',
      'Aplico técnicas de estimación de alturas y de distancia en actividades de mi Patrulla.',
    ],
    [
      'Realizo una previsión del tiempo por indicios naturales o por instrumentos.',
      'Sé cómo realizar arreglos a nuestra carpa de Patrulla ante situaciones imprevistas.',
    ],
  ),

  crearCarta(
    43,
    'habilidades-vida',
    'Comparto mis pasatiempos y especialidades con amigas y amigos, buscando intereses comunes que podamos desarrollar en conjunto.',
    [
      'Participo con mi Patrulla en actividades relacionadas con temas referidos a oficios, trabajos y profesiones.',
      'Coordino con los integrantes de mi Patrulla para desarrollar actividades que nos permitan el logro de al menos una competencia.',
      'Identifico pasatiempos o intereses personales que puedan convertirse en una especialidad.',
    ],
    [
      'Desarrollo, junto a mi Patrulla, una descubierta relacionada a un oficio o profesión que nos interese, reconociendo cuáles son las habilidades y competencias necesarias para poder desarrollarlos.',
      'Ayudo a un integrante de mi Patrulla a desarrollar una especialidad.',
    ],
  ),

  crearCarta(
    44,
    'habilidades-vida',
    'Asumo un rol de manera responsable en los proyectos y/o actividades de mi Patrulla y/o Unidad.',
    [
      'Desempeño diversos roles en mi Patrulla y lo hago con responsabilidad.',
      'Apoyo a los miembros de mi Patrulla que estén asumiendo nuevos roles o responsabilidades, compartiendo mis experiencias y conocimientos.',
      'Coordino una misión de Patrulla realizada en el contexto de un proyecto de la Unidad.',
      'Colaboro en la organización de actividades y reuniones de mi Patrulla.',
      'Busco ideas de actividades y proyectos de Unidad y las propongo a mi Consejo de Patrulla (para ser presentadas en la Asamblea).',
    ],
  ),

  crearCarta(
    45,
    'habilidades-vida',
    'Lidero actividades y proyectos, acompañando y motivando a mis pares a sumarse.',
    [
      'Asumo la responsabilidad de coordinar a mi Patrulla en una misión o actividad que deba realizar: por ejemplo, una excursión o campamento de patrulla.',
      'Propongo ideas de actividades, temas a tratar y soluciones a problemas en mi Consejo de Patrulla.',
      'Comparto habilidades específicas relacionadas con los roles en la Patrulla, ayudando a otros a mejorar sus habilidades y competencias.',
    ],
    ['Diseño y coordino una construcción de campamento con mi Patrulla o Unidad.'],
  ),

  crearCarta(
    46,
    'habilidades-vida',
    'Exploro y experimento con diferentes técnicas y tecnologías para resolver problemas, lograr mis objetivos y descubrir soluciones creativas.',
    [
      'Experimento con técnicas de supervivencia en la naturaleza, como encender fuego sin fósforos, cocina sin utensilios, potabilización de agua, refugios improvisados, etc.',
      'Realizo, junto a mi Patrulla, actividades de orientación y/o exploración, utilizando mapas, croquis y/o brújulas.',
      'Exploro y utilizo distintas aplicaciones para resolver temas de mis excursiones, campamentos y salidas, así como de mi vida cotidiana.',
      'Realizo, junto a mi Patrulla, una exploración por la ciudad utilizando GPS para orientarme por las calles y registro en esta herramienta los lugares más importantes de mi recorrido.',
      'Propongo una solución creativa a un problema o tarea que enfrentamos con la Patrulla o la Unidad.',
      'Construyo una cocina o una ducha solar o alguna otra solución técnica creativa que mejore el bienestar en el campamento.',
    ],
    [
      'Realizo el levantamiento de un croquis topográfico.',
      'Utilizo mapas de transporte público o aplicaciones móviles para ayudarme a navegar por la ciudad y encontrar las rutas más convenientes y eficientes.',
    ],
  ),

  crearCarta(
    47,
    'habilidades-vida',
    'Busco información en diversas fuentes, y evalúo su veracidad y relevancia antes de aplicarla de manera crítica y creativa en diferentes situaciones y contextos.',
    [
      'Realizo búsquedas de información, evaluando su veracidad, formalidad y credibilidad y lo aplico en mis investigaciones.',
      'Investigo temas de mi interés utilizando técnicas de búsqueda de la información.',
      'Indago en diversas fuentes, ideas de actividades para hacer con mi Patrulla y de proyectos para realizar con la Unidad.',
      'Busco información sobre un tema, sobre el que necesitamos información, para una actividad de Patrulla o de Unidad.',
    ],
    ['Desarrollo una especialidad vinculada a la informática y/o a la comunicación.'],
  ),

  crearCarta(
    48,
    'habilidades-vida',
    'Comprendo la importancia de ser responsable y ético en el uso de la tecnología y la información.',
    [
      'Me comunico de manera respetuosa y adecuada con mi Patrulla a través de diferentes medios digitales y analógicos.',
      'Participo, junto a mi Patrulla, de un taller sobre Huella e Identidad Digital.',
      'Identifico y comprendo el daño que puede realizarse desde las redes sociales y el entorno digital.',
      'Me informo sobre los riesgos existentes en las redes y cómo protegerme de ellos.',
    ],
    [
      'Soy promotor/a de buenas prácticas en las redes.',
      'Soy consciente del tiempo que utilizo en el entorno digital y puedo limitarlo para que no me haga daño.',
    ],
    ['Desarrollo una especialidad relacionada con el uso responsable de las redes sociales.'],
  ),

  crearCarta(
    49,
    'habilidades-vida',
    'Administro mis recursos y mi dinero de forma responsable.',
    [
      'Administro el dinero que me brindan, registrando mis gastos en una libreta o aplicación y estableciendo metas de ahorro.',
      'Colaboro en la confección de un presupuesto para una actividad o misión de mi Patrulla.',
      'Realizo un presupuesto para una actividad personal o una compra que deseo realizar y obtengo los recursos necesarios.',
      'Organizo una actividad con mi Patrulla para recaudar los fondos que necesitamos.',
    ],
    ['Me propongo asumir el rol de tesorero en mi Patrulla al menos por un ciclo de programa.'],
  ),

  crearCarta(
    50,
    'habilidades-vida',
    'Organizo mi tiempo en forma adecuada diferenciando mis responsabilidades de mi tiempo libre.',
    [
      'Organizo mis diferentes tareas (estudio, tiempo libre, scouts, deportes, amigos/as, etc.) por medio de una agenda, calendario semanal u aplicación que me ayude a organizar mis tiempos.',
      'Organizo mis tareas otorgándole tiempo y prioridades a cada una.',
      'Le dedico al estudio el tiempo necesario para aprender.',
      'Organizo mi día para tener tiempo libre y de descanso, teniendo al menos 8 horas de sueño por la noche.',
    ],
    ['Investigo y aplico técnicas de estudio y de concentración.'],
  ),

  crearCarta(
    51,
    'habilidades-vida',
    'Enfrento y supero las dificultades que se me presentan y aprendo de la experiencia.',
    [
      'Reviso mi progresión personal, analizando aquellas cosas que hice bien y otras no tanto, y proponiéndome nuevos desafíos.',
      'Celebro mis logros y acepto cuando las cosas no me salen bien para poder mejorarlas.',
      'Afronto los desafíos de manera positiva y constructiva.',
      'En un Consejo de Patrulla evalúo mi desempeño y el de mis compañeras y compañeros en los roles de Patrulla.',
      'Pienso en al menos dos circunstancias en las que superé una situación adversa e identifico cómo lo hice, a quién pedí ayuda, cómo me sentí.',
      'Investigo y comparto la historia o testimonio de al menos tres personajes históricos que superaron dificultades y situaciones adversas.',
    ],
    [
      'Participo en la evaluación de las actividades de patrulla y de Unidad identificando lo que hicimos bien y lo que debemos mejorar.',
      'Participo de un campamento o excursión con los elementos mínimos, durmiendo en refugios improvisados y realizando cocina rústica.',
    ],
  ),

  crearCarta(
    52,
    'habilidades-vida',
    'Desarrollo habilidades para comunicarme claramente con otros; escuchar y valorar sus ideas, trabajando juntos para lograr nuestras metas.',
    [
      'Me animo a hablar en público sobre temas de mi interés, compartiendo mis ideas y puntos de vista con respeto y claridad.',
      'Me intereso por el uso de diferentes tipos de medios de comunicación (radio, plataformas digitales, etc.).',
      'Conozco las claves para lograr una buena comunicación y las aplico en mi patrulla, familia, escuela y otros lugares que frecuento.',
      'Utilizo adecuadamente las redes sociales para compartir nuestras aventuras, exploraciones, actividades de patrulla y proyectos.',
      'Aprendo claves y las utilizo para comunicarme en el desarrollo de actividades.',
      'Puedo utilizar distintos códigos para comunicarme: morse, semáforo.',
    ],
    ['Participo de un JOTA o JOTI.'],
  ),

  crearCarta(
    53,
    'habilidades-vida',
    'Participo de diferentes manifestaciones artísticas en las que expreso mis emociones y sentimientos.',
    [
      'Expreso mis emociones de diversas maneras a través de diferentes propuestas (escribo historias, canto, video, historietas, toco algún instrumento musical, pintura, teatro, danza, etc.).',
      'Realizo canciones y danzas, junto a mi Patrulla y Unidad.',
      'Participo de veladas y fogones, junto a mi Patrulla y mi Unidad.',
      'Propongo ideas y ayudo a preparar representaciones artísticas con mi Patrulla.',
      'Organizo con mi Patrulla una presentación (canción, sketch, danza…) para una velada o fogón de la Unidad.',
      'Expreso mis experiencias y sentimientos en el Libro de Oro de la Patrulla.',
    ],
    [
      'Propongo a mi Patrulla una actividad artística, que permita expresar emociones y sentimientos.',
      'Compongo, junto a mi Patrulla, canciones referidas al Movimiento Scout.',
      'Me propongo realizar alguna actividad personal relacionada con el arte, por ejemplo: aprender a tocar un instrumento musical, pintar, dibujar historietas, cantar, actuar, etc.',
      'Construyo un instrumento musical.',
    ],
    [
      'Desarrollo una especialidad referida al arte.',
      'Desempeño el rol de Responsable de Expresión en mi Patrulla al menos por un ciclo de programa.',
    ],
  ),
];
