/**
 * Seed de datos iniciales obligatorios del Grupo Scout (AGENTS.md §5).
 *
 * - Es idempotente: puede ejecutarse varias veces sin duplicar registros.
 * - Este archivo es la ÚNICA fuente de los valores iniciales; la aplicación
 *   siempre los lee desde la base de datos (regla "CERO HARDCODING").
 *
 * Ejecutar con: npx prisma db seed
 */
import 'dotenv/config';
import { AlcanceRol, PrismaClient, TipoCuenta, TipoRubro, TipoUnidad } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { CATALOGO_PERMISOS } from '../src/common/scope/permisos-catalogo.js';
import { seedPlantillaOficial } from './plantilla-oficial-2026.js';
import { seedDemo } from './seed-demo.js';

const prisma = new PrismaClient();

// ---------------------------------------------------------------------------
// 1. Ramas (programa pedagógico + rango de edad)
// ---------------------------------------------------------------------------
const RAMAS = [
  { nombre: 'Lobatos', edadMinima: 7, edadMaxima: 9, ordenProgresion: 1 },
  { nombre: 'Scout', edadMinima: 10, edadMaxima: 13, ordenProgresion: 2 },
  { nombre: 'Caminante', edadMinima: 14, edadMaxima: 17, ordenProgresion: 3 },
  { nombre: 'Rover', edadMinima: 18, edadMaxima: 21, ordenProgresion: 4 },
] as const;

// ---------------------------------------------------------------------------
// 2. Unidades organizativas (secciones / ramas reales del grupo)
// ---------------------------------------------------------------------------
const UNIDADES: { nombre: string; tipo: TipoUnidad; rama: string | null }[] = [
  { nombre: 'Rama Lobatos', tipo: TipoUnidad.SECCION_RAMA, rama: 'Lobatos' },
  { nombre: 'Rama Scout Cura Brochero', tipo: TipoUnidad.SECCION_RAMA, rama: 'Scout' },
  { nombre: 'Rama Scout Inakayal', tipo: TipoUnidad.SECCION_RAMA, rama: 'Scout' },
  { nombre: 'Rama Caminantes', tipo: TipoUnidad.SECCION_RAMA, rama: 'Caminante' },
  { nombre: 'Rama Rovers', tipo: TipoUnidad.SECCION_RAMA, rama: 'Rover' },
  { nombre: 'Jefatura de Grupo', tipo: TipoUnidad.JEFATURA, rama: null },
  { nombre: 'Educadores Sin Rama / Equipo de Apoyo', tipo: TipoUnidad.SIN_RAMA_APOYO, rama: null },
];

// ---------------------------------------------------------------------------
// 3. Catálogo de permisos (fuente única compartida con OrganizacionService)
// ---------------------------------------------------------------------------
const PERMISOS: readonly { clave: string; descripcion: string }[] = CATALOGO_PERMISOS.map((p) => ({
  clave: p.clave,
  descripcion: p.descripcion,
}));

