/**
 * Catálogo base de etapas e hitos de progresión personal por rama
 * (programa de Scouts de Argentina). Idempotente: solo crea el catálogo en
 * ramas que todavía no tienen etapas (o que conservan el seed genérico viejo
 * sin progresos cargados); nunca pisa etapas editadas por el grupo.
 */
import { PrismaClient } from '@prisma/client';

const PROGRESION_INICIAL_POR_RAMA: Record<
  string,
  Array<{
    nombre: string;
    descripcion: string;
    color?: string;
    hitos: Array<{ titulo: string; areaCrecimiento: string }>;
  }>
> = {
  Lobatos: [
    {
      nombre: 'Lobo / Loba Pata Tierna',
      descripcion:
        'Primer tramo de la Manada (~7 años, 25% de competencias). Ambientación, elección de primeros Rastros e inicio de Especialidades.',
      color: '#F59E0B',
      hitos: [
        { titulo: 'Se integra a su seisena y conoce la Ley de la Manada y sus símbolos', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Elige su primer grupo de Rastros y comienza su Cuaderno de Caza', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Formula su Promesa de Lobato / Lobezna (cuando lo decida)', areaCrecimiento: 'Paz y Desarrollo' },
      ],
    },
    {
      nombre: 'Lobo Saltador / Loba Saltadora',
      descripcion:
        'Segundo tramo (~8 años, 50% de competencias). Nuevo grupo de Rastros y participación en descubiertas.',
      color: '#0EA5E9',
      hitos: [
        { titulo: 'Elige y desarrolla un segundo grupo de Rastros en los 4 Senderos', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa al menos de una Descubierta con la Manada', areaCrecimiento: 'Ambiente' },
        { titulo: 'Cuida su salud, higiene personal y pertenencias en actividades', areaCrecimiento: 'Salud y bienestar' },
      ],
    },
    {
      nombre: 'Lobo Rastreador / Loba Rastreadora',
      descripcion:
        'Tercer tramo (~9 años, 75% de competencias). Participación activa en Cacerías y vida de Manada.',
      color: '#8B5CF6',
      hitos: [
        { titulo: 'Elige y desarrolla un tercer grupo de Rastros en los 4 Senderos', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa al menos de una Cacería con la Manada', areaCrecimiento: 'Ambiente' },
        { titulo: 'Desarrolla alguna Especialidad o iniciativa especial', areaCrecimiento: 'Salud y bienestar' },
      ],
    },
    {
      nombre: 'Lobo Cazador / Loba Cazadora',
      descripcion:
        'Cuarto tramo (~10 años, 100% de competencias). Rol de Seisenero/a, acompañamiento a pares y Momento de Interrama y Pase a Scouts.',
      color: '#10B981',
      hitos: [
        { titulo: 'Elige y desarrolla su cuarto grupo de Rastros', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Se desempeña al menos una vez como Seisenero / Seisenera', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Ayuda a otra lobezna u otro lobato en su progresión personal', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Transita el período de Interrama y realiza su Pase a Rama Scouts', areaCrecimiento: 'Paz y Desarrollo' },
      ],
    },
  ],
  Scout: [
    {
      nombre: 'Pistas',
      descripcion:
        'Primer tramo de la Unidad Scout (~10–11 años, 25% de competencias). Ambientación, primeras 12–14 Cartas de Exploración, primer rol de Patrulla e inicio de Especialidades.',
      color: '#0D7A5F',
      hitos: [
        { titulo: 'Se integra a su Patrulla, conoce los símbolos, acuerdos y Ley Scout', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Elige su primer grupo de Cartas de Exploración (12–14) y registra en su Bitácora de Aventura', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Desempeña un rol o cargo de Patrulla al menos por un Ciclo de Programa', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Formula su Promesa Scout (cuando lo decida)', areaCrecimiento: 'Paz y Desarrollo' },
      ],
    },
    {
      nombre: 'Senda',
      descripcion:
        'Segundo tramo (~50% de competencias). Nuevo grupo de 12–14 Cartas de Exploración, nuevo rol de Patrulla y primera Descubierta.',
      color: '#B91C1C',
      hitos: [
        { titulo: 'Reorganiza sus Cartas de Exploración con un segundo grupo (12–14 competencias)', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Desempeña un rol de Patrulla diferente al de la etapa anterior', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa al menos de una Descubierta con su Patrulla o Unidad', areaCrecimiento: 'Ambiente' },
      ],
    },
    {
      nombre: 'Rumbo',
      descripcion:
        'Tercer tramo (~75% de competencias). Tercer grupo de Cartas de Exploración, Proyectos de Patrulla y Unidad y mayor protagonismo.',
      color: '#D97706',
      hitos: [
        { titulo: 'Reorganiza sus Cartas de Exploración con un tercer grupo (12–14 competencias)', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa al menos de un Proyecto de Patrulla y un Proyecto de Unidad', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Propone ideas y asume responsabilidades en el Consejo de Patrulla y Asamblea', areaCrecimiento: 'Salud y bienestar' },
      ],
    },
    {
      nombre: 'Travesía',
      descripcion:
        'Cuarto tramo (~100% de competencias). Referente en la Patrulla, Exploración de Travesía e Interrama y Pase a Caminantes (~14 años).',
      color: '#1D4ED8',
      hitos: [
        { titulo: 'Reorganiza sus Cartas de Exploración con el cuarto y último grupo de competencias', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Ha desempeñado 3 o más roles diferentes en su Patrulla', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Apoya al menos a una scout o un scout que está comenzando su progresión', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Realiza la Exploración de Travesía (excursión final con campamento)', areaCrecimiento: 'Ambiente' },
        { titulo: 'Transita el período de Interrama y realiza su Pase a Rama Caminantes', areaCrecimiento: 'Paz y Desarrollo' },
      ],
    },
  ],
  Caminante: [
    {
      nombre: 'Tierra',
      descripcion:
        'Elemento simbólico de la progresión Caminante (el/la joven elige el orden de los 4 elementos). Referencia 1er tramo: Ambientación, Diario de Marcha (12–14 fichas), Solidaridad y Rally de Aventura.',
      color: '#2E7D32',
      hitos: [
        { titulo: 'Completa el Momento de Ambientación y adhiere a la Carta de Comunidad', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Diseña su Diario de Marcha (12–14 fichas equilibradas en las 4 áreas)', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa o desarrolla un Proyecto Caminante en Solidaridad', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Participa al menos de un Rally de Aventura y realiza el Raid de Descubrimiento', areaCrecimiento: 'Ambiente' },
      ],
    },
    {
      nombre: 'Agua',
      descripcion:
        'Elemento simbólico de la progresión Caminante. Referencia 2do tramo: 25–50% de competencias en Diario de Marcha, Proyecto en Naturaleza, Rally de Descubierta y Raid de Desafío.',
      color: '#0288D1',
      hitos: [
        { titulo: 'Reformula su Diario de Marcha eligiendo un segundo grupo de fichas (~25%)', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa o desarrolla un Proyecto Caminante en Naturaleza', areaCrecimiento: 'Ambiente' },
        { titulo: 'Participa al menos de un Rally de Descubierta', areaCrecimiento: 'Ambiente' },
        { titulo: 'Realiza el Raid de Desafío (marcha con pernocte)', areaCrecimiento: 'Salud y bienestar' },
      ],
    },
    {
      nombre: 'Fuego',
      descripcion:
        'Elemento simbólico de la progresión Caminante. Referencia 3er tramo: 50–75% de competencias, Proyecto en Viaje y Aventura o Arte y Cultura, tutoría/liderazgo y Raid de Compromiso.',
      color: '#C62828',
      hitos: [
        { titulo: 'Reformula su Diario de Marcha eligiendo un tercer grupo de fichas (~25%)', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa o desarrolla un Proyecto en Viaje y Aventura o Arte y Cultura', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Realiza al menos una tutoría y/o asume un rol de liderazgo en equipo o comunidad', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Realiza el Raid de Compromiso (marcha con pernocte y acción solidaria)', areaCrecimiento: 'Paz y Desarrollo' },
      ],
    },
    {
      nombre: 'Aire',
      descripcion:
        'Elemento simbólico de la progresión Caminante (completa los 4 elementos alrededor del Sol de Mayo). Referencia 4to tramo: 75–100%, Proyecto en Vocación, liderazgo y Pase a Rovers.',
      color: '#5E35B1',
      hitos: [
        { titulo: 'Trabaja el último 25% de competencias de su Diario de Marcha', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Participa o desarrolla un Proyecto Caminante en el campo Vocación', areaCrecimiento: 'Habilidades para la vida' },
        { titulo: 'Lidera una actividad o proyecto de los campos prioritarios junto a su equipo', areaCrecimiento: 'Paz y Desarrollo' },
        { titulo: 'Completa proyectos en al menos 4 de los 5 campos y realiza el Pase a Rovers', areaCrecimiento: 'Salud y bienestar' },
      ],
    },
  ],
  Rover: [
    {
      nombre: 'Momento de Ambientación',
      descripcion:
        '3 a 4 meses aprox. Integración a la Comunidad Rover, Carta de Comunidad y diseño del primer Plan Personal (habilita el Compromiso Rover).',
      color: '#64748B',
      hitos: [
        { titulo: 'Participa regularmente y se integra a la Comunidad Rover y al equipo de educadores', areaCrecimiento: 'Sociabilidad' },
        { titulo: 'Conoce y adhiere a la Carta de Comunidad (y valores del Movimiento)', areaCrecimiento: 'Carácter' },
        { titulo: 'Diseña y presenta su primer Plan Personal', areaCrecimiento: 'Creatividad' },
      ],
    },
    {
      nombre: 'Etapa de Encuentro',
      descripcion:
        '9 a 12 meses aprox. Recibe la Insignia Encuentro al comenzar la etapa.',
      color: '#DC2626',
      hitos: [
        { titulo: 'Participa o desarrolla al menos un Proyecto Rover en el campo Solidaridad', areaCrecimiento: 'Sociabilidad' },
        { titulo: 'Participa al menos de una Descubierta', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Trabaja en su Plan Personal, evalúa avances y lo renueva', areaCrecimiento: 'Carácter' },
        { titulo: 'Se informa sobre sus Derechos Asociativos', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Etapa de Compromiso',
      descripcion:
        '9 a 12 meses aprox. Recibe la Insignia Compromiso al comenzar la etapa.',
      color: '#B91C1C',
      hitos: [
        { titulo: 'Participa o desarrolla al menos un Proyecto Rover en el campo Trabajo', areaCrecimiento: 'Carácter' },
        { titulo: 'Participa al menos de una Descubierta', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Trabaja en su Plan Personal con avances significativos, lo evalúa y renueva', areaCrecimiento: 'Creatividad' },
        { titulo: 'Realiza al menos una acción de tutoría', areaCrecimiento: 'Afectividad' },
      ],
    },
    {
      nombre: 'Momento de Reflexión de la Ruta',
      descripcion:
        'Jornada o campamento en soledad al aire libre para hacer balance y reformular el Plan Personal.',
      color: '#D97706',
      hitos: [
        { titulo: 'Revisa su trayecto en la Comunidad Rover hasta el momento', areaCrecimiento: 'Espiritualidad' },
        { titulo: 'Reformula su Plan Personal para el último tramo antes de la partida', areaCrecimiento: 'Carácter' },
      ],
    },
    {
      nombre: 'Etapa de Proyección',
      descripcion:
        '9 a 12 meses aprox. Recibe la Insignia de Proyección al comenzar la etapa.',
      color: '#991B1B',
      hitos: [
        { titulo: 'Lidera al menos un Proyecto Rover vinculado a un campo prioritario', areaCrecimiento: 'Carácter' },
        { titulo: 'Participa al menos de un Proyecto Rover en el campo Viaje', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Participa de una Descubierta y genera ideas para futuros proyectos', areaCrecimiento: 'Creatividad' },
        { titulo: 'Actúa como tutor/a de otros niños, niñas, adolescentes o jóvenes', areaCrecimiento: 'Afectividad' },
      ],
    },
    {
      nombre: 'Momento de Partida',
      descripcion:
        'Mientras transita los 22 años. Culmina el recorrido con la entrega de la Insignia de Ciudadanía.',
      color: '#0284C7',
      hitos: [
        { titulo: 'Participó en Proyectos Rovers en al menos 4 de los 5 campos prioritarios', areaCrecimiento: 'Sociabilidad' },
        { titulo: 'Incorporó el hábito de proyectar su futuro (Plan Personal)', areaCrecimiento: 'Carácter' },
        { titulo: 'Manifiesta su deseo de realizar la Partida y recibe la Insignia de Ciudadanía', areaCrecimiento: 'Espiritualidad' },
      ],
    },
  ],
};

export async function seedProgresionBase(prisma: PrismaClient): Promise<number> {
  let etapasCreadas = 0;
  for (const [nombreRama, etapas] of Object.entries(PROGRESION_INICIAL_POR_RAMA)) {
    const rama = await prisma.rama.findFirst({ where: { nombre: nombreRama }, select: { id: true } });
    if (!rama) {
      console.warn(`⚠️  Rama "${nombreRama}" no encontrada: se omite su progresión base`);
      continue;
    }
    const ramaId = rama.id;

    const etapasExistentes = await prisma.etapaProgresion.findMany({
      where: { ramaId },
      select: { id: true, nombre: true },
    });

    if (etapasExistentes.length > 0) {
      // Actualización segura: solo reemplaza el viejo seed genérico de Lobatos/Scout/Caminante/Rover,
      // o etapas sueltas sin ningún hito, si todavía no tiene NINGÚN progreso cargado en base de datos.
      const nombres = etapasExistentes.map((e) => e.nombre).sort().join('|');
      const esSeedAnterior =
        ((nombreRama === 'Caminante' || nombreRama === 'Rover') &&
          nombres === 'Compromiso|Encuentro|Proyección') ||
        (nombreRama === 'Scout' && nombres === 'Pista|Rumbo|Senda|Travesía') ||
        (nombreRama === 'Lobatos' && nombres === 'Cazador|Pata Tierna|Rastreador|Saltador');
      const sinHitos = (await prisma.hitoProgresion.count({ where: { etapa: { ramaId } } })) === 0;

      if (!esSeedAnterior && !sinHitos) continue;

      const progresosEnRama = await prisma.progresoMiembro.count({
        where: { hito: { etapa: { ramaId } } },
      });
      if (progresosEnRama > 0) continue;

      await prisma.etapaProgresion.deleteMany({ where: { ramaId } });
    }

    for (let i = 0; i < etapas.length; i++) {
      const etapa = etapas[i];
      await prisma.etapaProgresion.create({
        data: {
          ramaId,
          nombre: etapa.nombre,
          descripcion: etapa.descripcion,
          orden: i + 1,
          color: etapa.color ?? null,
          activa: true,
          hitos: {
            create: etapa.hitos.map((h, idx) => ({
              titulo: h.titulo,
              areaCrecimiento: h.areaCrecimiento,
              orden: idx + 1,
              activo: true,
            })),
          },
        },
      });
      etapasCreadas++;
    }
  }
  return etapasCreadas;
}
