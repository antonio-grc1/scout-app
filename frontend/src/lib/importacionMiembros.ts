import {
  OPCIONES_ALERGIA_ESTANDAR,
  OPCIONES_CONDICION_ESTANDAR,
  OPCIONES_DIETA_ESTANDAR,
} from './alertasMedicas';
import { esFechaCalendarioValida, obtenerHoyLocalISO } from './formatters';
import { esDniValido, normalizarDni } from './formValidation';
import type {
  ColumnaExportacion,
  HojaExtraExportacion,
} from '../utils/exportadorPlanillas';

export type ModoPlantillaImportacion = 'completa' | 'basica';

export interface OpcionUnidadImportacion {
  id: number;
  nombre: string;
}

export interface OpcionRolImportacion {
  id: number;
  nombre: string;
}

export interface MiembroExistenteImportacion {
  id: number;
  dni: string;
  nombre: string;
  apellido: string;
  datosFijosJson?: Record<string, any> | null;
  asignaciones?: Array<{ activo?: boolean; unidadId?: number | null; unidad?: { id?: number | null } }>;
}

export interface FilaImportada {
  idTemporal: string;
  dni: string;
  nombre: string;
  apellido: string;
  fechaNacimiento: string; // YYYY-MM-DD
  telefonoContacto: string;
  emailContacto: string;
  domicilio: string;
  estado: 'VALIDO_NUEVO' | 'VALIDO_EXISTENTE' | 'ERROR';
  motivoError?: string;
  miembroExistenteId?: number;
  nombreExistente?: string;
  datosFijosExistentes?: Record<string, any> | null;
  unidadesExistentesIds?: number[];

  // Ingreso y asignación
  fechaIngreso?: string; // YYYY-MM-DD
  tipoMiembro?: 'PROTAGONISTA' | 'EDUCADOR';
  unidadNombre?: string;
  unidadId?: number;
  rolNombre?: string;
  rolId?: number;

  // Datos personales
  nacionalidad?: string;
  religion?: string;
  escolaridadInstitucion?: string;
  escolaridadGrado?: string;

  // Vínculo familiar
  hermanoDni?: string;

  // Madre
  madreNombres?: string;
  madreDni?: string;
  madreTelefono?: string;
  madreEmail?: string;
  madreDomicilio?: string;
  madreProfesion?: string;

  // Padre
  padreNombres?: string;
  padreDni?: string;
  padreTelefono?: string;
  padreEmail?: string;
  padreDomicilio?: string;
  padreProfesion?: string;

  // Tutor/a
  tutorNombres?: string;
  tutorDni?: string;
  tutorTelefono?: string;
  tutorEmail?: string;
  tutorDomicilio?: string;
  tutorVinculo?: string;

  // Cobertura y emergencias (no requieren legajos.editar)
  obraSocial?: string;
  obraSocialAfiliado?: string;
  telefonoUrgencias?: string;
  telefonoEmergencia2?: string;

  // Salud rápida (requieren legajos.editar)
  grupoSanguineo?: string;
  factorRh?: string;
  regimenDietarioTipos?: string[];
  regimenDietarioDetalle?: string;
  alergiasTipos?: string[];
  alergiasDetalle?: string;
  medicacionHabitual?: string;
  condicionesMedicasTipos?: string[];
  enfermedadesCronicasDetalle?: string;
  observacionesMedicas?: string;

  // Seguimiento
  notaInterna?: string;

  // Metadatos de previsualización
  tieneDatosSalud?: boolean;
  resumenExtras?: string[];
}

export interface ContextoParseoImportacion {
  miembrosExistentes: MiembroExistenteImportacion[];
  unidadesPermitidas: OpcionUnidadImportacion[];
  rolesPermitidos: OpcionRolImportacion[];
  esGlobal: boolean;
  hoyIso?: string;
}

export interface ReglaColumna {
  exactas: string[];
  parciales?: string[];
  excluir?: string[];
}

interface DefinicionColumnaPlantilla {
  header: string;
  clave: string;
  ancho?: number;
  obligatoria?: boolean;
  formato: string;
  notas: string;
}

const COLUMNAS_BASICAS: DefinicionColumnaPlantilla[] = [
  {
    header: 'DNI',
    clave: 'dni',
    ancho: 14,
    obligatoria: true,
    formato: '7 a 11 dígitos (sin CUIL)',
    notas: 'Identificador único del miembro. Se eliminan puntos y espacios.',
  },
  {
    header: 'Apellido',
    clave: 'apellido',
    ancho: 20,
    obligatoria: true,
    formato: 'Texto (máx. 100 caracteres)',
    notas: 'Apellido del miembro.',
  },
  {
    header: 'Nombre',
    clave: 'nombre',
    ancho: 20,
    obligatoria: true,
    formato: 'Texto (máx. 100 caracteres)',
    notas: 'Nombre o nombres del miembro.',
  },
  {
    header: 'Fecha de nacimiento',
    clave: 'fechaNacimiento',
    ancho: 20,
    obligatoria: true,
    formato: 'AAAA-MM-DD o DD/MM/AAAA',
    notas: 'No puede ser una fecha futura.',
  },
  {
    header: 'Teléfono',
    clave: 'telefonoContacto',
    ancho: 18,
    formato: 'Teléfono de contacto',
    notas: 'Teléfono propio del miembro o de referencia.',
  },
  {
    header: 'Email',
    clave: 'emailContacto',
    ancho: 28,
    formato: 'correo@dominio.com',
    notas: 'Email de contacto. Puede repetirse entre hermanos.',
  },
  {
    header: 'Domicilio',
    clave: 'domicilio',
    ancho: 28,
    formato: 'Calle, número, barrio, localidad',
    notas: 'Dirección real del domicilio.',
  },
];

