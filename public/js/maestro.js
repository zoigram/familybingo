import './app.js';
import { conectar } from './red.js';
import { $, aviso, bola, euros, guardar, h, leer, lista, pantallaDespierta } from './util.js';
import { Voz } from './voz.js';

const PAUSA = { lenta: 3300, normal: 1300, rapida: 800 }; // desde que calla la voz
const HUECO_MOVIL = 2900; // mínimo cuando el móvil de alguien con ayuda va a hablar
const FRASES = ['inicio', 'linea', 'bingo', 'linea-si', 'linea-no', 'bingo-si', 'bingo-no', 'fin'];
const LISTAS = { familiar: ['r'], picante: ['p'], todas: ['r', 'p'] };

const rimas = await (await fetch('/rimas.json')).json();
const voz = new Voz();
let sala = null;
let activo = false; // el navegador ya deja sonar y esta pantalla dirige la partida
let pausado = false;
let conRima = false; // la última bola llevaba rima: ya ha dado tiempo a tachar
let cantadas = 0; // bolas ya cantadas del todo

if (new URLSearchParams(location.search).has('nueva')) {
  guardar('maestro', null);
  history.replaceState(null, '', '/maestro');
}

const red = conectar({
  saludo() {
    const mia = leer('maestro');
    return mia ? { t: 'maestro', ...mia } : { t: 'crear', config: { ...leer('ajustes'), tono: 'familiar' } } /* las +18 se activan cada vez */;
  },
  mensaje(m) {
    if (m.t === 'creada') guardar('maestro', { codigo: m.codigo, token: m.token });
    if (m.t === 'error') {
      aviso(m.texto);
      if (m.fuera) {
        guardar('maestro', null);
        setTimeout(() => { location.href = '/'; }, 2500);
      }
    }
    if (m.t === 'estado') recibir(m.sala);
  },
});

/* ---------- Director: canta, espera, pide bola y anuncia comprobaciones ---------- */

let avisos = [];
const cambio = () => new Promise((r) => { avisos.push(r); });
const dormir = (ms) => Promise.race([new Promise((r) => { setTimeout(r, ms); }), cambio()]);
function despertar() {
  voz.callar();
  const antes = avisos;
  avisos = [];
  antes.forEach((r) => r());
}
/** Lo que, si cambia, obliga al director a dejar lo que esté haciendo. */
const momento = (s) => [s?.partida, s?.estado, s?.comprobacion?.tipo, s?.bolas.length].join();

const decir = (...claves) => voz.decir(sala.config.voz, ...claves);

async function dirigir() {
  let finDicho = 0;
  for (;;) {
    if (!activo || pausado && sala.estado === 'jugando') await cambio();
    else if (sala.estado === 'comprobando') await anunciar();
    else if (sala.estado !== 'jugando') await cambio();
    else if (cantadas < sala.bolas.length) await cantarBola();
    else if (sala.bolas.length === 90) {
      if (finDicho !== sala.partida && await decir('f-fin')) finDicho = sala.partida;
      else await cambio();
    } else if (sala.bolas.length === 0) {
      if (await decir('f-inicio')) await pedirBola();
    } else {
      const antes = momento(sala);
      const pausa = PAUSA[sala.config.velocidad] * (conRima ? 0.6 : 1);
      await dormir(sala.hablaMovil ? Math.max(pausa, HUECO_MOVIL) : pausa);
      if (!pausado && momento(sala) === antes) await pedirBola();
    }
  }
}

async function pedirBola() {
  red.di({ t: 'bola', tras: sala.bolas.length });
  await dormir(3000);
}

/** Todas las rimas de un número: r son las familiares; p, las +18. */
const clavesDeRimas = (n) => [
  ...rimas[n].rimas.map((texto, i) => [`r${n}-${i}`, texto]),
  ...rimas[n].picantes.map((texto, i) => [`p${n}-${i}`, texto]),
];

async function cantarBola() {
  const total = sala.bolas.length;
  const n = sala.bolas[total - 1];
  const { rimas: modo, tono, velocidad } = sala.config;
  $('#rima').textContent = '';
  conRima = modo === 'siempre' || modo === 'aveces' && Math.random() < 0.3;
  // Las cifras sueltas aclaran el número, pero alargan: con rima o con prisa, sobran.
  const claves = [conRima || velocidad === 'rapida' ? `n${n}` : `c${n}`];
  if (conRima) {
    const posibles = clavesDeRimas(n).filter(([clave]) => LISTAS[tono].includes(clave[0]));
    const [clave, texto] = posibles[Math.floor(Math.random() * posibles.length)];
    claves.push(clave);
    $('#rima').textContent = texto;
  }
  if (await decir(...claves)) {
    cantadas = total;
    red.di({ t: 'cantada', total });
  }
}

