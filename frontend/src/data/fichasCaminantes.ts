/**
 * Catálogo completo en código de las 49 Fichas — Rama Caminantes (Scouts de Argentina, APJ).
 *
 * Distribución por áreas de desarrollo:
 * - Salud y bienestar:        Fichas 01 a 14 (14)
 * - Paz y Desarrollo:         Fichas 15 a 28 (14)
 * - Ambiente:                 Fichas 29 a 35 (7)
 * - Habilidades para la vida: Fichas 36 a 49 (14)
 */
import type { AreaCartaScoutId } from './cartasExploracionScout';

export interface AccionSugeridaFicha {
  readonly codigo: string;
  readonly tipo: 'sugerida';
  readonly texto: string;
}

export interface FichaCaminante {
  readonly numero: number;
  readonly area: AreaCartaScoutId;
  readonly competencia: string;
  readonly desafios: readonly AccionSugeridaFicha[];
  readonly preguntasOrientadoras: readonly string[];
  readonly textoReflexivo?: string;
}

export const CUATRO_ELEMENTOS_CAMINANTES = [
  { id: 'TIERRA', nombre: 'Tierra', rumbo: 'Sur', color: '#2E7D32', descripcion: 'Vínculo con las raíces, el entorno y la construcción concreta.' },
  { id: 'AGUA', nombre: 'Agua', rumbo: 'Este', color: '#0288D1', descripcion: 'Fluidez, emociones, escucha y adaptación en el camino.' },
  { id: 'FUEGO', nombre: 'Fuego', rumbo: 'Norte', color: '#C62828', descripcion: 'Energía, compromiso, servicio y transformación.' },
  { id: 'AIRE', nombre: 'Aire', rumbo: 'Oeste', color: '#5E35B1', descripcion: 'Libertad, proyección, ideas y mirada hacia el futuro.' },
] as const;

export const CAMPOS_ACCION_CAMINANTES = [
  { id: 'SOLIDARIDAD', nombre: 'Solidaridad', color: '#E11D48', descripcion: 'Compromiso social, empatía y acción comunitaria.' },
  { id: 'NATURALEZA', nombre: 'Naturaleza', color: '#16A34A', descripcion: 'Aire libre, buen vivir y responsabilidad ambiental.' },
  { id: 'VIAJE_AVENTURA', nombre: 'Viaje y Aventura', color: '#0284C7', descripcion: 'Explorar nuevos caminos, autonomía y superación.' },
  { id: 'ARTE_CULTURA', nombre: 'Arte y Cultura', color: '#9333EA', descripcion: 'Expresión artística, comunicación e identidad cultural.' },
  { id: 'VOCACION', nombre: 'Vocación', color: '#D97706', descripcion: 'Orientación educativa, mundo del trabajo y espíritu emprendedor.' },
] as const;

export const PASOS_USO_FICHAS_CAMINANTES = [
  {
    numero: 1,
    titulo: 'Autodiagnóstico',
    texto: 'Revisá las 49 fichas en las 4 áreas y pensá en tus intereses, inquietudes y desafíos personales.',
  },
  {
    numero: 2,
    titulo: 'Elegí 12 a 14 fichas',
    texto: 'Armá tu Diario de Marcha eligiendo ~25% de las competencias equilibradas en las 4 áreas para tu etapa.',
  },
  {
    numero: 3,
    titulo: 'Elegí tu Elemento',
    texto: 'En Caminantes vos elegís con cuál de los 4 Elementos (Tierra, Agua, Fuego o Aire) querés transitar cada etapa.',
  },
  {
    numero: 4,
    titulo: 'Proponé tus acciones',
    texto: 'Usá las acciones sugeridas como guía y sumá tus propias metas en el bloque "Propongo estas acciones..." del dorso.',
  },
  {
    numero: 5,
    titulo: 'Reflexioná y renová',
    texto: 'Al cierre del ciclo revisá tu Diario de Marcha con tu equipo y educadores; recordá que prima tu autoevaluación.',
  },
] as const;

export const PREGUNTAS_REVISION_CAMINANTES = [
  '¿Qué cosas aprendí en este ciclo?',
  '¿Qué acciones realicé para lograr aprenderlas?',
  '¿Qué estrategias puse en juego?',
  '¿Qué dificultades experimenté y cómo las superé?',
  '¿Qué ayudas recibí?',
  '¿Cómo me sentí en el proceso?',
  '¿Qué cosas deseo o me interesa aprender a futuro?',
] as const;

export const TOTAL_FICHAS_CAMINANTES = 49;

