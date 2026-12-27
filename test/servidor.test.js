import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { arrancar } from '../server/servidor.js';

const carpeta = () => mkdtempSync(join(tmpdir(), 'bingo-'));

async function cliente(puerto) {
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
  const vistos = [];
  const espera = [];
  ws.on('message', (m) => {
    vistos.push(JSON.parse(m));
    for (const e of [...espera]) e();
  });
  await new Promise((ok, mal) => ws.once('open', ok).once('error', mal));
  return {
    ws,
    di: (m) => ws.send(typeof m === 'string' ? m : JSON.stringify(m)),
    /** Espera (y consume) el primer mensaje que cumpla la condición. */
    cuando: (f) => new Promise((ok, mal) => {
      const reloj = setTimeout(() => mal(new Error(`no llegó: ${f}\n${JSON.stringify(vistos)}`)), 3000);
      const mira = () => {
        const i = vistos.findIndex(f);
        if (i < 0) return;
        clearTimeout(reloj);
        espera.splice(espera.indexOf(mira), 1);
        ok(vistos.splice(0, i + 1).at(-1));
      };
      espera.push(mira);
      mira();
    }),
  };
}

test('partida por la red: crear, unirse, sacar, cantar y reconectar tras reiniciar', async () => {
  const datos = carpeta();
  let s = await arrancar({ puerto: 0, datos });
  const m = await cliente(s.puerto);
  m.di({ t: 'crear', config: { precio: 100 } });
  const { codigo, token } = await m.cuando((x) => x.t === 'creada');
  assert.match(codigo, /^\d{6}$/);

  const j = await cliente(s.puerto);
  j.di({ t: 'unir', codigo, nombre: 'Marta', cartones: 2 });
  const yo = await j.cuando((x) => x.t === 'unido');
  await m.cuando((x) => x.t === 'estado' && x.sala.jugadores[0]?.conectado);

  j.di({ t: 'empezar' }); // un jugador no manda
  await j.cuando((x) => x.t === 'error');
  m.di({ t: 'empezar' });
  m.di({ t: 'bola', tras: 0 });
  m.di({ t: 'bola', tras: 0 }); // repetida: no saca otra
  m.di({ t: 'configurar', config: { velocidad: 'lenta' } });
  const { sala } = await j.cuando((x) => x.sala?.bolas.length === 1);
  assert.equal(sala.bote, 200);
  assert.equal((await m.cuando((x) => x.sala?.config?.velocidad === 'lenta')).sala.bolas.length, 1);
  j.di({ t: 'cantar', tipo: 'bingo' });
  await m.cuando((x) => x.sala?.estado === 'comprobando' && !x.sala.comprobacion.resultados[0].ok);

  await s.cerrar();
  s = await arrancar({ puerto: 0, datos });
  const j2 = await cliente(s.puerto);
  j2.di({ t: 'entrar', codigo, token: yo.token });
  const vuelta = await j2.cuando((x) => x.t === 'estado');
  assert.deepEqual(vuelta.sala.yo.cartones, sala.yo.cartones);
  assert.equal(vuelta.sala.maestroConectado, false);
  const m2 = await cliente(s.puerto);
  m2.di({ t: 'maestro', codigo, token });
  assert.equal((await m2.cuando((x) => x.t === 'estado')).sala.estado, 'comprobando');
  await j2.cuando((x) => x.sala?.maestroConectado);
  await s.cerrar();
});

test('mensajes raros no tumban el servidor y las salas ajenas están cerradas', async () => {
  const s = await arrancar({ puerto: 0, datos: carpeta() });
  const c = await cliente(s.puerto);
  for (const basura of ['no es json', 'null', '[]', '7', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"crear","config":null}']) c.di(basura);
  await c.cuando((x) => x.t === 'creada');
  c.di({ t: 'unir', codigo: '000000x', nombre: 'A' });
  assert.match((await c.cuando((x) => x.t === 'error')).texto, /código/i);
  const otro = await cliente(s.puerto);
  c.di({ t: 'crear' });
  const { codigo } = await c.cuando((x) => x.t === 'creada');
  otro.di({ t: 'maestro', codigo, token: 'falso' });
  assert.equal((await otro.cuando((x) => x.t === 'error')).fuera, true);
  await s.cerrar();
});

test('páginas, QR y existencia de sala por http', async () => {
  const s = await arrancar({ puerto: 0, datos: carpeta(), url: 'https://bingo.example' });
  const base = `http://127.0.0.1:${s.puerto}`;
  for (const ruta of ['/', '/maestro', '/j/123456', '/salud']) assert.equal((await fetch(base + ruta)).status, 200, ruta);
  const qr = await fetch(`${base}/api/qr/123456.svg`);
  assert.match(await qr.text(), /<svg/);
  assert.equal((await fetch(`${base}/api/qr/abc.svg`)).status, 404);
  assert.equal((await fetch(`${base}/package.json`)).status, 404);
  await s.cerrar();
});

test('la app es instalable: manifiesto, iconos y todo lo que guarda el service worker existen', async () => {
  const s = await arrancar({ puerto: 0, datos: carpeta() });
  const base = `http://127.0.0.1:${s.puerto}`;
  const r = await fetch(`${base}/manifest.webmanifest`);
  assert.match(r.headers.get('content-type'), /manifest\+json/);
  const manifiesto = await r.json();
  const sw = await (await fetch(`${base}/sw.js`)).text();
  const rutas = [...manifiesto.icons.map((i) => i.src), ...[...sw.matchAll(/'(\/[^']+\.\w+)'/g)].map((m) => m[1]),
    ...readdirSync(new URL('../public/js', import.meta.url)).map((f) => `/js/${f}`)];
  for (const ruta of rutas) assert.equal((await fetch(base + ruta)).status, 200, ruta);
  for (const f of readdirSync(new URL('../public/js', import.meta.url))) assert.ok(sw.includes(`'${f.replace('.js', '')}'`), f);
  await s.cerrar();
});
