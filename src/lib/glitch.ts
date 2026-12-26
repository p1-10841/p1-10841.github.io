// Quando il pesce arriva all'altezza di un titolo, la scritta si disturba per un po', poi si ferma.
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const int = (low: number, high: number) => Math.round(low + Math.random() * (high - low));
const COLOURS = ['var(--green)', 'var(--lilac)', 'var(--violet)'];

type Effect = (ink: HTMLElement) => void;

function ghost(ink: HTMLElement, colour: string) {
  const copy = ink.firstElementChild!.cloneNode(true) as HTMLElement;
  const layer = document.createElement('span');
  layer.className = 'ghost';
  layer.style.color = colour;
  layer.append(copy);
  ink.append(layer);
  return layer;
}

function play(el: Element, frames: Keyframe[], duration: number, remove = true) {
  const run = el.animate(frames.map((frame) => ({ easing: 'step-end', ...frame })), { duration });
  if (remove) run.finished.catch(() => {}).finally(() => el.remove());
}

const EFFECTS: Effect[] = [
  // Fasce orizzontali che scivolano di lato.
  (ink) => {
    for (let i = 0; i < 4; i++) {
      const top = int(0, 80);
      play(ghost(ink, i % 2 ? 'var(--violet)' : pick(COLOURS)), [...Array(5)].map(() => ({
        clipPath: `inset(${top}% 0 ${Math.max(0, 80 - top)}% 0)`, transform: `translateX(${int(-22, 22)}px)`,
      })), 560);
    }
  },
  // Due copie colorate che si separano e tornano insieme.
  (ink) => {
    for (const side of [-1, 1]) {
      play(ghost(ink, side < 0 ? 'var(--green)' : 'var(--lilac)'), [6, 11, 4, 8, 2].map((gap) => ({
        transform: `translate(${side * gap}px, ${side * int(-3, 3)}px)`, opacity: 0.8,
      })), 620);
    }
  },
  // Colonne che cadono e risalgono.
  (ink) => {
    for (let i = 0; i < 5; i++) {
      const left = i * 20;
      play(ghost(ink, pick(COLOURS)), [0, 7, 14, 21, 7].map((drop) => ({
        clipPath: `inset(0 ${80 - left}% 0 ${left}%)`, transform: `translateY(${drop + int(-4, 4)}px)`,
      })), int(450, 800));
    }
  },
  // Pixel che saltano via dalla scritta.
  (ink) => {
    const { width, height } = ink.getBoundingClientRect();
    for (let i = 0; i < 16; i++) {
      const bit = document.createElement('i');
      bit.className = 'bit';
      bit.style.cssText = `width:7px;height:7px;color:${pick(COLOURS)};left:${int(0, width / 7) * 7}px;top:${int(0, height / 7) * 7}px`;
      ink.append(bit);
      const x = int(-5, 5) * 7;
      play(bit, [0, 1, 2, 3].map((k) => ({ transform: `translate(${x * k * 0.4}px, ${-k * 7}px)`, opacity: 1 - k * 0.25 })), int(420, 820));
    }
  },
  // La scritta intera sbanda.
  (ink) => play(ink.firstElementChild!, [0, -14, 10, -6, 0].map((skew) => ({ transform: `skewX(${skew}deg) translateX(${skew / 2}px)` })), 480, false),
  // Si allunga e si schiaccia a scatti, con un'eco.
  (ink) => {
    play(ink.firstElementChild!, [1, 1.35, 0.6, 1.15, 1].map((y) => ({ transform: `scaleY(${y})` })), 480, false);
    play(ghost(ink, 'var(--lilac)'), [0, 8, 16, 8].map((x) => ({ transform: `translateX(${x}px)`, opacity: 0.6 })), 480);
  },
];

