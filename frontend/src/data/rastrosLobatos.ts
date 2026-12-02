/**
 * Catálogo completo en código de los 47 Rastros — Rama Lobatos y Lobeznas (Scouts de Argentina, APJ).
 *
 * Distribución por Senderos y Viejos Lobos (Guía Cap. 9 p. 287):
 * - Salud y bienestar (Sendero de la salud y el bienestar · Bagheera): Rastros 01 a 10 (10)
 * - Paz y Desarrollo (Sendero de la paz · Baloo):                      Rastros 11 a 23 (13)
 * - Ambiente (Sendero de la naturaleza · Hermano Gris):                Rastros 24 a 31 (8)
 * - Habilidades para la vida (Sendero de las habilidades · Kaa):       Rastros 32 a 47 (16)
 */
import type { AreaCartaScoutId, CartaExploracionScout } from './cartasExploracionScout';

export interface InfoSenderoLobatos {
  readonly area: AreaCartaScoutId;
  readonly sendero: string;
  readonly viejoLobo: string;
  readonly rango: string;
}

export const SENDEROS_LOBATOS: Readonly<Record<AreaCartaScoutId, InfoSenderoLobatos>> = {
  'salud-bienestar': {
    area: 'salud-bienestar',
    sendero: 'Sendero de la salud y el bienestar',
    viejoLobo: 'Bagheera',
    rango: '01 – 10',
  },
  'paz-desarrollo': {
    area: 'paz-desarrollo',
    sendero: 'Sendero de la paz',
    viejoLobo: 'Baloo',
    rango: '11 – 23',
  },
  ambiente: {
    area: 'ambiente',
    sendero: 'Sendero de la naturaleza',
    viejoLobo: 'Hermano Gris',
    rango: '24 – 31',
  },
  'habilidades-vida': {
    area: 'habilidades-vida',
    sendero: 'Sendero de las habilidades',
    viejoLobo: 'Kaa',
    rango: '32 – 47',
  },
};

export const PASOS_USO_RASTROS = [
  {
    numero: 1,
    titulo: 'Leé los Rastros',
    texto: 'Recorré los 4 Senderos junto a Bagheera, Baloo, Hermano Gris y Kaa para conocer las propuestas.',
  },
  {
    numero: 2,
    titulo: 'Preseleccioná',
    texto: 'Apartá entre 16 y 20 Rastros que llamen tu atención o te propongan un desafío nuevo.',
  },
  {
    numero: 3,
    titulo: 'Elegí 8 a 10',
    texto: 'Con ayuda de tus educadores y tu seisena, elegí de 8 a 10 Rastros equilibrados entre los 4 Senderos (~25% por etapa).',
  },
  {
    numero: 4,
    titulo: '¡A la aventura!',
    texto: 'Realizá las acciones requeridas, sumá opcionales o especialidades y anotá otras acciones en el dorso.',
  },
  {
    numero: 5,
    titulo: 'Reflexioná y celebrá',
    texto: 'Al cierre del ciclo compartí qué aprendiste, cómo te sentiste y elegí tus próximos Rastros.',
  },
] as const;

export const PREGUNTAS_REFLEXION_LOBATOS = [
  '¿Qué cosas aprendí?',
  '¿Cómo me siento?',
  '¿Qué desafíos superé?',
  '¿Qué ayuda recibí? ¿Quiénes me ayudaron?',
  '¿Disfruté de las actividades que realicé?',
] as const;

export const TOTAL_RASTROS_OFICIALES = 47;