// ---------------------------------------------------------------------------
// 4. Roles base y sus permisos por defecto
// ---------------------------------------------------------------------------
const ROLES: {
  nombre: string;
  alcancePorDefecto: AlcanceRol;
  tipoMiembro: 'PROTAGONISTA' | 'EDUCADOR';
  requiereRama: boolean;
  tipoUnidad: TipoUnidad;
  esSistema: boolean;
  permisos: string[] | 'TODOS';
}[] = [
  {
    nombre: 'Protagonista',
    alcancePorDefecto: AlcanceRol.PROPIO,
    tipoMiembro: 'PROTAGONISTA',
    requiereRama: true,
    tipoUnidad: TipoUnidad.SECCION_RAMA,
    esSistema: true,
    permisos: ['padron.ver', 'padron.editar', 'legajos.ver', 'legajos.editar', 'cobranzas.ver', 'eventos.ver', 'avisos.ver', 'campamentos.ver', 'asistencia.ver', 'calendario.ver', 'biblioteca.ver', 'progresion.ver'],
  },
  {
    nombre: 'Educador de Rama',
    alcancePorDefecto: AlcanceRol.UNIDAD,
    tipoMiembro: 'EDUCADOR',
    requiereRama: true,
    tipoUnidad: TipoUnidad.SECCION_RAMA,
    esSistema: true,
    permisos: [
      'organizacion.ver',
      'roles.ver',
      'padron.ver',
      'padron.editar',
      'pases.ver',
      'pases.editar',
      'legajos.ver',
      'legajos.editar',
      'cobranzas.ver',
      'cobranzas.editar',
      'planes.ver',
      'planes.editar',
      'caja.ver',
      'caja.editar',
      'eventos.ver',
      'eventos.editar',
      'avisos.ver',
      'avisos.editar',
      'campamentos.ver',
      'campamentos.editar',
      'asistencia.ver',
      'asistencia.editar',
      'calendario.ver',
      'calendario.editar',
      'biblioteca.ver',
      'biblioteca.editar',
      'progresion.ver',
      'progresion.editar',
    ],
  },
  {
    nombre: 'Jefe de Grupo',
    alcancePorDefecto: AlcanceRol.GLOBAL,
    tipoMiembro: 'EDUCADOR',
    requiereRama: false,
    tipoUnidad: TipoUnidad.JEFATURA,
    esSistema: true,
    permisos: 'TODOS',
  },
  {
    // GLOBAL pero con permisos acotados (solo lectura + edición de legajos)
    nombre: 'Educador Sin Rama',
    alcancePorDefecto: AlcanceRol.GLOBAL,
    tipoMiembro: 'EDUCADOR',
    requiereRama: false,
    tipoUnidad: TipoUnidad.SIN_RAMA_APOYO,
    esSistema: false,
    permisos: [
      'organizacion.ver',
      'roles.ver',
      'padron.ver',
      'legajos.ver',
      'legajos.editar',
      'cobranzas.ver',
      'eventos.ver',
      'avisos.ver',
      'campamentos.ver',
      'asistencia.ver',
      'calendario.ver',
      'biblioteca.ver',
      'progresion.ver',
    ],
  },
  {
    nombre: 'Tesorero',
    alcancePorDefecto: AlcanceRol.GLOBAL,
    tipoMiembro: 'EDUCADOR',
    requiereRama: false,
    tipoUnidad: TipoUnidad.JEFATURA,
    esSistema: false,
    permisos: [
      'organizacion.ver',
      'roles.ver',
      'padron.ver',
      'cobranzas.ver',
      'cobranzas.editar',
      'planes.ver',
      'planes.editar',
      'caja.ver',
      'caja.editar',
      'eventos.ver',
      'eventos.editar',
      'avisos.ver',
      'avisos.editar',
      'campamentos.ver',
      'campamentos.editar',
      'asistencia.ver',
      'calendario.ver',
      'calendario.editar',
      'biblioteca.ver',
      'biblioteca.editar',
      'progresion.ver',
    ],
  },
  {
    nombre: 'Secretaría / Legajos',
    alcancePorDefecto: AlcanceRol.GLOBAL,
    tipoMiembro: 'EDUCADOR',
    requiereRama: false,
    tipoUnidad: TipoUnidad.JEFATURA,
    esSistema: false,
    permisos: [
      'organizacion.ver',
      'organizacion.editar',
      'roles.ver',
      'padron.ver',
      'padron.editar',
      'pases.ver',
      'pases.editar',
      'legajos.ver',
      'legajos.editar',
      'plantillas.ver',
      'plantillas.editar',
      'avisos.ver',
      'avisos.editar',
      'campamentos.ver',
      'campamentos.editar',
      'asistencia.ver',
      'calendario.ver',
      'calendario.editar',
      'biblioteca.ver',
      'biblioteca.editar',
      'progresion.ver',
      'progresion.editar',
    ],
  },
  {
    nombre: 'Organizador de Eventos',
    alcancePorDefecto: AlcanceRol.GLOBAL,
    tipoMiembro: 'EDUCADOR',
    requiereRama: false,
    tipoUnidad: TipoUnidad.JEFATURA,
    esSistema: false,
    permisos: [
      'organizacion.ver',
      'roles.ver',
      'padron.ver',
      'eventos.ver',
      'eventos.editar',
      'cobranzas.ver',
      'cobranzas.editar',
      'avisos.ver',
      'avisos.editar',
      'campamentos.ver',
      'campamentos.editar',
      'asistencia.ver',
      'calendario.ver',
      'calendario.editar',
      'biblioteca.ver',
      'biblioteca.editar',
      'progresion.ver',
    ],
  },
];

