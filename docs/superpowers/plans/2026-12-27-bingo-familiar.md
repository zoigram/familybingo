# Bingo familiar: plan

**Spec:** docs/superpowers/specs/2026-12-27-bingo-familiar-design.md

1. **Voces.** `public/rimas.json` + `tools/voces/generar.py` -> `public/voces/<voz>/{n,c}NN.mp3, rNN-i.mp3, f-*.mp3` y `voces.json`. Verificar transcribiendo los audios.
2. **Reglas** (`server/juego.js`, `server/carton.js`, sin red). Tests primero: cartón válido, línea, bingo, falso canto, empate, cola, cobro, entrada a mitad de partida.
3. **Servidor** (`server/index.js`, `server/salas.js`): ws, QR, persistencia, caducidad. Test con sockets reales.
4. **Páginas** (`public/`): inicio, maestro, jugador.
5. **Prueba de extremo a extremo** con Playwright: maestro y dos jugadores, vertical y apaisado, partida completa.
6. **Despliegue:** Dockerfile, compose, README con Pangolin.

**Puntos delicados:** dos cantos a la vez; recarga del maestro en plena comprobación; bingo sin haber cantado línea; 90 bolas sin que nadie cante; nombres repetidos o con HTML.
