// Scarica da Notion le voci pubblicabili (publicationGate, in notion-sync.mjs) e ne fa post, una cartella per sezione.
// Le sezioni stanno in src/data/notion.json; la chiave, di sola lettura, in NOTION_TOKEN.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { primarySource } from '../src/lib/sources.mjs';
import { publicationGate } from './notion-sync.mjs';
import { containsPrivateText, escapeHtml, familyOf, firstSentences, publicText, renderBody, slug } from './notion-text.mjs';

const token = process.env.NOTION_TOKEN;
if (!token) throw new Error('NOTION_TOKEN is missing');
const api = 'https://api.notion.com/v1';
const types = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' };
const maxImage = 5 * 1024 * 1024;

async function notion(path, body, tries = 4) {
  const response = await fetch(`${api}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2026-12-01', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if ((response.status === 429 || response.status >= 500) && tries > 1) {
    await new Promise((done) => setTimeout(done, 1000 * (Number(response.headers.get('retry-after')) || 2)));
    return notion(path, body, tries - 1);
  }
  if (!response.ok) throw Object.assign(new Error(`Notion answered ${response.status}`), { status: response.status });
  return response.json();
}

const playbookReady = (page, section) => page.properties?.[section.properties.publish]?.checkbox === true
  && section.publishStates.includes(page.properties?.[section.properties.status]?.status?.name);

async function chosen(section) {
  const pages = [];
  // Dalla versione 2026-12-01 Notion restituisce solo il titolo, se non si chiedono le altre colonne.
  const gate = publicationGate(section);
  const columns = new URLSearchParams([...new Set([...Object.values(section.properties), ...gate.columns])].map((name) => ['filter_properties', name]));
  let start_cursor;
  do {
    const page = await notion(`/data_sources/${section.dataSource}/query?${columns}`, {
      filter: gate.filter,
      page_size: 100,
      ...(start_cursor && { start_cursor }),
    });
    pages.push(...page.results);
    start_cursor = page.has_more ? page.next_cursor : null;
  } while (start_cursor);
  // Il filtro lo applica Notion; qui si controlla che ogni voce sia davvero senza spunta e di questa sezione.
  if (section.kind !== 'guide' && pages.some((page) => !gate.accepts(page.properties))) {
    throw new Error('an entry is not confirmed as public');
  }
  return pages;
}

async function saveImage(url, name) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
  const type = types[response.headers.get('content-type')?.split(';')[0]];
  if (!response.ok || !type) throw new Error('unsupported image');
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > maxImage) throw new Error('image too large');
  await mkdir('public/notion', { recursive: true });
  await writeFile(`public/notion/${name}.${type}`, data);
  return `/notion/${name}.${type}`;
}

const text = (property) => (property?.title ?? property?.rich_text ?? []).map((part) => part.plain_text).join('').trim();
const guideSource = (address, publisher, author, allowed) => {
  // Il formato letterale non ammette credenziali, query, frammenti, porte,
  // sottodomini o redirect via slash/percent-encoding.
  if (!/^https:\/\/[a-z0-9.-]+\/p\/[a-z0-9][a-z0-9-]*$/.test(address ?? '')) return false;
  let url;
  try { url = new URL(address); } catch { return false; }
  return allowed.some((source) => url.hostname === source.host
    && publisher === source.publisher && source.authors.includes(author));
};
/** Un indirizzo https pulito; nelle sezioni di un produttore, solo nei suoi domini. */
const official = (address, section) => {
  let url;
  try { url = new URL(address); } catch { return false; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  return !section.provider || section.sourceDomains.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))
    || (url.hostname === 'github.com' && section.sourceOwners.includes(url.pathname.split('/')[1]?.toLowerCase()));
};
const acceptedSecond = (address, section) => official(address, section) && !containsPrivateText(address, section.hold);
const validDay = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date ?? '')
  && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const { sections } = JSON.parse(await readFile('src/data/notion.json', 'utf8'));
await rm('public/notion', { recursive: true, force: true });

for (const section of sections) {
  const folder = `src/content/posts/${section.slug}`;
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  const names = new Set();
  const originalSources = new Set();
  // Il registro pubblico riporta l'ID della pagina e un motivo fisso, senza testo della voce.
  const hold = (page, why) => console.log(`::warning::${section.slug}: page ${section.kind === 'guide' ? createHash('sha256').update(page.id).digest('hex').slice(0, 24) : slug(page.id)} ${why}, not published`);

  // Solo durante l'attivazione di una nuova raccolta, un database ancora non
  // connesso non deve bloccare il resto del sito. Nessuna voce viene pubblicata.
  let pages;
  try { pages = await chosen(section); }
  catch (error) {
    if (!section.onboarding || ![403, 404].includes(error.status)) throw error;
    console.log(`::warning::${section.slug}: Notion connection not yet granted, not published`);
    continue;
  }
  for (const page of pages) {
    const { properties } = section;
    const guide = section.kind === 'guide';
    // Validare ogni singola riga prima di scaricarne il corpo, anche se
    // il filtro Notion ha restituito una voce senza approvazione.
    if (guide && !playbookReady(page, section)) { hold(page, 'not explicitly approved and ready'); continue; }
    const title = text(page.properties[properties.title]);
    const date = (page.properties[properties.date]?.date?.start ?? page.properties[properties.dateFallback]?.created_time)?.slice(0, 10);
    const officialSource = properties.source && page.properties[properties.source]?.url;
    const id = text(page.properties[properties.id]);
    // Una voce copiata da un'altra raccolta porta con sé l'indirizzo che aveva già sul sito.
    const address = text(page.properties[properties.address]);
    if (address && !/^[a-f0-9]{24}$/.test(address)) { hold(page, 'has an invalid stable address'); continue; }
    // ID stabile anche se il titolo/URL canonico cambia, senza esporre l'ID Notion.
    const name = address || (section.provider || guide ? createHash('sha256').update(page.id).digest('hex').slice(0, 24) : slug(id) || slug(page.id));
    if (section.provider) {
      if (!official(officialSource, section)) {
        hold(page, 'lacks a valid source');
        continue;
      }
    }
    const summary = text(page.properties[properties.summary]).replace(/\s+/g, ' ');
    const author = guide ? text(page.properties[properties.author]) : '';
    const publisher = guide ? page.properties[properties.publisher]?.select?.name : '';
    const themes = (page.properties[properties.themes]?.multi_select ?? []).map((theme) => theme.name);
    if (guide && (!summary || !validDay(date) || !guideSource(officialSource, publisher, author, section.sourcePublishers)
      || !themes.length || themes.some((theme) => !Object.hasOwn(section.guideLabels, theme)) || originalSources.has(officialSource))) {
      hold(page, 'lacks complete public Playbook metadata or a valid unique source');
      continue;
    }
    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date) || names.has(name)) {
      hold(page, 'lacks a title, a date or its own ID');
      continue;
    }

    const release = !guide && themes.includes('note-di-rilascio');
    // La versione è un numero scritto su Notion: qualunque altra cosa si ignora.
    const version = guide ? '' : text(page.properties[properties.version]).match(/^v?(\d+(\.\d+)+[0-9A-Za-z.-]{0,20})$/)?.[1] ?? '';
    if (guide && [title, summary].some((value) => containsPrivateText(value, section.hold))) { hold(page, 'names a private term'); continue; }

    const source = await notion(`/pages/${page.id}/markdown?markdown_version=v2`);
    if (source.truncated) { hold(page, 'arrived incomplete'); continue; }
    const { blocks, images, held } = publicText(source.markdown, title, section, officialSource || id, summary);
    if (held) { hold(page, held); continue; }

    const copied = [];
    for (const [i, { url, alt }] of images.entries()) {
      const path = await saveImage(url, `${section.slug}-${name}-${i + 1}`).catch(() => null);
      if (!path) console.log(`::warning::${section.slug}: page ${slug(page.id)} has an image that could not be copied`);
      copied.push(path ? `<img src="${escapeHtml(path)}" alt="${escapeHtml(alt)}" loading="lazy">` : '');
    }
    const post = renderBody(blocks, copied);
    if (!post) { hold(page, 'has no public section'); continue; }
    const sourceHref = section.provider || guide ? escapeHtml(new URL(officialSource).href) : '';
    const sourceLink = sourceHref && !post.includes(`href="${sourceHref}"`)
      ? `\n<p><a href="${sourceHref}">${guide ? 'Fonte originale' : 'Fonte ufficiale'} · ${escapeHtml(guide ? author + ' · ' + publisher : section.provider.name)}</a></p>`
      : '';
    names.add(name);
    if (guide) originalSources.add(officialSource);
    const brief = summary || firstSentences(blocks);
    const primary = primarySource(post + sourceLink, officialSource);
    const family = familyOf(themes, section.families);
    // La seconda fonte della stessa notizia: stesse condizioni della prima, altrimenti resta fuori la sola fonte.
    const given = !guide && page.properties[properties.second]?.url;
    const second = given && acceptedSecond(given, section) && new URL(given).href !== primary ? new URL(given).href : '';
    if (given && !second && !acceptedSecond(given, section)) console.log(`::warning::${section.slug}: page ${slug(page.id)} has a second source that is not accepted`);
    const front = `---\ntitle: ${JSON.stringify(title)}\n${brief && `summary: ${JSON.stringify(brief)}\n`}${primary ? `sourceUrl: ${JSON.stringify(primary)}\n` : ''}date: ${date}\nlang: ${section.lang}\n${guide ? `kind: guide\nauthor: ${JSON.stringify(author)}\npublisher: ${JSON.stringify(publisher)}\ntags: ${JSON.stringify(themes)}\n` : ''}${family ? `family: ${family}\n` : ''}${second ? `secondSourceUrl: ${JSON.stringify(second)}\n` : ''}${release ? 'release: true\n' : ''}${version ? `version: ${JSON.stringify(version)}\n` : ''}---\n`;
    await writeFile(`${folder}/${name}.md`, `${front}\n${post}${sourceLink}\n`);
  }
  console.log(`${section.slug}: ${names.size} published`);
}