async function anunciar() {
  const { tipo, resultados } = sala.comprobacion;
  const vigente = () => activo && sala.estado === 'comprobando' && sala.comprobacion.tipo === tipo;
  pintarCartel(h('h2', {}, tipo === 'linea' ? '¡Han cantado línea!' : '¡Han cantado bingo!'),
    h('p', { className: 'cartel-nombre' }, lista(resultados.map((r) => r.nombre))));
  // Primero se lo dice su móvil a quien juega con ayuda.
  if (resultados.some((r) => r.ayuda)) await new Promise((ok) => { setTimeout(ok, 1900); });
  if (!vigente() || !await decir(`f-${tipo}`)) return;
  // Mientras se comprueba puede cantar alguien más: la lista crece.
  for (let i = 0; i < sala.comprobacion.resultados.length; i++) {
    const r = sala.comprobacion.resultados[i];
    const celdas = pintarComprobacion(tipo, r);
    for (const celda of celdas.values()) {
      celda.classList.add('mirada');
      await new Promise((ok) => { setTimeout(ok, tipo === 'linea' ? 160 : 70); });
    }
    if (!vigente()) return;
    $('.cartel').classList.add(r.ok ? 'bien' : 'mal');
    $('#veredicto').textContent = r.ok ? '¡Correcto!' : `No es correcto: ${r.faltan === 1 ? 'falta 1 número' : `faltan ${r.faltan} números`}`;
    if (!await decir(`f-${tipo}-${r.ok ? 'si' : 'no'}`)) return;
    await new Promise((ok) => { setTimeout(ok, 300); });
    if (!vigente()) return;
  }
  red.di({ t: 'seguir', tipo });
  await dormir(3000);
}

/* ---------- Pantalla ---------- */

function pintarCartel(...contenido) {
  const c = $('#cartel');
  c.className = 'cartel';
  c.replaceChildren(h('div', { className: 'cartel-caja' }, ...contenido));
  c.hidden = false;
}

function pintarComprobacion(tipo, r) {
  const salidas = new Set(sala.bolas);
  const celdas = new Map();
  const tabla = h('div', { className: 'carton mini', style: '--tinta:#0d6e74' }, ...r.filas.flatMap((fila, f) => fila.map((n) => {
    if (!n) return h('span', { className: 'hueco' });
    const e = h('span', { className: `num ${salidas.has(n) ? 'si' : 'no'}` }, String(n));
    if (tipo === 'bingo' || f === r.fila) celdas.set(n, e);
    else e.classList.add('aparte');
    return e;
  })));
  pintarCartel(h('h2', {}, `${tipo === 'linea' ? 'Línea' : 'Bingo'} de ${r.nombre}`), tabla,
    h('p', { id: 'veredicto', role: 'status' }, 'Comprobando…'));
  return celdas;
}

function pintarFinal() {
  const { ganadores: g } = sala;
  const papelillos = g.bingo && h('div', { className: 'papelillos', 'aria-hidden': 'true' },
    ...Array.from({ length: 60 }, (_, i) => h('i', { style: `--x:${Math.random() * 100}vw;--t:${2.5 + Math.random() * 3}s;--r:${-Math.random() * 4}s;--c:var(--b${i % 9})` })));
  pintarCartel(
    papelillos,
    h('h2', { className: 'grito' }, g.bingo ? '¡Bingo!' : 'Partida terminada'),
    g.bingo && h('p', { className: 'cartel-nombre' }, lista(g.bingo)),
    h('p', {}, g.linea ? `Línea: ${lista(g.linea)}` : 'Nadie ha cantado línea'),
    h('p', {}, `Bote de la partida: ${euros(sala.bote)}`),
    h('button', { className: 'boton principal enorme', onclick: () => red.di({ t: 'nueva' }) }, 'Preparar otra partida'),
    h('button', { className: 'boton menor', onclick: abrirAjustes }, 'Ver cuentas'),
  );
}

