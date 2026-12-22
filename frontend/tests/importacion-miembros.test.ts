import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';
import * as XLSX from 'xlsx';

let vite: ViteDevServer;

before(async () => {
  vite = await createServer({
    root: path.resolve(import.meta.dirname, '..'),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  });
});

after(async () => {
  await vite.close();
});

const UNIDADES = [
  { id: 1, nombre: 'Manada' },
  { id: 2, nombre: 'Unidad Scout' },
];
const ROLES = [
  { id: 10, nombre: 'Protagonista' },
  { id: 20, nombre: 'Educador' },
];

describe('Importación ampliada de miembros', () => {
  it('genera plantilla completa (46 cols + hoja guía) y básica (7 cols) y hace round-trip real con xlsx y CSV', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');
    const exp = await vite.ssrLoadModule('/src/utils/exportadorPlanillas.ts');

    const basica = imp.construirPlantillaImportacion({ modo: 'basica' });
    assert.equal(basica.columnas.length, 7);
    assert.equal(basica.hojaGuia, undefined);

    const completa = imp.construirPlantillaImportacion({
      modo: 'completa',
      unidadesPermitidas: UNIDADES,
      rolesPermitidos: ROLES,
    });
    assert.equal(completa.columnas.length, 46);
    assert.ok(completa.hojaGuia);
    assert.equal(completa.hojaGuia.nombreHoja, 'Guía de columnas');
    const filaRama = completa.hojaGuia.filas.find((f: Record<string, unknown>) => f.columna === 'Rama / sección');
    assert.match(String(filaRama.notas), /Manada/);
    assert.match(String(filaRama.notas), /Unidad Scout/);
    const filaRol = completa.hojaGuia.filas.find((f: Record<string, unknown>) => f.columna === 'Rol');
    assert.match(String(filaRol.notas), /Protagonista/);
    assert.match(String(filaRol.notas), /Educador/);

    // Round-trip XLSX real con sanitizarCeldaPlanilla
    const matriz = [
      completa.columnas.map((c: any) => exp.sanitizarCeldaPlanilla(c.header)),
      ...completa.filas.map((f: Record<string, unknown>) =>
        completa.columnas.map((c: any) => exp.sanitizarCeldaPlanilla(f[c.clave])),
      ),
    ];
    const ws = XLSX.utils.aoa_to_sheet(matriz);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Miembros');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const wbLeido = XLSX.read(buf, { type: 'buffer' });
    const filasXlsx = XLSX.utils.sheet_to_json(wbLeido.Sheets[wbLeido.SheetNames[0]], {
      defval: '',
    });

    const parsedXlsx = imp.parsearFilasImportacion(filasXlsx, {
      miembrosExistentes: [],
      unidadesPermitidas: UNIDADES,
      rolesPermitidos: ROLES,
      esGlobal: true,
      hoyIso: '2026-12-22',
    });

    assert.equal(parsedXlsx.length, 2);
    assert.equal(parsedXlsx[0].estado, 'VALIDO_NUEVO');
    assert.equal(parsedXlsx[1].estado, 'VALIDO_NUEVO');
    assert.equal(parsedXlsx[0].dni, '45123456');
    assert.equal(parsedXlsx[0].unidadId, 1);
    assert.equal(parsedXlsx[0].rolId, 10);
    assert.equal(parsedXlsx[0].grupoSanguineo, '0');
    assert.equal(parsedXlsx[0].factorRh, '+');
    assert.deepEqual(parsedXlsx[0].regimenDietarioTipos, ['VEGETARIANO']);
    assert.deepEqual(parsedXlsx[0].alergiasTipos, ['ALIMENTOS']);
    assert.equal(parsedXlsx[1].hermanoDni, '45123456');
    assert.equal(parsedXlsx[1].factorRh, '-');
    assert.deepEqual(parsedXlsx[1].condicionesMedicasTipos, ['ASMA']);
    assert.equal(parsedXlsx[0].obraSocial, 'OSDE 210');
    assert.equal(parsedXlsx[0].obraSocialAfiliado, '00123456789');
    assert.equal(parsedXlsx[0].telefonoUrgencias, '3514567890');
    assert.equal(parsedXlsx[0].telefonoEmergencia2, '3514567891');
    assert.equal(parsedXlsx[0].notaInterna, 'Ejemplo de carga completa con familia y salud');
    assert.equal(parsedXlsx[0].observacionesMedicas, undefined);
    assert.equal(parsedXlsx[1].observacionesMedicas, 'Lleva inhalador en mochila');

    // Round-trip CSV con delimitador ";" (formato es-AR)
    const csvLineas = matriz.map((fila) =>
      fila
        .map((celda) => {
          const s = String(celda ?? '');
          return s.includes(';') || s.includes('"') || s.includes('\n')
            ? `"${s.replace(/"/g, '""')}"`
            : s;
        })
        .join(';'),
    );
    const csvTexto = '\uFEFF' + csvLineas.join('\r\n');
    const wbCsv = XLSX.read(csvTexto, { type: 'string' });
    const filasCsv = XLSX.utils.sheet_to_json(wbCsv.Sheets[wbCsv.SheetNames[0]], {
      defval: '',
    });
    const parsedCsv = imp.parsearFilasImportacion(filasCsv, {
      miembrosExistentes: [],
      unidadesPermitidas: UNIDADES,
      rolesPermitidos: ROLES,
      esGlobal: true,
      hoyIso: '2026-12-22',
    });
    assert.equal(parsedCsv.length, 2);
    assert.equal(parsedCsv[0].estado, 'VALIDO_NUEVO');
    assert.equal(parsedCsv[1].hermanoDni, '45123456');
    assert.equal(parsedCsv[0].madreNombres, 'Laura Pérez');
    assert.equal(parsedCsv[0].padreNombres, 'Carlos González');
  });

  it('evita colisiones entre columnas parecidas y no confunde Madre: Teléfono con Madre: Nombre', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    const [fila] = imp.parsearFilasImportacion(
      [
        {
          DNI: '40123456',
          Nombre: 'Lucas',
          Apellido: 'Sosa',
          'Fecha de nacimiento': '2013-04-10',
          'DNI hermano/a': '42999888',
          'Madre: Teléfono': '3511112222',
          'Madre: DNI': '27111222',
          'Padre: Email': 'padre@mail.com',
          'Tutor/a: Vínculo': 'Abuela',
          'Obra social': 'Apross',
          'N° de afiliado obra social': '99887766',
          'Teléfono de urgencias / Emergencia 1': '3519990001',
          'Teléfono de emergencia 2': '3519990002',
          'Observaciones médicas': 'Usa anteojos',
          'Nota interna': 'Viene los sábados con su abuela',
        },
      ],
      {
        miembrosExistentes: [],
        unidadesPermitidas: UNIDADES,
        rolesPermitidos: ROLES,
        esGlobal: true,
        hoyIso: '2026-12-22',
      },
    );

    assert.equal(fila.estado, 'VALIDO_NUEVO');
    assert.equal(fila.dni, '40123456');
    assert.equal(fila.hermanoDni, '42999888');
    assert.equal(fila.telefonoContacto, '');
    assert.equal(fila.emailContacto, '');
    assert.equal(fila.madreNombres, undefined);
    assert.equal(fila.madreTelefono, '3511112222');
    assert.equal(fila.madreDni, '27111222');
    assert.equal(fila.padreEmail, 'padre@mail.com');
    assert.equal(fila.tutorNombres, undefined);
    assert.equal(fila.tutorVinculo, 'Abuela');
    assert.equal(fila.obraSocial, 'Apross');
    assert.equal(fila.obraSocialAfiliado, '99887766');
    assert.equal(fila.telefonoUrgencias, '3519990001');
    assert.equal(fila.telefonoEmergencia2, '3519990002');
    assert.equal(fila.observacionesMedicas, 'Usa anteojos');
    assert.equal(fila.notaInterna, 'Viene los sábados con su abuela');
  });

  it('normaliza fechas, grupo/factor sanguíneo y catálogos médicos ignorando negativos', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    assert.equal(imp.normalizarFechaPlanilla('2012-05-14'), '2012-05-14');
    assert.equal(imp.normalizarFechaPlanilla('14/05/2012'), '2012-05-14');
    assert.equal(imp.normalizarFechaPlanilla(41043), '2012-05-14'); // serial Excel
    assert.equal(imp.normalizarFechaPlanilla('31/02/2012'), null);

    assert.deepEqual(imp.parsearGrupoYFactorSanguineo('0+', ''), {
      grupoSanguineo: '0',
      factorRh: '+',
    });
    assert.deepEqual(imp.parsearGrupoYFactorSanguineo('O', "'-"), {
      grupoSanguineo: '0',
      factorRh: '-',
    });
    assert.deepEqual(imp.parsearGrupoYFactorSanguineo('A', '-'), {
      grupoSanguineo: 'A',
      factorRh: '-',
    });
    assert.deepEqual(imp.parsearGrupoYFactorSanguineo('AB', 'Positivo'), {
      grupoSanguineo: 'AB',
      factorRh: '+',
    });
    assert.deepEqual(imp.parsearGrupoYFactorSanguineo('-', 'RH-'), {
      grupoSanguineo: '',
      factorRh: '-',
    });
    assert.ok(imp.parsearGrupoYFactorSanguineo('Z', '+').error);

    assert.deepEqual(imp.parsearDietaPlanilla('No'), { tipos: [], detalle: '' });
    assert.deepEqual(imp.parsearAlergiasPlanilla('Ninguna'), { tipos: [], detalle: '' });
    assert.deepEqual(imp.parsearEnfermedadesPlanilla('-'), { tipos: [], detalle: '' });

    const dieta = imp.parsearDietaPlanilla('Celíaco, Sin lactosa');
    assert.deepEqual(dieta.tipos.sort(), ['CELIACO', 'SIN_LACTOSA']);

    const alergia = imp.parsearAlergiasPlanilla('Alergia a penicilina y maní');
    assert.deepEqual(alergia.tipos.sort(), ['ALIMENTOS', 'MEDICAMENTOS']);

    const [filaObsNegativa] = imp.parsearFilasImportacion(
      [
        {
          DNI: '45123457',
          Nombre: 'Pedro',
          Apellido: 'Gómez',
          'Fecha de nacimiento': '2013-02-10',
          'Observaciones médicas': 'Sin observaciones adicionales',
        },
      ],
      {
        miembrosExistentes: [],
        unidadesPermitidas: UNIDADES,
        rolesPermitidos: ROLES,
        esGlobal: true,
        hoyIso: '2026-12-22',
      },
    );
    assert.equal(filaObsNegativa.observacionesMedicas, undefined);
    assert.equal(filaObsNegativa.tieneDatosSalud, false);
  });

  it('valida rama/rol por fila, restricciones de Educador, formatos y omite filas vacías', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    const filas = imp.parsearFilasImportacion(
      [
        { DNI: '', Nombre: '', Apellido: '', 'Fecha de nacimiento': '' }, // vacía -> omitida
        {
          DNI: '45000001',
          Nombre: 'Ana',
          Apellido: 'Ríos',
          'Fecha de nacimiento': '2011-01-01',
          'Rama / sección': 'Rama Inexistente',
        },
        {
          DNI: '45000002',
          Nombre: 'Juan',
          Apellido: 'Paz',
          'Fecha de nacimiento': '2011-01-01',
          Rol: 'Rol Inexistente',
        },
        {
          DNI: '45000003',
          Nombre: 'Ema',
          Apellido: 'Díaz',
          'Fecha de nacimiento': '1990-01-01',
          Categoría: 'Educador',
        },
        {
          DNI: '45000004',
          Nombre: 'Leo',
          Apellido: 'Vega',
          'Fecha de nacimiento': '2012-01-01',
          Email: 'correo-invalido',
        },
        {
          DNI: '45000005',
          Nombre: 'Mia',
          Apellido: 'Luna',
          'Fecha de nacimiento': '2012-01-01',
          'Fecha de ingreso': 'fecha-mala',
        },
        {
          DNI: '45000006',
          Nombre: 'Sol',
          Apellido: 'Mar',
          'Fecha de nacimiento': '2029-01-01',
        },
        {
          DNI: '45000007',
          Nombre: 'Luz',
          Apellido: 'Paz',
          'Fecha de nacimiento': '2012-01-01',
          'DNI hermano/a': '45000007',
        },
      ],
      {
        miembrosExistentes: [],
        unidadesPermitidas: UNIDADES,
        rolesPermitidos: ROLES,
        esGlobal: false,
        hoyIso: '2026-12-22',
      },
    );

    assert.equal(filas.length, 7);
    for (const f of filas) assert.equal(f.estado, 'ERROR');
    assert.match(filas[0].motivoError, /Rama \/ sección/);
    assert.match(filas[1].motivoError, /Rol/);
    assert.match(filas[2].motivoError, /Educador/);
    assert.match(filas[3].motivoError, /Email/);
    assert.match(filas[4].motivoError, /Fecha de ingreso/);
    assert.match(filas[5].motivoError, /futura/);
    assert.match(filas[6].motivoError, /hermano/);
  });

  it('ordena hermanos en orden inverso y rompe ciclos mutuos correctamente', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    const ordenInverso = imp.ordenarFilasParaImportacion([
      {
        idTemporal: '1',
        dni: '20000002',
        nombre: 'B',
        apellido: 'X',
        fechaNacimiento: '2014-01-01',
        telefonoContacto: '',
        emailContacto: '',
        domicilio: '',
        estado: 'VALIDO_NUEVO',
        hermanoDni: '20000001',
      },
      {
        idTemporal: '2',
        dni: '20000001',
        nombre: 'A',
        apellido: 'X',
        fechaNacimiento: '2012-01-01',
        telefonoContacto: '',
        emailContacto: '',
        domicilio: '',
        estado: 'VALIDO_NUEVO',
      },
    ]);
    assert.deepEqual(
      ordenInverso.map((x: any) => x.fila.dni),
      ['20000001', '20000002'],
    );
    assert.equal(ordenInverso[0].hermanoDniEfectivo, undefined);
    assert.equal(ordenInverso[1].hermanoDniEfectivo, '20000001');

    const ciclo = imp.ordenarFilasParaImportacion([
      {
        idTemporal: '1',
        dni: '30000001',
        nombre: 'A',
        apellido: 'Y',
        fechaNacimiento: '2012-01-01',
        telefonoContacto: '',
        emailContacto: '',
        domicilio: '',
        estado: 'VALIDO_NUEVO',
        hermanoDni: '30000002',
      },
      {
        idTemporal: '2',
        dni: '30000002',
        nombre: 'B',
        apellido: 'Y',
        fechaNacimiento: '2014-01-01',
        telefonoContacto: '',
        emailContacto: '',
        domicilio: '',
        estado: 'VALIDO_NUEVO',
        hermanoDni: '30000001',
      },
    ]);
    assert.equal(ciclo.length, 2);
    // El primero creado no debe enviar hermanoDni; el segundo sí vincula al primero
    assert.equal(ciclo[0].hermanoDniEfectivo, undefined);
    assert.equal(ciclo[1].hermanoDniEfectivo, ciclo[0].fila.dni);
  });

  it('omite todas las claves de salud cuando incluirSalud es false pero conserva cobertura y familia', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    const fila = {
      idTemporal: '1',
      dni: '45123456',
      nombre: 'Martín',
      apellido: 'González',
      fechaNacimiento: '2012-05-14',
      telefonoContacto: '3514567890',
      emailContacto: 'm@ejemplo.com',
      domicilio: 'San Martín 1234',
      estado: 'VALIDO_NUEVO' as const,
      madreNombres: 'Laura Pérez',
      obraSocial: 'OSDE',
      obraSocialAfiliado: '001122',
      telefonoUrgencias: '3510001111',
      telefonoEmergencia2: '3510002222',
      grupoSanguineo: '0',
      factorRh: '+',
      regimenDietarioTipos: ['CELIACO'],
      regimenDietarioDetalle: 'Celíaco',
      alergiasTipos: ['ALIMENTOS'],
      alergiasDetalle: 'Maní',
      medicacionHabitual: 'Inhalador',
      condicionesMedicasTipos: ['ASMA'],
      enfermedadesCronicasDetalle: 'Asma',
      observacionesMedicas: 'Controlar en campamento',
    };

    const payloadSinSalud = imp.construirPayloadAltaMiembro(fila, {
      tipoMiembroDefecto: 'PROTAGONISTA',
      unidadIdDefecto: 1,
      rolIdDefecto: 10,
      incluirSalud: false,
    });
    const df = payloadSinSalud.datosFijosJson as Record<string, unknown>;

    assert.equal(df.madre_nombres, 'Laura Pérez');
    assert.equal(df.obra_social, 'OSDE');
    assert.equal(df.obra_social_afiliado, '001122');
    assert.equal(df.telefono_urgencias, '3510001111');
    assert.equal(df.tel_emergencia_1, '3510001111');
    assert.equal(df.tel_emergencia_2, '3510002222');

    for (const claveSalud of [
      'grupo_sanguineo',
      'factor_rh',
      'regimen_dietario',
      'regimen_dietario_tipos',
      'regimen_dietario_detalle',
      'sufre_alergia',
      'alergias',
      'sufre_alergia_detalle',
      'alergias_tipos',
      'toma_medicacion',
      'toma_medicacion_detalle',
      'enfermedad_cronica',
      'condiciones_medicas_tipos',
      'enfermedad_cronica_detalle',
      'observaciones_medicas',
    ]) {
      assert.equal(claveSalud in df, false, `No debería incluir ${claveSalud}`);
    }
  });

  it('mantiene retrocompatibilidad y merge no destructivo en construirPayloadActualizacionMiembro', async () => {
    const imp = await vite.ssrLoadModule('/src/lib/importacionMiembros.ts');

    const legacy = imp.construirPayloadActualizacionMiembro(
      {
        telefonoContacto: '3515550000',
        emailContacto: 'nuevo@mail.com',
        domicilio: 'Av. Colón 1234',
      },
      { obraSocial: 'OSDE 210', domicilio: 'Vieja 999' },
    );
    assert.deepEqual(legacy, {
      telefonoContacto: '3515550000',
      emailContacto: 'nuevo@mail.com',
      datosFijosJson: { obraSocial: 'OSDE 210', domicilio: 'Av. Colón 1234' },
    });
    assert.equal('fechaIngreso' in legacy, false);

    const ampliado = imp.construirPayloadActualizacionMiembro(
      {
        telefonoContacto: '',
        emailContacto: '',
        domicilio: '',
        fechaIngreso: '2026-03-15',
        madreTelefono: '3519998888',
        obraSocial: 'Swiss Medical',
      },
      {
        domicilio: 'Original 100',
        madre_nombres: 'Laura Pérez',
        obra_social: 'OSDE',
      },
      { incluirSalud: false },
    );
    assert.equal(ampliado.fechaIngreso, '2026-03-15');
    assert.deepEqual(ampliado.datosFijosJson, {
      domicilio: 'Original 100',
      madre_nombres: 'Laura Pérez',
      madre_telefono: '3519998888',
      obra_social: 'Swiss Medical',
    });
  });
});
