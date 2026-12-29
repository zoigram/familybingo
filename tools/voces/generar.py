"""Graba las voces del bingo con Chatterbox (español de España) a partir de public/rimas.json.

Uso:  python tools/voces/generar.py MODELOS voz [voz ...] [--solo PREFIJO]
Solo graba lo que falta: borra un .mp3 para volver a grabarlo. Ver tools/voces/README.md.
Cada audio se transcribe y, si no se entiende, se repite hasta INTENTOS veces.
"""
import difflib
import json
import re
import subprocess
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import torch

RAIZ = Path(__file__).resolve().parents[2] / "public"
REFERENCIAS = Path(__file__).resolve().parent / "referencias"
CIFRAS = "cero uno dos tres cuatro cinco seis siete ocho nueve".split()
LOTE = 16
INTENTOS = 4

# expresividad: cuánto exagera; guia: más baja, más suelta y natural
VOCES = {
    "carmen": dict(expresividad=0.7, guia=0.4),
    "paco": dict(expresividad=0.75, guia=0.4),
    "lola": dict(expresividad=0.85, guia=0.35),
    "abuelo": dict(expresividad=0.8, guia=0.4),
}

FRASES = {
    "inicio": "¡Cartones listos! ¡Empezamos!",
    "linea": "¡Línea! ¡Han cantado línea!",
    "bingo": "¡Bingo! ¡Han cantado bingo!",
    "linea-si": "¡Correcta! ¡Y ahora, a por el bingo!",
    "linea-no": "¡Pues no, no hay línea! ¡Seguimos!",
    "bingo-si": "¡Correcto! ¡Tenemos bingo! ¡Enhorabuena!",
    "bingo-no": "¡Pues no, no hay bingo! ¡Seguimos!",
    "fin": "¡Han salido todas las bolas! ¿Es que nadie canta bingo?",
    "prueba": "¡Hola, familia! ¿Jugamos al bingo?",
    # Las dice el móvil de quien juega con ayuda
    "tachado": "¡Lo tienes! ¡Tachado!",
    "tu-linea": "¡Línea! ¡Tienes línea!",
    "tu-bingo": "¡Bingo! ¡Tienes bingo!",
    "ayuda": "Ayuda activada. Yo tacho tus números y canto por ti.",
    "sin-ayuda": "Ayuda desactivada.",
}

RIMAS = json.loads((RAIZ / "rimas.json").read_text())
NUMEROS = {datos["nombre"].lower(): n for n, datos in RIMAS.items()} | {"cero": "0"}


def textos():
    """rNN-i: número y rima familiar. pNN-i: solo la rima +18. f-*: frases. (nNN, solo el número, sale de cortar rNN-0.)"""
    salida = {f"f-{clave}": frase for clave, frase in FRASES.items()}
    for numero, datos in RIMAS.items():
        for i, rima in enumerate(datos["rimas"]):
            salida[f"r{numero}-{i}"] = f"¡{datos['nombre']}! {rima}"
        for i, rima in enumerate(datos["picantes"]):
            salida[f"p{numero}-{i}"] = rima
    return salida


def con_numero(clave):
    """El audio del número suelto que hay que sacar de esta rima, o None."""
    return f"n{clave[1:-2]}" if re.fullmatch(r"r\d+-0", clave) else None


def esencia(texto):
    """Deja el texto en letras y cifras para comparar: "Veintidós" y "22" son lo mismo."""
    texto = texto.lower()
    for nombre in sorted(NUMEROS, key=len, reverse=True):
        texto = re.sub(rf"\b{nombre}\b", NUMEROS[nombre], texto)
    return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", texto))


def cargar(modelos):
    from chatterbox.models.s3gen import S3Gen
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS

    estricta = S3Gen.load_state_dict

    def tolerante(self, estado, strict=True):
        # El punto de control v3 no trae dos tablas fijas que el tokenizador ya calcula solo.
        faltan = estricta(self, estado, strict=False)
        assert set(faltan.missing_keys) <= {"tokenizer._mel_filters", "tokenizer.window"}, faltan
        assert not faltan.unexpected_keys, faltan
    S3Gen.load_state_dict = tolerante
    ChatterboxMultilingualTTS.DEC_COND_LEN = 5 * 24000
    tts = ChatterboxMultilingualTTS.from_local(modelos, "cpu", t3_model="v3")

    decodifica = tts.s3gen.flow.decoder.forward

    def en_bf16(*a, **k):  # mucho más rápido en procesadores con AMX
        with torch.autocast("cpu", torch.bfloat16):
            r = decodifica(*a, **k)
        return (r[0].float(), *r[1:])
    tts.s3gen.flow.decoder.forward = en_bf16
    return tts


