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

async function seedProgresionBase(ramaIds: Map<string, number>): Promise<number> {
  let etapasCreadas = 0;
  for (const [nombreRama, etapas] of Object.entries(PROGRESION_INICIAL_POR_RAMA)) {
    const ramaId = ramaIds.get(nombreRama);
    if (!ramaId) continue;

    const etapasExistentes = await prisma.etapaProgresion.findMany({
      where: { ramaId },
      select: { id: true, nombre: true },
    });

    if (etapasExistentes.length > 0) {
      // Actualización segura: solo reemplaza el viejo seed genérico de Lobatos/Scout/Caminante/Rover
      // si todavía no tiene NINGÚN progreso cargado en base de datos.
      const nombres = etapasExistentes.map((e) => e.nombre).sort().join('|');
      const esSeedAnterior =
        ((nombreRama === 'Caminante' || nombreRama === 'Rover') &&
          nombres === 'Compromiso|Encuentro|Proyección') ||
        (nombreRama === 'Scout' && nombres === 'Pista|Rumbo|Senda|Travesía') ||
        (nombreRama === 'Lobatos' && nombres === 'Cazador|Pata Tierna|Rastreador|Saltador');

      if (!esSeedAnterior) continue;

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