export const DEFINICION_COLUMNAS_COMPLETA: DefinicionColumnaPlantilla[] = [
  // 1. Identidad obligatoria (4)
  COLUMNAS_BASICAS[0],
  COLUMNAS_BASICAS[1],
  COLUMNAS_BASICAS[2],
  COLUMNAS_BASICAS[3],

  // 2. Ingreso y asignación (4)
  {
    header: 'Fecha de ingreso',
    clave: 'fechaIngreso',
    ancho: 18,
    formato: 'AAAA-MM-DD o DD/MM/AAAA',
    notas: 'Si se omite, se toma la fecha de hoy. Define desde qué mes se cobran cuotas.',
  },
  {
    header: 'Categoría',
    clave: 'categoria',
    ancho: 16,
    formato: 'Protagonista | Educador',
    notas: 'Opcional. Si se omite, usa la categoría elegida para el lote.',
  },
  {
    header: 'Rama / sección',
    clave: 'rama',
    ancho: 22,
    formato: 'Nombre exacto de la rama/sección',
    notas: 'Opcional. Si se omite, usa la rama elegida para el lote.',
  },
  {
    header: 'Rol',
    clave: 'rol',
    ancho: 22,
    formato: 'Nombre exacto del rol',
    notas: 'Opcional. Si se omite, usa el rol elegido para el lote.',
  },

  // 3. Contacto y datos personales (7)
  COLUMNAS_BASICAS[4],
  COLUMNAS_BASICAS[5],
  COLUMNAS_BASICAS[6],
  {
    header: 'Nacionalidad',
    clave: 'nacionalidad',
    ancho: 16,
    formato: 'Texto',
    notas: 'Ej: Argentina.',
  },
  {
    header: 'Religión',
    clave: 'religion',
    ancho: 16,
    formato: 'Texto',
    notas: 'Opcional.',
  },
  {
    header: 'Escolaridad / Institución',
    clave: 'escolaridadInstitucion',
    ancho: 26,
    formato: 'Texto',
    notas: 'Nombre de la escuela, colegio o institución educativa.',
  },
  {
    header: 'Grado / Año escolar',
    clave: 'escolaridadGrado',
    ancho: 20,
    formato: 'Texto',
    notas: 'Ej: 6° grado, 2° año secundaria.',
  },

  // 4. Hermanos y familia (19)
  {
    header: 'DNI hermano/a',
    clave: 'hermanoDni',
    ancho: 16,
    formato: '7 a 11 dígitos',
    notas: 'Vincula al mismo grupo familiar. Puede ser un hermano ya existente o de la misma planilla.',
  },
  {
    header: 'Madre: Nombre y apellido',
    clave: 'madreNombres',
    ancho: 24,
    formato: 'Texto',
    notas: 'Nombre completo de la madre.',
  },
  {
    header: 'Madre: DNI',
    clave: 'madreDni',
    ancho: 14,
    formato: 'Solo dígitos',
    notas: 'Documento de la madre.',
  },
  {
    header: 'Madre: Teléfono',
    clave: 'madreTelefono',
    ancho: 18,
    formato: 'Teléfono',
    notas: 'Celular o teléfono de la madre.',
  },
  {
    header: 'Madre: Email',
    clave: 'madreEmail',
    ancho: 26,
    formato: 'correo@dominio.com',
    notas: 'Correo electrónico de la madre.',
  },
  {
    header: 'Madre: Domicilio',
    clave: 'madreDomicilio',
    ancho: 26,
    formato: 'Calle y número',
    notas: 'Si difiere del domicilio del miembro.',
  },
  {
    header: 'Madre: Profesión',
    clave: 'madreProfesion',
    ancho: 20,
    formato: 'Texto',
    notas: 'Profesión u ocupación de la madre.',
  },
  {
    header: 'Padre: Nombre y apellido',
    clave: 'padreNombres',
    ancho: 24,
    formato: 'Texto',
    notas: 'Nombre completo del padre.',
  },
  {
    header: 'Padre: DNI',
    clave: 'padreDni',
    ancho: 14,
    formato: 'Solo dígitos',
    notas: 'Documento del padre.',
  },
  {
    header: 'Padre: Teléfono',
    clave: 'padreTelefono',
    ancho: 18,
    formato: 'Teléfono',
    notas: 'Celular o teléfono del padre.',
  },
  {
    header: 'Padre: Email',
    clave: 'padreEmail',
    ancho: 26,
    formato: 'correo@dominio.com',
    notas: 'Correo electrónico del padre.',
  },
  {
    header: 'Padre: Domicilio',
    clave: 'padreDomicilio',
    ancho: 26,
    formato: 'Calle y número',
    notas: 'Si difiere del domicilio del miembro.',
  },
  {
    header: 'Padre: Profesión',
    clave: 'padreProfesion',
    ancho: 20,
    formato: 'Texto',
    notas: 'Profesión u ocupación del padre.',
  },
  {
    header: 'Tutor/a: Nombre y apellido',
    clave: 'tutorNombres',
    ancho: 24,
    formato: 'Texto',
    notas: 'Completar si aplica un tutor o responsable legal.',
  },
  {
    header: 'Tutor/a: DNI',
    clave: 'tutorDni',
    ancho: 14,
    formato: 'Solo dígitos',
    notas: 'Documento del tutor/a.',
  },
  {
    header: 'Tutor/a: Teléfono',
    clave: 'tutorTelefono',
    ancho: 18,
    formato: 'Teléfono',
    notas: 'Teléfono del tutor/a.',
  },
  {
    header: 'Tutor/a: Email',
    clave: 'tutorEmail',
    ancho: 26,
    formato: 'correo@dominio.com',
    notas: 'Correo electrónico del tutor/a.',
  },
  {
    header: 'Tutor/a: Domicilio',
    clave: 'tutorDomicilio',
    ancho: 26,
    formato: 'Calle y número',
    notas: 'Domicilio del tutor/a.',
  },
  {
    header: 'Tutor/a: Vínculo',
    clave: 'tutorVinculo',
    ancho: 18,
    formato: 'Texto',
    notas: 'Ej: Abuela, Tío, Guardador judicial.',
  },

  // 5. Cobertura y emergencias (4)
  {
    header: 'Obra social / Prepaga',
    clave: 'obraSocial',
    ancho: 22,
    formato: 'Texto',
    notas: 'Ej: OSDE, Apross, Swiss Medical.',
  },
  {
    header: 'N° de afiliado obra social',
    clave: 'obraSocialAfiliado',
    ancho: 24,
    formato: 'Texto',
    notas: 'Número de credencial o afiliado.',
  },
  {
    header: 'Teléfono de urgencias / Emergencia 1',
    clave: 'telefonoUrgencias',
    ancho: 30,
    formato: 'Teléfono',
    notas: 'Primer teléfono ante emergencias.',
  },
  {
    header: 'Teléfono de emergencia 2',
    clave: 'telefonoEmergencia2',
    ancho: 24,
    formato: 'Teléfono',
    notas: 'Segundo teléfono alternativo ante emergencias.',
  },

  // 6. Salud rápida (7) — requieren legajos.editar
  {
    header: 'Grupo sanguíneo',
    clave: 'grupoSanguineo',
    ancho: 16,
    formato: '0 | A | B | AB',
    notas: 'Requiere permiso de legajos. También acepta combinado (ej: 0+, A-).',
  },
  {
    header: 'Factor RH',
    clave: 'factorRh',
    ancho: 14,
    formato: 'RH+ | RH- | Positivo | Negativo',
    notas: 'Requiere permiso de legajos. También acepta + o -.',
  },
  {
    header: 'Régimen dietario / Dieta',
    clave: 'regimenDietario',
    ancho: 26,
    formato: 'Texto o lista separada por comas',
    notas: 'Requiere permiso de legajos. Ej: Celíaco, Vegetariano, Sin lactosa.',
  },
  {
    header: 'Alergias',
    clave: 'alergias',
    ancho: 26,
    formato: 'Texto descriptivo',
    notas: 'Requiere permiso de legajos. Ej: Penicilina, Maní, Picaduras.',
  },
  {
    header: 'Medicación habitual',
    clave: 'medicacionHabitual',
    ancho: 26,
    formato: 'Texto descriptivo',
    notas: 'Requiere permiso de legajos. Nombre, dosis y horarios.',
  },
  {
    header: 'Enfermedades crónicas',
    clave: 'enfermedadesCronicas',
    ancho: 26,
    formato: 'Texto descriptivo',
    notas: 'Requiere permiso de legajos. Ej: Asma, Diabetes.',
  },
  {
    header: 'Observaciones médicas',
    clave: 'observacionesMedicas',
    ancho: 28,
    formato: 'Texto libre',
    notas: 'Requiere permiso de legajos. Cuidados adicionales.',
  },

  // 7. Seguimiento (1)
  {
    header: 'Nota interna',
    clave: 'notaInterna',
    ancho: 28,
    formato: 'Texto (máx. 2000 caracteres)',
    notas: 'Se crea como nota interna en altas nuevas (visible solo para el padrón).',
  },
];

export const COLUMNAS_PLANTILLA_BASICA: DefinicionColumnaPlantilla[] = COLUMNAS_BASICAS;

