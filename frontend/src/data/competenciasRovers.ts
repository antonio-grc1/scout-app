/**
 * Catálogo oficial de Progresión Personal — Rama Rovers (Guía de la Rama Rovers, SAAC Ed. 2023/2024).
 *
 * - 6 pasos de progresión (3 Momentos + 3 Etapas, culminando en la Insignia de Ciudadanía)
 * - 36 Competencias Educativas Terminales organizadas en las 6 Rutas
 * - 5 Campos de Acción Prioritarios para Proyectos Rovers (meta >= 4 de 5)
 * - 6 etapas del Proyecto Rover y 4 iniciativas del Marco Mundo Mejor
 */

export type RutaRoverId =
  | 'corporalidad'
  | 'creatividad'
  | 'afectividad'
  | 'caracter'
  | 'sociabilidad'
  | 'espiritualidad';

export type EtapaRoverId =
  | 'AMBIENTACION'
  | 'ENCUENTRO'
  | 'COMPROMISO'
  | 'REFLEXION_RUTA'
  | 'PROYECCION'
  | 'PARTIDA';

export interface PasoProgresionRover {
  readonly id: EtapaRoverId;
  readonly orden: number;
  readonly tipo: 'MOMENTO' | 'ETAPA';
  readonly nombre: string;
  readonly duracion: string;
  readonly simbolo: string;
  readonly indicadores: readonly string[];
}

export interface CompetenciaTerminalRover {
  readonly codigo: string;
  readonly texto: string;
}

export interface ConfigRutaRover {
  readonly id: RutaRoverId;
  readonly nombre: string;
  readonly area: string;
  readonly descripcion: string;
  readonly primario: string;
  readonly chipActiva: string;
  readonly competencias: readonly CompetenciaTerminalRover[];
}

export const IDEA_FUERZA_ROVERS = "Construyo un proyecto para mi vida, con compromiso y solidaridad";

export const PASOS_PROGRESION_ROVER: readonly PasoProgresionRover[] = [
  {
    "id": "AMBIENTACION",
    "orden": 1,
    "tipo": "MOMENTO",
    "nombre": "Momento de Ambientación",
    "duracion": "3 a 4 meses aprox.",
    "simbolo": "Culmina con la presentación del primer Plan Personal (habilita el Compromiso Rover cuando el joven lo decida).",
    "indicadores": [
      "Participa regularmente de las reuniones, actividades y proyectos que se realicen en la Comunidad Rover.",
      "Se integra a la Comunidad Rover.",
      "Desarrolla un vínculo de confianza con el equipo de educadores scouts.",
      "Conoce y adhiere a las normas de convivencia expresadas en la Carta de Comunidad.",
      "Conoce los valores propuestos por el Movimiento Scout (en caso de venir de fuera del Movimiento).",
      "Diseña su primer Plan Personal."
    ]
  },
  {
    "id": "ENCUENTRO",
    "orden": 2,
    "tipo": "ETAPA",
    "nombre": "Etapa de Encuentro",
    "duracion": "9 a 12 meses aprox.",
    "simbolo": "Insignia Encuentro (se entrega al comenzar la etapa).",
    "indicadores": [
      "Participa o desarrolla al menos un Proyecto Rover vinculado al campo de acción prioritario \"Solidaridad\".",
      "Participa al menos de una descubierta.",
      "Trabaja en su Plan Personal, se perciben avances, lo evalúa y renueva.",
      "Se informa sobre sus Derechos Asociativos."
    ]
  },
  {
    "id": "COMPROMISO",
    "orden": 3,
    "tipo": "ETAPA",
    "nombre": "Etapa de Compromiso",
    "duracion": "9 a 12 meses aprox.",
    "simbolo": "Insignia Compromiso (se entrega al comenzar la etapa).",
    "indicadores": [
      "Participa o desarrolla al menos un Proyecto Rover vinculado al campo de acción prioritario \"Trabajo\".",
      "Participa al menos de una descubierta.",
      "Trabaja en su Plan Personal, se perciben avances significativos, lo evalúa y renueva.",
      "Realiza al menos una acción de tutoría."
    ]
  },
  {
    "id": "REFLEXION_RUTA",
    "orden": 4,
    "tipo": "MOMENTO",
    "nombre": "Momento de Reflexión de la Ruta",
    "duracion": "Una jornada / campamento en soledad al aire libre.",
    "simbolo": "Balance previo a iniciar la Etapa de Proyección.",
    "indicadores": [
      "Revisa su trayecto en la Comunidad Rover hasta el momento.",
      "Reformula su Plan Personal.",
      "Se prepara para transitar el último tramo de su recorrido por la rama antes de la partida."
    ]
  },
  {
    "id": "PROYECCION",
    "orden": 5,
    "tipo": "ETAPA",
    "nombre": "Etapa de Proyección",
    "duracion": "9 a 12 meses aprox.",
    "simbolo": "Insignia de Proyección (se entrega al comenzar la etapa).",
    "indicadores": [
      "Lidera al menos un Proyecto Rover vinculado a un campo de acción prioritario.",
      "Participa al menos de un Proyecto Rover en el campo de acción prioritario \"Viaje\".",
      "Participa al menos de una descubierta.",
      "Genera ideas para futuros Proyectos y Descubiertas.",
      "Actúa como tutor/a de otros niños, niñas, adolescentes o jóvenes.",
      "Continúa trabajando en su Plan Personal, se perciben avances y se prepara para su partida."
    ]
  },
  {
    "id": "PARTIDA",
    "orden": 6,
    "tipo": "MOMENTO",
    "nombre": "Momento de Partida",
    "duracion": "Mientras transita los 22 años (nunca más allá de esa edad).",
    "simbolo": "Insignia de Ciudadanía (escarapela con Sol de Mayo).",
    "indicadores": [
      "Ha participado en Proyectos Rovers relevantes en al menos 4 de los 5 campos de acción prioritarios (Solidaridad, Naturaleza, Viaje, Trabajo y Cultura).",
      "Incorporó el hábito de proyectar su futuro (Plan Personal).",
      "Ha manifestado su deseo de realizar la partida."
    ]
  }
];

