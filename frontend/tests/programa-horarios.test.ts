import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calcularCronogramaBloques,
  formatearDuracion,
  horaAMinutos,
  listarSabadosEnRango,
  minutosAHora,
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
