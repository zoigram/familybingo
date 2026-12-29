import { ofrecerInstalar } from './app.js';
import { conectar } from './red.js';
import { $, aviso, bola, euros, guardar, h, leer, lista, pantallaDespierta } from './util.js';
import { Voz } from './voz.js';

const TINTAS = ['#d63a22', '#1b5fc1', '#1c7c46', '#8a3ab0', '#b85a00', '#c2256e'];
const codigo = decodeURIComponent(location.pathname.split('/').pop());
const MINIMO = 30; // lado de casilla cómodo para el dedo, en píxeles
const CLAVE = `jugador:${codigo}`;
const voz = new Voz();
let sala = null;
let marcas = {}; // { idCarton: [números tachados] }

for (const grupo of document.querySelectorAll('.cuantos')) {
  const nombre = grupo.closest('form') ? 'cartones' : 'cambio';
  for (let n = 1; n <= 6; n++) {
    grupo.append(h('label', {}, h('input', { type: 'radio', name: nombre, value: String(n), checked: n === 1 }), h('span', {}, String(n))));
  }
}

const red = conectar({
  saludo() {
    const token = leer(CLAVE);
    if (token) return { t: 'entrar', codigo, token };
    $('#entrada').hidden = false;
    ofrecerInstalar();
    return null;
  },
  mensaje(m) {
    if (m.t === 'unido') guardar(CLAVE, m.token);
    if (m.t === 'error') {
      aviso(m.texto);
      if (m.fuera) {
        guardar(CLAVE, null);
        sala = null;
        $('#mesa').hidden = true;
        $('#cartel').hidden = true;
        $('#entrada').hidden = false;
      }
    }
    if (m.t === 'estado') recibir(m.sala);
  },
});

$('#e-codigo').textContent = codigo;
$('#nombre').value = leer('nombre') ?? '';
$('#unirse').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.currentTarget;
  guardar('nombre', f.nombre.value.trim());
  red.di({ t: 'unir', codigo, nombre: f.nombre.value, cartones: Number(f.cartones.value) });
});

const cambiar = () => red.di({ t: 'cartones', cartones: Number($('input[name=cambio]:checked').value) });
$('#cambiar').addEventListener('change', cambiar);
$('#otros').addEventListener('click', cambiar);
for (const tipo of ['linea', 'bingo']) {
  $(`#${tipo}`).addEventListener('click', () => {
    navigator.vibrate?.(80);
    red.di({ t: 'cantar', tipo }, { guardar: true });
  });
}

/* ---------- Ayuda: el móvil tacha, lo dice en voz alta y la sala canta sola ---------- */

const decir = (...claves) => { if (voz.lista) voz.decir(sala.voz, ...claves); };

/** Solo funciona dentro de un toque: antes, el navegador no deja sonar nada. */
async function activarVoz() {
  await voz.desbloquear();
  voz.precargar(sala.voz, ['f-tachado', 'f-tu-linea', 'f-tu-bingo', 'f-sin-ayuda',
    ...sala.yo.cartones.flatMap((c) => c.filas.flat().filter(Boolean).map((n) => `n${n}`))]);
}
document.addEventListener('click', () => { if (sala?.yo.ayuda) activarVoz(); }, true);

$('#ayuda').addEventListener('click', async () => {
  const si = !sala.yo.ayuda;
  red.di({ t: 'ayuda', si }, { guardar: true });
  await activarVoz();
  decir(si ? 'f-ayuda' : 'f-sin-ayuda');
});

const misNumeros = (s) => new Set(s.yo.cartones.flatMap((c) => c.filas.flat()));