export function construirPlantillaImportacion(params: {
  modo: ModoPlantillaImportacion;
  unidadesPermitidas?: Array<{ nombre: string }>;
  rolesPermitidos?: Array<{ nombre: string }>;
}): {
  columnas: ColumnaExportacion<Record<string, unknown>>[];
  filas: Record<string, unknown>[];
  hojaGuia?: HojaExtraExportacion;
} {
  const { modo, unidadesPermitidas = [], rolesPermitidos = [] } = params;

  if (modo === 'basica') {
    const columnas: ColumnaExportacion<Record<string, unknown>>[] = COLUMNAS_BASICAS.map((c) => ({
      header: c.header,
      clave: c.clave,
      ancho: c.ancho,
    }));
    const filas: Record<string, unknown>[] = [
      {
        dni: '45123456',
        apellido: 'González',
        nombre: 'Martín',
        fechaNacimiento: '2012-05-14',
        telefonoContacto: '3514567890',
        emailContacto: 'familia.gonzalez@ejemplo.com',
        domicilio: 'San Martín 1234, Córdoba',
      },
      {
        dni: '47987654',
        apellido: 'Fernández',
        nombre: 'Sofía',
        fechaNacimiento: '2014-09-22',
        telefonoContacto: '3519876543',
        emailContacto: 'sofia.fernandez@ejemplo.com',
        domicilio: 'Av. Belgrano 567, Córdoba',
      },
    ];
    return { columnas, filas };
  }

  const ramaEjemplo1 = unidadesPermitidas[0]?.nombre || '';
  const ramaEjemplo2 = unidadesPermitidas[1]?.nombre || ramaEjemplo1;
  const rolEjemplo = rolesPermitidos[0]?.nombre || '';

  const columnas: ColumnaExportacion<Record<string, unknown>>[] =
    DEFINICION_COLUMNAS_COMPLETA.map((c) => ({
      header: c.header,
      clave: c.clave,
      ancho: c.ancho,
    }));

  const filas: Record<string, unknown>[] = [
    {
      dni: '45123456',
      apellido: 'González',
      nombre: 'Martín',
      fechaNacimiento: '2012-05-14',
      fechaIngreso: '2026-03-01',
      categoria: 'Protagonista',
      rama: ramaEjemplo1,
      rol: rolEjemplo,
      telefonoContacto: '3514567890',
      emailContacto: 'familia.gonzalez@ejemplo.com',
      domicilio: 'San Martín 1234, Córdoba',
      nacionalidad: 'Argentina',
      religion: 'Católica',
      escolaridadInstitucion: 'Colegio Nacional',
      escolaridadGrado: '2° año secundaria',
      hermanoDni: '',
      madreNombres: 'Laura Pérez',
      madreDni: '29111222',
      madreTelefono: '3514567890',
      madreEmail: 'laura.perez@ejemplo.com',
      madreDomicilio: 'San Martín 1234, Córdoba',
      madreProfesion: 'Docente',
      padreNombres: 'Carlos González',
      padreDni: '28333444',
      padreTelefono: '3514567891',
      padreEmail: 'carlos.gonzalez@ejemplo.com',
      padreDomicilio: 'San Martín 1234, Córdoba',
      padreProfesion: 'Ingeniero',
      tutorNombres: '',
      tutorDni: '',
      tutorTelefono: '',
      tutorEmail: '',
      tutorDomicilio: '',
      tutorVinculo: '',
      obraSocial: 'OSDE 210',
      obraSocialAfiliado: '00123456789',
      telefonoUrgencias: '3514567890',
      telefonoEmergencia2: '3514567891',
      grupoSanguineo: '0',
      factorRh: 'RH+',
      regimenDietario: 'Vegetariano',
      alergias: 'Maní',
      medicacionHabitual: '',
      enfermedadesCronicas: '',
      observacionesMedicas: '',
      notaInterna: 'Ejemplo de carga completa con familia y salud',
    },
    {
      dni: '47987654',
      apellido: 'González',
      nombre: 'Sofía',
      fechaNacimiento: '2014-09-22',
      fechaIngreso: '2026-03-01',
      categoria: 'Protagonista',
      rama: ramaEjemplo2,
      rol: rolEjemplo,
      telefonoContacto: '3514567890',
      emailContacto: 'familia.gonzalez@ejemplo.com',
      domicilio: 'San Martín 1234, Córdoba',
      nacionalidad: 'Argentina',
      religion: 'Católica',
      escolaridadInstitucion: 'Escuela Belgrano',
      escolaridadGrado: '6° grado primaria',
      hermanoDni: '45123456',
      madreNombres: 'Laura Pérez',
      madreDni: '29111222',
      madreTelefono: '3514567890',
      madreEmail: 'laura.perez@ejemplo.com',
      madreDomicilio: 'San Martín 1234, Córdoba',
      madreProfesion: 'Docente',
      padreNombres: 'Carlos González',
      padreDni: '28333444',
      padreTelefono: '3514567891',
      padreEmail: 'carlos.gonzalez@ejemplo.com',
      padreDomicilio: 'San Martín 1234, Córdoba',
      padreProfesion: 'Ingeniero',
      tutorNombres: '',
      tutorDni: '',
      tutorTelefono: '',
      tutorEmail: '',
      tutorDomicilio: '',
      tutorVinculo: '',
      obraSocial: 'OSDE 210',
      obraSocialAfiliado: '00123456790',
      telefonoUrgencias: '3514567890',
      telefonoEmergencia2: '3514567891',
      grupoSanguineo: 'A',
      factorRh: 'RH-',
      regimenDietario: '',
      alergias: '',
      medicacionHabitual: '',
      enfermedadesCronicas: 'Asma leve',
      observacionesMedicas: 'Lleva inhalador en mochila',
      notaInterna: 'Hermana de Martín González',
    },
  ];

  const unidadesTexto =
    unidadesPermitidas.length > 0
      ? `Disponibles: ${unidadesPermitidas.map((u) => u.nombre).join(', ')}.`
      : 'Escribí el nombre exacto de la rama o sección.';
  const rolesTexto =
    rolesPermitidos.length > 0
      ? `Disponibles: ${rolesPermitidos.map((r) => r.nombre).join(', ')}.`
      : 'Escribí el nombre exacto del rol.';

  const filasGuia: Record<string, unknown>[] = DEFINICION_COLUMNAS_COMPLETA.map((c) => {
    let notas = c.notas;
    if (c.clave === 'rama') notas = `${c.notas} ${unidadesTexto}`;
    if (c.clave === 'rol') notas = `${c.notas} ${rolesTexto}`;
    return {
      columna: c.header,
      obligatoria: c.obligatoria ? 'Sí' : 'Opcional',
      formato: c.formato,
      notas,
    };
  });

  const hojaGuia: HojaExtraExportacion = {
    nombreHoja: 'Guía de columnas',
    columnas: [
      { header: 'Columna', clave: 'columna', ancho: 32 },
      { header: 'Obligatoria', clave: 'obligatoria', ancho: 14 },
      { header: 'Formato / Valores aceptados', clave: 'formato', ancho: 34 },
      { header: 'Notas', clave: 'notas', ancho: 64 },
    ],
    filas: filasGuia,
  };

  return { columnas, filas, hojaGuia };
}

export const normalizarColumna = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');

const normalizarTextoPlano = (texto: string): string =>
  texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const FRASES_NEGATIVAS = new Set([
  'no',
  'no posee',
  'no tiene',
  'no sabe',
  'ninguna',
  'ninguno',
  '-',
  '--',
  'n/a',
  'na',
  'sin',
  'sin alergias',
  'sin datos',
  'sin especificar',
  'sin observaciones',
  'sin observaciones adicionales',
  'false',
  '0',
]);

const FRASES_NEGATIVAS_FACTOR = new Set([
  'no',
  'no sabe',
  'ninguno',
  '--',
  'n/a',
  'na',
  'sin datos',
  'sin especificar',
]);

const FRASES_NEGATIVAS_GRUPO = new Set([
  'no',
  'no sabe',
  'ninguno',
  'ninguna',
  '-',
  '--',
  'n/a',
  'na',
  'sin datos',
  'sin especificar',
]);

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function limpiarTextoCelda(valor: unknown): string {
  if (valor === null || valor === undefined) return '';
  let str = String(valor).trim();
  // Quita el apóstrofo inicial que agrega sanitizarCeldaPlanilla ante +, -, =, @, |
  if (/^'[=+\-@|＝＋－＠]/.test(str)) {
    str = str.slice(1).trim();
  }
  return str;
}

export function encontrarValorPorColumna(
  fila: Record<string, any>,
  regla: ReglaColumna,
): any {
  const columnas = Object.entries(fila).map(([key, value]) => ({
    keyNorm: normalizarColumna(key),
    value,
  }));
  const exactas = [...regla.exactas, ...(regla.parciales ?? [])].map(normalizarColumna);
  const parciales = (regla.parciales ?? []).map(normalizarColumna);
  const excluir = (regla.excluir ?? []).map(normalizarColumna);

  // 1) Coincidencia exacta
  for (const claveNorm of exactas) {
    const exacta = columnas.find((c) => c.keyNorm === claveNorm);
    if (exacta) return exacta.value;
  }

  // 2) Coincidencia parcial solo en claves permitidas, respetando exclusiones
  for (const claveNorm of parciales) {
    const parcial = columnas.find(
      (c) =>
        c.keyNorm.includes(claveNorm) &&
        !excluir.some((ex) => c.keyNorm.includes(ex) && !claveNorm.includes(ex)),
    );
    if (parcial) return parcial.value;
  }

  return '';
}

