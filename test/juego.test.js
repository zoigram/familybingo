import test from 'node:test';
import assert from 'node:assert/strict';
import { nuevoCarton } from '../server/carton.js';
import { Sala } from '../server/juego.js';

const MAESTRO = 'm';
function sala(...cartones) {
  const s = new Sala('123456', MAESTRO);
  s.configurar({ precio: 50 });
  cartones.forEach((n, i) => s.unir(`t${i}`, `J${i}`, n));
  return s;
}
const filas = (s, t, c = 0) => s.jugadores.get(t).cartones[c].filas.map((f) => f.filter(Boolean));
function sacar(s, numeros) {
  s.bombo = s.bombo.filter((n) => !numeros.includes(n)).concat([...numeros].reverse());
  numeros.forEach(() => s.sacarBola());
}

test('los cartones cumplen las reglas del bingo de 90', () => {
  for (let i = 0; i < 3000; i++) {
    const { filas } = nuevoCarton();
    assert.equal(filas.length, 3);
    for (const f of filas) assert.equal(f.filter(Boolean).length, 5);
    const todos = filas.flat().filter(Boolean);
    assert.equal(new Set(todos).size, 15);
    for (let c = 0; c < 9; c++) {
      const col = filas.map((f) => f[c]).filter(Boolean);
      assert.ok(col.length >= 1 && col.length <= 3);
      assert.deepEqual(col, [...col].sort((a, b) => a - b));
      for (const n of col) assert.equal(Math.min(8, Math.floor(n / 10)), c);
    }
  }
});

test('salen las 90 bolas sin repetir y luego ninguna más', () => {
  const s = sala(1);
  s.empezar();
  for (let i = 0; i < 90; i++) assert.equal(s.sacarBola(), true);
  assert.equal(new Set(s.bolas).size, 90);
  assert.equal(s.sacarBola(), false);
});

test('no se puede empezar sin cartones', () => {
  assert.throws(() => sala().empezar(), /cartones/);
});

test('cobra al empezar cada partida y acumula', () => {
  const s = sala(2, 1);
  s.empezar();
  assert.equal(s.bote, 150);
  s.terminar();
  s.nuevaPartida();
  s.configurar({ precio: 100 });
  s.empezar();
  assert.equal(s.bote, 300);
  assert.equal(s.jugadores.get('t0').gastado, 300);
  assert.equal(s.recaudado, 450);
});

test('el precio no cambia a mitad de partida', () => {
  const s = sala(1);
  s.empezar();
  s.configurar({ precio: 900, velocidad: 'rapida' });
  assert.equal(s.config.precio, 50);
  assert.equal(s.config.velocidad, 'rapida');
});

test('línea correcta: para el canto, gana y se sigue a por el bingo', () => {
  const s = sala(1, 1);
  s.empezar();
  sacar(s, filas(s, 't0')[1]);
  s.cantar('t0', 'linea');
  assert.equal(s.estado, 'comprobando');
  assert.equal(s.sacarBola(), false);
  assert.equal(s.comprobacion.resultados[0].ok, true);
  assert.equal(s.comprobacion.resultados[0].fila, 1);
  s.seguir();
  assert.equal(s.estado, 'jugando');
  assert.deepEqual(s.ganadores.linea, ['J0']);
  assert.throws(() => s.cantar('t1', 'linea'), /línea/i);
});

test('canto erróneo: dice lo que falta y no se repite hasta la bola siguiente', () => {
  const s = sala(1);
  s.empezar();
  sacar(s, filas(s, 't0')[0].slice(0, 3));
  s.cantar('t0', 'linea');
  const [r] = s.comprobacion.resultados;
  assert.equal(r.ok, false);
  assert.equal(r.faltan, 2);
  s.seguir();
  assert.equal(s.ganadores.linea, null);
  assert.throws(() => s.cantar('t0', 'linea'), /siguiente bola/);
  s.sacarBola();
  s.cantar('t0', 'linea');
  assert.equal(s.estado, 'comprobando');
});

test('se comprueba el mejor de todos los cartones del jugador', () => {
  const s = sala(3);
  s.empezar();
  sacar(s, filas(s, 't0', 2)[0]);
  s.cantar('t0', 'linea');
  assert.equal(s.comprobacion.resultados[0].ok, true);
  assert.equal(s.comprobacion.resultados[0].indice, 2);
});

test('dos jugadores cantan a la vez y comparten la línea', () => {
  const s = sala(1, 1);
  s.jugadores.get('t1').cartones = structuredClone(s.jugadores.get('t0').cartones);
  s.empezar();
  sacar(s, filas(s, 't0')[0]);
  s.cantar('t0', 'linea');
  s.cantar('t1', 'linea');
  assert.throws(() => s.cantar('t1', 'linea'), /ya/i);
  s.seguir();
  assert.deepEqual(s.ganadores.linea, ['J0', 'J1']);
});

test('un bingo cantado durante la línea espera su turno', () => {
  const s = sala(1);
  s.empezar();
  sacar(s, filas(s, 't0').flat());
  s.cantar('t0', 'linea');
  s.cantar('t0', 'bingo');
  assert.equal(s.comprobacion.tipo, 'linea');
  s.seguir();
  assert.equal(s.estado, 'comprobando');
  assert.equal(s.comprobacion.tipo, 'bingo');
  s.seguir();
  assert.equal(s.estado, 'terminada');
  assert.deepEqual(s.ganadores.bingo, ['J0']);
});