@torch.inference_mode()
def leer_lote(tts, textos_lote, guia, temperatura=0.7, min_p=0.05, castigo=1.2, tope=260):
    """Como tts.t3.inference, pero con muchas frases a la vez: en CPU cuesta casi lo mismo que una."""
    from chatterbox.mtl_tts import punc_norm
    from torch.nn.functional import pad
    t3, hp = tts.t3, tts.t3.hp
    n = len(textos_lote)
    inicio = torch.full((2, 1), hp.start_speech_token, dtype=torch.long)
    empuje = t3.speech_emb(inicio) + t3.speech_pos_emb.get_fixed_embedding(0)
    entradas = []
    for texto in textos_lote:
        ids = tts.tokenizer.text_to_tokens(punc_norm(texto), language_id="es").long()
        ids = pad(pad(ids, (1, 0), value=hp.start_text_token), (0, 1), value=hp.stop_text_token)
        e, _ = t3.prepare_input_embeds(t3_cond=tts.conds.t3, text_tokens=torch.cat([ids, ids]),
                                       speech_tokens=inicio, cfg_weight=guia)
        entradas.append(torch.cat([e, empuje], 1))
    largo = max(e.shape[1] for e in entradas)
    # Relleno por la izquierda. Filas pares: con texto; impares: sin texto (para la guía).
    x = torch.cat([pad(e, (0, 0, largo - e.shape[1], 0)) for e in entradas])
    mascara = torch.cat([pad(torch.ones(2, e.shape[1], dtype=torch.long), (largo - e.shape[1], 0)) for e in entradas])
    posicion = (mascara.cumsum(1) - 1).clamp(min=0)
    vistos = torch.zeros(n, hp.speech_tokens_dict_size, dtype=torch.bool)
    vistos[:, hp.start_speech_token] = True
    vivos = torch.ones(n, dtype=torch.bool)
    salida, cache = [], None
    for i in range(tope):
        with torch.autocast("cpu", torch.bfloat16):
            r = t3.tfmr(inputs_embeds=x, attention_mask=mascara, position_ids=posicion, past_key_values=cache, use_cache=True)
            y = t3.speech_head(r.last_hidden_state[:, -1])
        cache, y = r.past_key_values, y.float()
        y = y[0::2] + guia * (y[0::2] - y[1::2])
        y = torch.where(vistos, torch.where(y > 0, y / castigo, y * castigo), y) / temperatura
        p = y.softmax(-1)
        p = p.masked_fill(p < min_p * p.max(-1, keepdim=True).values, 0)
        ficha = torch.multinomial(p, 1)
        ficha[~vivos] = hp.stop_speech_token
        salida.append(ficha)
        vistos.scatter_(1, ficha, True)
        vivos &= ficha[:, 0] != hp.stop_speech_token
        if not vivos.any():
            break
        x = (t3.speech_emb(ficha) + t3.speech_pos_emb.get_fixed_embedding(i + 1)).repeat_interleave(2, 0)
        mascara = pad(mascara, (0, 1), value=1)
        posicion = posicion[:, -1:] + 1
    return [f[f < 6561] for f in torch.cat(salida, 1)]


