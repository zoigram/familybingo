# Bingo familiar

Bingo de 90 bolas para jugar en familia, sin registro. Una pantalla hace de maestro (saca las bolas, las canta y lleva las cuentas) y los demás juegan desde el móvil con un QR o un código de 6 cifras.

## Cómo se juega

1. En la tele, tablet o portátil: **Crear una partida**. Elige precio por cartón, voz, velocidad y rimas. Las rimas +18 vienen apagadas y hay que activarlas en cada sala nueva.
2. Los demás escanean el QR, ponen su nombre y eligen de 1 a 6 cartones. Si se equivocan de nombre, lo cambian tocándolo arriba, aunque la partida haya empezado.
3. Pulsa **Empezar**. Cada uno tacha sus números tocándolos. Con el botón **Ayuda** (niños, personas ciegas), el móvil los tacha solo, los dice en voz alta y canta línea y bingo.
4. Al pulsar **¡Línea!** o **¡Bingo!** se para el canto, y el maestro comprueba el cartón con las bolas que han salido.
5. De cada partida, la línea se lleva el 15 % y el bingo el 70 %; el resto se acumula hasta que actives el **Bingo especial**. En **Cuentas** está lo gastado y ganado por cada uno y los bizums que hay que hacer.

El maestro tiene que seguir abierto: es quien da voz y ritmo. Si se recarga la página, la partida continúa donde estaba. Las salas se borran tras 12 horas sin uso.

## Instalar como app

Es una PWA. En Android y en Chrome o Edge aparece un aviso con el botón **Instalar**. En iPhone y iPad, Apple solo permite hacerlo a mano: **Compartir → Añadir a pantalla de inicio**. En iPhone conviene instalarla antes de unirse a la partida, porque la app no comparte los datos con Safari.

## Desplegar con Portainer y Pangolin

GitHub construye la imagen (Intel y ARM) con cada cambio de `main` y la publica en `ghcr.io/zoigram/familybingo`. El servidor solo la descarga.

0. Da acceso a la imagen, que es privada. En Portainer: **Registries → Add registry → Custom registry**, dirección `ghcr.io`, tu usuario de GitHub y un token clásico con el permiso `read:packages`.
1. En Portainer, abre **Networks** y mira cómo se llama la red en la que está Pangolin (o Newt).
2. **Stacks → Add stack → Git repository**:
   - Repositorio: `https://github.com/zoigram/familybingo`. Es privado: activa la autenticación con tu usuario y un token de GitHub con permiso de lectura (*Contents: Read*) sobre este repositorio.
   - Referencia: la rama que quieras desplegar, por ejemplo `refs/heads/main`.
   - Compose path: `docker-compose.yml`
   - Variable de entorno `RED_PANGOLIN` con el nombre de la red, solo si no se llama `pangolin`.
3. **Deploy the stack**.
4. En el panel de Pangolin crea un recurso público HTTPS:
   - Dominio: `bingo.zoidev.com`
   - Destino: método `http`, dirección `bingo`, puerto `3000`
   - **Autenticación: desactiva el SSO de Pangolin.** Viene activado y pediría iniciar sesión a la familia.

No hay que abrir puertos nuevos en Oracle: el bingo solo se ve desde la red de Docker. Los WebSockets van por el mismo dominio.

Para actualizar, espera a que termine la acción *Imagen* en GitHub y usa **Pull and redeploy** con *Re-pull image* marcado. Las partidas abiertas se conservan.

Sin Portainer: `docker login ghcr.io` y `docker compose up -d`.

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
