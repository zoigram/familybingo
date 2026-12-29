// Todo en céntimos enteros.
const LINEA = 15; // % del bote de la partida
const BINGO = 70; // el resto se acumula para el bingo especial

/** Lo que toca a cada premio. En el especial, el bingo se lleva todo lo que no es de la línea, más lo acumulado. */
export function premios({ bote, especial, acumulado, hayLinea = true }) {
  const linea = hayLinea ? Math.floor((bote * LINEA) / 100) : 0;
  return { linea, bingo: especial ? acumulado + bote - linea : Math.floor((bote * BINGO) / 100) };
}

/** Partes iguales; los céntimos que sobran, a los primeros. */
export function partir(total, n) {
  return Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0));
}

/**
 * Quién paga a quién para quedar en paz, con pocos pagos: el que más debe paga al que más tiene que cobrar.
 * Lo acumulado aún no es de nadie: lo que falte por pagar va al bote (`a: null`).
 */
export function bizums(cuentas) {
  const saldos = cuentas.map((c) => ({ nombre: c.nombre, saldo: c.ganado - c.gastado }));
  const deben = saldos.filter((s) => s.saldo < 0).map((s) => ({ nombre: s.nombre, resta: -s.saldo })).sort((a, b) => b.resta - a.resta);
  const cobran = saldos.filter((s) => s.saldo > 0).map((s) => ({ nombre: s.nombre, resta: s.saldo })).sort((a, b) => b.resta - a.resta);
  const pagos = [];
  const pagar = (d, c) => {
    const importe = Math.min(d.resta, c.resta);
    if (importe) pagos.push({ de: d.nombre, a: c.nombre, importe });
    d.resta -= importe;
    c.resta -= importe;
  };
  // Primero, quien debe justo lo que otro cobra: un pago cierra dos cuentas.
  for (const d of deben) {
    const c = cobran.find((x) => x.resta && x.resta === d.resta);
    if (c) pagar(d, c);
  }
  for (const c of cobran) for (const d of deben) pagar(d, c);
  for (const d of deben) if (d.resta) pagos.push({ de: d.nombre, a: null, importe: d.resta });
  return pagos;
}