export function normalizarFechaPlanilla(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null;

  // Serial de fecha de Excel
  if (typeof valor === 'number') {
    if (valor > 0 && valor < 100000) {
      const fechaUtc = new Date(Math.round((valor - 25569) * 86400 * 1000));
      if (!isNaN(fechaUtc.getTime())) {
        return fechaUtc.toISOString().slice(0, 10);
      }
    }
    return null;
  }

  if (valor instanceof Date && !isNaN(valor.getTime())) {
    return valor.toISOString().slice(0, 10);
  }

  const str = limpiarTextoCelda(valor);
  if (!str) return null;

  // ISO YYYY-MM-DD
  const matchIso = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (matchIso) {
    const y = Number(matchIso[1]);
    const m = Number(matchIso[2]);
    const d = Number(matchIso[3]);
    if (!esFechaCalendarioValida(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  // DD/MM/YYYY o DD-MM-YYYY o DD.MM.YYYY
  const matchHisp = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (matchHisp) {
    const d = Number(matchHisp[1]);
    const m = Number(matchHisp[2]);
    const y = Number(matchHisp[3]);
    if (!esFechaCalendarioValida(y, m, d)) return null;
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  return null;
}

export function parsearTipoMiembro(raw: unknown): {
  valor?: 'PROTAGONISTA' | 'EDUCADOR';
  error?: string;
} {
  const texto = normalizarTextoPlano(limpiarTextoCelda(raw));
  if (!texto) return {};
  if (['protagonista', 'beneficiario', 'beneficiaria', 'joven', 'scout'].includes(texto)) {
    return { valor: 'PROTAGONISTA' };
  }
  if (
    [
      'educador',
      'educadora',
      'adulto',
      'adulta',
      'dirigente',
      'colaborador',
      'colaboradora',
    ].includes(texto)
  ) {
    return { valor: 'EDUCADOR' };
  }
  return {
    error: `Categoría "${limpiarTextoCelda(raw)}" inválida (usá "Protagonista" o "Educador").`,
  };
}

function normalizarFactorRh(raw: string): { valor: string; error?: string } {
  const limpio = limpiarTextoCelda(raw);
  if (!limpio) return { valor: '' };
  const norm = normalizarTextoPlano(limpio).replace(/\s+/g, '');
  if (FRASES_NEGATIVAS_FACTOR.has(normalizarTextoPlano(limpio))) return { valor: '' };
  if (
    norm === '+' ||
    norm === 'rh+' ||
    norm === 'positivo' ||
    norm === 'pos' ||
    norm === 'rhpositivo'
  ) {
    return { valor: '+' };
  }
  if (
    norm === '-' ||
    norm === 'rh-' ||
    norm === 'negativo' ||
    norm === 'neg' ||
    norm === 'rhnegativo'
  ) {
    return { valor: '-' };
  }
  return {
    valor: '',
    error: `Factor RH "${limpio}" inválido (usá RH+, RH-, Positivo, Negativo, + o -).`,
  };
}

export function parsearGrupoYFactorSanguineo(
  rawGrupo: unknown,
  rawFactor: unknown,
): { grupoSanguineo: string; factorRh: string; error?: string } {
  const grupoStr = limpiarTextoCelda(rawGrupo);
  const factorStr = limpiarTextoCelda(rawFactor);

  let grupoSanguineo = '';
  let factorRh = '';

  if (grupoStr) {
    const grupoNormPlano = normalizarTextoPlano(grupoStr);
    if (!FRASES_NEGATIVAS_GRUPO.has(grupoNormPlano)) {
      const compact = grupoNormPlano.toUpperCase().replace(/\s+/g, '');
      const matchCombinado = compact.match(/^(AB|A|B|0|O)(?:RH)?(\+|-|POSITIVO|POS|NEGATIVO|NEG)?$/);
      if (!matchCombinado) {
        return {
          grupoSanguineo: '',
          factorRh: '',
          error: `Grupo sanguíneo "${grupoStr}" inválido (usá 0, A, B o AB).`,
        };
      }
      grupoSanguineo = matchCombinado[1] === 'O' ? '0' : matchCombinado[1];
      if (matchCombinado[2] && !factorStr) {
        const resFactor = normalizarFactorRh(matchCombinado[2]);
        if (resFactor.error) {
          return { grupoSanguineo: '', factorRh: '', error: resFactor.error };
        }
        factorRh = resFactor.valor;
      }
    }
  }

  if (factorStr) {
    const resFactor = normalizarFactorRh(factorStr);
    if (resFactor.error) {
      return { grupoSanguineo: '', factorRh: '', error: resFactor.error };
    }
    factorRh = resFactor.valor;
  }

  return { grupoSanguineo, factorRh };
}

function limpiarDetalleSalud(raw: unknown): string {
  const limpio = limpiarTextoCelda(raw);
  if (!limpio) return '';
  if (FRASES_NEGATIVAS.has(normalizarTextoPlano(limpio))) return '';
  return limpio;
}

function parsearCatalogoYDetalle(
  raw: unknown,
  opciones: readonly { value: string; label: string }[],
  inferir: (texto: string, target: Set<string>) => void,
  codigoFallback?: string,
): { tipos: string[]; detalle: string } {
  const detalle = limpiarDetalleSalud(raw);
  if (!detalle) return { tipos: [], detalle: '' };

  const tipos = new Set<string>();
  const partes = detalle
    .split(/[,;/|]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const parte of partes) {
    const pNorm = normalizarColumna(parte);
    for (const op of opciones) {
      if (pNorm === normalizarColumna(op.value) || pNorm === normalizarColumna(op.label)) {
        tipos.add(op.value);
      }
    }
    inferir(parte, tipos);
  }

  // También inferir sobre el texto completo por frases compuestas
  inferir(detalle, tipos);

  if (tipos.size === 0 && codigoFallback) {
    tipos.add(codigoFallback);
  }

  return { tipos: Array.from(tipos), detalle };
}

export function parsearDietaPlanilla(raw: unknown): { tipos: string[]; detalle: string } {
  return parsearCatalogoYDetalle(
    raw,
    OPCIONES_DIETA_ESTANDAR,
    (texto, target) => {
      const norm = normalizarTextoPlano(texto);
      if (/vegetarian/.test(norm)) target.add('VEGETARIANO');
      if (/vegan/.test(norm)) target.add('VEGANO');
      if (/celiac|tacc|gluten/.test(norm)) target.add('CELIACO');
      if (/lactos|lacte/.test(norm)) target.add('SIN_LACTOSA');
      if (/diabet/.test(norm)) target.add('DIABETICO');
      if (/hiposodic|sin sal|baja en sodio/.test(norm)) target.add('HIPOSODICO');
    },
    'OTRO',
  );
}

export function parsearAlergiasPlanilla(raw: unknown): { tipos: string[]; detalle: string } {
  return parsearCatalogoYDetalle(
    raw,
    OPCIONES_ALERGIA_ESTANDAR,
    (texto, target) => {
      const norm = normalizarTextoPlano(texto);
      if (
        /mani|nuez|almendra|huevo|leche|trigo|marisco|chocolate|tomate|frutilla|alimento|comida|pescado|soja|gluten/.test(
          norm,
        )
      ) {
        target.add('ALIMENTOS');
      }
      if (
        /penicilina|amoxicilina|ibuprofeno|aspirina|paracetamol|dipirona|antibiotico|medicamento|droga|remedio|sulfa|aines/.test(
          norm,
        )
      ) {
        target.add('MEDICAMENTOS');
      }
      if (/abeja|avispa|hormiga|mosquito|insecto|picadura/.test(norm)) {
        target.add('PICADURAS');
      }
      if (/polen|acaro|polvo|humedad|pelo|gato|perro|ambiental|rinitis|graminea/.test(norm)) {
        target.add('AMBIENTALES');
      }
    },
    'OTRAS',
  );
}

export function parsearEnfermedadesPlanilla(raw: unknown): { tipos: string[]; detalle: string } {
  return parsearCatalogoYDetalle(
    raw,
    OPCIONES_CONDICION_ESTANDAR,
    (texto, target) => {
      const norm = normalizarTextoPlano(texto);
      if (/asma|bronco/.test(norm)) target.add('ASMA');
      if (/diabet/.test(norm)) target.add('DIABETES');
      if (/epilep|convulsion/.test(norm)) target.add('EPILEPSIA');
      if (/cardio|corazon|soplo|arritmia/.test(norm)) target.add('CARDIOPATIA');
      if (/hipertens|presion alta/.test(norm)) target.add('HIPERTENSION');
      if (/hipotens|presion baja/.test(norm)) target.add('HIPOTENSION');
    },
    'OTRA',
  );
}

const EXCLUIR_OTRA_PERSONA = [
  'madre',
  'padre',
  'tutor',
  'responsable',
  'hermano',
  'hermana',
  'emergencia',
  'urgencia',
  'obrasocial',
];

function esFilaVacia(fila: Record<string, any>): boolean {
  return Object.values(fila).every((v) => limpiarTextoCelda(v) === '');
}

function resolverDniEnCelda(raw: string): { limpio: string; valido: boolean } {
  const limpio = normalizarDni(raw);
  const paraValidar = limpio.length <= 9 ? limpio : raw.replace(/[.\s]/g, '');
  return { limpio, valido: esDniValido(paraValidar) };
}

function calcularTieneDatosSalud(fila: Partial<FilaImportada>): boolean {
  return Boolean(
    fila.grupoSanguineo ||
      fila.factorRh ||
      (fila.regimenDietarioTipos && fila.regimenDietarioTipos.length > 0) ||
      fila.regimenDietarioDetalle ||
      (fila.alergiasTipos && fila.alergiasTipos.length > 0) ||
      fila.alergiasDetalle ||
      fila.medicacionHabitual ||
      (fila.condicionesMedicasTipos && fila.condicionesMedicasTipos.length > 0) ||
      fila.enfermedadesCronicasDetalle ||
      fila.observacionesMedicas,
  );
}

function calcularResumenExtras(fila: Partial<FilaImportada>): string[] {
  const grupos: string[] = [];
  if (fila.telefonoContacto || fila.emailContacto) grupos.push('Contacto');
  if (fila.domicilio) grupos.push('Domicilio');
  if (fila.fechaIngreso) grupos.push('Ingreso');
  if (fila.unidadNombre || fila.rolNombre || fila.tipoMiembro) grupos.push('Rama/Rol');
  if (
    fila.madreNombres ||
    fila.madreDni ||
    fila.madreTelefono ||
    fila.madreEmail ||
    fila.madreDomicilio ||
    fila.madreProfesion ||
    fila.padreNombres ||
    fila.padreDni ||
    fila.padreTelefono ||
    fila.padreEmail ||
    fila.padreDomicilio ||
    fila.padreProfesion ||
    fila.tutorNombres ||
    fila.tutorDni ||
    fila.tutorTelefono ||
    fila.tutorEmail ||
    fila.tutorDomicilio ||
    fila.tutorVinculo
  ) {
    grupos.push('Familia');
  }
  if (fila.hermanoDni) grupos.push('Hermano');
  if (
    fila.nacionalidad ||
    fila.religion ||
    fila.escolaridadInstitucion ||
    fila.escolaridadGrado
  ) {
    grupos.push('Escolaridad');
  }
  if (
    fila.obraSocial ||
    fila.obraSocialAfiliado ||
    fila.telefonoUrgencias ||
    fila.telefonoEmergencia2
  ) {
    grupos.push('Cobertura');
  }
  if (calcularTieneDatosSalud(fila)) grupos.push('Salud');
  if (fila.notaInterna) grupos.push('Nota');
  return grupos;
}

export function resumirGruposDetectados(filas: FilaImportada[]): string[] {
  const orden = [
    'Contacto',
    'Domicilio',
    'Ingreso',
    'Rama/Rol',
    'Escolaridad',
    'Hermano',
    'Familia',
    'Cobertura',
    'Salud',
    'Nota',
  ];
  const presentes = new Set<string>();
  for (const f of filas) {
    for (const g of f.resumenExtras ?? []) presentes.add(g);
  }
  return orden.filter((g) => presentes.has(g));
}

export function parsearFilasImportacion(
  filasCrudas: Record<string, any>[],
  ctx: ContextoParseoImportacion,
): FilaImportada[] {
  const hoyIso = ctx.hoyIso ?? obtenerHoyLocalISO();
  const dnisEnArchivo = new Set<string>();
  const resultado: FilaImportada[] = [];

  const unidadesPorNorm = new Map(
    ctx.unidadesPermitidas.map((u) => [normalizarColumna(u.nombre), u]),
  );
  const rolesPorNorm = new Map(
    ctx.rolesPermitidos.map((r) => [normalizarColumna(r.nombre), r]),
  );
  const existentesPorDni = new Map(
    ctx.miembrosExistentes.map((m) => [normalizarDni(m.dni), m]),
  );

  for (let i = 0; i < filasCrudas.length; i++) {
    const fila = filasCrudas[i];
    if (!fila || typeof fila !== 'object' || esFilaVacia(fila)) continue;

    const idTemporal = `fila-${i + 1}`;
    const erroresFila: string[] = [];

    // 1. Identidad obligatoria
    const rawDni = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['dni', 'documento', 'nrodocumento', 'cedula'],
        parciales: ['dni', 'documento', 'nrodocumento', 'cedula'],
        excluir: EXCLUIR_OTRA_PERSONA,
      }),
    );
    const { limpio: dniLimpio, valido: dniOk } = resolverDniEnCelda(rawDni);

    const nombre = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['nombre', 'nombres', 'primernombre'],
        parciales: ['nombre', 'nombres'],
        excluir: [...EXCLUIR_OTRA_PERSONA, 'apellido'],
      }),
    );
    const apellido = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['apellido', 'apellidos'],
        parciales: ['apellido'],
        excluir: [...EXCLUIR_OTRA_PERSONA, 'nombre'],
      }),
    );
    const rawFechaNac = encontrarValorPorColumna(fila, {
      exactas: [
        'fechanacimiento',
        'fechadenacimiento',
        'nacimiento',
        'fecnac',
        'fnac',
        'cumpleanos',
      ],
      parciales: ['fechanacimiento', 'fechadenacimiento', 'nacimiento', 'fecnac', 'cumpleanos'],
      excluir: ['madre', 'padre', 'tutor', 'responsable', 'hermano', 'hermana', 'autorizante'],
    });
    const fechaNacimiento = normalizarFechaPlanilla(rawFechaNac) || '';

    // 2. Ingreso y asignación
    const rawFechaIngreso = encontrarValorPorColumna(fila, {
      exactas: ['fechaingreso', 'fechadeingreso', 'ingreso', 'fecingreso', 'fechaalta'],
      parciales: ['fechaingreso', 'fechadeingreso', 'fecingreso', 'fechaalta'],
      excluir: ['madre', 'padre', 'tutor', 'responsable'],
    });
    const fechaIngreso = normalizarFechaPlanilla(rawFechaIngreso) || '';
    if (limpiarTextoCelda(rawFechaIngreso) && !fechaIngreso) {
      erroresFila.push('Fecha de ingreso inválida (usá AAAA-MM-DD o DD/MM/AAAA).');
    }

    const rawCategoria = encontrarValorPorColumna(fila, {
      exactas: ['categoria', 'tipomiembro', 'tipo', 'perfil'],
      parciales: ['categoria', 'tipomiembro'],
      excluir: ['alergia', 'dieta', 'medica', 'salud'],
    });
    const resTipo = parsearTipoMiembro(rawCategoria);
    if (resTipo.error) erroresFila.push(resTipo.error);
    if (resTipo.valor === 'EDUCADOR' && !ctx.esGlobal) {
      erroresFila.push(
        'Solo un usuario con alcance global puede importar miembros con categoría Educador.',
      );
    }

    const unidadNombre = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['ramaseccion', 'rama', 'seccion', 'unidad', 'unidadnombre'],
        parciales: ['ramaseccion', 'seccion', 'unidad'],
        excluir: ['rol', 'permiso'],
      }),
    );
    let unidadId: number | undefined;
    if (unidadNombre) {
      const unidadEncontrada = unidadesPorNorm.get(normalizarColumna(unidadNombre));
      if (!unidadEncontrada) {
        erroresFila.push(
          `Rama / sección "${unidadNombre}" no encontrada o fuera de tu alcance.`,
        );
      } else {
        unidadId = unidadEncontrada.id;
      }
    }

    const rolNombre = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['rol', 'funcion', 'cargo', 'rolpermisos', 'rolfuncion'],
        parciales: ['rolfuncion', 'rolpermisos'],
      }),
    );
    let rolId: number | undefined;
    if (rolNombre) {
      const rolEncontrado = rolesPorNorm.get(normalizarColumna(rolNombre));
      if (!rolEncontrado) {
        erroresFila.push(`Rol "${rolNombre}" no encontrado o no asignable.`);
      } else {
        rolId = rolEncontrado.id;
      }
    }

    // 3. Contacto y datos personales
    const telefonoContacto = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['telefono', 'celular', 'tel', 'telefonocontacto', 'telefonodelmiembro', 'cel'],
        parciales: ['telefono', 'celular', 'telcontacto'],
        excluir: EXCLUIR_OTRA_PERSONA,
      }),
    );
    const emailContacto = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['email', 'correo', 'mail', 'correoelectronico', 'emailcontacto', 'emaildelmiembro'],
        parciales: ['email', 'correoelectronico', 'mail'],
        excluir: EXCLUIR_OTRA_PERSONA,
      }),
    );
    const domicilio = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['domicilio', 'direccion', 'calle', 'domicilioreal', 'protagonistadomicilio'],
        parciales: ['domicilio', 'direccion', 'calle'],
        excluir: EXCLUIR_OTRA_PERSONA,
      }),
    );
    const nacionalidad = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['nacionalidad', 'menornacionalidad', 'pais'],
        parciales: ['nacionalidad'],
        excluir: ['madre', 'padre', 'tutor', 'autorizante'],
      }),
    );
    const religion = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['religion', 'credo'],
        parciales: ['religion'],
      }),
    );
    const escolaridadInstitucion = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'escolaridadinstitucion',
          'escolaridad',
          'escuela',
          'colegio',
          'institucion',
          'institucioneducativa',
        ],
        parciales: ['escolaridad', 'escuela', 'colegio', 'institucion'],
        excluir: ['grado', 'ano', 'anio', 'curso', 'carrera'],
      }),
    );
    const escolaridadGrado = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'gradoanoescolar',
          'grado',
          'anoescolar',
          'anioescolar',
          'curso',
          'carrera',
          'escolaridadgrado',
        ],
        parciales: ['grado', 'anoescolar', 'anioescolar', 'cursado'],
      }),
    );

    // 4. Hermano y familia
    const rawHermanoDni = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['dnihermanoa', 'dnihermano', 'dnihermana', 'hermanodni', 'hermanadni'],
        parciales: ['dnihermano', 'dnihermana', 'hermanodni', 'hermanadni'],
      }),
    );
    let hermanoDni = '';
    if (rawHermanoDni) {
      const resHerm = resolverDniEnCelda(rawHermanoDni);
      if (!resHerm.valido) {
        erroresFila.push(`DNI de hermano/a "${rawHermanoDni}" inválido.`);
      } else {
        hermanoDni = resHerm.limpio;
      }
    }

    const madreNombres = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'madrenombreyapellido',
          'madrenombres',
          'madrenombre',
          'madreapellidoynombres',
          'nombremadre',
          'nombreyapellidomadre',
          'madre',
        ],
        parciales: ['madrenombre', 'nombremadre', 'nombreyapellidomadre', 'madreapellido'],
        excluir: [
          'dni',
          'telefono',
          'celular',
          'tel',
          'email',
          'correo',
          'mail',
          'domicilio',
          'direccion',
          'profesion',
          'ocupacion',
        ],
      }),
    );
    const madreDni = normalizarDni(
      limpiarTextoCelda(
        encontrarValorPorColumna(fila, {
          exactas: ['madredni', 'dnimadre', 'documentomadre'],
          parciales: ['madredni', 'dnimadre', 'documentomadre'],
        }),
      ),
    );
    const madreTelefono = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'madretelefono',
          'telefonomadre',
          'madrecelular',
          'celularmadre',
          'madretel',
          'telmadre',
        ],
        parciales: [
          'madretelefono',
          'telefonomadre',
          'madrecelular',
          'celularmadre',
          'madretel',
          'telmadre',
        ],
      }),
    );
    const madreEmail = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'madreemail',
          'emailmadre',
          'madremail',
          'mailmadre',
          'madrecorreo',
          'correomadre',
        ],
        parciales: [
          'madreemail',
          'emailmadre',
          'madremail',
          'mailmadre',
          'madrecorreo',
          'correomadre',
        ],
      }),
    );
    const madreDomicilio = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['madredomicilio', 'domiciliomadre', 'madredireccion', 'direccionmadre'],
        parciales: ['madredomicilio', 'domiciliomadre', 'madredireccion', 'direccionmadre'],
      }),
    );
    const madreProfesion = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['madreprofesion', 'profesionmadre', 'madreocupacion', 'ocupacionmadre'],
        parciales: ['madreprofesion', 'profesionmadre', 'madreocupacion', 'ocupacionmadre'],
      }),
    );

    const padreNombres = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'padrenombreyapellido',
          'padrenombres',
          'padrenombre',
          'padreapellidoynombres',
          'nombrepadre',
          'nombreyapellidopadre',
          'padre',
        ],
        parciales: ['padrenombre', 'nombrepadre', 'nombreyapellidopadre', 'padreapellido'],
        excluir: [
          'dni',
          'telefono',
          'celular',
          'tel',
          'email',
          'correo',
          'mail',
          'domicilio',
          'direccion',
          'profesion',
          'ocupacion',
        ],
      }),
    );
    const padreDni = normalizarDni(
      limpiarTextoCelda(
        encontrarValorPorColumna(fila, {
          exactas: ['padredni', 'dnipadre', 'documentopadre'],
          parciales: ['padredni', 'dnipadre', 'documentopadre'],
        }),
      ),
    );
    const padreTelefono = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'padretelefono',
          'telefonopadre',
          'padrecelular',
          'celularpadre',
          'padretel',
          'telpadre',
        ],
        parciales: [
          'padretelefono',
          'telefonopadre',
          'padrecelular',
          'celularpadre',
          'padretel',
          'telpadre',
        ],
      }),
    );
    const padreEmail = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'padreemail',
          'emailpadre',
          'padremail',
          'mailpadre',
          'padrecorreo',
          'correopadre',
        ],
        parciales: [
          'padreemail',
          'emailpadre',
          'padremail',
          'mailpadre',
          'padrecorreo',
          'correopadre',
        ],
      }),
    );
    const padreDomicilio = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['padredomicilio', 'domiciliopadre', 'padredireccion', 'direccionpadre'],
        parciales: ['padredomicilio', 'domiciliopadre', 'padredireccion', 'direccionpadre'],
      }),
    );
    const padreProfesion = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['padreprofesion', 'profesionpadre', 'padreocupacion', 'ocupacionpadre'],
        parciales: ['padreprofesion', 'profesionpadre', 'padreocupacion', 'ocupacionpadre'],
      }),
    );

    const tutorNombres = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'tutoranombreyapellido',
          'tutornombreyapellido',
          'tutornombres',
          'tutoranombres',
          'tutornombre',
          'tutoranombre',
          'nombretutor',
          'nombretutora',
          'nombreyapellidotutor',
          'nombreyapellidotutora',
          'tutor',
          'tutora',
        ],
        parciales: [
          'tutoranombre',
          'tutornombre',
          'nombretutor',
          'nombreyapellidotutor',
          'tutorapellido',
        ],
        excluir: [
          'dni',
          'telefono',
          'celular',
          'tel',
          'email',
          'correo',
          'mail',
          'domicilio',
          'direccion',
          'vinculo',
          'relacion',
        ],
      }),
    );
    const tutorDni = normalizarDni(
      limpiarTextoCelda(
        encontrarValorPorColumna(fila, {
          exactas: ['tutoradni', 'tutordni', 'dnitutor', 'dnitutora', 'documentotutor'],
          parciales: ['tutoradni', 'tutordni', 'dnitutor', 'documentotutor'],
        }),
      ),
    );
    const tutorTelefono = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'tutoratelefono',
          'tutortelefono',
          'telefonotutor',
          'telefonotutora',
          'tutorcelular',
          'tutoracelular',
          'celulartutor',
          'teltutor',
        ],
        parciales: [
          'tutoratelefono',
          'tutortelefono',
          'telefonotutor',
          'tutorcelular',
          'tutoracelular',
          'celulartutor',
          'teltutor',
        ],
      }),
    );
    const tutorEmail = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'tutoraemail',
          'tutoremail',
          'emailtutor',
          'emailtutora',
          'tutormail',
          'tutorcorreo',
          'correotutor',
        ],
        parciales: [
          'tutoraemail',
          'tutoremail',
          'emailtutor',
          'tutormail',
          'tutorcorreo',
          'correotutor',
        ],
      }),
    );
    const tutorDomicilio = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'tutoradomicilio',
          'tutordomicilio',
          'domiciliotutor',
          'domiciliotutora',
          'tutordireccion',
          'direcciontutor',
        ],
        parciales: [
          'tutoradomicilio',
          'tutordomicilio',
          'domiciliotutor',
          'tutordireccion',
          'direcciontutor',
        ],
      }),
    );
    const tutorVinculo = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'tutoravinculo',
          'tutorvinculo',
          'vinculotutor',
          'vinculotutora',
          'tutorrelacion',
          'tutorarelacion',
        ],
        parciales: ['tutoravinculo', 'tutorvinculo', 'vinculotutor', 'tutorrelacion'],
      }),
    );

    // 5. Cobertura y emergencias
    const obraSocial = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: ['obrasocialprepaga', 'obrasocial', 'prepaga', 'coberturamedica', 'cobertura'],
        parciales: ['obrasocial', 'prepaga'],
        excluir: ['afiliado', 'credencial', 'emergencia', 'telefono', 'tel', 'numero', 'nro'],
      }),
    );
    const obraSocialAfiliado = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'ndeafiliadoobrasocial',
          'nodeafiliadoobrasocial',
          'nrodeafiliadoobrasocial',
          'obrasocialafiliado',
          'afiliadoobrasocial',
          'nroafiliado',
          'numafiliado',
          'numeroafiliado',
          'afiliado',
          'credencial',
          'nrocredencial',
        ],
        parciales: ['afiliado', 'credencial'],
      }),
    );
    const telefonoUrgencias = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'telefonodeurgenciasemergencia1',
          'telefonourgencias',
          'telefonodeurgencias',
          'urgencias',
          'telemergencia1',
          'telefonoemergencia1',
          'emergencia1',
          'emergenciatelefono',
          'telefonoemergencia',
        ],
        parciales: ['urgencia', 'emergencia'],
        excluir: ['2', 'dos', 'obrasocial', 'nombre', 'vinculo'],
      }),
    );
    const telefonoEmergencia2 = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'telefonodeemergencia2',
          'telefonoemergencia2',
          'telemergencia2',
          'emergencia2',
          'telurgencia2',
          'telefonourgencias2',
        ],
        parciales: ['emergencia2', 'urgencia2', 'emergenciados'],
      }),
    );

    // 6. Salud rápida
    const rawGrupo = encontrarValorPorColumna(fila, {
      exactas: ['gruposanguineo', 'gruposangre', 'sangre', 'tiposangre'],
      parciales: ['gruposanguineo', 'gruposangre', 'tiposangre'],
    });
    const rawFactor = encontrarValorPorColumna(fila, {
      exactas: ['factorrh', 'rh', 'factor'],
      parciales: ['factorrh'],
    });
    const resSangre = parsearGrupoYFactorSanguineo(rawGrupo, rawFactor);
    if (resSangre.error) erroresFila.push(resSangre.error);

    const resDieta = parsearDietaPlanilla(
      encontrarValorPorColumna(fila, {
        exactas: [
          'regimendietariodieta',
          'regimendietario',
          'dieta',
          'dietaespecial',
          'regimenalimentario',
          'restriccionalimentaria',
        ],
        parciales: ['regimendietario', 'dieta', 'alimentari'],
      }),
    );
    const resAlergias = parsearAlergiasPlanilla(
      encontrarValorPorColumna(fila, {
        exactas: ['alergias', 'alergia', 'sufrealergia', 'alergiasdetalle'],
        parciales: ['alergia'],
      }),
    );
    const medicacionHabitual = limpiarDetalleSalud(
      encontrarValorPorColumna(fila, {
        exactas: ['medicacionhabitual', 'medicacion', 'medicamento', 'medicamentos', 'tomamedicacion'],
        parciales: ['medicacion', 'medicamento'],
      }),
    );
    const resEnfermedades = parsearEnfermedadesPlanilla(
      encontrarValorPorColumna(fila, {
        exactas: [
          'enfermedadescronicas',
          'enfermedadcronica',
          'condicionesmedicas',
          'condicionmedica',
          'patologias',
          'patologia',
        ],
        parciales: [
          'enfermedadcronica',
          'enfermedadescronicas',
          'condicionmedica',
          'condicionesmedicas',
          'patologia',
        ],
      }),
    );
    const observacionesMedicas = limpiarDetalleSalud(
      encontrarValorPorColumna(fila, {
        exactas: [
          'observacionesmedicas',
          'observacionmedica',
          'notasmedicas',
          'saludobservaciones',
          'cuidadosmedicos',
        ],
        parciales: ['observacionesmedicas', 'observacionmedica', 'notasmedicas', 'cuidadosmedicos'],
      }),
    );

    // 7. Nota interna
    const notaInterna = limpiarTextoCelda(
      encontrarValorPorColumna(fila, {
        exactas: [
          'notainterna',
          'notasinternas',
          'nota',
          'notas',
          'observaciones',
          'observacion',
          'comentarios',
          'comentario',
        ],
        parciales: ['notainterna', 'observacion', 'comentario'],
        excluir: ['medic', 'salud', 'dieta', 'alergia', 'retiro'],
      }),
    );

    // Validaciones críticas
    if (!dniOk) {
      erroresFila.unshift(
        'DNI inválido o vacío (debe tener entre 7 y 11 dígitos, y no ser el CUIL).',
      );
    } else if (dnisEnArchivo.has(dniLimpio)) {
      erroresFila.unshift('DNI repetido dentro de la misma planilla.');
    } else {
      dnisEnArchivo.add(dniLimpio);
    }

    if (!nombre || !apellido) {
      erroresFila.push('Nombre y apellido son obligatorios.');
    } else if (nombre.length > 100 || apellido.length > 100) {
      erroresFila.push('Nombre y apellido no pueden superar los 100 caracteres.');
    }

    if (!fechaNacimiento) {
      erroresFila.push('Fecha de nacimiento requerida (ej: YYYY-MM-DD o DD/MM/AAAA).');
    } else if (fechaNacimiento > hoyIso) {
      erroresFila.push('La fecha de nacimiento no puede ser futura.');
    }

    if (emailContacto && (emailContacto.length > 150 || !EMAIL_REGEX.test(emailContacto))) {
      erroresFila.push(`Email "${emailContacto}" inválido.`);
    }
    if (telefonoContacto.length > 50) {
      erroresFila.push('El teléfono no puede superar los 50 caracteres.');
    }
    if (hermanoDni && dniOk && hermanoDni === dniLimpio) {
      erroresFila.push('El DNI del hermano/a no puede ser igual al DNI del miembro.');
    }
    if (notaInterna.length > 2000) {
      erroresFila.push('La nota interna no puede superar los 2000 caracteres.');
    }

    const base: FilaImportada = {
      idTemporal,
      dni: dniOk ? dniLimpio : rawDni || '(vacío)',
      nombre,
      apellido,
      fechaNacimiento,
      telefonoContacto,
      emailContacto,
      domicilio,
      estado: 'VALIDO_NUEVO',
      fechaIngreso: fechaIngreso || undefined,
      tipoMiembro: resTipo.valor,
      unidadNombre: unidadNombre || undefined,
      unidadId,
      rolNombre: rolNombre || undefined,
      rolId,
      nacionalidad: nacionalidad || undefined,
      religion: religion || undefined,
      escolaridadInstitucion: escolaridadInstitucion || undefined,
      escolaridadGrado: escolaridadGrado || undefined,
      hermanoDni: hermanoDni || undefined,
      madreNombres: madreNombres || undefined,
      madreDni: madreDni || undefined,
      madreTelefono: madreTelefono || undefined,
      madreEmail: madreEmail || undefined,
      madreDomicilio: madreDomicilio || undefined,
      madreProfesion: madreProfesion || undefined,
      padreNombres: padreNombres || undefined,
      padreDni: padreDni || undefined,
      padreTelefono: padreTelefono || undefined,
      padreEmail: padreEmail || undefined,
      padreDomicilio: padreDomicilio || undefined,
      padreProfesion: padreProfesion || undefined,
      tutorNombres: tutorNombres || undefined,
      tutorDni: tutorDni || undefined,
      tutorTelefono: tutorTelefono || undefined,
      tutorEmail: tutorEmail || undefined,
      tutorDomicilio: tutorDomicilio || undefined,
      tutorVinculo: tutorVinculo || undefined,
      obraSocial: obraSocial || undefined,
      obraSocialAfiliado: obraSocialAfiliado || undefined,
      telefonoUrgencias: telefonoUrgencias || undefined,
      telefonoEmergencia2: telefonoEmergencia2 || undefined,
      grupoSanguineo: resSangre.grupoSanguineo || undefined,
      factorRh: resSangre.factorRh || undefined,
      regimenDietarioTipos: resDieta.tipos.length > 0 ? resDieta.tipos : undefined,
      regimenDietarioDetalle: resDieta.detalle || undefined,
      alergiasTipos: resAlergias.tipos.length > 0 ? resAlergias.tipos : undefined,
      alergiasDetalle: resAlergias.detalle || undefined,
      medicacionHabitual: medicacionHabitual || undefined,
      condicionesMedicasTipos:
        resEnfermedades.tipos.length > 0 ? resEnfermedades.tipos : undefined,
      enfermedadesCronicasDetalle: resEnfermedades.detalle || undefined,
      observacionesMedicas: observacionesMedicas || undefined,
      notaInterna: notaInterna || undefined,
    };

    base.tieneDatosSalud = calcularTieneDatosSalud(base);
    base.resumenExtras = calcularResumenExtras(base);

    if (erroresFila.length > 0) {
      base.estado = 'ERROR';
      base.motivoError = erroresFila.join(' · ');
      resultado.push(base);
      continue;
    }

    const existente = existentesPorDni.get(dniLimpio);
    if (existente) {
      const unidadesExistentesIds = (existente.asignaciones ?? [])
        .filter((a) => a.activo !== false)
        .map((a) => a.unidadId ?? a.unidad?.id)
        .filter((id): id is number => typeof id === 'number' && Number.isFinite(id));

      base.estado = 'VALIDO_EXISTENTE';
      base.miembroExistenteId = existente.id;
      base.nombreExistente = `${existente.apellido}, ${existente.nombre}`;
      base.datosFijosExistentes = existente.datosFijosJson;
      base.unidadesExistentesIds = unidadesExistentesIds;
    } else {
      base.estado = 'VALIDO_NUEVO';
    }

    resultado.push(base);
  }

  return resultado;
}

