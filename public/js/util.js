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

/** Evita que la pantalla se apague mientras se juega. */
export function pantallaDespierta() {
  const pedir = () => {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {});
  };
  document.addEventListener('visibilitychange', pedir);
  document.addEventListener('pointerdown', pedir, { once: true });
  pedir();
}
