# Voces

Los audios de `public/voces` se generan una vez y van en el repositorio; el servidor no necesita nada de esto.

## Cambiar una rima

1. Edita `public/rimas.json`.
2. Borra sus audios: `rm public/voces/*/r22-1.mp3` (número 22, segunda rima; se cuenta desde 0). Si añades una al final, no hay que borrar nada.
3. Vuelve a grabar lo que falta:

```sh
pip install piper-tts numpy
python tools/voces/generar.py CARPETA_DE_MODELOS
```

Necesita `ffmpeg`. Las frases sueltas ("¡Han cantado línea!") están en `generar.py`. Los navegadores guardan los audios hasta 7 días.

## Modelos

Guárdalos en una carpeta con estos nombres (en Piper, también el `.onnx.json`):

| Voz | Archivo | Origen en Hugging Face | Licencia indicada |
|---|---|---|---|
| Carmen | `sharvard.onnx` | `rhasspy/piper-voices` es_ES-sharvard-medium, locutora 1 | CC BY 3.0 (corpus Sharvard, Univ. de Edimburgo) |
| Paco | `davefx.onnx` | `rhasspy/piper-voices` es_ES-davefx-medium | CC0 |
| Lupita | `claude.onnx` | `rhasspy/piper-voices` es_MX-claude-high | Apache 2.0 |
| Dora | `ef_dora.bin` | `onnx-community/Kokoro-82M-v1.0-ONNX` | Apache 2.0 |
| El abuelo | `em_santa.bin` | `onnx-community/Kokoro-82M-v1.0-ONNX` | Apache 2.0 |

Dora y El abuelo necesitan además `kokoro.onnx` (`onnx/model.onnx`) y `kokoro.tok.json` (`tokenizer.json`).