export interface FilaOrdenadaImportacion {
  fila: FilaImportada;
  hermanoDniEfectivo?: string;
}

/**
 * Ordena las filas para que todo hermano referenciado por `hermanoDni` dentro del mismo lote
 * se cree antes que quien lo referencia. Ante ciclos mutuos (A → B y B → A), omite el vínculo
 * en la primera fila del ciclo para que la segunda vincule a ambos en el mismo grupo familiar.
 */
export function ordenarFilasParaImportacion(filas: FilaImportada[]): FilaOrdenadaImportacion[] {
  const nuevosPorDni = new Map<string, FilaImportada>();
  for (const f of filas) {
    if (f.estado === 'VALIDO_NUEVO') nuevosPorDni.set(f.dni, f);
  }

  const estadoVisita = new Map<string, 'visitando' | 'listo'>();
  const resultado: FilaOrdenadaImportacion[] = [];

  const visitar = (f: FilaImportada) => {
    if (f.estado !== 'VALIDO_NUEVO') {
      resultado.push({ fila: f });
      return;
    }
    const estado = estadoVisita.get(f.dni);
    if (estado === 'listo') return;
    if (estado === 'visitando') return;

    estadoVisita.set(f.dni, 'visitando');
    let hermanoDniEfectivo = f.hermanoDni;

    if (f.hermanoDni && nuevosPorDni.has(f.hermanoDni)) {
      const hermano = nuevosPorDni.get(f.hermanoDni)!;
      if (estadoVisita.get(hermano.dni) === 'visitando') {
        // Ciclo detectado: esta fila se crea sin hermanoDni; la que estaba visitándose la vinculará.
        hermanoDniEfectivo = undefined;
      } else {
        visitar(hermano);
      }
    }

    estadoVisita.set(f.dni, 'listo');
    resultado.push({ fila: f, hermanoDniEfectivo });
  };

  // Primero procesar filas nuevas que no apuntan a otro nuevo del lote
  for (const f of filas) {
    if (f.estado === 'VALIDO_NUEVO' && (!f.hermanoDni || !nuevosPorDni.has(f.hermanoDni))) {
      visitar(f);
    }
  }
  // Luego el resto de las filas nuevas (con dependencias o ciclos)
  for (const f of filas) {
    if (f.estado === 'VALIDO_NUEVO') {
      visitar(f);
    }
  }
  // Finalmente las existentes
  for (const f of filas) {
    if (f.estado !== 'VALIDO_NUEVO') {
      resultado.push({ fila: f });
    }
  }

  return resultado;
}

