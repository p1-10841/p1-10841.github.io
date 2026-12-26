import { narrow, prepare, search } from './search.js';

interface Entry { url: string; sourceUrl?: string; title: string; summary?: string; text: string; day: string; provider?: { name: string; image: string }; release?: string; html?: string; host?: string; kinds?: string[] }
const most = 30;

for (const form of document.querySelectorAll<HTMLFormElement>('.search')) {
  const input = form.querySelector<HTMLInputElement>('input[type="search"]')!;
  const boxes = [...form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const status = form.querySelector('[role="status"]')!;
  const list = form.nextElementSibling as HTMLUListElement;
  // Mentre si cerca, i risultati prendono il posto dei giorni.
  const rest = [...form.closest('.flow')!.querySelectorAll<HTMLElement>('.row:not(:has(.search))')];
  let index: Promise<{ entries: Entry[]; prepared: ReturnType<typeof prepare> }> | undefined;
  const load = () => index ??= fetch(form.dataset.index!)
    .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json(); })
    .then((entries: Entry[]) => ({ entries, prepared: prepare(entries) }))
    .catch((error) => { index = undefined; throw error; });
  const chosen = (name: string) => boxes.filter((box) => box.name === name && box.checked).map((box) => box.value);
  const wanted = () => JSON.stringify([input.value.trim(), chosen('source'), chosen('kind'), chosen('day')]);

  const item = ({ url, sourceUrl, title, summary, day, provider, release, html }: Entry) => {
    const li = document.createElement('li');
    li.className = 'card'; // la stessa cornice delle notizie sulla linea, con la linguetta nell'angolo
    const heading = document.createElement('h3');
    const link = document.createElement('a');
    const text = document.createElement('p');
    const time = document.createElement('time');
    link.className = 'news-primary';
    link.href = sourceUrl ?? url;
    heading.textContent = title;
    if (sourceUrl) {
      link.title = form.dataset.original!;
      const arrow = document.createElement('span');
      arrow.setAttribute('aria-hidden', 'true');
      arrow.className = 'news-external';
      arrow.textContent = ' ↗';
      heading.append(arrow);
    }
    text.textContent = summary ?? '';
    time.className = 'quiet';
    time.dateTime = time.textContent = day;
    if (provider) {
      const badge = document.createElement('span');
      badge.className = 'provider-badge';
      const img = document.createElement('img');
      img.alt = '';
      img.src = provider.image;
      img.width = img.height = 32;
      const name = document.createElement('span');
      name.textContent = provider.name;
      badge.append(img, name);
      link.append(badge);
    }
    if (release) {
      const tag = document.createElement('span');
      tag.className = 'release';
      tag.dir = 'ltr';
      tag.textContent = release;
      const spoken = document.createElement('span');
      spoken.className = 'sr';
      spoken.textContent = `${form.dataset.release} `;
      tag.prepend(spoken);
      link.append(tag);
    }
    link.append(heading, text, time);
    li.append(link);
    if (sourceUrl) {
      // La stessa freccia delle schede; il testo è quello che la pagina della notizia mostra già.
      const more = document.createElement('details');
      more.className = 'news-more';
      const toggle = document.createElement('summary');
      toggle.title = form.dataset.details!;
      toggle.setAttribute('aria-label', form.dataset.details!);
      const chevron = document.createElement('span');
      chevron.setAttribute('aria-hidden', 'true');
      chevron.textContent = '▾';
      toggle.append(chevron);
      const body = document.createElement('div');
      body.className = 'news-body';
      body.innerHTML = html ?? '';
      more.append(toggle, body);
      li.append(more);
    }
    return li;
  };

  async function run() {
    const asked = wanted();
    const [query, sources, kinds, days] = JSON.parse(asked) as [string, string[], string[], string[]];
    let found: Entry[] = [];
    let message = '';
    // Basta un filtro, anche senza parole: si vedono tutte le notizie che lo passano.
    if (query || sources.length || kinds.length || days.length) {
      try {
        const { entries, prepared } = await load();
        found = narrow(query ? search(prepared, query) as Entry[] : entries, sources, kinds, days) as Entry[];
        message = found.length ? (found.length > most ? `${most} / ${found.length}` : String(found.length)) : form.dataset.none!;
      } catch {
        message = form.dataset.failed!;
      }
      if (asked !== wanted()) return; // nel frattempo si è chiesto altro
    }
    list.replaceChildren(...found.slice(0, most).map(item));
    list.hidden = !found.length;
    form.closest('.flow')!.classList.toggle('searching', found.length > 0); // il pesce non passa sui risultati
    for (const part of rest) part.hidden = found.length > 0;
    status.textContent = message;
  }
  input.addEventListener('focus', () => { load().catch(() => {}); }, { once: true });
  input.addEventListener('input', run);
  for (const box of boxes) box.addEventListener('change', run);
  form.addEventListener('submit', (event) => { event.preventDefault(); run(); });
  if (input.value) run(); // il browser può riproporre la ricerca di prima
}