async function seedRamas(): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const r of RAMAS) {
    const existente = await prisma.rama.findFirst({ where: { nombre: r.nombre } });
    const rama = existente
      ? await prisma.rama.update({ where: { id: existente.id }, data: { ...r } })
      : await prisma.rama.create({ data: { ...r } });
    ids.set(rama.nombre, rama.id);
  }
  return ids;
}

async function seedUnidades(ramaIds: Map<string, number>): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  const nombresAntiguos: Record<string, string> = {
    'Rama Lobatos': 'Lobatos',
    'Rama Scout Cura Brochero': 'Unidad Scout Cura Brochero',
    'Rama Scout Inakayal': 'Unidad Scout Inakayal',
    'Rama Caminantes': 'Caminante',
    'Rama Rovers': 'Rover',
  };

  for (const u of UNIDADES) {
    const ramaId = u.rama ? ramaIds.get(u.rama) ?? null : null;
    if (u.rama && ramaId === null) throw new Error(`Rama "${u.rama}" no encontrada`);

    const data = { nombre: u.nombre, tipo: u.tipo, ramaId };
    const nombreViejo = nombresAntiguos[u.nombre];
    const existente = await prisma.unidadOrganizativa.findFirst({
      where: {
        OR: [
          { nombre: u.nombre },
          ...(nombreViejo ? [{ nombre: nombreViejo }] : []),
        ],
      },
    });
    const unidad = existente
      ? await prisma.unidadOrganizativa.update({ where: { id: existente.id }, data })
      : await prisma.unidadOrganizativa.create({ data });
    ids.set(unidad.nombre, unidad.id);
  }
  return ids;
}

async function seedPermisos(): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const p of PERMISOS) {
    const permiso = await prisma.permiso.upsert({
      where: { clave: p.clave },
      update: { descripcion: p.descripcion },
      create: p,
    });
    ids.set(permiso.clave, permiso.id);
  }
  return ids;
}

