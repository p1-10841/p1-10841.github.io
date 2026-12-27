// I testi con la classe `typed` si scrivono da soli, come in un terminale: qualche errore, la cancellazione, la correzione.
// Finiti, dopo cinque secondi si cancellano con il tasto indietro e si riscrivono.
const KEYS: Record<string, string> = {
  a: 'sq', b: 'vn', c: 'xv', d: 'sf', e: 'wr', f: 'dg', g: 'fh', h: 'gj', i: 'uo', j: 'hk', k: 'jl', l: 'kò', m: 'n',
  n: 'bm', o: 'ip', p: 'o', q: 'wa', r: 'et', s: 'ad', t: 'ry', u: 'yi', v: 'cb', w: 'qe', x: 'zc', y: 'tu', z: 'xs',
};
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const between = (low: number, high: number) => low + Math.random() * (high - low);
const any = <T,>(list: ArrayLike<T>) => list[Math.floor(Math.random() * list.length)];

export async function type(lines: HTMLElement[], calm: MediaQueryList) {
  const show = () => lines.forEach((line) => line.classList.add('on'));
  if (calm.matches || typeof Intl.Segmenter !== 'function') return show();

  const segmenter = new Intl.Segmenter(document.documentElement.lang, { granularity: 'grapheme' });
  const cursor = document.createElement('span');
  cursor.className = 'cursor';
  const skip = new AbortController();
  const jobs = lines.map((line, index) => {
    // Le immagini nel testo valgono una lettera: un segnaposto le tiene al loro posto.
    const images = [...line.querySelectorAll('img')];
    const read = (node: Node): string => node instanceof HTMLImageElement
      ? String.fromCharCode(0xe000 + images.indexOf(node))
      : node.nodeType === Node.TEXT_NODE ? node.textContent! : [...node.childNodes].map(read).join('');
    const text = read(line);
    // Il logo e la parola che lo segue non vanno a capo separati.
    const print = (into: HTMLElement, source: string) => into.replaceChildren(...source.split(/([\ue000-\ue0ff][\p{L}]*)/u).map((part) => {
      const logo = images[part.charCodeAt(0) - 0xe000];
      if (!logo) return part;
      const pair = document.createElement('span');
      pair.className = 'nowrap';
      pair.append(logo.cloneNode(), part.slice(1));
      return pair;
    }));
    // La copia invisibile tiene il posto: la pagina non si muove mentre il testo cresce.
    const whole = document.createElement('span');
    whole.className = 'whole';
    print(whole, text);
    const written = document.createElement('span');
    written.className = 'written';
    written.setAttribute('aria-hidden', 'true');
    line.replaceChildren(whole, written);
    return {
      text,
      written,
      print,
      finish() {
        written.remove();
        whole.classList.remove('whole');
        if (index === lines.length - 1) whole.append(cursor);
      },
    };
  });
  function finishAll() {
    skip.abort();
    jobs.forEach((job) => job.finish());
  }
  lines.forEach((line) => line.addEventListener('click', finishAll, { signal: skip.signal }));
  show();

  // Scrive tutte le righe, aspetta, cancella con il tasto indietro e ricomincia. Un click ferma tutto e lascia il testo intero.
  const pause = async (ms: number) => { await wait(ms); return !skip.signal.aborted; };
  const rows = jobs.map(({ text, written, print }) => {
    const paper = document.createElement('span');
    const row = {
      letters: [...segmenter.segment(text)].map((part) => part.segment),
      written,
      paper,
      shown: '',
      put(next: string) { print(paper, row.shown = next); },
    };
    written.append(paper);
    return row;
  });

  while (true) {
    for (const row of rows) {
      const { letters, put } = row;
      row.written.append(cursor);
      let slip = Math.round(between(14, 34)); // a che lettera arriva il prossimo errore
      for (let i = 0; i < letters.length; i++) {
        if (i >= slip && i < letters.length - 4 && /\p{L}/u.test(letters[i])) {
          const right = row.shown;
          const near = KEYS[letters[i].toLowerCase()];
          const wrong = near ? any(near) : any(letters.filter((letter) => letter !== letters[i] && /\p{L}/u.test(letter)));
          // Se ne accorge dopo qualche lettera, torna indietro e riscrive.
          const typed = [wrong, ...letters.slice(i + 1, i + 1 + Math.round(between(0, 3)))];
          for (const letter of typed) {
            put(row.shown + letter);
            if (!await pause(between(30, 70))) return;
          }
          if (!await pause(between(220, 420))) return;
          for (let k = typed.length - 1; k >= 0; k--) {
            put(right + typed.slice(0, k).join(''));
            if (!await pause(between(45, 80))) return;
          }
          if (!await pause(between(90, 180))) return;
          slip = i + Math.round(between(38, 75));
        }
        put(row.shown + letters[i]);
        if (!await pause(/[.,:;。，、।،]/.test(letters[i]) ? between(120, 240) : between(12, 42))) return;
      }
    }
    if (!await pause(5000)) return;
    for (const { letters, written, put } of [...rows].reverse()) {
      written.append(cursor);
      for (let k = letters.length - 1; k >= 0; k--) {
        put(letters.slice(0, k).join(''));
        if (!await pause(between(14, 30))) return;
      }
    }
    if (!await pause(2000)) return;
  }
}