/** A ogni visita tocca all'effetto successivo, per il nome e per i titoli. */
function turn(): Effect {
  let index = int(0, EFFECTS.length - 1);
  try {
    index = (Number(localStorage.getItem('glitch') ?? index - 1) + 1) % EFFECTS.length || 0;
    localStorage.setItem('glitch', String(index));
  } catch { /* senza memoria l'effetto è a caso */ }
  return EFFECTS[index];
}
const effect = turn();

// Sui comandi il disturbo è piccolo, e ogni volta di una natura diversa.
const NUDGES: Keyframe[][] = [
  // Due fasce che scivolano di lato.
  [{ clipPath: 'inset(0 0 55% 0)', transform: 'translateX(-3px)' }, { clipPath: 'inset(50% 0 0 0)', transform: 'translateX(3px)' }, { clipPath: 'none', transform: 'none' }],
  // Colori che si separano.
  [{ filter: 'drop-shadow(2px 0 var(--violet)) drop-shadow(-2px 0 var(--green))' }, { filter: 'drop-shadow(-2px 0 var(--violet)) drop-shadow(2px 0 var(--green))' }, { filter: 'none' }],
  // Sbanda.
  [{ transform: 'skewX(-9deg)' }, { transform: 'skewX(7deg)' }, { transform: 'none' }],
  // Lampeggia.
  [{ filter: 'invert(1)' }, { filter: 'none' }, { opacity: 0.3 }, { opacity: 1 }],
  // Si schiaccia e si allunga.
  [{ transform: 'scaleY(0.75)' }, { transform: 'scaleY(1.15) translateY(-1px)' }, { transform: 'none' }],
];

/** Ogni tanto, senza un ritmo, uno dei comandi in vista si disturba. */
export function scatter(selector: string, calm: MediaQueryList) {
  window.setTimeout(() => {
    if (!document.hidden && !calm.matches) {
      const seen = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => {
        const { top, bottom, width } = el.getBoundingClientRect();
        return width > 0 && bottom > 0 && top < innerHeight && el.checkVisibility?.() !== false;
      });
      if (seen.length) pick(seen).animate(pick(NUDGES).map((frame) => ({ easing: 'step-end', ...frame })), { duration: int(200, 380) });
    }
    scatter(selector, calm);
  }, int(500, 2600));
}

export class Glitch {
  private timer = 0;

  constructor(private calm: MediaQueryList) {}

  /** Un disturbo ogni tanto, senza fine e senza legame con lo scorrimento. */
  always(ink: HTMLElement) {
    window.setTimeout(() => {
      this.burst(ink);
      this.always(ink);
    }, int(3000, 7000));
  }

  private burst(ink: HTMLElement) {
    if (!document.hidden && !this.calm.matches) effect(ink);
  }

  /** Sulle copertine il disturbo è più leggero: due fasce dell'immagine scivolano di pochi pixel. */
  flicker(image: HTMLImageElement) {
    window.setTimeout(() => {
      if (!document.hidden && !this.calm.matches) {
        for (const side of [-1, 1]) {
          const copy = image.cloneNode() as HTMLImageElement;
          copy.alt = '';
          copy.setAttribute('aria-hidden', 'true');
          copy.className = 'cover-ghost';
          const top = int(5, 85);
          image.after(copy);
          play(copy, [...Array(4)].map(() => ({
            clipPath: `inset(${top}% 0 ${90 - top}% 0)`, transform: `translateX(${side * int(4, 12)}px)`,
          })), 420);
        }
      }
      this.flicker(image);
    }, int(3000, 7000));
  }

  /** Accende il disturbo sul titolo dato; senza titolo lo spegne. */
  on(title?: HTMLElement) {
    clearTimeout(this.timer);
    const ink = title?.querySelector<HTMLElement>('.ink');
    if (!ink || this.calm.matches) return;
    let left = 5; // poi si ferma, per non disturbare chi legge
    const burst = () => {
      this.burst(ink);
      if (--left) this.timer = window.setTimeout(burst, int(1400, 3200));
    };
    this.timer = window.setTimeout(burst, 280);
  }
}