export const RUTAS_ROVER: readonly ConfigRutaRover[] = [
  {
    "id": "corporalidad",
    "nombre": "Ruta de la corporalidad",
    "area": "Corporalidad",
    "descripcion": "El cuidado propio y de los demás desde una perspectiva integral (biopsicosocial) en un ambiente sano y equilibrado.",
    "primario": "#0284C7",
    "chipActiva": "bg-sky-600 text-white border-sky-600",
    "competencias": [
      {
        "codigo": "corp-01",
        "texto": "Sostengo y promuevo hábitos de higiene y alimentación saludables."
      },
      {
        "codigo": "corp-02",
        "texto": "Disfruto y participo de las actividades recreativas, lúdicas, físicas y deportivas, buscando mi bienestar integral."
      },
      {
        "codigo": "corp-03",
        "texto": "Organizo y administro el tiempo y los recursos disponibles para alcanzar mis metas."
      },
      {
        "codigo": "corp-04",
        "texto": "Disfruto de las oportunidades y experiencias que brinda la vida en la naturaleza."
      },
      {
        "codigo": "corp-05",
        "texto": "Evalúo situaciones y busco evitar conductas que me expongan a peligros a mí o a otras personas."
      }
    ]
  },
  {
    "id": "creatividad",
    "nombre": "Ruta de la creatividad",
    "area": "Creatividad",
    "descripcion": "Desarrollo del pensamiento crítico, la capacidad de búsqueda, selección y validación de la información. La exploración y definición de la vocación.",
    "primario": "#D97706",
    "chipActiva": "bg-amber-600 text-white border-amber-600",
    "competencias": [
      {
        "codigo": "crea-01",
        "texto": "Exploro mis intereses vocacionales, descubro mis posibilidades y elijo en consecuencia."
      },
      {
        "codigo": "crea-02",
        "texto": "Aplico técnicas y tecnologías de la información disponibles en la vida cotidiana."
      },
      {
        "codigo": "crea-03",
        "texto": "Busco y evalúo el valor de diversas fuentes de información (académicas, científicas, artísticas, populares, empíricas, ancestrales, etc.) y las aplico de manera crítica y creativa en función de la necesidad y los contextos."
      },
      {
        "codigo": "crea-04",
        "texto": "Me posiciono crítica y responsablemente ante los mensajes que los medios de comunicación y redes sociales instalan sobre el cuerpo humano y sus estereotipos."
      }
    ]
  },
  {
    "id": "afectividad",
    "nombre": "Ruta de la afectividad",
    "area": "Afectividad",
    "descripcion": "Incluir (integrar) a todas las personas sin distinción, en igualdad de oportunidades, valorando y promoviendo la heterogeneidad como riqueza fundamental de las comunidades. Madurez emocional. Resolución pacífica del conflicto. Cuestionamiento de los estereotipos.",
    "primario": "#E11D48",
    "chipActiva": "bg-rose-600 text-white border-rose-600",
    "competencias": [
      {
        "codigo": "afec-01",
        "texto": "Contribuyo pacíficamente a la resolución de conflictos evitando toda forma de intolerancia y violencia, promoviendo la paz."
      },
      {
        "codigo": "afec-02",
        "texto": "Me comunico de manera asertiva y comprensible utilizando diferentes formatos y medios con una mirada inclusiva."
      },
      {
        "codigo": "afec-03",
        "texto": "Tomo consciencia de mis emociones y las expreso comprendiendo cómo impactan en mí y en mi entorno."
      },
      {
        "codigo": "afec-04",
        "texto": "Reconozco, acepto y valoro mi cuerpo y el de los demás en su integralidad."
      },
      {
        "codigo": "afec-05",
        "texto": "Vivo mi sexualidad de manera plena y consciente cuidando mis relaciones sexoafectivas de manera sana y segura."
      },
      {
        "codigo": "afec-06",
        "texto": "Analizo y cuestiono actitudes y estereotipos culturales entendiendo cómo estas pueden perpetuar la discriminación y exclusión."
      }
    ]
  },
  {
    "id": "caracter",
    "nombre": "Ruta del carácter",
    "area": "Carácter",
    "descripcion": "Construcción de un proyecto de vida en base a una escala de valores. Resiliencia y superación personal.",
    "primario": "#DC2626",
    "chipActiva": "bg-red-600 text-white border-red-600",
    "competencias": [
      {
        "codigo": "cara-01",
        "texto": "Me responsabilizo por mi desarrollo personal, esforzándome por superarme constantemente."
      },
      {
        "codigo": "cara-02",
        "texto": "Desarrollo habilidades para el mundo laboral."
      },
      {
        "codigo": "cara-03",
        "texto": "Tomo decisiones económicas (y financieras) que acompañen mi proyecto de vida de manera consciente y responsable."
      },
      {
        "codigo": "cara-04",
        "texto": "Actúo de manera resiliente ante las dificultades, buscando la superación personal y colectiva."
      }
    ]
  },
  {
    "id": "sociabilidad",
    "nombre": "Ruta de la sociabilidad",
    "area": "Sociabilidad",
    "descripcion": "Responsabilidad ambiental y sostenibilidad. Construcción de una ciudadanía democrática. Valoración de la diversidad y la inclusión. Defensa de los derechos humanos. Capacidad de percibir las necesidades sociales involucrándose de forma activa, responsable, comprometida y solidaria ante ellas. Valoración de la identidad.",
    "primario": "#16A34A",
    "chipActiva": "bg-emerald-600 text-white border-emerald-600",
    "competencias": [
      {
        "codigo": "soci-01",
        "texto": "Valoro mi identidad y promuevo la herencia cultural, rescatando los saberes ancestrales de mi comunidad y de mi país."
      },
      {
        "codigo": "soci-02",
        "texto": "Promuevo y defiendo los Derechos Humanos."
      },
      {
        "codigo": "soci-03",
        "texto": "Ejercito plena y responsablemente mis derechos como ciudadano/a en todos los ámbitos de desarrollo con una mirada crítica de la realidad."
      },
      {
        "codigo": "soci-04",
        "texto": "Defiendo y promuevo el respeto a las reglas de la democracia, aportando a su construcción a partir de una mirada crítica de la realidad."
      },
      {
        "codigo": "soci-05",
        "texto": "Miro al mundo desde una perspectiva de derechos, viviendo y promoviendo colectivamente una experiencia integral, igualitaria y segura."
      },
      {
        "codigo": "soci-06",
        "texto": "Valoro la diversidad y promuevo la inclusión en todos los ámbitos en los que me desempeño."
      },
      {
        "codigo": "soci-07",
        "texto": "Me involucro, planifico y desarrollo acciones comunitarias que sean sostenibles y tengan un impacto socioambiental positivo."
      },
      {
        "codigo": "soci-08",
        "texto": "Valoro y promuevo la solidaridad, la empatía y el compromiso social como formas esenciales de vivir junto a las demás personas."
      },
      {
        "codigo": "soci-09",
        "texto": "Indago en las causas y consecuencias de las injusticias, desigualdades y problemáticas sociales, actuando comprometida y coherentemente para la construcción de una sociedad cada vez más justa, equitativa e igualitaria."
      },
      {
        "codigo": "soci-10",
        "texto": "Consumo y produzco de manera sostenible y sustentable."
      },
      {
        "codigo": "soci-11",
        "texto": "Desarrollo acciones de preservación y protección ambiental a partir de una conciencia crítica y responsable de las causas y consecuencias del impacto ambiental."
      },
      {
        "codigo": "soci-12",
        "texto": "Reconozco la interdependencia entre las personas y todas las especies desarrollando el cuidado de la madre tierra."
      },
      {
        "codigo": "soci-13",
        "texto": "Reconozco que la Tierra es nuestra casa común y promuevo la armonía con la naturaleza, a favor de un equilibrio justo entre las necesidades económicas, sociales y ambientales de las generaciones actuales y futuras."
      }
    ]
  },
  {
    "id": "espiritualidad",
    "nombre": "Ruta de la espiritualidad",
    "area": "Espiritualidad",
    "descripcion": "Indagar sobre el sentido espiritual de la vida. Darse la oportunidad de explorar una realidad espiritual, coherencia entre los principios espirituales que sustenta y las acciones en la vida cotidiana, apertura al diálogo y la promoción del entendimiento entre personas de distintas opciones espirituales.",
    "primario": "#7C3AED",
    "chipActiva": "bg-violet-600 text-white border-violet-600",
    "competencias": [
      {
        "codigo": "espi-01",
        "texto": "Me cuestiono sobre las grandes preguntas que dan sentido a la existencia."
      },
      {
        "codigo": "espi-02",
        "texto": "Promuevo el diálogo y el entendimiento más allá de las creencias personales."
      },
      {
        "codigo": "espi-03",
        "texto": "Asumo un estilo de vida en coherencia con mis creencias y valores."
      },
      {
        "codigo": "espi-04",
        "texto": "Valoro la naturaleza como una oportunidad de conexión conmigo mismo y con lo trascendente."
      }
    ]
  }
];