async function seedRoles(permisoIds: Map<string, number>): Promise<Map<string, number>> {
  const ids = new Map<string, number>();

  // Migrar rol anterior si existiese
  const viejoRolEdu = await prisma.rol.findFirst({ where: { nombre: 'Educador de Unidad' } });
  if (viejoRolEdu) {
    const existenteRama = await prisma.rol.findFirst({ where: { nombre: 'Educador de Rama' } });
    if (existenteRama) {
      await prisma.asignacionMiembro.updateMany({
        where: { rolId: viejoRolEdu.id },
        data: { rolId: existenteRama.id },
      });
      await prisma.rolPermiso.deleteMany({ where: { rolId: viejoRolEdu.id } });
      await prisma.rol.delete({ where: { id: viejoRolEdu.id } });
    } else {
      await prisma.rol.update({ where: { id: viejoRolEdu.id }, data: { nombre: 'Educador de Rama' } });
    }
  }

  const totalRolesExistentes = await prisma.rol.count();

  for (const r of ROLES) {
    const existente = await prisma.rol.findUnique({ where: { nombre: r.nombre } });
    const esRolEstandarNuevo = ['Tesorero', 'Secretaría / Legajos', 'Organizador de Eventos'].includes(r.nombre);
    if (!existente && totalRolesExistentes > 0 && !esRolEstandarNuevo) {
      // Si ya existen roles en la base y este nombre no está y no es de los nuevos roles del sistema: no recrearlo
      continue;
    }
    const rol = existente
      ? await prisma.rol.update({
          where: { id: existente.id },
          data: {
            tipoMiembro: r.tipoMiembro,
            requiereRama: r.requiereRama,
            tipoUnidad: r.tipoUnidad,
            esSistema: r.esSistema,
          },
        })
      : await prisma.rol.create({
          data: {
            nombre: r.nombre,
            alcancePorDefecto: r.alcancePorDefecto,
            tipoMiembro: r.tipoMiembro,
            requiereRama: r.requiereRama,
            tipoUnidad: r.tipoUnidad,
            esSistema: r.esSistema,
            activo: true,
          },
        });
    ids.set(rol.nombre, rol.id);

    const permisosActualesCount = existente
      ? await prisma.rolPermiso.count({
          where: { rolId: rol.id, permisoId: { in: [...permisoIds.values()] } },
        })
      : 0;

    if (
      !existente ||
      permisosActualesCount === 0 ||
      r.permisos === 'TODOS' ||
      r.nombre === 'Protagonista' ||
      r.nombre === 'Educador de Rama'
    ) {
      const claves = r.permisos === 'TODOS' ? [...permisoIds.keys()] : r.permisos;
      await prisma.rolPermiso.createMany({
        data: claves.map((clave) => {
          const permisoId = permisoIds.get(clave);
          if (!permisoId) throw new Error(`Permiso "${clave}" no definido`);
          return { rolId: rol.id, permisoId, alcance: r.alcancePorDefecto };
        }),
        skipDuplicates: true,
      });
    }
  }

  // Si venimos de `prisma db push` (columna alcance agregada con default PROPIO), sincroniza rol_permisos desde roles.alcance_por_defecto
  const nonPropioCount = await prisma.rolPermiso.count({
    where: { alcance: { not: AlcanceRol.PROPIO } },
  });
  if (nonPropioCount === 0) {
    const rolesNoPropios = await prisma.rol.findMany({
      where: { alcancePorDefecto: { not: AlcanceRol.PROPIO } },
      select: { id: true, alcancePorDefecto: true },
    });
    for (const r of rolesNoPropios) {
      await prisma.rolPermiso.updateMany({
        where: { rolId: r.id },
        data: { alcance: r.alcancePorDefecto },
      });
    }
  }

  await prisma.permiso.deleteMany({
    where: { clave: { notIn: PERMISOS.map((p) => p.clave) } },
  });

  return ids;
}

