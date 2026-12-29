import { createHash, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';
import { ErrorJuego } from './juego.js';
import { Salas } from './salas.js';

const PUBLICO = fileURLToPath(new URL('../public', import.meta.url));

/** Cambia solo cuando cambian las páginas, no al reiniciar. */
function versionDePaginas() {
  const suma = createHash('sha256');
  for (const f of readdirSync(PUBLICO, { recursive: true }).sort()) {
    if (/\.(js|html|css)$/.test(f)) suma.update(readFileSync(`${PUBLICO}/${f}`));
  }
  return suma.digest('hex').slice(0, 12);
}

export async function arrancar({ puerto = 3000, datos = 'data', url = '' } = {}) {
  const salas = new Salas(datos);
  const version = versionDePaginas();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  // Cada página lleva su versión: si al conectar no coincide con la del servidor, se recarga.
  const pagina = (nombre) => {
    const html = readFileSync(`${PUBLICO}/${nombre}`, 'utf8').replace('<html ', `<html data-version="${version}" `);
    return (_req, res) => res.set('Cache-Control', 'no-cache').type('html').send(html);
  };
  app.get('/', pagina('index.html'));
  app.get('/maestro', pagina('maestro.html'));
  app.get('/j/:codigo', pagina('jugador.html'));
  app.get('/salud', (_req, res) => res.send('ok'));
  app.get('/api/qr/:archivo', async (req, res) => {
    const codigo = /^(\d{6})\.svg$/.exec(req.params.archivo)?.[1];
    if (!codigo) return res.sendStatus(404);
    const base = url || `${req.protocol}://${req.get('host')}`;
    return res.type('svg').send(await QRCode.toString(`${base}/j/${codigo}`, { type: 'svg', margin: 2 }));
  });
  app.use('/voces', express.static(`${PUBLICO}/voces`, { maxAge: '7d' }));
  app.use(express.static(PUBLICO, { index: false }));

  const http = createServer(app);
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 4096 });

  const manda = (ws, m) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m));

  function difundir(sala) {
    const enSala = [...wss.clients].filter((ws) => ws.sala === sala);
    const maestroConectado = enSala.some((ws) => ws.esMaestro);
    const conectados = new Set(enSala.map((ws) => sala.jugadores.get(ws.token)?.id));
    for (const ws of enSala) {
      const vista = ws.esMaestro ? sala.vistaMaestro() : sala.vistaJugador(ws.token);
      if (!vista) {
        manda(ws, { t: 'error', texto: 'El maestro te ha quitado de la sala.', fuera: true });
        ws.sala = null;
        continue;
      }
      if (ws.esMaestro) for (const j of vista.jugadores) j.conectado = conectados.has(j.id);
      manda(ws, { t: 'estado', sala: { ...vista, maestroConectado } });
    }
  }

  function sentar(ws, sala, { token, esMaestro }) {
    const antes = ws.sala;
    Object.assign(ws, { sala, token, esMaestro });
    if (antes && antes !== sala) difundir(antes);
  }

  function salaDe(m) {
    const sala = salas.buscar(m.codigo);
    if (!sala) throw new ErrorJuego('No hay ninguna partida con ese código.');
    return sala;
  }

  const fuera = (ws) => manda(ws, { t: 'error', texto: 'Esta partida ya no existe.', fuera: true });

  // Mensajes que sientan a alguien en una sala.
  const entradas = {
    hola(ws) { manda(ws, { t: 'hola' }); },
    crear(ws, m) {
      const sala = salas.crear();
      sala.configurar(m.config ?? {});
      sentar(ws, sala, { token: null, esMaestro: true });
      manda(ws, { t: 'creada', codigo: sala.codigo, token: sala.maestro });
    },
    maestro(ws, m) {
      const sala = salas.buscar(m.codigo);
      if (!sala || sala.maestro !== m.token) return fuera(ws);
      return sentar(ws, sala, { token: null, esMaestro: true });
    },
    entrar(ws, m) {
      const sala = salas.buscar(m.codigo);
      if (!sala?.jugadores.has(m.token)) return fuera(ws);
      return sentar(ws, sala, { token: m.token, esMaestro: false });
    },
    unir(ws, m) {
      const sala = salaDe(m);
      const token = randomBytes(16).toString('hex');
      sala.unir(token, m.nombre, m.cartones);
      sentar(ws, sala, { token, esMaestro: false });
      manda(ws, { t: 'unido', codigo: sala.codigo, token });
    },
  };
  const delMaestro = {
    configurar: (s, m) => s.configurar(m.config ?? {}),
    especial: (s, m) => s.marcarEspecial(m.si),
    empezar: (s) => s.empezar(),
    // `tras` y `tipo` evitan repetir la orden si el maestro la reenvía por mala conexión.
    bola: (s, m) => (m.tras === s.bolas.length) && s.sacarBola(),
    cantada: (s, m) => s.bolaCantada(m.total),
    seguir: (s, m) => (m.tipo === s.comprobacion?.tipo) && s.seguir(),
    terminar: (s) => s.terminar(),
    nueva: (s, m) => {
      s.nuevaPartida();
      if (m.especial) s.marcarEspecial(true);
    },
    quitar: (s, m) => s.quitar(m.id),
  };
  const delJugador = {
    cartones: (s, m, token) => s.pedirCartones(token, m.cartones),
    cantar: (s, m, token) => s.cantar(token, m.tipo),
    nombre: (s, m, token) => s.renombrar(token, m.nombre),
    ayuda: (s, m, token) => s.ayudar(token, m.si),
  };

  function atender(ws, m) {
    if (Object.hasOwn(entradas, m.t)) {
      entradas[m.t](ws, m);
    } else {
      const acciones = ws.esMaestro ? delMaestro : delJugador;
      if (!ws.sala || !Object.hasOwn(acciones, m.t)) throw new ErrorJuego('Eso no se puede hacer ahora.');
      acciones[m.t](ws.sala, m, ws.token);
    }
    if (ws.sala) {
      salas.tocar(ws.sala);
      difundir(ws.sala);
    }
  }

  wss.on('connection', (ws) => {
    ws.vivo = true;
    manda(ws, { t: 'version', version });
    ws.on('pong', () => { ws.vivo = true; });
    ws.on('error', () => {});
    ws.on('close', () => {
      const { sala } = ws;
      ws.sala = null;
      if (sala) difundir(sala);
    });
    ws.on('message', (bruto) => {
      try {
        let m = null;
        try { m = JSON.parse(bruto); } catch { /* se trata como mensaje vacío */ }
        atender(ws, m ?? {});
      } catch (e) {
        if (!(e instanceof ErrorJuego)) console.error(e);
        manda(ws, { t: 'error', texto: e instanceof ErrorJuego ? e.message : 'Algo ha fallado. Inténtalo otra vez.' });
      }
    });
  });

  const latido = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.vivo) { ws.terminate(); continue; }
      ws.vivo = false;
      ws.ping();
    }
  }, 25000);

  await new Promise((ok, mal) => http.once('error', mal).listen(puerto, ok));
  return {
    puerto: http.address().port,
    async cerrar() {
      clearInterval(latido);
      for (const ws of wss.clients) ws.terminate();
      salas.guardar();
      await new Promise((ok) => { http.close(ok); http.closeAllConnections(); });
    },
  };
}
