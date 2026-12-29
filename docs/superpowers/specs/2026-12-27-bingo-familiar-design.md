# Bingo familiar: diseño

**Para qué:** jugar al bingo de 90 bolas en reuniones familiares, en la misma sala, en bingo.zoidev.com. Sin registro: quien entra, juega.
**No es:** una pasarela de pagos: lleva las cuentas y dice qué bizums hacer, pero no mueve dinero.

## Enfoques
- Voces: (A) pregrabadas con un motor libre, iguales en todas partes; (B) las del dispositivo, variables. **Elegida A.**
- Reglas: en el servidor (elegido: nadie puede falsear un bingo) o en el maestro (más simple, pero se pierde todo si se cierra).

## Decidido con el usuario
- El maestro crea la sala; los demás entran con QR o código de 6 cifras y ponen su nombre.
- Rimas activables y desactivables: No / A veces / Siempre. Las familiares son los apodos de su lista ("¡Veintidós! ¡Los patitos!").
- 45, 69 y 88 traen dos variantes: se graban ambas.
- Velocidad lenta, normal o rápida; se puede pausar.
- De 1 a 6 cartones por jugador, cambiables entre partidas; vertical y apaisado; se tacha a mano.
- Línea/bingo: para el canto, comprueba con las bolas salidas (no con lo tachado) y lo dice la voz del maestro. Una línea por partida; el bingo la termina.
- Premios de cada partida: línea 15 %, bingo 70 %, y el resto se acumula para el bingo especial.
- Bingo especial: se elige antes de empezar; el bingo se lleva todo lo que no es de la línea más lo acumulado.
- Cuentas: gastado, ganado y saldo de cada uno, y los bizums para quedar en paz.
- Bote = cartones x precio. Acumulado por jugador y total de la noche.
- Recargar la página conserva cartones y sala. Varias salas a la vez.
- Voces solo de España y naturales. Partida ágil: unos 3 s por bola en velocidad normal y unos 2 s en rápida.
- Rimas +18 aparte: Familiares / +18 / Todas. Siempre empiezan apagadas en una sala nueva.
- Ayuda por jugador (niños, personas ciegas): su móvil tacha solo, dice cada número que tiene y la sala canta por él línea y bingo.
- PWA instalable. Se despliega con Portainer desde el repositorio de Git.

## Decisiones de construcción
- Node 22 + express + ws + qrcode; páginas sin framework ni compilación; un contenedor y un volumen (JSON), sin base de datos.
- El maestro marca el ritmo: pide la bola siguiente al acabar el audio y la pausa. Si se apaga, la partida espera.
- Quien entra a mitad de partida juega desde la siguiente. Se cobra al empezar cada partida. Importes en céntimos.
- Si varios cantan mientras se comprueba, se comprueban todos y pueden compartir premio. Un bingo cantado durante una línea espera su turno.
- Tras un canto erróneo, ese jugador no puede repetirlo hasta la bola siguiente.
- Si el canto corta la voz de una bola, esa bola se repite al seguir.
- Los números se dicen una sola vez, sin repetirlos por cifras: así lo pidió el usuario, para que no se haga largo.
- La ayuda actúa cuando el maestro termina de decir la bola: no se adelanta a su voz. El canto automático va en el servidor, así funciona con el móvil bloqueado. El maestro no espera a los móviles con ayuda: el ritmo es el mismo para todos.
- La pantalla no se apaga aunque nadie la toque; donde el permiso del navegador no basta, se reproduce un vídeo negro invisible.
- Si el móvil corta el sonido (al salir de la app, una llamada, una pausa larga), se rehace solo; si hace falta un toque, la partida espera y lo pide: nunca sigue muda.
- Al actualizar el servidor, las páginas abiertas se recargan solas y siguen en su sala.
- El sonido no se corta nunca del todo: entre frases va un zumbido inaudible, para que los altavoces Bluetooth no se duerman y corten el principio de los números.
- Si ganan varios, a partes iguales (los céntimos sueltos, a los primeros). Lo que nadie gana se acumula.
- Los bizums se calculan entre partidas. Lo acumulado aún no es de nadie: lo guarda alguien hasta el especial.
- A quien se quita de la sala se le conservan las cuentas, y las recupera si vuelve con el mismo nombre.
- El nombre se puede cambiar en cualquier momento, y cambia también en cuentas, premios y partidas anteriores.
- Las salas caducan tras 12 h sin actividad.
