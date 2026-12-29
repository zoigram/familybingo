import { randomInt } from 'node:crypto';
import { barajar, nuevoCarton } from './carton.js';
import { bizums, partir, premios } from './cuentas.js';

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
    this.acumulado = 0; // para el bingo especial
    this.idos = []; // cuentas de quien ya no está en la sala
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
    this.especial = false;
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
    const final = this.#nombreLibre(nombre, [...this.jugadores.values()]);
    // Quien vuelve con el mismo nombre recupera sus cuentas.
    const ido = this.idos.find((c) => c.nombre.toLowerCase() === final.toLowerCase());
    if (ido) this.idos.splice(this.idos.indexOf(ido), 1);
    this.jugadores.set(token, {
      id: randomInt(2 ** 40).toString(36), nombre: final, cartones: reparte(cuantos(cartones)),
      juega: false, gastado: ido?.gastado ?? 0, ganado: ido?.ganado ?? 0, fallos: {}, ayuda: false,
    });
  }

  #nombreLibre(nombre, otros) {
    const limpio = typeof nombre === 'string' ? [...nombre.replace(/\s+/g, ' ').trim()].slice(0, 16).join('').trim() : '';
    exigir(limpio, 'Escribe tu nombre para jugar.');
    const usados = new Set(otros.map((j) => j.nombre.toLowerCase()));
    let final = limpio;
    for (let i = 2; usados.has(final.toLowerCase()); i++) final = `${limpio} ${i}`;
    return final;
  }

  /** Se puede en cualquier momento: el nombre cambia también en premios y partidas anteriores. */
  renombrar(token, nombre) {
    const j = this.#jugador(token);
    const antes = j.nombre;
    // Tampoco vale el de alguien que se fue: se mezclarían sus cuentas.
    j.nombre = this.#nombreLibre(nombre, [...this.jugadores.values(), ...this.idos].filter((x) => x !== j));
    const cambiar = (nombres) => nombres && nombres.map((n) => (n === antes ? j.nombre : n));
    for (const p of [this.ganadores, ...this.historial]) {
      p.linea = cambiar(p.linea);
      p.bingo = cambiar(p.bingo);
    }
    for (const c of [this.comprobacion, ...this.cola]) {
      for (const r of c?.resultados ?? []) if (r.id === j.id) r.nombre = j.nombre;
    }
  }

  quitar(id) {
    exigir(!this.enCurso, 'Espera a que acabe la partida para quitar a alguien.');
    for (const [token, j] of this.jugadores) {
      if (j.id !== id) continue;
      this.jugadores.delete(token);
      if (j.gastado) this.idos.push({ nombre: j.nombre, gastado: j.gastado, ganado: j.ganado });
    }
  }

  /** Reparte cartones nuevos. */
  pedirCartones(token, n) {
    const j = this.#jugador(token);
    exigir(!this.enCurso || !j.juega, 'No se pueden cambiar los cartones a mitad de partida.');
    exigir(this.estado !== 'terminada', 'Espera a la siguiente partida para cambiar los cartones.');
    j.cartones = reparte(cuantos(n));
  }

  /** La próxima partida será (o no) el bingo especial, que se lleva lo acumulado. */
  marcarEspecial(si) {
    exigir(this.estado === 'espera', 'El bingo especial se elige antes de empezar la partida.');
    exigir(si !== true || this.acumulado, 'Todavía no hay nada acumulado para el bingo especial.');
    this.especial = si === true;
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
        if (resultado.ok) this.#anotar(tipo, resultado);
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
    const jugada = { partida: this.partida, bote: this.bote, especial: this.especial, ...this.ganadores };
    this.historial.push({ ...jugada, premios: this.#repartir(jugada) });
  }

  /** Apunta los premios a quien los gana; lo que no se lleva nadie se acumula. */
  #repartir({ bote, especial, linea, bingo }) {
    const toca = premios({ bote, especial, acumulado: this.acumulado, hayLinea: Boolean(linea) });
    const pagado = { linea: linea ? toca.linea : 0, bingo: bingo ? toca.bingo : 0 };
    this.acumulado += bote - pagado.linea - pagado.bingo;
    for (const [nombres, total] of [[linea, pagado.linea], [bingo, pagado.bingo]]) {
      if (!nombres) continue;
      partir(total, nombres.length).forEach((parte, i) => {
        const j = [...this.jugadores.values()].find((x) => x.nombre === nombres[i]);
        if (j) j.ganado += parte;
        else this.acumulado += parte;
      });
    }
    return pagado;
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
    const { codigo, partida, estado, bolas, cantadas, bote, ganadores, comprobacion, config, especial, acumulado } = this;
    return { codigo, partida, estado, bolas, cantadas, bote, ganadores, comprobacion, precio: config.precio, voz: config.voz, especial, acumulado,
      premios: premios({ bote, especial, acumulado }) };
  }

  vistaMaestro() {
    const cuentas = [...this.jugadores.values(), ...this.idos]
      .map(({ nombre, gastado, ganado }) => ({ nombre, gastado, ganado }))
      .filter((c) => c.gastado);
    return {
      ...this.#comun(),
      config: this.config,
      recaudado: this.recaudado,
      historial: this.historial,
      cuentas,
      bizums: this.enCurso ? null : bizums(cuentas), // a mitad de partida aún hay premios por repartir
      jugadores: [...this.jugadores.values()].map((j) => ({
        id: j.id, nombre: j.nombre, cartones: j.cartones.length, juega: j.juega, ayuda: Boolean(j.ayuda),
      })),
    };
  }

  vistaJugador(token) {
    const j = this.jugadores.get(token);
    if (!j) return null;
    const { id, nombre, cartones, juega, gastado, ganado, ayuda = false } = j;
    // El resultado no se adelanta: lo canta el maestro.
    const c = this.comprobacion;
    const comprobacion = c && { tipo: c.tipo, nombres: c.resultados.map((r) => r.nombre) };
    return { ...this.#comun(), comprobacion, yo: { id, nombre, cartones, juega, gastado, ganado, ayuda } };
  }

  toJSON() { return { ...this, jugadores: [...this.jugadores] }; }

  static desde(datos) {
    const sala = new Sala(datos.codigo, datos.maestro);
    const config = { ...sala.config, ...datos.config };
    if (!VOCES.includes(config.voz)) config.voz = VOCES[0]; // sala guardada con una voz que ya no está
    Object.assign(sala, datos, { config, jugadores: new Map(datos.jugadores) });
    if (datos.acumulado === undefined) { // guardada antes de que hubiera premios: se reparten ahora
      for (const j of sala.jugadores.values()) j.ganado = 0;
      sala.historial = sala.historial.map((p) => ({ ...p, premios: sala.#repartir(p) }));
    }
    return sala;
  }
}