@torch.inference_mode()
def dar_voz(tts, fichas):
    onda = tts.s3gen.inference(speech_tokens=fichas, ref_dict=tts.conds.gen)[0].squeeze(0).numpy()
    onda = onda[: max(1, len(fichas) - 1) * (tts.sr // 25)]
    return tts.watermarker.apply_watermark(onda, sample_rate=tts.sr)


def pulir(audio, hz):
    """Recorta silencios, acorta las pausas largas e iguala el volumen."""
    paso = hz // 100
    energia = np.sqrt(np.convolve(audio**2, np.ones(paso * 2) / (paso * 2), "same"))
    suena = energia > 0.025 * energia.max()
    donde = np.flatnonzero(suena)
    ini, fin = max(0, donde[0] - 3 * paso), min(len(audio), donde[-1] + 8 * paso)
    guarda, callado, tope = np.ones(len(audio), bool), 0, int(hz * 0.22)
    for i in range(donde[0], donde[-1]):
        callado = 0 if suena[i] else callado + 1
        if callado > tope:
            guarda[i] = False
    audio = audio[ini:fin][guarda[ini:fin]].copy()
    rampa = min(paso * 2, len(audio) // 4)
    audio[:rampa] *= np.linspace(0, 1, rampa)
    audio[-rampa:] *= np.linspace(1, 0, rampa)
    fuerte = np.sqrt(np.convolve(audio**2, np.ones(hz // 5) / (hz // 5), "same")).max()
    return np.tanh(audio * 0.26 / fuerte)


def guardar(audio, hz, destino):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(hz), "-ac", "1", "-i", "-",
                    "-ac", "1", "-b:a", "56k", str(destino)], input=audio.astype(np.float32).tobytes(), check=True)


def nota_de(oido, audio, hz, texto):
    """De 0 a 1, cuánto se parece lo que se oye a lo que tocaba decir."""
    import librosa
    escucha = np.pad(librosa.resample(audio, orig_sr=hz, target_sr=16000), 7000)
    oida = "".join(s.text for s in oido.transcribe(escucha, language="es", beam_size=2)[0]).strip()
    nota = difflib.SequenceMatcher(None, esencia(texto), esencia(oida)).ratio()
    if len(audio) / hz > 1.3 + 0.1 * len(texto):
        nota -= 0.3  # se ha enrollado o se ha inventado algo al final
    return nota, oida


def primera_parte(audio, hz):
    """De "¡Veintidós! ¡Los patitos!" se queda con "¡Veintidós!", cortando en la pausa más larga."""
    paso = hz // 100
    energia = np.sqrt(np.convolve(audio**2, np.ones(paso * 2) / (paso * 2), "same"))
    callado = np.flatnonzero(energia < 0.05 * energia.max())
    pausas = [p for p in np.split(callado, np.flatnonzero(np.diff(callado) > 1) + 1)
              if len(p) > 4 * paso and p[0] > 0.25 * hz and p[-1] < len(audio) - 0.25 * hz]
    return pulir(audio[: max(pausas, key=len)[-1]], hz) if pausas else None


def grabar(tts, oido, voz, tareas, carpeta):
    mejores = {}

    def hacer(tarea):
        (clave, texto), fichas = tarea
        torch.set_num_threads(1)
        if len(fichas) <= 8:
            return clave, texto, -1, "", None, None
        audio = pulir(dar_voz(tts, fichas), tts.sr)
        nota, oida = nota_de(oido, audio, tts.sr, texto)
        corto = None
        if con_numero(clave) and nota > 0.8 and not (carpeta / f"{con_numero(clave)}.mp3").exists():
            corto = primera_parte(audio, tts.sr)
            if corto is None or nota_de(oido, corto, tts.sr, texto.split("! ")[0])[0] < 0.93:
                corto, nota = None, nota - 0.2
        return clave, texto, nota, oida, audio, corto

    with ThreadPoolExecutor(4) as hilos:
        for intento in range(INTENTOS):
            torch.manual_seed(100 + intento)
            repetir = []
            for i in range(0, len(tareas), LOTE):
                lote = tareas[i:i + LOTE]
                torch.set_num_threads(4)
                fichas = leer_lote(tts, [t for _, t in lote], VOCES[voz]["guia"])
                for clave, texto, nota, oida, audio, corto in hilos.map(hacer, zip(lote, fichas)):
                    if audio is not None and nota > mejores.get(clave, (-1,))[0]:
                        mejores[clave] = (round(nota, 2), texto, oida)
                        guardar(audio, tts.sr, carpeta / f"{clave}.mp3")
                        if corto is not None:
                            guardar(corto, tts.sr, carpeta / f"{con_numero(clave)}.mp3")
                    if nota < 0.93:
                        repetir.append((clave, texto))
                print(f"{voz}: intento {intento + 1}, {min(i + LOTE, len(tareas))} de {len(tareas)}", flush=True)
            tareas = repetir
            if not tareas:
                break
    for clave, _ in tareas:
        print(f"DUDOSO {voz} {clave} {mejores.get(clave)}", flush=True)


def main():
    from faster_whisper import WhisperModel
    argumentos = sys.argv[1:]
    solo = argumentos.pop(argumentos.index("--solo") + 1) if "--solo" in argumentos else ""
    modelos, *voces = [a for a in argumentos if a != "--solo"]
    tts = cargar(Path(modelos))
    oido = WhisperModel("small", download_root=f"{modelos}/whisper", compute_type="int8", cpu_threads=1, num_workers=4)
    for voz in voces:
        carpeta = RAIZ / "voces" / voz
        carpeta.mkdir(parents=True, exist_ok=True)
        falta = [(k, t) for k, t in textos().items() if re.match(solo, k)
                 and not all((carpeta / f"{c}.mp3").exists() for c in (k, con_numero(k)) if c)]
        falta.sort(key=lambda x: len(x[1]))  # frases de largo parecido van en el mismo lote
        tts.prepare_conditionals(str(REFERENCIAS / f"{voz}.flac"), exaggeration=VOCES[voz]["expresividad"])
        grabar(tts, oido, voz, falta, carpeta)
        print(voz, "terminada", flush=True)


if __name__ == "__main__":
    main()
