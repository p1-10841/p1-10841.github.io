// Dove stanno le carte delle notizie ai due lati della linea.
const hash = (text) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

/** Lato e altezza di ogni carta: sparsi, sempre uguali per la stessa notizia, mai tre di fila dallo stesso lato. */
export function place(ids) {
  const sides = [];
  return ids.map((id, i) => {
    const seed = hash(id);
    let right = (seed >>> 3) % 2 === 1;
    if (i > 1 && sides[i - 1] === right && sides[i - 2] === right) right = !right;
    sides.push(right);
    const across = i > 0 && sides[i - 1] !== right;
    return { right, down: ((seed >>> 7) % 5) * 11, up: across ? 30 + ((seed >>> 11) % 3) * 26 : 0 };
  });
}
