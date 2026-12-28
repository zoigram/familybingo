import { $, h } from './util.js';

/** Tras actualizar el servidor, las páginas abiertas se recargan solas. */
function ponerseAlDia(version) {
  if (document.documentElement.dataset.version === version) return;
  try {
    // Una sola vez por versión: si no llega la página nueva, mejor la vieja que recargar sin fin.
    if (sessionStorage.getItem('recargada') === version) return;
    sessionStorage.setItem('recargada', version);
  } catch { return; }
  location.reload();
}

/** Conexión que se rehace sola. `saludo()` da el mensaje con el que presentarse cada vez. */
export function conectar({ saludo, mensaje }) {
  let ws;
  let espera = 500;
  let respuesta;
  const pendientes = [];

  function corte(hay) {
    let e = $('#sin-red');
    if (!e) document.body.append(e = h('div', { id: 'sin-red', role: 'status' }, 'Sin conexión. Reconectando…'));
    e.classList.toggle('visible', hay);
  }

  function abrir() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      espera = 500;
      corte(false);
      const hola = saludo();
      if (hola) ws.send(JSON.stringify(hola));
      for (const m of pendientes.splice(0)) ws.send(m);
    };
    ws.onmessage = (e) => {
      clearTimeout(respuesta);
      const m = JSON.parse(e.data);
      if (m.t === 'version') ponerseAlDia(m.version);
      else if (m.t !== 'hola') mensaje(m);
    };
    ws.onclose = () => {
      corte(true);
      setTimeout(abrir, espera);
      espera = Math.min(espera * 2, 5000);
    };
  }
  abrir();
  // Al desbloquear el móvil la conexión puede estar muerta sin saberlo.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ws.readyState === WebSocket.OPEN) {
      ws.send('{"t":"hola"}');
      respuesta = setTimeout(() => ws.close(), 3000);
    }
  });

  return {
    /** Con `guardar`, si no hay red el mensaje sale al reconectar; si no, se descarta. */
    di(m, { guardar = false } = {}) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
      else if (guardar) pendientes.push(JSON.stringify(m));
    },
  };
}