/** Crea el primer Jefe de Grupo para poder ingresar al sistema. */
async function seedAdmin(unidadIds: Map<string, number>, rolIds: Map<string, number>): Promise<void> {
  const dni = process.env.SEED_ADMIN_DNI ?? '11111111';
  const cicloAnio = Number(process.env.SEED_CICLO_ANIO ?? new Date().getFullYear());
  const unidadId = unidadIds.get('Jefatura de Grupo')!;
  let rolId = rolIds.get('Jefe de Grupo');
  if (!rolId) {
    const rolAdmin = await prisma.rol.findFirst({
      where: { alcancePorDefecto: AlcanceRol.GLOBAL },
      orderBy: { id: 'asc' },
    });
    rolId = rolAdmin?.id;
  }
  if (!rolId) return;

  let usuario = await prisma.usuario.findUnique({ where: { dni } });
  if (!usuario) {
    const envPassword = process.env.SEED_ADMIN_PASSWORD?.trim();
    if (process.env.NODE_ENV === 'production' && !envPassword) {
      throw new Error(
        'SEED_ADMIN_PASSWORD debe estar configurada para crear el usuario administrador inicial en producción',
      );
    }
    const password = envPassword || 'scout2026';
    usuario = await prisma.usuario.create({
      data: {
        dni,
        passwordHash: await bcrypt.hash(password, 10),
        nombre: process.env.SEED_ADMIN_NOMBRE ?? 'Jefe',
        apellido: process.env.SEED_ADMIN_APELLIDO ?? 'de Grupo',
        fechaNacimiento: new Date(process.env.SEED_ADMIN_FECHA_NACIMIENTO ?? '1980-01-01'),
        tipoMiembro: 'EDUCADOR',
        requiereCambioClave: false,
      },
    });
  } else if (usuario.tipoMiembro !== 'EDUCADOR') {
    usuario = await prisma.usuario.update({
      where: { id: usuario.id },
      data: { tipoMiembro: 'EDUCADOR' },
    });
  }

  const asignacion = await prisma.asignacionMiembro.findFirst({
    where: { usuarioId: usuario.id, unidadId, rolId, activo: true },
  });
  if (!asignacion) {
    await prisma.asignacionMiembro.create({
      data: { usuarioId: usuario.id, unidadId, rolId, cicloAnio },
    });
  }
  console.log(`👤 Jefe de Grupo inicial: DNI ${dni}`);
}

// ---------------------------------------------------------------------------
// 8. Cuentas Financieras Base (Tesorería - Fase 1)
// ---------------------------------------------------------------------------
const CUENTAS_BASE = [
  { nombre: 'Caja Chica Central', tipo: TipoCuenta.CAJA_EFECTIVO, activa: true },
  { nombre: 'Banco Principal', tipo: TipoCuenta.BANCO, activa: true },
] as const;

async function seedCuentasFinancieras(): Promise<number> {
  let creadas = 0;
  for (const c of CUENTAS_BASE) {
    const existe = await prisma.cuentaFinanciera.findFirst({
      where: { nombre: c.nombre },
    });
    if (!existe) {
      await prisma.cuentaFinanciera.create({
        data: {
          nombre: c.nombre,
          tipo: c.tipo,
          activa: c.activa,
        },
      });
      creadas++;
    }
  }
  return creadas;
}

