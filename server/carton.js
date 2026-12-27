import { randomInt } from 'node:crypto';

export function barajar(lista) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

const COLUMNAS = Array.from({ length: 9 }, (_, c) => {
  const desde = c === 0 ? 1 : c * 10;
  const hasta = c === 8 ? 90 : c * 10 + 9;
  return Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i);
});

/** Cartón de 3x9 con 5 números por fila y de 1 a 3 por columna. Los huecos valen 0. */
export function nuevoCarton() {
  let huecos;
  do {
    huecos = Array.from({ length: 3 }, () => barajar([1, 1, 1, 1, 1, 0, 0, 0, 0]));
  } while (COLUMNAS.some((_, c) => !huecos.some((f) => f[c])));
  const filas = huecos.map((f) => [...f]);
  COLUMNAS.forEach((numeros, c) => {
    const ocupadas = [0, 1, 2].filter((f) => huecos[f][c]);
    const elegidos = barajar(numeros).slice(0, ocupadas.length).sort((a, b) => a - b);
    ocupadas.forEach((f, i) => { filas[f][c] = elegidos[i]; });
  });
  return { id: randomInt(2 ** 40).toString(36), filas };
}