function ayudar(antes) {
  const { yo, bolas, cantadas, partida } = sala;
  if (!yo.ayuda || !yo.juega) return;
  // Se tacha lo que el maestro ya ha dicho, para no adelantarse a su voz.
  const dichas = new Set(bolas.slice(0, cantadas));
  for (const c of yo.cartones) marcas[c.id] = c.filas.flat().filter((n) => dichas.has(n));
  guardar(`marcas:${codigo}`, marcas);
  pintarMarcas();

  if (!antes) return;
  const canto = (s) => (s.comprobacion?.nombres.includes(yo.nombre) ? s.comprobacion.tipo : null);
  if (canto(sala) && canto(sala) !== canto(antes)) {
    navigator.vibrate?.([150, 80, 150]);
    decir(`f-tu-${canto(sala)}`);
  } else if (partida === antes.partida && cantadas > antes.cantadas && misNumeros(sala).has(bolas[cantadas - 1])) {
    navigator.vibrate?.(80);
    decir(`n${bolas[cantadas - 1]}`, 'f-tachado');
  }
}

/* ---------- Cartones ---------- */

function pintarMarcas() {
  for (const e of document.querySelectorAll('#cartones button.num')) {
    e.setAttribute('aria-pressed', String(marcas[e.dataset.carton].includes(Number(e.textContent))));
  }
}

function pintarCarton(c, i) {
  return h('section', { className: 'carton', style: `--tinta:${TINTAS[i % 6]}`, 'aria-label': `Cartón ${i + 1}` },
    ...c.filas.flat().map((n) => (n ? h('button', {
      className: 'num',
      type: 'button',
      'data-carton': c.id,
      onclick() {
        if (sala.yo.ayuda) { decir(`n${n}`); return; }
        if (!sala.yo.juega) return;
        const tachados = marcas[c.id];
        marcas[c.id] = tachados.includes(n) ? tachados.filter((x) => x !== n) : [...tachados, n];
        guardar(`marcas:${codigo}`, marcas);
        pintarMarcas();
      },
    }, String(n)) : h('span', { className: 'hueco' }))));
}

/** Prueba repartos en columnas y se queda con el que da las casillas más grandes. */
function colocar() {
  const caja = $('#cartones');
  const total = caja.children.length;
  if (!total) return;
  const estilo = getComputedStyle(caja);
  const ancho = caja.clientWidth - parseFloat(estilo.paddingLeft) * 2;
  const alto = caja.clientHeight - parseFloat(estilo.paddingTop) * 2;
  const hueco = 10;
  const borde = 12;
  let mejor = { lado: 0 };
  for (let cols = 1; cols <= total; cols++) {
    const filas = Math.ceil(total / cols);
    const w = ((ancho - hueco * (cols - 1)) / cols - borde) / 9;
    const hh = ((alto - hueco * (filas - 1)) / filas - borde) / 3;
    const lado = Math.min(w, hh);
    if (lado > mejor.lado) mejor = { lado, cols, w, hh };
  }
  // Si no caben con un tamaño cómodo para el dedo, se desplaza la lista.
  if (mejor.lado < MINIMO) {
    const cols = Math.max(1, Math.min(total, Math.floor((ancho + hueco) / (MINIMO * 9 + borde + hueco))));
    const w = ((ancho - hueco * (cols - 1)) / cols - borde) / 9;
    mejor = { cols, w, hh: w * 1.15 };
  }
  const w = Math.min(mejor.w, mejor.hh * 1.25, 110);
  caja.style.setProperty('--cols', mejor.cols);
  caja.style.setProperty('--w', `${w}px`);
  caja.style.setProperty('--h', `${Math.min(mejor.hh, w * 1.3)}px`);
}
new ResizeObserver(colocar).observe($('#cartones'));

$('#yo').addEventListener('click', () => {
  $('#nuevo-nombre').value = sala.yo.nombre;
  $('#cambio-nombre').showModal();
  $('#nuevo-nombre').select();
});
$('#dejar-nombre').addEventListener('click', () => $('#cambio-nombre').close());
$('#cambio-nombre form').addEventListener('submit', () => {
  const nombre = $('#nuevo-nombre').value.trim();
  if (!nombre || nombre === sala.yo.nombre) return;
  guardar('nombre', nombre);
  red.di({ t: 'nombre', nombre }, { guardar: true });
});

function mensajePrevio() {
  const { yo, estado, precio, ganadores: g } = sala;
  if (estado === 'terminada') {
    return `${g.bingo ? `¡Bingo de ${lista(g.bingo)}!` : 'Partida terminada.'} Espera a que el maestro prepare la siguiente.`;
  }
  if (estado !== 'espera') return 'La partida ya ha empezado. Juegas en la siguiente.';
  return `${sala.especial ? `¡Bingo especial! Hay ${euros(sala.acumulado)} acumulados. ` : ''}Esperando a que el maestro empiece. Pagas ${euros(precio * yo.cartones.length)}.`;
}

