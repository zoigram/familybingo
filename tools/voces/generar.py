"""Graba las voces del bingo a partir de public/rimas.json.

Uso:  pip install piper-tts numpy && python tools/voces/generar.py MODELOS [voz ...]
MODELOS es la carpeta con los modelos descargados (ver tools/voces/README.md).
Por defecto solo graba lo que falta; borra un .mp3 para volver a grabarlo.
"""
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from piper_tts import PiperVoice
from piper_tts.config import SynthesisConfig
from piper_tts.phonemize_espeak import EspeakPhonemizer

RAIZ = Path(__file__).resolve().parents[2] / "public"
CIFRAS = "cero uno dos tres cuatro cinco seis siete ocho nueve".split()

VOCES = {
    "carmen": dict(motor="piper", modelo="sharvard", locutor=1, ritmo=1.05),
    "paco": dict(motor="piper", modelo="davefx", ritmo=1.05),
    "lupita": dict(motor="piper", modelo="claude", ritmo=1.05),
    "dora": dict(motor="kokoro", modelo="ef_dora", ritmo=0.95),
    "abuelo": dict(motor="kokoro", modelo="em_santa", ritmo=0.95),
}

FRASES = {
    "inicio": "¡Atención, familia! Preparad los cartones, ¡que empieza el bingo!",
    "linea": "¡Alto! ¡Han cantado línea! Vamos a comprobarla.",
    "bingo": "¡Alto! ¡Han cantado bingo! Vamos a comprobarlo.",
    "linea-si": "¡La línea es correcta! ¡Enhorabuena!",
    "linea-no": "¡Uy! La línea no es correcta.",
    "bingo-si": "¡El bingo es correcto! ¡Enhorabuena! ¡Un aplauso muy fuerte!",
    "bingo-no": "¡Uy! El bingo no es correcto.",
    "seguimos": "Seguimos jugando.",
    "para-bingo": "Seguimos para bingo.",
    "fin": "¡Ya han salido todas las bolas! ¿Es que nadie canta bingo?",
    "prueba": "¡Hola, familia! ¿Jugamos al bingo?",
}


def textos():
    salida = {}
    for numero, datos in json.loads((RAIZ / "rimas.json").read_text()).items():
        nombre = datos["nombre"]
        suelto = int(numero) <= 11 and numero != "10"  # palabras tan cortas, solas, no se entienden bien
        salida[f"n{numero}"] = f"El {nombre.lower()}." if suelto else f"{nombre}."
        cifras = ", ".join(CIFRAS[int(c)] for c in numero)
        salida[f"c{numero}"] = f"¡El {nombre.lower()}! El número {nombre.lower()}." if suelto else f"¡{nombre}! {cifras.capitalize()}."
        for i, rima in enumerate(datos["rimas"]):
            salida[f"r{numero}-{i}"] = rima
    salida.update({f"f-{clave}": frase for clave, frase in FRASES.items()})
    return salida


class Piper:
    def __init__(self, modelos, voz):
        self.voz = PiperVoice.load(str(modelos / f"{voz['modelo']}.onnx"))
        self.cfg = SynthesisConfig(speaker_id=voz.get("locutor"), length_scale=voz["ritmo"],
                                   noise_scale=0.5, noise_w_scale=0.4)
        self.hz = self.voz.config.sample_rate

    def __call__(self, texto):
        pausa = np.zeros(int(self.hz * 0.22), np.float32)
        trozos = []
        for trozo in self.voz.synthesize(texto, syn_config=self.cfg):
            trozos += [trozo.audio_float_array, pausa]
        return np.concatenate(trozos)


class Kokoro:
    hz = 24000

    def __init__(self, modelos, voz):
        import onnxruntime
        self.sesion = onnxruntime.InferenceSession(str(modelos / "kokoro.onnx"))
        self.vocab = json.loads((modelos / "kokoro.tok.json").read_text())["model"]["vocab"]
        self.estilo = np.fromfile(modelos / f"{voz['modelo']}.bin", np.float32).reshape(-1, 1, 256)
        self.fonemas = EspeakPhonemizer()
        self.ritmo = voz["ritmo"]

    def __call__(self, texto):
        frases = ["".join(f) for f in self.fonemas.phonemize("es", texto)]
        ids = [self.vocab[c] for c in " ".join(frases).replace("tʃ", "ʧ") if c in self.vocab]
        return self.sesion.run(None, {
            "input_ids": np.array([[0, *ids, 0]], np.int64),
            "style": self.estilo[len(ids)],
            "speed": np.array([self.ritmo], np.float32),
        })[0].reshape(-1)


def hablar(habla, clave, texto):
    """En los números deja una pausa clara: "Veinte. Dos, cero" no debe sonar a veintidós."""
    if clave[0] != "c":
        return habla(texto)
    numero, cifras = texto.split("! ")
    return np.concatenate([recortar(habla(numero + "!"), habla.hz), np.zeros(int(habla.hz * 0.4), np.float32),
                           recortar(habla(cifras), habla.hz)])


def recortar(audio, hz):
    fuerte = np.flatnonzero(np.abs(audio) > 0.012 * np.abs(audio).max())
    return audio[max(0, fuerte[0] - hz // 50): fuerte[-1] + hz // 12]


def guardar(audio, hz, destino):
    """Recorta silencios, iguala el volumen y comprime."""
    audio = recortar(audio, hz)
    ventana = np.sqrt(np.convolve(audio**2, np.ones(hz // 5) / (hz // 5), "same")).max()
    audio = np.tanh(audio * 0.26 / ventana)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(hz), "-ac", "1", "-i", "-",
                    "-ac", "1", "-b:a", "40k", str(destino)], input=audio.astype(np.float32).tobytes(), check=True)


def main():
    modelos = Path(sys.argv[1])
    for nombre in sys.argv[2:] or VOCES:
        voz = VOCES[nombre]
        carpeta = RAIZ / "voces" / nombre
        carpeta.mkdir(parents=True, exist_ok=True)
        falta = {k: t for k, t in textos().items() if not (carpeta / f"{k}.mp3").exists()}
        if not falta:
            continue
        habla = {"piper": Piper, "kokoro": Kokoro}[voz["motor"]](modelos, voz)
        with ThreadPoolExecutor(4) as hilos:
            tareas = [hilos.submit(guardar, hablar(habla, clave, texto), habla.hz, carpeta / f"{clave}.mp3")
                      for clave, texto in falta.items()]
            for tarea in tareas:
                tarea.result()
        print(nombre, len(falta), "audios", flush=True)


if __name__ == "__main__":
    main()
