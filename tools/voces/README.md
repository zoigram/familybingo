# Voces

Los audios de `public/voces` se generan una vez y van en el repositorio; el servidor no necesita nada de esto.

Se graban con [Chatterbox Multilingual, ajuste para español de España](https://huggingface.co/ResembleAI/Chatterbox-Multilingual-es-es) (licencia MIT). El modelo añade a cada audio una marca de agua inaudible que lo identifica como voz sintética.

## Cambiar o añadir una rima

1. Edita `public/rimas.json`: `rimas` son las familiares y `picantes` las +18.
2. Si cambias una que ya existía, borra sus audios: `rm public/voces/*/r22-1.mp3` (número 22, segunda rima familiar; se cuenta desde 0). Las +18 empiezan por `p`. Los `n` son solo el número y salen de cortar la primera rima familiar. Si añades una al final, no hay que borrar nada.
3. Graba lo que falta:

```sh
pip install --extra-index-url https://download.pytorch.org/whl/cpu git+https://github.com/resemble-ai/chatterbox faster-whisper
python tools/voces/generar.py MODELOS carmen paco lola abuelo
```

4. Sube `VERSION` en `public/js/voz.js` y el nombre de `VOCES` en `public/sw.js`, para que nadie oiga los audios guardados.

Necesita `ffmpeg` y unos 10 GB de memoria. Sin tarjeta gráfica, una voz completa tarda más de media hora; una rima suelta, un par de minutos. Cada audio se transcribe y se repite si no se entiende; los que siguen sin convencer salen al final como `DUDOSO`.

## Carpeta MODELOS

| Archivo | De dónde sale |
|---|---|
| `t3_mtl23ls_v3.safetensors` | `t3_es_es.safetensors` de `ResembleAI/Chatterbox-Multilingual-es-es`, renombrado |
| `s3gen.pt` | `s3gen_v3.pt` de `ResembleAI/chatterbox`, renombrado |
| `ve.pt`, `grapheme_mtl_merged_expanded_v1.json`, `Cangjie5_TC.json` | `ResembleAI/chatterbox` |

## Voces de referencia

`referencias/` contiene fragmentos del [corpus Sharvard](https://datashare.ed.ac.uk/handle/10283/574) (Aubanel, García Lecumberri y Cooke, 2014), con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/): frases leídas por una locutora y un locutor españoles. Carmen y Paco parten de esas grabaciones; Lola y El abuelo, de las mismas con el tono cambiado.
