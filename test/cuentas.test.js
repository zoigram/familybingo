import test from 'node:test';
import assert from 'node:assert/strict';
import { bizums, partir, premios } from '../server/cuentas.js';
import { Sala } from '../server/juego.js';

function sala(...cartones) {
  const s = new Sala('123456', 'm');
  s.configurar({ precio: 100 });
  cartones.forEach((n, i) => s.unir(`t${i}`, `J${i}`, n));
  return s;
}
function jugar(s, { linea = null, bingo = null, especial = false }) {
  if (s.estado === 'terminada') s.nuevaPartida();
  if (especial) s.marcarEspecial(true);
  s.empezar();
  s.ganadores = { linea, bingo };
  s.terminar();
}
const cuenta = (s, n) => { const c = s.vistaMaestro().cuentas.find((x) => x.nombre === n); return [c.gastado, c.ganado]; };

test('línea 15 %, bingo 70 % y el resto al especial, sumando entre partidas', () => {
  const s = sala(6, 4);
  jugar(s, { linea: ['J0'], bingo: ['J1'] });
  assert.deepEqual([cuenta(s, 'J0'), cuenta(s, 'J1'), s.acumulado], [[600, 150], [400, 700], 150]);
  jugar(s, { linea: ['J0'], bingo: ['J0'] });
  assert.deepEqual([cuenta(s, 'J0'), cuenta(s, 'J1'), s.acumulado], [[1200, 1000], [800, 700], 300]);
});

test('el bingo especial se lleva lo acumulado y deja el bote a cero', () => {
  const s = sala(6, 4);
  assert.throws(() => s.marcarEspecial(true), /acumulado/);
  jugar(s, { linea: ['J0'], bingo: ['J1'] });
  jugar(s, { linea: ['J0'], bingo: ['J1'], especial: true });
  assert.deepEqual(s.historial[1].premios, { linea: 150, bingo: 1000 });
  assert.equal(s.acumulado, 0);
  assert.deepEqual(s.vistaMaestro().bizums, [{ de: 'J0', a: 'J1', importe: 900 }]);
  s.nuevaPartida();
  assert.equal(s.especial, false);
});

test('lo que nadie gana se acumula, también en el especial', () => {
  const s = sala(6, 4);
  jugar(s, { bingo: ['J1'] });
  assert.equal(s.acumulado, 300);
  jugar(s, { especial: true });
  assert.equal(s.acumulado, 1300);
});

test('los premios compartidos se parten sin perder céntimos', () => {
  assert.deepEqual(partir(100, 3), [34, 33, 33]);
  assert.deepEqual(premios({ bote: 35, especial: false, acumulado: 0 }), { linea: 5, bingo: 24 });
});

test('bizums: todos quedan a cero y con menos pagos que personas', () => {
  for (let v = 0; v < 500; v++) {
    const s = sala(...Array.from({ length: 2 + (v % 8) }, () => 1 + Math.floor(Math.random() * 6)));
    s.configurar({ precio: 35 });
    const nombres = [...s.jugadores.values()].map((j) => j.nombre);
    const gana = () => (Math.random() < 0.1 ? null : nombres.filter(() => Math.random() < 0.3).concat(nombres[0]).filter((x, i, a) => a.indexOf(x) === i));
    for (let p = 0; p < 5; p++) jugar(s, { linea: gana(), bingo: gana(), especial: p === 4 && s.acumulado > 0 });
    const { cuentas, bizums: pagos, recaudado, acumulado } = s.vistaMaestro();
    const saldo = new Map(cuentas.map((c) => [c.nombre, c.ganado - c.gastado]));
    let alBote = 0;
    for (const { de, a, importe } of pagos) {
      assert.ok(Number.isInteger(importe) && importe > 0);
      saldo.set(de, saldo.get(de) + importe);
      if (a) saldo.set(a, saldo.get(a) - importe); else alBote += importe;
    }
    assert.ok([...saldo.values()].every((x) => x === 0));
    assert.equal(alBote, acumulado);
    assert.equal(cuentas.reduce((t, c) => t + c.ganado, 0) + acumulado, recaudado);
    if (!acumulado) assert.ok(pagos.length < cuentas.length);
  }
});

test('un pago exacto cierra dos cuentas', () => {
  const c = (nombre, saldo) => ({ nombre, gastado: 1000, ganado: 1000 + saldo });
  assert.equal(bizums([c('A', -500), c('B', -300), c('C', 300), c('D', 500)]).length, 2);
});

test('a mitad de partida no hay bizums, y quien se va conserva sus cuentas', () => {
  const s = sala(6, 4);
  jugar(s, { linea: ['J0'], bingo: ['J1'] });
  s.quitar(s.jugadores.get('t0').id);
  assert.deepEqual(cuenta(s, 'J0'), [600, 150]);
  s.nuevaPartida();
  s.unir('otro', 'j0', 1);
  assert.deepEqual(cuenta(s, 'j0'), [600, 150]);
  assert.equal(s.vistaMaestro().cuentas.length, 2);
  s.empezar();
  assert.equal(s.vistaMaestro().bizums, null);
});

test('una sala guardada antes de los premios los reparte al recuperarla', () => {
  const s = sala(6, 4);
  jugar(s, { linea: ['J0'], bingo: ['J1'] });
  const vieja = JSON.parse(JSON.stringify(s));
  for (const k of ['acumulado', 'idos', 'especial']) delete vieja[k];
  for (const [, j] of vieja.jugadores) delete j.ganado;
  vieja.historial = vieja.historial.map(({ partida, bote, linea, bingo }) => ({ partida, bote, linea, bingo }));
  const r = Sala.desde(vieja);
  assert.deepEqual([cuenta(r, 'J0'), cuenta(r, 'J1'), r.acumulado], [[600, 150], [400, 700], 150]);
});

test('cambiar el nombre conserva cuentas, premios y comprobaciones', () => {
  const s = sala(6, 4);
  jugar(s, { linea: ['J0'], bingo: ['J1', 'J0'] });
  const antes = cuenta(s, 'J0');
  s.nuevaPartida();
  s.empezar();
  s.sacarBola();
  s.cantar('t0', 'linea');
  s.renombrar('t0', '  Marta ');
  assert.deepEqual(cuenta(s, 'Marta'), [antes[0] + 600, antes[1]]);
  assert.deepEqual([s.historial[0].linea, s.historial[0].bingo], [['Marta'], ['J1', 'Marta']]);
  assert.deepEqual(s.vistaJugador('t1').comprobacion.nombres, ['Marta']);
  s.seguir();
  s.ganadores.bingo = ['Marta'];
  s.terminar();
  assert.equal(cuenta(s, 'Marta')[1], antes[1] + 700);
});

test('el nombre nuevo no puede quedar vacío ni repetir el de otro, esté o se haya ido', () => {
  const s = sala(1, 1, 1);
  jugar(s, {});
  s.quitar(s.jugadores.get('t2').id);
  assert.throws(() => s.renombrar('t0', '  '), /nombre/);
  s.renombrar('t0', 'j1');
  assert.equal(s.jugadores.get('t0').nombre, 'j1 2');
  s.renombrar('t0', 'J2');
  assert.equal(s.jugadores.get('t0').nombre, 'J2 2');
  s.renombrar('t0', 'j2 2'); // solo cambiar mayúsculas del propio
  assert.equal(s.jugadores.get('t0').nombre, 'j2 2');
});