// ---------------------------------------------------------------------------
// 9. Rubros Contables Base (Tesorería - Fase 2)
// ---------------------------------------------------------------------------
const RUBROS_BASE = [
  // Rubros de Ingreso (Categorías de Cobro)
  { nombre: 'Cuota Social', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: true },
  { nombre: 'Campamento', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },
  { nombre: 'Afiliación Nacional', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },
  { nombre: 'Inscripción y Matrícula', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },
  { nombre: 'Indumentaria e Insignias', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },
  { nombre: 'Bono Contribución', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },
  { nombre: 'Otro Ingreso', tipo: TipoRubro.INGRESO, permiteDescuentoDefault: false },

  // Rubros de Egreso (Gastos Operativos)
  { nombre: 'Programa Manada', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Programa Scout', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Programa Caminante', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Programa Rover', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Mantenimiento y Sede', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Comida e Insumos', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Transporte y Logística', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Administración y Papelería', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Afiliación Nacional (Gasto Central)', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
  { nombre: 'Otro Gasto', tipo: TipoRubro.EGRESO, permiteDescuentoDefault: false },
] as const;

async function seedRubrosContables(): Promise<number> {
  let creados = 0;
  for (const r of RUBROS_BASE) {
    const existe = await prisma.rubroContable.findUnique({
      where: {
        nombre_tipo: {
          nombre: r.nombre,
          tipo: r.tipo,
        },
      },
    });
    if (!existe) {
      await prisma.rubroContable.create({
        data: {
          nombre: r.nombre,
          tipo: r.tipo,
          permiteDescuentoDefault: r.permiteDescuentoDefault,
          activo: true,
        },
      });
      creados++;
    }
  }
  return creados;
}

const PROGRESION_INICIAL_POR_RAMA: Record<
  string,
  Array<{
    nombre: string;
    descripcion: string;
    hitos: Array<{ titulo: string; areaCrecimiento: string }>;
  }>
> = {
  Lobatos: [
    {
      nombre: 'Pata Tierna',
      descripcion: 'Primeros pasos e integración a la Manada.',
      hitos: [
        { titulo: 'Conoce la Ley de la Manada y el saludo', areaCrecimiento: 'Carácter' },
        { titulo: 'Realiza su Promesa de Lobato / Lobezna', areaCrecimiento: 'Espiritualidad' },
        { titulo: 'Participa en juegos y rondas con su seisena', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Saltador',
      descripcion: 'Autonomía personal y descubrimiento en el juego.',
      hitos: [
        { titulo: 'Prepara su mochila y cuida sus pertenencias', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Participa de un acantonamiento o salida', areaCrecimiento: 'Creatividad' },
        { titulo: 'Practica la Buena Acción cotidiana', areaCrecimiento: 'Afectividad' },
      ],
    },
    {
      nombre: 'Rastreador',
      descripcion: 'Trabajo en equipo y cuidado de la naturaleza.',
      hitos: [
        { titulo: 'Aplica normas de cuidado del ambiente', areaCrecimiento: 'Sociabilidad' },
        { titulo: 'Ayuda a integrar a los nuevos lobatos', areaCrecimiento: 'Afectividad' },
        { titulo: 'Desarrolla una habilidad o especialidad personal', areaCrecimiento: 'Creatividad' },
      ],
    },
    {
      nombre: 'Cazador',
      descripcion: 'Liderazgo en la Manada y preparación para el pase.',
      hitos: [
        { titulo: 'Acompaña y guía actividades en su seisena', areaCrecimiento: 'Carácter' },
        { titulo: 'Se prepara para el pase a Unidad Scout', areaCrecimiento: 'Espiritualidad' },
      ],
    },
  ],
  Scout: [
    {
      nombre: 'Pista',
      descripcion: 'Inicio en la patrulla y la aventura scout.',
      hitos: [
        { titulo: 'Conoce la Ley y la Promesa Scout', areaCrecimiento: 'Carácter' },
        { titulo: 'Maneja nudos básicos y armado de carpa', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Se integra activamente en su patrulla', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Senda',
      descripcion: 'Vida en la naturaleza y técnica scout.',
      hitos: [
        { titulo: 'Colabora en cocina de patrulla y campismo', areaCrecimiento: 'Corporalidad' },
        { titulo: 'Asume un cargo rotativo en la patrulla', areaCrecimiento: 'Carácter' },
        { titulo: 'Participa en una acción de servicio comunitario', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Rumbo',
      descripcion: 'Responsabilidad, proyecto y crecimiento personal.',
      hitos: [
        { titulo: 'Propone y organiza una actividad de patrulla', areaCrecimiento: 'Creatividad' },
        { titulo: 'Reflexiona sobre sus valores y fe', areaCrecimiento: 'Espiritualidad' },
      ],
    },
    {
      nombre: 'Travesía',
      descripcion: 'Protagonismo pleno y puente hacia Caminantes.',
      hitos: [
        { titulo: 'Acompaña la formación de scouts más jóvenes', areaCrecimiento: 'Afectividad' },
        { titulo: 'Prepara su pase a la Comunidad de Caminantes', areaCrecimiento: 'Carácter' },
      ],
    },
  ],
  Caminante: [
    {
      nombre: 'Encuentro',
      descripcion: 'Integración a la Comunidad y primeros proyectos.',
      hitos: [
        { titulo: 'Construye su proyecto personal de progresión', areaCrecimiento: 'Carácter' },
        { titulo: 'Participa en la evaluación de empresas de comunidad', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Compromiso',
      descripcion: 'Participación activa y compromiso comunitario.',
      hitos: [
        { titulo: 'Lidera una etapa o tarea en una empresa', areaCrecimiento: 'Creatividad' },
        { titulo: 'Realiza un servicio solidario sostenido', areaCrecimiento: 'Espiritualidad' },
      ],
    },
    {
      nombre: 'Proyección',
      descripcion: 'Autonomía y preparación para la Comunidad Rover.',
      hitos: [
        { titulo: 'Evalúa su recorrido y proyecta su pase a Rovers', areaCrecimiento: 'Afectividad' },
      ],
    },
  ],
  Rover: [
    {
      nombre: 'Encuentro',
      descripcion: 'Bienvenida al Clan y definición del Proyecto de Vida.',
      hitos: [
        { titulo: 'Presenta su plan personal de crecimiento Rover', areaCrecimiento: 'Carácter' },
        { titulo: 'Participa en la vida democrática de la Comunidad', areaCrecimiento: 'Sociabilidad' },
      ],
    },
    {
      nombre: 'Compromiso',
      descripcion: 'Servicio activo y ciudadanía comprometida.',
      hitos: [
        { titulo: 'Ejecuta un proyecto de servicio comunitario', areaCrecimiento: 'Sociabilidad' },
        { titulo: 'Profundiza su vocación y proyecto de vida', areaCrecimiento: 'Espiritualidad' },
      ],
    },
    {
      nombre: 'Proyección',
      descripcion: 'Partida Rover y servicio hacia la sociedad.',
      hitos: [
        { titulo: 'Prepara su Partida Rover y testimonio', areaCrecimiento: 'Carácter' },
      ],
    },
  ],
};

async function seedProgresionBase(ramaIds: Map<string, number>): Promise<number> {
  let etapasCreadas = 0;
  for (const [nombreRama, etapas] of Object.entries(PROGRESION_INICIAL_POR_RAMA)) {
    const ramaId = ramaIds.get(nombreRama);
    if (!ramaId) continue;
    const existentes = await prisma.etapaProgresion.count({ where: { ramaId } });
    if (existentes > 0) continue; // Respeta cualquier catálogo ya editado en BD

    for (let i = 0; i < etapas.length; i++) {
      const etapa = etapas[i];
      await prisma.etapaProgresion.create({
        data: {
          ramaId,
          nombre: etapa.nombre,
          descripcion: etapa.descripcion,
          orden: i + 1,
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

async function main(): Promise<void> {
  const ramaIds = await seedRamas();
  console.log(`🌿 Ramas: ${ramaIds.size}`);
  const unidadIds = await seedUnidades(ramaIds);
  console.log(`🏕️  Unidades: ${unidadIds.size}`);
  const permisoIds = await seedPermisos();
  console.log(`🔑 Permisos: ${permisoIds.size}`);
  const rolIds = await seedRoles(permisoIds);
  console.log(`🎖️  Roles: ${rolIds.size}`);
  await seedAdmin(unidadIds, rolIds);
  await seedPlantillaOficial(prisma);
  const cuentasCreadas = await seedCuentasFinancieras();
  console.log(`💰 Cuentas financieras base inicializadas (nuevas: ${cuentasCreadas})`);
  const rubrosCreados = await seedRubrosContables();
  console.log(`📑 Rubros contables base inicializados (nuevos: ${rubrosCreados})`);
  const etapasProgresion = await seedProgresionBase(ramaIds);
  console.log(`🧭 Etapas de progresión base inicializadas (nuevas: ${etapasProgresion})`);
  if (process.env.SEED_DEMO === 'true') {
    await seedDemo(prisma);
  }
}

main()
  .then(() => console.log('✅ Seed completado'))
  .catch((e) => {
    console.error('❌ Error en seed:', e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