// I titoli delle voci si scrivono ogni volta che entrano in vista, e finché restano in vista si cancellano e tornano. Il testo resta al suo posto, solo trasparente:
// così la pagina non si muove, i collegamenti funzionano e chi ascolta la pagina sente il titolo intero.
export function retype(titles: HTMLElement[], calm: MediaQueryList) {
  if (calm.matches || typeof Intl.Segmenter !== 'function' || !('highlights' in CSS)) return;
  const segmenter = new Intl.Segmenter(document.documentElement.lang, { granularity: 'grapheme' });
  const hidden = new Highlight();
  CSS.highlights.set('untyped', hidden);
  const state = new Map(titles.map((title) => [title, { run: 0, done: false, ranges: [] as Range[] }]));

  // Tutto il titolo diventa trasparente, un tratto per ogni nodo di testo.
  function hide(title: HTMLElement) {
    const item = state.get(title)!;
    item.run++;
    item.done = false;
    item.ranges.forEach((range) => hidden.delete(range));
    title.querySelector(':scope > .cursor')?.remove();
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    item.ranges = [];
    while (walker.nextNode()) {
      const range = new Range();
      range.selectNodeContents(walker.currentNode);
      item.ranges.push(range);
      hidden.add(range);
    }
  }

  // Ogni titolo va per conto suo: parte sfalsato, ha la sua velocità, aspetta il suo tempo, cancella e riscrive.
  async function write(title: HTMLElement) {
    const item = state.get(title)!;
    item.done = true;
    const run = ++item.run;
    const speed = between(0.7, 1.5);
    const cursor = document.createElement('span');
    cursor.className = 'cursor at';
    cursor.setAttribute('aria-hidden', 'true');
    cursor.style.animationDelay = `-${Math.round(between(0, 1060))}ms`;
    const pause = async (ms: number) => { await wait(ms); return item.run === run; };
    // Un passo per ogni lettera: il suo tratto e dove comincia e finisce.
    const letters = item.ranges.flatMap((range) => [...segmenter.segment(range.startContainer.textContent!)]
      .map(({ segment, index }) => ({ range, from: index, to: index + segment.length })));
    // La scrittura avanza o arretra nascondendo il resto del nodo; il cursore segue l'ultima lettera scritta.
    function place({ range, from, to }: (typeof letters)[number], written: boolean) {
      range.setStart(range.startContainer, written ? to : from);
      const letter = new Range();
      letter.setStart(range.startContainer, from);
      letter.setEnd(range.startContainer, to);
      const box = letter.getBoundingClientRect();
      const frame = title.getBoundingClientRect();
      if (!cursor.isConnected) title.append(cursor);
      const rtl = getComputedStyle(title).direction === 'rtl';
      const end = written !== rtl ? box.right : box.left;
      cursor.style.left = `${end - (rtl ? cursor.offsetWidth : 0) - frame.left}px`;
      cursor.style.top = `${box.top - frame.top}px`;
    }
    if (!await pause(between(0, 900))) return;
    while (true) {
      for (const letter of letters) {
        place(letter, true);
        if (!await pause(between(30, 80) * speed)) return;
      }
      if (!await pause(between(4000, 9000))) return;
      for (let k = letters.length - 1; k >= 0; k--) {
        place(letters[k], false);
        if (!await pause(between(18, 40) * speed)) return;
      }
      if (!await pause(between(1200, 2800))) return;
    }
  }

  const watch = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, intersectionRatio } of entries) {
      const title = target as HTMLElement;
      if (!isIntersecting) hide(title);
      else if (intersectionRatio >= 0.9 && !state.get(title)!.done) void write(title);
    }
  }, { rootMargin: '0px 0px -60px 0px', threshold: [0, 0.9] });
  titles.forEach((title) => watch.observe(title));
}
