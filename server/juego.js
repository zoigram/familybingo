import { randomInt } from 'node:crypto';
import { barajar, nuevoCarton } from './carton.js';

export const VOCES = ['carmen', 'paco', 'lola', 'abuelo'];
export const MAX_CARTONES = 6;
export const MAX_JUGADORES = 60;
const VELOCIDADES = ['lenta', 'normal', 'rapida'];
const RIMAS = ['no', 'aveces', 'siempre'];
const TONOS = ['familiar', 'picante', 'todas'];

/** Error cuyo mensaje se le puede enseñar tal cual a la persona. */
export class ErrorJuego extends Error {}
const exigir = (condicion, mensaje) => { if (!condicion) throw new ErrorJuego(mensaje); };

const cuantos = (n) => Math.min(MAX_CARTONES, Math.max(1, Math.trunc(Number(n)) || 1));
const reparte = (n) => Array.from({ length: n }, nuevoCarton);

/** Las reglas de una sala, sin red ni relojes. Estados: espera, jugando, comprobando, terminada. */
export class Sala {
  constructor(codigo, maestro) {
    this.codigo = codigo;
    this.maestro = maestro;
    this.config = { precio: 20, velocidad: 'normal', rimas: 'aveces', tono: 'familiar', voz: 'carmen' };
    this.jugadores = new Map();
    this.recaudado = 0;
    this.partida = 1;
    this.historial = [];
    this.usado = Date.now();
    this.#limpiar();
  }