export function construirDatosFijosDesdeFila(
  fila: Partial<FilaImportada>,
  opciones: {
    incluirSalud?: boolean;
    esAlta?: boolean;
    datosFijosExistentes?: Record<string, any> | null;
  } = {},
): Record<string, unknown> {
  const { incluirSalud = true, esAlta = false, datosFijosExistentes = null } = opciones;
  const tienePrevios =
    datosFijosExistentes &&
    typeof datosFijosExistentes === 'object' &&
    !Array.isArray(datosFijosExistentes);

  const nuevos: Record<string, unknown> = {};
  const setTexto = (clave: string, valor: string | undefined) => {
    if (valor && valor.trim()) nuevos[clave] = valor.trim();
  };

  // Domicilio y teléfono
  if (fila.domicilio) {
    setTexto('domicilio', fila.domicilio);
    if (esAlta || (tienePrevios && 'protagonista_domicilio' in datosFijosExistentes)) {
      setTexto('protagonista_domicilio', fila.domicilio);
    }
  }
  if (esAlta && fila.telefonoContacto) {
    setTexto('protagonista_telefono', fila.telefonoContacto);
  }

  // Datos personales y escolaridad
  setTexto('menor_nacionalidad', fila.nacionalidad);
  setTexto('religion', fila.religion);
  setTexto('escolaridad_institucion', fila.escolaridadInstitucion);
  setTexto('escolaridad_grado', fila.escolaridadGrado);

  // Madre
  setTexto('madre_nombres', fila.madreNombres);
  setTexto('madre_dni', fila.madreDni);
  setTexto('madre_telefono', fila.madreTelefono);
  setTexto('madre_email', fila.madreEmail);
  setTexto('madre_domicilio', fila.madreDomicilio);
  setTexto('madre_profesion', fila.madreProfesion);

  // Padre
  setTexto('padre_nombres', fila.padreNombres);
  setTexto('padre_dni', fila.padreDni);
  setTexto('padre_telefono', fila.padreTelefono);
  setTexto('padre_email', fila.padreEmail);
  setTexto('padre_domicilio', fila.padreDomicilio);
  setTexto('padre_profesion', fila.padreProfesion);

  // Tutor/a
  setTexto('tutor_nombres', fila.tutorNombres);
  setTexto('tutor_dni', fila.tutorDni);
  setTexto('tutor_telefono', fila.tutorTelefono);
  setTexto('tutor_email', fila.tutorEmail);
  setTexto('tutor_domicilio', fila.tutorDomicilio);
  setTexto('tutor_vinculo', fila.tutorVinculo);

  // Cobertura y emergencias (no son claves de salud en CLAVES_SALUD_DATOS_FIJOS)
  setTexto('obra_social', fila.obraSocial);
  setTexto('obra_social_afiliado', fila.obraSocialAfiliado);
  if (fila.telefonoUrgencias) {
    setTexto('telefono_urgencias', fila.telefonoUrgencias);
    setTexto('tel_emergencia_1', fila.telefonoUrgencias);
  }
  setTexto('tel_emergencia_2', fila.telefonoEmergencia2);

  // Salud rápida (solo si el actor tiene legajos.editar)
  if (incluirSalud) {
    setTexto('grupo_sanguineo', fila.grupoSanguineo);
    setTexto('factor_rh', fila.factorRh);

    if (
      (fila.regimenDietarioTipos && fila.regimenDietarioTipos.length > 0) ||
      fila.regimenDietarioDetalle
    ) {
      nuevos.regimen_dietario = true;
      if (fila.regimenDietarioTipos && fila.regimenDietarioTipos.length > 0) {
        nuevos.regimen_dietario_tipos = fila.regimenDietarioTipos;
      }
      setTexto('regimen_dietario_detalle', fila.regimenDietarioDetalle);
    }

    if ((fila.alergiasTipos && fila.alergiasTipos.length > 0) || fila.alergiasDetalle) {
      nuevos.sufre_alergia = true;
      if (fila.alergiasTipos && fila.alergiasTipos.length > 0) {
        nuevos.alergias_tipos = fila.alergiasTipos;
      }
      setTexto('alergias', fila.alergiasDetalle);
      setTexto('sufre_alergia_detalle', fila.alergiasDetalle);
    }

    if (fila.medicacionHabitual) {
      nuevos.toma_medicacion = true;
      setTexto('toma_medicacion_detalle', fila.medicacionHabitual);
    }

    if (
      (fila.condicionesMedicasTipos && fila.condicionesMedicasTipos.length > 0) ||
      fila.enfermedadesCronicasDetalle
    ) {
      nuevos.enfermedad_cronica = true;
      if (fila.condicionesMedicasTipos && fila.condicionesMedicasTipos.length > 0) {
        nuevos.condiciones_medicas_tipos = fila.condicionesMedicasTipos;
      }
      setTexto('enfermedad_cronica_detalle', fila.enfermedadesCronicasDetalle);
    }

    setTexto('observaciones_medicas', fila.observacionesMedicas);
  }

  return nuevos;
}

