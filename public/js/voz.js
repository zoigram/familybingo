const VERSION = 2; // súbela al regrabar, para que nadie oiga los audios viejos guardados

const ruta = (voz, clave) => `/voces/${voz}/${clave}.mp3?v=${VERSION}`;

/** Reproduce los audios grabados, uno detrás de otro, y se puede cortar en seco. */
const pasan = (ms) => new Promise((r) => { setTimeout(r, ms); });

export class Voz {
  /** Se llama si el móvil ha cortado el sonido y hace falta un toque para recuperarlo. */
  alEnmudecer = () => {};
  #dudosa = false; // tras salir de la app, el sonido puede estar muerto aunque diga que funciona
  #ctx = null;
  #audios = new Map();
  #cortar = null;

  /** Hay que llamarla desde un toque: los navegadores no dejan sonar nada antes. */
  async desbloquear() {
    if (this.#ctx?.state === 'running' && !this.#dudosa) return;
    // Uno interrumpido puede no volver nunca: se estrena otro, dentro del propio toque.
    this.#estrenar();
    await Promise.race([this.#ctx.resume(), pasan(500)]);
  }

  #estrenar() {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhone: suena aunque esté en silencio
    this.#ctx?.close().catch(() => {});
    this.#ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.#dudosa = false;
  }

  /** Al volver a la app: true si el sonido sigue vivo de verdad. */
  async comprobar() {
    this.#dudosa = true;
    const ctx = this.#ctx;
    if (!ctx) return false;
    if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), pasan(700)]);
    const antes = ctx.currentTime;
    await pasan(250);
    if (ctx !== this.#ctx) return true; // un toque ya ha estrenado otro
    this.#dudosa = ctx.state !== 'running' || ctx.currentTime === antes;
    return !this.#dudosa;
  }

  /** Recupera el sonido sin toque, si el navegador deja. */
  async #revivir() {
    if (this.#ctx?.state === 'running' && !this.#dudosa) return true;
    if (await this.comprobar()) return true;
    this.#estrenar();
    return this.comprobar();
  }

  #bajar(ruta) {
    if (!this.#audios.has(ruta)) {
      const audio = fetch(ruta).then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${ruta}`);
        return r.arrayBuffer();
      });
      audio.catch(() => this.#audios.delete(ruta));
      this.#audios.set(ruta, audio);
    }
    return this.#audios.get(ruta);
  }

  /** Baja la voz entera de fondo para que un corte de red no la deje muda. */
  async precargar(voz, claves) {
    const cola = claves.map((c) => ruta(voz, c));
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (cola.length) await this.#bajar(cola.shift()).catch(() => {});
    }));
  }

  get lista() { return Boolean(this.#ctx); }

  callar() { this.#cortar?.(); }

  /** Dice las claves en orden. Devuelve false si la han cortado. */
  async decir(voz, ...claves) {
    this.callar();
    let cortada = false;
    let fuente = null;
    let acabar = () => {};
    const cortar = () => {
      cortada = true;
      try { fuente?.stop(); } catch { /* ya había terminado */ }
      acabar();
    };
    this.#cortar = cortar;
    if (!await this.#revivir()) {
      if (!cortada) this.alEnmudecer();
      return false;
    }
    if (cortada) return false;
    for (const clave of claves) {
      let buffer = null;
      try {
        const datos = await this.#bajar(ruta(voz, clave));
        // decodeAudioData se queda con el buffer, así que se le da una copia.
        buffer = await this.#ctx.decodeAudioData(datos.slice(0));
      } catch (e) { console.warn('Audio no disponible', clave, e); }
      if (cortada) return false;
      const ctx = this.#ctx;
      let entera = !buffer;
      await new Promise((ok) => {
        acabar = ok;
        // Si el audio falla o el sistema lo suspende, la partida no se queda parada.
        const tope = setTimeout(ok, buffer ? buffer.duration * 1000 + 1500 : 1500);
        if (!buffer) return;
        fuente = ctx.createBufferSource();
        fuente.buffer = buffer;
        fuente.connect(ctx.destination);
        fuente.onended = () => { entera = true; clearTimeout(tope); ok(); };
        fuente.start();
      });
      if (cortada) return false;
      if (!entera) { // el móvil lo ha cortado a medias
        this.#dudosa = true; // quien llama lo repite, y entonces se intenta revivir
        return false;
      }
    }
    if (this.#cortar === cortar) this.#cortar = null;
    return true;
  }
}