  #limpiar() {
    this.estado = 'espera';
    this.bombo = [];
    this.bolas = [];
    this.cantadas = 0; // bolas que la voz del maestro ya ha dicho enteras
    this.bote = 0;
    this.ganadores = { linea: null, bingo: null };
    this.comprobacion = null;
    this.cola = [];
  }

  get enCurso() { return this.estado === 'jugando' || this.estado === 'comprobando'; }

  configurar(cambios) {
    const c = this.config;
    if (Number.isInteger(cambios.precio) && cambios.precio >= 0 && cambios.precio <= 100000 && !this.enCurso) {
      c.precio = cambios.precio;
    }
    if (VELOCIDADES.includes(cambios.velocidad)) c.velocidad = cambios.velocidad;
    if (RIMAS.includes(cambios.rimas)) c.rimas = cambios.rimas;
    if (TONOS.includes(cambios.tono)) c.tono = cambios.tono;
    if (VOCES.includes(cambios.voz)) c.voz = cambios.voz;
  }

  unir(token, nombre, cartones) {
    if (this.jugadores.has(token)) return;
    exigir(this.jugadores.size < MAX_JUGADORES, 'La sala está llena.');
    const limpio = typeof nombre === 'string' ? [...nombre.replace(/\s+/g, ' ').trim()].slice(0, 16).join('').trim() : '';
    exigir(limpio, 'Escribe tu nombre para jugar.');
    const usados = new Set([...this.jugadores.values()].map((j) => j.nombre.toLowerCase()));
    let final = limpio;
    for (let i = 2; usados.has(final.toLowerCase()); i++) final = `${limpio} ${i}`;
    this.jugadores.set(token, {
      id: randomInt(2 ** 40).toString(36), nombre: final, cartones: reparte(cuantos(cartones)),
      juega: false, gastado: 0, fallos: {}, ayuda: false,
    });
  }

  quitar(id) {
    exigir(!this.enCurso, 'Espera a que acabe la partida para quitar a alguien.');
    for (const [token, j] of this.jugadores) if (j.id === id) this.jugadores.delete(token);
  }

  /** Reparte cartones nuevos. */
  pedirCartones(token, n) {
    const j = this.#jugador(token);
    exigir(!this.enCurso || !j.juega, 'No se pueden cambiar los cartones a mitad de partida.');
    exigir(this.estado !== 'terminada', 'Espera a la siguiente partida para cambiar los cartones.');
    j.cartones = reparte(cuantos(n));
  }

  empezar() {
    exigir(this.estado === 'espera', 'La partida ya ha empezado.');
    exigir(this.jugadores.size, 'Todavía no hay nadie con cartones.');
    for (const j of this.jugadores.values()) {
      const pago = j.cartones.length * this.config.precio;
      j.juega = true;
      j.fallos = {};
      j.gastado += pago;
      this.bote += pago;
    }
    this.recaudado += this.bote;
    this.bombo = barajar(Array.from({ length: 90 }, (_, i) => i + 1));
    this.estado = 'jugando';
  }

  sacarBola() {
    if (this.estado !== 'jugando' || !this.bombo.length) return false;
    this.bolas.push(this.bombo.pop());
    return true;
  }

  cantar(token, tipo) {
    const j = this.#jugador(token);
    exigir(tipo === 'linea' || tipo === 'bingo', 'Eso no se puede cantar.');
    exigir(this.enCurso, 'Ahora mismo no hay partida en marcha.');
    exigir(j.juega, 'Has llegado con la partida empezada: juegas en la siguiente partida.');
    exigir(tipo === 'bingo' || !this.ganadores.linea, 'La línea ya se ha cantado. ¡A por el bingo!');
    exigir(j.fallos[tipo] !== this.bolas.length, 'Espera a la siguiente bola para volver a cantar.');
    exigir(!this.#haCantado(j, tipo), 'Ya lo has cantado.');
    this.#anotar(tipo, this.#comprobar(j, tipo));
    this.#cantarPorQuienTieneAyuda(); // para que comparta el premio si también lo tiene
  }

  /** Con ayuda, la sala tacha y canta por el jugador. */
  ayudar(token, si) {
    this.#jugador(token).ayuda = si === true;
    if (this.cantadas === this.bolas.length) this.#cantarPorQuienTieneAyuda();
  }

  /** La voz del maestro ha terminado de decir la última bola. */
  bolaCantada(total) {
    if (this.estado !== 'jugando' || total !== this.bolas.length) return;
    this.cantadas = total;
    this.#cantarPorQuienTieneAyuda();
  }

  #cantarPorQuienTieneAyuda() {
    if (!this.enCurso) return;
    for (const tipo of ['linea', 'bingo']) {
      if (this.ganadores[tipo]) continue;
      for (const j of this.jugadores.values()) {
        if (!j.ayuda || !j.juega || this.#haCantado(j, tipo)) continue;
        const resultado = this.#comprobar(j, tipo);
        if (resultado.ok) this.#anotar(tipo, { ...resultado, ayuda: true });
      }
    }
  }

  #abierta(tipo) { return [this.comprobacion, ...this.cola].find((c) => c?.tipo === tipo); }

  #haCantado(j, tipo) { return Boolean(this.#abierta(tipo)?.resultados.some((r) => r.id === j.id)); }

  #anotar(tipo, resultado) {
    const abierta = this.#abierta(tipo);
    if (abierta) abierta.resultados.push(resultado);
    else this.cola.push({ tipo, resultados: [resultado] });
    if (!this.comprobacion) this.#siguienteComprobacion();
  }

  /** El maestro ha terminado de anunciar la comprobación. */
  seguir() {
    if (this.estado !== 'comprobando') return;
    const { tipo, resultados } = this.comprobacion;
    const ganan = resultados.filter((r) => r.ok).map((r) => r.nombre);
    if (ganan.length) this.ganadores[tipo] = ganan;
    for (const j of this.jugadores.values()) {
      if (resultados.some((r) => r.id === j.id && !r.ok)) j.fallos[tipo] = this.bolas.length;
    }
    if (this.ganadores.bingo) this.terminar();
    else this.#siguienteComprobacion();
  }

  terminar() {
    if (!this.enCurso) return;
    this.estado = 'terminada';
    this.comprobacion = null;
    this.cola = [];
    this.historial.push({ partida: this.partida, bote: this.bote, ...this.ganadores });
  }

  nuevaPartida() {
    exigir(this.estado === 'terminada', 'La partida todavía no ha terminado.');
    this.partida++;
    this.#limpiar();
    for (const j of this.jugadores.values()) {
      j.juega = false;
      j.cartones = reparte(j.cartones.length);
    }
  }

  #siguienteComprobacion() {
    this.comprobacion = this.cola.shift() ?? null;
    this.estado = this.comprobacion ? 'comprobando' : 'jugando';
  }

  #jugador(token) {
    const j = this.jugadores.get(token);
    exigir(j, 'No estás en esta sala.');
    return j;
  }

  /** Elige la fila (línea) o el cartón (bingo) al que menos le falta. */
  #comprobar(j, tipo) {
    const salidas = new Set(this.bolas);
    const faltan = (numeros) => numeros.filter((n) => n && !salidas.has(n)).length;
    const opciones = j.cartones.flatMap(({ filas }, indice) => (tipo === 'linea'
      ? filas.map((f, fila) => ({ indice, fila, faltan: faltan(f) }))
      : [{ indice, fila: null, faltan: faltan(filas.flat()) }]));
    const mejor = opciones.reduce((a, b) => (b.faltan < a.faltan ? b : a));
    return { id: j.id, nombre: j.nombre, ok: mejor.faltan === 0, ...mejor, filas: j.cartones[mejor.indice].filas };
  }

  #comun() {
    const { codigo, partida, estado, bolas, cantadas, bote, ganadores, comprobacion, config } = this;
    return { codigo, partida, estado, bolas, cantadas, bote, ganadores, comprobacion, precio: config.precio, voz: config.voz };
  }

  vistaMaestro() {
    const ultima = this.bolas.at(-1);
    return {
      ...this.#comun(),
      // A alguien con ayuda se lo va a decir su móvil: hay que dejarle hueco.
      hablaMovil: [...this.jugadores.values()].some((j) => j.ayuda && j.juega
        && j.cartones.some((c) => c.filas.flat().includes(ultima))),
      config: this.config,
      recaudado: this.recaudado,
      historial: this.historial,
      jugadores: [...this.jugadores.values()].map((j) => ({
        id: j.id, nombre: j.nombre, cartones: j.cartones.length, juega: j.juega, gastado: j.gastado, ayuda: Boolean(j.ayuda),
      })),
    };
  }

  vistaJugador(token) {
    const j = this.jugadores.get(token);
    if (!j) return null;
    const { id, nombre, cartones, juega, gastado, ayuda = false } = j;
    // El resultado no se adelanta: lo canta el maestro.
    const c = this.comprobacion;
    const comprobacion = c && { tipo: c.tipo, nombres: c.resultados.map((r) => r.nombre) };
    return { ...this.#comun(), comprobacion, yo: { id, nombre, cartones, juega, gastado, ayuda } };
  }

  toJSON() { return { ...this, jugadores: [...this.jugadores] }; }

  static desde(datos) {
    const sala = new Sala(datos.codigo, datos.maestro);
    const config = { ...sala.config, ...datos.config };
    if (!VOCES.includes(config.voz)) config.voz = VOCES[0]; // sala guardada con una voz que ya no está
    return Object.assign(sala, datos, { config, jugadores: new Map(datos.jugadores) });
  }
}