export const RASTROS_LOBATOS: readonly CartaExploracionScout[] = [
  {
    "numero": 1,
    "area": "salud-bienestar",
    "competencia": "Elijo alimentos que me ayudan a crecer, estar sano y fuerte.",
    "desafios": [
      {
        "codigo": "01-r1",
        "tipo": "requerido",
        "texto": "Cocino algunas preparaciones simples para alimentarme (como, por ejemplo: sándwich, huevos duros, arroz, ensaladas, etc.)."
      },
      {
        "codigo": "01-r2",
        "tipo": "requerido",
        "texto": "Preparo una merienda saludable para mí, para mi familia o para mis amigas y amigos."
      },
      {
        "codigo": "01-r3",
        "tipo": "requerido",
        "texto": "Sé los pasos para higienizar los alimentos y los utensilios que utilizo."
      },
      {
        "codigo": "01-r4",
        "tipo": "requerido",
        "texto": "Me informo y comparto con otras personas sobre los distintos tipos de alimentos y nutrientes que mi cuerpo necesita."
      },
      {
        "codigo": "01-o1",
        "tipo": "opcional",
        "texto": "Elijo y selecciono para comer según el sistema de etiquetado de envase."
      },
      {
        "codigo": "01-o2",
        "tipo": "opcional",
        "texto": "Pruebo todo tipo de ingredientes, productos y alimentos."
      },
      {
        "codigo": "01-e1",
        "tipo": "especialidad_rol",
        "texto": "Realizo una especialidad de cocina."
      }
    ]
  },
  {
    "numero": 2,
    "area": "salud-bienestar",
    "competencia": "Mantengo una buena higiene personal para tener una vida saludable.",
    "desafios": [
      {
        "codigo": "02-r1",
        "tipo": "requerido",
        "texto": "Mantengo el orden y la limpieza de los lugares donde me encuentro o habito (habitación, lugar de actividades, sector de campamento, de juego)."
      },
      {
        "codigo": "02-r2",
        "tipo": "requerido",
        "texto": "Uso correctamente y cuido mi indumentaria de Lobato o Lobezna."
      },
      {
        "codigo": "02-r3",
        "tipo": "requerido",
        "texto": "Conozco y practico hábitos de higiene personal que protegen mi salud."
      },
      {
        "codigo": "02-r4",
        "tipo": "requerido",
        "texto": "Preparo mi mochila para un campamento de la Manada de un fin de semana."
      },
      {
        "codigo": "02-o1",
        "tipo": "opcional",
        "texto": "Sé por qué es importante para mi salud mantener hábitos de higiene personal."
      },
      {
        "codigo": "02-o2",
        "tipo": "opcional",
        "texto": "Me lavo las manos antes de preparar o consumir alimentos."
      },
      {
        "codigo": "02-o3",
        "tipo": "opcional",
        "texto": "Lavo mis dientes después de cada comida y antes de acostarme a dormir."
      }
    ]
  },
  {
    "numero": 3,
    "area": "salud-bienestar",
    "competencia": "Reconozco mis emociones y las expreso entendiendo cómo influyen en mí y en las demás personas.",
    "desafios": [
      {
        "codigo": "03-r1",
        "tipo": "requerido",
        "texto": "Reconozco mis emociones y sé cómo expresarlas."
      },
      {
        "codigo": "03-r2",
        "tipo": "requerido",
        "texto": "Presto atención a los gestos y comportamientos de los demás e intento comprender cómo se sienten más allá de las palabras."
      },
      {
        "codigo": "03-r3",
        "tipo": "requerido",
        "texto": "Pregunto y aprendo sobre las palabras que expresan las emociones."
      },
      {
        "codigo": "03-o1",
        "tipo": "opcional",
        "texto": "Expreso mis emociones de diversas formas (escribiendo, cantando, dibujando, jugando, etc.)."
      },
      {
        "codigo": "03-o2",
        "tipo": "opcional",
        "texto": "Dialogo con una persona de mi confianza sobre cómo me siento y lo que sucede a diario en mi vida."
      }
    ]
  },
  {
    "numero": 4,
    "area": "salud-bienestar",
    "competencia": "Cuestiono los modelos de cuerpos que veo en los medios de comunicación, en la publicidad, en el deporte y el espectáculo.",
    "desafios": [
      {
        "codigo": "04-r1",
        "tipo": "requerido",
        "texto": "Invento cuentos e historias donde los héroes y personajes principales tienen diferentes tipos de cuerpos y habilidades."
      },
      {
        "codigo": "04-r2",
        "tipo": "requerido",
        "texto": "Creo un mural junto a la Manada, con recortes e imágenes que representen diferentes cuerpos y sus fortalezas."
      },
      {
        "codigo": "04-r3",
        "tipo": "requerido",
        "texto": "Respeto, incluyo y juego con todas las niñas y los niños, más allá de su apariencia física."
      },
      {
        "codigo": "04-r4",
        "tipo": "requerido",
        "texto": "Reflexiono y cuestiono sobre los cuerpos de las personas que nos muestran en internet, redes sociales, anuncios publicitarios, programas de televisión, revistas y libros."
      }
    ]
  },
  {
    "numero": 5,
    "area": "salud-bienestar",
    "competencia": "Valoro y cuido mi cuerpo tal como es para estar saludable y evito comparaciones con el cuerpo de las demás.",
    "desafios": [
      {
        "codigo": "05-r1",
        "tipo": "requerido",
        "texto": "Sé qué debo hacer para cuidar mi cuerpo: actividad física, alimentación, sueño."
      },
      {
        "codigo": "05-r2",
        "tipo": "requerido",
        "texto": "Entiendo que no se habla del cuerpo de las otras personas."
      },
      {
        "codigo": "05-r3",
        "tipo": "requerido",
        "texto": "Hago una lista de todas las cosas que me permite hacer mi cuerpo."
      },
      {
        "codigo": "05-o1",
        "tipo": "opcional",
        "texto": "Realizo excursiones de senderismo de entre 3 y 7 km, en terrenos planos sin mucha pendiente."
      },
      {
        "codigo": "05-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad relacionada con alguna actividad física o deportiva."
      }
    ]
  },
  {
    "numero": 6,
    "area": "salud-bienestar",
    "competencia": "Expreso mis afectos de manera clara y respetuosa con mis familiares, amigas y amigos.",
    "desafios": [
      {
        "codigo": "06-r1",
        "tipo": "requerido",
        "texto": "Puedo expresar mi afecto con quienes me cuidan y quiero, en un espacio donde sienta comodidad y seguridad."
      },
      {
        "codigo": "06-r2",
        "tipo": "requerido",
        "texto": "Registro diariamente cómo me siento después de realizar, junto a mi Manada, actividades al aire libre."
      },
      {
        "codigo": "06-r3",
        "tipo": "requerido",
        "texto": "Escribo mensajes expresando agradecimiento o cariño hacia mis familiares y amistades."
      }
    ]
  },
  {
    "numero": 7,
    "area": "salud-bienestar",
    "competencia": "Cuido mi privacidad e intimidad y respeto la de las demás personas.",
    "desafios": [
      {
        "codigo": "07-r1",
        "tipo": "requerido",
        "texto": "Identifico situaciones en las que puedo sentirme incómodo o invadido."
      },
      {
        "codigo": "07-r2",
        "tipo": "requerido",
        "texto": "Sé decir NO ante una situación incómoda y cosas que no me gustan."
      },
      {
        "codigo": "07-r3",
        "tipo": "requerido",
        "texto": "Ejerzo mi derecho a establecer límites personales y que estos límites deben ser respetados por los demás."
      },
      {
        "codigo": "07-r4",
        "tipo": "requerido",
        "texto": "Entiendo que hay zonas íntimas de mi cuerpo y que hay espacios privados, como el baño, donde se resguarda mi intimidad."
      },
      {
        "codigo": "07-r5",
        "tipo": "requerido",
        "texto": "Sé que NADIE puede obligarme a guardar secretos de situaciones que me incomodan, me confundan o me hagan sentir mal."
      },
      {
        "codigo": "07-r6",
        "tipo": "requerido",
        "texto": "Sé cómo mantener mi información personal segura en entornos digitales."
      },
      {
        "codigo": "07-o1",
        "tipo": "opcional",
        "texto": "Sé que puedo pedir ayuda ante situaciones que vulneran mi intimidad o seguridad y la de mis amigas y amigos."
      },
      {
        "codigo": "07-o2",
        "tipo": "opcional",
        "texto": "Pido permiso antes de tocar a alguien, compartir información personal u objetos que no me pertenecen."
      }
    ]
  },
  {
    "numero": 8,
    "area": "salud-bienestar",
    "competencia": "Evito hacer cosas que puedan lastimarme a mí o a otras personas.",
    "desafios": [
      {
        "codigo": "08-r1",
        "tipo": "requerido",
        "texto": "Identifico las situaciones de peligro en las actividades que realizo en mi casa, en la escuela y con la Manada y tomo precauciones para evitarlas. (Realizo una lista)."
      },
      {
        "codigo": "08-r2",
        "tipo": "requerido",
        "texto": "Sé cómo protegerme del sol, del calor y de los enfriamientos en las actividades."
      },
      {
        "codigo": "08-r3",
        "tipo": "requerido",
        "texto": "Sé cómo realizar los primeros auxilios en cortes, quemaduras y pequeñas heridas."
      },
      {
        "codigo": "08-r4",
        "tipo": "requerido",
        "texto": "Puedo flotar y desplazarme en el agua."
      },
      {
        "codigo": "08-o1",
        "tipo": "opcional",
        "texto": "Respeto las reglas de circulación en la vía pública como peatón y como usuaria/o de transportes."
      },
      {
        "codigo": "08-o2",
        "tipo": "opcional",
        "texto": "Ayudo a armar y mantener un botiquín de primeros auxilios para mi Manada."
      },
      {
        "codigo": "08-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad de primeros auxilios o de seguridad en actividades."
      }
    ]
  },
  {
    "numero": 9,
    "area": "salud-bienestar",
    "competencia": "Me gustan las actividades deportivas y recreativas que comparto con mis amigas y amigos, donde me divierto y juego.",
    "desafios": [
      {
        "codigo": "09-r1",
        "tipo": "requerido",
        "texto": "Exploro diferentes deportes y actividades físicas para descubrir mis preferencias."
      },
      {
        "codigo": "09-r2",
        "tipo": "requerido",
        "texto": "Propongo juegos y actividades a mi Seisena y Manada."
      },
      {
        "codigo": "09-r3",
        "tipo": "requerido",
        "texto": "Aprendo sobre el funcionamiento del cuerpo y su cuidado en las actividades."
      },
      {
        "codigo": "09-o1",
        "tipo": "opcional",
        "texto": "Mejoro mis habilidades y destrezas realizando actividades como caminar, correr, saltar, lanzar, atrapar, rolar, trepar, etc."
      },
      {
        "codigo": "09-o2",
        "tipo": "opcional",
        "texto": "Participo en juegos y actividades físicas que incluyan a todas las personas por igual."
      },
      {
        "codigo": "09-o3",
        "tipo": "opcional",
        "texto": "Me sumo a juegos y actividades en mi barrio, escuela y club."
      },
      {
        "codigo": "09-o4",
        "tipo": "opcional",
        "texto": "Organizo un juego para compartir con mi Manada."
      },
      {
        "codigo": "09-e1",
        "tipo": "especialidad_rol",
        "texto": "Elijo y desarrollo una especialidad deportiva."
      }
    ]
  },
  {
    "numero": 10,
    "area": "salud-bienestar",
    "competencia": "Conozco acerca de mi cuerpo (órganos y sistemas), sus funciones y entiendo que es importante cuidar de ellos para sentirme bien.",
    "desafios": [
      {
        "codigo": "10-r1",
        "tipo": "requerido",
        "texto": "Conozco los principales sistemas de mi cuerpo y entiendo para qué sirven."
      },
      {
        "codigo": "10-r2",
        "tipo": "requerido",
        "texto": "Conozco las medidas de mi cuerpo y llevo un registro de cómo van cambiando."
      },
      {
        "codigo": "10-r3",
        "tipo": "requerido",
        "texto": "Conozco y sé nombrar las partes de mi cuerpo y sé cómo cuidarlas."
      },
      {
        "codigo": "10-o1",
        "tipo": "opcional",
        "texto": "Elijo y desarrollo una especialidad relacionada con deportes, gimnasia, expresión corporal, yoga, etc."
      }
    ]
  },
  {
    "numero": 11,
    "area": "paz-desarrollo",
    "competencia": "Ante una pelea o situación de conflicto recurro al diálogo para resolverla.",
    "desafios": [
      {
        "codigo": "11-r1",
        "tipo": "requerido",
        "texto": "Participo del Consejo de la Roca, escuchando atentamente las opiniones de quienes participan, esperando mi turno para hablar y expresando mis ideas de manera respetuosa."
      },
      {
        "codigo": "11-r2",
        "tipo": "requerido",
        "texto": "Ayudo en los conflictos entre mis amigas, amigos, compañeros/as de escuela, alentando a escucharse y buscar soluciones pacíficas."
      },
      {
        "codigo": "11-r3",
        "tipo": "requerido",
        "texto": "Sé cómo actuar en situaciones de bullying."
      },
      {
        "codigo": "11-o1",
        "tipo": "opcional",
        "texto": "Expreso mi opinión en la Seisena, la Manada, mi casa, la escuela."
      },
      {
        "codigo": "11-o2",
        "tipo": "opcional",
        "texto": "Identifico distintas formas de expresiones de violencia, intolerancia y exclusión en mi escuela u otros lugares que frecuento."
      },
      {
        "codigo": "11-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad o insignia especial relacionada con el diálogo y la paz."
      }
    ]
  },
  {
    "numero": 12,
    "area": "paz-desarrollo",
    "competencia": "Me intereso por la cultura de mi comunidad y mi país.",
    "desafios": [
      {
        "codigo": "12-r1",
        "tipo": "requerido",
        "texto": "Investigo leyendas, música y danzas de mi región y mi país y comparto lo que más me gusta en una Flor Roja de la Manada."
      },
      {
        "codigo": "12-r2",
        "tipo": "requerido",
        "texto": "Participo junto a mi familia o con la Manada de visitas a museos, monumentos históricos o sitios culturales para aprender sobre la historia y la cultura de mi comunidad o país."
      },
      {
        "codigo": "12-r3",
        "tipo": "requerido",
        "texto": "Aprendo a cocinar un plato típico de mi región o país."
      },
      {
        "codigo": "12-o1",
        "tipo": "opcional",
        "texto": "Participo junto a mi Manada o con mi familia de festividades típicas de la región donde vivo."
      },
      {
        "codigo": "12-o2",
        "tipo": "opcional",
        "texto": "Investigo y realizo un juego tradicional de mi región o de mi país con mi Manada."
      },
      {
        "codigo": "12-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad relacionada con la cultura."
      }
    ]
  },
  {
    "numero": 13,
    "area": "paz-desarrollo",
    "competencia": "Respeto las diversas tradiciones y expresiones culturales de las colectividades que conforman mi comunidad.",
    "desafios": [
      {
        "codigo": "13-r1",
        "tipo": "requerido",
        "texto": "Indago cuáles son las diferentes colectividades que habitan mi comunidad."
      },
      {
        "codigo": "13-r2",
        "tipo": "requerido",
        "texto": "Aprendo algunas palabras en los idiomas o dialectos de las colectividades que existen en mi comunidad."
      },
      {
        "codigo": "13-r3",
        "tipo": "requerido",
        "texto": "Participo de ferias de las colectividades que integran mi comunidad."
      },
      {
        "codigo": "13-o1",
        "tipo": "opcional",
        "texto": "Propongo visitar y conocer las distintas colectividades que integran mi comunidad."
      },
      {
        "codigo": "13-o2",
        "tipo": "opcional",
        "texto": "Realizo junto a la Manada una feria de colectividades y tradiciones."
      }
    ]
  },
  {
    "numero": 14,
    "area": "paz-desarrollo",
    "competencia": "Conozco mi historia, la de mi familia y de mi país.",
    "desafios": [
      {
        "codigo": "14-r1",
        "tipo": "requerido",
        "texto": "Sé qué significa mi nombre y cuál es su origen."
      },
      {
        "codigo": "14-r2",
        "tipo": "requerido",
        "texto": "Recopilo fotos y recuerdos familiares para crear un álbum o video que muestre la historia y las experiencias de mi familia."
      },
      {
        "codigo": "14-r3",
        "tipo": "requerido",
        "texto": "Conozco historias y relatos de mi familia."
      },
      {
        "codigo": "14-r4",
        "tipo": "requerido",
        "texto": "Me intereso por la historia de las personas que construyeron mi patria."
      },
      {
        "codigo": "14-o1",
        "tipo": "opcional",
        "texto": "Realizo un árbol genealógico de mi familia."
      },
      {
        "codigo": "14-o2",
        "tipo": "opcional",
        "texto": "Reconozco los sitios geográficos y monumentos históricos de mi provincia y mi ciudad."
      }
    ]
  },
  {
    "numero": 15,
    "area": "paz-desarrollo",
    "competencia": "Conozco mis derechos como niña o niño e identifico cuando estos son vulnerados.",
    "desafios": [
      {
        "codigo": "15-r1",
        "tipo": "requerido",
        "texto": "Conozco y difundo la Declaración de los Derechos del Niño."
      },
      {
        "codigo": "15-r2",
        "tipo": "requerido",
        "texto": "Identifico cuáles son mis derechos y los comparto con mis amigas y amigos."
      },
      {
        "codigo": "15-r3",
        "tipo": "requerido",
        "texto": "Hablo con mis educadoras, educadores y familiares cuando veo que no se respetan mis derechos."
      },
      {
        "codigo": "15-o1",
        "tipo": "opcional",
        "texto": "Identifico las instituciones y organizaciones de mi comunidad que promocionan y defienden los derechos de las niñas y los niños."
      },
      {
        "codigo": "15-o2",
        "tipo": "opcional",
        "texto": "Propongo acciones para la promoción de los derechos de los niños y las niñas."
      }
    ]
  },
  {
    "numero": 16,
    "area": "paz-desarrollo",
    "competencia": "Participo de las decisiones que me involucran y respeto los acuerdos que realizamos.",
    "desafios": [
      {
        "codigo": "16-r1",
        "tipo": "requerido",
        "texto": "Tomo decisiones en el Consejo de la Roca sobre las actividades que me interesan realizar junto a mi Manada y me hago responsable de lo que elijo."
      },
      {
        "codigo": "16-r2",
        "tipo": "requerido",
        "texto": "Participo de los Foros de Infancias y otros espacios donde se escuche a niñas y niños y expreso mis ideas y opiniones."
      },
      {
        "codigo": "16-r3",
        "tipo": "requerido",
        "texto": "Evalúo las actividades de las que participo, identificando aspectos positivos y negativos y proponiendo mejoras."
      },
      {
        "codigo": "16-r4",
        "tipo": "requerido",
        "texto": "Escucho las ideas que me comentan mis amigas y amigos sobre las actividades que quieren realizar y yo les cuento mis ideas."
      }
    ]
  },
  {
    "numero": 17,
    "area": "paz-desarrollo",
    "competencia": "Comprendo y acepto las reglas y expreso mi opinión sobre ellas.",
    "desafios": [
      {
        "codigo": "17-r1",
        "tipo": "requerido",
        "texto": "Propongo juegos y actividades y acepto las reglas que acordamos con mis amigas y amigos para llevarlas a cabo."
      },
      {
        "codigo": "17-r2",
        "tipo": "requerido",
        "texto": "Me pongo de acuerdo sobre las reglas de los juegos y actividades y las respeto."
      },
      {
        "codigo": "17-r3",
        "tipo": "requerido",
        "texto": "Respeto los acuerdos de convivencia de la Manada y propongo cambios cuando lo creo conveniente."
      },
      {
        "codigo": "17-r4",
        "tipo": "requerido",
        "texto": "Participo en un juego democrático para proponer, seleccionar, elegir y participar de las actividades."
      },
      {
        "codigo": "17-r5",
        "tipo": "requerido",
        "texto": "Conozco y respeto las normas de tránsito y las ordenanzas de mi comunidad."
      },
      {
        "codigo": "17-o1",
        "tipo": "opcional",
        "texto": "Expreso mi opinión y acuerdo con los demás niños y niñas cuando la Manada está organizando su calendario de actividades."
      },
      {
        "codigo": "17-o2",
        "tipo": "opcional",
        "texto": "Digo con respeto lo que me gusta y lo que no me gusta de las normas que hay en la Manada, en mi casa y en la escuela."
      }
    ]
  },
  {
    "numero": 18,
    "area": "paz-desarrollo",
    "competencia": "Participo e incluyo a todas las personas sin discriminarlas.",
    "desafios": [
      {
        "codigo": "18-r1",
        "tipo": "requerido",
        "texto": "Ayudo a alguien que se incorpora a la Manada a avanzar en su progresión personal."
      },
      {
        "codigo": "18-r2",
        "tipo": "requerido",
        "texto": "Propongo realizar actividades y juegos con Manadas de otros grupos scouts."
      },
      {
        "codigo": "18-r3",
        "tipo": "requerido",
        "texto": "Comparto, juego y hago actividades con todas las niñas y todos los niños por igual sin excluir a nadie."
      },
      {
        "codigo": "18-o1",
        "tipo": "opcional",
        "texto": "Propongo modificaciones o cambios en los juegos y las actividades de la Manada para que todas y todos puedan participar."
      }
    ]
  },
  {
    "numero": 19,
    "area": "paz-desarrollo",
    "competencia": "Realizo acciones solidarias para ayudar a las personas que lo necesitan y mejorar los lugares en donde vivo.",
    "desafios": [
      {
        "codigo": "19-r1",
        "tipo": "requerido",
        "texto": "Participar de acciones solidarias con mi Manada."
      },
      {
        "codigo": "19-r2",
        "tipo": "requerido",
        "texto": "Participo de una Cacería y desarrollo actividades que proponen soluciones a un problema que descubrí."
      },
      {
        "codigo": "19-o1",
        "tipo": "opcional",
        "texto": "Me sumo a actividades y proyectos que realicen organizaciones e instituciones de mi barrio para ayudar a mejorar la vida en comunidad."
      },
      {
        "codigo": "19-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo alguna especialidad o iniciativa global, regional o nacional vinculada a la solidaridad."
      }
    ]
  },
  {
    "numero": 20,
    "area": "paz-desarrollo",
    "competencia": "Observo mi entorno con atención para conocer más sobre los problemas que afectan a las personas y sus causas.",
    "desafios": [
      {
        "codigo": "20-r1",
        "tipo": "requerido",
        "texto": "Realizo una descubierta junto a mi Manada para identificar problemas que afectan a mi comunidad."
      },
      {
        "codigo": "20-r2",
        "tipo": "requerido",
        "texto": "Converso con la Manada sobre las causas de los problemas identificados en la descubierta."
      },
      {
        "codigo": "20-r3",
        "tipo": "requerido",
        "texto": "Conozco las diferentes instituciones y organizaciones (escuelas, bibliotecas, espacios comunitarios, comedores, centros de salud, etc.) de mi barrio y a qué se dedican."
      }
    ]
  },
  {
    "numero": 21,
    "area": "paz-desarrollo",
    "competencia": "Hablo con los demás sobre lo que creo y respeto lo que las otras personas creen.",
    "desafios": [
      {
        "codigo": "21-r1",
        "tipo": "requerido",
        "texto": "Indago sobre los principales aspectos de las religiones presentes en mi comunidad."
      },
      {
        "codigo": "21-r2",
        "tipo": "requerido",
        "texto": "Elijo un texto de mi confesión religiosa que me guste y se lo explico a mi Manada."
      },
      {
        "codigo": "21-r3",
        "tipo": "requerido",
        "texto": "Propongo descubiertas para visitar los lugares sagrados de las religiones presentes en mi comunidad."
      },
      {
        "codigo": "21-o1",
        "tipo": "opcional",
        "texto": "Registramos en el calendario de la Manada las celebraciones y festividades religiosas de las confesiones de quienes la integramos."
      }
    ]
  },
  {
    "numero": 22,
    "area": "paz-desarrollo",
    "competencia": "Comprendo que mis creencias se tienen que notar por la forma en que actúo y soy con las demás personas.",
    "desafios": [
      {
        "codigo": "22-r1",
        "tipo": "requerido",
        "texto": "Participo junto a mi familia de celebraciones (misas, cultos, servicios religiosos, etc.) y festividades vinculadas a mi confesión religiosa o espiritualidad."
      },
      {
        "codigo": "22-r2",
        "tipo": "requerido",
        "texto": "Recurro a oraciones de mi religión o creencia para expresar gratitud, una necesidad, alegría o tristeza de manera personal o comunitaria."
      },
      {
        "codigo": "22-r3",
        "tipo": "requerido",
        "texto": "Me preocupo porque mis creencias y enseñanzas de mi religión se noten en la forma como soy y me comporto con mis amigas y amigos de la Manada y con otras personas."
      },
      {
        "codigo": "22-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad vinculada a la espiritualidad."
      }
    ]
  },
  {
    "numero": 23,
    "area": "paz-desarrollo",
    "competencia": "Intento vivir la Ley de la Manada en mis acciones cotidianas.",
    "desafios": [
      {
        "codigo": "23-r1",
        "tipo": "requerido",
        "texto": "Conozco la Ley de la Manada e intento cumplirla en mi casa, la escuela y en mi vida diaria."
      },
      {
        "codigo": "23-r2",
        "tipo": "requerido",
        "texto": "Conozco lo que significa la Promesa del Lobato y la Lobezna."
      },
      {
        "codigo": "23-r3",
        "tipo": "requerido",
        "texto": "Me comprometo a cumplir con la Ley de la Manada."
      },
      {
        "codigo": "23-r4",
        "tipo": "requerido",
        "texto": "Conozco el significado de la Flor de Lis mundial, el saludo del Lobato y Lobeznas y las palabras mágicas que Baloo utilizaba en la selva."
      },
      {
        "codigo": "23-r5",
        "tipo": "requerido",
        "texto": "Realizo una Buena Acción a diario en mi casa, escuela, club, comunidad, etc."
      },
      {
        "codigo": "23-o1",
        "tipo": "opcional",
        "texto": "Explico el significado de la Ley de la Manada a un nuevo integrante."
      },
      {
        "codigo": "23-o2",
        "tipo": "opcional",
        "texto": "Invito a los miembros de mi Manada y Seisena a hacer Buenas Acciones en conjunto."
      }
    ]
  },
  {
    "numero": 24,
    "area": "ambiente",
    "competencia": "Cuido del planeta utilizando los recursos de forma responsable sin desperdiciar.",
    "desafios": [
      {
        "codigo": "24-r1",
        "tipo": "requerido",
        "texto": "Evito utilizar materiales de un solo uso, como plásticos y envases descartables (por ejemplo: bandejas, sorbetes y envoltorios)."
      },
      {
        "codigo": "24-r2",
        "tipo": "requerido",
        "texto": "Reduzco, reutilizo y reciclo (3R) materiales evitando el mal uso."
      },
      {
        "codigo": "24-r3",
        "tipo": "requerido",
        "texto": "Realizo la separación de basura en mi casa, Grupo Scout y en los campamentos y salidas."
      },
      {
        "codigo": "24-r4",
        "tipo": "requerido",
        "texto": "Construyo y mantengo una compostera para recuperar y aprovechar los residuos orgánicos."
      },
      {
        "codigo": "24-o1",
        "tipo": "opcional",
        "texto": "Utilizo bolsas reutilizables."
      },
      {
        "codigo": "24-o2",
        "tipo": "opcional",
        "texto": "Construyo un juguete utilizando materiales reciclados."
      },
      {
        "codigo": "24-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad o una iniciativa nacional, regional o global relacionada con la sostenibilidad ambiental, por ejemplo, Tribu Tierra."
      }
    ]
  },
  {
    "numero": 25,
    "area": "ambiente",
    "competencia": "Colaboro con otras personas en acciones de cuidado del planeta.",
    "desafios": [
      {
        "codigo": "25-r1",
        "tipo": "requerido",
        "texto": "Propongo a mis amigas, amigos de la Manada o de la escuela participar de jornadas o campañas de limpieza de espacios naturales (lagunas, lagos, ríos, mares, sierras, etc.) y espacios verdes (plazas, parques, etc.), reforestación, etc."
      },
      {
        "codigo": "25-r2",
        "tipo": "requerido",
        "texto": "Participo de una cacería ambiental junto a mi Manada."
      },
      {
        "codigo": "25-e1",
        "tipo": "especialidad_rol",
        "texto": "Realizo una de las iniciativas o desafíos ambientales que propone Scouts de Argentina o la Organización Mundial del Movimiento Scout."
      }
    ]
  },
  {
    "numero": 26,
    "area": "ambiente",
    "competencia": "Identifico algunos problemas ambientales de mi comunidad y las causas que los provocan.",
    "desafios": [
      {
        "codigo": "26-r1",
        "tipo": "requerido",
        "texto": "Realizo una descubierta sobre los problemas ambientales de la comunidad en donde vivo y sus causas."
      },
      {
        "codigo": "26-r2",
        "tipo": "requerido",
        "texto": "Sé qué es el cambio climático y sus consecuencias en mi comunidad, mi país y el mundo."
      },
      {
        "codigo": "26-o1",
        "tipo": "opcional",
        "texto": "Sé cuáles son algunas de las especies de flora y fauna en peligro de extinción en mi región y en el país y por qué ocurre esto."
      }
    ]
  },
  {
    "numero": 27,
    "area": "ambiente",
    "competencia": "Comprendo que en la naturaleza todo está relacionado y me comprometo a realizar acciones para mantenerla saludable y en equilibrio.",
    "desafios": [
      {
        "codigo": "27-r1",
        "tipo": "requerido",
        "texto": "Construyo un pequeño jardín con especies nativas para recibir a las mariposas."
      },
      {
        "codigo": "27-r2",
        "tipo": "requerido",
        "texto": "Aprendo sobre la relación de los pueblos originarios con la naturaleza (saberes ancestrales) y me informo sobre algunas prácticas que puedo aplicar."
      },
      {
        "codigo": "27-o1",
        "tipo": "opcional",
        "texto": "Con la Manada hacemos bolitas de barro rellenas de semillas de plantas nativas, tierra, nutrientes y retenedor de agua para utilizarlas para reforestar los lugares cercanos con plantas autóctonas."
      }
    ]
  },
  {
    "numero": 28,
    "area": "ambiente",
    "competencia": "Entiendo que mis acciones tienen un impacto en el planeta Tierra y me comprometo a su cuidado.",
    "desafios": [
      {
        "codigo": "28-r1",
        "tipo": "requerido",
        "texto": "Realizo actividades en la naturaleza tratando de hacer el mínimo impacto, para eso aplico los principios de \"No dejar rastros\"."
      },
      {
        "codigo": "28-r2",
        "tipo": "requerido",
        "texto": "Aprendo sobre abonos y fertilizantes naturales y los utilizo para mis plantas, huerta, macetas, etc."
      },
      {
        "codigo": "28-r3",
        "tipo": "requerido",
        "texto": "Cuido el agua potable evitando malgastarla o mal utilizarla."
      },
      {
        "codigo": "28-o1",
        "tipo": "opcional",
        "texto": "Identifico los materiales que causan un impacto negativo en la naturaleza y evito su uso."
      },
      {
        "codigo": "28-o2",
        "tipo": "opcional",
        "texto": "Apago las luces y los dispositivos electrónicos cuando no los estoy usando."
      }
    ]
  },
  {
    "numero": 29,
    "area": "ambiente",
    "competencia": "Disfruto de descubrir la diversidad que existe en la naturaleza.",
    "desafios": [
      {
        "codigo": "29-r1",
        "tipo": "requerido",
        "texto": "Conozco la flora y la fauna del lugar en donde vivo y de los lugares que acampo y obtengo muestras de hojas, huellas de animales, plumas de aves."
      },
      {
        "codigo": "29-r2",
        "tipo": "requerido",
        "texto": "Construyo un periscopio y un acuascopio para la observación de la naturaleza."
      },
      {
        "codigo": "29-r3",
        "tipo": "requerido",
        "texto": "Fotografío insectos, aves y animales en mis excursiones en la naturaleza y comparto las fotos y mis descubrimientos con la Manada, amigas, amigos y familiares."
      },
      {
        "codigo": "29-o1",
        "tipo": "opcional",
        "texto": "Realizo el levantamiento de la huella de un animal identificando al ejemplar."
      },
      {
        "codigo": "29-o2",
        "tipo": "opcional",
        "texto": "Realizo una colección de piedras y minerales, identificando y rotulando cada muestra y la comparto con mis amigas, amigos y familiares."
      },
      {
        "codigo": "29-o3",
        "tipo": "opcional",
        "texto": "Realizo un herbario para aprender qué especies de árboles y plantas existen en el lugar donde vivo."
      },
      {
        "codigo": "29-o4",
        "tipo": "opcional",
        "texto": "Propongo conocer diferentes hábitats como bosques, playas, sierras, montañas o humedales."
      },
      {
        "codigo": "29-o5",
        "tipo": "opcional",
        "texto": "Armo un terrario para observar las interacciones entre los seres vivos de mi entorno."
      },
      {
        "codigo": "29-e1",
        "tipo": "especialidad_rol",
        "texto": "Realizo una especialidad o insignia especial vinculada a la naturaleza."
      }
    ]
  },
  {
    "numero": 30,
    "area": "ambiente",
    "competencia": "Desarrollo habilidades que me permiten disfrutar de la naturaleza.",
    "desafios": [
      {
        "codigo": "30-r1",
        "tipo": "requerido",
        "texto": "Participo de campamentos, excursiones y salidas al aire libre con la Manada."
      },
      {
        "codigo": "30-r2",
        "tipo": "requerido",
        "texto": "Colaboro en el armado de la carpa en la que voy a acampar."
      },
      {
        "codigo": "30-r3",
        "tipo": "requerido",
        "texto": "Mantengo limpio y ordenado los lugares en que acampo y realizo excursiones."
      },
      {
        "codigo": "30-r4",
        "tipo": "requerido",
        "texto": "Ayudo a realizar algunas construcciones y astucias de campamento, por ejemplo: portada, tendedero, mástil, cerca."
      },
      {
        "codigo": "30-r5",
        "tipo": "requerido",
        "texto": "En las actividades al aire libre puedo orientarme utilizando el sol y por medio de una brújula."
      },
      {
        "codigo": "30-r6",
        "tipo": "requerido",
        "texto": "Llevo un registro de las noches de campamento."
      },
      {
        "codigo": "30-o1",
        "tipo": "opcional",
        "texto": "Construyo un cubil junto a mis amigas y amigos de la Manada."
      },
      {
        "codigo": "30-o2",
        "tipo": "opcional",
        "texto": "Realizo exposiciones con fotografías que he tomado en las actividades al aire libre."
      },
      {
        "codigo": "30-o3",
        "tipo": "opcional",
        "texto": "Construyo algunos juegos o juguetes con elementos de la naturaleza."
      },
      {
        "codigo": "30-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad o insignia especial relacionada con la vida al aire libre."
      }
    ]
  },
  {
    "numero": 31,
    "area": "ambiente",
    "competencia": "Descubro las maravillas de la naturaleza y me asombro por la grandeza y belleza que me rodea.",
    "desafios": [
      {
        "codigo": "31-r1",
        "tipo": "requerido",
        "texto": "Camino junto a mis amigas y amigos de la Manada en silencio por un sendero natural prestando atención a mi entorno."
      },
      {
        "codigo": "31-r2",
        "tipo": "requerido",
        "texto": "Dedico tiempo a escuchar los sonidos y percibir los olores de la naturaleza a mi alrededor."
      },
      {
        "codigo": "31-r3",
        "tipo": "requerido",
        "texto": "Realizo una excursión nocturna con la Manada e identifico algunas estrellas o constelaciones."
      },
      {
        "codigo": "31-r4",
        "tipo": "requerido",
        "texto": "Observo las nubes en el cielo y me animo a descubrir formas."
      },
      {
        "codigo": "31-o1",
        "tipo": "opcional",
        "texto": "Comparto con mis compañeras y compañeros, amigas y amigos y familiares grabaciones de los sonidos de la naturaleza que pude capturar y conservar."
      },
      {
        "codigo": "31-o2",
        "tipo": "opcional",
        "texto": "Propongo actividades donde podamos tocar, sentir y observar elementos naturales como piedras, hojas, agua y flores."
      },
      {
        "codigo": "31-o3",
        "tipo": "opcional",
        "texto": "Realizo un paseo descalzo por la hierba, la arena, la tierra, el agua y cuento a mis amigas y amigos mis sensaciones."
      },
      {
        "codigo": "31-o4",
        "tipo": "opcional",
        "texto": "Me detengo a mirar un atardecer o un amanecer."
      }
    ]
  },
  {
    "numero": 32,
    "area": "habilidades-vida",
    "competencia": "Me intereso por aprender cosas nuevas.",
    "desafios": [
      {
        "codigo": "32-r1",
        "tipo": "requerido",
        "texto": "Realizo junto a mi Manada, familia, amigas y amigos visitas a museos, parques naturales, lugares históricos o culturales u otras instituciones educativas."
      },
      {
        "codigo": "32-r2",
        "tipo": "requerido",
        "texto": "Propongo experimentos científicos interesantes y divertidos para realizar junto con mis compañeras y compañeros (cristales, arco iris, burbujas, volcanes, obtención de colorantes naturales, etc.)."
      },
      {
        "codigo": "32-r3",
        "tipo": "requerido",
        "texto": "Leo libros, veo películas y documentales de diferentes géneros y temáticas."
      },
      {
        "codigo": "32-o1",
        "tipo": "opcional",
        "texto": "Construyo y organizo mi propia biblioteca."
      },
      {
        "codigo": "32-o2",
        "tipo": "opcional",
        "texto": "Busco y escucho distintos géneros de música, ritmos musicales nuevos."
      },
      {
        "codigo": "32-o3",
        "tipo": "opcional",
        "texto": "Realizo actividades artísticas, como pintura, música o teatro."
      },
      {
        "codigo": "32-o4",
        "tipo": "opcional",
        "texto": "Organizo juegos de ingenio y rompecabezas."
      },
      {
        "codigo": "32-e1",
        "tipo": "especialidad_rol",
        "texto": "Me propongo desarrollar una especialidad o insignia especial."
      }
    ]
  },
  {
    "numero": 33,
    "area": "habilidades-vida",
    "competencia": "Utilizo diferentes herramientas y busco soluciones para resolver situaciones cotidianas.",
    "desafios": [
      {
        "codigo": "33-r1",
        "tipo": "requerido",
        "texto": "Sé elegir y usar las herramientas adecuadas (como tijeras, destornilladores, martillos, pinzas o alicates) para reparar objetos y construir elementos útiles, como un refugio para animales, un cajón de compostaje, un almácigo, un hotel para insectos o un bebedero para aves, entre otros."
      },
      {
        "codigo": "33-r2",
        "tipo": "requerido",
        "texto": "Indago sobre la existencia de aplicaciones y herramientas digitales que nos permitan resolver problemas que se nos presenten en la vida diaria (GPS, brújula, buscadores, IA, etc.)."
      },
      {
        "codigo": "33-o1",
        "tipo": "opcional",
        "texto": "Sé cómo utilizar y cuidar herramientas, consultando sus manuales, tutoriales virtuales, preguntando a alguien que sepa utilizarlas o aprendiendo de un experto."
      },
      {
        "codigo": "33-o2",
        "tipo": "opcional",
        "texto": "Me intereso por aprender a utilizar los electrodomésticos que son útiles para las labores cotidianas que realizo."
      }
    ]
  },
  {
    "numero": 34,
    "area": "habilidades-vida",
    "competencia": "Me enfrento a desafíos y problemas, encuentro soluciones creativas para resolverlos.",
    "desafios": [
      {
        "codigo": "34-r1",
        "tipo": "requerido",
        "texto": "Propongo realizar junto a mi Manada cacerías que planteen soluciones creativas a problemas simples y cotidianos de manera ecológica y sustentable."
      },
      {
        "codigo": "34-r2",
        "tipo": "requerido",
        "texto": "Conozco y utilizo claves, códigos simples y sencillos para comunicarme con mis amigas y amigos de la Manada."
      },
      {
        "codigo": "34-r3",
        "tipo": "requerido",
        "texto": "Sigo señales de pista en un sendero de 1 km."
      },
      {
        "codigo": "34-o1",
        "tipo": "opcional",
        "texto": "Colaboro con el mantenimiento de los materiales de juego y del lugar donde realizamos actividades."
      }
    ]
  },
  {
    "numero": 35,
    "area": "habilidades-vida",
    "competencia": "Conozco diferentes profesiones y oficios.",
    "desafios": [
      {
        "codigo": "35-r1",
        "tipo": "requerido",
        "texto": "Identifico las profesiones y oficios de mis familiares, mis conocidos y de las personas adultas de mi Grupo Scout."
      },
      {
        "codigo": "35-r2",
        "tipo": "requerido",
        "texto": "Identifico los oficios más comunes que realizan las personas de mi comunidad."
      },
      {
        "codigo": "35-o1",
        "tipo": "opcional",
        "texto": "Mantenemos junto a la Manada una lista actualizada de las habilidades, profesiones y oficios de los papás, mamás y familiares de lobatos y lobeznas para pedir su ayuda si necesitamos."
      },
      {
        "codigo": "35-o2",
        "tipo": "opcional",
        "texto": "Realizo una agenda con los contactos de profesionales y técnicos que conozco y sus datos que le puedan ser útiles a mi familia (médico, electricista, plomero, carpintero, enfermero, seguridad, maestra, bicicletero, etc.)."
      },
      {
        "codigo": "35-o3",
        "tipo": "opcional",
        "texto": "Propongo hacer una descubierta sobre profesiones u oficios."
      }
    ]
  },
  {
    "numero": 36,
    "area": "habilidades-vida",
    "competencia": "Descubro mis intereses y habilidades realizando pasatiempos y especialidades.",
    "desafios": [
      {
        "codigo": "36-r1",
        "tipo": "requerido",
        "texto": "Hago una lista de mis pasatiempos, intereses y conocimientos que pueden convertirse en habilidades."
      },
      {
        "codigo": "36-r2",
        "tipo": "requerido",
        "texto": "Indago en la lista de especialidades y elijo alguna para desarrollar."
      },
      {
        "codigo": "36-o1",
        "tipo": "opcional",
        "texto": "Pregunto a una lobezna o lobato que haya desarrollado una especialidad cómo lograr una."
      }
    ]
  },
  {
    "numero": 37,
    "area": "habilidades-vida",
    "competencia": "Me responsabilizo por distintas tareas en mi Manada y Seisena.",
    "desafios": [
      {
        "codigo": "37-r1",
        "tipo": "requerido",
        "texto": "Participo regularmente de las actividades de mi Manada."
      },
      {
        "codigo": "37-r2",
        "tipo": "requerido",
        "texto": "Me hago responsable de tareas para mi Manada y Seisena."
      },
      {
        "codigo": "37-r3",
        "tipo": "requerido",
        "texto": "Propongo ideas de actividades para hacer con mi Manada."
      },
      {
        "codigo": "37-o1",
        "tipo": "opcional",
        "texto": "Me intereso por aprender habilidades para poder comunicarme, escuchar, guiar y ayudar a otros en las actividades que realizo en mi vida cotidiana."
      },
      {
        "codigo": "37-o2",
        "tipo": "opcional",
        "texto": "Motivo la participación de mis amigas y amigos en las actividades y juegos que realizamos con mi Seisena y mi Manada, aceptando las ideas de todos y todas."
      },
      {
        "codigo": "37-o3",
        "tipo": "opcional",
        "texto": "Cumplo con un rol o tarea particular en un juego o actividad determinada."
      }
    ]
  },
  {
    "numero": 38,
    "area": "habilidades-vida",
    "competencia": "Desempeño el rol de seisenera o seisenero y apoyo a otras lobeznas y otros lobatos para que lo hagan.",
    "desafios": [
      {
        "codigo": "38-r1",
        "tipo": "requerido",
        "texto": "Me propongo ser seisenero/a de mi Seisena al menos por un ciclo de programa."
      },
      {
        "codigo": "38-r2",
        "tipo": "requerido",
        "texto": "Acepto que otros me guíen y ayuden a realizar una tarea, actividad o juego en la Seisena y la Manada."
      },
      {
        "codigo": "38-r3",
        "tipo": "requerido",
        "texto": "Ayudo y colaboro con mi seisenera o seisenero."
      }
    ]
  },
  {
    "numero": 39,
    "area": "habilidades-vida",
    "competencia": "Uso programas y aplicaciones que me ayudan en mi vida cotidiana.",
    "desafios": [
      {
        "codigo": "39-r1",
        "tipo": "requerido",
        "texto": "Utilizo diferentes aplicaciones y programas (con autorización de los adultos de mi familia) que me ayudan a resolver tareas y problemas."
      },
      {
        "codigo": "39-r2",
        "tipo": "requerido",
        "texto": "Utilizo una aplicación o programa para realizar una tarea para la Manada."
      },
      {
        "codigo": "39-o1",
        "tipo": "opcional",
        "texto": "Investigo herramientas y recursos de internet para resolver trabajos o proyectos escolares."
      },
      {
        "codigo": "39-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad vinculada a la informática."
      }
    ]
  },
  {
    "numero": 40,
    "area": "habilidades-vida",
    "competencia": "Busco información en diferentes fuentes (libros, revistas, sitios web, videos...) y me aseguro de que sea útil y verdadera antes de usarla o compartirla.",
    "desafios": [
      {
        "codigo": "40-r1",
        "tipo": "requerido",
        "texto": "Sé utilizar palabras claves para la búsqueda de la información en internet."
      },
      {
        "codigo": "40-r2",
        "tipo": "requerido",
        "texto": "Evalúo y verifico la calidad de las fuentes de acuerdo al tipo de trabajo o actividad que estoy desarrollando."
      },
      {
        "codigo": "40-r3",
        "tipo": "requerido",
        "texto": "Utilizo correctamente un buscador de internet para buscar aquellos temas que me interesan."
      },
      {
        "codigo": "40-o1",
        "tipo": "opcional",
        "texto": "Busco información sobre temas que deseo conocer más sobre temas de los scouts."
      },
      {
        "codigo": "40-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad vinculada a la información o comunicación."
      }
    ]
  },
  {
    "numero": 41,
    "area": "habilidades-vida",
    "competencia": "Soy responsable en el uso de los dispositivos tecnológicos y los utilizo de manera segura.",
    "desafios": [
      {
        "codigo": "41-r1",
        "tipo": "requerido",
        "texto": "Conozco los posibles riesgos en el uso de internet y de las redes y tomo precauciones para cuidarme de ellos."
      },
      {
        "codigo": "41-r2",
        "tipo": "requerido",
        "texto": "Sé qué hacer si sufro ciberacoso o si lo sufre una amiga o amigo."
      },
      {
        "codigo": "41-r3",
        "tipo": "requerido",
        "texto": "Comprendo que puedo causar daño a otras personas con el mal uso de internet y de las redes sociales."
      },
      {
        "codigo": "41-o1",
        "tipo": "opcional",
        "texto": "Acuerdo con mi familia tiempos de uso y momentos donde no están presentes los dispositivos (celular, computadora, tablet) por ejemplo, el horario de comida o de juegos."
      },
      {
        "codigo": "41-o2",
        "tipo": "opcional",
        "texto": "Complemento el tiempo en pantalla con otras actividades."
      }
    ]
  },
  {
    "numero": 42,
    "area": "habilidades-vida",
    "competencia": "Sé usar el dinero y utilizar mis recursos de manera responsable.",
    "desafios": [
      {
        "codigo": "42-r1",
        "tipo": "requerido",
        "texto": "Identifico y reconozco la moneda de curso legal de mi país, sus billetes, monedas y su valor."
      },
      {
        "codigo": "42-r2",
        "tipo": "requerido",
        "texto": "Conozco el costo de las cosas que quiero comprar y ahorro dinero para adquirirlo."
      },
      {
        "codigo": "42-r3",
        "tipo": "requerido",
        "texto": "Realizo compras, sé cómo pagar y cómo calcular el vuelto que debo recibir."
      },
      {
        "codigo": "42-o1",
        "tipo": "opcional",
        "texto": "Acompaño a mi familia al almacén, supermercado o tienda para saber cómo se realizan las compras."
      },
      {
        "codigo": "42-o2",
        "tipo": "opcional",
        "texto": "Pienso en cómo obtener dinero para las actividades de la Manada, identificando cuáles son los gastos y las ganancias."
      }
    ]
  },
  {
    "numero": 43,
    "area": "habilidades-vida",
    "competencia": "Organizo mis tiempos en las distintas actividades y responsabilidades, teniendo en cuenta mi tiempo libre y de juego.",
    "desafios": [
      {
        "codigo": "43-r1",
        "tipo": "requerido",
        "texto": "Sé utilizar el calendario para organizar mi tiempo."
      },
      {
        "codigo": "43-r2",
        "tipo": "requerido",
        "texto": "Confecciono una agenda donde llevo anotado las cosas que debo realizar, los eventos a los cuales debo asistir y las reuniones en las que acuerdo participar."
      },
      {
        "codigo": "43-r3",
        "tipo": "requerido",
        "texto": "Aprendo cómo se utiliza una lista de chequeo."
      },
      {
        "codigo": "43-o1",
        "tipo": "opcional",
        "texto": "Reviso mi progresión personal y mantengo al día mi Cuaderno de Caza."
      },
      {
        "codigo": "43-o2",
        "tipo": "opcional",
        "texto": "Hago las tareas que me dan en la escuela a tiempo y con calma."
      },
      {
        "codigo": "43-o3",
        "tipo": "opcional",
        "texto": "Organizo mi tiempo con las distintas cosas que tengo que hacer en el día: jugar, estudiar, hacer cosas que me gustan, colaborar en mi casa."
      },
      {
        "codigo": "43-o4",
        "tipo": "opcional",
        "texto": "Duermo las horas que necesito para descansar bien."
      }
    ]
  },
  {
    "numero": 44,
    "area": "habilidades-vida",
    "competencia": "Me propongo tareas que ayudan a superar mis dificultades.",
    "desafios": [
      {
        "codigo": "44-r1",
        "tipo": "requerido",
        "texto": "Reviso mi progresión personal, me doy cuenta de las cosas que hice bien y las que no me salieron como yo esperaba."
      },
      {
        "codigo": "44-r2",
        "tipo": "requerido",
        "texto": "Sé en qué cosas debo mejorar y me propongo nuevas metas en mi progresión personal."
      },
      {
        "codigo": "44-o1",
        "tipo": "opcional",
        "texto": "Pido ayuda a mis amigas y amigos o una persona adulta de mi confianza cuando la necesito."
      },
      {
        "codigo": "44-o2",
        "tipo": "opcional",
        "texto": "Festejo los desafíos que supero y acepto cuando las cosas no me salen bien para poder mejorarlas."
      }
    ]
  },
  {
    "numero": 45,
    "area": "habilidades-vida",
    "competencia": "Pido ayuda y también ayudo a los demás para enfrentar algunas dificultades.",
    "desafios": [
      {
        "codigo": "45-r1",
        "tipo": "requerido",
        "texto": "Aprendo a reconocer lo que puedo hacer y lo que todavía no está a mi alcance, en las actividades en las que participo."
      },
      {
        "codigo": "45-r2",
        "tipo": "requerido",
        "texto": "Pido ayuda a mis amigas, amigos y personas adultas de confianza cuando la necesito."
      },
      {
        "codigo": "45-r3",
        "tipo": "requerido",
        "texto": "Ayudo a mis compañeras y compañeros de la Manada en su progresión personal."
      },
      {
        "codigo": "45-o1",
        "tipo": "opcional",
        "texto": "Participo de simulacros de situaciones cotidianas que podemos sufrir en casa, la escuela o la calle, donde mis amigas y amigos y yo podamos aprender los pasos necesarios para ayudarnos."
      },
      {
        "codigo": "45-o2",
        "tipo": "opcional",
        "texto": "Ayudo a mis compañeras, compañeros, amigas y amigos en terrenos difíciles o a superar obstáculos, durante caminatas y salidas."
      },
      {
        "codigo": "45-o3",
        "tipo": "opcional",
        "texto": "Participo en el acondicionamiento de los lugares de campamento, ayudando a cargar y descargar, acomodando el material, limpiando el terreno, manteniendo el orden y la limpieza, etc."
      },
      {
        "codigo": "45-e1",
        "tipo": "especialidad_rol",
        "texto": "Realizo alguna especialidad en estos campos: primeros auxilios, RCP, socorrista, etc."
      }
    ]
  },
  {
    "numero": 46,
    "area": "habilidades-vida",
    "competencia": "Expreso mis ideas de forma clara y amable, y escucho a los demás con atención y respeto.",
    "desafios": [
      {
        "codigo": "46-r1",
        "tipo": "requerido",
        "texto": "Expreso mis ideas en el Consejo de la Roca y en la Seisena y escucho con atención y respeto las ideas de lobatos, lobeznas y personas adultas."
      },
      {
        "codigo": "46-r2",
        "tipo": "requerido",
        "texto": "Converso con mis amigas y amigos y me animo a plantear mis puntos de vista y dar mis opiniones."
      },
      {
        "codigo": "46-r3",
        "tipo": "requerido",
        "texto": "Presto atención a otras personas cuando me piden que los escuche porque quieren contarme algo importante para ellas."
      },
      {
        "codigo": "46-o1",
        "tipo": "opcional",
        "texto": "Propongo participar de un J.O.T.A. / J.O.T.I. con mi Manada."
      },
      {
        "codigo": "46-o2",
        "tipo": "opcional",
        "texto": "Durante caminatas u otras actividades al aire libre, observo la naturaleza y comparto las observaciones y mis pensamientos con el grupo."
      },
      {
        "codigo": "46-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo algunas especialidades que tengan como temática la expresión y la comunicación: locutor/a, periodista, pintor, músico, bailarín, escultor, etc."
      }
    ]
  },
  {
    "numero": 47,
    "area": "habilidades-vida",
    "competencia": "Expreso mis emociones y sentimientos de diversos medios artísticos.",
    "desafios": [
      {
        "codigo": "47-r1",
        "tipo": "requerido",
        "texto": "Junto a mi Manada aprendemos canciones, danzas, ritmos y aplausos para utilizar en veladas y fogones."
      },
      {
        "codigo": "47-r2",
        "tipo": "requerido",
        "texto": "Escribo historias, invento personajes, diálogos y conflictos, situaciones dramáticas, cómicas, etc."
      },
      {
        "codigo": "47-r3",
        "tipo": "requerido",
        "texto": "Investigo, reconozco y utilizo distintas formas de expresión de mis ideas y sentimientos: pintura, música, video, expresión corporal, fotografía, danzas, historietas, tallado, etc."
      },
      {
        "codigo": "47-o1",
        "tipo": "opcional",
        "texto": "Propongo representar con disfraces y escenografías las historias del Libro de las Tierras Vírgenes en veladas o fogones."
      },
      {
        "codigo": "47-o2",
        "tipo": "opcional",
        "texto": "Construyo un instrumento musical con material reciclado."
      },
      {
        "codigo": "47-e1",
        "tipo": "especialidad_rol",
        "texto": "Desarrollo una especialidad relacionada con el arte y la expresión."
      }
    ]
  }
];
