// La timeline a rami delle notizie: dove stanno i rami.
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