test('se puede ganar el bingo sin que nadie haya cantado línea', () => {
  const s = sala(1);
  s.empezar();
  sacar(s, filas(s, 't0').flat());
  s.cantar('t0', 'bingo');
  s.seguir();
  assert.equal(s.estado, 'terminada');
  assert.equal(s.historial.length, 1);
  assert.equal(s.historial[0].linea, null);
});

test('quien entra a mitad no juega ni paga hasta la siguiente', () => {
  const s = sala(1);
  s.empezar();
  s.unir('tarde', 'Ana', 2);
  const ana = s.jugadores.get('tarde');
  assert.equal(ana.juega, false);
  assert.equal(ana.gastado, 0);
  assert.throws(() => s.cantar('tarde', 'bingo'), /siguiente partida/);
  s.terminar();
  s.nuevaPartida();
  s.empezar();
  assert.equal(ana.juega, true);
  assert.equal(ana.gastado, 100);
});

test('no se cambian los cartones en juego; volver a entrar los conserva', () => {
  const s = sala(1);
  s.empezar();
  const antes = s.jugadores.get('t0').cartones;
  assert.throws(() => s.pedirCartones('t0', 3), /partida/);
  s.unir('t0', 'J0', 4);
  assert.equal(s.jugadores.get('t0').cartones, antes);
});

test('nombres: se recortan, no quedan vacíos y no se repiten', () => {
  const s = sala();
  s.unir('a', '  Ana  ', 1);
  s.unir('b', 'ana', 1);
  assert.equal(s.jugadores.get('a').nombre, 'Ana');
  assert.equal(s.jugadores.get('b').nombre, 'ana 2');
  assert.throws(() => s.unir('c', '   ', 1), /nombre/);
  assert.throws(() => s.unir('d', {}, 1), /nombre/);
  s.unir('e', 'x'.repeat(99), 99);
  assert.equal(s.jugadores.get('e').nombre.length, 16);
  assert.equal(s.jugadores.get('e').cartones.length, 6);
});

test('configurar ignora valores imposibles', () => {
  const s = sala();
  s.configurar({ precio: -5, velocidad: 'warp', rimas: 7, tono: 'x', voz: '../x', otra: 1 });
  assert.deepEqual(s.config, { precio: 50, velocidad: 'normal', rimas: 'aveces', tono: 'familiar', voz: 'carmen' });
});

test('guardar y recuperar conserva la partida', () => {
  const s = sala(2);
  s.empezar();
  s.sacarBola();
  s.cantar('t0', 'bingo');
  const r = Sala.desde(JSON.parse(JSON.stringify(s)));
  assert.deepEqual(r.vistaMaestro(), s.vistaMaestro());
  assert.deepEqual(r.vistaJugador('t0'), s.vistaJugador('t0'));
  r.seguir();
  assert.equal(r.estado, 'jugando');
});

test('una sala guardada con una versión anterior sigue funcionando', () => {
  const vieja = JSON.parse(JSON.stringify(sala(1)));
  vieja.config = { precio: 50, velocidad: 'normal', rimas: 'siempre', voz: 'dora' };
  assert.deepEqual(Sala.desde(vieja).config, { ...vieja.config, tono: 'familiar', voz: 'carmen' });
});

test('las vistas no enseñan claves ni las bolas que faltan', () => {
  const s = sala(1, 1);
  s.empezar();
  for (const v of [s.vistaMaestro(), s.vistaJugador('t0')]) {
    const t = JSON.stringify(v);
    assert.ok(!t.includes('"t1"') && !t.includes('bombo') && !t.includes('"m"'));
  }
});

test('con ayuda, la sala canta sola línea y bingo cuando el maestro acaba de decir la bola', () => {
  const s = sala(1, 1);
  s.ayudar('t0', true);
  s.empezar();
  const [f1, f2, f3] = filas(s, 't0');
  sacar(s, f1);
  assert.equal(s.estado, 'jugando');
  assert.equal(s.vistaMaestro().hablaMovil, true);
  s.bolaCantada(4); // aviso atrasado
  assert.equal(s.estado, 'jugando');
  s.bolaCantada(5);
  assert.equal(s.comprobacion.tipo, 'linea');
  assert.equal(s.comprobacion.resultados[0].ayuda, true);
  s.seguir();
  assert.deepEqual(s.ganadores.linea, ['J0']);
  sacar(s, [...f2, ...f3]);
  s.bolaCantada(15);
  assert.equal(s.comprobacion.tipo, 'bingo');
  s.seguir();
  assert.deepEqual(s.ganadores.bingo, ['J0']);
});

test('quien tiene ayuda comparte la línea si otra persona se adelanta con la misma bola', () => {
  const s = sala(1, 1);
  s.jugadores.get('t1').cartones = s.jugadores.get('t0').cartones;
  s.ayudar('t0', true);
  s.empezar();
  sacar(s, filas(s, 't0')[0]);
  s.cantar('t1', 'linea');
  s.seguir();
  assert.deepEqual(s.ganadores.linea, ['J1', 'J0']);
});

test('la ayuda se puede activar a mitad de partida y quitar; sin ella nadie canta por ti', () => {
  const s = sala(1);
  s.empezar();
  sacar(s, filas(s, 't0')[0]);
  s.bolaCantada(5);
  assert.equal(s.estado, 'jugando');
  s.ayudar('t0', true);
  assert.equal(s.estado, 'comprobando');
  s.ayudar('t0', false);
  assert.equal(s.vistaJugador('t0').yo.ayuda, false);
});