function pintarReanudar() {
  pintarCartel(
    h('h2', {}, 'Partida en marcha'),
    h('p', {}, 'El navegador necesita un toque para volver a dar voz al bingo.'),
    h('button', {
      className: 'boton principal enorme',
      onclick: async () => {
        await activar();
        $('#cartel').hidden = true;
        despertar();
      },
    }, 'Continuar'),
  );
}

voz.alEnmudecer = () => {
  if (!sala || sala.estado !== 'jugando' && sala.estado !== 'comprobando') return;
  activo = false; // la partida espera: nunca sigue en silencio
  pintarReanudar();
};
// Cada toque es una ocasión de recuperar el sonido si el móvil lo ha cortado.
document.addEventListener('click', () => { if (activo) voz.desbloquear(); }, true);
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !activo || await voz.comprobar()) return;
  if (!pausado) despertar(); // la bola a medias se repite
});

async function activar() {
  await voz.desbloquear();
  activo = true;
}

function pintarBola(animar) {
  const n = sala.bolas.at(-1);
  $('#bola').replaceChildren(n ? bola(n, animar ? 'cae' : '') : h('p', { className: 'preparados' }, '¡Cartones listos!'));
  $('#ultimas').replaceChildren(...sala.bolas.slice(-5, -1).reverse().map((x) => bola(x)));
}

$('#tablero').append(...Array.from({ length: 90 }, (_, i) => h('span', { 'data-n': i + 1 }, String(i + 1))));

function pintarBoton() {
  $('#pausa').textContent = pausado ? 'Seguir cantando' : 'Pausar';
  document.body.classList.toggle('en-pausa', pausado);
}

let vozCargada;
function precargar() {
  if (vozCargada === sala.config.voz) return;
  vozCargada = sala.config.voz;
  const claves = FRASES.map((f) => `f-${f}`);
  for (const n of Object.keys(rimas)) claves.push(`c${n}`, `n${n}`, ...clavesDeRimas(n).map(([clave]) => clave));
  voz.precargar(vozCargada, claves);
}

function recibir(nueva) {
  const antes = sala;
  sala = nueva;
  if (!antes) {
    cantadas = Math.max(0, sala.bolas.length - 1); // al recargar, repite la última
    $('#qr').src = `/api/qr/${sala.codigo}.svg`;
    $('#direccion').textContent = location.host;
    $('#codigo').textContent = `${sala.codigo.slice(0, 3)} ${sala.codigo.slice(3)}`;
    $('#j-codigo').textContent = sala.codigo;
    ponerAjustes($('#hueco-ajustes'));
    dirigir();
  }
  if (antes && antes.partida !== sala.partida) cantadas = 0;
  guardar('ajustes', sala.config);
  precargar();

  const enJuego = sala.estado === 'jugando' || sala.estado === 'comprobando';
  const espera = sala.estado === 'espera';
  $('#espera').hidden = !espera;
  $('#juego').hidden = espera;
  if (espera && antes && antes.estado !== 'espera') { pausado = false; ponerAjustes($('#hueco-ajustes')); }

  const cartones = sala.jugadores.reduce((t, j) => t + j.cartones, 0);
  $('#cuenta').textContent = sala.jugadores.length ? `(${sala.jugadores.length})` : '';
  $('#jugadores').replaceChildren(...sala.jugadores.length ? sala.jugadores.map((j) => h('li', { className: j.conectado ? '' : 'ausente' },
    h('b', {}, j.nombre), h('span', {}, `${j.cartones} ${j.cartones === 1 ? 'cartón' : 'cartones'}${j.ayuda ? ', con ayuda' : ''}${j.conectado ? '' : ', sin conexión'}`),
    h('button', { className: 'quitar', type: 'button', 'aria-label': `Quitar a ${j.nombre}`, onclick: () => red.di({ t: 'quitar', id: j.id }) }, '×'),
  )) : [h('li', { className: 'nadie' }, 'Aquí irán apareciendo al escanear el código.')]);
  $('#empezar').disabled = !cartones;
  $('#empezar').textContent = cartones ? `Empezar con ${cartones} ${cartones === 1 ? 'cartón' : 'cartones'} · ${euros(cartones * sala.config.precio)}` : 'Esperando jugadores';

  $('#j-partida').textContent = sala.partida;
  $('#j-bote').textContent = euros(sala.bote);
  $('#j-linea').textContent = sala.ganadores.linea ? `· Línea: ${lista(sala.ganadores.linea)}` : '';
  $('#salidas').textContent = sala.bolas.length;
  const salidas = new Set(sala.bolas);
  for (const e of $('#tablero').children) e.classList.toggle('salida', salidas.has(Number(e.dataset.n)));
  if (!antes || antes.bolas.length !== sala.bolas.length || antes.partida !== sala.partida) {
    pintarBola(Boolean(antes) && sala.bolas.length > antes.bolas.length);
    if (!sala.bolas.length) $('#rima').textContent = '';
  }
  pintarCuentas();
  pintarBoton();

  const otroMomento = momento(antes) !== momento(sala);
  if (enJuego && !activo) pintarReanudar();
  else if (sala.estado === 'terminada') { if (otroMomento) pintarFinal(); } else if (sala.estado !== 'comprobando') $('#cartel').hidden = true;
  if (otroMomento) despertar();
}

