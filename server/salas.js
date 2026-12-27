import { randomBytes, randomInt } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ErrorJuego, Sala } from './juego.js';

const CADUCA = 12 * 60 * 60 * 1000;
const MAX_SALAS = 500;

/** Todas las salas, en memoria y copiadas a un JSON para sobrevivir a reinicios. */
export class Salas {
  #salas = new Map();
  #archivo;
  #reloj = null;

  constructor(carpeta) {
    mkdirSync(carpeta, { recursive: true });
    this.#archivo = join(carpeta, 'salas.json');
    let guardadas = [];
    try {
      guardadas = JSON.parse(readFileSync(this.#archivo, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('No se pudieron recuperar las salas:', e.message);
    }
    for (const d of guardadas) this.#salas.set(d.codigo, Sala.desde(d));
    this.limpiar();
  }

  crear() {
    this.limpiar();
    if (this.#salas.size >= MAX_SALAS) throw new ErrorJuego('Hay demasiadas partidas abiertas. Prueba más tarde.');
    let codigo;
    do codigo = String(randomInt(100000, 1000000)); while (this.#salas.has(codigo));
    const sala = new Sala(codigo, randomBytes(16).toString('hex'));
    this.#salas.set(codigo, sala);
    return sala;
  }

  buscar(codigo) { return this.#salas.get(String(codigo)); }

  limpiar() {
    for (const [codigo, s] of this.#salas) if (Date.now() - s.usado > CADUCA) this.#salas.delete(codigo);
  }

  /** Apunta que ha habido cambios; se escriben como mucho una vez por segundo. */
  tocar(sala) {
    sala.usado = Date.now();
    this.#reloj ??= setTimeout(() => this.guardar(), 1000);
  }

  guardar() {
    clearTimeout(this.#reloj);
    this.#reloj = null;
    try {
      writeFileSync(`${this.#archivo}.tmp`, JSON.stringify([...this.#salas.values()]));
      renameSync(`${this.#archivo}.tmp`, this.#archivo);
    } catch (e) {
      console.error('No se pudieron guardar las salas:', e.message);
    }
  }
}
