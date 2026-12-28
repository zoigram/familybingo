export const $ = (s, en = document) => en.querySelector(s);

/** Crea un elemento. El texto siempre va como texto, nunca como HTML. */
export function h(etiqueta, props = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props)) {
    if (k in e && k !== 'list') e[k] = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.filter((x) => x != null && x !== false));
  return e;
}

export const bola = (n, clase = '') => h('i', { className: `bola ${clase}`, 'data-n': n }, String(n));

export const euros = (centimos) => (centimos / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' });

export const lista = (nombres) => new Intl.ListFormat('es').format(nombres);

export function leer(clave) {
  try { return JSON.parse(localStorage.getItem(clave)); } catch { return null; }
}
export function guardar(clave, valor) {
  try {
    if (valor == null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, JSON.stringify(valor));
  } catch { /* navegación privada: se juega igual, sin recordar */ }
}

let reloj;
export function aviso(texto) {
  let e = $('#aviso');
  if (!e) document.body.append(e = h('div', { id: 'aviso', role: 'status' }));
  e.textContent = texto;
  e.classList.add('visible');
  clearTimeout(reloj);
  reloj = setTimeout(() => e.classList.remove('visible'), 3500);
}

/** Evita que la pantalla se apague mientras se juega, aunque nadie la toque. */
export function pantallaDespierta() {
  let permiso = null;
  // En la app instalada de iPhone el permiso no sirve antes de iOS 18.4, aunque lo dé.
  let hacenFaltaTrucos = navigator.standalone === true || !navigator.wakeLock;
  let video = null;

  async function pedir() {
    if (document.visibilityState !== 'visible' || permiso || !navigator.wakeLock) return;
    try {
      permiso = await navigator.wakeLock.request('screen');
      // El sistema puede retirarlo en cualquier momento: se vuelve a pedir.
      permiso.addEventListener('release', () => { permiso = null; setTimeout(pedir, 1000); });
    } catch { hacenFaltaTrucos = true; } // p. ej. con ahorro de batería
  }

  /** Un vídeo negro y mudo reproduciéndose también impide que se apague. Solo arranca con un toque. */
  function ponerVideo() {
    if (!hacenFaltaTrucos || document.visibilityState !== 'visible') return;
    if (!video) {
      // Sin `loop` ni `muted`: con ellos, el iPhone no lo cuenta y se apaga igual.
      video = h('video', { src: '/despierta.mp4', playsInline: true, className: 'despierta', 'aria-hidden': 'true', tabIndex: -1 });
      video.addEventListener('timeupdate', () => { if (video.currentTime > 50) video.currentTime = 0; });
      document.body.append(video);
    }
    if (video.paused) video.play().catch(() => {});
  }

  const insistir = () => { pedir(); ponerVideo(); };
  document.addEventListener('visibilitychange', () => { pedir(); if (video) ponerVideo(); });
  document.addEventListener('click', insistir, true);
  pedir();
}
