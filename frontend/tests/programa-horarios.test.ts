import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularCronogramaBloques,
  formatearDuracion,
  generarTextoWhatsappReunion,
  horaAMinutos,
  listarSabadosEnRango,
  minutosAHora,
  resumirCargaEducadores,
  resumirMaterialesCiclo,
} from '../src/lib/programaHorarios.ts';

test('horaAMinutos y minutosAHora convierten correctamente con wrap de medianoche', () => {
  assert.equal(horaAMinutos('14:30'), 870);
  assert.equal(minutosAHora(870), '14:30');
  assert.equal(minutosAHora(1440), '00:00');
  assert.equal(minutosAHora(1455), '00:15');
});

test('calcularCronogramaBloques acumula horarios y duración total', () => {
  const res = calcularCronogramaBloques('14:30', [
    { id: 1, duracionMinutos: 15 },
    { id: 2, duracionMinutos: 45 },
    { id: 3, duracionMinutos: 60 },
  ]);
  assert.equal(res.totalMinutos, 120);
  assert.equal(res.horaCierre, '16:30');
  assert.deepEqual(res.porBloque.get(1), {
    id: 1,
    horaInicio: '14:30',
    horaFin: '14:45',
    duracionMinutos: 15,
  });
  assert.deepEqual(res.porBloque.get(2), {
    id: 2,
    horaInicio: '14:45',
    horaFin: '15:30',
    duracionMinutos: 45,
  });
  assert.deepEqual(res.porBloque.get(3), {
    id: 3,
    horaInicio: '15:30',
    horaFin: '16:30',
    duracionMinutos: 60,
  });
});

test('listarSabadosEnRango devuelve todos los sábados inclusive y tolera rangos inválidos', () => {
  assert.deepEqual(listarSabadosEnRango('2026-04-01', '2026-04-30'), [
    '2026-04-04',
    '2026-04-11',
    '2026-04-18',
    '2026-04-25',
  ]);
  assert.deepEqual(listarSabadosEnRango('2026-04-04', '2026-04-04'), ['2026-04-04']);
  assert.deepEqual(listarSabadosEnRango('2026-05-01', '2026-04-01'), []);
  assert.deepEqual(listarSabadosEnRango('invalid', '2026-04-01'), []);
});

test('formatearDuracion formatea minutos y horas de forma legible', () => {
  assert.equal(formatearDuracion(45), '45 min');
  assert.equal(formatearDuracion(60), '1 h');
  assert.equal(formatearDuracion(95), '1 h 35 min');
});

test('generarTextoWhatsappReunion arma el cronograma con encargados y materiales', () => {
  const txt = generarTextoWhatsappReunion({
    unidadNombre: 'Rama Scout',
    titulo: 'Gran Juego',
    fechaLabel: '04/04/2026',
    horaInicio: '14:30',
    horaFin: '18:00',
    lugar: 'Sede',
    materialesTraerFamilias: 'Agua y gorra',
    bloques: [
      {
        id: 1,
        titulo: 'Izamiento',
        duracionMinutos: 15,
        etiquetaTipo: 'Apertura',
        encargados: ['Ana Paz', 'Luis Ríos'],
        materiales: ['Bandera'],
      },
    ],
  });
  assert.match(txt, /\*Rama Scout · Gran Juego\*/);
  assert.match(txt, /14:30-14:45 · \[Apertura\] Izamiento \(Ana Paz, Luis Ríos\)/);
  assert.match(txt, /\*Materiales equipo:\* Bandera/);
  assert.match(txt, /\*Traen los chicos:\* Agua y gorra/);
});

test('resumirCargaEducadores y resumirMaterialesCiclo consolidan correctamente', () => {
  const reuniones = [
    {
      id: 1,
      fecha: '2026-04-04',
      titulo: 'Sábado 1',
      materialesTraerFamilias: 'Mate',
      bloques: [
        {
          id: 10,
          titulo: 'Juego 1',
          duracionMinutos: 30,
          responsables: [
            { id: 1, nombre: 'Ana', apellido: 'Paz' },
            { id: 2, nombre: 'Luis', apellido: 'Ríos' },
          ],
          encargadosTexto: null,
          materialesTexto: 'Conos',
          elementoInventario: { id: 5, nombre: 'Sogas', estado: 'EN_REPARACION', unidadId: 2 },
        },
        {
          id: 11,
          titulo: 'Cierre',
          duracionMinutos: 15,
          responsables: [{ id: 1, nombre: 'Ana', apellido: 'Paz' }],
          encargadosTexto: null,
          materialesTexto: null,
          elementoInventario: null,
        },
        {
          id: 12,
          titulo: 'Sin asignar',
          duracionMinutos: 20,
          responsables: [],
          encargadosTexto: null,
          materialesTexto: null,
          elementoInventario: null,
        },
      ],
    },
  ];

  const carga = resumirCargaEducadores(reuniones);
  assert.equal(carga.totalBloques, 3);
  assert.equal(carga.sinAsignarCount, 1);
  assert.equal(carga.porEducador[0].usuarioId, 1);
  assert.equal(carga.porEducador[0].minutosTotales, 45);
  assert.equal(carga.porEducador[1].minutosTotales, 30);

  const mats = resumirMaterialesCiclo(reuniones);
  assert.equal(mats.length, 1);
  assert.equal(mats[0].tieneAlertaStock, true);
  assert.equal(mats[0].items.length, 1);
});
