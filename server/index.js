import { arrancar } from './servidor.js';

const servidor = await arrancar({
  puerto: Number(process.env.PORT ?? 3000),
  datos: process.env.DATA_DIR ?? 'data',
  url: (process.env.PUBLIC_URL ?? '').replace(/\/+$/, ''),
});
console.log(`Bingo en marcha en el puerto ${servidor.puerto}`);

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.once(senal, async () => {
    await servidor.cerrar();
    process.exit(0);
  });
}
