import { guardar, h, leer } from './util.js';

navigator.serviceWorker?.register('/sw.js').catch((e) => console.warn('Sin modo app', e));

const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let peticion = null; // el navegador avisa de que se puede instalar
let ofrecida = false;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  peticion = e;
  if (ofrecida) mostrar();
});
addEventListener('appinstalled', () => document.querySelector('#instalar')?.remove());

function mostrar() {
  if (instalada || leer('sin-instalar') || document.querySelector('#instalar')) return;
  if (!peticion && !esIOS) return;
  const cerrar = h('button', {
    className: 'quitar', type: 'button', 'aria-label': 'No instalar',
    onclick() { guardar('sin-instalar', true); aviso.remove(); },
  }, '×');
  const aviso = h('aside', { id: 'instalar', 'aria-label': 'Instalar la app' },
    h('img', { src: '/iconos/192.png', alt: '', width: 48, height: 48 }),
    peticion
      ? h('p', {}, 'Ten el bingo como una app en tu pantalla de inicio.')
      : h('p', {}, 'Para tener el bingo como app: pulsa ', h('b', {}, 'Compartir'), ' y luego ', h('b', {}, 'Añadir a pantalla de inicio'), '.'),
    peticion && h('button', {
      className: 'boton menor',
      type: 'button',
      async onclick() {
        const p = peticion;
        peticion = null;
        aviso.remove();
        await p.prompt();
      },
    }, 'Instalar'),
    cerrar);
  document.body.append(aviso);
}

/** Enseña el aviso de instalación en cuanto el navegador lo permita. */
export function ofrecerInstalar() {
  ofrecida = true;
  mostrar();
}