let dibujados = '';
function recibir(nueva) {
  const antes = sala;
  sala = nueva;
  const { yo, estado, bolas, ganadores: g, comprobacion } = sala;
  if (!antes) marcas = leer(`marcas:${codigo}`) ?? {};
  $('#entrada').hidden = true;
  $('#instalar')?.remove();
  guardar('ultima', codigo);
  $('#mesa').hidden = false;

  const jugando = yo.juega && (estado === 'jugando' || estado === 'comprobando');
  $('#yo-nombre').textContent = yo.nombre;
  $('#yo').setAttribute('aria-label', `${yo.nombre}, cambiar mi nombre`);
  $('#datos').textContent = sala.maestroConectado
    ? (estado === 'espera' ? `Partida ${sala.partida}` : `${sala.especial ? 'Especial' : 'Bingo'} ${euros(sala.premios.bingo)} · ${bolas.length} bolas`)
    : 'El maestro se ha desconectado';
  $('#ultimas').replaceChildren(...bolas.slice(-4).reverse().map((n, i) => bola(n, !i && antes && bolas.length > antes.bolas.length ? 'nueva' : '')));

  $('#cantos').hidden = !jugando || yo.ayuda;
  $('#ayuda').setAttribute('aria-pressed', String(yo.ayuda));
  $('#ayuda').classList.toggle('compacto', jugando && !yo.ayuda);
  $('#ayuda-texto').textContent = yo.ayuda ? 'Ayuda activada: tacho y canto por ti' : jugando ? 'Ayuda' : 'Ayuda: tacha y canta por mí';
  $('#previa').hidden = jugando;
  $('#mensaje').textContent = mensajePrevio();
  $('#cambiar').hidden = estado === 'terminada';
  $(`input[name=cambio][value="${yo.cartones.length}"]`).checked = true;
  $('#linea').disabled = Boolean(g.linea);
  $('#linea').textContent = g.linea ? `Línea: ${lista(g.linea)}` : '¡Línea!';

  const ids = yo.cartones.map((c) => c.id).join();
  if (ids !== dibujados) {
    dibujados = ids;
    marcas = Object.fromEntries(yo.cartones.map((c) => [c.id, marcas[c.id] ?? []]));
    guardar(`marcas:${codigo}`, marcas);
    $('#cartones').replaceChildren(...yo.cartones.map(pintarCarton));
    pintarMarcas();
  }
  ayudar(antes);
  $('#cartones').classList.toggle('quietos', !yo.juega);
  colocar();

  const cartel = $('#cartel');
  if (comprobacion) {
    cartel.className = 'cartel';
    cartel.replaceChildren(h('div', { className: 'cartel-caja', role: 'status' },
      h('h2', {}, comprobacion.tipo === 'linea' ? '¡Línea!' : '¡Bingo!'),
      h('p', { className: 'cartel-nombre' }, lista(comprobacion.nombres)),
      h('p', {}, 'Comprobando el cartón…'),
      // Otra persona puede haber completado lo mismo con esta bola.
      yo.juega && !yo.ayuda && !comprobacion.nombres.includes(yo.nombre) && h('button', {
        className: 'boton principal', onclick: () => red.di({ t: 'cantar', tipo: comprobacion.tipo }, { guardar: true }),
      }, comprobacion.tipo === 'linea' ? '¡Yo también tengo línea!' : '¡Yo también tengo bingo!')));
  }
  cartel.hidden = !comprobacion;
  const previa = antes?.comprobacion;
  if (previa && previa.tipo !== comprobacion?.tipo) {
    const ganan = g[previa.tipo];
    aviso(ganan ? `¡${previa.tipo === 'linea' ? 'Línea' : 'Bingo'} de ${lista(ganan)}!` : 'No era correcto. ¡Seguimos!');
  }
}
pantallaDespierta();