export const FICHAS_CAMINANTES: readonly FichaCaminante[] = [
  {
    "numero": 1,
    "area": "salud-bienestar",
    "competencia": "Adopto y promuevo hábitos de alimentación e higiene saludables.",
    "desafios": [
      {
        "codigo": "01-s1",
        "tipo": "sugerida",
        "texto": "Mantengo el ambiente limpio y ordenado, en mi hogar, en mi espacio de reunión con el equipo, en mis actividades al aire libre y en todos los entornos donde habito."
      },
      {
        "codigo": "01-s2",
        "tipo": "sugerida",
        "texto": "Sostengo una alimentación equilibrada que incluya variedad de alimentos con recetas saludables y evito saltearme comidas."
      },
      {
        "codigo": "01-s3",
        "tipo": "sugerida",
        "texto": "Leo las etiquetas de los alimentos y tomo decisiones informadas consultando fuentes validadas sobre los productos que consumo para evitar enfermedades y fomentar la salud."
      },
      {
        "codigo": "01-s4",
        "tipo": "sugerida",
        "texto": "Organizo un menú para un campamento para mi equipo o Comunidad Caminante, considerando aspectos tales como: una dieta equilibrada y acorde a las actividades, la época del año y el costo de los ingredientes."
      },
      {
        "codigo": "01-s5",
        "tipo": "sugerida",
        "texto": "Asumo la responsabilidad de la cocina en un campamento, investigando recetas y adecuándolas a los gustos o restricciones alimenticias de mi equipo."
      },
      {
        "codigo": "01-s6",
        "tipo": "sugerida",
        "texto": "Tengo hábitos de higiene personal diaria."
      },
      {
        "codigo": "01-s7",
        "tipo": "sugerida",
        "texto": "Colaboro en mi hogar en la preparación de comidas para mi familia."
      },
      {
        "codigo": "01-s8",
        "tipo": "sugerida",
        "texto": "Identifico aquellos hábitos que pueden afectar negativamente mi salud y los evito."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué debe importarme lo que como? ¿Cuáles son los beneficios de mantener una alimentación equilibrada?",
      "¿Cuál es la importancia de aprender a cocinar? ¿Quién puede ayudarme en esto?",
      "¿Tengo hábitos que pueden afectar negativamente a mi salud? ¿Qué cambios, aunque sean pequeños, puedo hacer en mi rutina diaria para mejorar mis hábitos de alimentación e higiene? ¿Deseo cambiarlos? ¿Puedo cambiarlos?",
      "¿Por qué es importante la higiene personal y la de los lugares en donde habito?"
    ]
  },
  {
    "numero": 2,
    "area": "salud-bienestar",
    "competencia": "Expreso mis emociones entendiendo cómo me afectan a mí e influyen en mi entorno.",
    "desafios": [
      {
        "codigo": "02-s1",
        "tipo": "sugerida",
        "texto": "Busco actividades saludables y recreativas donde canalizar las emociones (a través del arte, música, deporte y cultura) para compartir con mi comunidad."
      },
      {
        "codigo": "02-s2",
        "tipo": "sugerida",
        "texto": "Escucho activamente a las demás personas, validando sus sentimientos, evitando juzgar o minimizar sus experiencias emocionales."
      },
      {
        "codigo": "02-s3",
        "tipo": "sugerida",
        "texto": "Promuevo la comunicación abierta y honesta en las relaciones personales de los entornos en los que participo, creando un ambiente seguro para expresar emociones."
      },
      {
        "codigo": "02-s4",
        "tipo": "sugerida",
        "texto": "En caso de necesitarlo, busco ayuda en mis educadoras, educadores, familia, amistades y profesionales."
      },
      {
        "codigo": "02-s5",
        "tipo": "sugerida",
        "texto": "Practico técnicas de relajación, como la respiración profunda y la meditación, para gestionar el estrés y las emociones intensas."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué actividades recreativas realizo en las que siento que puedo expresar y canalizar mis emociones?",
      "¿Busco ayuda cuando la necesito? ¿A quiénes recurro cuando necesito ayuda?",
      "¿Puedo expresar lo que siento y creo con miembros de mi equipo y de mi Comunidad Caminante? ¿Qué ayuda necesito para poder hacerlo? ¿De quién o quiénes?",
      "¿Qué hago cuando siento mucha presión o estrés? ¿Tengo alguna técnica o estrategia?"
    ]
  },
  {
    "numero": 3,
    "area": "salud-bienestar",
    "competencia": "Adopto una mirada crítica sobre las imágenes y mensajes que los medios de comunicación y las redes sociales nos muestran acerca de los cuerpos y las apariencias.",
    "desafios": [
      {
        "codigo": "03-s1",
        "tipo": "sugerida",
        "texto": "Reflexiono sobre mis propias creencias y percepciones sobre los cuerpos y las apariencias."
      },
      {
        "codigo": "03-s2",
        "tipo": "sugerida",
        "texto": "Identifico cuando tengo baja autoestima, buscando y generando espacios de apoyo."
      },
      {
        "codigo": "03-s3",
        "tipo": "sugerida",
        "texto": "Realizo una campaña en redes contra estereotipos o sobre el amor propio y cuidado del cuerpo."
      },
      {
        "codigo": "03-s4",
        "tipo": "sugerida",
        "texto": "Converso con mis amistades sobre el tipo de imágenes, fotos y contenidos que publicamos y compartimos en nuestras propias redes sociales."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles son los estereotipos de belleza de los medios de comunicación? ¿Por qué creo que existen esos estereotipos?",
      "¿En quién busco apoyo cuando siento que tengo baja la autoestima? ¿Qué cosas hago cuando me pasa eso? ¿Cómo puedo ayudar a otras personas?",
      "¿Por qué no está bien hablar de los cuerpos de las otras personas?",
      "¿Qué actividades puedo hacer con mi equipo o comunidad relacionadas con estos temas?"
    ]
  },
  {
    "numero": 4,
    "area": "salud-bienestar",
    "competencia": "Acepto mi cuerpo tal y como es, sin compararlo con el de las demás personas, entendiendo que es único y valioso.",
    "desafios": [
      {
        "codigo": "04-s1",
        "tipo": "sugerida",
        "texto": "Identifico las cualidades de mi cuerpo, aprendiendo a ser amable conmigo mismo/a, celebrando mis logros y trabajando en lo que quiero mejorar."
      },
      {
        "codigo": "04-s2",
        "tipo": "sugerida",
        "texto": "Junto a mi equipo organizo charlas sobre cómo nos influyen las distintas ideas respecto a los cuerpos y cómo afectan nuestra autoestima."
      },
      {
        "codigo": "04-s3",
        "tipo": "sugerida",
        "texto": "Participo en una actividad en la que identificamos imágenes y mensajes sobre los cuerpos y las apariencias en los medios de comunicación."
      },
      {
        "codigo": "04-s4",
        "tipo": "sugerida",
        "texto": "Organizo un juego o actividad para hablar sobre el valor del cuerpo: ¿Qué puede hacer mi cuerpo? ¿Qué no puede? ¿Cómo aprendimos a compensar la falta de ese sentido o habilidad motriz?"
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles son las principales cualidades de mi cuerpo? ¿Celebro cuando logro objetivos personales relacionados al deporte, actividad física o rendimiento?",
      "¿Por qué creo que los comentarios sobre el cuerpo o sobre la apariencia de las otras personas pueden afectarlas?",
      "¿Qué no puede hacer mi cuerpo? ¿Cómo aprendí a compensar la falta de ese sentido o habilidad motriz?",
      "¿Conozco qué es la belleza hegemónica? ¿Qué pienso de esas ideas?"
    ]
  },
  {
    "numero": 5,
    "area": "salud-bienestar",
    "competencia": "Respeto y promuevo el respeto sobre la diversidad de identidades y géneros, sin prejuicios ni discriminación.",
    "desafios": [
      {
        "codigo": "05-s1",
        "tipo": "sugerida",
        "texto": "Me informo y realizo una charla o debate con mi comunidad sobre identidad de género y diversidades."
      },
      {
        "codigo": "05-s2",
        "tipo": "sugerida",
        "texto": "Intervengo en situaciones donde alguien sufre discriminación."
      },
      {
        "codigo": "05-s3",
        "tipo": "sugerida",
        "texto": "Participo de acciones, descubiertas o proyectos en donde se promueve el respeto por la diversidad de identidades y géneros."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué significan los conceptos: sexo, género, identidad, orientación y diversidad? ¿Con quién puedo corroborar la información con la que cuento? ¿Quién puede brindarme información correcta sobre estos conceptos?",
      "¿Presencié alguna situación en la que alguien sufre discriminación a causa de la identidad de género? ¿Cómo me sentí al respecto? ¿Qué acciones tomé en ese momento?",
      "¿Sufro o sufrí algún tipo de discriminación? ¿Por qué pienso que suceden estas cosas?",
      "¿Qué acciones, proyectos o descubiertas relacionadas con estos temas puedo realizar con mi equipo o mi comunidad?"
    ]
  },
  {
    "numero": 6,
    "area": "salud-bienestar",
    "competencia": "Comprendo que mi sexualidad es una parte importante de mi vida individual y junto a otras personas.",
    "desafios": [
      {
        "codigo": "06-s1",
        "tipo": "sugerida",
        "texto": "Exploro y conozco mi cuerpo, mis preferencias, placeres y lo que me satisface."
      },
      {
        "codigo": "06-s2",
        "tipo": "sugerida",
        "texto": "Acepto mi sexualidad como una parte natural y válida de mí."
      },
      {
        "codigo": "06-s3",
        "tipo": "sugerida",
        "texto": "No presupongo la sexualidad de las personas."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué temas sobre sexualidad me interesan o me preocupan? ¿A quién recurro para buscar información?",
      "¿Qué significa aceptar mi sexualidad? ¿Cuáles fueron mis experiencias y creencias sobre la sexualidad hasta el momento? ¿Cuáles son los aspectos positivos y desafíos de explorar y comprender mi propia sexualidad?",
      "¿Por qué no hay que presuponer la sexualidad de las personas?"
    ]
  },
  {
    "numero": 7,
    "area": "salud-bienestar",
    "competencia": "Me informo y tomo decisiones responsables sobre mi salud sexual, cuidando de mí y de las demás personas, para disfrutar de relaciones sanas y seguras.",
    "desafios": [
      {
        "codigo": "07-s1",
        "tipo": "sugerida",
        "texto": "Junto a mi equipo, participamos de un taller de educación sexual integral (ESI) con un especialista."
      },
      {
        "codigo": "07-s2",
        "tipo": "sugerida",
        "texto": "Actualizo frecuentemente mi información sobre métodos anticonceptivos y sobre prevención de enfermedades de transmisión sexual (ETS) y soy consciente sobre dónde conseguir materiales y recursos."
      },
      {
        "codigo": "07-s3",
        "tipo": "sugerida",
        "texto": "Utilizo las herramientas necesarias (buzones anónimos, juegos, aplicaciones y actividades) para hablar de los temas que nos incomoden o nos den vergüenza de tratar en la comunidad."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué información tengo sobre métodos anticonceptivos y sobre prevención de enfermedades de transmisión sexual? ¿Estoy seguro/a de que es información confiable y no solo mitos y tradiciones?",
      "¿De dónde obtengo información confiable sobre estos temas? ¿A quién puedo recurrir?",
      "¿Puedo hablar de estos temas en mi equipo y Comunidad Caminante? Si no es así, y tenemos inconvenientes para hablarlos: ¿Qué cosas puedo hacer o proponer para que suceda?",
      "¿Qué pasos puedo tomar para promover la salud sexual y el bienestar en mi vida y en la vida de aquellos que me rodean?"
    ]
  },
  {
    "numero": 8,
    "area": "salud-bienestar",
    "competencia": "Valoro el diálogo y respeto mutuo para mantener relaciones de confianza y afecto.",
    "desafios": [
      {
        "codigo": "08-s1",
        "tipo": "sugerida",
        "texto": "Fomento el diálogo y escucha activa con mis afectos, expresando mis pensamientos, gustos, emociones y límites."
      },
      {
        "codigo": "08-s2",
        "tipo": "sugerida",
        "texto": "Aprendo y comparto: No es no."
      },
      {
        "codigo": "08-s3",
        "tipo": "sugerida",
        "texto": "Mantengo relaciones responsables afectivamente."
      },
      {
        "codigo": "08-s4",
        "tipo": "sugerida",
        "texto": "Busco una relación de comprensión y afecto con mi familia, promoviendo una actitud de diálogo."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo es mi relación con mi familia? ¿Deseo mejorar la relación? ¿Qué debería hacer?",
      "¿Escuché hablar del \"No es no\"? ¿Qué comprendo de ello?",
      "¿Puedo dialogar con las personas que quiero, expresando mis emociones, lo que siento y lo que me gusta? ¿Qué puedo hacer para que esto suceda? ¿A quién puedo acudir?",
      "¿Sé de qué se trata la escucha activa?"
    ]
  },
  {
    "numero": 9,
    "area": "salud-bienestar",
    "competencia": "Sé a dónde recurrir para proteger mis derechos sexuales y reproductivos obteniendo los recursos necesarios para vivir mi sexualidad con responsabilidad.",
    "desafios": [
      {
        "codigo": "09-s1",
        "tipo": "sugerida",
        "texto": "Realizo una descubierta sobre las instituciones de promoción y defensa de los derechos sobre salud sexual."
      },
      {
        "codigo": "09-s2",
        "tipo": "sugerida",
        "texto": "Consulto a profesionales sobre el desarrollo de mi sexualidad y comparto información referida al acceso a la salud."
      },
      {
        "codigo": "09-s3",
        "tipo": "sugerida",
        "texto": "Me informo sobre las implicancias del embarazo adolescente."
      }
    ],
    "preguntasOrientadoras": [
      "¿Sé cuáles son mis derechos sexuales y reproductivos? ¿Por qué es importante conocerlos?",
      "¿A quién puedo recurrir para proteger mis derechos sexuales y reproductivos?",
      "¿Me propuse hacer una consulta profesional relacionada con mi desarrollo sexual?",
      "¿Qué actividades puedo hacer con mi equipo o Comunidad para mejorar mi información sobre estos temas?"
    ]
  },
  {
    "numero": 10,
    "area": "salud-bienestar",
    "competencia": "Me involucro en actividades físicas y deportivas como parte fundamental de mi bienestar, explorando mi potencial y desafiándome a mí mismo/a.",
    "desafios": [
      {
        "codigo": "10-s1",
        "tipo": "sugerida",
        "texto": "Exploro mi interés por los deportes y actividades físicas, practicándolas regularmente."
      },
      {
        "codigo": "10-s2",
        "tipo": "sugerida",
        "texto": "Establezco objetivos relacionados a la actividad física o al deporte y registro los progresos, valorando el proceso y planificando cómo superarme."
      },
      {
        "codigo": "10-s3",
        "tipo": "sugerida",
        "texto": "Acepto y comprendo los cambios físicos que suceden en mi cuerpo."
      },
      {
        "codigo": "10-s4",
        "tipo": "sugerida",
        "texto": "No sobreexijo a mi cuerpo. Armo rutinas y planificación de ejercicios de manera consciente con apoyo de especialistas o profesionales."
      },
      {
        "codigo": "10-s5",
        "tipo": "sugerida",
        "texto": "Reconozco y desarrollo mis capacidades físicas (fuerza, velocidad, resistencia, flexibilidad, ritmo, equilibrio)."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué deportes o actividad física me interesan?",
      "¿Qué aspectos de mi rendimiento físico o deportivo deseo mejorar? ¿Qué objetivos me propongo al respecto? ¿Qué cosas debería hacer para alcanzar esos objetivos? ¿Necesito ayuda para esto? ¿A quién puedo recurrir?",
      "¿Qué actividades físicas o deportivas puedo realizar con mi equipo o Comunidad?"
    ]
  },
  {
    "numero": 11,
    "area": "salud-bienestar",
    "competencia": "Comparto actividades recreativas, deportivas y lúdicas, fomentando mi desarrollo social y emocional junto a mis amistades.",
    "desafios": [
      {
        "codigo": "11-s1",
        "tipo": "sugerida",
        "texto": "Genero y mantengo amistades."
      },
      {
        "codigo": "11-s2",
        "tipo": "sugerida",
        "texto": "Organizo un rally caminante con mi equipo o comunidad."
      },
      {
        "codigo": "11-s3",
        "tipo": "sugerida",
        "texto": "Propongo actividades lúdicas y deportivas para realizar junto a mi equipo o comunidad. Busco desafíos o aprendizajes para llevar adelante (por ejemplo, que todo mi equipo sepa nadar)."
      },
      {
        "codigo": "11-s4",
        "tipo": "sugerida",
        "texto": "Invito a mis amigas y amigos a participar de un día de juegos con la comunidad."
      },
      {
        "codigo": "11-s5",
        "tipo": "sugerida",
        "texto": "Realizo una tutoría referida a un deporte, juego o actividad recreativa de mi conocimiento. Por ejemplo: enseño juegos o deportes a la Manada o la Unidad Scout."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo es mi grupo de amigos y amigas? ¿En qué actividades puedo participar para desarrollar nuevas amistades o fortalecer los vínculos existentes?",
      "¿Qué deporte, juego o actividad recreativa puedo enseñar a mis compañeras y compañeros de la Comunidad Caminante o a otros miembros de mi grupo scout (lobatos, lobeznas, scouts, rovers, etc.)? ¿Cómo puedo organizar esto? ¿Qué cosas tengo que tener en cuenta?",
      "¿Tengo información sobre cómo organizar un rally caminante? ¿Dónde puedo encontrar información? ¿A quién puedo recurrir para que me ayude?",
      "¿Dónde puedo obtener ideas e información sobre juegos, actividades lúdicas o deportivas para hacer con mi equipo o comunidad caminante? ¿A quién puedo recurrir para que me ayude?"
    ]
  },
  {
    "numero": 12,
    "area": "salud-bienestar",
    "competencia": "Tomo decisiones responsables evitando acciones que puedan poner en riesgo mi seguridad y bienestar, así como el de las personas que me rodean.",
    "desafios": [
      {
        "codigo": "12-s1",
        "tipo": "sugerida",
        "texto": "Elaboro estrategias apoyándome en mi Diario de Marcha para evaluar los pro y contra de mis opciones, tomando así la decisión que considero más adecuada."
      },
      {
        "codigo": "12-s2",
        "tipo": "sugerida",
        "texto": "Me responsabilizo de mis decisiones, siendo consecuente con mis acciones y aceptando las consecuencias."
      },
      {
        "codigo": "12-s3",
        "tipo": "sugerida",
        "texto": "Conozco y replico las normas de seguridad, convivencia y bienestar de mi entorno (por ejemplo, normas de tránsito o seguridad en línea)."
      },
      {
        "codigo": "12-s4",
        "tipo": "sugerida",
        "texto": "Elaboro los informes de factibilidad de mis proyectos en los que tengo en cuenta los riesgos y actividades preventivas correspondientes."
      },
      {
        "codigo": "12-s5",
        "tipo": "sugerida",
        "texto": "Identifico y comprendo el daño que puede realizarse desde las redes sociales y me informo sobre medidas para prevenir el ciberbullying, grooming, sexting y viralización de imágenes y contenidos íntimos."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuánto sé sobre el ciberbullying, grooming, sexting y viralización de imágenes y contenidos íntimos en las redes?",
      "¿Conozco las normas de seguridad de Scouts de Argentina para la realización de actividades y proyectos?",
      "¿Qué estrategias tengo para evaluar los pro y contras de mis decisiones? ¿Recurro a ayuda para esto?"
    ]
  },
  {
    "numero": 13,
    "area": "salud-bienestar",
    "competencia": "Me informo y preparo para enfrentar situaciones de emergencia.",
    "desafios": [
      {
        "codigo": "13-s1",
        "tipo": "sugerida",
        "texto": "Realizo o participo en simulacros de emergencia y evacuación."
      },
      {
        "codigo": "13-s2",
        "tipo": "sugerida",
        "texto": "Planifico las acciones que llevaremos adelante en caso de una emergencia, repartiendo roles de manera clara."
      },
      {
        "codigo": "13-s3",
        "tipo": "sugerida",
        "texto": "Conozco los planes de riesgo y evacuación de mi grupo scout y de los campamentos en los que participo."
      },
      {
        "codigo": "13-s4",
        "tipo": "sugerida",
        "texto": "Busco mantener la calma en situaciones de crisis."
      },
      {
        "codigo": "13-s5",
        "tipo": "sugerida",
        "texto": "Desarrollo conocimientos básicos de primeros auxilios: especialmente los procedimientos de reanimación cardiopulmonar."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué conocimientos básicos de primeros auxilios necesito tener? ¿Dónde puedo obtenerlos? ¿Dónde buscar información? ¿Quién puede ayudarme con esto?",
      "¿Por qué son importantes los simulacros de emergencias y los planes de riesgo y evacuación?",
      "¿Qué actividades puedo proponerle a mi equipo o Comunidad Caminante para que me ayude a desarrollar esta competencia?"
    ]
  },
  {
    "numero": 14,
    "area": "salud-bienestar",
    "competencia": "Conozco, construyo y promociono redes de apoyo y ayuda mutua junto a mis pares.",
    "desafios": [
      {
        "codigo": "14-s1",
        "tipo": "sugerida",
        "texto": "Comprendo los encuentros scouts como espacios de intercambio y generación de redes de apoyo."
      },
      {
        "codigo": "14-s2",
        "tipo": "sugerida",
        "texto": "Participo de encuentros, actividades y reuniones con scouts de otros grupos scouts."
      },
      {
        "codigo": "14-s3",
        "tipo": "sugerida",
        "texto": "Participo de los espacios de evaluación de la progresión personal de mis compañeras y compañeros de equipo."
      },
      {
        "codigo": "14-s4",
        "tipo": "sugerida",
        "texto": "Genero amigas y amigos, en quienes confío y podemos apoyarnos mutuamente."
      },
      {
        "codigo": "14-s5",
        "tipo": "sugerida",
        "texto": "Valoro a mi familia como red de apoyo, contención y ayuda mutua."
      }
    ],
    "preguntasOrientadoras": [
      "¿En qué me apoya mi familia? ¿En qué considero que yo soy apoyo para mi familia?",
      "¿En qué cosas me apoyan mis amigas y amigos y en cuáles soy yo quien los apoya? ¿Qué temas tengo confianza de hablar con mis amistades más cercanas que no suelo hablar con nadie más?",
      "¿Qué puedo hacer para promover encuentros con caminantes de otros grupos scouts? ¿A quién puedo solicitar ayuda para esto?"
    ]
  },
  {
    "numero": 15,
    "area": "paz-desarrollo",
    "competencia": "Contribuyo pacíficamente a la resolución de conflictos evitando toda forma de intolerancia y violencia.",
    "desafios": [
      {
        "codigo": "15-s1",
        "tipo": "sugerida",
        "texto": "Realizo al menos un desafío sobre paz y diálogo que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      },
      {
        "codigo": "15-s2",
        "tipo": "sugerida",
        "texto": "Realizo o participo de un proyecto enmarcado en la paz. Puedo buscar sobre las dimensiones de la paz que reconoce el Movimiento Scout (personal, comunidad y global)."
      },
      {
        "codigo": "15-s3",
        "tipo": "sugerida",
        "texto": "Aplico los 10 principios del diálogo que promueve el Movimiento Scout para la promoción de culturas de paz."
      },
      {
        "codigo": "15-s4",
        "tipo": "sugerida",
        "texto": "Me involucro en la resolución de situaciones de intolerancia y violencia dentro de mis espacios (equipo, comunidad, familia) posicionándome a favor de la paz."
      },
      {
        "codigo": "15-s5",
        "tipo": "sugerida",
        "texto": "Sé pedir perdón cuando corresponde."
      }
    ],
    "preguntasOrientadoras": [
      "¿Conozco los desafíos sobre paz y diálogo que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout? ¿A quién le puedo pedir ayuda para conseguir más información?",
      "¿Expreso mis preocupaciones y molestias de manera respetuosa? ¿Hay alguien a quien actualmente me gustaría pedirle perdón y no sé cómo hacerlo?",
      "¿Pienso soluciones creativas e innovadoras para resolver problemas? ¿Busco recursos o apoyo externo para resolver conflictos de manera pacífica?"
    ]
  },
  {
    "numero": 16,
    "area": "paz-desarrollo",
    "competencia": "Valoro mi historia e identidad y promuevo la herencia cultural de mi comunidad y país (costumbres, leyendas, danzas, mitos, artesanías, tradiciones).",
    "desafios": [
      {
        "codigo": "16-s1",
        "tipo": "sugerida",
        "texto": "Realizo un rally de descubierta con el objeto de conocer las manifestaciones folclóricas: historias, leyendas, personajes típicos, recetas de cocina, fiestas populares, bailes y otras manifestaciones artísticas y culturales propias de las comunidades visitadas."
      },
      {
        "codigo": "16-s2",
        "tipo": "sugerida",
        "texto": "Expreso mi afecto por los valores de mi cultura por medio de alguna habilidad artística (música, danza, relato, pintura, artesanías, etc.)."
      },
      {
        "codigo": "16-s3",
        "tipo": "sugerida",
        "texto": "Concientizo y me movilizo para preservar y promover la cultura de mi comunidad."
      },
      {
        "codigo": "16-s4",
        "tipo": "sugerida",
        "texto": "Realizo al menos alguno de los desafíos de desarrollo comunitario y patrimonio que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      },
      {
        "codigo": "16-s5",
        "tipo": "sugerida",
        "texto": "Participo en eventos artísticos y culturales que se organizan en mi comunidad."
      },
      {
        "codigo": "16-s6",
        "tipo": "sugerida",
        "texto": "Hago propio el nombre de mi equipo, comunidad caminante y grupo scout. Conozco su historia y tradiciones."
      },
      {
        "codigo": "16-s7",
        "tipo": "sugerida",
        "texto": "Me apropio de los símbolos patrios de mi país y participo respetuosamente de ceremonias y celebraciones patrias."
      },
      {
        "codigo": "16-s8",
        "tipo": "sugerida",
        "texto": "Conozco y acepto la historia de mi familia y herencia cultural."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo me defino a mí mismo/a? ¿Cómo se relaciona mi identidad (rasgos, tradiciones, gustos) en relación con mi comunidad o cultura? ¿Puedo reconocer alguna herencia cultural de mi familia?",
      "¿Conozco la historia, el origen y lo que representa el nombre de mi equipo y comunidad? ¿Me siento representado por los valores que nos describen? ¿Puedo reconstruir la historia de mi equipo o comunidad?",
      "¿Respeto y me apropio de los símbolos patrios y de nuestra historia como país? ¿Cómo es mi participación en celebraciones y ceremonias patrias?"
    ]
  },
  {
    "numero": 17,
    "area": "paz-desarrollo",
    "competencia": "Desarrollo estrategias para promover y difundir los Derechos Humanos.",
    "desafios": [
      {
        "codigo": "17-s1",
        "tipo": "sugerida",
        "texto": "Realizo un rally de descubierta para conocer los organismos de Derechos Humanos en mi comunidad local."
      },
      {
        "codigo": "17-s2",
        "tipo": "sugerida",
        "texto": "Elijo, junto a mi equipo, al menos un Derecho Humano y llevamos adelante una actividad de promoción de ese derecho."
      },
      {
        "codigo": "17-s3",
        "tipo": "sugerida",
        "texto": "Conozco mis Derechos. Observo y hago observar la Declaración de los niños, niñas y adolescentes; los Objetivos de Desarrollo Sostenible y aquellas leyes destinadas a proteger mis derechos."
      },
      {
        "codigo": "17-s4",
        "tipo": "sugerida",
        "texto": "Utilizo herramientas como la Carta de comunidad o los foros y encuentros de juventudes para conversar sobre nuestros derechos a ser escuchados, a tener una identidad, al juego y a ser protegidos de la violencia."
      },
      {
        "codigo": "17-s5",
        "tipo": "sugerida",
        "texto": "Denuncio vulneraciones de derechos utilizando los mecanismos apropiados de mi localidad y los propios de la asociación (Protocolos, teléfonos, organismos públicos y privados)."
      }
    ],
    "preguntasOrientadoras": [
      "¿Respeto y me apropio de los símbolos patrios y de nuestra historia como país? ¿Cómo es mi participación en celebraciones y ceremonias patrias?",
      "¿Conozco la historia, el origen y lo que representa el nombre de mi equipo y comunidad? ¿Me siento representado por los valores que nos describen? ¿Puedo reconstruir la historia de mi equipo o comunidad?"
    ]
  },
  {
    "numero": 18,
    "area": "paz-desarrollo",
    "competencia": "Ejercito plena y responsablemente mis derechos como ciudadano y los promuevo en todos los ámbitos en donde me desarrollo, con una mirada crítica de la realidad.",
    "desafios": [
      {
        "codigo": "18-s1",
        "tipo": "sugerida",
        "texto": "Participo en talleres, encuentros o experiencias relacionadas a mis derechos y obligaciones como ciudadano/a y como miembro de Scouts de Argentina."
      },
      {
        "codigo": "18-s2",
        "tipo": "sugerida",
        "texto": "Realizo tutorías o genero actividades y debates sobre la democracia, las plataformas electorales y los espacios de participación."
      },
      {
        "codigo": "18-s3",
        "tipo": "sugerida",
        "texto": "Participo activamente en la elaboración y revisión de la Carta de Comunidad Caminante. Acuerdo con las normas de convivencia de mi comunidad."
      },
      {
        "codigo": "18-s4",
        "tipo": "sugerida",
        "texto": "Participo y promuevo la participación en las reuniones y órganos de gobierno de mi equipo y la Comunidad Caminante."
      },
      {
        "codigo": "18-s5",
        "tipo": "sugerida",
        "texto": "Valoro la participación juvenil y la función de representante juvenil como experiencia de aprendizaje sobre la toma de decisiones y el consenso. Reconozco además distintos espacios de participación juvenil en las instituciones en las que participo (por ejemplo, centro de estudiantes)."
      },
      {
        "codigo": "18-s6",
        "tipo": "sugerida",
        "texto": "Ejerzo mis votos de manera informada y consciente."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué es importante conocer mis derechos y obligaciones como miembro de Scouts de Argentina? ¿Quién puede ayudarme en esto? ¿Dónde obtengo información confiable al respecto?",
      "¿Conozco quiénes cumplen la función de representarme a mí y a mi comunidad en el Grupo Scout, Distrito y más organismos de nuestra asociación? ¿Puedo yo asumir esa responsabilidad? ¿Sé cómo hacerlo, sus responsabilidades y obligaciones?",
      "¿Qué significa la política en mi vida y en la de mis compañeras y compañeros? ¿Me atrevo e intereso por participar de discusiones sobre decisiones políticas que afectan mi vida? ¿Dónde y cómo me informo antes de participar?"
    ]
  },
  {
    "numero": 19,
    "area": "paz-desarrollo",
    "competencia": "Fomento ámbitos de participación democráticos, respetando las decisiones tomadas sin renunciar a mi derecho a luchar por su cambio.",
    "desafios": [
      {
        "codigo": "19-s1",
        "tipo": "sugerida",
        "texto": "Respeto las decisiones tomadas democráticamente y, si no salió elegido aquello que esperaba, utilizo la experiencia como aprendizaje, regulando la frustración y colaborando positivamente."
      },
      {
        "codigo": "19-s2",
        "tipo": "sugerida",
        "texto": "Me comprometo con las decisiones que tomamos, siendo consecuente con mis acciones."
      },
      {
        "codigo": "19-s3",
        "tipo": "sugerida",
        "texto": "Trabajo en equipo y colaboro para tomar decisiones consensuadas."
      },
      {
        "codigo": "19-s4",
        "tipo": "sugerida",
        "texto": "Defiendo mis convicciones de forma pacífica, sin imponer mi opinión ni faltar el respeto a las demás personas."
      },
      {
        "codigo": "19-s5",
        "tipo": "sugerida",
        "texto": "Me comprometo con procesos democráticos para elegir las actividades y proyectos que realizaremos con nuestro equipo o comunidad caminante."
      },
      {
        "codigo": "19-s6",
        "tipo": "sugerida",
        "texto": "Cuando tomamos decisiones, como en el Consejo de equipo, me aseguro de que todas las personas puedan dar su opinión y promuevo el respeto a las ideas."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué es importante respetar las decisiones tomadas democráticamente incluso cuando no salió elegido lo que esperaba?",
      "¿Qué valor tiene que todos los miembros del equipo podamos dar nuestra opinión y se respeten las ideas? ¿Es una práctica habitual de mi equipo o comunidad?",
      "¿Cómo me siento cuando tengo que hablar ante mi equipo o mi comunidad para exponer mis ideas, defenderlas, brindar argumentos, etc.? ¿Utilizo los espacios adecuados para ello?",
      "¿Respeto y me apropio de los símbolos patrios y de nuestra historia como país? ¿Cómo es mi participación en celebraciones y ceremonias patrias?"
    ]
  },
  {
    "numero": 20,
    "area": "paz-desarrollo",
    "competencia": "Defiendo colectivamente los Derechos de las infancias, juventudes y mujeres y promuevo acciones que contribuyan a garantizarlos.",
    "desafios": [
      {
        "codigo": "20-s1",
        "tipo": "sugerida",
        "texto": "Realizo tutorías o genero actividades con mi equipo sobre los derechos de las infancias, juventudes y mujeres."
      },
      {
        "codigo": "20-s2",
        "tipo": "sugerida",
        "texto": "Participo en iniciativas, proyectos y/u organizaciones que trabajan la promoción de Derechos Humanos, en particular los de las infancias, adolescencias y mujeres."
      },
      {
        "codigo": "20-s3",
        "tipo": "sugerida",
        "texto": "Realizo, junto a mi equipo, una presentación o recurso visual sobre los mecanismos de denuncia de vulneración de derechos."
      },
      {
        "codigo": "20-s4",
        "tipo": "sugerida",
        "texto": "Utilizo mis redes personales o las de mi equipo, comunidad o grupo scout para participar en campañas a favor de los Derechos Humanos o denunciar su vulneración."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué hay que insistir con los derechos de las infancias, juventudes y las mujeres?",
      "¿Existe la vulneración de derechos de las infancias, juventudes y mujeres en el Grupo Scout? ¿Y en la Asociación o en el lugar donde vivo?",
      "¿Qué ideas se me ocurren para denunciar la vulneración de estos derechos? ¿Conozco los protocolos adecuados para esto?"
    ]
  },
  {
    "numero": 21,
    "area": "paz-desarrollo",
    "competencia": "Cuestiono mis prejuicios y estereotipos culturales entendiendo cómo estos influyen en las interacciones con otras personas.",
    "desafios": [
      {
        "codigo": "21-s1",
        "tipo": "sugerida",
        "texto": "Participo en iniciativas, proyectos u organizaciones que prevengan la discriminación y promuevan la igualdad."
      },
      {
        "codigo": "21-s2",
        "tipo": "sugerida",
        "texto": "Alzo la voz y denuncio la discriminación utilizando los mecanismos correspondientes. No me callo ante los estereotipos de género, de edad o sociales."
      },
      {
        "codigo": "21-s3",
        "tipo": "sugerida",
        "texto": "Realizo cursos y capacitaciones sobre cómo reconocer, prevenir y tomar acción frente a un comportamiento inapropiado."
      },
      {
        "codigo": "21-s4",
        "tipo": "sugerida",
        "texto": "No asumo la identidad, sexualidad o nacionalidad de ninguna persona."
      },
      {
        "codigo": "21-s5",
        "tipo": "sugerida",
        "texto": "Comprendo la diversidad sexual y de géneros, respetándola y denunciando la discriminación."
      }
    ],
    "preguntasOrientadoras": [
      "¿Estoy informado sobre la diferencia entre género, sexo, identidad, expresión de género y orientación sexual? ¿Mi posición frente a la diversidad sexual y de géneros es coherente con los valores del Movimiento?",
      "¿Existe la discriminación por motivos de nacionalidades, opciones de género o clases sociales en el lugar donde vivo? ¿Y en la Comunidad Caminante y el Grupo Scout?",
      "¿Es importante cuestionar mis prejuicios y estereotipos? ¿Por qué? ¿De dónde provienen estos prejuicios y cómo han sido influenciados por mi entorno?"
    ]
  },
  {
    "numero": 22,
    "area": "paz-desarrollo",
    "competencia": "Trabajo activamente para facilitar y promover la participación e inclusión de todas las personas en mis actividades.",
    "desafios": [
      {
        "codigo": "22-s1",
        "tipo": "sugerida",
        "texto": "Evalúo, junto a mi equipo, si mi grupo scout y mi barrio son espacios inclusivos y equitativos, tanto para la diversidad como para la discapacidad."
      },
      {
        "codigo": "22-s2",
        "tipo": "sugerida",
        "texto": "Realizo proyectos enmarcados en la reducción de desigualdades y promoción de la inclusión."
      },
      {
        "codigo": "22-s3",
        "tipo": "sugerida",
        "texto": "Conozco las redes de apoyo que tiene mi comunidad local y Scouts de Argentina para la inclusión de personas con discapacidad."
      }
    ],
    "preguntasOrientadoras": [
      "¿Estoy informado sobre la diferencia entre género, sexo, identidad, expresión de género y orientación sexual? ¿Mi posición frente a la diversidad sexual y de géneros es coherente con los valores del Movimiento?",
      "¿Conozco quiénes cumplen la función de representarme a mí y a mi comunidad en el Grupo Scout, Distrito y más organismos de nuestra asociación? ¿Puedo yo asumir esa responsabilidad? ¿Sé cómo hacerlo, sus responsabilidades y obligaciones?",
      "¿Qué acciones podemos realizar para reducir las desigualdades? ¿Cuáles son algunas formas creativas en las que puedo involucrar a todas las personas en mis actividades para promover la inclusión y la equidad?"
    ]
  },
  {
    "numero": 23,
    "area": "paz-desarrollo",
    "competencia": "Me involucro de forma empática y activa en acciones solidarias en la comunidad.",
    "desafios": [
      {
        "codigo": "23-s1",
        "tipo": "sugerida",
        "texto": "Realizo o participo en al menos un proyecto del campo de acción solidaridad con mi equipo."
      },
      {
        "codigo": "23-s2",
        "tipo": "sugerida",
        "texto": "Elaboro propuestas de acción y actividades enmarcadas en los Objetivos de Desarrollo Sostenible (ODS)."
      },
      {
        "codigo": "23-s3",
        "tipo": "sugerida",
        "texto": "Realizo al menos una acción solidaria en mis Raids."
      },
      {
        "codigo": "23-s4",
        "tipo": "sugerida",
        "texto": "Organizo campañas de donación de sangre, alimentos, ropa, elementos de higiene y salud menstrual o aquellos que mi comunidad local necesite."
      }
    ],
    "preguntasOrientadoras": [
      "En el Movimiento Scout hablamos mucho de solidaridad, pero ¿qué significa la solidaridad para mí?",
      "¿Estoy familiarizado con los Objetivos de Desarrollo Sostenible (ODS)? ¿Qué actividades relacionadas con los ODS se me ocurre que puedo hacer con el equipo o la Comunidad Caminante?",
      "Baden-Powell dijo \"La verdadera manera de obtener la felicidad es haciendo felices a los demás\". ¿Qué pienso de esto? ¿Qué acciones solidarias realizo día a día que representen esta idea?"
    ]
  },
  {
    "numero": 24,
    "area": "paz-desarrollo",
    "competencia": "Me preocupo por las personas que me rodean, sus necesidades y busco maneras de hacer una diferencia positiva en sus vidas.",
    "desafios": [
      {
        "codigo": "24-s1",
        "tipo": "sugerida",
        "texto": "Promuevo el debate en mi comunidad sobre los problemas sociales e injusticias detectadas. Valoro los espacios de conversación de los foros, encuentros de juventudes o asambleas para trabajar estas temáticas."
      },
      {
        "codigo": "24-s2",
        "tipo": "sugerida",
        "texto": "Me intereso y empatizo con las necesidades y preocupaciones de las personas cercanas a mí. Le doy mi apoyo a mi equipo, comunidad y familia si lo necesitan."
      },
      {
        "codigo": "24-s3",
        "tipo": "sugerida",
        "texto": "Utilizo los espacios de co-evaluación del Diario de Marcha para escuchar sobre las dificultades, preocupaciones y necesidades de las personas que integran mi equipo o comunidad."
      },
      {
        "codigo": "24-s4",
        "tipo": "sugerida",
        "texto": "Busco realizar una buena acción diaria en mi hogar, escuela o cualquier espacio en el que participe."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles son las injusticias y los principales problemas sociales de mi comunidad? ¿Sobre qué problemas suelo conversar con mi equipo y Comunidad Caminante?",
      "¿Por qué es importante la buena acción? ¿Es una idea que pasó de moda o sigue vigente?",
      "¿Me interesan las necesidades y preocupaciones de las personas que me rodean (equipo, familia, Comunidad Caminante, amigas y amigos, etc.)? ¿Cómo demuestro que estoy ahí para dar apoyo?"
    ]
  },
  {
    "numero": 25,
    "area": "paz-desarrollo",
    "competencia": "Identifico y analizo los factores que contribuyen a la existencia de problemas sociales, desarrollando una actitud crítica, actuando de manera coherente y responsable en mi entorno.",
    "desafios": [
      {
        "codigo": "25-s1",
        "tipo": "sugerida",
        "texto": "Realizo un Rally de descubierta en los que identifico y mapeo las situaciones problemáticas de mi comunidad local e investigo sus orígenes o causas."
      },
      {
        "codigo": "25-s2",
        "tipo": "sugerida",
        "texto": "Discuto con mi equipo o Comunidad Caminante sobre los factores que contribuyen a la existencia de problemas sociales."
      },
      {
        "codigo": "25-s3",
        "tipo": "sugerida",
        "texto": "Realizo al menos alguno de los desafíos sobre paz y desarrollo comunitario que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      },
      {
        "codigo": "25-s4",
        "tipo": "sugerida",
        "texto": "Utilizo las herramientas de los foros o encuentros de juventudes para declarar o manifestar aquellas preocupaciones e intereses que tenemos como jóvenes."
      }
    ],
    "preguntasOrientadoras": [
      "Usualmente realizamos proyectos solidarios como respuesta a los problemas sociales, pero ¿cuáles son las causas y los factores que originan esos problemas sociales del barrio y la ciudad?",
      "¿Me permito cuestionar o dudar de aquellas afirmaciones que considero verdaderas? ¿Qué evidencia o datos respaldan mis opiniones?",
      "¿Qué impacto tienen las políticas y decisiones gubernamentales en la resolución de problemas sociales y cómo puedo influir en ellas? ¿Qué puedo hacer para mantenerme informado/a y actualizado/a sobre los problemas sociales y las iniciativas de cambio en curso?"
    ]
  },
  {
    "numero": 26,
    "area": "paz-desarrollo",
    "competencia": "Me cuestiono sobre las posturas respecto al origen, la grandeza, belleza y misterios de todo lo que soy, somos y nos rodea.",
    "desafios": [
      {
        "codigo": "26-s1",
        "tipo": "sugerida",
        "texto": "Encuentro en los campamentos las oportunidades de reflexión y cuestionamiento, aprovechando los entornos naturales, fogones o espacios de relajación."
      },
      {
        "codigo": "26-s2",
        "tipo": "sugerida",
        "texto": "Participo de actividades de reflexión con mi equipo y Comunidad en la que me cuestiono sobre preguntas tales como: ¿Cuál es el sentido y el propósito de mi vida? ¿Quién soy yo? ¿Por qué estoy aquí? ¿Cuál es mi futuro? ¿Qué define la diferencia entre lo correcto y lo incorrecto? ¿Por qué debo actuar correctamente? ¿Por qué hay tanta maldad en el mundo?"
      },
      {
        "codigo": "26-s3",
        "tipo": "sugerida",
        "texto": "Busco respuestas a mis grandes preguntas en diferentes opciones espirituales, religiosas o en las distintas creencias."
      },
      {
        "codigo": "26-s4",
        "tipo": "sugerida",
        "texto": "Utilizo el Diario de Marcha para explorar lo invisible en mí, sobre quién soy, de dónde vengo y hacia dónde voy."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuál es el sentido y el propósito de mi vida? ¿Quién soy? ¿Por qué estoy aquí? ¿Cuál es mi futuro? ¿Qué define las diferencias entre el bien y el mal? ¿Qué es lo correcto? ¿Por qué debo hacerlo? ¿Por qué hay tanta maldad en el mundo?",
      "Así como existen herencias materiales, también tenemos herencias culturales (un idioma, por ejemplo) e incluso herencias espirituales, como aquellas cosas que recibimos de nuestros mayores y de las generaciones anteriores. Siguiendo esta idea: ¿Cuál es mi herencia espiritual? ¿Cómo se manifiesta esa herencia en mi vida?"
    ]
  },
  {
    "numero": 27,
    "area": "paz-desarrollo",
    "competencia": "Dialogo con las demás personas sobre lo que creo, promoviendo el entendimiento.",
    "desafios": [
      {
        "codigo": "27-s1",
        "tipo": "sugerida",
        "texto": "Participo en proyectos y actividades que me permiten conocer, actuar y dialogar con jóvenes de diferentes opciones espirituales."
      },
      {
        "codigo": "27-s2",
        "tipo": "sugerida",
        "texto": "Promuevo el diálogo, el entendimiento y la paz entre las personas."
      },
      {
        "codigo": "27-s3",
        "tipo": "sugerida",
        "texto": "Realizo una descubierta sobre las opciones religiosas y espirituales presentes en mi comunidad."
      },
      {
        "codigo": "27-s4",
        "tipo": "sugerida",
        "texto": "Realizo al menos uno de los desafíos sobre paz y diálogo que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué es importante el diálogo y el entendimiento entre personas que tienen diferentes creencias?",
      "¿Qué acciones o eventos promueven el diálogo interreligioso en mi grupo scout o comunidad?"
    ]
  },
  {
    "numero": 28,
    "area": "paz-desarrollo",
    "competencia": "Reconozco cómo mis creencias, prioridades y valores influyen en mis decisiones cotidianas para vivir de manera auténtica y coherente con lo que creo y valoro.",
    "desafios": [
      {
        "codigo": "28-s1",
        "tipo": "sugerida",
        "texto": "Reconozco el significado de la Ley Scout y los principios en esta etapa de mi vida."
      },
      {
        "codigo": "28-s2",
        "tipo": "sugerida",
        "texto": "Formulo mi compromiso caminante, adhiriendo voluntariamente a los valores que el Movimiento nos propone."
      },
      {
        "codigo": "28-s3",
        "tipo": "sugerida",
        "texto": "Reflexiono sobre los valores de la Promesa y la Ley Scout en mi equipo y mi Comunidad Caminante."
      },
      {
        "codigo": "28-s4",
        "tipo": "sugerida",
        "texto": "Investigo sobre aquellas personas que considero que son coherentes entre sus valores y su vida cotidiana y comparto esta información con mi equipo y comunidad."
      },
      {
        "codigo": "28-s5",
        "tipo": "sugerida",
        "texto": "Utilizo mi Diario de Marcha para analizar mis acciones buscando coherencia entre lo que hago y lo que creo."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo influyen mis valores y creencias espirituales en las decisiones que tomo?",
      "¿Uso de referencia a la Ley Scout y a la Promesa para tomar decisiones en mi vida cotidiana?",
      "¿A quién le suelo pedir ayuda o consejo cuando dudo acerca de mis valores y creencias?"
    ]
  },
  {
    "numero": 29,
    "area": "ambiente",
    "competencia": "Adopto un estilo de vida responsable y sostenible en mi consumo y producción.",
    "desafios": [
      {
        "codigo": "29-s1",
        "tipo": "sugerida",
        "texto": "Realizo una descubierta en mi comunidad local sobre problemáticas ambientales relacionadas a los desechos y consumos de plásticos."
      },
      {
        "codigo": "29-s2",
        "tipo": "sugerida",
        "texto": "Propongo, organizo o participo al menos de un proyecto en el campo de acción ambiente que contribuya a la sostenibilidad y sustentabilidad en alianza con una organización."
      },
      {
        "codigo": "29-s3",
        "tipo": "sugerida",
        "texto": "Incorporo hábitos responsables con el ambiente. Le doy un nuevo uso a la ropa y artículos que ya no utilizo. Evito plásticos de un solo uso en actividades, campamentos o salidas."
      },
      {
        "codigo": "29-s4",
        "tipo": "sugerida",
        "texto": "Propongo el consumo sostenible en mi grupo scout, hogar o espacios donde participo (por ejemplo: productos y alimentos locales y de estación)."
      },
      {
        "codigo": "29-s5",
        "tipo": "sugerida",
        "texto": "Utilizo aplicaciones digitales para calcular el consumo energético o encontrar productos locales y ecológicos."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué significa el consumo y la producción sostenible? ¿Qué prácticas sostenibles identifico en mi vida diaria?",
      "¿Cuáles son los beneficios de adoptar un consumo y una producción sostenible?",
      "¿Qué conductas debería modificar para adoptar un estilo de vida responsable y sostenible en mi consumo y producción? ¿Qué aspectos deberíamos modificar o mejorar como equipo y/o Comunidad para tener una conducta sostenible?"
    ]
  },
  {
    "numero": 30,
    "area": "ambiente",
    "competencia": "Me posiciono de manera crítica y responsable sobre las decisiones con impacto ambiental y realizo acciones al respecto.",
    "desafios": [
      {
        "codigo": "30-s1",
        "tipo": "sugerida",
        "texto": "Realizo una descubierta sobre las principales causas de los problemas ambientales del lugar en donde vivo."
      },
      {
        "codigo": "30-s2",
        "tipo": "sugerida",
        "texto": "Realizo al menos alguno de los desafíos ambientales que propone Scouts de Argentina y la Organización Mundial del Movimiento Scout."
      },
      {
        "codigo": "30-s3",
        "tipo": "sugerida",
        "texto": "Propongo y realizo campañas de concientización y sensibilización sobre el cuidado del ambiente exponiendo las causas de los problemas."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué acciones de mi vida cotidiana tienen un impacto ambiental negativo? ¿Existen posibilidades de cambiar esas acciones negativas?",
      "¿Qué entiendo por justicia ambiental? ¿Cómo puedo fomentarla? ¿Mediante qué acciones?",
      "¿Conozco otras organizaciones con las que mi equipo o la Comunidad Caminante pueda trabajar en colaboración?"
    ]
  },
  {
    "numero": 31,
    "area": "ambiente",
    "competencia": "Soy consciente sobre la conexión e interdependencia entre todos los seres vivos, esforzándome por vivir en armonía.",
    "desafios": [
      {
        "codigo": "31-s1",
        "tipo": "sugerida",
        "texto": "Investigo sobre conocimientos o saberes ancestrales de las culturas originarias referidos a aspectos ecológicos, artesanales, climáticos, medicinales, artísticos, de caza, pesqueros, etc."
      },
      {
        "codigo": "31-s2",
        "tipo": "sugerida",
        "texto": "Pongo en práctica en campamentos, excursiones y en mi vida cotidiana los conocimientos ancestrales para el cuidado de nuestra madre tierra."
      },
      {
        "codigo": "31-s3",
        "tipo": "sugerida",
        "texto": "Discuto los impactos ambientales y éticos de las elecciones alimentarias y cómo reducir el consumo de productos de origen animal."
      },
      {
        "codigo": "31-s4",
        "tipo": "sugerida",
        "texto": "Organizo actividades y talleres sobre construcción de refugios naturales, elaboración de medicamentos a base de plantas o la creación de arte inspirado en la naturaleza."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué son los saberes ancestrales?",
      "¿Qué relación tienen los saberes ancestrales con la idea de la interdependencia de los seres vivos?",
      "¿Qué importancia tienen estos saberes en nuestras actividades de vida al aire libre, campamentos y en nuestra vida cotidiana? ¿Qué cosas deberíamos tener en cuenta para incorporar estos conocimientos de antepasados?"
    ]
  },
  {
    "numero": 32,
    "area": "ambiente",
    "competencia": "Entiendo que la Tierra es nuestra casa común y que tenemos la responsabilidad de protegerla para las generaciones presentes y futuras.",
    "desafios": [
      {
        "codigo": "32-s1",
        "tipo": "sugerida",
        "texto": "Investigo sobre las fallas de cuidado ambiental en mi grupo scout y comunidad local y desarrollo actividades para reducirlas (por ejemplo, el uso o no de tachos diferenciados para los residuos)."
      },
      {
        "codigo": "32-s2",
        "tipo": "sugerida",
        "texto": "Me involucro en iniciativas que fomenten la justicia ambiental, trabajando en colaboración para proteger nuestra casa común."
      },
      {
        "codigo": "32-s3",
        "tipo": "sugerida",
        "texto": "Realizo una de las iniciativas o desafíos ambientales que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo podemos proteger la tierra? ¿Qué fallas ambientales encuentro a mi alrededor?",
      "¿Qué acciones podemos proponer dentro del Grupo Scout para promover el cuidado de la casa común? ¿Y en mi casa, escuela o lugares que habito?",
      "¿Qué mundo estamos dejando a las próximas generaciones?"
    ],
    "textoReflexivo": "El extractivismo, la megaminería, el hiperconsumo, la contaminación ambiental, la destrucción de la biodiversidad, la superpoblación, la producción industrial de animales, la manipulación de organismos, las grandes migraciones, los incendios intencionales de selvas, bosques, humedales y otros grandes ecosistemas son solo algunas de las múltiples variables que configuran el presente del planeta. Más allá de las particularidades locales y regionales, el presente que (voluntaria e involuntariamente) hemos construido entre todos los habitantes del planeta nos alerta y nos muestra que situaciones de emergencia, como la pandemia del coronavirus, probablemente volverán a ocurrir de manera más habitual."
  },
  {
    "numero": 33,
    "area": "ambiente",
    "competencia": "Descubro y valoro la belleza y diversidad de la naturaleza disfrutando de las aventuras que puedo vivir en ella.",
    "desafios": [
      {
        "codigo": "33-s1",
        "tipo": "sugerida",
        "texto": "Propongo, organizo y participo al menos en un proyecto del campo de acción viaje y aventura con mi equipo donde acampemos en un lugar nuevo."
      },
      {
        "codigo": "33-s2",
        "tipo": "sugerida",
        "texto": "Con mi equipo propongo y organizo un Rally de descubierta o actividad sobre biodiversidad autóctona, identificando las principales especies de flora y fauna de la región donde vivo."
      },
      {
        "codigo": "33-s3",
        "tipo": "sugerida",
        "texto": "Realizo mi Raid de Desafío o Compromiso en un campamento donde me desenvuelvo de forma autónoma."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué sé de la flora y la fauna de la región donde vivo? ¿Quién puede ayudarme a mejorar mi conocimiento sobre la biodiversidad de la región?",
      "¿Qué tipo de proyecto de viaje y aventura me gustaría hacer con mi equipo? ¿Qué lugares naturales me gustaría conocer?",
      "¿Cómo era la biodiversidad en mi barrio hace 100 o 200 años? ¿Qué aspectos se mantienen y cuáles se fueron perdiendo?"
    ]
  },
  {
    "numero": 34,
    "area": "ambiente",
    "competencia": "Aprovecho toda oportunidad como un desafío para conectar con el mundo natural, cuidándolo y protegiéndolo.",
    "desafios": [
      {
        "codigo": "34-s1",
        "tipo": "sugerida",
        "texto": "Desarrollo habilidades de campismo en actividades y/o campamentos (tipos de carpas, armado correcto de las mismas, elección del terreno para acampar, preparación para situaciones de tormentas, cocina al aire libre, tratamiento y conservación de alimentos, orientación, etc.)."
      },
      {
        "codigo": "34-s2",
        "tipo": "sugerida",
        "texto": "Diseño y realizo construcciones prácticas y sustentables en los campamentos de equipo o Comunidad."
      },
      {
        "codigo": "34-s3",
        "tipo": "sugerida",
        "texto": "Me propongo asumir el rol del cuidado del fuego en campamentos, investigando el uso de fuegos, tipos de leñas y la aplicación adecuada de cada tipo de fuego."
      },
      {
        "codigo": "34-s4",
        "tipo": "sugerida",
        "texto": "Aplico técnicas de bajo impacto (no dejando huellas) en mis actividades al aire libre."
      },
      {
        "codigo": "34-s5",
        "tipo": "sugerida",
        "texto": "Participo regularmente de salidas, excursiones y campamentos en los que aplicamos técnicas de armado de vivacs y refugios improvisados y cocina rústica o sin utensilios."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué habilidades de campismo necesito desarrollar para poder disfrutar de la vida al aire libre, realizando actividades cada vez más desafiantes, atractivas y seguras? ¿Cuáles habilidades ya poseo y cuáles debo desarrollar?",
      "¿Quién puede ayudarme a desarrollar las habilidades sobre la vida al aire libre que necesito? ¿Cómo puedo ayudar a otras personas a aprender técnicas de vida al aire libre?",
      "Baden-Powell hablaba de \"dejar el mundo en mejores condiciones de cómo lo encontramos\". ¿Cómo llevamos eso a nuestras actividades al aire libre? ¿Tenemos actividades de bajo impacto y contaminación?"
    ]
  },
  {
    "numero": 35,
    "area": "ambiente",
    "competencia": "Reconozco a la naturaleza como una fuente de bienestar para mí y de conexión con lo trascendente.",
    "desafios": [
      {
        "codigo": "35-s1",
        "tipo": "sugerida",
        "texto": "Realizo un Rally con instancias de reflexión y conexión conmigo mismo, en un entorno natural."
      },
      {
        "codigo": "35-s2",
        "tipo": "sugerida",
        "texto": "Valoro las oportunidades que me propone la naturaleza (la brisa del viento, la fuerza del agua, la luz del fuego, el contacto con la tierra) para realizar actividades de introspección y reflexión."
      },
      {
        "codigo": "35-s3",
        "tipo": "sugerida",
        "texto": "Practico actividades como meditación, oración, yoga o técnicas de relajación en la naturaleza."
      },
      {
        "codigo": "35-s4",
        "tipo": "sugerida",
        "texto": "Aprecio los momentos en que puedo disfrutar de la belleza y la serenidad del mundo natural y me esfuerzo por cultivar una relación armoniosa con él."
      }
    ],
    "preguntasOrientadoras": [
      "En medio de las actividades, en una salida al aire libre o un campamento, ¿me doy la oportunidad de tomarme un tiempo para la reflexión, la contemplación, la meditación, etc.?",
      "¿Disfruto de las actividades al aire libre o hay cosas que no me agradan tanto? ¿Cuáles son esas cosas?"
    ]
  },
  {
    "numero": 36,
    "area": "habilidades-vida",
    "competencia": "Trabajo en mi superación personal, enfocándome en mis intereses personales.",
    "desafios": [
      {
        "codigo": "36-s1",
        "tipo": "sugerida",
        "texto": "Confecciono mi Diario de Marcha y lo reviso con regularidad."
      },
      {
        "codigo": "36-s2",
        "tipo": "sugerida",
        "texto": "Propongo actividades, proyectos y descubiertas que me ayudan a cumplir las metas propuestas en mi Diario de Marcha."
      },
      {
        "codigo": "36-s3",
        "tipo": "sugerida",
        "texto": "Evalúo mi avance en mi progresión personal al menos una vez por ciclo de programa, teniendo en cuenta las metas que me propuse y los plazos que definí."
      },
      {
        "codigo": "36-s4",
        "tipo": "sugerida",
        "texto": "Identifico en las actividades y proyectos aquellos temas sobre los que deseo aprender y los aprendizajes que obtuve por mi participación."
      },
      {
        "codigo": "36-s5",
        "tipo": "sugerida",
        "texto": "Exploro las oportunidades que me ofrecen las insignias especiales para desarrollar aquellos temas que me interesan."
      },
      {
        "codigo": "36-s6",
        "tipo": "sugerida",
        "texto": "Desarrollo una tutoría en la que ayudo a una compañera o un compañero de la Comunidad Caminante en algún tema de su progresión personal."
      },
      {
        "codigo": "36-s7",
        "tipo": "sugerida",
        "texto": "Me propongo metas para ampliar mis conocimientos planteándome desafíos personales."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles son mis metas y aspiraciones a corto y largo plazo? ¿Cómo puedo identificar aspectos en los que me gustaría mejorar o crecer personalmente?",
      "¿Cómo evalúo mi progresión personal? ¿Comprendo los desafíos de la etapa en la que me encuentro? ¿Busco superarme a mí mismo?"
    ]
  },
  {
    "numero": 37,
    "area": "habilidades-vida",
    "competencia": "Investigo y desarrollo distintas habilidades y tecnologías que me permitan adquirir experiencias prácticas y útiles para mi vida.",
    "desafios": [
      {
        "codigo": "37-s1",
        "tipo": "sugerida",
        "texto": "Identifico las habilidades y saberes que me serán útiles en el futuro profesional y busco potenciarlas."
      },
      {
        "codigo": "37-s2",
        "tipo": "sugerida",
        "texto": "Realizo cursos o talleres que me acerquen o posibiliten adquirir habilidades y/o competencias que me serán útiles en el mundo laboral (ejemplo: programación, inteligencia artificial, oficios manuales, etc.)."
      },
      {
        "codigo": "37-s3",
        "tipo": "sugerida",
        "texto": "Enseño una habilidad como tutor/a o llevo adelante un breve curso en un centro comunitario (informática, redacción de currículum, preparación de entrevistas de trabajo, etc.)."
      },
      {
        "codigo": "37-s4",
        "tipo": "sugerida",
        "texto": "Aprendo técnicas que me permitan resolver problemas y realizar arreglos en mi casa, en el grupo, en las actividades y proyectos, etc."
      }
    ],
    "preguntasOrientadoras": [
      "¿Sobre qué temas me interesa aprender? ¿Qué habilidades considero importantes para la vida en general?",
      "¿Qué dificultades tengo para cumplir las metas que me propongo? ¿A quién puedo solicitar ayuda para superar estas dificultades?",
      "¿En qué temas me considero experto/a o conocedor/a para apoyar a otras personas o ser tutor/a?"
    ]
  },
  {
    "numero": 38,
    "area": "habilidades-vida",
    "competencia": "Afronto creativamente los desafíos y problemas que se me presentan y aporto soluciones innovadoras.",
    "desafios": [
      {
        "codigo": "38-s1",
        "tipo": "sugerida",
        "texto": "Realizo o participo en una tutoría sobre ciencia, tecnología, ingeniería, arte y matemáticas (STEAM)."
      },
      {
        "codigo": "38-s2",
        "tipo": "sugerida",
        "texto": "Investigo sobre distintas formas de realizar lluvias de ideas y procesos creativos para resolver problemas. Pongo en práctica lo aprendido para resolver un problema del equipo o comunidad."
      },
      {
        "codigo": "38-s3",
        "tipo": "sugerida",
        "texto": "Propongo ideas de actividades y proyectos para realizar con mi equipo o Comunidad Caminante."
      },
      {
        "codigo": "38-s4",
        "tipo": "sugerida",
        "texto": "Busco soluciones innovadoras para aplicar a los proyectos y actividades que realizamos."
      },
      {
        "codigo": "38-s5",
        "tipo": "sugerida",
        "texto": "Aplico tecnología para mejorar las condiciones de un campamento y contribuir a la sustentabilidad, por ejemplo: cocina solar, ducha solar, potabilizador de agua, etc."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué problemas usuales encuentro en un campamento, excursión o proyecto? ¿Propusimos alguna vez una lluvia de ideas o distintos modelos para solucionarlos?",
      "¿Cuáles son algunas situaciones en las que enfrenté desafíos o problemas recientemente? ¿Qué estrategias utilizo actualmente para abordar los desafíos de manera creativa?",
      "¿Qué tecnología puedo aplicar para innovar y mejorar las actividades o campamentos?"
    ]
  },
  {
    "numero": 39,
    "area": "habilidades-vida",
    "competencia": "Me informo, exploro y experimento sobre las distintas opciones dentro del mundo del trabajo en función a mis intereses.",
    "desafios": [
      {
        "codigo": "39-s1",
        "tipo": "sugerida",
        "texto": "Realizo una lista de mis habilidades, gustos e intereses y los relaciono con áreas de empleo. Investigo sobre qué conocimientos son necesarios para las profesiones que llamaron mi atención."
      },
      {
        "codigo": "39-s2",
        "tipo": "sugerida",
        "texto": "Consulto a profesionales que trabajen en áreas que me interesan sobre su labor cotidiana y su experiencia como estudiante."
      },
      {
        "codigo": "39-s3",
        "tipo": "sugerida",
        "texto": "Utilizo recursos en línea (como sitios web, apps y plataformas de búsqueda de empleo) para investigar diferentes industrias, roles y oportunidades laborales (tareas, oficios, profesiones)."
      },
      {
        "codigo": "39-s4",
        "tipo": "sugerida",
        "texto": "Realizo actividades sobre role play y simulacros de entrevistas laborales con mi equipo o comunidad."
      },
      {
        "codigo": "39-s5",
        "tipo": "sugerida",
        "texto": "Llevo adelante o participo de un proyecto del campo de acción vocación."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué habilidades, talentos y aficiones identifico en mí mismo? ¿Cuáles me gustaría tener o desarrollar en la vida?",
      "¿Qué me apasiona? Mis pasiones reales y verdaderas, ¿hay alguna profesión que se relacione con esa pasión?",
      "¿Cuáles son las diferentes opciones de carrera que me he planteado hasta ahora? ¿Cuáles son mis objetivos a corto y largo plazo en términos de carrera y cómo puedo trabajar hacia ellos?"
    ]
  },
  {
    "numero": 40,
    "area": "habilidades-vida",
    "competencia": "Motivo y oriento a otras personas a trabajar en conjunto para lograr objetivos comunes.",
    "desafios": [
      {
        "codigo": "40-s1",
        "tipo": "sugerida",
        "texto": "Confecciono junto a mi comunidad un acuerdo de metas, objetivos claros y alcanzables para mejorar la convivencia."
      },
      {
        "codigo": "40-s2",
        "tipo": "sugerida",
        "texto": "Asumo responsabilidades y roles en mi equipo, en grupos de trabajo y en la Comunidad Caminante."
      },
      {
        "codigo": "40-s3",
        "tipo": "sugerida",
        "texto": "Asumo la responsabilidad de coordinar un grupo de trabajo durante un proyecto."
      },
      {
        "codigo": "40-s4",
        "tipo": "sugerida",
        "texto": "Realizo un proyecto en cualquiera de los campos de acción y tomo la responsabilidad de la delegación y seguimiento de tareas."
      }
    ],
    "preguntasOrientadoras": [
      "¿Por qué es importante trabajar en equipo para alcanzar objetivos comunes? ¿Cuáles son algunas de las ventajas de trabajar en equipo en comparación con trabajar de manera individual?",
      "¿Qué roles asumí en mi equipo? ¿Recibo apoyo para desempeñarlos cuando lo necesito? ¿A quién podría pedirle ayuda? ¿Ofrezco mi ayuda al resto del equipo?",
      "¿Cuáles son los puntos fuertes y habilidades únicas de cada miembro del equipo? ¿Solemos reconocer y celebrar los logros y contribuciones individuales o colectivas del equipo durante el proceso de trabajo en conjunto?"
    ]
  },
  {
    "numero": 41,
    "area": "habilidades-vida",
    "competencia": "Apoyo a otras personas para colaborar en el desarrollo de su liderazgo.",
    "desafios": [
      {
        "codigo": "41-s1",
        "tipo": "sugerida",
        "texto": "Uso la tutoría para ayudar a otras y otros a reforzar sus liderazgos y a desarrollar sus aptitudes."
      },
      {
        "codigo": "41-s2",
        "tipo": "sugerida",
        "texto": "Animo a los miembros de mi comunidad o equipo a realizar proyectos que debatan, se posicionen y fomenten el empoderamiento de niñas y mujeres."
      },
      {
        "codigo": "41-s3",
        "tipo": "sugerida",
        "texto": "Participo en talleres, cursos o campamentos de liderazgo y replico los aprendizajes en mi comunidad."
      },
      {
        "codigo": "41-s4",
        "tipo": "sugerida",
        "texto": "Con mi equipo evaluamos regularmente el desempeño de mis compañeras y compañeros en los distintos roles dentro del equipo."
      },
      {
        "codigo": "41-s5",
        "tipo": "sugerida",
        "texto": "Valoro la función del coordinador/a de equipo como esencial para llevar adelante al equipo y apoyo su trabajo."
      },
      {
        "codigo": "41-s6",
        "tipo": "sugerida",
        "texto": "Fomento el liderazgo rotativo y participativo, a diferencia del permanente y personalista."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué entiendo por liderazgo? ¿Cuáles son las cualidades de un/a líder? ¿Cómo diferencio un liderazgo positivo de uno negativo?",
      "¿Cuáles son mis experiencias con el desarrollo del liderazgo, tanto como líder o como miembro de un equipo? ¿Cómo puedo ayudar en mi equipo o Comunidad Caminante a desarrollar el liderazgo de mis compañeras y compañeros?",
      "¿Qué ejemplos de liderazgo positivo en mi propia vida o en la vida de otras personas puedo compartir como inspiración?"
    ]
  },
  {
    "numero": 42,
    "area": "habilidades-vida",
    "competencia": "Aplico técnicas y tecnologías disponibles en la vida cotidiana.",
    "desafios": [
      {
        "codigo": "42-s1",
        "tipo": "sugerida",
        "texto": "Conozco y aprendo a utilizar aplicaciones y programas informáticos, dominar herramientas de ofimática, gestión del tiempo, diseño, edición, entre otros."
      },
      {
        "codigo": "42-s2",
        "tipo": "sugerida",
        "texto": "Participo de cursos y talleres que me permitan adquirir habilidades y aprender sobre el uso de tecnología en mi vida diaria."
      },
      {
        "codigo": "42-s3",
        "tipo": "sugerida",
        "texto": "Conozco en profundidad los dispositivos que utilizo. Aprendo a configurarlos y los adapto a mis necesidades."
      },
      {
        "codigo": "42-s4",
        "tipo": "sugerida",
        "texto": "Identifico problemas técnicos domésticos e investigo cómo resolverlos de manera autónoma, dentro de mis posibilidades."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles son algunas técnicas y tecnologías que actualmente utilizo en mi vida cotidiana?",
      "¿Qué técnica o tecnología necesito o deseo aprender a aplicar? ¿Qué debo hacer para lograr esto?",
      "¿Cuáles son los lugares y ámbitos donde puedo aplicar lo conocido y aprendido? ¿Cómo puedo enseñar a otras personas a utilizar las técnicas y tecnologías que considero útiles en mi vida diaria?"
    ]
  },
  {
    "numero": 43,
    "area": "habilidades-vida",
    "competencia": "Busco y evalúo el valor de diversas fuentes de información (académicas, científicas, artísticas, populares, empíricas, ancestrales, etc.) y las aplico de manera crítica y creativa en función de la necesidad y los contextos.",
    "desafios": [
      {
        "codigo": "43-s1",
        "tipo": "sugerida",
        "texto": "Utilizo las redes sociales para una investigación o descubierta sobre un tema a elección, evaluando la credibilidad de las fuentes de información; considero la autenticidad y la autoridad de la fuente. Denuncio aquellas noticias que desinformen o sean falsas."
      },
      {
        "codigo": "43-s2",
        "tipo": "sugerida",
        "texto": "Soy consciente del tiempo que utilizo el entorno digital y puedo limitarlo para que no me haga daño. Programo tiempos límites diarios o recordatorios de descanso de ser necesarios."
      },
      {
        "codigo": "43-s3",
        "tipo": "sugerida",
        "texto": "Utilizo conscientemente los distintos canales informativos sobre temas actuales y de mi interés (portales, diarios en internet, redes sociales, servicios de mensajería) y valoro los recursos analógicos para adquirir conocimiento."
      },
      {
        "codigo": "43-s4",
        "tipo": "sugerida",
        "texto": "Explico a otras personas cómo encontrar fuentes de información de calidad y evaluar su fiabilidad, objetividad y actualidad."
      },
      {
        "codigo": "43-s5",
        "tipo": "sugerida",
        "texto": "Llevo adelante un proyecto del campo de acción arte y cultura relacionado a las fuentes de información artísticas, populares, ancestrales y patrimoniales de mi comunidad local."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué fuentes de información suelo utilizar con mayor frecuencia en mi vida diaria? ¿Me importa saber la veracidad de una información encontrada en las redes o que me comparte otra persona?",
      "¿Cómo es mi relación con las redes sociales? ¿Para qué las utilizo? ¿Son mi fuente de información confiable?",
      "La información que encuentro en las redes, ¿la aplico a mis necesidades de estudio, tiempo libre, proyectos, etc.? ¿Cómo lo hago?"
    ]
  },
  {
    "numero": 44,
    "area": "habilidades-vida",
    "competencia": "Planifico y administro responsablemente mis recursos, de forma ética.",
    "desafios": [
      {
        "codigo": "44-s1",
        "tipo": "sugerida",
        "texto": "Armo una planificación semanal o mensual para administrar mi dinero (ingresos, ahorros y gastos). Incorporo incluso aquellos servicios que utilizo pero no son mi responsabilidad (internet, luz, ropa, entre otros)."
      },
      {
        "codigo": "44-s2",
        "tipo": "sugerida",
        "texto": "Conozco y aprendo a usar las entidades financieras (apps, bancos, billeteras virtuales) que puedo utilizar."
      },
      {
        "codigo": "44-s3",
        "tipo": "sugerida",
        "texto": "Realizo acciones para solventar, en parte, mis actividades personales."
      },
      {
        "codigo": "44-s4",
        "tipo": "sugerida",
        "texto": "Me responsabilizo por la administración de los recursos económicos del equipo o de mi Comunidad al menos por un ciclo de programa, asegurando el uso eficiente de los recursos económicos y materiales."
      },
      {
        "codigo": "44-s5",
        "tipo": "sugerida",
        "texto": "Propongo ideas para el financiamiento de los proyectos de la Comunidad."
      },
      {
        "codigo": "44-s6",
        "tipo": "sugerida",
        "texto": "Uso mi dinero de manera responsable. Comprendo el peligro del uso inconsciente del dinero en apps, juegos o apuestas en red y esquemas de negocios piramidales."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo defino la responsabilidad en la administración de los recursos en mi vida? ¿Cuánta importancia le doy a los recursos?",
      "¿Cómo evito el desperdicio o el mal uso de mis recursos en la vida diaria?",
      "¿Tengo problemas en la administración del dinero? ¿Cómo identifico esto? ¿Qué puedo hacer al respecto?",
      "¿Cuáles son los principios éticos que guían mis decisiones sobre el uso de los recursos?"
    ]
  },
  {
    "numero": 45,
    "area": "habilidades-vida",
    "competencia": "Establezco prioridades en las tareas administrando el uso del tiempo y los recursos disponibles para lograr los objetivos.",
    "desafios": [
      {
        "codigo": "45-s1",
        "tipo": "sugerida",
        "texto": "Desarrollo al menos un proyecto en alguno de los campos de acción propuestos para la rama utilizando la metodología SMART (o similares) para identificar objetivos claros, específicos y medibles para un tiempo determinado."
      },
      {
        "codigo": "45-s2",
        "tipo": "sugerida",
        "texto": "Analizo estrategias de gestión del tiempo (como el método Pomodoro, principio de Pareto, listas de tareas, calendarios o aplicaciones) para administrar mis horarios y dividir los objetivos en tareas más pequeñas y alcanzables."
      },
      {
        "codigo": "45-s3",
        "tipo": "sugerida",
        "texto": "Participo activamente en la organización del calendario anual de actividades o la planificación del ciclo de programa."
      },
      {
        "codigo": "45-s4",
        "tipo": "sugerida",
        "texto": "Llevo adelante juegos o competencias (postas, concurso de nudos y amarres, concurso de armado de fuegos o claves, entre otros) donde la gestión del tiempo sea esencial para llevar adelante la actividad."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cómo organizo mi tiempo? ¿Qué herramientas utilizo para gestionar mis tiempos, tareas y responsabilidades?",
      "¿Qué dificultades tengo respecto a la organización de mi tiempo? ¿Quién o quiénes pueden ayudarme con esto?",
      "¿Cómo defino las prioridades en mi vida? ¿Qué estrategias utilizo para evitar la procrastinación y mantener el enfoque en mis objetivos?"
    ]
  },
  {
    "numero": 46,
    "area": "habilidades-vida",
    "competencia": "Encuentro momentos para descansar, distenderme, compartir con mis amistades y disfrutar de mi tiempo libre.",
    "desafios": [
      {
        "codigo": "46-s1",
        "tipo": "sugerida",
        "texto": "Organizo mi tiempo para realizar actividades recreativas, de interés personal o momentos de desconexión."
      },
      {
        "codigo": "46-s2",
        "tipo": "sugerida",
        "texto": "No le quito importancia al estrés o la ansiedad, prestando atención a los síntomas y mensajes que mi cuerpo presenta."
      },
      {
        "codigo": "46-s3",
        "tipo": "sugerida",
        "texto": "Propongo salidas y excursiones a espacios naturales, acordando tiempos de descanso y de apreciación de la naturaleza y el aire libre."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué siento cuando estoy estresada/o, ansiosa/o? ¿Y cómo me siento física y emocionalmente cuando dedico tiempo para mí mismo/a y para mis hobbies?",
      "¿Cuánto tiempo dedico actualmente a actividades de descanso y recreación en mi vida diaria? ¿Qué actividades al aire libre son las que más me gustan?",
      "¿Investigo sobre nuevas actividades para hacer en mi tiempo libre?"
    ]
  },
  {
    "numero": 47,
    "area": "habilidades-vida",
    "competencia": "Actúo de manera resiliente ante las dificultades, buscando la superación personal y colectiva.",
    "desafios": [
      {
        "codigo": "47-s1",
        "tipo": "sugerida",
        "texto": "Establezco metas en mi Diario de Marcha para aceptar los problemas y las dificultades como parte natural de mi crecimiento personal."
      },
      {
        "codigo": "47-s2",
        "tipo": "sugerida",
        "texto": "Pido ayuda o busco apoyo en mi familia, amistades o profesionales cuando es necesario. Valoro el espacio de revisión del Diario de Marcha para buscar consejos entre mis pares (miembros del equipo) y mis educadoras y educadores."
      },
      {
        "codigo": "47-s3",
        "tipo": "sugerida",
        "texto": "Realizo evaluaciones y acepto ser evaluado por las actividades que realizamos, aportando comentarios constructivos y recibiendo oportunidades para mejorar y crecer."
      }
    ],
    "preguntasOrientadoras": [
      "¿Cuáles fueron algunas de las dificultades más importantes que enfrenté en mi vida hasta ahora? ¿Cómo me sentí durante esos momentos difíciles y cómo fui superando esas situaciones?",
      "¿Cómo procedo usualmente ante las dificultades? ¿Reviso las causas de algo que salió mal? ¿Cuál es mi fuente de motivación o inspiración cuando me encuentro con desafíos difíciles?",
      "¿Qué aspectos debo mejorar para enfrentar de mejor manera las dificultades y problemas?"
    ]
  },
  {
    "numero": 48,
    "area": "habilidades-vida",
    "competencia": "Desarrollo habilidades para comunicarme de forma efectiva y respetuosa, influyendo positivamente en mi entorno y en la sociedad en general.",
    "desafios": [
      {
        "codigo": "48-s1",
        "tipo": "sugerida",
        "texto": "Modero al menos una asamblea de mi Comunidad haciendo valer y respetar todas las opiniones, promoviendo la escucha activa."
      },
      {
        "codigo": "48-s2",
        "tipo": "sugerida",
        "texto": "Investigo sobre qué habilidades son necesarias para comunicarme de manera efectiva y las pongo en práctica."
      },
      {
        "codigo": "48-s3",
        "tipo": "sugerida",
        "texto": "Valoro los órganos de gobierno y el rol de representante juvenil como espacio de aprendizaje sobre la comunicación asertiva e influencia positiva en la toma de decisiones."
      },
      {
        "codigo": "48-s4",
        "tipo": "sugerida",
        "texto": "Participo en actividades o proyectos que prioricen la comunicación afectiva en debates, charlas, presentaciones, asambleas, etc."
      }
    ],
    "preguntasOrientadoras": [
      "¿Es importante para mí comunicarme bien, ser comprendida/o y escuchada/o? ¿Hago esfuerzos en ese sentido?",
      "¿Tengo dificultades para lograr una buena comunicación? ¿Qué tengo en cuenta para lograr una buena comunicación?",
      "¿Tengo inconvenientes para hablar en público, expresar mis puntos de vista e ideas? ¿Qué tipo de dificultad encuentro? ¿Alguien puede ayudarme a superar esto?",
      "¿Qué papel juega el apoyo social en mi capacidad para superar las dificultades? ¿Por qué es importante participar y recibir evaluaciones de las cosas que hago con mi equipo o individualmente?"
    ]
  },
  {
    "numero": 49,
    "area": "habilidades-vida",
    "competencia": "Utilizo diferentes herramientas y tecnologías de comunicación para llegar a un público más amplio y diverso, promoviendo el diálogo y la colaboración entre las personas.",
    "desafios": [
      {
        "codigo": "49-s1",
        "tipo": "sugerida",
        "texto": "Organizo o participo de encuentros o actividades donde se manifiesten inquietudes, aspiraciones y creaciones artísticas de mi Comunidad."
      },
      {
        "codigo": "49-s2",
        "tipo": "sugerida",
        "texto": "Utilizo nuevas y diferentes tecnologías y herramientas de comunicación para conectarme con más personas y promover el diálogo."
      },
      {
        "codigo": "49-s3",
        "tipo": "sugerida",
        "texto": "Expreso en mi Diario de Marcha cómo será mi aprendizaje para comunicar mis opiniones y pensamientos de manera clara, respetuosa y constructiva."
      },
      {
        "codigo": "49-s4",
        "tipo": "sugerida",
        "texto": "Utilizo diferentes plataformas en línea (redes sociales, plataforma de videos y streaming o aplicaciones) para compartir pensamientos, proyectos y creaciones artísticas."
      },
      {
        "codigo": "49-s5",
        "tipo": "sugerida",
        "texto": "Participo del JOTA-JOTI (Jamboree en el aire - Jamboree en Internet), un evento para comunicarse y compartir información con scouts de todo el mundo utilizando la tecnología de radiofrecuencia como también el internet."
      }
    ],
    "preguntasOrientadoras": [
      "¿Qué herramientas o aplicaciones, que me permitan comunicar mis ideas, opiniones y creaciones en las redes, me gustaría aprender a utilizar?",
      "¿Qué ideas, pensamientos, proyectos o creaciones artísticas deseo compartir? ¿Con quiénes desearía compartirlas y para qué?"
    ]
  }
];
