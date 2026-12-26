// La timeline a rami delle notizie: dove stanno i rami e le carte.
export interface Family { key: string; label: string; image?: string; match?: string[] }
export interface Lane extends Family { x: number; color: string; born: string }

// La posizione su una larghezza di 160: il tronco sta a 80.
const slots = [{ x: 32, color: 'var(--violet)' }, { x: 128, color: 'var(--green)' }, { x: 96, color: 'var(--ink)' }];

/** Un ramo per famiglia che ha almeno una notizia; nasce nel giorno della prima. */
export function lanes(families: Family[], posts: { key: string; day: string }[]): Lane[] {
  return families.flatMap((family, i) => {
    const born = posts.filter((post) => post.key === family.key).map((post) => post.day).sort()[0];
    return born ? [{ ...family, ...slots[i % slots.length], born }] : [];
  });
}

const hash = (text: string) => [...text].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);

/** Lato e altezza di ogni carta: sparsi, sempre uguali per la stessa notizia, mai tre di fila dallo stesso lato. */
export function place(ids: string[]) {
  const sides: boolean[] = [];
  return ids.map((id, i) => {
    const seed = hash(id);
    let right = (seed >>> 3) % 2 === 1;
    if (i > 1 && sides[i - 1] === right && sides[i - 2] === right) right = !right;
    sides.push(right);
    const across = i > 0 && sides[i - 1] !== right;
    return { right, down: ((seed >>> 7) % 5) * 11, up: across ? 30 + ((seed >>> 11) % 4) * 26 : 0 };
  });
}