export const RUTAS_ROVER_MAP: Readonly<Record<RutaRoverId, ConfigRutaRover>> = Object.fromEntries(
  RUTAS_ROVER.map((r) => [r.id, r]),
) as Record<RutaRoverId, ConfigRutaRover>;

export const CAMPOS_ACCION_ROVERS = [
  { id: 'SOLIDARIDAD', nombre: 'Solidaridad', color: '#E11D48', descripcion: 'Compromiso comunitario, derechos y servicio transformador.' },
  { id: 'NATURALEZA', nombre: 'Naturaleza', color: '#16A34A', descripcion: 'Vida al aire libre, sostenibilidad y cuidado de la casa común.' },
  { id: 'VIAJE', nombre: 'Viaje', color: '#0284C7', descripcion: 'Expediciones, intercambio cultural y autonomía en ruta.' },
  { id: 'TRABAJO', nombre: 'Trabajo', color: '#D97706', descripcion: 'Vocación, oficio, formación laboral y economía responsable.' },
  { id: 'CULTURA', nombre: 'Cultura', color: '#9333EA', descripcion: 'Arte, patrimonio, comunicación e identidad comunitaria.' },
] as const;

export const ETAPAS_PROYECTO_CATALOGO = [
  { id: 'SONAR', nombre: 'Soñar' },
  { id: 'ELEGIR', nombre: 'Elegir' },
  { id: 'ORGANIZAR', nombre: 'Organizar' },
  { id: 'REALIZAR', nombre: 'Realizar' },
  { id: 'EVALUAR', nombre: 'Evaluar' },
  { id: 'CELEBRAR', nombre: 'Celebrar' },
] as const;

export const MARCO_MUNDO_MEJOR = [
  'Reconocimiento Scouts del Mundo',
  'Mensajeros de la Paz',
  'Diálogo para la Paz',
  'Tribu Tierra',
] as const;