export function tieneAlgunDatoFijoParaImportar(
  fila: Partial<FilaImportada>,
  incluirSalud = true,
): boolean {
  return (
    Object.keys(construirDatosFijosDesdeFila(fila, { incluirSalud, esAlta: false })).length > 0
  );
}

export function construirPayloadAltaMiembro(
  fila: FilaImportada,
  opciones: {
    tipoMiembroDefecto: 'PROTAGONISTA' | 'EDUCADOR';
    unidadIdDefecto?: number | '';
    rolIdDefecto?: number | '';
    incluirSalud: boolean;
    hermanoDniEfectivo?: string;
  },
): Record<string, unknown> {
  const datosFijos = construirDatosFijosDesdeFila(fila, {
    incluirSalud: opciones.incluirSalud,
    esAlta: true,
  });

  const unidadIdFinal =
    fila.unidadId ?? (opciones.unidadIdDefecto ? Number(opciones.unidadIdDefecto) : undefined);
  const rolIdFinal =
    fila.rolId ?? (opciones.rolIdDefecto ? Number(opciones.rolIdDefecto) : undefined);

  const payload: Record<string, unknown> = {
    dni: fila.dni,
    nombre: fila.nombre,
    apellido: fila.apellido,
    fechaNacimiento: fila.fechaNacimiento,
    tipoMiembro: fila.tipoMiembro ?? opciones.tipoMiembroDefecto,
    unidadId: unidadIdFinal,
    rolId: rolIdFinal,
    telefonoContacto: fila.telefonoContacto || undefined,
    emailContacto: fila.emailContacto || undefined,
    datosFijosJson: Object.keys(datosFijos).length > 0 ? datosFijos : undefined,
  };

  if (fila.fechaIngreso) {
    payload.fechaIngreso = fila.fechaIngreso;
  }
  if (opciones.hermanoDniEfectivo) {
    payload.hermanoDni = opciones.hermanoDniEfectivo;
    payload.copiarDatosHermano = true;
  }

  return payload;
}

