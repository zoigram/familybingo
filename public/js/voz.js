const VERSION = 2; // súbela al regrabar, para que nadie oiga los audios viejos guardados

const ruta = (voz, clave) => `/voces/${voz}/${clave}.mp3?v=${VERSION}`;

/** Reproduce los audios grabados, uno detrás de otro, y se puede cortar en seco. */
export class Voz {
  #ctx = null;
  #audios = new Map();
  #cortar = null;

  /** Hay que llamarla desde un toque: los navegadores no dejan sonar nada antes. */
  async desbloquear() {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhone: suena aunque esté en silencio
    this.#ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    await Promise.race([this.#ctx.resume(), new Promise((r) => setTimeout(r, 500))]);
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
    for (const clave of claves) {
      let buffer = null;
      try {
        const datos = await this.#bajar(ruta(voz, clave));
        // decodeAudioData se queda con el buffer, así que se le da una copia.
        buffer = await this.#ctx.decodeAudioData(datos.slice(0));
      } catch (e) { console.warn('Audio no disponible', clave, e); }
      if (cortada) return false;
      if (this.#ctx.state !== 'running') this.#ctx.resume().catch(() => {});
      await new Promise((ok) => {
        acabar = ok;
        // Si el audio falla o el sistema lo suspende, la partida no se queda parada.
        const tope = setTimeout(ok, buffer ? buffer.duration * 1000 + 1500 : 1500);
        if (!buffer) return;
        fuente = this.#ctx.createBufferSource();
        fuente.buffer = buffer;
        fuente.connect(this.#ctx.destination);
        fuente.onended = () => { clearTimeout(tope); ok(); };
        fuente.start();
      });
      if (cortada) return false;
    }
    if (this.#cortar === cortar) this.#cortar = null;
    return true;
  }
}
