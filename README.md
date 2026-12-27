# Bingo familiar

Bingo de 90 bolas para jugar en familia, sin registro. Una pantalla hace de maestro (saca las bolas, las canta y lleva las cuentas) y los demás juegan desde el móvil con un QR o un código de 6 cifras.

## Cómo se juega

1. En la tele, tablet o portátil: **Crear una partida**. Elige precio por cartón, voz, velocidad y rimas.
2. Los demás escanean el QR, ponen su nombre y eligen de 1 a 6 cartones.
3. Pulsa **Empezar**. Cada uno tacha sus números tocándolos.
4. Al pulsar **¡Línea!** o **¡Bingo!** se para el canto, y el maestro comprueba el cartón con las bolas que han salido.

El maestro tiene que seguir abierto: es quien da voz y ritmo. Si se recarga la página, la partida continúa donde estaba. Las salas se borran tras 12 horas sin uso.

## Desplegar en el servidor con Pangolin

Hace falta Docker, y que `bingo.zoidev.com` apunte a tu servidor de Pangolin.

1. Mira cómo se llama la red de Docker en la que está Pangolin (o Newt, si el bingo va en otra máquina):

   ```sh
   docker network ls
   ```

2. Descarga y arranca. Si la red no se llama `pangolin`, apúntala en `.env`:

   ```sh
   git clone https://github.com/zoigram/familybingo.git && cd familybingo
   echo "RED_PANGOLIN=nombre_de_la_red" > .env   # solo si es otro nombre
   docker compose up -d --build
   ```

3. En el panel de Pangolin crea un recurso público HTTPS:
   - Dominio: `bingo.zoidev.com`
   - Destino: método `http`, dirección `bingo`, puerto `3000`
   - **Autenticación: desactiva el SSO de Pangolin.** Viene activado y pediría iniciar sesión a la familia.

No hay que abrir puertos nuevos en Oracle: el bingo solo se ve desde la red de Docker. Los WebSockets van por el mismo dominio.

Para actualizar: `git pull && docker compose up -d --build`. Las partidas abiertas se conservan.

| Variable | Para qué | Por defecto |
|---|---|---|
| `PUBLIC_URL` | Dirección que lleva el QR | la de la visita |
| `PORT` | Puerto | `3000` |
| `DATA_DIR` | Carpeta de las partidas | `data` (`/data` en Docker) |

## Desarrollo

```sh
npm install
npm start      # http://localhost:3000
npm test
```

- `server/juego.js`: las reglas, sin red. `server/servidor.js`: páginas y WebSocket.
- `public/`: las páginas, sin compilación.
- `public/rimas.json`: las rimas. Para cambiarlas o añadir voces, ver [tools/voces](tools/voces/README.md).