export function construirPayloadActualizacionMiembro(
  fila: Partial<FilaImportada> & Pick<FilaImportada, 'telefonoContacto' | 'emailContacto' | 'domicilio'>,
  datosFijosExistentes?: Record<string, any> | null,
  opciones: { incluirSalud?: boolean } = {},
) {
  const incluirSalud = opciones.incluirSalud ?? true;
  const tieneDatosFijosPrevios =
    datosFijosExistentes &&
    typeof datosFijosExistentes === 'object' &&
    !Array.isArray(datosFijosExistentes);

  const nuevosDatosFijos = construirDatosFijosDesdeFila(fila, {
    incluirSalud,
    esAlta: false,
    datosFijosExistentes,
  });

  const payload: {
    telefonoContacto?: string;
    emailContacto?: string;
    fechaIngreso?: string;
    datosFijosJson?: Record<string, unknown>;
  } = {
    telefonoContacto: fila.telefonoContacto || undefined,
    emailContacto: fila.emailContacto || undefined,
    datosFijosJson:
      Object.keys(nuevosDatosFijos).length > 0
        ? {
            ...(tieneDatosFijosPrevios ? datosFijosExistentes : {}),
            ...nuevosDatosFijos,
          }
        : undefined,
  };

  if (fila.fechaIngreso) {
    payload.fechaIngreso = fila.fechaIngreso;
  }

  return payload;
}