/* ---------- Ajustes y cuentas ---------- */

const plantilla = $('#plantilla-ajustes').content.cloneNode(true);
const panel = h('div', { className: 'ajustes-y-cuentas' }, plantilla);
const formulario = $('#ajustes', panel);

function ponerAjustes(donde) {
  donde.append(panel);
  const c = sala.config;
  formulario.precio.value = (c.precio / 100).toFixed(2);
  formulario.precio.disabled = sala.estado === 'jugando' || sala.estado === 'comprobando';
  formulario.voz.value = c.voz;
  formulario.velocidad.value = c.velocidad;
  formulario.rimas.value = c.rimas;
  formulario.tono.value = c.tono;
}

formulario.addEventListener('submit', (e) => e.preventDefault());
formulario.addEventListener('input', () => {
  const precio = Math.round(Number(String(formulario.precio.value).replace(',', '.')) * 100);
  red.di({ t: 'configurar', config: { precio, voz: formulario.voz.value, velocidad: formulario.velocidad.value, rimas: formulario.rimas.value, tono: formulario.tono.value } });
});
$('#probar', panel).addEventListener('click', async () => {
  await voz.desbloquear();
  if (sala.estado === 'jugando' && !pausado) { pausado = true; despertar(); pintarBoton(); }
  voz.decir(formulario.voz.value, 'f-prueba', 'c32', formulario.tono.value === 'familiar' ? 'r32-1' : 'p32-0');
});

function pintarCuentas() {
  const filas = [...sala.jugadores].sort((a, b) => b.gastado - a.gastado);
  $('#cuentas', panel).hidden = !sala.recaudado;
  $('#cuentas', panel).replaceChildren(
    h('h2', {}, 'Cuentas'),
    h('p', { className: 'total' }, 'Total de hoy ', h('b', {}, euros(sala.recaudado))),
    ...(sala.recaudado ? [h('ul', {}, ...filas.map((j) => h('li', {}, j.nombre, h('b', {}, euros(j.gastado)))))] : []),
    ...(sala.historial.length ? [h('h3', {}, 'Partidas'), h('ul', {}, ...sala.historial.map((p) => h('li', {},
      `${p.partida}. ${p.bingo ? `Bingo: ${lista(p.bingo)}` : 'Sin bingo'}${p.linea ? ` · Línea: ${lista(p.linea)}` : ''}`, h('b', {}, euros(p.bote)))))] : []),
  );
}

function abrirAjustes() {
  ponerAjustes($('#hueco-dialogo'));
  $('#terminar').hidden = sala.estado !== 'jugando';
  $('#dialogo').showModal();
}
$('#abrir-ajustes').addEventListener('click', abrirAjustes);
$('#cerrar').addEventListener('click', () => $('#dialogo').close());
$('#terminar').addEventListener('click', () => {
  if (!confirm('¿Terminar la partida sin bingo?')) return;
  red.di({ t: 'terminar' });
  $('#dialogo').close();
});

$('#empezar').addEventListener('click', async () => {
  pausado = false;
  await activar();
  red.di({ t: 'empezar' });
});
function alternarPausa() {
  pausado = !pausado;
  pintarBoton();
  despertar();
}
$('#pausa').addEventListener('click', alternarPausa);
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || sala?.estado !== 'jugando' || !activo || e.target.closest('button,input,select,dialog')) return;
  e.preventDefault();
  alternarPausa();
});
pantallaDespierta();
